import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import {
  ArrowLeft,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Keyboard,
  Package,
  PackageCheck,
  Plus,
  RefreshCw,
  StopCircle,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";

import {
  cancelStockScanSession,
  completeStockScanSession,
  getTodayScanStatus,
  getStockScanSession,
  recordStockScan,
} from "../../../services/inventoryService";
import { useBranchManager } from "../../../layouts/BranchManagerLayout";
import type { InventoryScanVariance, RecordStockScanResponse, StockScanItem, StockScanSession, StockScanType } from "../../../types/inventory";
import ScanVarianceReviewModal from "./ScanVarianceReviewModal";


type ScanMethod = "camera" | "manual" | null;
type ScanFeedbackTone = "success" | "error" | "warning";
type ScanResult = {
  ok: boolean;
  tone: ScanFeedbackTone;
  title: string;
  detail: string;
  message: string;
  barcode?: string;
  response?: RecordStockScanResponse;
};
const CAMERA_READER_ID = "inventory-camera-reader";
const SUCCESS_SCAN_COOLDOWN_MS = 850;
const ERROR_SCAN_COOLDOWN_MS = 700;


export default function ScanSessionPage() {
  const navigate = useNavigate();
  const { selectedBranchId } = useBranchManager();
  const { scanType = "" } = useParams();
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get("session");
  const normalizedScanType = routeToScanType(scanType);
  const [session, setSession] = useState<StockScanSession | null>(null);
  const [barcode, setBarcode] = useState("");
  const [scannedUnitBarcodes, setScannedUnitBarcodes] = useState<Set<string>>(
    () => new Set(),
  );
  const scannedUnitBarcodesRef = useRef<Set<string>>(new Set());
  const [activeMethod, setActiveMethod] = useState<ScanMethod>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [error, setError] = useState("");
  const [inlineError, setInlineError] = useState("");
  const [success, setSuccess] = useState("");
  const [pendingVariances, setPendingVariances] = useState<InventoryScanVariance[]>([]);
  const [showVarianceModal, setShowVarianceModal] = useState(false);

  async function loadSession(options: { silent?: boolean } = {}) {
    if (!sessionId) {
      if (normalizedScanType === "INITIAL_LOAD" && selectedBranchId) {
        try {
          const status = await getTodayScanStatus(selectedBranchId);
          if (status.can_initial_load !== true) {
            setError("Initial stock load is only available before branch inventory is initialized.");
            setIsLoading(false);
            return;
          }
        } catch {
          setError("Unable to confirm whether initial stock load is available.");
          setIsLoading(false);
          return;
        }
      }
      setError("Missing scan session.");
      setIsLoading(false);
      return;
    }
    if (!options.silent) {
      setIsLoading(true);
    }
    setError("");
    try {
      const nextSession = await getStockScanSession(sessionId);
      const nextScannedUnitBarcodes = new Set(
        nextSession.items.flatMap((item) =>
          item.scanned_units.map((unit) => normalizeBarcode(unit.unit_barcode)),
        ),
      );
      setSession(nextSession);
      scannedUnitBarcodesRef.current = nextScannedUnitBarcodes;
      setScannedUnitBarcodes(nextScannedUnitBarcodes);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load scan session.",
      );
    } finally {
      if (!options.silent) {
        setIsLoading(false);
      }
    }
  }

  useEffect(() => {
    void loadSession();
  }, [sessionId, selectedBranchId, normalizedScanType]);

  const scannedItems = useMemo(
    () => (session?.items ?? []).filter((item) => item.is_scanned),
    [session],
  );
  const notScannedItems = useMemo(
    () => (session?.items ?? []).filter((item) => !item.is_scanned),
    [session],
  );
  const totalUnitsScanned = scannedItems.reduce(
    (sum, item) => sum + Number(item.units_scanned_count ?? 0),
    0,
  );
  const progressPercent =
    session && session.total_items_expected > 0
      ? Math.min(
          100,
          ((session.total_product_types_scanned ?? session.total_items_scanned) /
            session.total_items_expected) *
            100,
        )
      : 0;
  const itemSpecificStockAdd =
    normalizedScanType === "STOCK_ADD" && Boolean(session?.expected_item_id);
  const expectedItemName = session?.expected_item_name ?? "selected item";

  async function recordBarcode(
    barcodeValue: string,
    source: "camera" | "manual",
  ): Promise<ScanResult> {
    const normalizedBarcode = normalizeBarcode(barcodeValue);
    if (!sessionId || !normalizedBarcode) {
      return scanFailure(
        "Enter a unit barcode to scan.",
        source,
        "error",
        undefined,
        "Barcode not recognised",
        "Try again or use manual entry.",
      );
    }
    if (isProductBarcode(normalizedBarcode)) {
      const message = "Please scan the unit label barcode, not the product barcode.";
      return scanFailure(
        message,
        source,
        "warning",
        normalizedBarcode,
        "Scan unit barcode",
        "Please scan the individual unit label, not the product barcode.",
      );
    }
    if (scannedUnitBarcodesRef.current.has(normalizedBarcode)) {
      const message = "Already scanned in this session.";
      return scanFailure(
        message,
        source,
        "error",
        normalizedBarcode,
        "Already scanned",
        "This unit was already recorded in this session.",
      );
    }
    setIsSaving(true);
    setError("");
    setInlineError("");
    setSuccess("");
    try {
      const response = await recordStockScan(sessionId, normalizedBarcode);
      scannedUnitBarcodesRef.current = new Set(scannedUnitBarcodesRef.current);
      scannedUnitBarcodesRef.current.add(normalizedBarcode);
      setScannedUnitBarcodes((previous) => {
        const next = new Set(previous);
        next.add(normalizedBarcode);
        return next;
      });
      const prefix = source === "camera" ? "Scanned" : "Added";
      const message = `${prefix}: ${response.unit_barcode} for ${response.item_name}. ${response.scanned_units_count_for_item} units counted, stock quantity now ${formatQuantity(response.calculated_stock_quantity_for_item, response.unit)}.`;
      setSuccess(message);
      await loadSession({ silent: source === "camera" });
      return {
        ok: true,
        tone: "success",
        title: "Scanned successfully",
        detail: `${response.item_name} · ${response.unit_barcode}`,
        message: `${response.item_name} scanned`,
        barcode: response.unit_barcode,
        response,
      };
    } catch (caughtError) {
      const rawMessage =
        caughtError instanceof Error ? caughtError.message : "Unable to record scan.";
      const message = rawMessage.includes("Already scanned")
        ? "Already scanned in this session."
        : rawMessage;
      if (message.includes("Already scanned")) {
        return scanFailure(
          message,
          source,
          "error",
          normalizedBarcode,
          "Already scanned",
          "This unit was already recorded in this session.",
        );
      }
      if (message.includes("Barcode not recognised")) {
        return scanFailure(
          message,
          source,
          "error",
          normalizedBarcode,
          "Barcode not recognised",
          "Try again or use manual entry.",
        );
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
    title = tone === "warning" ? "Scan unit barcode" : "Barcode not recognised",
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
    if (response?.ok) {
      setBarcode("");
    }
  }

  async function completeSession() {
    if (!sessionId || !session) return;
    if (notScannedItems.length > 0) {
      const varianceScan = normalizedScanType === "OPENING" || normalizedScanType === "QUICK_AUDIT" || normalizedScanType === "QUICK" || normalizedScanType === "CLOSING";
      const confirmed = window.confirm(
        itemSpecificStockAdd
          ? `No units have been scanned for ${expectedItemName}. Complete this stock load anyway?`
          : varianceScan
          ? `${notScannedItems.length} product types were not scanned. Missing branch units will be shown for consumption confirmation. Complete anyway?`
          : `${notScannedItems.length} product types were not scanned. Snapshot scans will set missing product types to zero. Complete anyway?`,
      );
      if (!confirmed) return;
    }
    setIsCompleting(true);
    setError("");
    try {
      const response = await completeStockScanSession(sessionId);
      const variances = response.variances ?? [];
      if (response.has_pending_variance && variances.length > 0 && selectedBranchId) {
        setPendingVariances(variances);
        setShowVarianceModal(true);
        setSuccess("Scan completed. Stock differences are pending confirmation.");
        await loadSession({ silent: true });
        return;
      }
      navigate("/branch-manager/inventory?tab=live");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to complete scan session.",
      );
    } finally {
      setIsCompleting(false);
    }
  }

  async function cancelSession() {
    if (!sessionId) return;
    const confirmed = window.confirm(
      "Cancel this scan session? Scanned quantities will not update live stock.",
    );
    if (!confirmed) return;
    setIsCancelling(true);
    setError("");
    try {
      await cancelStockScanSession(sessionId);
      navigate("/branch-manager/inventory?tab=live");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Unable to cancel scan session.",
      );
    } finally {
      setIsCancelling(false);
    }
  }

  if (!sessionId) {
    return <ScanError message="Missing scan session." />;
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-32 animate-pulse rounded-2xl bg-gray-100" />
        <div className="h-64 animate-pulse rounded-2xl bg-gray-100" />
      </div>
    );
  }

  if (error && !session) {
    return <ScanError message={error} />;
  }

  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <Link
            className="inline-flex items-center gap-2 text-sm font-bold text-gray-600 transition hover:text-[#C0392B]"
            to="/branch-manager/inventory?tab=live"
          >
            <ArrowLeft size={17} />
            Back to Live Inventory
          </Link>
          <p className="mt-4 text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
            Inventory Scan
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-gray-950">
            {itemSpecificStockAdd
              ? `Load Stock for ${expectedItemName}`
              : `${formatScanType(normalizedScanType)} Stock Scan`}
          </h1>
          <p className="mt-2 text-sm font-semibold text-gray-700">
            {itemSpecificStockAdd
              ? `Scan existing ${expectedItemName} unit labels currently in this branch.`
              : scanInstruction(normalizedScanType)}
          </p>
          {normalizedScanType === "CLOSING" || normalizedScanType === "OPENING" ? (
            <p className="mt-2 max-w-3xl rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800">
              {normalizedScanType === "OPENING"
                ? "Units missing from opening scan require confirmation before they are marked consumed."
                : "Units missing from closing stock require confirmation before they are marked consumed."}
            </p>
          ) : null}
          {itemSpecificStockAdd ? (
            <p className="mt-2 max-w-3xl rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-bold text-blue-800">
              This scan only accepts {expectedItemName} unit labels. Other product barcodes will be rejected.
            </p>
          ) : normalizedScanType === "STOCK_ADD" ? (
            <p className="mt-2 max-w-3xl rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-bold text-blue-800">
              Only scan newly received unit labels.
            </p>
          ) : null}
          <p className="mt-1 text-sm font-medium text-gray-600">
            {session?.branch_name} · Started by {session?.started_by_name}
          </p>
        </div>
        <button
          className="inline-flex w-fit items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
          type="button"
          onClick={() => void loadSession()}
        >
          <RefreshCw size={16} />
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

      <SessionSummary
        pendingItems={notScannedItems.length}
        progressPercent={progressPercent}
        session={session}
        totalUnitsScanned={session?.total_units_scanned ?? totalUnitsScanned}
      />

      <section className="rounded-2xl border border-[#E8B96A]/35 bg-[#E8B96A]/10 p-5">
        <h2 className="text-lg font-extrabold text-gray-950">How to scan</h2>
        <p className="mt-1 text-sm font-semibold text-gray-700">
          Scan the individual unit barcode label on each physical item. Each unique
          unit label counts one pack, and product barcodes are not accepted here.
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <ScanMethodCard
          active={activeMethod === "camera"}
          description="Use this device camera to capture individual unit barcode labels."
          icon={<Camera size={24} />}
          title="Scan with Camera"
          onClick={() => setActiveMethod("camera")}
        />
        <ScanMethodCard
          active={activeMethod === "manual"}
          description="Type one individual unit barcode when camera scanning is unavailable."
          icon={<Keyboard size={24} />}
          title="Enter Barcode Manually"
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
        <ScannedItemsSection items={scannedItems} />
        <PendingItemsSection items={notScannedItems} />
      </div>

      <section className="sticky bottom-4 rounded-2xl border border-gray-200 bg-white/95 p-4 shadow-lg backdrop-blur">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-gray-500">
            Complete only after the branch count is finished.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <button
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 px-4 py-2 text-sm font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-60"
              disabled={isCancelling || session?.status !== "IN_PROGRESS"}
              type="button"
              onClick={cancelSession}
            >
              <Trash2 size={16} />
              {isCancelling ? "Cancelling..." : "Cancel Session"}
            </button>
            <button
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#3D0F0F] bg-[#C0392B] px-4 py-2 text-sm font-bold !text-white transition hover:bg-[#A93226] disabled:!text-white disabled:opacity-60 [&_svg]:!text-white"
              disabled={isCompleting || session?.status !== "IN_PROGRESS"}
              type="button"
              onClick={completeSession}
            >
              <PackageCheck size={16} />
              {isCompleting ? "Completing..." : "Complete Session"}
            </button>
          </div>
        </div>
      </section>
      {showVarianceModal && selectedBranchId ? (
        <ScanVarianceReviewModal
          branchId={selectedBranchId}
          variances={pendingVariances}
          onClose={() => {
            setShowVarianceModal(false);
            navigate("/branch-manager/inventory?tab=live");
          }}
          onConfirmed={(message) => {
            setShowVarianceModal(false);
            navigate("/branch-manager/inventory?tab=consumed", {
              state: { consumedMessage: message },
            });
          }}
        />
      ) : null}
    </div>
  );
}


