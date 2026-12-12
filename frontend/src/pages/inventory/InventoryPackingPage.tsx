import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Barcode,
  Camera,
  CheckCircle2,
  Clock,
  Info,
  Keyboard,
  Plus,
  Package,
  PackageOpen,
  Printer,
  ScanLine,
  Search,
  StopCircle,
  Tag,
  Truck,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import type { FormEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";

import {
  completePackingSession,
  getPackingSession,
  recordPackingScan,
} from "../../services/inventoryService";
import type {
  InventoryPackedUnit,
  InventoryPackingOrderItem,
  InventoryPackingSession,
  InventoryUnit,
} from "../../types/inventory";


const CAMERA_READER_ID = "packing-camera-reader";
const SUCCESS_SCAN_COOLDOWN_MS = 850;
const ERROR_SCAN_COOLDOWN_MS = 700;

type ScanFeedbackTone = "success" | "error" | "warning";
type ScanFeedback = {
  tone: ScanFeedbackTone;
  title: string;
  detail: string;
  barcode?: string;
};
type PackingScanResult = ScanFeedback & {
  ok: boolean;
};
type ScanPipelineStatus = "idle" | "waiting" | "detected" | "checking" | "success" | "error";
type ScanVisualTone = "success" | "error";


export default function InventoryPackingPage() {
  const { orderId = "", sessionId = "" } = useParams();
  const location = useLocation();
  const basePath = location.pathname.startsWith("/admin")
    ? "/admin/inventory/orders"
    : "/super-admin/inventory/orders";
  const [session, setSession] = useState<InventoryPackingSession | null>(null);
  const [barcode, setBarcode] = useState("");
  const [activeMethod, setActiveMethod] = useState<"camera" | "manual" | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [error, setError] = useState("");
  const [inlineError, setInlineError] = useState("");
  const [success, setSuccess] = useState("");
  const [scanFeedback, setScanFeedback] = useState<ScanFeedback | null>(null);
  const [scanActionTone, setScanActionTone] = useState<ScanVisualTone | null>(null);
  const [errorToast, setErrorToast] = useState<ScanFeedback | null>(null);
  const [remainingAnimating, setRemainingAnimating] = useState(false);
  const [latestPackedUnitId, setLatestPackedUnitId] = useState<string | null>(null);
  const [completedItemAnimationIds, setCompletedItemAnimationIds] = useState<Set<string>>(() => new Set());
  const [shortageModalOpen, setShortageModalOpen] = useState(false);
  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [shortageReason, setShortageReason] = useState("");
  const feedbackTimeoutRef = useRef<number | null>(null);
  const visualTimeoutsRef = useRef<number[]>([]);

  async function loadSession(options: { silent?: boolean } = {}) {
    if (!sessionId) return;
    if (!options.silent) setIsLoading(true);
    setError("");
    try {
      setSession(await getPackingSession(sessionId));
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unable to load packing session.");
    } finally {
      if (!options.silent) setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadSession();
  }, [sessionId]);

  useEffect(() => {
    return () => {
      if (feedbackTimeoutRef.current !== null) {
        window.clearTimeout(feedbackTimeoutRef.current);
      }
      visualTimeoutsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
    };
  }, []);

  const remainingUnits = useMemo(
    () => (session?.items ?? []).reduce((total, item) => total + item.remaining_units, 0),
    [session],
  );
  const packedUnits = session?.packed_units ?? [];
  const completed = session?.status === "COMPLETED";
  const requestedUnits = session?.requested_units_count ?? 0;
  const packedUnitsCount = session?.packed_units_count ?? 0;
  const progressPercentage = requestedUnits > 0
    ? Math.min(100, (packedUnitsCount / requestedUnits) * 100)
    : 0;
  const allPacked = remainingUnits === 0;
  const activeItemIndex = session?.items?.findIndex((item) => item.remaining_units > 0) ?? -1;
  const activeItem = activeItemIndex >= 0 ? session?.items[activeItemIndex] ?? null : null;
  const incompleteItems = (session?.items ?? []).filter((item) => item.remaining_units > 0);
  const recentlyCompletedItem = (session?.items ?? []).find((item) =>
    completedItemAnimationIds.has(item.order_item_id),
  );

  function showScanFeedback(feedback: ScanFeedback) {
    setScanFeedback(feedback);
    if (feedbackTimeoutRef.current !== null) {
      window.clearTimeout(feedbackTimeoutRef.current);
    }
    feedbackTimeoutRef.current = window.setTimeout(() => {
      setScanFeedback(null);
      feedbackTimeoutRef.current = null;
    }, feedback.tone === "success" ? 1800 : 2600);
  }

  function scheduleVisualReset(callback: () => void, delay: number) {
    const timeoutId = window.setTimeout(() => {
      callback();
      visualTimeoutsRef.current = visualTimeoutsRef.current.filter((id) => id !== timeoutId);
    }, delay);
    visualTimeoutsRef.current.push(timeoutId);
  }

  function triggerScanVisualFeedback(feedback: ScanFeedback) {
    const visualTone: ScanVisualTone = feedback.tone === "success" ? "success" : "error";
    setScanActionTone(visualTone);
    scheduleVisualReset(() => setScanActionTone(null), 220);
    if (visualTone === "error") {
      setErrorToast(feedback);
      scheduleVisualReset(() => setErrorToast(null), 2000);
    }
  }

  function triggerSuccessfulScanAnimations(
    nextSession: InventoryPackingSession,
    packedUnitId?: string | null,
  ) {
    setRemainingAnimating(true);
    scheduleVisualReset(() => setRemainingAnimating(false), 220);
    if (packedUnitId) {
      setLatestPackedUnitId(packedUnitId);
      scheduleVisualReset(() => setLatestPackedUnitId(null), 900);
    }
    const previousItems = new Map(
      (session?.items ?? []).map((item) => [item.order_item_id, item.remaining_units]),
    );
    const newlyCompletedIds = nextSession.items
      .filter((item) => item.remaining_units === 0 && (previousItems.get(item.order_item_id) ?? item.remaining_units) > 0)
      .map((item) => item.order_item_id);
    if (newlyCompletedIds.length > 0) {
      setCompletedItemAnimationIds(new Set(newlyCompletedIds));
      scheduleVisualReset(() => setCompletedItemAnimationIds(new Set()), 900);
    }
  }

  async function submitBarcode(
    value: string,
    source: "camera" | "manual",
  ): Promise<PackingScanResult> {
    const normalized = value.trim().toUpperCase();
    if (!normalized || !sessionId || isSaving || completed) {
      const feedback = {
        ok: false,
        tone: "error" as const,
        title: "Scan unavailable",
        detail: completed ? "Packing is already completed." : "Enter a unit barcode.",
        barcode: normalized,
      };
      showScanFeedback(feedback);
      triggerScanVisualFeedback(feedback);
      if (source === "manual") setInlineError(feedback.detail);
      return feedback;
    }
    setIsSaving(true);
    setError("");
    setInlineError("");
    setSuccess("");
    try {
      const response = await recordPackingScan(sessionId, normalized);
      setSession(response.session);
      const feedback = {
        ok: true,
        tone: "success" as const,
        title: "Packed successfully",
        detail: `${response.scanned_unit?.item_name ?? ""} · ${response.scanned_unit?.unit_barcode ?? normalized}`.trim(),
        barcode: response.scanned_unit?.unit_barcode ?? normalized,
      };
      showScanFeedback(feedback);
      triggerScanVisualFeedback(feedback);
      triggerSuccessfulScanAnimations(response.session, response.scanned_unit?.id);
      if (source === "manual") setBarcode("");
      return feedback;
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : "Unable to record packing scan.";
      const feedback = { ...scanErrorFeedback(message, normalized), ok: false };
      showScanFeedback(feedback);
      triggerScanVisualFeedback(feedback);
      if (source === "manual") setInlineError(message);
      return feedback;
    } finally {
      setIsSaving(false);
    }
  }

  async function submitManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submitBarcode(barcode, "manual");
  }

  async function closePacking(reason?: string | null) {
    if (!sessionId) return;
    setIsCompleting(true);
    setError("");
    try {
      const response = await completePackingSession(sessionId, {
        shortage_reason: reason?.trim() || null,
      });
      setSession(response.session);
      setSuccess(`${response.message} Master QR code: ${response.master_barcode}`);
      setShortageModalOpen(false);
      setCompleteModalOpen(false);
      setShortageReason("");
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unable to close packing.");
    } finally {
      setIsCompleting(false);
    }
  }

  if (isLoading) {
    return <div className="h-72 animate-pulse rounded-2xl bg-gray-100" />;
  }

  if (!session) {
    return (
      <section className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
        <p className="text-sm font-bold text-red-700">{error || "Packing session not found."}</p>
        <Link className="btn btn-secondary mt-4" to={`${basePath}/${orderId}`}>
          Back to Branch Order
        </Link>
      </section>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] px-4 py-4 pb-32 sm:px-5 sm:py-5">
      <PackingMicroInteractionStyles />
      <main className="mx-auto max-w-[680px] space-y-3">
        <CompactOrderHeader
          orderPath={`${basePath}/${orderId}`}
          packedUnits={packedUnitsCount}
          percentage={progressPercentage}
          requestedUnits={requestedUnits}
          session={session}
        />

        {errorToast ? <ScanErrorToast feedback={errorToast} /> : null}

        <div className="space-y-3">
          {success ? <Notice tone="success" message={success} /> : null}
          {error ? <Notice tone="error" message={error} /> : null}
          {!completed && allPacked ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">
              All items packed. Ready to complete.
            </div>
          ) : null}
          {!completed && recentlyCompletedItem && !allPacked ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">
              {recentlyCompletedItem.item_name} completed. Continue to next item.
            </div>
          ) : null}
        </div>

        {completed ? (
          <>
            <CompletedPackingState orderPath={`${basePath}/${orderId}`} session={session} />
            <PackedUnitsList latestUnitId={latestPackedUnitId} units={packedUnits} />
          </>
        ) : (
          <>
            <CurrentItemFocusCard
              activeIndex={activeItemIndex}
              animateRemaining={remainingAnimating}
              item={activeItem}
              totalItems={(session.items ?? []).length}
            />

            {session.master_barcode ? (
              <MasterBarcodeCard orderPath={`${basePath}/${orderId}`} session={session} />
            ) : (
              <>
                <ScanActionsCard
                  flashTone={scanActionTone}
                  scanFeedback={scanFeedback}
                  onOpenCamera={() => setActiveMethod("camera")}
                  onOpenManual={() => setActiveMethod("manual")}
                />
                {activeMethod === "camera" ? (
                  <CameraScannerPanel
                    disabled={isSaving || completed}
                    onClose={() => setActiveMethod(null)}
                    onSwitchToManual={() => setActiveMethod("manual")}
                    onScan={(value) => submitBarcode(value, "camera")}
                    totalUnitsScanned={session.packed_units_count}
                  />
                ) : null}

                {activeMethod === "manual" ? (
                  <ManualEntryPanel
                    barcode={barcode}
                    error={inlineError}
                    feedback={scanFeedback}
                    isSaving={isSaving}
                    sessionActive={!completed}
                    onBarcodeChange={setBarcode}
                    onClose={() => {
                      setActiveMethod(null);
                      setInlineError("");
                    }}
                    onSubmit={submitManual}
                  />
                ) : null}
              </>
            )}

            <ItemsChecklist
              activeItemId={activeItem?.order_item_id ?? null}
              completedFlashIds={completedItemAnimationIds}
              items={session.items ?? []}
            />

            <PackedUnitsList latestUnitId={latestPackedUnitId} units={packedUnits} />
          </>
        )}
      </main>

      <section className="fixed inset-x-0 bottom-0 z-10 border-t border-black/10 bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] sm:px-5">
        <div className="mx-auto flex max-w-[680px] items-center justify-between gap-2">
          <p className="shrink-0 text-sm font-black text-[#111827]">
            {packedUnitsCount} / {requestedUnits} packed
          </p>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
            <Link
              className="inline-flex h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold text-[#6B7280] transition hover:bg-[#F8F9FA] hover:text-[#111827] sm:px-3 sm:text-sm"
              to={`${basePath}/${orderId}`}
            >
              <ArrowLeft size={14} />
              Back
            </Link>
            {!completed && remainingUnits > 0 ? (
              <button
                className="ibc-bottom-action inline-flex h-[38px] items-center justify-center gap-1.5 rounded-lg border-[1.5px] SKIP transition hover:bg-[#C0392B]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C0392B]/30 disabled:opacity-60 sm:text-sm"
                disabled={isCompleting}
                type="button"
                onClick={() => setShortageModalOpen(true)}
              >
                <AlertTriangle size={14} />
                Shortage
              </button>
            ) : null}
            {!completed && remainingUnits === 0 ? (
              <button
                className="ibc-bottom-action inline-flex h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#27AE60] bg-[#27AE60] px-3 text-xs font-black text-white transition hover:border-[#219653] hover:bg-[#219653] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27AE60]/30 disabled:opacity-60 sm:text-sm"
                disabled={isCompleting}
                type="button"
                onClick={() => setCompleteModalOpen(true)}
              >
                <CheckCircle2 size={14} />
                Complete
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {completeModalOpen ? (
        <CompletePackingModal
          isCompleting={isCompleting}
          session={session}
          onCancel={() => setCompleteModalOpen(false)}
          onConfirm={() => closePacking(null)}
        />
      ) : null}

      {shortageModalOpen ? (
        <ShortageModal
          incompleteItems={incompleteItems}
          isCompleting={isCompleting}
          reason={shortageReason}
          session={session}
          onCancel={() => setShortageModalOpen(false)}
          onChange={setShortageReason}
          onConfirm={() => closePacking(shortageReason)}
        />
      ) : null}
    </div>
  );
}

