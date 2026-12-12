import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Keyboard,
  PackageCheck,
  Plus,
  RefreshCw,
  StopCircle,
  X,
  XCircle,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import {
  completeReceivingSession,
  getReceivingSession,
  recordReceivingScan,
} from "../../services/inventoryService";
import type {
  InventoryReceivedUnit,
  InventoryReceivingOrderItem,
  InventoryReceivingSession,
  InventoryReceivingSessionStatus,
  InventoryUnit,
  RecordReceivingScanResponse,
} from "../../types/inventory";


type ScanMethod = "camera" | "manual" | null;
type ScanFeedbackTone = "success" | "error" | "warning";
type ScanResult = {
  ok: boolean;
  tone: ScanFeedbackTone;
  title: string;
  detail: string;
  message: string;
  barcode?: string;
  response?: RecordReceivingScanResponse;
};

const CAMERA_READER_ID = "receiving-camera-reader";
const SUCCESS_SCAN_COOLDOWN_MS = 850;
const ERROR_SCAN_COOLDOWN_MS = 700;


export default function BranchReceivingPage() {
  const navigate = useNavigate();
  const { orderId, sessionId } = useParams();
  const [session, setSession] = useState<InventoryReceivingSession | null>(null);
  const [barcode, setBarcode] = useState("");
  const [activeMethod, setActiveMethod] = useState<ScanMethod>(null);
  const [scannedUnitBarcodes, setScannedUnitBarcodes] = useState<Set<string>>(() => new Set());
  const scannedUnitBarcodesRef = useRef<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [error, setError] = useState("");
  const [inlineError, setInlineError] = useState("");
  const [success, setSuccess] = useState("");
  const [missingModalOpen, setMissingModalOpen] = useState(false);
  const [missingReason, setMissingReason] = useState("");

  async function loadSession(options: { silent?: boolean } = {}) {
    if (!sessionId) {
      setError("Missing receiving session.");
      setIsLoading(false);
      return;
    }
    if (!options.silent) setIsLoading(true);
    setError("");
    try {
      const nextSession = await getReceivingSession(sessionId);
      const nextBarcodes = new Set(
        nextSession.received_units.map((unit) => normalizeBarcode(unit.unit_barcode)),
      );
      setSession(nextSession);
      scannedUnitBarcodesRef.current = nextBarcodes;
      setScannedUnitBarcodes(nextBarcodes);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load receiving session.",
      );
    } finally {
      if (!options.silent) setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadSession();
  }, [sessionId]);

  const remainingItems = useMemo(
    () => (session?.items ?? []).filter((item) => item.remaining_units > 0),
    [session],
  );
  const progressPercent = Number(session?.completion_percentage ?? 0);
  const canCompleteClean = session?.status === "IN_PROGRESS" && (session?.remaining_units_count ?? 0) === 0;
  const canCloseMissing = session?.status === "IN_PROGRESS" && (session?.remaining_units_count ?? 0) > 0;

  async function recordBarcode(
    barcodeValue: string,
    source: "camera" | "manual",
  ): Promise<ScanResult> {
    const normalizedBarcode = normalizeBarcode(barcodeValue);
    if (!sessionId || !normalizedBarcode) {
      return scanFailure("Enter a unit barcode to scan.", source, "error");
    }
    if (isProductBarcode(normalizedBarcode)) {
      return scanFailure(
        "Please scan the individual unit barcode label, not the product barcode.",
        source,
        "warning",
        normalizedBarcode,
        "Scan unit barcode",
        "Product barcode rejected.",
      );
    }
    if (scannedUnitBarcodesRef.current.has(normalizedBarcode)) {
      return scanFailure(
        "This unit is already scanned for receiving.",
        source,
        "error",
        normalizedBarcode,
        "Already scanned",
        "This unit is already scanned for receiving.",
      );
    }
    setIsSaving(true);
    setError("");
    setInlineError("");
    setSuccess("");
    try {
      const response = await recordReceivingScan(sessionId, normalizedBarcode);
      scannedUnitBarcodesRef.current = new Set(scannedUnitBarcodesRef.current);
      scannedUnitBarcodesRef.current.add(normalizedBarcode);
      setScannedUnitBarcodes((previous) => {
        const next = new Set(previous);
        next.add(normalizedBarcode);
        return next;
      });
      setSession(response.session);
      const unit = response.received_unit;
      const message = unit
        ? `${unit.unit_barcode} received for ${unit.item_name}.`
        : response.message;
      setSuccess(message);
      await loadSession({ silent: source === "camera" });
      return {
        ok: true,
        tone: "success",
        title: "Scan accepted",
        detail: unit ? `${unit.item_name} · ${unit.unit_barcode}` : response.message,
        message,
        barcode: unit?.unit_barcode ?? normalizedBarcode,
        response,
      };
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : "Unable to record receiving scan.";
      if (message.includes("product barcode")) {
        return scanFailure(message, source, "warning", normalizedBarcode, "Scan unit barcode", message);
      }
      if (message.includes("already scanned")) {
        return scanFailure(message, source, "error", normalizedBarcode, "Already scanned", message);
      }
      if (message.includes("not dispatched")) {
        return scanFailure(message, source, "error", normalizedBarcode, "Wrong package unit", message);
      }
      return scanFailure(message, source, "error", normalizedBarcode);
    } finally {
      setIsSaving(false);
    }
  }

  function scanFailure(
    message: string,
    source: "camera" | "manual",
    tone: ScanFeedbackTone,
    barcodeValue?: string,
    title = "Barcode not recognised",
    detail = message,
  ): ScanResult {
    if (source === "manual") {
      setInlineError(message);
    } else {
      setError(message);
    }
    return {
      ok: false,
      tone,
      title,
      detail,
      message,
      barcode: barcodeValue,
    };
  }

  async function submitManualScan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const response = await recordBarcode(barcode, "manual");
    if (response.ok) setBarcode("");
  }

  async function completeClean() {
    if (!sessionId) return;
    setIsCompleting(true);
    setError("");
    try {
      const response = await completeReceivingSession(sessionId, { close_with_missing: false });
      navigate(`/branch-manager/orders/${response.order.id}`);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to complete receiving.",
      );
    } finally {
      setIsCompleting(false);
    }
  }

  async function completeWithMissing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sessionId || !missingReason.trim()) return;
    setIsCompleting(true);
    setError("");
    try {
      const response = await completeReceivingSession(sessionId, {
        close_with_missing: true,
        missing_reason: missingReason.trim(),
      });
      navigate(`/branch-manager/orders/${response.order.id}`);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to close receiving with missing items.",
      );
    } finally {
      setIsCompleting(false);
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-32 animate-pulse rounded-2xl bg-gray-100" />
        <div className="h-72 animate-pulse rounded-2xl bg-gray-100" />
      </div>
    );
  }

  if (error && !session) {
    return <ScanError message={error} orderId={orderId} />;
  }

  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <Link
            className="inline-flex items-center gap-2 text-sm font-bold text-gray-600 transition hover:text-[#C0392B]"
            to={`/branch-manager/orders/${orderId ?? session?.order_id ?? ""}`}
          >
            <ArrowLeft size={17} />
            Back to Order
          </Link>
          <p className="mt-4 text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
            Branch Receiving
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-gray-950">
            Receiving Order
          </h1>
          <p className="mt-2 text-sm font-semibold text-gray-700">
            {session?.po_number} · {session?.branch_name} · Master QR code{" "}
            <span className="font-mono">{session?.master_barcode}</span>
          </p>
        </div>
        <button
          className="inline-flex w-fit items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
          disabled={isLoading}
          type="button"
          onClick={() => void loadSession()}
        >
          <RefreshCw className={isLoading ? "animate-spin" : ""} size={16} />
          Refresh
        </button>
      </div>

      {success ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
          {success}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {error}
        </div>
      ) : null}

      <SessionSummary progressPercent={progressPercent} session={session} />

      <ExpectedItemsSection items={session?.items ?? []} />

      <section className="rounded-2xl border border-[#E8B96A]/35 bg-[#E8B96A]/10 p-5">
        <h2 className="text-lg font-extrabold text-gray-950">Receiving scanner</h2>
        <p className="mt-1 text-sm font-semibold text-gray-700">
          Scan every individual unit barcode label inside the package. Product barcodes and units not dispatched for this order are rejected.
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <ScanMethodCard
          active={activeMethod === "camera"}
          description="Use this device camera to scan individual unit labels."
          icon={<Camera size={24} />}
          title="Scan with Camera"
          onClick={() => setActiveMethod("camera")}
        />
        <ScanMethodCard
          active={activeMethod === "manual"}
          description="Type one individual unit barcode if camera scanning is unavailable."
          icon={<Keyboard size={24} />}
          title="Manual Entry"
          onClick={() => setActiveMethod("manual")}
        />
      </section>

      {activeMethod === "camera" ? (
        <CameraScannerPanel
          disabled={isSaving || session?.status !== "IN_PROGRESS"}
          totalUnitsScanned={scannedUnitBarcodes.size}
          onClose={() => setActiveMethod(null)}
          onScan={(decodedBarcode) => recordBarcode(decodedBarcode, "camera")}
          onSwitchToManual={() => setActiveMethod("manual")}
        />
      ) : null}

      {activeMethod === "manual" ? (
        <ManualEntryPanel
          barcode={barcode}
          error={inlineError}
          isSaving={isSaving}
          sessionActive={session?.status === "IN_PROGRESS"}
          onBarcodeChange={setBarcode}
          onClose={() => {
            setActiveMethod(null);
            setInlineError("");
          }}
          onSubmit={submitManualScan}
        />
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <ReceivedUnitsSection units={session?.received_units ?? []} />
        <MissingPreviewSection items={remainingItems} session={session} />
      </div>

      <section className="sticky bottom-4 rounded-2xl border border-gray-200 bg-white/95 p-4 shadow-lg backdrop-blur">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-gray-500">
            Complete receiving after every dispatched unit has been scanned.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Link className="btn btn-secondary" to={`/branch-manager/orders/${orderId ?? session?.order_id ?? ""}`}>
              Back to Order
            </Link>
            <button
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 px-4 py-2 text-sm font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-60"
              disabled={isCompleting || !canCloseMissing}
              type="button"
              onClick={() => setMissingModalOpen(true)}
            >
              <AlertTriangle size={16} />
              Close with Missing Items
            </button>
            <button
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#3D0F0F] bg-[#C0392B] px-4 py-2 text-sm font-bold !text-white transition hover:bg-[#A93226] disabled:!text-white disabled:opacity-60 [&_svg]:!text-white"
              disabled={isCompleting || !canCompleteClean}
              type="button"
              onClick={completeClean}
            >
              <PackageCheck size={16} />
              {isCompleting ? "Completing..." : "Complete Receiving"}
            </button>
          </div>
        </div>
      </section>

      {missingModalOpen && session ? (
        <MissingCloseModal
          isSubmitting={isCompleting}
          reason={missingReason}
          session={session}
          onCancel={() => setMissingModalOpen(false)}
          onReasonChange={setMissingReason}
          onSubmit={completeWithMissing}
        />
      ) : null}
    </div>
  );
}