function SessionSummary({
  pendingItems,
  progressPercent,
  session,
  totalUnitsScanned,
}: {
  pendingItems: number;
  progressPercent: number;
  session: StockScanSession | null;
  totalUnitsScanned: number;
}) {
  const productTypesScanned =
    session?.total_product_types_scanned ?? session?.total_items_scanned ?? 0;
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-gray-950">Session Summary</h2>
          <p className="mt-1 text-sm font-medium text-gray-600">
            Product progress: {productTypesScanned} / {session?.total_items_expected ?? 0} product types counted.
          </p>
        </div>
        <StatusBadge status={session?.status ?? "IN_PROGRESS"} />
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-3">
        <SummaryTile label="Product Types Counted" value={productTypesScanned} />
        <SummaryTile label="Units Scanned" value={totalUnitsScanned} />
        <SummaryTile label="Pending Product Types" value={pendingItems} tone="amber" />
      </div>
      <div className="mt-5">
        <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wide text-gray-500">
          <span>Progress</span>
          <span>{Math.round(progressPercent)}%</span>
        </div>
        <div className="mt-2 h-3 rounded-full bg-gray-100">
          <div
            className="h-3 rounded-full bg-[#C0392B] transition-all"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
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
            active
              ? "bg-[#C0392B] !text-white [&_svg]:!text-white"
              : "bg-[#E8B96A]/15 text-[#C0392B]",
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
      if (feedbackTimeoutRef.current !== null) {
        window.clearTimeout(feedbackTimeoutRef.current);
      }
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
            Point the camera at the unit barcode label, e.g. IBC000001-0005.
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
          Hold the barcode inside the frame. Scan the unit label like IBC000001-0005.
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
            Enter one individual unit barcode label when camera scanning cannot be used.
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
      {error ? (
        <p className="mt-3 text-sm font-semibold text-red-700">{error}</p>
      ) : null}
    </section>
  );
}


