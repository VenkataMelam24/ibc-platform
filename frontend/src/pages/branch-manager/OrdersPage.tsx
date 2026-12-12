import {
  Eye,
  FileText,
  Mail,
  Package,
  PackageCheck,
  RefreshCw,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { useBranchManager } from "../../layouts/BranchManagerLayout";
import { cancelInventoryOrder, getBranchInventoryOrders } from "../../services/inventoryService";
import { closePurchaseOrder } from "../../services/stockService";
import {
  downloadDirectPOPdf,
  emailDirectPOToVendor,
  getBranchVendorPurchaseOrder,
  getBranchVendorReceivingLabelData,
  getBranchVendorReceivingSession,
  listPOInvoices,
  listDirectPOs,
  markBranchVendorLabelsPrinted,
  receiveBranchVendorPurchaseOrder,
  resolveBranchVendorInvoice,
  uploadBranchVendorInvoice,
  validateBranchVendorInvoice,
  type DirectInvoiceSummary,
  type DirectPOStatus,
  type DirectPOSummary,
} from "../../services/branchDirectProcurementService";
import {
  ReceiveDeliveryWizard,
  type VendorReceivingApi,
} from "../inventory/WarehouseProcurementCart";
import type {
  InventoryOrder,
  InventoryOrderStatus,
  WarehouseVendorInvoice,
  WarehouseVendorPO,
  WarehouseVendorReceivingSessionRead,
} from "../../types/inventory";

type OrdersTab = "ACTIVE" | "HISTORY";
const ACTIVE_ORDER_STATUSES: InventoryOrderStatus[] = [
  "SUBMITTED",
  "PACKING",
  "PACKED",
  "PARTIALLY_PACKED",
  "IN_TRANSIT",
];
const HISTORY_ORDER_STATUSES: InventoryOrderStatus[] = [
  "RECEIVED",
  "RECEIVED_WITH_DISCREPANCY",
  "CANCELLED",
];

const ACTIVE_VENDOR_PO_STATUSES: DirectPOStatus[] = ["DRAFT", "SENT", "PARTIALLY_RECEIVED"];
const HISTORY_VENDOR_PO_STATUSES: DirectPOStatus[] = ["RECEIVED", "CANCELLED", "CLOSED"];

export default function BranchManagerOrdersPage() {
  const { isLoadingBranches, selectedBranch, selectedBranchId, warehouseEnabled } = useBranchManager();

  if (warehouseEnabled === false) {
    return <VendorPOOrders selectedBranch={selectedBranch} selectedBranchId={selectedBranchId} isLoadingBranches={isLoadingBranches} />;
  }

  return <HeadOfficeOrders selectedBranch={selectedBranch} selectedBranchId={selectedBranchId} isLoadingBranches={isLoadingBranches} />;
}


function HeadOfficeOrders({
  selectedBranch,
  selectedBranchId,
  isLoadingBranches,
}: {
  selectedBranch: { branch_name: string } | null;
  selectedBranchId: string | null;
  isLoadingBranches: boolean;
}) {
  const [orders, setOrders] = useState<InventoryOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<OrdersTab>("ACTIVE");
  const [cancelTarget, setCancelTarget] = useState<InventoryOrder | null>(null);

  async function loadOrders() {
    if (!selectedBranchId) {
      setOrders([]);
      setTotal(0);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError("");
    try {
      const response = await getBranchInventoryOrders(selectedBranchId, {
        page: 1,
        limit: 100,
      });
      setOrders(response.items);
      setTotal(response.total);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load branch orders.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (!isLoadingBranches) {
      void loadOrders();
    }
  }, [isLoadingBranches, selectedBranchId]);

  const summary = useMemo(() => {
    return {
      submitted: orders.filter((order) => order.status === "SUBMITTED").length,
      inProgress: orders.filter((order) =>
        order.status === "PACKING" || order.status === "PACKED" || order.status === "PARTIALLY_PACKED",
      ).length,
      inTransit: orders.filter((order) => order.status === "IN_TRANSIT").length,
      totalPoValue: orders.reduce(
        (sum, order) => sum + Number(order.total_po_value || 0),
        0,
      ),
      currency: orders[0]?.currency ?? "EUR",
    };
  }, [orders]);
  const activeOrders = useMemo(
    () => orders.filter((order) => ACTIVE_ORDER_STATUSES.includes(order.status)),
    [orders],
  );
  const historyOrders = useMemo(
    () => orders
      .filter((order) => HISTORY_ORDER_STATUSES.includes(order.status))
      .sort((left, right) => historyDateValue(right.received_at ?? right.cancelled_at ?? right.created_at) - historyDateValue(left.received_at ?? left.cancelled_at ?? left.created_at)),
    [orders],
  );
  const visibleOrders = activeTab === "ACTIVE" ? activeOrders : historyOrders;

  if (!selectedBranchId) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <ShoppingCart className="mx-auto text-[#C0392B]" size={38} />
        <p className="mt-3 text-base font-bold text-gray-900">Select a branch</p>
        <p className="mt-1 text-sm text-gray-500">
          Choose an assigned branch to view submitted orders.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
            Orders
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-gray-950">
            Orders
          </h1>
          <p className="mt-2 max-w-3xl text-sm font-medium text-gray-600">
            Track inventory orders submitted to Head Office.
          </p>
          {selectedBranch ? (
            <p className="mt-1 text-xs font-bold uppercase tracking-wide text-gray-500">
              {selectedBranch.branch_name}
            </p>
          ) : null}
        </div>
        <button
          className="btn btn-secondary"
          disabled={isLoading}
          type="button"
          onClick={loadOrders}
        >
          <RefreshCw className={isLoading ? "animate-spin" : ""} size={16} />
          Refresh
        </button>
      </div>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Total Orders" value={total} />
        <SummaryCard label="Submitted" value={summary.submitted} />
        <SummaryCard label="In Transit" value={summary.inTransit} />
        <SummaryCard
          label="Total PO Value"
          value={formatCurrency(summary.totalPoValue, summary.currency)}
        />
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap gap-2 border-b border-gray-200 px-5 py-4">
          <button
            aria-pressed={activeTab === "ACTIVE"}
            className={orderTabButtonClass(activeTab === "ACTIVE")}
            type="button"
            onClick={() => setActiveTab("ACTIVE")}
          >
            Active Orders <span className="text-current">({activeOrders.length})</span>
          </button>
          <button
            aria-pressed={activeTab === "HISTORY"}
            className={orderTabButtonClass(activeTab === "HISTORY")}
            type="button"
            onClick={() => setActiveTab("HISTORY")}
          >
            History <span className="text-current">({historyOrders.length})</span>
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[980px] divide-y divide-gray-200 text-left">
            <thead className="bg-gray-50">
              {activeTab === "ACTIVE" ? (
                <tr>
                  <TableHead>PO ID</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Submitted At</TableHead>
                  <TableHead>Items</TableHead>
                  <TableHead>Requested Units</TableHead>
                  <TableHead>PO Value</TableHead>
                  <TableHead>Actions</TableHead>
                </tr>
              ) : (
                <tr>
                  <TableHead>PO ID</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Completed At</TableHead>
                  <TableHead>Items</TableHead>
                  <TableHead>PO Value</TableHead>
                  <TableHead>Case</TableHead>
                  <TableHead>Actions</TableHead>
                </tr>
              )}
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                <tr>
                  <td className="px-4 py-8 text-center text-sm font-semibold text-gray-500" colSpan={7}>
                    Loading orders...
                  </td>
                </tr>
              ) : visibleOrders.length === 0 ? (
                <tr>
                  <td className="px-4 py-12 text-center" colSpan={7}>
                    <PackageCheck className="mx-auto text-gray-400" size={38} />
                    <p className="mt-3 text-sm font-extrabold text-gray-950">
                      {activeTab === "ACTIVE" ? "No active orders yet." : "No completed orders yet."}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-gray-500">
                      {activeTab === "ACTIVE"
                        ? "Submitted replenishment carts will appear here."
                        : "Received and cancelled orders will appear here."}
                    </p>
                  </td>
                </tr>
              ) : (
                visibleOrders.map((order) =>
                  activeTab === "ACTIVE" ? (
                    <tr className="hover:bg-gray-50/70" key={order.id}>
                      <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                        {order.po_number ?? order.order_number}
                      </td>
                      <td className="px-4 py-4">
                        <StatusBadge status={order.status} />
                      </td>
                      <td className="px-4 py-4 text-sm font-semibold text-gray-600">
                        {formatDateTime(order.submitted_at)}
                      </td>
                      <td className="px-4 py-4 text-sm font-bold text-gray-950">
                        {order.items_count}
                      </td>
                      <td className="px-4 py-4 text-sm font-bold text-gray-950">
                        {order.total_requested_units}
                      </td>
                      <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                        {formatCurrency(order.total_po_value, order.currency)}
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-2">
                          <Link className="btn btn-secondary btn-sm" to={`/branch-manager/orders/${order.id}`}>
                            <Eye size={15} />
                            View Details
                          </Link>
                          {(order.status === "SUBMITTED" || order.status === "PACKING") && (
                            <button
                              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-extrabold text-red-700 hover:bg-red-100 transition-colors"
                              type="button"
                              onClick={() => setCancelTarget(order)}
                            >
                              <Trash2 size={13} />
                              Cancel
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    <tr className="hover:bg-gray-50/70" key={order.id}>
                      <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                        {order.po_number ?? order.order_number}
                      </td>
                      <td className="px-4 py-4">
                        <StatusBadge status={order.status} />
                      </td>
                      <td className="px-4 py-4 text-sm font-semibold text-gray-600">
                        {formatNullableDateTime(order.received_at ?? order.cancelled_at)}
                      </td>
                      <td className="px-4 py-4 text-sm font-bold text-gray-950">
                        {order.items_count}
                      </td>
                      <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                        {formatCurrency(order.total_po_value, order.currency)}
                      </td>
                      <td className="px-4 py-4">
                        {order.status === "RECEIVED_WITH_DISCREPANCY" ? (
                          <span className="inline-flex rounded-full bg-red-50 px-2.5 py-1 text-xs font-extrabold text-red-700">
                            {order.discrepancy_case_number || "Open case"}
                          </span>
                        ) : (
                          <span className="text-sm font-semibold text-gray-500">-</span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <Link className="btn btn-secondary btn-sm" to={`/branch-manager/orders/${order.id}`}>
                          <Eye size={15} />
                          View Details
                        </Link>
                      </td>
                    </tr>
                  ),
                )
              )}
            </tbody>
          </table>
        </div>
      </section>

      {cancelTarget && (
        <CancelOrderModal
          order={cancelTarget}
          onClose={() => setCancelTarget(null)}
          onCancelled={(updated) => {
            setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
            setCancelTarget(null);
          }}
        />
      )}
    </div>
  );
}


type TaggedPO = DirectPOSummary & { _source: "direct" | "legacy"; _history_at: string };

function VendorPOOrders({
  selectedBranch,
  selectedBranchId,
  isLoadingBranches,
}: {
  selectedBranch: { branch_name: string } | null;
  selectedBranchId: string | null;
  isLoadingBranches: boolean;
}) {
  const [allPOs, setAllPOs] = useState<TaggedPO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<OrdersTab>("ACTIVE");
  const [selectedPOId, setSelectedPOId] = useState<string | null>(null);
  // Set by the cart after submitting: which orders were emailed to vendors.
  const location = useLocation();
  const submitNotice = (location.state as { notice?: string; emailNotes?: string[] } | null) ?? null;

  async function loadPOs() {
    if (!selectedBranchId) {
      setAllPOs([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError("");
    try {
      const [directResult, warehouseResult] = await Promise.all([
        listDirectPOs(selectedBranchId),
        getBranchInventoryOrders(selectedBranchId, { page: 1, limit: 100 }),
      ]);
      const directTagged: TaggedPO[] = directResult.map((po) => ({
        ...po,
        _source: "direct" as const,
        _history_at: po.closed_at ?? po.receiving_events?.[0]?.received_at ?? po.updated_at ?? po.created_at,
      }));
      const legacyTagged: TaggedPO[] = warehouseResult.items.map((order) => ({
        id: order.id,
        po_number: order.po_number ?? order.order_number,
        vendor_name: "Head Office",
        status: (order.status === "RECEIVED_WITH_DISCREPANCY" ? "RECEIVED" : order.status) as DirectPOStatus,
        total_value: Number(order.total_po_value || 0),
        currency: order.currency,
        created_at: order.submitted_at || order.created_at,
        _history_at: order.received_at ?? order.cancelled_at ?? order.created_at,
        items_count: order.items_count,
        _source: "legacy" as const,
      }));
      setAllPOs([...directTagged, ...legacyTagged]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load purchase orders.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (!isLoadingBranches) {
      void loadPOs();
    }
  }, [isLoadingBranches, selectedBranchId]);

  const activePOs = useMemo(
    () => allPOs.filter((po) => po._source === "direct" && ACTIVE_VENDOR_PO_STATUSES.includes(po.status)),
    [allPOs],
  );
  const historyPOs = useMemo(
    () => allPOs
      .filter((po) => HISTORY_VENDOR_PO_STATUSES.includes(po.status))
      .sort((left, right) => historyDateValue(right._history_at) - historyDateValue(left._history_at)),
    [allPOs],
  );
  const visiblePOs = activeTab === "ACTIVE" ? activePOs : historyPOs;

  const totalValue = useMemo(
    () => allPOs.reduce((sum, po) => sum + Number(po.total_value || 0), 0),
    [allPOs],
  );

  if (!selectedBranchId) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <ShoppingCart className="mx-auto text-[#C0392B]" size={38} />
        <p className="mt-3 text-base font-bold text-gray-900">Select a branch</p>
        <p className="mt-1 text-sm text-gray-500">
          Choose an assigned branch to view vendor purchase orders.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
            Orders
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-gray-950">
            Vendor Purchase Orders
          </h1>
          <p className="mt-2 max-w-3xl text-sm font-medium text-gray-600">
            Purchase orders created directly with vendors for this branch.
          </p>
          {selectedBranch ? (
            <p className="mt-1 text-xs font-bold uppercase tracking-wide text-gray-500">
              {selectedBranch.branch_name}
            </p>
          ) : null}
        </div>
        <button
          className="btn btn-secondary"
          disabled={isLoading}
          type="button"
          onClick={loadPOs}
        >
          <RefreshCw className={isLoading ? "animate-spin" : ""} size={16} />
          Refresh
        </button>
      </div>

      {submitNotice?.notice ? (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900" role="status">
          {submitNotice.notice}
          {submitNotice.emailNotes?.length ? (
            <ul className="mt-2 list-disc space-y-0.5 pl-5 font-semibold text-amber-800">
              {submitNotice.emailNotes.map((line) => <li key={line}>{line}</li>)}
            </ul>
          ) : null}
        </section>
      ) : null}

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Total Orders" value={allPOs.length} />
        <SummaryCard label="Active" value={activePOs.length} />
        <SummaryCard label="Received" value={allPOs.filter((po) => po.status === "RECEIVED").length} />
        <SummaryCard
          label="Total PO Value"
          value={formatCurrency(totalValue, allPOs[0]?.currency ?? "EUR")}
        />
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap gap-2 border-b border-gray-200 px-5 py-4">
          <button
            aria-pressed={activeTab === "ACTIVE"}
            className={orderTabButtonClass(activeTab === "ACTIVE")}
            type="button"
            onClick={() => setActiveTab("ACTIVE")}
          >
            Active Orders <span className="text-current">({activePOs.length})</span>
          </button>
          <button
            aria-pressed={activeTab === "HISTORY"}
            className={orderTabButtonClass(activeTab === "HISTORY")}
            type="button"
            onClick={() => setActiveTab("HISTORY")}
          >
            History <span className="text-current">({historyPOs.length})</span>
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[900px] divide-y divide-gray-200 text-left">
            <thead className="bg-gray-50">
              <tr>
                <TableHead>PO Number</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>{activeTab === "ACTIVE" ? "Created" : "Closed / Received"}</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>PO Value</TableHead>
                <TableHead>Actions</TableHead>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                <tr>
                  <td className="px-4 py-8 text-center text-sm font-semibold text-gray-500" colSpan={7}>
                    Loading orders...
                  </td>
                </tr>
              ) : visiblePOs.length === 0 ? (
                <tr>
                  <td className="px-4 py-12 text-center" colSpan={7}>
                    <PackageCheck className="mx-auto text-gray-400" size={38} />
                    <p className="mt-3 text-sm font-extrabold text-gray-950">
                      {activeTab === "ACTIVE" ? "No active orders yet." : "No completed orders yet."}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-gray-500">
                      {activeTab === "ACTIVE"
                        ? "Submit your replenishment cart to create vendor orders."
                        : "Received and cancelled orders will appear here."}
                    </p>
                  </td>
                </tr>
              ) : (
                visiblePOs.map((po) => (
                  <tr className="hover:bg-gray-50/70" key={po.id}>
                    <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                      {po.po_number}
                    </td>
                    <td className="px-4 py-4 text-sm font-bold text-gray-800">
                      {po.vendor_name}
                      {po._source === "direct" ? (
                        <span
                          className={[
                            "mt-0.5 flex items-center gap-1 text-xs font-semibold",
                            po.vendor_emailed_at ? "text-[#166534]" : "text-amber-700",
                          ].join(" ")}
                        >
                          <Mail size={12} aria-hidden />
                          {po.vendor_emailed_at ? `Emailed ${formatDateTime(po.vendor_emailed_at)}` : "Not emailed"}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-4">
                      <VendorPOStatusBadge status={po.status} />
                    </td>
                    <td className="px-4 py-4 text-sm font-semibold text-gray-600">
                      {formatDateTime(activeTab === "HISTORY" ? po._history_at : po.created_at)}
                    </td>
                    <td className="px-4 py-4 text-sm font-bold text-gray-950">
                      {po.items_count}
                    </td>
                    <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                      {formatCurrency(po.total_value, po.currency)}
                    </td>
                    <td className="px-4 py-4">
                      {po._source === "legacy" ? (
                        <Link className="btn btn-secondary btn-sm" to={`/branch-manager/orders/${po.id}`}>
                          <Eye size={15} />
                          View Details
                        </Link>
                      ) : (
                        <button
                          className="btn btn-secondary btn-sm"
                          type="button"
                          onClick={() => setSelectedPOId(po.id)}
                        >
                          <Eye size={15} />
                          View Details
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
      {selectedPOId ? (
        <VendorPODetailDrawer
          branchId={selectedBranchId}
          poId={selectedPOId}
          onClose={() => setSelectedPOId(null)}
          onOrderUpdated={() => void loadPOs()}
        />
      ) : null}
    </div>
  );
}


function VendorPODetailDrawer({
  branchId,
  poId,
  onClose,
  onOrderUpdated,
}: {
  branchId: string;
  poId: string;
  onClose: () => void;
  onOrderUpdated: () => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [po, setPO] = useState<WarehouseVendorPO | null>(null);
  const [invoices, setInvoices] = useState<DirectInvoiceSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isEmailing, setIsEmailing] = useState(false);
  const [isReceiveWizardOpen, setIsReceiveWizardOpen] = useState(false);
  const [initialReceivingSession, setInitialReceivingSession] = useState<WarehouseVendorReceivingSessionRead | null>(null);
  const [error, setError] = useState("");
  const [isClosing, setIsClosing] = useState(false);
  const [closeReason, setCloseReason] = useState("");
  const [isSavingClose, setIsSavingClose] = useState(false);
  const [notice, setNotice] = useState("");

  const receivingApi = useMemo<VendorReceivingApi>(() => ({
    uploadInvoice: (purchaseOrderId, file) =>
      uploadBranchVendorInvoice(branchId, purchaseOrderId, file),
    resolveInvoice: (invoiceId, lines) =>
      resolveBranchVendorInvoice(branchId, invoiceId, lines),
    validateInvoice: (invoiceId, markReview) =>
      validateBranchVendorInvoice(branchId, invoiceId, markReview),
    receivePurchaseOrder: (purchaseOrderId, payload) =>
      receiveBranchVendorPurchaseOrder(branchId, purchaseOrderId, payload),
    getReceivingSession: (sessionId) =>
      getBranchVendorReceivingSession(branchId, sessionId),
    getLabelData: (sessionId) =>
      getBranchVendorReceivingLabelData(branchId, sessionId),
    markLabelsPrinted: (sessionId) =>
      markBranchVendorLabelsPrinted(branchId, sessionId),
  }), [branchId]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError("");
    Promise.all([getBranchVendorPurchaseOrder(branchId, poId), listPOInvoices(branchId, poId)])
      .then(([purchaseOrder, purchaseOrderInvoices]) => {
        if (!active) return;
        setPO(purchaseOrder);
        setInvoices(purchaseOrderInvoices);
      })
      .catch((caughtError) => {
        if (!active) return;
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load purchase order details.",
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [branchId, poId]);

  async function handleClosePO() {
    if (!po) return;
    setIsSavingClose(true);
    setError("");
    try {
      const closed = await closePurchaseOrder(po.id, closeReason.trim());
      setPO(await getBranchVendorPurchaseOrder(branchId, poId));
      setIsClosing(false);
      setCloseReason("");
      setNotice(
        closed.status === "CANCELLED"
          ? `${closed.po_number} cancelled. Nothing was received for it.`
          : `${closed.po_number} closed. Only what was confirmed stays in stock.`,
      );
      onOrderUpdated();
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unable to close the order.");
    } finally {
      setIsSavingClose(false);
    }
  }

  async function handleEmailVendor() {
    setIsEmailing(true);
    setError("");
    setNotice("");
    try {
      const result = await emailDirectPOToVendor(branchId, poId);
      setPO(await getBranchVendorPurchaseOrder(branchId, poId));
      if (result.vendor_emailed) {
        setNotice("Emailed to the vendor with the PDF. You got a copy.");
        onOrderUpdated();
      } else {
        setError(result.vendor_email_note ?? "The email could not be sent.");
      }
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "The email could not be sent.");
    } finally {
      setIsEmailing(false);
    }
  }

  async function handleDownload() {
    setIsDownloading(true);
    setError("");
    try {
      const blob = await downloadDirectPOPdf(branchId, poId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${po?.po_number ?? poId}.pdf`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Unable to download the PO.",
      );
    } finally {
      setIsDownloading(false);
    }
  }

  async function handleReceiveOrder() {
    if (!po) return;
    setError("");
    if (po.next_action === "confirm_labels" && po.latest_receiving_session_id) {
      try {
        setInitialReceivingSession(
          await receivingApi.getReceivingSession(po.latest_receiving_session_id),
        );
      } catch (caughtError) {
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load the pending receiving session.",
        );
        return;
      }
    } else {
      setInitialReceivingSession(null);
    }
    setIsReceiveWizardOpen(true);
  }

  const canReceive = po
    ? (["SENT", "PARTIALLY_RECEIVED"].includes(po.status) || po.next_action === "confirm_labels")
      && po.status !== "RECEIVED" && po.status !== "CLOSED"
    : false;
  const receiveActionLabel = po?.next_action === "confirm_labels"
    ? "Continue Receiving"
    : po?.next_action === "receive_remaining"
      ? "Receive Remaining"
      : "Receive Order";
  const latestReceivingEvent = po?.receiving_events?.[0];
  const canClose = po ? ["SENT", "PARTIALLY_RECEIVED"].includes(po.status) : false;

  return (
    <div
      aria-label="Purchase order details"
      aria-modal="true"
      className="fixed inset-0 z-[90] bg-black/35"
      role="dialog"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside className="ml-auto flex h-full w-full max-w-[760px] flex-col border-l border-gray-200 bg-white shadow-2xl">
        <header className="border-b border-gray-200 px-5 py-4 sm:px-7 sm:py-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-extrabold uppercase tracking-wide text-[#B2761B]">
                Vendor Purchase Order
              </p>
              <h2 className="mt-1 truncate text-xl font-extrabold text-gray-950 sm:text-2xl">
                {po?.po_number ?? "Purchase order details"}
              </h2>
              {po ? <p className="mt-1 text-sm font-semibold text-gray-500">{po.vendor_name}</p> : null}
            </div>
            <button
              ref={closeButtonRef}
              aria-label="Close purchase order details"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-900"
              type="button"
              onClick={onClose}
            >
              <X size={20} />
            </button>
          </div>
          {po ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <VendorPOStatusBadge status={po.status} />
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-700">
                {po.item_count} item{po.item_count === 1 ? "" : "s"}
              </span>
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-700">
                {formatCurrency(po.total_value, po.currency)}
              </span>
            </div>
          ) : null}
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7">
          {isLoading ? (
            <div className="space-y-4" aria-label="Loading purchase order details">
              <div className="h-24 animate-pulse rounded-2xl bg-gray-100" />
              <div className="h-64 animate-pulse rounded-2xl bg-gray-100" />
            </div>
          ) : error && !po ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
              {error}
            </div>
          ) : po ? (
            <>
              {error ? (
                <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
                  {error}
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <PODetailMeta label="Created By" value={po.created_by_name || "Not recorded"} />
                <PODetailMeta label="Created At" value={formatDateTime(po.created_at)} />
                <PODetailMeta
                  label="Received By"
                  value={latestReceivingEvent?.received_by_name || "Not received"}
                />
                <PODetailMeta
                  label="Received At"
                  value={latestReceivingEvent ? formatDateTime(latestReceivingEvent.received_at) : "Not received"}
                />
                <PODetailMeta label="Total Packs" value={String(po.total_quantity)} />
              </div>

              {(po.receiving_events?.length ?? 0) > 1 ? (
                <section className="mt-5 rounded-2xl border border-gray-200 p-4">
                  <h3 className="text-sm font-extrabold text-gray-950">Receiving History</h3>
                  <div className="mt-3 divide-y divide-gray-100">
                    {po.receiving_events?.map((event) => (
                      <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm" key={event.receiving_session_id}>
                        <div>
                          <p className="font-extrabold text-gray-950">{event.received_by_name}</p>
                          <p className="text-xs font-semibold text-gray-500">{formatDateTime(event.received_at)}</p>
                        </div>
                        <span className="font-bold text-gray-700">
                          {event.received_quantity} pack{event.received_quantity === 1 ? "" : "s"}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              <section className="mt-5 overflow-hidden rounded-2xl border border-gray-200">
                <div className="border-b border-gray-100 bg-gray-50 px-4 py-3">
                  <h3 className="text-sm font-extrabold text-gray-950">Items</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-[700px] divide-y divide-gray-100 text-left">
                    <thead>
                      <tr>
                        {['Product', 'Pack', 'Quantity', 'Unit Price', 'Line Total', 'Received'].map((column) => (
                          <th className="px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-gray-500" key={column}>
                            {column}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(po.items ?? []).map((item) => (
                        <tr key={item.id}>
                          <td className="px-4 py-4">
                            <p className="text-sm font-extrabold text-gray-950">
                              {item.display_name || item.product_name}
                            </p>
                            {item.display_name && item.display_name !== item.product_name ? (
                              <p className="mt-1 text-xs font-semibold text-gray-500">{item.product_name}</p>
                            ) : null}
                          </td>
                          <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                            {item.pack_type} · {item.quantity_per_pack} {item.quantity_unit}
                          </td>
                          <td className="px-4 py-4 text-sm font-semibold text-gray-700">{item.quantity}</td>
                          <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                            {formatCurrency(item.unit_price, item.currency)}
                          </td>
                          <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                            {formatCurrency(item.line_total, item.currency)}
                          </td>
                          <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                            {item.received_quantity}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {invoices.length > 0 ? (
                <section className="mt-5 rounded-2xl border border-gray-200">
                  <div className="border-b border-gray-100 bg-gray-50 px-4 py-3">
                    <h3 className="text-sm font-extrabold text-gray-950">Financial Summary</h3>
                  </div>
                  <div className="divide-y divide-gray-100">
                    {invoices
                      .map((inv) => {
                        const cur = inv.currency || po.currency;
                        return (
                          <div className="px-4 py-3" key={inv.id}>
                            <p className="text-xs font-bold uppercase tracking-wide text-gray-500">
                              {inv.invoice_number || inv.file_name || "Invoice"}
                            </p>
                            <div className="mt-2 grid grid-cols-3 gap-3">
                              <div>
                                <p className="text-xs font-semibold text-gray-500">Net Amount</p>
                                <p className="mt-0.5 text-sm font-extrabold text-gray-950">
                                  {inv.subtotal != null ? formatCurrency(inv.subtotal, cur) : "-"}
                                </p>
                              </div>
                              <div>
                                <p className="text-xs font-semibold text-gray-500">Tax</p>
                                <p className="mt-0.5 text-sm font-extrabold text-gray-950">
                                  {inv.tax_total != null ? formatCurrency(inv.tax_total, cur) : "-"}
                                </p>
                              </div>
                              <div>
                                <p className="text-xs font-semibold text-gray-500">Gross Total</p>
                                <p className="mt-0.5 text-sm font-extrabold text-[#6B1E2E]">
                                  {inv.grand_total != null ? formatCurrency(inv.grand_total, cur) : "Not extracted"}
                                </p>
                              </div>
                            </div>
                            {(inv.tax_breakdown?.length ?? 0) > 0 ? (
                              <div className="mt-3 overflow-hidden rounded-xl border border-gray-200">
                                <div className="grid grid-cols-4 bg-gray-50 px-3 py-2 text-xs font-extrabold text-gray-500">
                                  <span>Tax Rate</span>
                                  <span>Net</span>
                                  <span>Tax</span>
                                  <span>Gross</span>
                                </div>
                                {inv.tax_breakdown?.map((taxRow) => (
                                  <div className="grid grid-cols-4 border-t border-gray-100 px-3 py-2 text-sm font-bold text-gray-800" key={`${inv.id}-${taxRow.rate}`}>
                                    <span>{formatTaxRate(taxRow.rate)}</span>
                                    <span>{taxRow.taxable_amount != null ? formatCurrency(taxRow.taxable_amount, cur) : "-"}</span>
                                    <span>{formatCurrency(taxRow.tax_amount, cur)}</span>
                                    <span>{taxRow.gross_amount != null ? formatCurrency(taxRow.gross_amount, cur) : "-"}</span>
                                  </div>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    <div className="bg-gray-50 px-4 py-3">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold uppercase tracking-wide text-gray-500">PO Value</p>
                        <p className="text-sm font-extrabold text-gray-950">
                          {formatCurrency(po.total_value, po.currency)}
                        </p>
                      </div>
                    </div>
                  </div>
                </section>
              ) : null}

              <section className="mt-5 rounded-2xl border border-gray-200 p-4">
                <h3 className="text-base font-extrabold text-gray-950">Invoices</h3>
                <p className="mt-1 text-sm font-semibold text-gray-500">
                  Invoice history and validation status for this PO.
                </p>
                <div className="mt-4 space-y-2">
                  {invoices.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-4 text-sm font-bold text-gray-500">
                      No invoices uploaded for this PO.
                    </p>
                  ) : (
                    invoices.map((invoice) => (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-50 p-3" key={invoice.id}>
                        <div>
                          <p className="text-sm font-extrabold text-gray-950">
                            {invoice.invoice_number || invoice.file_name || "Vendor invoice"}
                          </p>
                          <p className="mt-1 text-xs font-semibold text-gray-500">
                            {formatDateTime(invoice.uploaded_at)}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          {invoice.grand_total != null ? (
                            <span className="text-sm font-extrabold text-gray-950">
                              {formatCurrency(invoice.grand_total, invoice.currency || po.currency)}
                            </span>
                          ) : null}
                          <span className="rounded-full bg-white px-3 py-1 text-xs font-extrabold text-gray-700 ring-1 ring-gray-200">
                            {invoice.status.replace(/_/g, " ")}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  className="btn btn-secondary"
                  disabled={isDownloading}
                  type="button"
                  onClick={() => void handleDownload()}
                >
                  <FileText size={16} />
                  {isDownloading ? "Downloading..." : "Download PDF"}
                </button>
                {po.status !== "CANCELLED" && po.status !== "CLOSED" ? (
                  <button
                    className="btn btn-secondary"
                    disabled={isEmailing}
                    type="button"
                    onClick={() => void handleEmailVendor()}
                  >
                    <Mail size={16} />
                    {isEmailing ? "Sending..." : po.vendor_emailed_at ? "Resend email" : "Email to vendor"}
                  </button>
                ) : null}
                {canReceive ? (
                  <button
                    className="btn btn-primary"
                    type="button"
                    onClick={() => void handleReceiveOrder()}
                  >
                    <Package size={16} />
                    {receiveActionLabel}
                  </button>
                ) : null}
                {canClose && !isClosing ? (
                  <button className="btn btn-secondary" type="button" onClick={() => setIsClosing(true)}>
                    <X size={16} />
                    Close order
                  </button>
                ) : null}
              </div>
              {notice ? (
                <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800" role="status">
                  {notice}
                </p>
              ) : null}
              {isClosing && po ? (
                <section className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                  <h3 className="text-sm font-extrabold text-gray-950">
                    {po.status === "PARTIALLY_RECEIVED" ? "Close this order? The rest is not coming." : "Cancel this order? Nothing has arrived."}
                  </h3>
                  <p className="mt-1 text-xs font-semibold text-gray-600">
                    Stock does not change: only what was confirmed was added. The reason is saved on the order and in the audit log.
                  </p>
                  <label className="mt-3 block text-xs font-extrabold uppercase tracking-wide text-gray-600" htmlFor="close-po-reason">
                    Reason
                  </label>
                  <textarea
                    className="mt-1 min-h-16 w-full rounded-xl border border-gray-200 bg-white p-3 text-sm font-semibold outline-none focus:border-[#E8B96A]"
                    id="close-po-reason"
                    placeholder="e.g. vendor has no more rice this week"
                    value={closeReason}
                    onChange={(event) => setCloseReason(event.target.value)}
                  />
                  <div className="mt-3 flex gap-2">
                    <button
                      className="btn btn-primary"
                      disabled={isSavingClose || closeReason.trim().length < 3}
                      type="button"
                      onClick={() => void handleClosePO()}
                    >
                      {isSavingClose ? "Closing..." : "Close order"}
                    </button>
                    <button className="btn btn-secondary" type="button" onClick={() => setIsClosing(false)}>
                      Keep it open
                    </button>
                  </div>
                </section>
              ) : null}
            </>
          ) : null}
        </div>
      </aside>
      {isReceiveWizardOpen && po ? (
        <ReceiveDeliveryWizard
          api={receivingApi}
          initialSession={initialReceivingSession}
          po={po}
          onClose={() => setIsReceiveWizardOpen(false)}
          onInvoiceUpdated={(invoice: WarehouseVendorInvoice) => {
            setInvoices((current) => [
              {
                id: invoice.id,
                invoice_number: invoice.invoice_number,
                file_name: invoice.file_name,
                status: invoice.status,
                uploaded_at: invoice.created_at,
              },
              ...current.filter((item) => item.id !== invoice.id),
            ]);
          }}
          onReceived={(purchaseOrder) => {
            setPO(purchaseOrder);
            void listPOInvoices(branchId, poId).then(setInvoices);
            onOrderUpdated();
          }}
        />
      ) : null}
    </div>
  );
}


function PODetailMeta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-gray-50 p-4 ring-1 ring-gray-200">
      <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-2 break-words text-sm font-extrabold text-gray-950">{value}</p>
    </div>
  );
}


function CancelOrderModal({
  order,
  onClose,
  onCancelled,
}: {
  order: InventoryOrder;
  onClose: () => void;
  onCancelled: (updated: InventoryOrder) => void;
}) {
  const [reason, setReason] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  async function handleConfirm() {
    if (reason.trim().length < 5) {
      setError("Please provide a reason (at least 5 characters).");
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      const updated = await cancelInventoryOrder(order.id, reason.trim());
      onCancelled(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel order.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <h2 className="text-base font-extrabold text-gray-950">Cancel Order</h2>
            <p className="mt-0.5 text-sm font-semibold text-gray-500">
              {order.po_number ?? order.order_number}
            </p>
          </div>
          <button
            className="ml-4 rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
            type="button"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <div className="px-6 py-5">
          <p className="text-sm font-semibold text-gray-600">
            This order will be moved to History with status <span className="font-extrabold text-red-700">CANCELLED</span>. This cannot be undone.
          </p>
          <label className="mt-4 block">
            <span className="mb-1.5 block text-sm font-extrabold text-gray-800">
              Reason for cancellation <span className="text-red-600">*</span>
            </span>
            <textarea
              ref={textareaRef}
              className="min-h-[96px] w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-red-300 focus:bg-white focus:ring-2 focus:ring-red-100"
              placeholder="e.g. Order placed by mistake, duplicate submission…"
              value={reason}
              onChange={(e) => { setReason(e.target.value); setError(""); }}
            />
          </label>
          {error && (
            <p className="mt-2 text-xs font-bold text-red-600">{error}</p>
          )}
        </div>
        <div className="flex justify-end gap-3 border-t border-gray-100 px-6 py-4">
          <button
            className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-extrabold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            disabled={isSaving}
            type="button"
            onClick={onClose}
          >
            Keep Order
          </button>
          <button
            className="rounded-xl bg-red-600 px-4 py-2 text-sm font-extrabold text-white hover:bg-red-700 disabled:opacity-50"
            disabled={isSaving || reason.trim().length < 5}
            type="button"
            onClick={() => void handleConfirm()}
          >
            {isSaving ? "Cancelling…" : "Cancel Order"}
          </button>
        </div>
      </div>
    </div>
  );
}


function orderTabButtonClass(isActive: boolean) {
  const baseClass =
    "rounded-xl border px-4 py-2 text-sm font-extrabold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E7B067] focus-visible:ring-offset-2";
  const activeClass =
    "border-[#E7B067] bg-[#FFF4E5] text-[#8A4B08] shadow-sm";
  const inactiveClass =
    "border-[#E5E7EB] bg-white text-gray-700 hover:border-gray-300 hover:bg-[#F9FAFB] hover:text-gray-900";

  return `${baseClass} ${isActive ? activeClass : inactiveClass}`;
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
          : status === "PARTIALLY_PACKED"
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


function VendorPOStatusBadge({ status }: { status: DirectPOStatus }) {
  const className =
    status === "SENT"
      ? "bg-blue-50 text-blue-700 ring-blue-200"
      : status === "INVOICED" || status === "PARTIALLY_RECEIVED"
        ? "bg-amber-50 text-amber-700 ring-amber-200"
        : status === "RECEIVED"
          ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
          : "bg-gray-100 text-gray-600 ring-gray-200";
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold ring-1 ${className}`}>
      {status}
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


function formatStatus(status: InventoryOrderStatus) {
  return status.replace(/_/g, " ");
}


function formatCurrency(value: string | number | null | undefined, currency = "EUR") {
  const number = Number(value ?? 0);
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: currency || "EUR",
  }).format(Number.isNaN(number) ? 0 : number);
}


function formatTaxRate(value: string | number) {
  const rate = Number(value);
  return `${Number.isNaN(rate) ? value : rate.toLocaleString("en-GB", { maximumFractionDigits: 3 })}%`;
}


function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}


function historyDateValue(value?: string | null) {
  if (!value) return 0;
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}


function formatNullableDateTime(value?: string | null) {
  return value ? formatDateTime(value) : "-";
}