function SessionSummary({
  progressPercent,
  session,
}: {
  progressPercent: number;
  session: InventoryReceivingSession | null;
}) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-gray-950">Receiving Progress</h2>
          <p className="mt-1 text-sm font-medium text-gray-600">
            {session?.received_units_count ?? 0} of {session?.expected_units_count ?? 0} dispatched units scanned.
          </p>
        </div>
        <StatusBadge status={session?.status ?? "IN_PROGRESS"} />
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-4">
        <SummaryTile label="Expected Units" value={session?.expected_units_count ?? 0} />
        <SummaryTile label="Scanned Units" value={session?.received_units_count ?? 0} />
        <SummaryTile label="Missing Units" value={session?.remaining_units_count ?? 0} tone="amber" />
        <SummaryTile label="Progress" value={`${Math.round(progressPercent)}%`} />
      </div>
      <div className="mt-5">
        <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wide text-gray-500">
          <span>Progress</span>
          <span>{Math.round(progressPercent)}%</span>
        </div>
        <div className="mt-2 h-3 rounded-full bg-gray-100">
          <div
            className="h-3 rounded-full bg-[#C0392B] transition-all"
            style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
          />
        </div>
      </div>
    </section>
  );
}


function ExpectedItemsSection({ items }: { items: InventoryReceivingOrderItem[] }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-extrabold text-gray-950">Expected Items</h2>
      <div className="mt-4 space-y-3">
        {items.map((item) => {
          const percent = item.expected_units > 0 ? (item.received_units / item.expected_units) * 100 : 0;
          return (
            <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4" key={item.item_id}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-sm font-extrabold text-gray-950">{item.item_name}</p>
                  <p className="mt-1 text-xs font-semibold text-gray-500">
                    {item.pack_description || "No pack description"} · Pack size {formatQuantity(item.pack_size, item.unit)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Pill tone="gray">Expected {item.expected_units}</Pill>
                  <Pill tone="green">Scanned {item.received_units}</Pill>
                  <Pill tone={item.remaining_units > 0 ? "amber" : "green"}>Missing {item.remaining_units}</Pill>
                </div>
              </div>
              <div className="mt-3 h-2 rounded-full bg-white">
                <div
                  className="h-2 rounded-full bg-[#C0392B]"
                  style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}


function ScanMethodCard({
  active,
  description,
  icon,
  onClick,
  title,
}: {
  active: boolean;
  description: string;
  icon: ReactNode;
  onClick: () => void;
  title: string;
}) {
  return (
    <button
      className={[
        "rounded-2xl border p-5 text-left shadow-sm transition",
        active
          ? "border-[#C0392B] bg-[#C0392B]/5 ring-2 ring-[#C0392B]/15"
          : "border-gray-200 bg-white hover:border-[#E8B96A]/70 hover:bg-[#E8B96A]/10",
      ].join(" ")}
      type="button"
      onClick={onClick}
    >
      <div className="flex items-start gap-4">
        <div
          className={[
            "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl",
            active ? "bg-[#C0392B] !text-white [&_svg]:!text-white" : "bg-[#E8B96A]/15 text-[#C0392B]",
          ].join(" ")}
        >
          {icon}
        </div>
        <div>
          <p className="text-lg font-extrabold text-gray-950">{title}</p>
          <p className="mt-1 text-sm font-semibold text-gray-600">{description}</p>
        </div>
      </div>
    </button>
  );
}


function scannerQrbox(viewfinderWidth: number, viewfinderHeight: number) {
  return {
    width: Math.min(Math.max(viewfinderWidth - 48, 260), 360),
    height: Math.min(Math.max(viewfinderHeight * 0.42, 160), 210),
  };
}


function CameraScannerPanel({
  disabled,
  totalUnitsScanned,
  onClose,
  onScan,
  onSwitchToManual,
}: {
  disabled: boolean;
  totalUnitsScanned: number;
  onClose: () => void;
  onScan: (barcode: string) => Promise<ScanResult>;
  onSwitchToManual: () => void;
}) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isProcessingScanRef = useRef(false);
  const feedbackTimeoutRef = useRef<number | null>(null);
  const [isCameraRunning, setIsCameraRunning] = useState(false);
  const [isProcessingScan, setIsProcessingScan] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [lastDetectedBarcode, setLastDetectedBarcode] = useState("");
  const [scanFeedback, setScanFeedback] = useState<{
    title: string;
    detail: string;
    tone: ScanFeedbackTone;
    barcode?: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimeoutRef.current !== null) window.clearTimeout(feedbackTimeoutRef.current);
      void stopCamera();
    };
  }, []);

  function showScanFeedback(result: ScanResult) {
    setScanFeedback({
      title: result.title,
      detail: result.detail,
      tone: result.tone,
      barcode: result.barcode,
    });
    if (feedbackTimeoutRef.current !== null) window.clearTimeout(feedbackTimeoutRef.current);
    feedbackTimeoutRef.current = window.setTimeout(() => {
      setScanFeedback(null);
      feedbackTimeoutRef.current = null;
    }, result.ok ? 1400 : 1600);
  }

  async function startCamera() {
    if (disabled) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera scanning is not supported in this browser. Use manual entry instead.");
      return;
    }
    setCameraError("");
    try {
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
          isProcessingScanRef.current = true;
          setIsProcessingScan(true);
          scannerRef.current?.pause(true);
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
              // Camera may already be stopped.
            }
          }, cooldown);
        },
        () => undefined,
      );
      setIsCameraRunning(true);
    } catch {
      setCameraError("Camera access was blocked. You can allow permission or use manual entry.");
      setIsCameraRunning(false);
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
  }

  async function closeScanner() {
    await stopCamera();
    onClose();
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-gray-950">Camera Scan</h2>
          <p className="mt-1 text-sm font-semibold text-gray-600">
            Point the camera at the individual unit barcode label, e.g. IBC000001-0005.
          </p>
        </div>
        <button
          className="inline-flex w-fit items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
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
      <div className="relative mt-4 overflow-hidden rounded-2xl border border-gray-200 bg-gray-950">
        <div className="min-h-[340px] w-full" id={CAMERA_READER_ID} />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-[180px] w-[min(calc(100%-48px),360px)] rounded-2xl border-4 border-[#E8B96A] shadow-[0_0_0_999px_rgba(0,0,0,0.25)]" />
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
          className="inline-flex items-center gap-2 rounded-xl border border-[#C0392B] bg-[#C0392B] px-4 py-2 text-sm font-bold !text-white transition hover:border-[#A93226] hover:bg-[#A93226] disabled:!text-white disabled:opacity-60 [&_svg]:!text-white"
          disabled={disabled || isCameraRunning}
          type="button"
          onClick={startCamera}
        >
          <Camera size={16} />
          Start camera
        </button>
        <button
          className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2 text-sm font-bold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
          disabled={!isCameraRunning}
          type="button"
          onClick={stopCamera}
        >
          <StopCircle size={16} />
          Stop camera
        </button>
        <button
          className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
          type="button"
          onClick={onSwitchToManual}
        >
          <Keyboard size={16} />
          Manual Entry
        </button>
        <span className="inline-flex items-center rounded-xl bg-[#E8B96A]/15 px-3 py-2 text-sm font-bold text-[#7B241C]">
          {totalUnitsScanned} units scanned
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
    </section>
  );
}


