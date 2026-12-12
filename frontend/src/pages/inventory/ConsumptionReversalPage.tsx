import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";

import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import { listBranches } from "../../services/branchService";
import {
  getAdminConsumedUnits,
  reverseConsumedUnits,
} from "../../services/inventoryService";
import type { BranchListItem } from "../../types/branch";
import type { InventoryConsumedUnit } from "../../types/inventory";


const PAGE_LIMIT = 50;


export default function ConsumptionReversalPage() {
  const [records, setRecords] = useState<InventoryConsumedUnit[]>([]);
  const [branches, setBranches] = useState<BranchListItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [branchId, setBranchId] = useState("");
  const [includeReversed, setIncludeReversed] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<InventoryConsumedUnit | null>(null);
  const [restoreBranchId, setRestoreBranchId] = useState("");
  const [reason, setReason] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const latestRequestRef = useRef(0);
  const hasLoadedRecordsRef = useRef(false);

  useEffect(() => {
    let isMounted = true;
    listBranches()
      .then((branchResponse) => {
        if (isMounted) {
          setBranches(branchResponse);
        }
      })
      .catch((requestError) => {
        if (isMounted) {
          setError(errorMessage(requestError, "Unable to load branches."));
        }
      });
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadRecords = useCallback(async () => {
    const requestId = latestRequestRef.current + 1;
    latestRequestRef.current = requestId;
    if (hasLoadedRecordsRef.current) {
      setIsRefreshing(true);
    } else {
      setIsInitialLoading(true);
    }
    setError(null);
    try {
      const consumedResponse = await getAdminConsumedUnits({
        search: debouncedSearch,
        branchId: branchId || undefined,
        includeReversed,
        page,
        limit: PAGE_LIMIT,
      });
      if (latestRequestRef.current !== requestId) {
        return;
      }
      setRecords(consumedResponse.items);
      setTotalCount(consumedResponse.total_count);
      hasLoadedRecordsRef.current = true;
    } catch (requestError) {
      if (latestRequestRef.current !== requestId) {
        return;
      }
      setError(errorMessage(requestError, "Unable to load consumed inventory records."));
    } finally {
      if (latestRequestRef.current === requestId) {
        setIsInitialLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [branchId, debouncedSearch, includeReversed, page]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords, refreshKey]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_LIMIT));
  const activeRecords = useMemo(
    () => records.filter((record) => !record.reversed_at).length,
    [records],
  );
  const reversedRecords = records.length - activeRecords;

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setDebouncedSearch(search.trim());
  }

  function openReverseModal(record: InventoryConsumedUnit) {
    setSelectedRecord(record);
    setRestoreBranchId("");
    setReason("");
    setModalError(null);
    setSuccess(null);
  }

  async function submitReversal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRecord) return;
    if (!restoreBranchId) {
      setModalError("Select the branch where stock should be restored.");
      return;
    }
    if (!reason.trim()) {
      setModalError("Enter a reason for this reversal.");
      return;
    }

    setIsSubmitting(true);
    setModalError(null);
    try {
      const response = await reverseConsumedUnits({
        consumed_record_ids: [selectedRecord.id],
        restore_branch_id: restoreBranchId,
        reason: reason.trim(),
      });
      setSuccess(response.message || "Consumption reversed successfully. Stock has been restored.");
      setSelectedRecord(null);
      setRefreshKey((current) => current + 1);
    } catch (requestError) {
      setModalError(errorMessage(requestError, "Unable to reverse this consumed record."));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <SuperAdminLayout
      title="Consumed Stock Reversal"
      subtitle="Review consumed unit records and reverse mistaken consumption with an audit trail."
    >
      <div className="space-y-6">
        <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-[#E8B96A]/40 bg-[#FFF4E5] px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-[#8A4B08]">
                <ShieldCheck size={14} />
                Admin Only
              </div>
              <h2 className="mt-4 text-2xl font-bold tracking-tight text-gray-950">
                Consumed Stock Reversal
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-600">
                Review consumed unit records and reverse mistaken consumption with a preserved
                audit trail. Reversed consumed records remain visible and cannot be reversed again.
              </p>
            </div>
            <button
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-[#E8B96A]/35"
              type="button"
              onClick={() => setRefreshKey((current) => current + 1)}
            >
              <RefreshCw className={isRefreshing ? "animate-spin" : ""} size={16} />
              Refresh
            </button>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          <SummaryCard label="Visible Records" value={records.length} tone="blue" />
          <SummaryCard label="Active Consumed" value={activeRecords} tone="amber" />
          <SummaryCard label="Reversed" value={reversedRecords} tone="green" />
        </section>

        <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <form className="grid gap-4 lg:grid-cols-[1fr_220px_auto_auto]" onSubmit={applyFilters}>
            <label className="block">
              <span className="text-xs font-bold uppercase tracking-[0.08em] text-gray-500">
                Search barcode, item, or reason
              </span>
              <div className="mt-2 flex h-11 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 focus-within:border-[#E8B96A] focus-within:ring-2 focus-within:ring-[#E8B96A]/20">
                <Search size={16} className="text-gray-400" />
                <input
                  className="min-w-0 flex-1 border-0 bg-transparent text-sm font-medium text-gray-900 outline-none placeholder:text-gray-400"
                  placeholder="IBC000001-0025"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </label>

            <label className="block">
              <span className="text-xs font-bold uppercase tracking-[0.08em] text-gray-500">
                Branch
              </span>
              <select
                className="mt-2 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-800 outline-none transition focus:border-[#E8B96A] focus:ring-2 focus:ring-[#E8B96A]/20"
                value={branchId}
                onChange={(event) => {
                  setBranchId(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">All branches</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name} ({branch.code})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-end">
              <span className="flex h-11 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-700">
                <input
                  className="h-4 w-4 rounded border-gray-300 text-[#C0392B] focus:ring-[#E8B96A]"
                  type="checkbox"
                  checked={includeReversed}
                  onChange={(event) => {
                    setIncludeReversed(event.target.checked);
                    setPage(1);
                  }}
                />
                Show reversed records
              </span>
            </label>

            <div className="flex items-end">
              <button
                className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#C0392B] px-5 text-sm font-bold text-white shadow-sm transition hover:bg-[#A93226] focus:outline-none focus:ring-2 focus:ring-[#C0392B]/30"
                type="submit"
              >
                Apply
              </button>
            </div>
          </form>
        </section>

        {success ? (
          <div className="flex items-start gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-semibold text-green-800">
            <CheckCircle2 size={18} />
            {success}
          </div>
        ) : null}

        {error ? (
          <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
            <AlertTriangle size={18} />
            {error}
          </div>
        ) : null}

        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-gray-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-lg font-bold text-gray-950">Consumed Records</h3>
              <p className="text-sm text-gray-500">
                {totalCount} record{totalCount === 1 ? "" : "s"} found
              </p>
            </div>
            <div className="text-sm font-semibold text-gray-500">
              Page {page} of {totalPages}
            </div>
          </div>

          <div className="relative overflow-x-auto">
            {isRefreshing ? (
              <div className="absolute right-4 top-4 z-10 rounded-full border border-[#E8B96A]/40 bg-[#FFF4E5] px-3 py-1 text-xs font-bold text-[#8A4B08] shadow-sm">
                Refreshing...
              </div>
            ) : null}
            <table className="min-w-full divide-y divide-gray-100 text-left">
              <thead className="bg-gray-50">
                <tr>
                  <TableHead>Unit Barcode</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Branch</TableHead>
                  <TableHead>Consumed At</TableHead>
                  <TableHead>Consumed By</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Reversed Status</TableHead>
                  <TableHead>Action</TableHead>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {isInitialLoading ? (
                  <tr>
                    <td className="px-5 py-12 text-center text-sm font-semibold text-gray-500" colSpan={8}>
                      Loading consumed records...
                    </td>
                  </tr>
                ) : records.length ? (
                  records.map((record) => (
                    <tr className="transition hover:bg-gray-50/70" key={record.id}>
                      <TableCell>
                        <span className="font-mono text-sm font-bold text-gray-900">
                          {record.unit_barcode}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="font-semibold text-gray-900">{record.item_name}</span>
                        <span className="mt-1 block text-xs text-gray-500">{record.scan_type}</span>
                      </TableCell>
                      <TableCell>{record.branch_name ?? record.branch_id}</TableCell>
                      <TableCell>{formatDateTime(record.consumed_at)}</TableCell>
                      <TableCell>{record.consumed_by_name || "-"}</TableCell>
                      <TableCell>
                        <span className="line-clamp-2 max-w-[260px] text-sm text-gray-600">
                          {record.reason || "-"}
                        </span>
                      </TableCell>
                      <TableCell>
                        {record.reversed_at ? (
                          <div className="space-y-1">
                            <span className="inline-flex rounded-full border border-green-200 bg-green-50 px-2.5 py-1 text-xs font-bold text-green-700">
                              Reversed
                            </span>
                            <p className="text-xs text-gray-500">
                              {formatDateTime(record.reversed_at)}
                            </p>
                            <p className="max-w-[240px] text-xs text-gray-500">
                              {record.reversal_reason}
                            </p>
                          </div>
                        ) : (
                          <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700">
                            Active
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <button
                          className={[
                            "inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-sm font-bold transition focus:outline-none focus:ring-2 focus:ring-[#C0392B]/25",
                            record.reversed_at
                              ? "cursor-not-allowed border border-gray-200 bg-gray-100 text-gray-400"
                              : "border border-[#6B1E2E] bg-white text-[#C0392B] hover:bg-[#C0392B]/5",
                          ].join(" ")}
                          disabled={Boolean(record.reversed_at)}
                          type="button"
                          onClick={() => openReverseModal(record)}
                        >
                          <RotateCcw size={15} />
                          Reverse
                        </button>
                      </TableCell>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="px-5 py-12 text-center" colSpan={8}>
                      <div className="mx-auto max-w-sm">
                        <ShieldCheck className="mx-auto text-gray-300" size={40} />
                        <p className="mt-3 text-sm font-bold text-gray-700">
                          No consumed records found
                        </p>
                        <p className="mt-1 text-sm text-gray-500">
                          Adjust the search or branch filter to review more records.
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-gray-100 px-5 py-4">
            <button
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
              disabled={page <= 1 || isInitialLoading || isRefreshing}
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </button>
            <button
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
              disabled={page >= totalPages || isInitialLoading || isRefreshing}
              type="button"
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            >
              Next
            </button>
          </div>
        </section>
      </div>

      {selectedRecord ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/40 px-4 py-6 backdrop-blur-sm">
          <form
            className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl"
            onSubmit={submitReversal}
          >
            <div className="flex items-start justify-between border-b border-gray-100 px-6 py-5">
              <div>
                <h3 className="text-xl font-bold text-gray-950">Reverse Consumption</h3>
                <p className="mt-1 text-sm text-gray-500">
                  Restore a mistakenly consumed unit to branch stock.
                </p>
              </div>
              <button
                className="rounded-full p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
                type="button"
                onClick={() => setSelectedRecord(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-5 px-6 py-5">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <div className="flex gap-3">
                  <AlertTriangle className="mt-0.5 text-amber-600" size={18} />
                  <div>
                    <p className="text-sm font-bold text-amber-900">
                      Admin reversal required
                    </p>
                    <p className="mt-1 text-sm leading-6 text-amber-800">
                      This action restores the physical unit to the selected branch and marks
                      the consumed record as reversed. The original consumed record remains in
                      history.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm sm:grid-cols-2">
                <Detail label="Unit Barcode" value={selectedRecord.unit_barcode} mono />
                <Detail label="Item" value={selectedRecord.item_name} />
                <Detail label="Consumed Branch" value={selectedRecord.branch_name ?? selectedRecord.branch_id} />
                <Detail label="Consumed At" value={formatDateTime(selectedRecord.consumed_at)} />
                <Detail label="Consumed By" value={selectedRecord.consumed_by_name || "-"} />
                <Detail label="Original Reason" value={selectedRecord.reason || "-"} />
              </div>

              <label className="block">
                <span className="text-sm font-bold text-gray-800">Restore Branch</span>
                <select
                  className="mt-2 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-800 outline-none transition focus:border-[#E8B96A] focus:ring-2 focus:ring-[#E8B96A]/20"
                  value={restoreBranchId}
                  onChange={(event) => setRestoreBranchId(event.target.value)}
                >
                  <option value="">Select restore branch</option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name} ({branch.code})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-sm font-bold text-gray-800">Reason</span>
                <textarea
                  className="mt-2 min-h-[110px] w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm font-medium text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#E8B96A] focus:ring-2 focus:ring-[#E8B96A]/20"
                  placeholder="Reversing mistaken consumption caused by old branch ownership bug"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>

              {modalError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
                  {modalError}
                </div>
              ) : null}
            </div>

            <div className="flex flex-col-reverse gap-3 border-t border-gray-100 bg-gray-50 px-6 py-4 sm:flex-row sm:justify-end">
              <button
                className="inline-flex h-11 items-center justify-center rounded-xl border border-gray-200 bg-white px-5 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
                disabled={isSubmitting}
                type="button"
                onClick={() => setSelectedRecord(null)}
              >
                Cancel
              </button>
              <button
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-5 text-sm font-bold text-white shadow-sm transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isSubmitting}
                type="submit"
              >
                <RotateCcw size={16} />
                {isSubmitting ? "Reversing..." : "Reverse Consumption"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </SuperAdminLayout>
  );
}


function SummaryCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "blue" | "amber" | "green";
}) {
  const toneClass = {
    blue: "bg-blue-50 text-blue-700 border-blue-100",
    amber: "bg-amber-50 text-amber-700 border-amber-100",
    green: "bg-green-50 text-green-700 border-green-100",
  }[tone];
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-semibold text-gray-500">{label}</p>
      <div className="mt-3 flex items-center gap-3">
        <span className={`rounded-xl border px-3 py-2 text-2xl font-black ${toneClass}`}>
          {value}
        </span>
      </div>
    </div>
  );
}


function TableHead({ children }: { children: ReactNode }) {
  return (
    <th className="px-5 py-3 text-xs font-black uppercase tracking-[0.08em] text-gray-500">
      {children}
    </th>
  );
}


function TableCell({ children }: { children: ReactNode }) {
  return <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-700">{children}</td>;
}


function Detail({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-[0.08em] text-gray-500">{label}</p>
      <p className={["mt-1 text-sm font-semibold text-gray-900", mono ? "font-mono" : ""].join(" ")}>
        {value}
      </p>
    </div>
  );
}


function formatDateTime(value?: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Berlin",
  }).format(date);
}


function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}
