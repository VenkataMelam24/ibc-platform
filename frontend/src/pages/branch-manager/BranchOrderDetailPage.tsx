import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ClipboardList,
  Keyboard,
  Package,
  PackageCheck,
  StopCircle,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import {
  branchScanFoundDiscrepancyUnit,
  getInventoryOrder,
  getOrderReceivingDiscrepancy,
  startInventoryReceiving,
} from "../../services/inventoryService";
import type {
  InventoryReceivingDiscrepancyCase,
  InventoryOrder,
  InventoryOrderStatus,
  InventoryUnit,
} from "../../types/inventory";

type ReceiveMethod = "camera" | "manual";
type ScanFeedbackTone = "success" | "error" | "warning";
type FoundItemMethod = "camera" | "manual";
type MasterScanResult = {
  ok: boolean;
  tone: ScanFeedbackTone;
  title: string;
  detail: string;
  message: string;
  barcode?: string;
};
const MASTER_CAMERA_READER_ID = "master-barcode-camera-reader";
const FOUND_ITEM_CAMERA_READER_ID = "found-missing-item-camera-reader";
const SUCCESS_SCAN_COOLDOWN_MS = 850;
const ERROR_SCAN_COOLDOWN_MS = 700;


export default function BranchOrderDetailPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState<InventoryOrder | null>(null);
  const [discrepancyCase, setDiscrepancyCase] = useState<InventoryReceivingDiscrepancyCase | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [foundItemModalOpen, setFoundItemModalOpen] = useState(false);
  const [masterBarcode, setMasterBarcode] = useState("");

  async function loadOrder() {
    if (!orderId) return;
    setIsLoading(true);
    setError("");
    try {
      const loadedOrder = await getInventoryOrder(orderId);
      setOrder(loadedOrder);
      if (loadedOrder.discrepancy_case_id || loadedOrder.status === "RECEIVED_WITH_DISCREPANCY") {
        setDiscrepancyCase(await getOrderReceivingDiscrepancy(orderId).catch(() => null));
      } else {
        setDiscrepancyCase(null);
      }
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load order details.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadOrder();
  }, [orderId]);

  const items = order?.items ?? [];
  const totalQuantity = useMemo(
    () => items.reduce((total, item) => total + Number(item.requested_quantity || 0), 0),
    [items],
  );

  return (
    <div className="space-y-6">
      <Link className="btn btn-secondary" to="/branch-manager/orders">
        <ArrowLeft size={16} />
        Back to Orders
      </Link>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700">
          {success}
        </div>
      ) : null}

      {isLoading ? (
        <div className="h-72 animate-pulse rounded-2xl bg-gray-100" />
      ) : order ? (
        <>
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
                  Branch Order
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <h1 className="text-3xl font-extrabold tracking-tight text-gray-950">
                    {order.po_number ?? order.order_number}
                  </h1>
                  <StatusBadge status={order.status} />
                </div>
                <p className="mt-2 text-sm font-semibold text-gray-600">
                  {order.branch_name} submitted by {order.submitted_by_name || "Unknown"} on{" "}
                  {formatDateTime(order.submitted_at)}
                </p>
              </div>
              <ReceivingAction
                order={order}
                onOpenReceiving={() => {
                  setMasterBarcode(order.master_barcode ?? "");
                  setReceiveModalOpen(true);
                }}
              />
            </div>
          </section>

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard label="PO ID" value={order.po_number ?? order.order_number} />
            <SummaryCard label="Status" value={formatStatus(order.status)} />
            <SummaryCard label="Branch" value={order.branch_name} />
            <SummaryCard
              label="PO Value"
              value={formatCurrency(order.total_po_value, order.currency)}
            />
          </section>

          <DispatchInfoCard order={order} />
          <ReceivingInfoCard order={order} />
          <MissingItemBranchScanCard
            discrepancyCase={discrepancyCase}
            onOpenScan={() => setFoundItemModalOpen(true)}
          />

          <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="border-b border-gray-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <ClipboardList className="text-[#C0392B]" size={18} />
                <h2 className="text-lg font-extrabold text-gray-950">Order Items</h2>
              </div>
              <p className="mt-1 text-sm font-semibold text-gray-500">
                Total requested quantity: {formatDecimal(totalQuantity)}
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[980px] divide-y divide-gray-200 text-left">
                <thead className="bg-gray-50">
                  <tr>
                    <TableHead>Item</TableHead>
                    <TableHead>Requested Units</TableHead>
                    <TableHead>Requested Quantity</TableHead>
                    <TableHead>Unit Price</TableHead>
                    <TableHead>Line Total</TableHead>
                    <TableHead>Note</TableHead>
                    <TableHead>Status</TableHead>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {items.length === 0 ? (
                    <tr>
                      <td className="px-4 py-8 text-center text-sm font-semibold text-gray-500" colSpan={7}>
                        No order items found.
                      </td>
                    </tr>
                  ) : (
                    items.map((item) => (
                      <tr className="hover:bg-gray-50/70" key={item.id}>
                        <td className="px-4 py-4">
                          <p className="text-sm font-extrabold text-gray-950">
                            {item.item_name}
                          </p>
                          <p className="mt-1 text-xs font-semibold text-gray-500">
                            {item.pack_description || "No pack description"}
                          </p>
                        </td>
                        <td className="px-4 py-4 text-sm font-bold text-gray-950">
                          {item.requested_units}
                        </td>
                        <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                          {formatQuantity(item.requested_quantity, item.unit)}
                        </td>
                        <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                          {formatCurrency(item.unit_price, item.currency)}
                        </td>
                        <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                          {formatCurrency(item.line_total, item.currency)}
                        </td>
                        <td className="px-4 py-4 text-sm font-semibold text-gray-600">
                          {item.item_note || "-"}
                        </td>
                        <td className="px-4 py-4">
                          <StatusBadge status={item.status} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
      {receiveModalOpen && order ? (
        <ReceiveOrderModal
          initialMasterBarcode={masterBarcode}
          order={order}
          onCancel={() => setReceiveModalOpen(false)}
          onStarted={(sessionId) => {
            navigate(`/branch-manager/orders/${order.id}/receiving/${sessionId}`);
          }}
        />
      ) : null}
      {foundItemModalOpen && discrepancyCase ? (
        <ScanFoundMissingItemModal
          discrepancyCase={discrepancyCase}
          onClose={() => setFoundItemModalOpen(false)}
          onRestored={(updatedCase) => {
            setFoundItemModalOpen(false);
            setDiscrepancyCase(updatedCase);
            setSuccess(
              updatedCase.status === "RESOLVED"
                ? "Missing item restored. Discrepancy case resolved."
                : "Missing item restored. Some missing items are still pending.",
            );
            void loadOrder();
          }}
        />
      ) : null}
    </div>
  );
}


function SummaryCard({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-2 text-xl font-extrabold text-gray-950">{value}</p>
    </div>
  );
}


function StatusBadge({ status }: { status: InventoryOrderStatus }) {
  const className =
    status === "SUBMITTED"
      ? "bg-blue-50 text-blue-700 ring-blue-200"
      : status === "PACKING"
        ? "bg-amber-50 text-amber-700 ring-amber-200"
        : status === "PACKED"
          ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
          : status === "PARTIALLY_PACKED" || status === "SHORTAGE"
            ? "bg-orange-50 text-orange-700 ring-orange-200"
            : status === "IN_TRANSIT"
              ? "bg-sky-50 text-sky-700 ring-sky-200"
              : status === "RECEIVED"
                ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                : status === "RECEIVED_WITH_DISCREPANCY"
                  ? "bg-red-50 text-red-700 ring-red-200"
                  : "bg-gray-100 text-gray-600 ring-gray-200";
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold ring-1 ${className}`}>
      {formatStatus(status)}
    </span>
  );
}


function ReceivingAction({
  onOpenReceiving,
  order,
}: {
  onOpenReceiving: () => void;
  order: InventoryOrder;
}) {
  if (order.status === "IN_TRANSIT") {
    return (
      <button className="btn btn-primary" type="button" onClick={onOpenReceiving}>
        <PackageCheck size={16} />
        Order Received
      </button>
    );
  }
  if (order.status === "RECEIVED") {
    return (
      <span className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-extrabold text-emerald-700">
        <PackageCheck size={16} />
        Received successfully
      </span>
    );
  }
  if (order.status === "RECEIVED_WITH_DISCREPANCY") {
    return (
      <span className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-extrabold text-red-700">
        <Package size={16} />
        Received with discrepancy
      </span>
    );
  }
  return (
    <button className="btn btn-disabled" disabled type="button">
      <PackageCheck size={16} />
      Receiving unavailable
    </button>
  );
}


function DispatchInfoCard({ order }: { order: InventoryOrder }) {
  if (order.status !== "IN_TRANSIT" && !order.dispatched_at) return null;
  return (
    <section className="rounded-2xl border border-blue-200 bg-blue-50 p-4">
      <div className="flex items-center gap-2">
        <Truck className="text-blue-700" size={18} />
        <h2 className="text-lg font-extrabold text-blue-950">In Transit</h2>
      </div>
      <p className="mt-1 text-sm font-bold text-blue-800">
        Scan the master package QR code, then scan each unit label inside the package.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Master QR Code" value={order.master_barcode || "-"} />
        <SummaryCard label="Dispatched At" value={formatNullableDateTime(order.dispatched_at)} />
        <SummaryCard label="Expected Delivery" value={formatNullableDateTime(order.expected_delivery_at)} />
        <SummaryCard label="Delivery Person" value={order.delivery_person_name || "-"} />
      </div>
      {order.dispatch_note ? (
        <p className="mt-4 rounded-xl border border-blue-200 bg-white/70 px-3 py-2 text-sm font-bold text-blue-900">
          {order.dispatch_note}
        </p>
      ) : null}
    </section>
  );
}


function ReceivingInfoCard({ order }: { order: InventoryOrder }) {
  if (order.status !== "RECEIVED" && order.status !== "RECEIVED_WITH_DISCREPANCY") {
    return null;
  }
  const isDiscrepancy = order.status === "RECEIVED_WITH_DISCREPANCY";
  return (
    <section
      className={[
        "rounded-2xl border p-4",
        isDiscrepancy ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50",
      ].join(" ")}
    >
      <div className="flex items-center gap-2">
        <PackageCheck className={isDiscrepancy ? "text-red-700" : "text-emerald-700"} size={18} />
        <h2 className={["text-lg font-extrabold", isDiscrepancy ? "text-red-950" : "text-emerald-950"].join(" ")}>
          {isDiscrepancy ? "Received with discrepancy" : "Received successfully"}
        </h2>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Received At" value={formatNullableDateTime(order.received_at)} />
        <SummaryCard label="Received By" value={order.received_by_name || "-"} />
        <SummaryCard label="Case Number" value={order.discrepancy_case_number || "-"} />
        <SummaryCard label="Case Status" value={isDiscrepancy ? "OPEN" : "Clean received"} />
      </div>
      {order.receiving_missing_reason ? (
        <p className="mt-4 rounded-xl border border-red-200 bg-white/80 px-3 py-2 text-sm font-bold text-red-900">
          {order.receiving_missing_reason}
        </p>
      ) : null}
    </section>
  );
}


function MissingItemBranchScanCard({
  discrepancyCase,
  onOpenScan,
}: {
  discrepancyCase: InventoryReceivingDiscrepancyCase | null;
  onOpenScan: () => void;
}) {
  if (!discrepancyCase || discrepancyCase.status !== "WAITING_BRANCH_SCAN") return null;
  const missingUnits = (discrepancyCase.missing_units_list ?? []).filter((unit) => unit.status !== "RESTORED");
  return (
    <section className="rounded-2xl border border-violet-200 bg-violet-50 p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <PackageCheck className="text-violet-700" size={18} />
            <h2 className="text-lg font-extrabold text-violet-950">Missing Item Scan Requested</h2>
          </div>
          <p className="mt-1 text-sm font-bold text-violet-800">
            Operations requested a branch scan for missing items on {discrepancyCase.po_number}.
          </p>
          <p className="mt-2 text-sm font-semibold text-violet-800">
            Reason: {formatBranchScanReason(discrepancyCase.branch_scan_reason_type)}
            {discrepancyCase.branch_scan_reason_note ? ` - ${discrepancyCase.branch_scan_reason_note}` : ""}
          </p>
          <p className="mt-1 text-xs font-bold text-violet-700">
            Requested by {discrepancyCase.branch_scan_requested_by_name ?? "Operations"} ·{" "}
            {discrepancyCase.branch_scan_requested_at
              ? formatDateTime(discrepancyCase.branch_scan_requested_at)
              : "Time not recorded"}
          </p>
        </div>
        <button className="btn btn-primary" type="button" onClick={onOpenScan}>
          <Camera size={16} />
          Scan Found Item
        </button>
      </div>
      <div className="mt-4 rounded-xl border border-violet-200 bg-white/70 p-3">
        <p className="text-xs font-extrabold uppercase tracking-wide text-violet-700">
          Allowed missing barcodes
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {missingUnits.length ? (
            missingUnits.map((unit) => (
              <span
                className="rounded-lg bg-white px-2.5 py-1 font-mono text-xs font-bold text-gray-800 ring-1 ring-violet-200"
                key={unit.id}
              >
                {unit.unit_barcode}
              </span>
            ))
          ) : (
            <span className="text-sm font-semibold text-violet-800">No unresolved missing barcodes remain.</span>
          )}
        </div>
      </div>
    </section>
  );
}


function ScanFoundMissingItemModal({
  discrepancyCase,
  onClose,
  onRestored,
}: {
  discrepancyCase: InventoryReceivingDiscrepancyCase;
  onClose: () => void;
  onRestored: (updatedCase: InventoryReceivingDiscrepancyCase, message: string) => void;
}) {
  const [barcode, setBarcode] = useState("");
  const [activeMethod, setActiveMethod] = useState<FoundItemMethod>("camera");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const missingUnits = (discrepancyCase.missing_units_list ?? []).filter((unit) => unit.status !== "RESTORED");

  async function restoreFoundItem(unitBarcode: string, source: FoundItemMethod): Promise<MasterScanResult> {
    const normalized = unitBarcode.trim().toUpperCase();
    if (!normalized) {
      const message = "Enter or scan the missing unit barcode.";
      if (source === "manual") setError(message);
      return {
        ok: false,
        tone: "error",
        title: "Barcode required",
        detail: message,
        message,
      };
    }
    setIsSubmitting(true);
    setError("");
    try {
      const response = await branchScanFoundDiscrepancyUnit(discrepancyCase.id, {
        unit_barcode: normalized,
      });
      window.setTimeout(() => onRestored(response.case, response.message), source === "camera" ? 450 : 0);
      return {
        ok: true,
        tone: "success",
        title: "Restored successfully",
        detail: response.message,
        message: response.message,
        barcode: normalized,
      };
    } catch (caughtError) {
      const message =
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to restore missing item.";
      if (source === "manual") setError(message);
      return {
        ok: false,
        tone: "error",
        title: "Barcode rejected",
        detail: message,
        message,
        barcode: normalized,
      };
    } finally {
      setIsSubmitting(false);
    }
  }

  async function submitFoundItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await restoreFoundItem(barcode, "manual");
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#A93226]/65 px-4 py-8 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-5 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-gray-950">Scan Found Missing Item</h3>
            <p className="mt-1 text-sm font-semibold text-gray-600">
              Scan the missing unit barcode found for this PO.
            </p>
          </div>
          <button className="rounded-xl p-2 text-gray-500 transition hover:bg-gray-100" type="button" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="space-y-4 p-5">
          <div className="rounded-xl border border-violet-200 bg-violet-50 p-3">
            <p className="text-xs font-extrabold uppercase tracking-wide text-violet-700">
              This PO accepts only these unresolved missing barcodes
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {missingUnits.map((unit) => (
                <span className="rounded-lg bg-white px-2.5 py-1 font-mono text-xs font-bold text-gray-800 ring-1 ring-violet-200" key={unit.id}>
                  {unit.unit_barcode}
                </span>
              ))}
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <button
              className={[
                "flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8B96A]/45",
                activeMethod === "camera"
                  ? "border-[#E7B067] bg-[#FFF4E5] text-[#8A4B08]"
                  : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50",
              ].join(" ")}
              type="button"
              onClick={() => {
                setActiveMethod("camera");
                setError("");
              }}
            >
              <Camera size={17} />
              Scan with Camera
            </button>
            <button
              className={[
                "flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8B96A]/45",
                activeMethod === "manual"
                  ? "border-[#E7B067] bg-[#FFF4E5] text-[#8A4B08]"
                  : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50",
              ].join(" ")}
              type="button"
              onClick={() => {
                setActiveMethod("manual");
                setError("");
              }}
            >
              <Keyboard size={17} />
              Enter Manually
            </button>
          </div>

          {activeMethod === "camera" ? (
            <FoundMissingItemScannerPanel
              disabled={isSubmitting}
              onScan={(unitBarcode) => restoreFoundItem(unitBarcode, "camera")}
            />
          ) : (
            <form className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm" onSubmit={submitFoundItem}>
              <label className="block">
                <span className="text-xs font-extrabold uppercase tracking-wide text-gray-500">Unit Barcode</span>
                <input
                  autoFocus
                  className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 font-mono text-sm font-bold uppercase text-gray-950 focus:border-[#C0392B] focus:outline-none focus:ring-2 focus:ring-[#C0392B]/15"
                  placeholder="IBC000002-0006"
                  value={barcode}
                  onChange={(event) => {
                    setBarcode(event.target.value);
                    setError("");
                  }}
                />
              </label>
              {error ? (
                <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
                  {error}
                </div>
              ) : null}
              <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button className="btn btn-secondary" disabled={isSubmitting} type="button" onClick={onClose}>
                  Cancel
                </button>
                <button className="btn btn-primary" disabled={isSubmitting} type="submit">
                  <PackageCheck size={16} />
                  {isSubmitting ? "Checking..." : "Restore Missing Item"}
                </button>
              </div>
            </form>
          )}
        </div>
        {activeMethod === "camera" ? (
          <div className="flex justify-end border-t border-gray-200 px-5 py-4">
            <button className="btn btn-secondary" disabled={isSubmitting} type="button" onClick={onClose}>
              Cancel
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}


function FoundMissingItemScannerPanel({
  disabled,
  onScan,
}: {
  disabled: boolean;
  onScan: (barcode: string) => Promise<MasterScanResult>;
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

  function showScanFeedback(result: MasterScanResult) {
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
    }, result.ok ? 1400 : 1800);
  }

  async function startCamera() {
    if (disabled || isCameraRunning) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera scanning is not supported in this browser. Use manual entry instead.");
      return;
    }
    setCameraError("");
    try {
      const scanner = new Html5Qrcode(FOUND_ITEM_CAMERA_READER_ID, {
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
          const normalized = decodedText.trim().toUpperCase();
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
              // Camera may already be stopped after a successful scan.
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
      // Ignore stop errors when media tracks are already stopped.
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

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="text-lg font-extrabold text-gray-950">Camera Scan</h2>
        <p className="mt-1 text-sm font-semibold text-gray-600">
          Point the camera at the found missing unit barcode, e.g. IBC000002-0006.
        </p>
      </div>
      {cameraError ? (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {cameraError}
        </div>
      ) : null}
      <div className="relative mt-4 overflow-hidden rounded-2xl border border-gray-200 bg-gray-950">
        <div className="min-h-[320px] w-full" id={FOUND_ITEM_CAMERA_READER_ID} />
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
        <span
          className={[
            "inline-flex items-center rounded-xl px-3 py-2 text-sm font-bold",
            isProcessingScan
              ? "bg-emerald-50 text-emerald-700"
              : "bg-gray-100 text-gray-700",
          ].join(" ")}
        >
          {isProcessingScan
            ? "Checking..."
            : lastDetectedBarcode
              ? `Detected: ${lastDetectedBarcode}`
              : "Waiting for barcode..."}
        </span>
      </div>
    </section>
  );
}


function ReceiveOrderModal({
  initialMasterBarcode,
  onCancel,
  onStarted,
  order,
}: {
  initialMasterBarcode: string;
  onCancel: () => void;
  onStarted: (sessionId: string) => void;
  order: InventoryOrder;
}) {
  const [manualBarcode, setManualBarcode] = useState(initialMasterBarcode);
  const [activeMethod, setActiveMethod] = useState<ReceiveMethod>("camera");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState("");

  async function startReceiving(masterBarcode: string, source: "camera" | "manual"): Promise<MasterScanResult> {
    const normalizedBarcode = masterBarcode.trim().toUpperCase();
    if (!normalizedBarcode) {
      const message = "Enter or scan a package code.";
      if (source === "manual") setInlineError(message);
      return {
        ok: false,
        tone: "error",
        title: "Package code required",
        detail: message,
        message,
      };
    }
    setIsSubmitting(true);
    setInlineError("");
    try {
      const response = await startInventoryReceiving(order.id, normalizedBarcode);
      window.setTimeout(() => onStarted(response.session.id), source === "camera" ? 450 : 0);
      return {
        ok: true,
        tone: "success",
        title: "Package verified",
        detail: "Package verified. Starting receiving...",
        message: "Package verified. Starting receiving...",
        barcode: normalizedBarcode,
      };
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : "Unable to start receiving.";
      if (source === "manual") setInlineError(message);
      return {
        ok: false,
        tone: "error",
        title: "Package not verified",
        detail: message,
        message,
        barcode: normalizedBarcode,
      };
    } finally {
      setIsSubmitting(false);
    }
  }

  async function submitManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await startReceiving(manualBarcode, "manual");
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-[#A93226]/65 px-4 py-8 backdrop-blur-sm">
      <div className="my-auto w-full max-w-3xl rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-5 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-gray-950">Receive inventory order</h3>
            <p className="mt-1 text-sm font-semibold text-gray-600">
              Scan the master package QR code or enter the package code to start receiving {order.po_number ?? order.order_number}.
            </p>
          </div>
          <button className="rounded-xl p-2 text-gray-500 transition hover:bg-gray-100" type="button" onClick={onCancel}>
            <X size={18} />
          </button>
        </div>
        <div className="space-y-4 p-5">
          {activeMethod === "camera" ? (
            <MasterBarcodeScannerPanel
              disabled={isSubmitting}
              onClose={onCancel}
              onScan={(barcode) => startReceiving(barcode, "camera")}
              onSwitchToManual={() => setActiveMethod("manual")}
            />
          ) : (
            <MasterBarcodeManualPanel
              barcode={manualBarcode}
              error={inlineError}
              isSubmitting={isSubmitting}
              onBarcodeChange={setManualBarcode}
              onClose={() => {
                setActiveMethod("camera");
                setInlineError("");
              }}
              onSubmit={submitManual}
            />
          )}
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-gray-200 px-5 py-4 sm:flex-row sm:justify-end">
          <button className="btn btn-secondary" disabled={isSubmitting} type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}


function scannerQrbox(viewfinderWidth: number, viewfinderHeight: number) {
  return {
    width: Math.min(Math.max(viewfinderWidth - 48, 260), 360),
    height: Math.min(Math.max(viewfinderHeight * 0.42, 160), 210),
  };
}


function MasterBarcodeScannerPanel({
  disabled,
  onClose,
  onScan,
  onSwitchToManual,
}: {
  disabled: boolean;
  onClose: () => void;
  onScan: (barcode: string) => Promise<MasterScanResult>;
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

  function showScanFeedback(result: MasterScanResult) {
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
      const scanner = new Html5Qrcode(MASTER_CAMERA_READER_ID, {
        verbose: false,
        formatsToSupport: [
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.EAN_13,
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
          const normalized = decodedText.trim().toUpperCase();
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

  async function switchToManual() {
    await stopCamera();
    onSwitchToManual();
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-gray-950">Camera Scan</h2>
          <p className="mt-1 text-sm font-semibold text-gray-600">
            Point the camera at the master package QR code, e.g. PKG-INV-ORD-2026-0001-001.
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
        <div className="min-h-[340px] w-full" id={MASTER_CAMERA_READER_ID} />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-[180px] w-[min(calc(100%-48px),360px)] rounded-2xl border-4 border-[#E8B96A] shadow-[0_0_0_999px_rgba(0,0,0,0.25)]" />
        </div>
        <div className="absolute inset-x-4 bottom-4 rounded-xl bg-black/70 px-3 py-2 text-center text-xs font-bold text-white shadow-lg">
          Hold the master QR code inside the frame.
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
          onClick={switchToManual}
        >
          <Keyboard size={16} />
          Manual Entry
        </button>
        <span className="inline-flex items-center rounded-xl bg-[#E8B96A]/15 px-3 py-2 text-sm font-bold text-[#7B241C]">
          Master QR code scan
        </span>
        {isProcessingScan ? (
          <span className="inline-flex items-center rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700">
            Checking package...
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


function MasterBarcodeManualPanel({
  barcode,
  error,
  isSubmitting,
  onBarcodeChange,
  onClose,
  onSubmit,
}: {
  barcode: string;
  error: string;
  isSubmitting: boolean;
  onBarcodeChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-gray-950">Manual Entry</h2>
          <p className="mt-1 text-sm font-semibold text-gray-600">
            Enter the package code when camera scanning cannot be used.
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
          Package Code
          <input
            className="h-12 rounded-xl border border-gray-200 bg-white px-4 font-mono text-sm font-bold uppercase tracking-wide text-gray-900 outline-none transition focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
            placeholder="PKG-INV-ORD-2026-0001-001"
            value={barcode}
            onChange={(event) => onBarcodeChange(event.target.value.toUpperCase())}
          />
        </label>
        <button
          className="mt-auto inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#C0392B] bg-[#C0392B] px-5 text-sm font-bold !text-white transition hover:border-[#A93226] hover:bg-[#A93226] disabled:!text-white disabled:opacity-60 [&_svg]:!text-white"
          disabled={isSubmitting || !barcode.trim()}
          type="submit"
        >
          <PackageCheck size={17} />
          {isSubmitting ? "Starting..." : "Start Receiving"}
        </button>
      </form>
      {error ? (
        <p className="mt-3 text-sm font-semibold text-red-700">{error}</p>
      ) : null}
    </section>
  );
}


function TableHead({ children }: { children: string }) {
  return (
    <th className="whitespace-nowrap px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-gray-500">
      {children}
    </th>
  );
}


function formatStatus(status: InventoryOrderStatus) {
  return status.replace(/_/g, " ");
}


function formatQuantity(value: string | null | undefined, unit: InventoryUnit) {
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


function formatCurrency(value: string | number | null | undefined, currency = "EUR") {
  const number = Number(value ?? 0);
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: currency || "EUR",
  }).format(Number.isNaN(number) ? 0 : number);
}


function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}


function formatNullableDateTime(value?: string | null) {
  return value ? formatDateTime(value) : "-";
}


function formatBranchScanReason(value: string | null | undefined) {
  if (value === "ITEM_FOUND") return "Item Found";
  if (value === "RECHECK_REQUIRED") return "Recheck Required";
  if (value === "OTHER") return "Other";
  return "Not recorded";
}


function vibrateForScan(success: boolean) {
  if (!navigator.vibrate) return;
  navigator.vibrate(success ? 50 : [40, 30, 40]);
}
