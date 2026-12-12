import {
  ArrowLeft,
  ClipboardList,
  Download,
  Eye,
  FileText,
  Upload,
  X,
} from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { useBranchManager } from "../../layouts/BranchManagerLayout";
import {
  downloadDirectPOPdf,
  getDirectPO,
  listPOInvoices,
  receivePO,
  uploadInvoice,
  type DirectInvoiceSummary,
  type DirectPODetail,
  type DirectPOStatus,
  type InvoiceStatus,
} from "../../services/branchDirectProcurementService";

export default function BranchDirectPODetailPage() {
  const { poId } = useParams<{ poId: string }>();
  const navigate = useNavigate();
  const { selectedBranchId } = useBranchManager();
  const [po, setPo] = useState<DirectPODetail | null>(null);
  const [invoices, setInvoices] = useState<DirectInvoiceSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [isReceiving, setIsReceiving] = useState(false);

  async function loadData() {
    if (!selectedBranchId || !poId) return;
    setIsLoading(true);
    setError("");
    try {
      const [poData, invoiceData] = await Promise.all([
        getDirectPO(selectedBranchId, poId),
        listPOInvoices(selectedBranchId, poId),
      ]);
      setPo(poData);
      setInvoices(invoiceData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load purchase order.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, [selectedBranchId, poId]);

  async function handleDownloadPDF() {
    if (!selectedBranchId || !poId) return;
    setIsDownloading(true);
    try {
      const blob = await downloadDirectPOPdf(selectedBranchId, poId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${po?.po_number ?? poId}.pdf`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to download PDF.");
    } finally {
      setIsDownloading(false);
    }
  }

  async function handleReceivePO() {
    if (!selectedBranchId || !poId) return;
    setIsReceiving(true);
    setError("");
    try {
      const result = await receivePO(selectedBranchId, poId, {});
      navigate(
        `/branch-manager/direct-po/${poId}/receiving/${result.session_id}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to receive PO.");
      setIsReceiving(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link className="btn btn-secondary" to="/branch-manager/direct-po">
        <ArrowLeft size={16} />
        Back to Purchase Orders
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
      ) : po ? (
        <>
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
                  Direct Purchase Order
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <h1 className="text-3xl font-extrabold tracking-tight text-gray-950">
                    {po.po_number}
                  </h1>
                  <POStatusBadge status={po.status} />
                </div>
                <p className="mt-2 text-sm font-semibold text-gray-600">
                  Vendor: {po.vendor_name}
                </p>
                {po.notes ? (
                  <p className="mt-1 text-sm text-gray-500">{po.notes}</p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  className="btn btn-secondary"
                  disabled={isDownloading}
                  type="button"
                  onClick={handleDownloadPDF}
                >
                  <Download size={16} />
                  {isDownloading ? "Downloading..." : "Download PDF"}
                </button>
                {po.status === "SENT" ? (
                  <button
                    className="btn btn-primary"
                    type="button"
                    onClick={() => setUploadModalOpen(true)}
                  >
                    <Upload size={16} />
                    Upload Invoice
                  </button>
                ) : null}
                {po.status === "INVOICED" ? (
                  <button
                    className="btn btn-primary"
                    disabled={isReceiving}
                    type="button"
                    onClick={handleReceivePO}
                  >
                    {isReceiving ? "Processing..." : "Receive PO"}
                  </button>
                ) : null}
              </div>
            </div>
          </section>

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard label="PO Number" value={po.po_number} />
            <SummaryCard label="Status" value={po.status} />
            <SummaryCard label="Vendor" value={po.vendor_name} />
            <SummaryCard
              label="Total Value"
              value={formatCurrency(po.total_value, po.currency)}
            />
          </section>

          <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="border-b border-gray-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <ClipboardList className="text-[#C0392B]" size={18} />
                <h2 className="text-lg font-extrabold text-gray-950">Order Items</h2>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[640px] divide-y divide-gray-200 text-left">
                <thead className="bg-gray-50">
                  <tr>
                    <TableHead>Product</TableHead>
                    <TableHead>Quantity</TableHead>
                    <TableHead>Unit Price</TableHead>
                    <TableHead>Line Total</TableHead>
                    <TableHead>Note</TableHead>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {po.items.length === 0 ? (
                    <tr>
                      <td className="px-4 py-8 text-center text-sm font-semibold text-gray-500" colSpan={5}>
                        No line items.
                      </td>
                    </tr>
                  ) : (
                    po.items.map((item) => (
                      <tr className="hover:bg-gray-50/70" key={item.id}>
                        <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                          {item.product_name}
                        </td>
                        <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                          {formatCurrency(item.unit_price, item.currency)}
                        </td>
                        <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                          {formatCurrency(item.line_total, item.currency)}
                        </td>
                        <td className="px-4 py-4 text-sm font-semibold text-gray-500">
                          {item.note ?? "-"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="border-b border-gray-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <FileText className="text-[#C0392B]" size={18} />
                <h2 className="text-lg font-extrabold text-gray-950">Invoices</h2>
              </div>
              <p className="mt-1 text-sm font-semibold text-gray-500">
                {invoices.length} invoice{invoices.length !== 1 ? "s" : ""} linked to this PO
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[520px] divide-y divide-gray-200 text-left">
                <thead className="bg-gray-50">
                  <tr>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Uploaded</TableHead>
                    <TableHead>Actions</TableHead>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {invoices.length === 0 ? (
                    <tr>
                      <td className="px-4 py-8 text-center text-sm font-semibold text-gray-500" colSpan={4}>
                        No invoices uploaded yet.
                      </td>
                    </tr>
                  ) : (
                    invoices.map((inv) => (
                      <tr className="hover:bg-gray-50/70" key={inv.id}>
                        <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                          {inv.invoice_number ?? `INV-${inv.id.slice(0, 8)}`}
                        </td>
                        <td className="px-4 py-4">
                          <InvoiceStatusBadge status={inv.status} />
                        </td>
                        <td className="px-4 py-4 text-sm font-semibold text-gray-600">
                          {formatDateTime(inv.uploaded_at)}
                        </td>
                        <td className="px-4 py-4">
                          <Link
                            className="btn btn-secondary btn-sm"
                            to={`/branch-manager/direct-po/${poId}/invoice/${inv.id}`}
                          >
                            <Eye size={15} />
                            View Invoice
                          </Link>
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

      {uploadModalOpen && poId && selectedBranchId ? (
        <UploadInvoiceModal
          branchId={selectedBranchId}
          poId={poId}
          onClose={() => setUploadModalOpen(false)}
          onUploaded={(inv) => {
            setUploadModalOpen(false);
            setSuccess("Invoice uploaded successfully.");
            setInvoices((prev) => [inv, ...prev]);
            void loadData();
          }}
        />
      ) : null}
    </div>
  );
}


function UploadInvoiceModal({
  branchId,
  poId,
  onClose,
  onUploaded,
}: {
  branchId: string;
  poId: string;
  onClose: () => void;
  onUploaded: (inv: DirectInvoiceSummary) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [notes, setNotes] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedFile) {
      setError("Please select an invoice file.");
      return;
    }
    setIsUploading(true);
    setError("");
    try {
      const result = await uploadInvoice(branchId, poId, selectedFile, notes || undefined);
      onUploaded(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
      setIsUploading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#A93226]/65 px-4 py-8 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-5 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-gray-950">Upload Invoice</h3>
            <p className="mt-1 text-sm font-semibold text-gray-600">
              Upload the vendor invoice for OCR matching.
            </p>
          </div>
          <button
            className="rounded-xl p-2 text-gray-500 transition hover:bg-gray-100"
            type="button"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <form className="space-y-4 p-5" onSubmit={handleSubmit}>
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wide text-gray-500">
              Invoice File
            </label>
            <div
              className="mt-1 flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-gray-300 p-6 transition hover:border-[#C0392B]/50 hover:bg-gray-50"
              onClick={() => fileInputRef.current?.click()}
            >
              <div className="text-center">
                <Upload className="mx-auto text-gray-400" size={28} />
                <p className="mt-2 text-sm font-bold text-gray-700">
                  {selectedFile ? selectedFile.name : "Click to select file"}
                </p>
                <p className="mt-1 text-xs text-gray-500">PDF, PNG, JPG accepted</p>
              </div>
            </div>
            <input
              ref={fileInputRef}
              accept=".pdf,.png,.jpg,.jpeg"
              className="hidden"
              type="file"
              onChange={(e) => {
                setSelectedFile(e.target.files?.[0] ?? null);
                setError("");
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wide text-gray-500">
              Notes (optional)
            </label>
            <textarea
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-900 focus:border-[#C0392B] focus:outline-none focus:ring-2 focus:ring-[#C0392B]/15"
              placeholder="Any notes about this invoice..."
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          {error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
              {error}
            </div>
          ) : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              className="btn btn-secondary"
              disabled={isUploading}
              type="button"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className="btn btn-primary"
              disabled={isUploading || !selectedFile}
              type="submit"
            >
              <Upload size={16} />
              {isUploading ? "Uploading..." : "Upload Invoice"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


function POStatusBadge({ status }: { status: DirectPOStatus }) {
  const className =
    status === "SENT"
      ? "bg-blue-50 text-blue-700 ring-blue-200"
      : status === "INVOICED"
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


function SummaryCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-2 text-xl font-extrabold text-gray-950">{value}</p>
    </div>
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