function ScannedItemsSection({ items }: { items: StockScanItem[] }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-gray-950">Scanned Items</h2>
          <p className="mt-1 text-sm font-medium text-gray-600">
            Unique unit labels are grouped by product.
          </p>
        </div>
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-700">
          {items.length} product types
        </span>
      </div>
      <div className="mt-4 space-y-3">
        {items.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <Package className="mx-auto text-gray-300" size={34} />
            <p className="mt-3 text-sm font-semibold text-gray-500">
              No unit labels scanned yet.
            </p>
          </div>
        ) : (
          items.map((item) => (
            <details
              className="rounded-2xl border border-gray-200 bg-gray-50 p-4 open:bg-white"
              key={item.item_id}
            >
              <summary className="cursor-pointer list-none">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-sm font-extrabold text-gray-950">{item.item_name}</p>
                    <p className="mt-1 text-xs font-medium text-gray-500">
                      {item.pack_description} · Pack size {formatQuantity(item.pack_size, item.unit)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-extrabold text-emerald-700">
                      {item.units_scanned_count} units scanned
                    </span>
                    <span className="inline-flex rounded-full bg-[#E8B96A]/15 px-2.5 py-1 text-xs font-extrabold text-[#7B241C]">
                      {formatQuantity(item.calculated_stock_quantity, item.unit)} stock
                    </span>
                  </div>
                </div>
              </summary>
              <div className="mt-4 divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
                {item.scanned_units.map((unit) => (
                  <div
                    className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                    key={unit.inventory_unit_id}
                  >
                    <span className="font-mono text-sm font-bold text-gray-800">
                      {unit.unit_barcode}
                    </span>
                    <span className="text-xs font-semibold text-gray-500">
                      {formatDateTime(unit.scanned_at)}
                    </span>
                  </div>
                ))}
              </div>
            </details>
          ))
        )}
      </div>
    </section>
  );
}