function ScanActionsCard({
  flashTone,
  onOpenCamera,
  onOpenManual,
  scanFeedback,
}: {
  flashTone: ScanVisualTone | null;
  onOpenCamera: () => void;
  onOpenManual: () => void;
  scanFeedback: ScanFeedback | null;
}) {
  return (
    <section
      className={[
        "rounded-xl border border-black/10 bg-white px-5 py-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition-colors duration-200",
        flashTone === "success"
          ? "ibc-scan-flash-success border-[#27AE60]/40"
          : flashTone === "error"
            ? "ibc-scan-flash-error border-red-300"
            : "",
      ].join(" ")}
    >
      <button
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-[#C0392B] px-5 text-sm font-black text-white shadow-[0_4px_12px_rgba(192,57,43,0.2)] transition active:scale-[0.99] hover:bg-[#A93226]"
        type="button"
        onClick={onOpenCamera}
      >
        <Camera size={18} />
        Scan with Camera
      </button>
      <button
        className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] border-[1.5px] border-black/10 bg-white px-5 text-sm font-bold text-[#111827] transition active:scale-[0.99] hover:bg-[#F8F9FA]"
        type="button"
        onClick={onOpenManual}
      >
        <Keyboard size={16} />
        Enter Barcode Manually
      </button>
      <div className="mt-3 flex items-start gap-2 text-xs font-semibold text-[#6B7280]">
        <Info className="mt-0.5 shrink-0 text-[#9CA3AF]" size={13} />
        <span>Scan individual unit labels only. Product barcodes are rejected.</span>
      </div>
      {scanFeedback ? (
        <div className="mt-3">
          <ScanFeedbackBanner feedback={scanFeedback} />
        </div>
      ) : null}
    </section>
  );
}


function CompletedPackingState({
  orderPath,
  session,
}: {
  orderPath: string;
  session: InventoryPackingSession;
}) {
  return (
    <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-black text-emerald-700">
            <CheckCircle2 size={14} />
            Completed
          </span>
          <h2 className="mt-3 break-words font-mono text-lg font-black text-[#111827]">
            {session.po_number}
          </h2>
          <p className="mt-1 text-sm font-semibold text-[#6B7280]">
            {session.branch_name} · {session.completed_at ? `Completed ${formatDateTime(session.completed_at)}` : "Completed"}
          </p>
        </div>
        <Link
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-white px-3 text-xs font-bold text-[#374151] transition hover:bg-[#F8F9FA]"
          to={orderPath}
        >
          <ArrowLeft size={14} />
          Back
        </Link>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <ReviewMetric label="Packed units" value={`${session.packed_units_count}`} />
        <ReviewMetric label="Items" value={`${session.items.length}`} />
        <ReviewMetric label="Packed by" value={session.completed_by_name || "Head Office"} />
      </div>
      <div className="mt-5 overflow-hidden rounded-xl border border-black/[0.08]">
        <div className="border-b border-black/[0.06] bg-[#F8F9FA] px-4 py-2.5">
          <p className="text-[13px] font-black text-[#111827]">Packed Item Summary</p>
        </div>
        <div className="divide-y divide-black/[0.05]">
          {session.items.map((item) => (
            <div className="flex items-center justify-between gap-3 px-4 py-3" key={item.order_item_id}>
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-[#111827]">{item.item_name}</p>
                <p className="text-xs font-semibold text-[#6B7280]">{item.pack_description || formatQuantity(item.pack_size, item.unit)}</p>
              </div>
              <span className="shrink-0 text-sm font-black text-[#27AE60]">
                {item.packed_units}/{item.requested_units}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}


function ReviewMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-black/[0.06] bg-[#F8F9FA] px-3 py-3">
      <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#6B7280]">
        {label}
      </p>
      <p className="mt-1 truncate text-sm font-black text-[#111827]">
        {value}
      </p>
    </div>
  );
}


function ScanErrorToast({ feedback }: { feedback: ScanFeedback }) {
  return (
    <div className="ibc-toast-enter rounded-xl border border-red-200 bg-white px-4 py-3 shadow-[0_8px_24px_rgba(0,0,0,0.08)]">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
          <AlertCircle size={16} />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-black text-red-700">
            {feedback.title || "Barcode not recognised"}
          </p>
          <p className="mt-0.5 text-xs font-semibold text-[#6B7280]">
            {feedback.detail || "Barcode not recognised"}
          </p>
        </div>
      </div>
    </div>
  );
}


function CompactOrderHeader({
  orderPath,
  packedUnits,
  percentage,
  requestedUnits,
  session,
}: {
  orderPath: string;
  packedUnits: number;
  percentage: number;
  requestedUnits: number;
  session: InventoryPackingSession;
}) {
  return (
    <section className="rounded-xl border border-black/10 bg-white px-5 py-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words font-mono text-base font-black leading-tight text-[#111827]">
            {session.po_number}
          </h1>
          <p className="mt-1 text-xs font-semibold text-[#6B7280]">
            {session.branch_name} · Started {formatTime(session.started_at)}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <Link
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6B7280] transition hover:text-[#111827]"
            to={orderPath}
          >
            <ArrowLeft size={14} />
            Back
          </Link>
          <PackingStatusBadge status={session.status} />
        </div>
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-[#F3F4F6]">
        <div
          className="h-full rounded-full bg-[#27AE60] transition-all duration-[400ms] ease-out"
          style={{ width: `${percentage}%` }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-xs font-semibold text-[#6B7280]">
        <span>{packedUnits} of {requestedUnits} units packed</span>
        <span className="font-black text-[#C0392B]">{formatDecimal(percentage)}%</span>
      </div>
    </section>
  );
}


function CurrentItemFocusCard({
  activeIndex,
  animateRemaining,
  item,
  totalItems,
}: {
  activeIndex: number;
  animateRemaining: boolean;
  item: InventoryPackingOrderItem | null;
  totalItems: number;
}) {
  if (!item) {
    return (
      <section className="rounded-2xl border border-black/10 border-l-4 border-l-[#27AE60] bg-white p-6 text-center shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <CheckCircle2 className="mx-auto text-[#27AE60]" size={34} />
        <p className="mt-3 text-[10px] font-black uppercase tracking-[0.16em] text-[#F39C12]">
          Now Packing
        </p>
        <h2 className="mt-2 text-xl font-black text-[#111827]">
          All requested units are packed
        </h2>
        <p className="mt-1 text-sm font-semibold text-[#6B7280]">
          Complete packing when ready.
        </p>
      </section>
    );
  }

  const itemPercentage = item.requested_units > 0
    ? Math.min(100, (item.packed_units / item.requested_units) * 100)
    : 0;

  return (
    <section className="rounded-2xl border border-black/10 border-l-4 border-l-[#C0392B] bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#F39C12]">
          Now Packing
        </p>
        <p className="text-xs font-semibold text-[#6B7280]">
          Item {activeIndex + 1} of {totalItems}
        </p>
      </div>
      <h2 className="mt-4 text-[22px] font-black leading-tight text-[#111827]">
        {item.item_name}
      </h2>
      <p className="mt-1 text-sm font-semibold text-[#6B7280]">
        {item.pack_description || formatQuantity(item.pack_size, item.unit)}
      </p>
      <div className="mt-6 text-center">
        <p
          className={[
            "text-5xl font-black leading-none tabular-nums text-[#C0392B]",
            animateRemaining ? "ibc-remaining-pop" : "",
          ].join(" ")}
        >
          {item.remaining_units}
        </p>
        <p className="mt-1 text-[13px] font-semibold text-[#6B7280]">
          units remaining
        </p>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <div className="flex items-center justify-center gap-2 rounded-xl bg-[#27AE60]/10 px-3 py-2 text-sm font-black text-[#27AE60]">
          <CheckCircle2 size={16} />
          {item.packed_units} packed
        </div>
        <div className="flex items-center justify-center gap-2 rounded-xl bg-[#F8F9FA] px-3 py-2 text-sm font-black text-[#6B7280]">
          <Package size={16} />
          {item.requested_units} requested
        </div>
      </div>
      <div className="mt-5 flex items-center justify-between gap-3 text-xs font-semibold text-[#6B7280]">
        <span>Item progress</span>
        <span>{item.packed_units} / {item.requested_units} packed</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#F3F4F6]">
        <div
          className="h-full rounded-full bg-[#F39C12] transition-all duration-[400ms] ease-out"
          style={{ width: `${itemPercentage}%` }}
        />
      </div>
    </section>
  );
}


function ItemsChecklist({
  activeItemId,
  completedFlashIds,
  items,
}: {
  activeItemId: string | null;
  completedFlashIds: Set<string>;
  items: InventoryPackingOrderItem[];
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-black/10 bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-3">
        <h2 className="text-[13px] font-black text-[#111827]">Items to Pack</h2>
        <span className="rounded-full bg-[#F3F4F6] px-2.5 py-1 text-xs font-black text-[#6B7280]">
          {items.length} {items.length === 1 ? "item" : "items"}
        </span>
      </div>
      <div>
        {items.map((item) => (
          <ChecklistItemRow
            didJustComplete={completedFlashIds.has(item.order_item_id)}
            isActive={item.order_item_id === activeItemId}
            item={item}
            key={item.order_item_id}
          />
        ))}
      </div>
    </section>
  );
}


function ChecklistItemRow({
  didJustComplete,
  isActive,
  item,
}: {
  didJustComplete: boolean;
  isActive: boolean;
  item: InventoryPackingOrderItem;
}) {
  const isComplete = item.remaining_units === 0;
  const statusLabel = isComplete ? "fully packed" : isActive ? "in progress" : "waiting";
  const icon = isComplete ? (
    <CheckCircle2 size={18} />
  ) : isActive ? (
    <ScanLine size={18} />
  ) : (
    <PackageOpen size={18} />
  );
  return (
    <div
      className={[
        "flex items-center gap-3 border-b border-black/[0.05] px-4 py-3 last:border-b-0",
        isActive ? "border-l-2 border-l-[#C0392B] bg-[#C0392B]/[0.03]" : "",
        didJustComplete ? "ibc-complete-flash" : "",
      ].join(" ")}
    >
      <span
        className={[
          "shrink-0",
          isComplete ? "text-[#27AE60]" : isActive ? "text-[#C0392B]" : "text-[#9CA3AF]",
          didJustComplete ? "ibc-check-pop" : "",
        ].join(" ")}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={[
            "truncate text-[13px]",
            isComplete
              ? "font-semibold text-[#6B7280] line-through"
              : isActive
                ? "font-black text-[#111827]"
                : "font-semibold text-[#6B7280]",
          ].join(" ")}
        >
          {item.item_name}
        </p>
        <p
          className={[
            "mt-0.5 text-[11px] font-bold",
            isComplete ? "text-[#27AE60]" : isActive ? "text-[#F39C12]" : "text-[#9CA3AF]",
          ].join(" ")}
        >
          {statusLabel}
        </p>
      </div>
      <span
        className={[
          "shrink-0 text-[13px] font-black",
          isComplete ? "text-[#27AE60]" : isActive ? "text-[#F39C12]" : "text-[#6B7280]",
        ].join(" ")}
      >
        {item.packed_units}/{item.requested_units}
      </span>
    </div>
  );
}


function CameraScannerPanel({
  disabled,
  onClose,
  onScan,
  onSwitchToManual,
  totalUnitsScanned,
}: {
  disabled: boolean;
  onClose: () => void;
  onScan: (barcode: string) => Promise<PackingScanResult>;
  onSwitchToManual: () => void;
  totalUnitsScanned: number;
}) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isProcessingScanRef = useRef(false);
  const feedbackTimeoutRef = useRef<number | null>(null);
  const noDecodeTimeoutRef = useRef<number | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [isCameraRunning, setIsCameraRunning] = useState(false);
  const [isProcessingScan, setIsProcessingScan] = useState(false);
  const [isDecodingFile, setIsDecodingFile] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [lastDetectedBarcode, setLastDetectedBarcode] = useState("");
  const [scanFeedback, setScanFeedback] = useState<ScanFeedback | null>(null);
  const [pipelineStatus, setPipelineStatus] = useState<ScanPipelineStatus>("idle");
  const [showNoDecodeHint, setShowNoDecodeHint] = useState(false);

  useEffect(() => {
    return () => {
      if (feedbackTimeoutRef.current !== null) {
        window.clearTimeout(feedbackTimeoutRef.current);
      }
      if (noDecodeTimeoutRef.current !== null) {
        window.clearTimeout(noDecodeTimeoutRef.current);
      }
      void stopCamera();
    };
  }, []);

  function scheduleNoDecodeHint() {
    setShowNoDecodeHint(false);
    if (noDecodeTimeoutRef.current !== null) {
      window.clearTimeout(noDecodeTimeoutRef.current);
    }
    noDecodeTimeoutRef.current = window.setTimeout(() => {
      setShowNoDecodeHint(true);
      noDecodeTimeoutRef.current = null;
    }, 5500);
  }

  function clearNoDecodeHint() {
    setShowNoDecodeHint(false);
    if (noDecodeTimeoutRef.current !== null) {
      window.clearTimeout(noDecodeTimeoutRef.current);
      noDecodeTimeoutRef.current = null;
    }
  }

  function showScanFeedback(result: PackingScanResult) {
    setPipelineStatus(result.ok ? "success" : "error");
    setScanFeedback({
      title: result.title,
      detail: result.detail,
      tone: result.tone,
      barcode: result.barcode,
    });
    if (feedbackTimeoutRef.current !== null) {
      window.clearTimeout(feedbackTimeoutRef.current);
    }
    feedbackTimeoutRef.current = window.setTimeout(() => {
      setScanFeedback(null);
      feedbackTimeoutRef.current = null;
    }, result.ok ? 1400 : 1600);
  }

  async function startCamera() {
    if (disabled) return;
    if (isCameraRunning) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera scanning is not supported in this browser. Use manual entry instead.");
      return;
    }
    setCameraError("");
    try {
      if (scannerRef.current) {
        await stopCamera();
      }
      const readerReady = await waitForScannerElement(CAMERA_READER_ID);
      if (!readerReady) {
        setCameraError("Camera scanner is still loading. Close and open the scanner again.");
        return;
      }
      setPipelineStatus("waiting");
      scheduleNoDecodeHint();
      const scanner = new Html5Qrcode(CAMERA_READER_ID, {
        verbose: false,
        formatsToSupport: [
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.QR_CODE,
        ],
        useBarCodeDetectorIfSupported: true,
      });
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 20,
          qrbox: scannerQrbox,
          aspectRatio: 1.777778,
          disableFlip: true,
          videoConstraints: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        async (decodedText) => {
          const normalized = decodedText.trim();
          if (!normalized || isProcessingScanRef.current) return;
          setLastDetectedBarcode(normalized);
          setPipelineStatus("detected");
          clearNoDecodeHint();
          isProcessingScanRef.current = true;
          setIsProcessingScan(true);
          scannerRef.current?.pause(true);
          await waitForPipelineFrame();
          setPipelineStatus("checking");
          const result = await onScan(normalized);
          showScanFeedback(result);
          vibrateForScan(result.ok);
          const cooldown = result.ok ? SUCCESS_SCAN_COOLDOWN_MS : ERROR_SCAN_COOLDOWN_MS;
          window.setTimeout(() => {
            isProcessingScanRef.current = false;
            setIsProcessingScan(false);
            try {
              scannerRef.current?.resume();
            } catch {
              // Camera may already be stopped by the user.
            }
          }, cooldown);
        },
        () => undefined,
      );
      setIsCameraRunning(true);
    } catch {
      setCameraError("Camera access was blocked. You can allow permission or use manual entry.");
      setIsCameraRunning(false);
      scannerRef.current = null;
    }
  }

  async function stopCamera() {
    const scanner = scannerRef.current;
    if (!scanner) return;
    try {
      await scanner.stop();
    } catch {
      // Ignore stop errors when the camera has already stopped.
    }
    try {
      scanner.clear();
    } catch {
      // Ignore cleanup errors from browser media teardown.
    }
    scannerRef.current = null;
    isProcessingScanRef.current = false;
    setIsProcessingScan(false);
    setIsCameraRunning(false);
    setPipelineStatus("idle");
    clearNoDecodeHint();
  }

  async function closeScanner() {
    await stopCamera();
    onClose();
  }

  async function handleFileUpload(file: File | null) {
    if (!file || disabled || isDecodingFile) return;
    setIsDecodingFile(true);
    setCameraError("");
    clearNoDecodeHint();
    try {
      await stopCamera();
      const readerReady = await waitForScannerElement(CAMERA_READER_ID);
      if (!readerReady) {
        setCameraError("Barcode image scanner is still loading. Try manual entry.");
        return;
      }
      const scanner = new Html5Qrcode(CAMERA_READER_ID, {
        verbose: false,
        formatsToSupport: [
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.QR_CODE,
        ],
        useBarCodeDetectorIfSupported: true,
      });
      scannerRef.current = scanner;
      setPipelineStatus("waiting");
      const decodedText = await scanner.scanFile(file, true);
      const normalized = decodedText.trim();
      setLastDetectedBarcode(normalized);
      setPipelineStatus("detected");
      await waitForPipelineFrame();
      setPipelineStatus("checking");
      const result = await onScan(normalized);
      showScanFeedback(result);
      vibrateForScan(result.ok);
      try {
        scanner.clear();
      } catch {
        // Ignore cleanup errors after image decode.
      }
      scannerRef.current = null;
    } catch {
      setPipelineStatus("error");
      setCameraError("Could not decode a barcode from that image. Try better light or use manual entry.");
    } finally {
      try {
        scannerRef.current?.clear();
      } catch {
        // Ignore cleanup errors after image decode failure.
      }
      scannerRef.current = null;
      setIsDecodingFile(false);
      if (uploadInputRef.current) {
        uploadInputRef.current.value = "";
      }
    }
  }

  return (
    <section className="rounded-2xl border border-black/10 bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C0392B]/10 text-[#C0392B]">
            <Barcode size={20} />
          </div>
          <div>
          <h2 className="text-base font-black text-[#111827]">Scan Unit Barcode</h2>
          <p className="mt-1 text-sm font-semibold text-[#6B7280]">
            Scan individual unit labels for this PO.
          </p>
          </div>
        </div>
        <button
          className="inline-flex w-fit items-center gap-2 rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-bold text-[#374151] transition hover:bg-[#F8F9FA]"
          type="button"
          onClick={closeScanner}
        >
          <X size={16} />
          Close scanner
        </button>
      </div>
      {cameraError ? (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {cameraError}
        </div>
      ) : null}
      <ScanPipelineCard
        isCameraRunning={isCameraRunning}
        isDecodingFile={isDecodingFile}
        lastDetectedBarcode={lastDetectedBarcode}
        status={pipelineStatus}
      />
      {showNoDecodeHint ? (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
          Camera is open but no barcode detected yet. Try better light, move the barcode closer or farther, or use manual entry.
        </div>
      ) : null}
      <div className="relative mx-auto mt-4 max-w-[850px] overflow-hidden rounded-2xl border border-black/10 bg-gray-950 shadow-sm">
        <div className="min-h-[340px] w-full" id={CAMERA_READER_ID} />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-[150px] w-[min(calc(100%-40px),520px)] rounded-2xl border-4 border-[#E8B96A] shadow-[0_0_0_999px_rgba(0,0,0,0.25)]" />
        </div>
        <div className="absolute inset-x-4 bottom-4 rounded-xl bg-black/70 px-3 py-2 text-center text-xs font-bold text-white shadow-lg">
          Hold the unit barcode inside the frame.
        </div>
        {scanFeedback ? (
          <div className="absolute inset-x-3 top-1/2 z-10 flex -translate-y-1/2 justify-center sm:inset-x-6">
            <div
              className={[
                "flex max-w-xl items-start gap-3 rounded-3xl px-5 py-4 text-left shadow-2xl ring-1 sm:px-6 sm:py-5",
                scanFeedback.tone === "success"
                  ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                  : scanFeedback.tone === "warning"
                    ? "bg-amber-50 text-amber-800 ring-amber-200"
                    : "bg-red-50 text-red-800 ring-red-200",
              ].join(" ")}
            >
              <span className="mt-0.5 shrink-0">
                {scanFeedback.tone === "success" ? (
                  <CheckCircle2 size={30} />
                ) : scanFeedback.tone === "warning" ? (
                  <AlertTriangle size={30} />
                ) : (
                  <XCircle size={30} />
                )}
              </span>
              <span>
                <span className="block text-lg font-black leading-tight sm:text-xl">
                  {scanFeedback.tone === "success" ? "✓ " : ""}
                  {scanFeedback.title}
                </span>
                <span className="mt-1 block text-sm font-bold leading-snug sm:text-base">
                  {scanFeedback.detail}
                </span>
              </span>
            </div>
          </div>
        ) : null}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          className="inline-flex items-center gap-2 rounded-xl border border-[#C0392B] bg-[#C0392B] px-4 py-2 text-sm font-bold text-white shadow-[0_4px_14px_rgba(192,57,43,0.2)] transition hover:border-[#A93226] hover:bg-[#A93226] disabled:opacity-60"
          disabled={disabled || isCameraRunning}
          type="button"
          onClick={startCamera}
        >
          <Camera size={16} />
          Start camera
        </button>
        <button
          className="inline-flex items-center gap-2 rounded-xl border border-black/10 bg-white px-4 py-2 text-sm font-bold text-[#374151] transition hover:bg-[#F8F9FA] disabled:opacity-50"
          disabled={!isCameraRunning}
          type="button"
          onClick={stopCamera}
        >
          <StopCircle size={16} />
          Stop camera
        </button>
        <button
          className="inline-flex items-center gap-2 rounded-xl border border-black/10 bg-white px-4 py-2 text-sm font-bold text-[#374151] transition hover:bg-[#F8F9FA]"
          type="button"
          onClick={onSwitchToManual}
        >
          <Keyboard size={16} />
          Manual Entry
        </button>
        <button
          className="inline-flex items-center gap-2 rounded-xl border border-black/10 bg-white px-4 py-2 text-sm font-bold text-[#374151] transition hover:bg-[#F8F9FA] disabled:opacity-50"
          disabled={disabled || isDecodingFile}
          type="button"
          onClick={() => uploadInputRef.current?.click()}
        >
          <Upload size={16} />
          {isDecodingFile ? "Decoding..." : "Upload Barcode Image"}
        </button>
        <input
          accept="image/*"
          className="hidden"
          ref={uploadInputRef}
          type="file"
          onChange={(event) => void handleFileUpload(event.target.files?.[0] ?? null)}
        />
        <span className="inline-flex items-center rounded-xl border border-[#E8B96A]/30 bg-[#E8B96A]/15 px-3 py-2 text-sm font-bold text-[#7B241C]">
          {totalUnitsScanned} units packed
        </span>
        {isProcessingScan ? (
          <span className="inline-flex items-center rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700">
            Ready for next scan...
          </span>
        ) : null}
        {lastDetectedBarcode ? (
          <span className="inline-flex items-center rounded-xl bg-gray-100 px-3 py-2 text-sm font-bold text-gray-700">
            Last scanned: <span className="ml-1 font-mono">{lastDetectedBarcode}</span>
          </span>
        ) : null}
      </div>
      <p className="mt-3 text-sm font-semibold text-[#6B7280]">
        Hold barcode flat, 10-20 cm from the camera, in good light. If using a laptop camera, bring the barcode slowly closer or farther.
      </p>
      <p className="mt-1 text-sm font-bold text-[#7B241C]">
        Having trouble scanning? Enter barcode manually.
      </p>
    </section>
  );
}


function ManualEntryPanel({
  barcode,
  error,
  feedback,
  isSaving,
  onBarcodeChange,
  onClose,
  onSubmit,
  sessionActive,
}: {
  barcode: string;
  error: string;
  feedback: ScanFeedback | null;
  isSaving: boolean;
  onBarcodeChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  sessionActive: boolean;
}) {
  return (
    <section className="rounded-2xl border border-black/10 bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-base font-black text-[#111827]">Manual Entry</h2>
          <p className="mt-1 text-sm font-semibold text-[#6B7280]">
            Enter one individual unit barcode label when camera scanning cannot be used.
          </p>
        </div>
        <button
          className="inline-flex w-fit items-center gap-2 rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-bold text-[#374151] transition hover:bg-[#F8F9FA]"
          type="button"
          onClick={onClose}
        >
          <X size={16} />
          Close
        </button>
      </div>
      <form className="mt-4 grid gap-3 lg:grid-cols-[1fr_auto]" onSubmit={onSubmit}>
        <label className="grid gap-2 text-sm font-bold text-[#374151]">
          Unit barcode
          <input
            className="h-12 rounded-xl border border-black/10 bg-white px-4 text-sm font-bold uppercase tracking-wide text-[#111827] outline-none transition placeholder:normal-case placeholder:tracking-normal placeholder:text-gray-400 focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
            placeholder="Enter unit barcode, e.g. IBC000001-0005"
            value={barcode}
            onChange={(event) => onBarcodeChange(event.target.value.toUpperCase())}
          />
        </label>
        <button
          className="mt-auto inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#C0392B] bg-[#C0392B] px-5 text-sm font-bold text-white shadow-[0_4px_14px_rgba(192,57,43,0.2)] transition hover:border-[#A93226] hover:bg-[#A93226] disabled:opacity-60"
          disabled={isSaving || !sessionActive}
          type="submit"
        >
          <Plus size={17} />
          {isSaving ? "Adding..." : "Add Scan"}
        </button>
      </form>
      {feedback ? (
        <div className="mt-3">
          <ScanFeedbackBanner feedback={feedback} />
        </div>
      ) : null}
      {error ? (
        <p className="mt-3 text-sm font-semibold text-red-700">{error}</p>
      ) : null}
    </section>
  );
}


function ScanPipelineCard({
  isCameraRunning,
  isDecodingFile,
  lastDetectedBarcode,
  status,
}: {
  isCameraRunning: boolean;
  isDecodingFile: boolean;
  lastDetectedBarcode: string;
  status: ScanPipelineStatus;
}) {
  const content =
    status === "detected"
      ? {
          className: "border-blue-200 bg-blue-50 text-blue-800",
          title: `Detected: ${lastDetectedBarcode || "barcode"}`,
          detail: "Preparing to check inventory...",
        }
      : status === "checking"
        ? {
            className: "border-amber-200 bg-amber-50 text-amber-800",
            title: "Checking inventory...",
            detail: lastDetectedBarcode ? `Barcode: ${lastDetectedBarcode}` : "Sending barcode to packing validation.",
          }
        : status === "success"
          ? {
              className: "border-emerald-200 bg-emerald-50 text-emerald-800",
              title: "Packed successfully",
              detail: lastDetectedBarcode ? `Last detected: ${lastDetectedBarcode}` : "Ready for the next barcode.",
            }
          : status === "error"
            ? {
                className: "border-red-200 bg-red-50 text-red-800",
                title: "Scan needs attention",
                detail: lastDetectedBarcode ? `Last detected: ${lastDetectedBarcode}` : "Use the message on the scanner to continue.",
              }
            : {
                className: "border-gray-200 bg-gray-50 text-gray-700",
                title: isDecodingFile
                  ? "Checking uploaded image..."
                  : isCameraRunning
                    ? "Waiting for barcode..."
                    : "Waiting for barcode...",
                detail: isCameraRunning
                  ? "Hold a unit label in the frame."
                  : "Start camera, upload an image, or use manual entry.",
              };

  return (
    <div className={`mt-4 rounded-xl border px-4 py-3 text-sm font-bold ${content.className}`}>
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p>{content.title}</p>
          <p className="text-xs font-semibold opacity-80">{content.detail}</p>
        </div>
        {lastDetectedBarcode ? (
          <span className="font-mono text-xs font-extrabold">
            Last detected: {lastDetectedBarcode}
          </span>
        ) : null}
      </div>
    </div>
  );
}


function PackingStatusBadge({ status }: { status: string }) {
  const isInProgress = status === "IN_PROGRESS";
  const isCompleted = status === "COMPLETED";
  return (
    <span
      className={[
        "inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-extrabold",
        isCompleted
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : isInProgress
            ? "border-[#F39C12]/30 bg-[#F39C12]/10 text-[#B45309]"
            : "border-black/10 bg-[#F8F9FA] text-[#6B7280]",
      ].join(" ")}
    >
      <Clock size={14} />
      {formatStatus(status)}
    </span>
  );
}


function MasterBarcodeCard({ orderPath, session }: { orderPath: string; session: InventoryPackingSession }) {
  const labelRef = useRef<HTMLDivElement | null>(null);

  function printLabel() {
    const labelHtml = labelRef.current?.outerHTML;
    if (!labelHtml) {
      window.print();
      return;
    }
    const printWindow = window.open("", "_blank", "width=480,height=420");
    if (!printWindow) {
      window.print();
      return;
    }
    printWindow.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>IBC Package QR Label</title>
          <style>
            * { box-sizing: border-box; }
            @page {
              size: 100mm 70mm;
              margin: 0;
            }
            html,
            body {
              width: 100mm;
              height: 70mm;
              margin: 0;
              padding: 0;
              overflow: hidden;
              font-family: Arial, sans-serif;
              color: #111827;
              background: #ffffff;
            }
            body {
              display: block;
            }
            .print-label,
            .package-label {
              position: fixed;
              inset: 0;
              width: 100mm;
              height: 70mm;
              max-width: 100mm;
              max-height: 70mm;
              margin: 0;
              padding: 4mm;
              overflow: hidden;
              background: #ffffff;
              border: 0;
              border-radius: 0;
              page-break-before: avoid;
              page-break-after: avoid;
              page-break-inside: avoid;
              break-before: avoid;
              break-after: avoid;
              break-inside: avoid;
            }
            .label-grid {
              display: grid;
              grid-template-columns: 34mm 1fr;
              gap: 4mm;
              align-items: start;
              width: 100%;
            }
            .qr-box { display: flex; align-items: center; justify-content: center; background: white; }
            .qr-box svg {
              width: 32mm !important;
              height: 32mm !important;
              display: block;
            }
            .label-title {
              margin: 0;
              font-size: 10pt;
              line-height: 1.05;
              font-weight: 900;
              letter-spacing: 0.08em;
              color: #C0392B;
              text-transform: uppercase;
            }
            .package-code {
              margin: 1.5mm 0 0;
              max-width: 54mm;
              font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
              font-size: 9pt;
              line-height: 1.12;
              font-weight: 900;
              overflow-wrap: anywhere;
              word-break: break-word;
            }
            .meta {
              margin: 2mm 0 0;
              font-size: 7.6pt;
              line-height: 1.22;
              color: #374151;
              font-weight: 700;
            }
            .meta p { margin: 0 0 0.7mm; }
            .meta strong { color: #111827; }
            .summary {
              margin-top: 3mm;
              border-top: 0.25mm solid #E5E7EB;
              padding-top: 1.5mm;
              max-height: 13mm;
              overflow: hidden;
              font-size: 7pt;
              line-height: 1.22;
              color: #4B5563;
              font-weight: 700;
              page-break-inside: avoid;
              break-inside: avoid;
            }
            .summary p {
              margin: 0 0 0.7mm;
              max-width: 92mm;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }
            .summary p:nth-child(n+3) { display: none; }
            .no-print { display: none !important; }
            @media print {
              html,
              body {
                width: 100mm;
                height: 70mm;
                margin: 0;
                padding: 0;
                overflow: hidden;
              }
              body * {
                visibility: hidden;
              }
              .print-label,
              .print-label *,
              .package-label,
              .package-label * {
                visibility: visible;
              }
              .print-label,
              .package-label {
                position: fixed;
                inset: 0;
                width: 100mm;
                height: 70mm;
                margin: 0;
                padding: 4mm;
                page-break-before: avoid;
                page-break-after: avoid;
                page-break-inside: avoid;
                break-before: avoid;
                break-after: avoid;
                break-inside: avoid;
                overflow: hidden;
              }
            }
          </style>
        </head>
        <body>${labelHtml}</body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    window.setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 500);
  }

  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-700">
            Packing completed
          </p>
          <h2 className="mt-1 text-lg font-extrabold text-emerald-950">Master QR code generated</h2>
          <p className="mt-1 font-mono text-sm font-bold text-emerald-800">{session.master_barcode}</p>
        </div>
        <button className="btn btn-secondary" type="button" onClick={printLabel}>
          <Printer size={16} />
          Print Master Label
        </button>
        <Link className="btn btn-primary" to={orderPath}>
          <Truck size={16} />
          Dispatch to Branch
        </Link>
      </div>
      <p className="no-print mt-4 text-xs font-semibold text-emerald-800">
        For best print results, disable browser headers and footers and use no margins.
      </p>
      <div className="mt-5 w-fit rounded-xl border border-gray-300 bg-white p-4 print:shadow-none">
        <div className="print-label package-label w-[360px] max-w-full rounded-lg border border-gray-300 bg-white p-3" ref={labelRef}>
          <div className="label-grid grid grid-cols-[160px_1fr] gap-3">
            <div className="qr-box flex items-center justify-center rounded-md bg-white">
              <QRCodeSVG
                bgColor="#FFFFFF"
                fgColor="#000000"
                level="M"
                marginSize={1}
                size={160}
                value={session.master_barcode || ""}
              />
            </div>
            <div className="min-w-0">
              <p className="label-title text-xs font-black uppercase tracking-[0.16em] text-[#C0392B]">
                IBC Package
              </p>
              <p className="package-code mt-2 break-all font-mono text-sm font-black text-gray-950">
                {session.master_barcode}
              </p>
              <div className="meta mt-3 space-y-1 text-xs font-bold text-gray-600">
                <p><strong className="text-gray-950">PO:</strong> {session.po_number}</p>
                <p><strong className="text-gray-950">Branch:</strong> {session.branch_name}</p>
                <p><strong className="text-gray-950">Packed by:</strong> {session.completed_by_name || "Head Office"}</p>
                <p><strong className="text-gray-950">Packed at:</strong> {session.completed_at ? formatDateTime(session.completed_at) : "Recorded"}</p>
                <p><strong className="text-gray-950">Total units:</strong> {session.packed_units_count}</p>
              </div>
            </div>
          </div>
          <div className="summary mt-3 border-t border-gray-200 pt-2 text-[11px] font-semibold leading-snug text-gray-600">
            {(session.items ?? []).slice(0, 3).map((item) => (
              <p key={item.order_item_id}>
                {item.item_name}: {item.packed_units}/{item.requested_units} units
              </p>
            ))}
            {(session.items ?? []).length > 3 ? (
              <p>+ {(session.items ?? []).length - 3} more item types</p>
            ) : null}
          </div>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <InfoTile label="PO ID" value={session.po_number} />
        <InfoTile label="Branch" value={session.branch_name} />
        <InfoTile label="Packed By" value={session.completed_by_name || "Head Office"} />
        <InfoTile label="Packed At" value={session.completed_at ? formatDateTime(session.completed_at) : "Recorded"} />
      </div>
    </section>
  );
}


function PackedUnitsList({
  latestUnitId,
  units,
}: {
  latestUnitId: string | null;
  units: InventoryPackedUnit[];
}) {
  const [search, setSearch] = useState("");
  const filteredUnits = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    if (!normalizedSearch) return units;
    return units.filter((unit) =>
      `${unit.unit_barcode} ${unit.item_name} ${unit.scanned_by_name}`
        .toLowerCase()
        .includes(normalizedSearch),
    );
  }, [search, units]);

  return (
    <section className="mb-20 overflow-hidden rounded-xl border border-black/10 bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <div className="border-b border-black/[0.06] bg-[#F8F9FA] px-4 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[13px] font-black text-[#111827]">Packed Units</h2>
          <span className="rounded-full bg-white px-2.5 py-1 text-xs font-black text-[#6B7280]">
            {units.length} {units.length === 1 ? "unit" : "units"}
          </span>
        </div>
        {units.length > 0 ? (
          <label className="relative mt-2 block">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF]" size={14} />
            <input
              className="h-9 w-full rounded-lg border border-black/10 bg-white pl-9 pr-3 text-xs font-semibold text-[#111827] outline-none transition placeholder:text-[#9CA3AF] focus:border-[#C0392B]/30 focus:ring-2 focus:ring-[#C0392B]/10"
              placeholder="Search packed barcode or item"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
        ) : null}
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-[560px] text-left">
          <thead className="bg-[#F8F9FA]">
            <tr>
              <CompactTableHead>Barcode</CompactTableHead>
              <CompactTableHead>Item</CompactTableHead>
              <CompactTableHead align="right">Time</CompactTableHead>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {filteredUnits.length === 0 ? (
              <tr>
                <td className="px-4 py-8 text-center" colSpan={3}>
                  <PackageOpen className="mx-auto text-[#D1D5DB]" size={32} />
                  <p className="mt-3 text-[13px] font-bold text-[#6B7280]">
                    {units.length === 0 ? "No units scanned yet" : "No packed units match that search"}
                  </p>
                </td>
              </tr>
            ) : (
              filteredUnits.map((unit) => (
                <tr
                  className={[
                    "h-10 border-b border-black/[0.04] transition hover:bg-black/[0.01]",
                    unit.id === latestUnitId ? "ibc-row-enter" : "",
                  ].join(" ")}
                  key={unit.id}
                >
                  <td className="px-4 py-2.5">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-black text-[#111827]">
                      <Tag className="text-[#9CA3AF]" size={12} />
                      {unit.unit_barcode}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-xs font-bold text-[#111827]">
                    {unit.item_name}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs font-semibold text-[#6B7280]">
                    {formatTime(unit.scanned_at)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}


function ShortageModal({
  incompleteItems,
  isCompleting,
  onCancel,
  onChange,
  onConfirm,
  reason,
  session,
}: {
  incompleteItems: InventoryPackingOrderItem[];
  isCompleting: boolean;
  onCancel: () => void;
  onChange: (value: string) => void;
  onConfirm: () => void;
  reason: string;
  session: InventoryPackingSession;
}) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 px-4 py-8 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-black/10 bg-white shadow-2xl">
        <div className="border-b border-black/[0.08] px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-[#C0392B]">
              <AlertTriangle size={18} />
            </span>
            <div>
              <h3 className="text-lg font-black text-[#111827]">Close with shortage?</h3>
              <p className="mt-1 text-sm font-semibold text-[#6B7280]">
                Some requested units are not packed. This will close the packing task with a shortage record.
              </p>
            </div>
          </div>
        </div>
        <div className="space-y-4 p-5">
          <div className="grid gap-2 rounded-xl border border-black/[0.08] bg-[#F8F9FA] p-3 text-sm">
            <SummaryLine label="Order" value={session.po_number} />
            <SummaryLine label="Branch" value={session.branch_name} />
            <SummaryLine label="Packed" value={`${session.packed_units_count} of ${session.requested_units_count} units`} />
          </div>
          <div className="overflow-hidden rounded-xl border border-red-100">
            <div className="border-b border-red-100 bg-red-50 px-3 py-2">
              <p className="text-xs font-black uppercase tracking-[0.12em] text-red-700">Shortage Summary</p>
            </div>
            <div className="max-h-56 divide-y divide-red-50 overflow-y-auto">
              {incompleteItems.map((item) => (
                <div className="grid grid-cols-[1fr_auto] gap-3 px-3 py-3" key={item.order_item_id}>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black text-[#111827]">{item.item_name}</p>
                    <p className="mt-0.5 text-xs font-semibold text-[#6B7280]">
                      Requested {item.requested_units} · Packed {item.packed_units}
                    </p>
                  </div>
                  <span className="self-center rounded-full bg-red-50 px-2.5 py-1 text-xs font-black text-[#C0392B]">
                    Short {item.remaining_units}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <textarea
            className="min-h-24 w-full resize-none rounded-xl border border-black/10 px-3 py-2 text-sm font-semibold text-[#111827] outline-none transition placeholder:text-[#9CA3AF] focus:border-[#C0392B]/40 focus:ring-2 focus:ring-[#C0392B]/15"
            placeholder="Only 6 bags available in warehouse."
            value={reason}
            onChange={(event) => onChange(event.target.value)}
          />
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-black/[0.08] bg-[#F8F9FA] px-5 py-4 sm:flex-row sm:justify-end">
          <button
            className="inline-flex h-10 items-center justify-center rounded-lg border border-black/10 bg-white px-4 text-sm font-bold text-[#374151] transition hover:bg-white/70 disabled:opacity-60"
            disabled={isCompleting}
            type="button"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#C0392B] bg-[#C0392B] px-4 text-sm font-black text-white transition hover:bg-[#A93226] disabled:opacity-60"
            disabled={isCompleting || !reason.trim()}
            type="button"
            onClick={onConfirm}
          >
            <AlertTriangle size={15} />
            {isCompleting ? "Closing..." : "Close with Shortage"}
          </button>
        </div>
      </div>
    </div>
  );
}


function CompletePackingModal({
  isCompleting,
  onCancel,
  onConfirm,
  session,
}: {
  isCompleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  session: InventoryPackingSession;
}) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 px-4 py-8 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-black/10 bg-white shadow-2xl">
        <div className="border-b border-black/[0.08] px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[#27AE60]">
              <CheckCircle2 size={18} />
            </span>
            <div>
              <h3 className="text-lg font-black text-[#111827]">Complete packing?</h3>
              <p className="mt-1 text-sm font-semibold text-[#6B7280]">
                All requested units have been packed. Confirm to complete this packing task.
              </p>
            </div>
          </div>
        </div>
        <div className="space-y-3 p-5">
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3">
            <SummaryLine label="Packed units" value={`${session.packed_units_count}`} />
            <SummaryLine label="Requested units" value={`${session.requested_units_count}`} />
            <SummaryLine label="Items" value={`${session.items.length}`} />
            <SummaryLine label="Order" value={session.po_number} />
            <SummaryLine label="Branch" value={session.branch_name} />
          </div>
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-black/[0.08] bg-[#F8F9FA] px-5 py-4 sm:flex-row sm:justify-end">
          <button
            className="inline-flex h-10 items-center justify-center rounded-lg border border-black/10 bg-white px-4 text-sm font-bold text-[#374151] transition hover:bg-white/70 disabled:opacity-60"
            disabled={isCompleting}
            type="button"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#27AE60] bg-[#27AE60] px-4 text-sm font-black text-white transition hover:bg-[#219653] disabled:opacity-60"
            disabled={isCompleting}
            type="button"
            onClick={onConfirm}
          >
            <CheckCircle2 size={15} />
            {isCompleting ? "Completing..." : "Complete Packing"}
          </button>
        </div>
      </div>
    </div>
  );
}


function SummaryLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1 text-sm">
      <span className="font-semibold text-[#6B7280]">{label}</span>
      <span className="min-w-0 truncate text-right font-black text-[#111827]">{value}</span>
    </div>
  );
}


function ScanFeedbackBanner({ feedback }: { feedback: ScanFeedback }) {
  const className =
    feedback.tone === "success"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : feedback.tone === "warning"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : "border-red-200 bg-red-50 text-red-800";
  return (
    <div className={`rounded-xl border px-3 py-2 text-sm font-bold ${className}`}>
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p>{feedback.title}</p>
          <p className="text-xs font-semibold opacity-80">{feedback.detail}</p>
        </div>
        {feedback.barcode ? (
          <span className="font-mono text-xs font-extrabold">{feedback.barcode}</span>
        ) : null}
      </div>
    </div>
  );
}


function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-emerald-200 bg-white/80 p-3">
      <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-700/80">{label}</p>
      <p className="mt-1 break-words text-sm font-extrabold text-emerald-950">{value}</p>
    </div>
  );
}


function scannerQrbox(viewfinderWidth: number, viewfinderHeight: number) {
  return {
    width: Math.min(Math.max(viewfinderWidth * 0.8, 260), 420),
    height: Math.min(Math.max(viewfinderHeight * 0.34, 140), 180),
  };
}


function waitForScannerElement(elementId: string): Promise<boolean> {
  return new Promise((resolve) => {
    let attempts = 0;
    const check = () => {
      const element = document.getElementById(elementId);
      const bounds = element?.getBoundingClientRect();
      if (element && bounds && bounds.width > 0 && bounds.height > 0) {
        resolve(true);
        return;
      }
      attempts += 1;
      if (attempts >= 6) {
        resolve(false);
        return;
      }
      window.requestAnimationFrame(check);
    };
    window.requestAnimationFrame(check);
  });
}


function waitForPipelineFrame() {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 120);
  });
}


function CompactTableHead({
  align = "left",
  children,
}: {
  align?: "left" | "right";
  children: string;
}) {
  return (
    <th
      className={[
        "whitespace-nowrap px-4 py-2 text-[10px] font-black uppercase tracking-[0.14em] text-[#6B7280]",
        align === "right" ? "text-right" : "text-left",
      ].join(" ")}
    >
      {children}
    </th>
  );
}


function PackingMicroInteractionStyles() {
  return (
    <style>
      {`
        @keyframes ibcScanSuccessFlash {
          0% { background-color: #FFFFFF; box-shadow: 0 1px 3px rgba(0,0,0,0.06); }
          45% { background-color: rgba(39,174,96,0.08); box-shadow: 0 0 0 3px rgba(39,174,96,0.10), 0 1px 3px rgba(0,0,0,0.06); }
          100% { background-color: #FFFFFF; box-shadow: 0 1px 3px rgba(0,0,0,0.06); }
        }
        @keyframes ibcScanErrorFlash {
          0% { background-color: #FFFFFF; box-shadow: 0 1px 3px rgba(0,0,0,0.06); }
          45% { background-color: rgba(220,38,38,0.08); box-shadow: 0 0 0 3px rgba(220,38,38,0.10), 0 1px 3px rgba(0,0,0,0.06); }
          100% { background-color: #FFFFFF; box-shadow: 0 1px 3px rgba(0,0,0,0.06); }
        }
        @keyframes ibcRemainingPop {
          0% { transform: scale(1); opacity: 1; }
          45% { transform: scale(1.08); opacity: 0.94; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes ibcRowEnter {
          0% { opacity: 0; transform: translateY(-8px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes ibcCompleteFlash {
          0% { background-color: rgba(39,174,96,0.12); }
          100% { background-color: transparent; }
        }
        @keyframes ibcCheckPop {
          0% { transform: scale(0.78); opacity: 0.5; }
          60% { transform: scale(1.18); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes ibcToastEnter {
          0% { opacity: 0; transform: translateY(-6px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes ibcBottomAction {
          0% { opacity: 0; transform: translateY(4px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        .ibc-scan-flash-success { animation: ibcScanSuccessFlash 220ms ease-out; }
        .ibc-scan-flash-error { animation: ibcScanErrorFlash 220ms ease-out; }
        .ibc-remaining-pop { animation: ibcRemainingPop 220ms ease-out; transform-origin: center; }
        .ibc-row-enter { animation: ibcRowEnter 220ms ease-out; }
        .ibc-complete-flash { animation: ibcCompleteFlash 760ms ease-out; }
        .ibc-check-pop { animation: ibcCheckPop 260ms ease-out; transform-origin: center; }
        .ibc-toast-enter { animation: ibcToastEnter 160ms ease-out; }
        .ibc-bottom-action { animation: ibcBottomAction 180ms ease-out; }
      `}
    </style>
  );
}


function Notice({ message, tone }: { message: string; tone: "success" | "error" }) {
  return (
    <div className={[
      "rounded-2xl border px-4 py-3 text-sm font-bold",
      tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700",
    ].join(" ")}>
      {message}
    </div>
  );
}


function scanErrorFeedback(message: string, barcode: string): ScanFeedback {
  const normalizedMessage = message.toLowerCase();
  const isProductBarcodeMessage =
    normalizedMessage.includes("product barcode") ||
    normalizedMessage.includes("individual unit barcode");
  const isDuplicateMessage =
    normalizedMessage.includes("already packed") ||
    normalizedMessage.includes("already scanned") ||
    normalizedMessage.includes("duplicate");
  const isNotFoundMessage =
    normalizedMessage.includes("not found") ||
    normalizedMessage.includes("not recognised") ||
    normalizedMessage.includes("not recognized");
  const isWrongItemMessage =
    normalizedMessage.includes("wrong product") ||
    normalizedMessage.includes("wrong item") ||
    normalizedMessage.includes("current item");
  return {
    tone: isProductBarcodeMessage ? "warning" : "error",
    title: isProductBarcodeMessage
      ? "Scan unit barcode"
      : isDuplicateMessage
        ? "Already packed"
        : isNotFoundMessage
          ? "Barcode not recognised"
          : isWrongItemMessage
            ? "Wrong item for this step"
            : "Scan rejected",
    detail: isProductBarcodeMessage
      ? "Please scan the individual unit barcode label, not the product barcode."
      : message,
    barcode,
  };
}


function vibrateForScan(success: boolean) {
  if (!("vibrate" in navigator)) return;
  try {
    navigator.vibrate(success ? 80 : [80, 40, 80]);
  } catch {
    // Some browsers expose vibrate but block it without user activation.
  }
}


function formatQuantity(value: string | null | undefined, unit: InventoryUnit) {
  if (value === undefined || value === null || value === "") return "Not set";
  return `${formatDecimal(value)} ${unit === "UNITS" ? "Units" : unit}`;
}


function formatStatus(status: string) {
  return status
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}


function formatDecimal(value: string | number) {
  const number = Number(value);
  if (Number.isNaN(number)) return String(value);
  return new Intl.NumberFormat("en-GB", {
    maximumFractionDigits: 2,
    minimumFractionDigits: number % 1 === 0 ? 0 : 2,
  }).format(number);
}


function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}


function formatTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}
