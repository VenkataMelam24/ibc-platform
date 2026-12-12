import {
  ArrowLeft,
  ClipboardList,
  PackageCheck,
  Printer,
  Truck,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { FormEvent, forwardRef, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";

import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import {
  dispatchInventoryOrder,
  getInventoryOrderDispatch,
  getOrderPackingSession,
  getInventoryOrder,
  getOrderReceivingDiscrepancy,
  startInventoryPacking,
} from "../../services/inventoryService";
import type {
  InventoryDispatch,
  InventoryOrder,
  InventoryOrderStatus,
  InventoryReceivingDiscrepancyCase,
  InventoryUnit,
  ReplenishmentTriggerType,
} from "../../types/inventory";
import { formatBerlinDateTime } from "../../utils/dateTime";


export default function InventoryOrderDetailPage() {
  const { orderId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const basePath = location.pathname.startsWith("/admin")
    ? "/admin/inventory/orders"
    : "/super-admin/inventory/orders";
  const [order, setOrder] = useState<InventoryOrder | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [dispatch, setDispatch] = useState<InventoryDispatch | null>(null);
  const [isStartingPacking, setIsStartingPacking] = useState(false);
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false);
  const [discrepancyCase, setDiscrepancyCase] = useState<InventoryReceivingDiscrepancyCase | null>(null);
  const [isDispatching, setIsDispatching] = useState(false);
  const [deliveryPersonName, setDeliveryPersonName] = useState("");
  const [expectedDeliveryAt, setExpectedDeliveryAt] = useState("");
  const [dispatchNote, setDispatchNote] = useState("");

  async function loadOrder() {
    if (!orderId) return;
    setIsLoading(true);
    setError("");
    try {
      const nextOrder = await getInventoryOrder(orderId);
      setOrder(nextOrder);
      if (nextOrder.dispatch_id || nextOrder.status === "IN_TRANSIT") {
        setDispatch(await getInventoryOrderDispatch(orderId));
      } else {
        setDispatch(null);
      }
      if (nextOrder.status === "RECEIVED_WITH_DISCREPANCY") {
        setDiscrepancyCase(await getOrderReceivingDiscrepancy(orderId));
      } else {
        setDiscrepancyCase(null);
      }
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load branch order.",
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

  async function openPacking() {
    if (!order) return;
    setIsStartingPacking(true);
    setError("");
    try {
      if (
        order.status === "PACKING" ||
        order.status === "PACKED" ||
        order.status === "PARTIALLY_PACKED"
      ) {
        const session = await getOrderPackingSession(order.id);
        if (session) {
          navigate(`${basePath}/${order.id}/packing/${session.id}`);
          return;
        }
        if (order.status !== "PACKING") {
          setError("No packing session found for this order.");
          return;
        }
      }
      const response = await startInventoryPacking(order.id);
      navigate(`${basePath}/${order.id}/packing/${response.session.id}`);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to start packing.",
      );
    } finally {
      setIsStartingPacking(false);
    }
  }

  async function submitDispatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order) return;
    setIsDispatching(true);
    setError("");
    setSuccess("");
    try {
      const response = await dispatchInventoryOrder(order.id, {
        delivery_person_name: deliveryPersonName.trim() || null,
        expected_delivery_at: expectedDeliveryAt ? new Date(expectedDeliveryAt).toISOString() : null,
        dispatch_note: dispatchNote.trim() || null,
      });
      setOrder(response.order);
      setDispatch(response.dispatch);
      setSuccess("Order dispatched to branch.");
      setDispatchModalOpen(false);
      setDeliveryPersonName("");
      setExpectedDeliveryAt("");
      setDispatchNote("");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to dispatch order.",
      );
    } finally {
      setIsDispatching(false);
    }
  }

  return (
    <SuperAdminLayout
      title={order ? (order.po_number ?? order.order_number) : "Branch Order Detail"}
      subtitle="Review submitted branch order details."
    >
      <div className="space-y-6">
        <Link className="btn btn-secondary" to={basePath}>
          <ArrowLeft size={16} />
          Back to Branch Orders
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
                    Branch Order Detail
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
                <PackingAction
                  onOpenDispatch={() => setDispatchModalOpen(true)}
                  isBusy={isStartingPacking}
                  order={order}
                  onOpenPacking={openPacking}
                />
              </div>
            </section>

            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <SummaryCard label="PO ID" value={order.po_number ?? order.order_number} />
              <SummaryCard label="Branch" value={order.branch_name} />
              <SummaryCard label="Status" value={formatStatus(order.status)} />
              <SummaryCard
                label="Total PO Value"
                value={formatCurrency(order.total_po_value, order.currency)}
              />
            </section>

            {order.notes ? (
              <section className="rounded-2xl border border-[#E8B96A]/30 bg-[#E8B96A]/10 p-4">
                <p className="text-xs font-extrabold uppercase tracking-wide text-[#C0392B]">
                  Head Office Notes
                </p>
                <p className="mt-2 text-sm font-bold leading-6 text-[#3D0F0F]">
                  {order.notes}
                </p>
              </section>
            ) : null}

            {order.master_barcode ? (
              <MasterPackageLabelCard order={order} />
            ) : null}

            <DispatchInfoCard dispatch={dispatch} order={order} />
            <ReceivingStatusCard discrepancyCase={discrepancyCase} order={order} />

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
                <table className="min-w-[1100px] divide-y divide-gray-200 text-left">
                  <thead className="bg-gray-50">
                    <tr>
                      <TableHead>Item</TableHead>
                      <TableHead>Requested Units</TableHead>
                      <TableHead>Unit Price</TableHead>
                      <TableHead>Line Total</TableHead>
                      <TableHead>Requested Quantity</TableHead>
                      <TableHead>Current Branch Stock</TableHead>
                      <TableHead>Reorder Point</TableHead>
                      <TableHead>Max Stock</TableHead>
                      <TableHead>Trigger</TableHead>
                      <TableHead>Note</TableHead>
                      <TableHead>Packed</TableHead>
                      <TableHead>Shortage</TableHead>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {items.length === 0 ? (
                      <tr>
                        <td className="px-4 py-8 text-center text-sm font-semibold text-gray-500" colSpan={12}>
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
                            {formatCurrency(item.unit_price, item.currency)}
                          </td>
                          <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                            {formatCurrency(item.line_total, item.currency)}
                          </td>
                          <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                            {formatQuantity(item.requested_quantity, item.unit)}
                          </td>
                          <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                            {formatQuantity(item.current_branch_quantity, item.unit)}
                          </td>
                          <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                            {formatQuantity(item.reorder_point, item.unit)}
                          </td>
                          <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                            {formatQuantity(item.max_stock, item.unit)}
                          </td>
                          <td className="px-4 py-4">
                            <TriggerBadge trigger={item.trigger_type} />
                          </td>
                          <td className="px-4 py-4 text-sm font-semibold text-gray-600">
                            {item.item_note || "-"}
                          </td>
                          <td className="px-4 py-4 text-sm font-bold text-gray-950">
                            {item.packed_units ?? 0}
                          </td>
                          <td className="px-4 py-4 text-sm font-bold text-gray-950">
                            {item.shortage_units ?? 0}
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
        {dispatchModalOpen && order ? (
          <DispatchModal
            deliveryPersonName={deliveryPersonName}
            dispatchNote={dispatchNote}
            expectedDeliveryAt={expectedDeliveryAt}
            isDispatching={isDispatching}
            order={order}
            onCancel={() => setDispatchModalOpen(false)}
            onDeliveryPersonNameChange={setDeliveryPersonName}
            onDispatchNoteChange={setDispatchNote}
            onExpectedDeliveryAtChange={setExpectedDeliveryAt}
            onSubmit={submitDispatch}
          />
        ) : null}
      </div>
    </SuperAdminLayout>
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


function MasterPackageLabelCard({ order }: { order: InventoryOrder }) {
  const labelRef = useRef<HTMLDivElement | null>(null);
  const masterCode = order.master_barcode ?? "";
  const packedUnits = packedUnitsForOrder(order);
  const packedAtLabel = formatNullableDateTime(order.packed_at);
  const packedByLabel = order.packed_by_name || "Head Office";

  function printMasterLabel() {
    const labelHtml = labelRef.current?.outerHTML;
    if (!labelHtml) {
      window.print();
      return;
    }
    const printWindow = window.open("", "_blank", "width=360,height=260");
    if (!printWindow) {
      window.print();
      return;
    }
    printWindow.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>IBC Master Package Label</title>
          <style>
            * { box-sizing: border-box; }
            @page { size: 50mm 30mm; margin: 0; }
            html, body {
              width: 50mm;
              height: 30mm;
              margin: 0;
              padding: 0;
              background: #ffffff;
              color: #111827;
              font-family: Arial, sans-serif;
            }
            body {
              display: block;
            }
            .master-package-label {
              width: 50mm;
              height: 30mm;
              margin: 0;
              padding: 1.2mm;
              overflow: hidden;
              border: 0.25mm solid #111827;
              border-radius: 0;
              background: #ffffff;
              color: #111827;
              box-shadow: none;
              page-break-inside: avoid;
              break-inside: avoid;
              print-color-adjust: exact;
              -webkit-print-color-adjust: exact;
            }
            .master-label-top {
              display: flex;
              justify-content: space-between;
              gap: 1mm;
              align-items: flex-start;
            }
            .master-label-brand {
              margin: 0;
              font-size: 7px;
              line-height: 1;
              font-weight: 900;
              letter-spacing: 0.12em;
              color: #3D0F0F;
              text-transform: uppercase;
            }
            .master-label-date {
              margin: 0;
              white-space: nowrap;
              font-size: 6px;
              line-height: 1;
              font-weight: 700;
              color: #4B5563;
            }
            .master-label-title {
              margin: 0.8mm 0 0;
              font-size: 7px;
              line-height: 1;
              font-weight: 900;
              letter-spacing: 0.10em;
              text-transform: uppercase;
              color: #111827;
            }
            .master-label-body {
              display: grid;
              grid-template-columns: 16mm 1fr;
              align-items: center;
              gap: 1.4mm;
              height: 15mm;
              margin-top: 0.8mm;
            }
            .master-label-qr {
              display: flex;
              align-items: center;
              justify-content: center;
              background: #ffffff;
            }
            .master-label-qr svg {
              width: 14.5mm !important;
              height: 14.5mm !important;
              display: block;
            }
            .master-label-code {
              margin: 0;
              overflow-wrap: anywhere;
              word-break: break-word;
              font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
              font-size: 7.2px;
              line-height: 1.05;
              font-weight: 900;
              color: #111827;
            }
            .master-label-meta {
              margin-top: 0.8mm;
              border-top: 0.25mm solid #E5E7EB;
              padding-top: 0.8mm;
              font-size: 5.8px;
              line-height: 1.16;
              font-weight: 700;
              color: #374151;
            }
            .master-label-meta p { margin: 0 0 0.25mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .master-label-meta strong { color: #111827; }
            .screen-only {
              display: none !important;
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
    <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-emerald-700">
            Master Package Label
          </p>
          <h2 className="mt-2 text-xl font-extrabold text-gray-950">
            Printable packed-order label
          </h2>
          <p className="mt-1 text-sm font-semibold text-gray-600">
            Scan this label to identify the whole packed branch package.
          </p>
        </div>
        <button
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-extrabold text-white shadow-[0_4px_12px_rgba(192,57,43,0.2)] transition hover:bg-[#A93226]"
          type="button"
          onClick={printMasterLabel}
        >
          <Printer size={16} />
          Print Master Label
        </button>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[240px_1fr]">
        <div className="rounded-2xl border border-gray-200 bg-gray-50 p-3">
          <MasterPackagePrintableLabel
            branchName={order.branch_name}
            masterCode={masterCode}
            orderNumber={order.po_number ?? order.order_number}
            packedUnits={packedUnits}
            ref={labelRef}
          />
        </div>
        <div className="grid content-start gap-3 sm:grid-cols-2">
          <InfoTile label="Master Code" value={masterCode} />
          <InfoTile label="Order Number" value={order.po_number ?? order.order_number} />
          <InfoTile label="Branch" value={order.branch_name} />
          <InfoTile label="Packed By" value={packedByLabel} />
          <InfoTile label="Packed At" value={packedAtLabel} />
          <InfoTile label="Packed Units" value={`${packedUnits} units`} />
        </div>
      </div>
    </section>
  );
}


type MasterPackagePrintableLabelProps = {
  branchName: string;
  masterCode: string;
  orderNumber: string;
  packedUnits: number;
};

const MasterPackagePrintableLabel = forwardRef<HTMLDivElement, MasterPackagePrintableLabelProps>(
  function MasterPackagePrintableLabel(
    {
      branchName,
      masterCode,
      orderNumber,
      packedUnits,
    },
    ref,
  ) {
    return (
      <div
        className="master-package-label mx-auto flex h-[30mm] w-[50mm] flex-col overflow-hidden border border-gray-900 bg-white p-[1.2mm] text-gray-950 shadow-sm"
        ref={ref}
      >
        <div className="master-label-top flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="master-label-brand text-[7px] font-black uppercase leading-none tracking-[0.12em] text-[#3D0F0F]">
              IBC
            </p>
            <p className="master-label-title mt-[0.8mm] text-[7px] font-black uppercase leading-none tracking-[0.1em] text-gray-950">
              Master Package
            </p>
          </div>
          <p className="master-label-date whitespace-nowrap text-[6px] font-bold leading-none text-gray-600">
            Units {packedUnits}
          </p>
        </div>
        <div className="master-label-body mt-[0.8mm] grid h-[15mm] grid-cols-[16mm_1fr] items-center gap-[1.4mm]">
          <div className="master-label-qr flex items-center justify-center bg-white">
            <QRCodeSVG
              bgColor="#FFFFFF"
              fgColor="#000000"
              level="M"
              marginSize={1}
              size={55}
              value={masterCode}
            />
          </div>
          <p className="master-label-code break-words font-mono text-[7.2px] font-black leading-[1.05] text-gray-950">
            {masterCode}
          </p>
        </div>
        <div className="master-label-meta mt-[0.8mm] border-t border-gray-200 pt-[0.8mm] text-[5.8px] font-bold leading-[1.16] text-gray-700">
          <p className="truncate"><strong className="text-gray-950">Order:</strong> {orderNumber}</p>
          <p className="truncate"><strong className="text-gray-950">Branch:</strong> {branchName}</p>
          <p className="truncate"><strong className="text-gray-950">Units:</strong> {packedUnits}</p>
        </div>
      </div>
    );
  },
);


function PackingAction({
  isBusy,
  onOpenDispatch,
  onOpenPacking,
  order,
}: {
  isBusy: boolean;
  onOpenDispatch: () => void;
  onOpenPacking: () => void;
  order: InventoryOrder;
}) {
  if (order.status === "PACKED" || order.status === "PARTIALLY_PACKED") {
    return (
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-secondary" disabled={isBusy} type="button" onClick={onOpenPacking}>
          <PackageCheck size={16} />
          {isBusy ? "Opening..." : "View Packing Details"}
        </button>
        <button className="btn btn-primary" type="button" onClick={onOpenDispatch}>
          <Truck size={16} />
          Dispatch to Branch
        </button>
      </div>
    );
  }
  if (order.status === "IN_TRANSIT") {
    return (
      <span className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-extrabold text-blue-700">
        <Truck size={16} />
        In Transit
      </span>
    );
  }
  if (order.status === "RECEIVED") {
    return (
      <span className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-extrabold text-emerald-700">
        <PackageCheck size={16} />
        Received
      </span>
    );
  }
  if (order.status === "RECEIVED_WITH_DISCREPANCY") {
    return (
      <span className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-extrabold text-red-700">
        <PackageCheck size={16} />
        Received with discrepancy
      </span>
    );
  }
  if (order.status === "PACKING") {
    return (
      <button className="btn btn-primary" disabled={isBusy} type="button" onClick={onOpenPacking}>
        <PackageCheck size={16} />
        {isBusy ? "Opening..." : "Continue Packing"}
      </button>
    );
  }
  if (order.status === "SUBMITTED") {
    return (
      <button className="btn btn-primary" disabled={isBusy} type="button" onClick={onOpenPacking}>
        <PackageCheck size={16} />
        {isBusy ? "Starting..." : "Pack Order"}
      </button>
    );
  }
  return (
    <button className="btn btn-disabled" disabled type="button">
      <PackageCheck size={16} />
      Packing unavailable
    </button>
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


function ReceivingStatusCard({
  discrepancyCase,
  order,
}: {
  discrepancyCase: InventoryReceivingDiscrepancyCase | null;
  order: InventoryOrder;
}) {
  if (order.status !== "RECEIVED" && order.status !== "RECEIVED_WITH_DISCREPANCY") {
    return null;
  }
  if (order.status === "RECEIVED") {
    return (
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
        <div className="flex items-center gap-2">
          <PackageCheck className="text-emerald-700" size={18} />
          <h2 className="text-lg font-extrabold text-emerald-950">Clean received</h2>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <InfoTile label="Received At" value={formatNullableDateTime(order.received_at)} />
          <InfoTile label="Received By" value={order.received_by_name || "-"} />
          <InfoTile label="Status" value="RECEIVED" />
          <InfoTile label="Case" value="No discrepancy" />
        </div>
      </section>
    );
  }
  return (
    <section className="rounded-2xl border border-red-200 bg-red-50 p-4">
      <div className="flex items-center gap-2">
        <PackageCheck className="text-red-700" size={18} />
        <h2 className="text-lg font-extrabold text-red-950">Discrepancy case</h2>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <InfoTile label="Case Number" value={discrepancyCase?.case_number ?? order.discrepancy_case_number ?? "-"} />
        <InfoTile label="Status" value={discrepancyCase?.status ?? "OPEN"} />
        <InfoTile label="Expected Units" value={String(discrepancyCase?.expected_units ?? "-")} />
        <InfoTile label="Received Units" value={String(discrepancyCase?.received_units ?? "-")} />
        <InfoTile label="Missing Units" value={String(discrepancyCase?.missing_units ?? "-")} />
        <InfoTile label="Created By" value={discrepancyCase?.created_by_name ?? order.received_by_name ?? "-"} />
        <InfoTile label="Created At" value={formatNullableDateTime(discrepancyCase?.created_at ?? order.received_at)} />
        <InfoTile label="Received At" value={formatNullableDateTime(order.received_at)} />
      </div>
      <p className="mt-4 rounded-xl border border-red-200 bg-white/80 px-3 py-2 text-sm font-bold text-red-900">
        {discrepancyCase?.reason ?? order.receiving_missing_reason ?? "No reason recorded."}
      </p>
      {discrepancyCase?.missing_unit_barcodes?.length ? (
        <div className="mt-4 rounded-xl border border-red-200 bg-white/80 px-3 py-2">
          <p className="text-xs font-extrabold uppercase tracking-wide text-red-700">Missing barcodes</p>
          <p className="mt-1 font-mono text-sm font-bold text-red-950">
            {discrepancyCase.missing_unit_barcodes.join(", ")}
          </p>
        </div>
      ) : null}
    </section>
  );
}


function DispatchInfoCard({
  dispatch,
  order,
}: {
  dispatch: InventoryDispatch | null;
  order: InventoryOrder;
}) {
  if (!dispatch && !order.dispatched_at) return null;
  return (
    <section className="rounded-2xl border border-blue-200 bg-blue-50 p-4">
      <div className="flex items-center gap-2">
        <Truck className="text-blue-700" size={18} />
        <h2 className="text-lg font-extrabold text-blue-950">Dispatch Details</h2>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <InfoTile label="Master Barcode" value={dispatch?.master_barcode ?? order.master_barcode ?? "-"} />
        <InfoTile label="Dispatched By" value={dispatch?.dispatched_by_name ?? order.dispatched_by_name ?? "-"} />
        <InfoTile label="Dispatched At" value={formatNullableDateTime(dispatch?.dispatched_at ?? order.dispatched_at)} />
        <InfoTile label="Delivery Person" value={dispatch?.delivery_person_name ?? order.delivery_person_name ?? "-"} />
        <InfoTile label="Expected Delivery" value={formatNullableDateTime(dispatch?.expected_delivery_at ?? order.expected_delivery_at)} />
        <InfoTile label="Status" value={formatStatus(order.status)} />
      </div>
      {(dispatch?.dispatch_note || order.dispatch_note) ? (
        <p className="mt-4 rounded-xl border border-blue-200 bg-white/70 px-3 py-2 text-sm font-bold text-blue-900">
          {dispatch?.dispatch_note ?? order.dispatch_note}
        </p>
      ) : null}
    </section>
  );
}


function DispatchModal({
  deliveryPersonName,
  dispatchNote,
  expectedDeliveryAt,
  isDispatching,
  onCancel,
  onDeliveryPersonNameChange,
  onDispatchNoteChange,
  onExpectedDeliveryAtChange,
  onSubmit,
  order,
}: {
  deliveryPersonName: string;
  dispatchNote: string;
  expectedDeliveryAt: string;
  isDispatching: boolean;
  onCancel: () => void;
  onDeliveryPersonNameChange: (value: string) => void;
  onDispatchNoteChange: (value: string) => void;
  onExpectedDeliveryAtChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  order: InventoryOrder;
}) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#A93226]/65 px-4 py-8 backdrop-blur-sm">
      <form className="w-full max-w-lg rounded-2xl bg-white shadow-2xl" onSubmit={onSubmit}>
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-5 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-gray-950">Dispatch order to branch?</h3>
            <p className="mt-1 text-sm font-semibold text-gray-600">
              This will mark {order.po_number ?? order.order_number} as in transit to {order.branch_name}.
            </p>
          </div>
          <button className="rounded-xl p-2 text-gray-500 transition hover:bg-gray-100" type="button" onClick={onCancel}>
            <X size={18} />
          </button>
        </div>
        <div className="space-y-4 p-5">
          <label className="grid gap-2 text-sm font-bold text-gray-700">
            Delivery person name
            <input
              className="h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
              placeholder="Optional"
              value={deliveryPersonName}
              onChange={(event) => onDeliveryPersonNameChange(event.target.value)}
            />
          </label>
          <label className="grid gap-2 text-sm font-bold text-gray-700">
            Expected delivery
            <input
              className="h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
              type="datetime-local"
              value={expectedDeliveryAt}
              onChange={(event) => onExpectedDeliveryAtChange(event.target.value)}
            />
          </label>
          <label className="grid gap-2 text-sm font-bold text-gray-700">
            Dispatch note
            <textarea
              className="min-h-24 rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
              placeholder="Optional"
              value={dispatchNote}
              onChange={(event) => onDispatchNoteChange(event.target.value)}
            />
          </label>
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-gray-200 px-5 py-4 sm:flex-row sm:justify-end">
          <button className="btn btn-secondary" disabled={isDispatching} type="button" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={isDispatching} type="submit">
            <Truck size={16} />
            {isDispatching ? "Dispatching..." : "Dispatch Order"}
          </button>
        </div>
      </form>
    </div>
  );
}


function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-blue-200 bg-white/80 p-3">
      <p className="text-xs font-extrabold uppercase tracking-wide text-blue-700/80">{label}</p>
      <p className="mt-1 break-words text-sm font-extrabold text-blue-950">{value}</p>
    </div>
  );
}


function TriggerBadge({ trigger }: { trigger?: ReplenishmentTriggerType | null }) {
  if (!trigger) {
    return (
      <span className="inline-flex rounded-full bg-gray-100 px-2.5 py-1 text-xs font-extrabold text-gray-600">
        Not set
      </span>
    );
  }
  return (
    <span
      className={[
        "inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold",
        trigger === "REQUIRED"
          ? "bg-red-50 text-red-700"
          : "bg-amber-50 text-amber-700",
      ].join(" ")}
    >
      {trigger}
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


function packedUnitsForOrder(order: InventoryOrder) {
  return (order.items ?? []).reduce((total, item) => total + Number(item.packed_units ?? 0), 0);
}


function formatDateTime(value: string) {
  return formatBerlinDateTime(value);
}


function formatNullableDateTime(value?: string | null) {
  return value ? formatDateTime(value) : "-";
}