function ManualEntryPanel({
  barcode,
  error,
  isSaving,
  onBarcodeChange,
  onClose,
  onSubmit,
  sessionActive,
}: {
  barcode: string;
  error: string;
  isSaving: boolean;
  onBarcodeChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  sessionActive: boolean;
}) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-gray-950">Manual Entry</h2>
          <p className="mt-1 text-sm font-semibold text-gray-600">
            Enter one individual unit barcode label.
          </p>
        </div>
        <button
          className="inline-flex w-fit items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
          type="button"
          onClick={onClose}
        >
          <X size={16} />
          Close
        </button>
      </div>
      <form className="mt-4 grid gap-3 lg:grid-cols-[1fr_auto]" onSubmit={onSubmit}>
        <label className="grid gap-2 text-sm font-bold text-gray-700">
          Unit barcode
          <input
            className="h-12 rounded-xl border border-gray-200 bg-white px-4 text-sm font-bold uppercase tracking-wide text-gray-900 outline-none transition placeholder:normal-case placeholder:tracking-normal placeholder:text-gray-400 focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
            placeholder="Enter unit barcode, e.g. IBC000001-0001"
            value={barcode}
            onChange={(event) => onBarcodeChange(event.target.value.toUpperCase())}
          />
        </label>
        <button
          className="mt-auto inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#C0392B] bg-[#C0392B] px-5 text-sm font-bold !text-white transition hover:border-[#A93226] hover:bg-[#A93226] disabled:!text-white disabled:opacity-60 [&_svg]:!text-white"
          disabled={isSaving || !sessionActive}
          type="submit"
        >
          <Plus size={17} />
          {isSaving ? "Adding..." : "Add Scan"}
        </button>
      </form>
      {error ? <p className="mt-3 text-sm font-semibold text-red-700">{error}</p> : null}
    </section>
  );
}