function PendingItemsSection({ items }: { items: StockScanItem[] }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-gray-950">Not Yet Scanned</h2>
          <p className="mt-1 text-sm font-medium text-gray-600">
            Product types with no unit labels scanned in this session.
          </p>
        </div>
        <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-extrabold text-amber-700">
          {items.length} pending
        </span>
      </div>
      <div className="mt-4 max-h-[560px] divide-y divide-gray-100 overflow-y-auto">
        {items.length === 0 ? (
          <div className="py-10 text-center">
            <CheckCircle2 className="mx-auto text-emerald-500" size={34} />
            <p className="mt-3 text-sm font-semibold text-gray-500">
              All active catalogue items have been scanned.
            </p>
          </div>
        ) : (
          items.map((item) => (
            <div className="flex items-start justify-between gap-4 py-3" key={item.item_id}>
              <div>
                <p className="text-sm font-extrabold text-gray-950">{item.item_name}</p>
                <p className="mt-1 text-xs font-medium text-gray-500">{item.pack_description}</p>
              </div>
              <span className="inline-flex shrink-0 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-extrabold text-gray-500">
                No units scanned yet
              </span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}


function SummaryTile({
  label,
  tone = "default",
  value,
}: {
  label: string;
  tone?: "default" | "amber";
  value: number | string;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
      <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
        {label}
      </p>
      <p
        className={[
          "mt-2 text-2xl font-extrabold",
          tone === "amber" ? "text-amber-700" : "text-gray-950",
        ].join(" ")}
      >
        {value}
      </p>
    </div>
  );
}


function StatusBadge({ status }: { status: string }) {
  const active = status === "IN_PROGRESS";
  return (
    <span
      className={[
        "inline-flex w-fit rounded-full px-3 py-1 text-xs font-extrabold ring-1",
        active
          ? "bg-amber-50 text-amber-700 ring-amber-200"
          : "bg-gray-100 text-gray-600 ring-gray-200",
      ].join(" ")}
    >
      {status.replace("_", " ")}
    </span>
  );
}


function ScanError({ message }: { message: string }) {
  return (
    <section className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
      <XCircle className="mx-auto text-red-600" size={38} />
      <p className="mt-3 text-base font-bold text-red-800">{message}</p>
      <Link
        className="mt-4 inline-flex rounded-xl border border-[#3D0F0F] bg-[#C0392B] px-4 py-2 text-sm font-bold !text-white hover:bg-[#A93226]"
        to="/branch-manager/inventory?tab=live"
      >
        Back to Live Inventory
      </Link>
    </section>
  );
}


function formatScanType(scanType: StockScanType) {
  if (scanType === "INITIAL_LOAD") return "Initial Stock Load";
  if (scanType === "OPENING") return "Opening";
  if (scanType === "STOCK_ADD") return "Stock Add";
  if (scanType === "QUICK" || scanType === "QUICK_AUDIT") return "Quick Audit";
  return "Closing";
}


function scanInstruction(scanType: StockScanType) {
  if (scanType === "INITIAL_LOAD") return "Scan all existing stock currently in this branch.";
  if (scanType === "OPENING") return "Scan all stock available at the start of the day.";
  if (scanType === "STOCK_ADD") return "Scan only newly received stock to add it into branch inventory.";
  if (scanType === "QUICK" || scanType === "QUICK_AUDIT") return "Scan stock anytime to refresh current inventory records.";
  return "Scan remaining stock to calculate daily usage and consumed units.";
}


function routeToScanType(value: string): StockScanType {
  const normalized = value.trim().toLowerCase();
  if (normalized === "initial-load" || normalized === "initial_load") return "INITIAL_LOAD";
  if (normalized === "stock-add" || normalized === "stock_add") return "STOCK_ADD";
  if (normalized === "quick-audit" || normalized === "quick_audit" || normalized === "quick") {
    return "QUICK_AUDIT";
  }
  if (normalized === "opening") return "OPENING";
  if (normalized === "closing") return "CLOSING";
  return "QUICK_AUDIT";
}


function normalizeBarcode(value: string) {
  return value.trim().toUpperCase();
}


function isProductBarcode(value: string) {
  return /^IBC\d{6}$/.test(normalizeBarcode(value));
}


function vibrateForScan(success: boolean) {
  if (!("vibrate" in navigator)) return;
  try {
    navigator.vibrate(success ? 80 : [80, 40, 80]);
  } catch {
    // Some browsers expose vibrate but block it without user activation.
  }
}


function formatDecimal(value: string) {
  const number = Number(value);
  if (Number.isNaN(number)) return value;
  return new Intl.NumberFormat("en-GB", {
    maximumFractionDigits: 2,
    minimumFractionDigits: number % 1 === 0 ? 0 : 2,
  }).format(number);
}


function formatUnit(unit: string) {
  return unit === "UNITS" ? "Units" : unit;
}


function formatQuantity(value: string | null | undefined, unit: string) {
  if (value === undefined || value === null || value === "") return "Not set";
  return `${formatDecimal(value)} ${formatUnit(unit)}`;
}


function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}
