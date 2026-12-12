import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import { useMemo, useState } from "react";

import { confirmScanVarianceConsumed } from "../../../services/inventoryService";
import type { InventoryScanVariance } from "../../../types/inventory";


type ReasonType = "" | "CONSUMED" | "MISSING" | "OTHER";

export default function ScanVarianceReviewModal({
  branchId,
  onClose,
  onConfirmed,
  variances,
}: {
  branchId: string;
  onClose: () => void;
  onConfirmed: (message: string) => void;
  variances: InventoryScanVariance[];
}) {
  const [reasonType, setReasonType] = useState<ReasonType>("");
  const [reasonNote, setReasonNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const totals = useMemo(
    () => ({
      expected: variances.reduce((sum, variance) => sum + variance.expected_units, 0),
      scanned: variances.reduce((sum, variance) => sum + variance.scanned_units, 0),
      missing: variances.reduce((sum, variance) => sum + variance.missing_units, 0),
    }),
    [variances],
  );

  async function markConsumed() {
    const trimmedReasonNote = reasonNote.trim();
    if (!reasonType) {
      setError("Please select a reason.");
      return;
    }
    if (reasonType === "OTHER" && !trimmedReasonNote) {
      setError("Please enter a reason.");
      return;
    }
    setIsSubmitting(true);
    setError("");
    try {
      const response = await confirmScanVarianceConsumed(branchId, {
        variance_ids: variances.map((variance) => variance.id),
        reason_type: reasonType,
        reason_note:
          reasonType === "OTHER"
            ? trimmedReasonNote
            : reasonType === "CONSUMED"
              ? "Consumed"
              : "Missing",
      });
      onConfirmed(response.message || "Stock marked as consumed and live inventory updated.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to mark stock as consumed.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-[#A93226]/65 px-4 py-8 backdrop-blur-sm">
      <div className="my-auto w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <AlertTriangle size={20} />
            </span>
            <div>
              <h3 className="text-lg font-extrabold text-gray-950">Stock difference found</h3>
              <p className="mt-1 text-sm font-semibold text-gray-600">
                Some units were not found in this scan. Do you want to mark them as consumed?
              </p>
            </div>
          </div>
          <button className="rounded-xl p-2 text-gray-500 transition hover:bg-gray-100" type="button" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <SummaryTile label="Expected" value={totals.expected} />
            <SummaryTile label="Scanned" value={totals.scanned} />
            <SummaryTile label="Missing" tone="amber" value={totals.missing} />
          </div>

          <div className="mt-5 space-y-3">
            {variances.map((variance) => (
              <div className="rounded-2xl border border-gray-200 bg-gray-50/70 p-4" key={variance.id}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-base font-extrabold text-gray-950">{variance.item_name}</p>
                    <p className="mt-1 text-sm font-semibold text-gray-600">
                      Expected {variance.expected_units}, scanned {variance.scanned_units}, missing {variance.missing_units}
                    </p>
                  </div>
                  <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-extrabold text-amber-700">
                    {formatDecimal(variance.missing_quantity)} missing
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {variance.missing_unit_barcodes.map((barcode) => (
                    <span className="rounded-lg bg-white px-2.5 py-1 font-mono text-xs font-bold text-gray-700 ring-1 ring-gray-200" key={barcode}>
                      {barcode}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 grid gap-3">
            <label className="grid gap-2 text-sm font-bold text-gray-700">
              Reason
              <select
                className="h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-950 outline-none transition focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                value={reasonType}
                onChange={(event) => {
                  const nextReason = event.target.value as ReasonType;
                  setReasonType(nextReason);
                  if (nextReason !== "OTHER") setReasonNote("");
                  setError("");
                }}
              >
                <option value="">Select reason</option>
                <option value="CONSUMED">Consumed</option>
                <option value="MISSING">Missing</option>
                <option value="OTHER">Others</option>
              </select>
            </label>
            {reasonType === "OTHER" ? (
              <label className="grid gap-2 text-sm font-bold text-gray-700">
                Enter reason
                <textarea
                  className="min-h-24 rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-950 outline-none transition focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                  placeholder="Enter reason"
                  value={reasonNote}
                  onChange={(event) => {
                    setReasonNote(event.target.value);
                    setError("");
                  }}
                />
              </label>
            ) : null}
          </div>
          {error ? (
            <p className="mt-3 text-sm font-bold text-red-700">{error}</p>
          ) : null}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-gray-200 px-5 py-4 sm:flex-row sm:justify-end">
          <button className="btn btn-secondary" disabled={isSubmitting} type="button" onClick={onClose}>
            Not now
          </button>
          <button
            className="btn btn-primary"
            disabled={isSubmitting || !reasonType || (reasonType === "OTHER" && !reasonNote.trim())}
            type="button"
            onClick={markConsumed}
          >
            <CheckCircle2 size={16} />
            {isSubmitting ? "Marking..." : "Mark as Consumed"}
          </button>
        </div>
      </div>
    </div>
  );
}


function SummaryTile({ label, tone = "default", value }: { label: string; tone?: "amber" | "default"; value: number }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">{label}</p>
      <p className={["mt-1 text-2xl font-extrabold", tone === "amber" ? "text-amber-700" : "text-gray-950"].join(" ")}>
        {value}
      </p>
    </div>
  );
}


function formatDecimal(value: string | number) {
  const number = Number(value);
  if (Number.isNaN(number)) return String(value);
  return new Intl.NumberFormat("en-GB", {
    maximumFractionDigits: 2,
    minimumFractionDigits: number % 1 === 0 ? 0 : 2,
  }).format(number);
}