function ReceivedUnitsSection({ units }: { units: InventoryReceivedUnit[] }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-extrabold text-gray-950">Received Units</h2>
      <div className="mt-4 overflow-x-auto">
        <table className="min-w-[720px] divide-y divide-gray-200 text-left">
          <thead className="bg-gray-50">
            <tr>
              <TableHead>Barcode</TableHead>
              <TableHead>Item</TableHead>
              <TableHead>Scanned At</TableHead>
              <TableHead>Scanned By</TableHead>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {units.length === 0 ? (
              <tr>
                <td className="px-4 py-8 text-center text-sm font-semibold text-gray-500" colSpan={4}>
                  No unit labels scanned yet.
                </td>
              </tr>
            ) : (
              units.map((unit) => (
                <tr className="hover:bg-gray-50/70" key={unit.id}>
                  <td className="px-4 py-4 font-mono text-sm font-bold text-gray-950">{unit.unit_barcode}</td>
                  <td className="px-4 py-4 text-sm font-bold text-gray-950">{unit.item_name}</td>
                  <td className="px-4 py-4 text-sm font-semibold text-gray-600">{formatDateTime(unit.received_at)}</td>
                  <td className="px-4 py-4 text-sm font-semibold text-gray-600">{unit.received_by_name || "-"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}


function MissingPreviewSection({
  items,
  session,
}: {
  items: InventoryReceivingOrderItem[];
  session: InventoryReceivingSession | null;
}) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-extrabold text-gray-950">Missing Units Remaining</h2>
      <div className="mt-4 space-y-3">
        {items.length === 0 ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-8 text-center">
            <CheckCircle2 className="mx-auto text-emerald-600" size={34} />
            <p className="mt-3 text-sm font-semibold text-emerald-700">
              No missing units remaining.
            </p>
          </div>
        ) : (
          items.map((item) => (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4" key={item.item_id}>
              <p className="text-sm font-extrabold text-amber-950">{item.item_name}</p>
              <p className="mt-1 text-xs font-bold text-amber-700">
                {item.remaining_units} unit labels still need to be scanned.
              </p>
              {item.remaining_unit_barcodes?.length ? (
                <div className="mt-3 max-h-32 space-y-1 overflow-y-auto rounded-xl border border-amber-200 bg-white/80 p-2">
                  {item.remaining_unit_barcodes.map((barcode) => (
                    <p className="font-mono text-xs font-bold text-amber-950" key={barcode}>
                      {barcode}
                    </p>
                  ))}
                </div>
              ) : null}
            </div>
          ))
        )}
      </div>
      {session?.discrepancy_case ? (
        <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm font-extrabold text-red-950">
            Case {session.discrepancy_case.case_number}
          </p>
          <p className="mt-1 text-xs font-bold text-red-700">
            Missing barcodes: {session.discrepancy_case.missing_unit_barcodes.join(", ") || "-"}
          </p>
        </div>
      ) : null}
    </section>
  );
}


function MissingCloseModal({
  isSubmitting,
  onCancel,
  onReasonChange,
  onSubmit,
  reason,
  session,
}: {
  isSubmitting: boolean;
  onCancel: () => void;
  onReasonChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  reason: string;
  session: InventoryReceivingSession;
}) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#A93226]/65 px-4 py-8 backdrop-blur-sm">
      <form className="w-full max-w-xl rounded-2xl bg-white shadow-2xl" onSubmit={onSubmit}>
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-5 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-gray-950">Close receiving with missing items?</h3>
            <p className="mt-1 text-sm font-semibold text-gray-600">
              This will close the order with a discrepancy case for Operations review.
            </p>
          </div>
          <button className="rounded-xl p-2 text-gray-500 transition hover:bg-gray-100" type="button" onClick={onCancel}>
            <X size={18} />
          </button>
        </div>
        <div className="space-y-4 p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <SummaryTile label="Expected Units" value={session.expected_units_count} />
            <SummaryTile label="Scanned Units" value={session.received_units_count} />
            <SummaryTile label="Missing Units" value={session.remaining_units_count} tone="amber" />
          </div>
          <label className="grid gap-2 text-sm font-bold text-gray-700">
            Reason for missing items
            <textarea
              className="min-h-28 rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
              placeholder="Required"
              value={reason}
              onChange={(event) => onReasonChange(event.target.value)}
            />
          </label>
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-gray-200 px-5 py-4 sm:flex-row sm:justify-end">
          <button className="btn btn-secondary" disabled={isSubmitting} type="button" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={isSubmitting || !reason.trim()} type="submit">
            <AlertTriangle size={16} />
            {isSubmitting ? "Closing..." : "Confirm Discrepancy Close"}
          </button>
        </div>
      </form>
    </div>
  );
}


