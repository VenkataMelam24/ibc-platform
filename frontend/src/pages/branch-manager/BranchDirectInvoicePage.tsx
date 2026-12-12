import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Link2,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { useBranchManager } from "../../layouts/BranchManagerLayout";
import {
  getInvoice,
  resolveInvoiceLines,
  validateInvoice,
  type DirectInvoiceDetail,
  type DirectInvoiceLineUnmatched,
  type InvoiceStatus,
  type LineResolution,
} from "../../services/branchDirectProcurementService";

// Minimal product type for the alias dropdown (fetched from warehouse products)
interface ProductOption {
  id: string;
  name: string;
}

export default function BranchDirectInvoicePage() {
  const { poId, invoiceId } = useParams<{ poId: string; invoiceId: string }>();
  const { selectedBranchId } = useBranchManager();
  const [invoice, setInvoice] = useState<DirectInvoiceDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Resolution state: map from invoice_line_id → { action, warehouse_product_id }
  const [resolutions, setResolutions] = useState<
    Record<string, { action: "LINK_ALIAS" | "SKIP"; warehouseProductId?: string }>
  >({});

  // Product options for the alias dropdown (we keep a simple list from existing matched lines)
  const [productOptions, setProductOptions] = useState<ProductOption[]>([]);

  const [isResolving, setIsResolving] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectNotes, setRejectNotes] = useState("");

  async function loadInvoice() {
    if (!selectedBranchId || !invoiceId) return;
    setIsLoading(true);
    setError("");
    try {
      const data = await getInvoice(selectedBranchId, invoiceId);
      setInvoice(data);
      // Build product options from matched lines
      const opts: ProductOption[] = data.matched_lines.map((line) => ({
        id: line.id, // For now we use the line id — in real usage this would be warehouse_product_id
        name: line.product_name,
      }));
      setProductOptions(opts);
      // Pre-populate resolutions
      const initial: Record<string, { action: "LINK_ALIAS" | "SKIP"; warehouseProductId?: string }> = {};
      for (const line of data.unmatched_lines) {
        initial[line.id] = { action: "SKIP" };
      }
      setResolutions(initial);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load invoice.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadInvoice();
  }, [selectedBranchId, invoiceId]);

  function setResolutionAction(lineId: string, action: "LINK_ALIAS" | "SKIP") {
    setResolutions((prev) => ({
      ...prev,
      [lineId]: { ...prev[lineId], action },
    }));
  }

  function setResolutionProduct(lineId: string, warehouseProductId: string) {
    setResolutions((prev) => ({
      ...prev,
      [lineId]: { ...prev[lineId], warehouseProductId },
    }));
  }

  async function handleResolve() {
    if (!selectedBranchId || !invoiceId || !invoice) return;
    setIsResolving(true);
    setError("");
    try {
      const lineResolutions: LineResolution[] = invoice.unmatched_lines.map((line) => {
        const res = resolutions[line.id];
        return {
          invoice_line_id: line.id,
          action: res?.action ?? "SKIP",
          warehouse_product_id: res?.action === "LINK_ALIAS" ? res.warehouseProductId : undefined,
        };
      });
      const updated = await resolveInvoiceLines(selectedBranchId, invoiceId, {
        line_resolutions: lineResolutions,
      });
      setInvoice(updated);
      setSuccess("Lines resolved. Review matched lines and validate below.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to resolve lines.");
    } finally {
      setIsResolving(false);
    }
  }

  async function handleValidate(decision: "APPROVED" | "REJECTED") {
    if (!selectedBranchId || !invoiceId) return;
    setIsValidating(true);
    setError("");
    try {
      await validateInvoice(selectedBranchId, invoiceId, {
        decision,
        notes: decision === "REJECTED" ? rejectNotes : undefined,
      });
      setSuccess(
        decision === "APPROVED"
          ? "Invoice approved. You can now receive the PO."
          : "Invoice rejected.",
      );
      setRejectModalOpen(false);
      void loadInvoice();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to validate invoice.");
    } finally {
      setIsValidating(false);
    }
  }

  const allUnmatchedResolved =
    invoice?.unmatched_lines.length === 0 ||
    invoice?.unmatched_lines.every(
      (line) =>
        resolutions[line.id]?.action === "SKIP" ||
        (resolutions[line.id]?.action === "LINK_ALIAS" &&
          resolutions[line.id]?.warehouseProductId),
    );

  const canValidate =
    invoice?.status !== "VALIDATED" && invoice?.status !== "REJECTED";

  return (
    <div className="space-y-6">
      <Link className="btn btn-secondary" to={`/branch-manager/direct-po/${poId}`}>
        <ArrowLeft size={16} />
        Back to Purchase Order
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
      ) : invoice ? (
        <>
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
                  Invoice OCR Review
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <h1 className="text-3xl font-extrabold tracking-tight text-gray-950">
                    {invoice.invoice_number ?? `Invoice ${invoiceId?.slice(0, 8)}`}
                  </h1>
                  <InvoiceStatusBadge status={invoice.status} />
                </div>
                <p className="mt-2 text-sm font-semibold text-gray-600">
                  Uploaded {formatDateTime(invoice.uploaded_at)}
                </p>
              </div>
              {canValidate ? (
                <div className="flex flex-wrap gap-2">
                  {invoice.unmatched_lines.length > 0 ? (
                    <button
                      className="btn btn-secondary"
                      disabled={isResolving || !allUnmatchedResolved}
                      type="button"
                      onClick={handleResolve}
                    >
                      <Link2 size={16} />
                      {isResolving ? "Resolving..." : "Resolve Lines"}
                    </button>
                  ) : null}
                  <button
                    className="btn btn-primary"
                    disabled={isValidating || invoice.unmatched_lines.length > 0}
                    type="button"
                    onClick={() => void handleValidate("APPROVED")}
                  >
                    <CheckCircle2 size={16} />
                    {isValidating ? "Approving..." : "Approve Invoice"}
                  </button>
                  <button
                    className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-700 transition hover:bg-red-100"
                    disabled={isValidating}
                    type="button"
                    onClick={() => setRejectModalOpen(true)}
                  >
                    <XCircle size={16} />
                    Reject
                  </button>
                </div>
              ) : null}
            </div>
          </section>

          {/* Matched Lines */}
          <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="border-b border-gray-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="text-emerald-600" size={18} />
                <h2 className="text-lg font-extrabold text-gray-950">
                  Matched Lines ({invoice.matched_lines.length})
                </h2>
              </div>
              <p className="mt-1 text-sm font-semibold text-gray-500">
                These lines were automatically matched to products.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[580px] divide-y divide-gray-200 text-left">
                <thead className="bg-gray-50">
                  <tr>
                    <TableHead>Detected Name</TableHead>
                    <TableHead>Matched Product</TableHead>
                    <TableHead>Qty Received</TableHead>
                    <TableHead>Unit Price</TableHead>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {invoice.matched_lines.length === 0 ? (
                    <tr>
                      <td className="px-4 py-6 text-center text-sm font-semibold text-gray-500" colSpan={4}>
                        No matched lines.
                      </td>
                    </tr>
                  ) : (
                    invoice.matched_lines.map((line) => (
                      <tr className="hover:bg-gray-50/70" key={line.id}>
                        <td className="px-4 py-4 text-sm font-semibold text-gray-600">
                          {line.detected_name}
                        </td>
                        <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                          {line.product_name}
                        </td>
                        <td className="px-4 py-4 text-sm font-bold text-gray-950">
                          {line.quantity_received}
                        </td>
                        <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                          {formatCurrency(line.unit_price, line.currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Unmatched Lines */}
          {invoice.unmatched_lines.length > 0 ? (
            <section className="overflow-hidden rounded-2xl border border-amber-200 bg-amber-50 shadow-sm">
              <div className="border-b border-amber-200 px-5 py-4">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="text-amber-600" size={18} />
                  <h2 className="text-lg font-extrabold text-amber-900">
                    Unmatched Lines — Action Required ({invoice.unmatched_lines.length})
                  </h2>
                </div>
                <p className="mt-1 text-sm font-semibold text-amber-800">
                  These lines could not be matched. Link each to a product or skip.
                </p>
              </div>
              <div className="divide-y divide-amber-100 px-5 py-3">
                {invoice.unmatched_lines.map((line) => (
                  <UnmatchedLineRow
                    key={line.id}
                    line={line}
                    productOptions={productOptions}
                    resolution={resolutions[line.id] ?? { action: "SKIP" }}
                    onActionChange={(action) => setResolutionAction(line.id, action)}
                    onProductChange={(productId) => setResolutionProduct(line.id, productId)}
                  />
                ))}
              </div>
              <div className="border-t border-amber-200 px-5 py-4">
                <button
                  className="btn btn-primary"
                  disabled={isResolving || !allUnmatchedResolved}
                  type="button"
                  onClick={handleResolve}
                >
                  <Link2 size={16} />
                  {isResolving ? "Resolving..." : "Apply Resolutions"}
                </button>
              </div>
            </section>
          ) : null}
        </>
      ) : null}

      {rejectModalOpen ? (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#A93226]/65 px-4 py-8 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-5 py-4">
              <h3 className="text-lg font-extrabold text-gray-950">Reject Invoice</h3>
              <button
                className="rounded-xl p-2 text-gray-500 transition hover:bg-gray-100"
                type="button"
                onClick={() => setRejectModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <label className="block">
                <span className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
                  Reason for rejection (optional)
                </span>
                <textarea
                  className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-900 focus:border-[#C0392B] focus:outline-none focus:ring-2 focus:ring-[#C0392B]/15"
                  placeholder="Describe why the invoice is being rejected..."
                  rows={4}
                  value={rejectNotes}
                  onChange={(e) => setRejectNotes(e.target.value)}
                />
              </label>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  className="btn btn-secondary"
                  disabled={isValidating}
                  type="button"
                  onClick={() => setRejectModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  className="inline-flex items-center gap-2 rounded-xl border border-red-600 bg-red-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60"
                  disabled={isValidating}
                  type="button"
                  onClick={() => void handleValidate("REJECTED")}
                >
                  <XCircle size={16} />
                  {isValidating ? "Rejecting..." : "Confirm Rejection"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}


function UnmatchedLineRow({
  line,
  productOptions,
  resolution,
  onActionChange,
  onProductChange,
}: {
  line: DirectInvoiceLineUnmatched;
  productOptions: ProductOption[];
  resolution: { action: "LINK_ALIAS" | "SKIP"; warehouseProductId?: string };
  onActionChange: (action: "LINK_ALIAS" | "SKIP") => void;
  onProductChange: (productId: string) => void;
}) {
  return (
    <div className="py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-extrabold text-amber-900">
            Detected: &quot;{line.detected_name}&quot;
          </p>
          <p className="mt-0.5 text-xs font-semibold text-amber-700">
            Qty: {line.quantity_received}
            {line.unit_price !== null
              ? ` · ${formatCurrency(line.unit_price, line.currency)}`
              : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            className={[
              "rounded-lg border px-3 py-1.5 text-xs font-extrabold transition",
              resolution.action === "LINK_ALIAS"
                ? "border-[#E7B067] bg-[#FFF4E5] text-[#8A4B08]"
                : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50",
            ].join(" ")}
            type="button"
            onClick={() => onActionChange("LINK_ALIAS")}
          >
            Link Alias
          </button>
          <button
            className={[
              "rounded-lg border px-3 py-1.5 text-xs font-extrabold transition",
              resolution.action === "SKIP"
                ? "border-gray-400 bg-gray-100 text-gray-700"
                : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50",
            ].join(" ")}
            type="button"
            onClick={() => onActionChange("SKIP")}
          >
            Skip
          </button>
        </div>
      </div>
      {resolution.action === "LINK_ALIAS" ? (
        <div className="mt-3">
          <label className="block text-xs font-extrabold uppercase tracking-wide text-amber-800">
            Select matching product
          </label>
          <select
            className="mt-1 h-10 w-full rounded-xl border border-amber-200 bg-white px-3 text-sm font-semibold text-gray-900 focus:border-[#C0392B] focus:outline-none focus:ring-2 focus:ring-[#C0392B]/15"
            value={resolution.warehouseProductId ?? ""}
            onChange={(e) => onProductChange(e.target.value)}
          >
            <option value="">Select a product...</option>
            {productOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </div>
  );
}


function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const className =
    status === "VALIDATED"
      ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
      : status === "REJECTED"
        ? "bg-red-50 text-red-700 ring-red-200"
        : status === "MATCHED"
          ? "bg-sky-50 text-sky-700 ring-sky-200"
          : status === "PARTIALLY_MATCHED"
            ? "bg-amber-50 text-amber-700 ring-amber-200"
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


function formatCurrency(value: number | null | undefined, currency = "EUR") {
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
