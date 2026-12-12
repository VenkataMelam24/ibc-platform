import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Package,
  Printer,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { useBranchManager } from "../../layouts/BranchManagerLayout";
import {
  getReceivingSession,
  getReceivingSessionLabelData,
  markSessionLabelsPrinted,
  type LabelData,
  type ReceivingSessionDetail,
} from "../../services/branchDirectProcurementService";

export default function BranchDirectReceivingPage() {
  const { poId, sessionId } = useParams<{ poId: string; sessionId: string }>();
  const { selectedBranchId } = useBranchManager();
  const [session, setSession] = useState<ReceivingSessionDetail | null>(null);
  const [labelData, setLabelData] = useState<LabelData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isMarkingPrinted, setIsMarkingPrinted] = useState(false);
  const [isFetchingLabels, setIsFetchingLabels] = useState(false);
  const [labelsPrinted, setLabelsPrinted] = useState(false);

  useEffect(() => {
    async function loadData() {
      if (!selectedBranchId || !sessionId) return;
      setIsLoading(true);
      setError("");
      try {
        const data = await getReceivingSession(selectedBranchId, sessionId);
        setSession(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to load receiving session.");
      } finally {
        setIsLoading(false);
      }
    }
    void loadData();
  }, [selectedBranchId, sessionId]);

  async function handleFetchLabels() {
    if (!selectedBranchId || !sessionId) return;
    setIsFetchingLabels(true);
    setError("");
    try {
      const data = await getReceivingSessionLabelData(selectedBranchId, sessionId);
      setLabelData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to fetch label data.");
    } finally {
      setIsFetchingLabels(false);
    }
  }

  async function handleMarkPrinted() {
    if (!selectedBranchId || !sessionId) return;
    setIsMarkingPrinted(true);
    setError("");
    try {
      await markSessionLabelsPrinted(selectedBranchId, sessionId);
      setLabelsPrinted(true);
      setSuccess("Labels marked as printed. Inventory units are now active.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to mark labels as printed.");
    } finally {
      setIsMarkingPrinted(false);
    }
  }

  function handleDownloadLabels() {
    if (!labelData) return;
    const lines = labelData.labels.map(
      (l) => `${l.barcode}\t${l.product_name}\t${l.batch_code ?? ""}`,
    );
    const content = ["Barcode\tProduct\tBatch", ...lines].join("\n");
    const blob = new Blob([content], { type: "text/tab-separated-values" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `labels-${sessionId}.tsv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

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
      ) : session ? (
        <>
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
                  Receiving Session
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <h1 className="text-3xl font-extrabold tracking-tight text-gray-950">
                    {session.po_number}
                  </h1>
                  <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-extrabold text-emerald-700 ring-1 ring-emerald-200">
                    RECEIVED
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold text-gray-600">
                  Vendor: {session.vendor_name}
                </p>
                {session.session_notes ? (
                  <p className="mt-1 text-sm text-gray-500">{session.session_notes}</p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {!labelData ? (
                  <button
                    className="btn btn-secondary"
                    disabled={isFetchingLabels}
                    type="button"
                    onClick={handleFetchLabels}
                  >
                    <Package size={16} />
                    {isFetchingLabels ? "Loading..." : "Load Label Data"}
                  </button>
                ) : (
                  <button
                    className="btn btn-secondary"
                    type="button"
                    onClick={handleDownloadLabels}
                  >
                    <Download size={16} />
                    Download Labels (.tsv)
                  </button>
                )}
                {!labelsPrinted ? (
                  <button
                    className="btn btn-primary"
                    disabled={isMarkingPrinted}
                    type="button"
                    onClick={handleMarkPrinted}
                  >
                    <Printer size={16} />
                    {isMarkingPrinted ? "Marking..." : "Mark Labels Printed"}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-extrabold text-emerald-700">
                    <CheckCircle2 size={16} />
                    Labels Printed
                  </span>
                )}
              </div>
            </div>
          </section>

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard label="PO Number" value={session.po_number} />
            <SummaryCard label="Units Created" value={session.units_created} />
            <SummaryCard
              label="Received At"
              value={formatDateTime(session.received_at)}
            />
            <SummaryCard
              label="Received By"
              value={session.received_by_name ?? "-"}
            />
          </section>

          {session.batch_code ? (
            <section className="rounded-2xl border border-sky-200 bg-sky-50 p-4">
              <p className="text-xs font-extrabold uppercase tracking-wide text-sky-700">
                Batch Created
              </p>
              <p className="mt-2 font-mono text-2xl font-extrabold text-sky-950">
                {session.batch_code}
              </p>
              <p className="mt-1 text-sm font-semibold text-sky-800">
                All received inventory units belong to this batch.
              </p>
            </section>
          ) : null}

          {labelData ? (
            <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
              <div className="border-b border-gray-200 px-5 py-4">
                <h2 className="text-lg font-extrabold text-gray-950">
                  Label Data ({labelData.labels.length} units)
                </h2>
                <p className="mt-1 text-sm font-semibold text-gray-500">
                  Print these barcodes and apply them to each inventory unit.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-[480px] divide-y divide-gray-200 text-left">
                  <thead className="bg-gray-50">
                    <tr>
                      <TableHead>Barcode</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead>Batch</TableHead>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {labelData.labels.map((label) => (
                      <tr className="hover:bg-gray-50/70" key={label.unit_id}>
                        <td className="px-4 py-3 font-mono text-sm font-bold text-gray-950">
                          {label.barcode}
                        </td>
                        <td className="px-4 py-3 text-sm font-semibold text-gray-700">
                          {label.product_name}
                        </td>
                        <td className="px-4 py-3 font-mono text-sm font-semibold text-gray-500">
                          {label.batch_code ?? "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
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


function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}