function SummaryTile({
  label,
  tone = "gray",
  value,
}: {
  label: string;
  tone?: "gray" | "amber";
  value: number | string;
}) {
  return (
    <div className={["rounded-2xl border p-4", tone === "amber" ? "border-amber-200 bg-amber-50" : "border-gray-200 bg-white"].join(" ")}>
      <p className={["text-xs font-extrabold uppercase tracking-wide", tone === "amber" ? "text-amber-700" : "text-gray-500"].join(" ")}>
        {label}
      </p>
      <p className="mt-2 text-2xl font-extrabold text-gray-950">{value}</p>
    </div>
  );
}


function Pill({ children, tone }: { children: ReactNode; tone: "gray" | "green" | "amber" }) {
  const className =
    tone === "green"
      ? "bg-emerald-50 text-emerald-700"
      : tone === "amber"
        ? "bg-amber-50 text-amber-700"
        : "bg-gray-100 text-gray-700";
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold ${className}`}>
      {children}
    </span>
  );
}


function StatusBadge({ status }: { status: InventoryReceivingSessionStatus }) {
  const className =
    status === "IN_PROGRESS"
      ? "bg-sky-50 text-sky-700 ring-sky-200"
      : status === "COMPLETED"
        ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
        : "bg-gray-100 text-gray-600 ring-gray-200";
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold ring-1 ${className}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}


function TableHead({ children }: { children: string }) {
  return (
    <th className="whitespace-nowrap px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-gray-500">
      {children}
    </th>
  );
}


function ScanError({ message, orderId }: { message: string; orderId?: string }) {
  return (
    <section className="rounded-2xl border border-red-200 bg-red-50 p-6">
      <p className="text-sm font-bold text-red-700">{message}</p>
      {orderId ? (
        <Link className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-red-800" to={`/branch-manager/orders/${orderId}`}>
          <ArrowLeft size={16} />
          Back to Order
        </Link>
      ) : null}
    </section>
  );
}


function normalizeBarcode(value: string) {
  return value.trim().toUpperCase();
}


function isProductBarcode(value: string) {
  return /^IBC\d{6}$/.test(value);
}


function vibrateForScan(success: boolean) {
  if (!navigator.vibrate) return;
  navigator.vibrate(success ? 50 : [40, 30, 40]);
}


function formatQuantity(value: string | number | null | undefined, unit: InventoryUnit) {
  if (value === undefined || value === null || value === "") return "Not set";
  return `${formatDecimal(value)} ${unit === "UNITS" ? "Units" : unit}`;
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
