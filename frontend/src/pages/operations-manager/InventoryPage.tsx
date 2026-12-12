import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  PackageCheck,
  PackageOpen,
  RefreshCw,
  Search,
  ShieldAlert,
  Truck,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";

import ConsumedInventoryTab from "../branch-manager/inventory/ConsumedInventoryTab";
import ItemUnitTraceDrawer from "../branch-manager/inventory/ItemUnitTraceDrawer";
import {
  getBranchInventoryOrders,
  getBranchStockLevels,
  getConsumedUnits,
  getInventoryOrder,
  getOrderReceivingDiscrepancy,
  getReceivingDiscrepancyCases,
  requestDiscrepancyBranchScan,
  updateReceivingDiscrepancyStatus,
} from "../../services/inventoryService";
import { getOperationsManagerBranches } from "../../services/operationsManagerService";
import type {
  BranchStockLevel,
  BranchStockLevelsResponse,
  BranchStockStatus,
  InventoryConsumedUnit,
  InventoryOrder,
  InventoryOrderStatus,
  InventoryReceivingDiscrepancyCase,
  InventoryReceivingDiscrepancyStatus,
  RequestDiscrepancyBranchScanRequest,
} from "../../types/inventory";
import type { OperationsManagerBranch } from "../../types/operationsManager";


type InventorySummary = {
  branch: OperationsManagerBranch;
  stockLevels: BranchStockLevelsResponse | null;
  consumedTodayUnits: number | null;
  lastUpdated: string | null;
  error?: string;
};

type DetailTab = "live" | "consumed" | "orders";
type OrdersTab = "active" | "history";
type InventoryModuleTab = "branches" | "discrepancy";
type DiscrepancyTab = "open" | "history";

const STATUS_ORDER: BranchStockStatus[] = [
  "OUT_OF_STOCK",
  "CRITICAL",
  "LOW",
  "SUGGESTED",
  "UNKNOWN",
  "GOOD",
];

const FILTERS: Array<BranchStockStatus | "ALL"> = [
  "ALL",
  "OUT_OF_STOCK",
  "CRITICAL",
  "LOW",
  "SUGGESTED",
  "UNKNOWN",
  "GOOD",
];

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
const OPEN_DISCREPANCY_STATUSES: InventoryReceivingDiscrepancyStatus[] = [
  "OPEN",
  "UNDER_REVIEW",
  "WAITING_BRANCH_SCAN",
];
const HISTORY_DISCREPANCY_STATUSES: InventoryReceivingDiscrepancyStatus[] = ["RESOLVED", "CANCELLED"];


export default function OperationsManagerInventoryPage() {
  const [summaries, setSummaries] = useState<InventorySummary[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [moduleTab, setModuleTab] = useState<InventoryModuleTab>("branches");
  const [activeTab, setActiveTab] = useState<DetailTab>("live");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    void loadBranchInventory();
  }, []);

  async function loadBranchInventory() {
    setIsLoading(true);
    setError("");
    try {
      const branches = await getOperationsManagerBranches();
      const nextSummaries = await Promise.all(
        branches.map(async (branch): Promise<InventorySummary> => {
          try {
            const [stockLevels, consumed] = await Promise.all([
              getBranchStockLevels(branch.branch_id),
              getConsumedUnits(branch.branch_id),
            ]);
            return {
              branch,
              stockLevels,
              consumedTodayUnits: consumed.items.filter(isToday).length,
              lastUpdated: latestStockUpdate(stockLevels),
            };
          } catch (caughtError) {
            return {
              branch,
              stockLevels: null,
              consumedTodayUnits: null,
              lastUpdated: null,
              error:
                caughtError instanceof Error
                  ? caughtError.message
                  : "Unable to load branch inventory.",
            };
          }
        }),
      );
      setSummaries(nextSummaries);
      setRefreshToken((value) => value + 1);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load operations inventory.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  const selectedSummary = useMemo(
    () => summaries.find((summary) => summary.branch.branch_id === selectedBranchId) ?? null,
    [selectedBranchId, summaries],
  );

  if (selectedSummary) {
    return (
      <BranchInventoryDetail
        activeTab={activeTab}
        onBack={() => {
          setSelectedBranchId(null);
          setActiveTab("live");
        }}
        onRefresh={() => void loadBranchInventory()}
        refreshToken={refreshToken}
        selectedSummary={selectedSummary}
        setActiveTab={setActiveTab}
      />
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-[#E8B96A]">
              Operations Inventory
            </p>
            <h1 className="mt-2 text-3xl font-black text-gray-950">
              Inventory Overview
            </h1>
            <p className="mt-2 max-w-2xl text-sm font-semibold text-gray-600">
              Monitor live inventory and consumed stock across branches.
            </p>
          </div>
          <button
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 transition hover:bg-gray-50 disabled:opacity-60"
            disabled={isLoading}
            type="button"
            onClick={() => void loadBranchInventory()}
          >
            <RefreshCw className={isLoading ? "animate-spin" : ""} size={16} />
            Refresh
          </button>
        </div>
      </section>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}

      <section className="rounded-2xl border border-gray-200 bg-white p-2 shadow-sm">
        <div className="inline-flex w-full rounded-2xl bg-gray-50 p-1 sm:w-auto">
          <TopTabButton
            active={moduleTab === "branches"}
            label="Branch Inventory"
            onClick={() => setModuleTab("branches")}
          />
          <TopTabButton
            active={moduleTab === "discrepancy"}
            label="Discrepancy"
            onClick={() => setModuleTab("discrepancy")}
          />
        </div>
      </section>

      {moduleTab === "discrepancy" ? (
        <DiscrepancyCasesPane branches={summaries.map((summary) => summary.branch)} />
      ) : isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <div className="h-64 animate-pulse rounded-2xl border border-gray-200 bg-white" key={index} />
          ))}
        </div>
      ) : summaries.length === 0 ? (
        <section className="rounded-2xl border border-gray-200 bg-white p-10 text-center shadow-sm">
          <Building2 className="mx-auto text-[#C0392B]" size={42} />
          <p className="mt-3 text-base font-black text-gray-950">No branches assigned</p>
          <p className="mt-1 text-sm font-semibold text-gray-500">
            Assigned branches will appear here for inventory monitoring.
          </p>
        </section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {summaries.map((summary) => (
            <BranchInventoryCard
              key={summary.branch.branch_id}
              onSelect={() => {
                setSelectedBranchId(summary.branch.branch_id);
                setActiveTab("live");
              }}
              summary={summary}
            />
          ))}
        </div>
      )}
    </div>
  );
}


export function SharedBranchInventoryMonitor({
  emptyMessage = "Branches will appear here for inventory monitoring.",
  emptyTitle = "No branches available",
  headerEyebrow = "Branch Inventory",
  headerSubtitle = "Monitor live inventory, consumed stock, and orders across branches.",
  headerTitle = "Branch Live Inventory",
}: {
  emptyMessage?: string;
  emptyTitle?: string;
  headerEyebrow?: string;
  headerSubtitle?: string;
  headerTitle?: string;
}) {
  const [summaries, setSummaries] = useState<InventorySummary[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>("live");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    void loadBranchInventory();
  }, []);

  async function loadBranchInventory() {
    setIsLoading(true);
    setError("");
    try {
      const branches = await getOperationsManagerBranches();
      const nextSummaries = await Promise.all(
        branches.map(async (branch): Promise<InventorySummary> => {
          try {
            const [stockLevels, consumed] = await Promise.all([
              getBranchStockLevels(branch.branch_id),
              getConsumedUnits(branch.branch_id),
            ]);
            return {
              branch,
              stockLevels,
              consumedTodayUnits: consumed.items.filter(isToday).length,
              lastUpdated: latestStockUpdate(stockLevels),
            };
          } catch (caughtError) {
            return {
              branch,
              stockLevels: null,
              consumedTodayUnits: null,
              lastUpdated: null,
              error:
                caughtError instanceof Error
                  ? caughtError.message
                  : "Unable to load branch inventory.",
            };
          }
        }),
      );
      setSummaries(nextSummaries);
      setRefreshToken((value) => value + 1);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load branch inventory.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  const selectedSummary = useMemo(
    () => summaries.find((summary) => summary.branch.branch_id === selectedBranchId) ?? null,
    [selectedBranchId, summaries],
  );

  if (selectedSummary) {
    return (
      <BranchInventoryDetail
        activeTab={activeTab}
        onBack={() => {
          setSelectedBranchId(null);
          setActiveTab("live");
        }}
        onRefresh={() => void loadBranchInventory()}
        refreshToken={refreshToken}
        selectedSummary={selectedSummary}
        setActiveTab={setActiveTab}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-gray-500">
            <span className="cursor-pointer transition hover:text-gray-900">Inventory</span>
            <ChevronRight size={14} />
          </div>
          <h1 className="text-2xl font-black text-gray-950">
            {headerTitle}
          </h1>
          <p className="mt-1 text-sm font-semibold text-gray-600">
            {headerSubtitle}
          </p>
        </div>
        <button
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 transition hover:bg-gray-50 disabled:opacity-60"
          disabled={isLoading}
          type="button"
          onClick={() => void loadBranchInventory()}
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

      {isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <div className="h-64 animate-pulse rounded-2xl border border-gray-200 bg-white" key={index} />
          ))}
        </div>
      ) : summaries.length === 0 ? (
        <section className="rounded-2xl border border-gray-200 bg-white p-10 text-center shadow-sm">
          <Building2 className="mx-auto text-[#C0392B]" size={42} />
          <p className="mt-3 text-base font-black text-gray-950">{emptyTitle}</p>
          <p className="mt-1 text-sm font-semibold text-gray-500">
            {emptyMessage}
          </p>
        </section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {summaries.map((summary) => (
            <BranchInventoryCard
              key={summary.branch.branch_id}
              onSelect={() => {
                setSelectedBranchId(summary.branch.branch_id);
                setActiveTab("live");
              }}
              summary={summary}
            />
          ))}
        </div>
      )}
    </div>
  );
}


function DiscrepancyCasesPane({ branches }: { branches: OperationsManagerBranch[] }) {
  const [cases, setCases] = useState<InventoryReceivingDiscrepancyCase[]>([]);
  const [activeCaseTab, setActiveCaseTab] = useState<DiscrepancyTab>("open");
  const [selectedCase, setSelectedCase] = useState<InventoryReceivingDiscrepancyCase | null>(null);
  const [branchId, setBranchId] = useState("");
  const [statusFilter, setStatusFilter] = useState<InventoryReceivingDiscrepancyStatus | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    void loadCases();
  }, []);

  useEffect(() => {
    if (statusFilter !== "ALL" && !discrepancyStatusBelongsToTab(statusFilter, activeCaseTab)) {
      setStatusFilter("ALL");
    }
  }, [activeCaseTab, statusFilter]);

  async function loadCases() {
    setIsLoading(true);
    setError("");
    try {
      const response = await getReceivingDiscrepancyCases();
      setCases(response.items);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load discrepancy cases.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function changeCaseStatus(
    discrepancyCase: InventoryReceivingDiscrepancyCase,
    nextStatus: InventoryReceivingDiscrepancyStatus,
    resolutionNote?: string | null,
  ) {
    setIsUpdating(true);
    setError("");
    setSuccess("");
    try {
      const updated = await updateReceivingDiscrepancyStatus(discrepancyCase.id, {
        status: nextStatus,
        resolution_note: resolutionNote ?? null,
      });
      setCases((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setSelectedCase(updated);
      setSuccess(`Case ${updated.case_number} updated to ${formatDiscrepancyStatus(updated.status)}.`);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update discrepancy case.",
      );
    } finally {
      setIsUpdating(false);
    }
  }

  async function requestBranchScan(
    discrepancyCase: InventoryReceivingDiscrepancyCase,
    payload: RequestDiscrepancyBranchScanRequest,
  ) {
    setIsUpdating(true);
    setError("");
    setSuccess("");
    try {
      const updated = await requestDiscrepancyBranchScan(discrepancyCase.id, payload);
      setCases((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setSelectedCase(updated);
      setSuccess("Branch Manager has been notified to scan the found item.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to request branch scan.",
      );
    } finally {
      setIsUpdating(false);
    }
  }

  const statusOptions = useMemo(
    () =>
      (["ALL", ...OPEN_DISCREPANCY_STATUSES, ...HISTORY_DISCREPANCY_STATUSES] as Array<InventoryReceivingDiscrepancyStatus | "ALL">)
        .filter((statusValue) => statusValue === "ALL" || discrepancyStatusBelongsToTab(statusValue, activeCaseTab)),
    [activeCaseTab],
  );
  const openCases = useMemo(
    () => cases.filter((item) => OPEN_DISCREPANCY_STATUSES.includes(item.status)),
    [cases],
  );
  const historyCases = useMemo(
    () => cases.filter((item) => HISTORY_DISCREPANCY_STATUSES.includes(item.status)),
    [cases],
  );
  const visibleCases = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    return cases.filter((item) => {
      if (!discrepancyStatusBelongsToTab(item.status, activeCaseTab)) return false;
      if (branchId && item.branch_id !== branchId) return false;
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
      if (!normalized) return true;
      return `${item.case_number} ${item.po_number} ${item.branch_name}`
        .toLowerCase()
        .includes(normalized);
    });
  }, [activeCaseTab, branchId, cases, search, statusFilter]);

  return (
    <div className="space-y-5">
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <DiscrepancySummaryCard label="Total Cases" value={cases.length} />
        <DiscrepancySummaryCard label="Open" value={cases.filter((item) => item.status === "OPEN").length} tone="amber" />
        <DiscrepancySummaryCard label="Under Review" value={cases.filter((item) => item.status === "UNDER_REVIEW").length} tone="blue" />
        <DiscrepancySummaryCard label="Resolved" value={historyCases.length} tone="green" />
      </section>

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

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="inline-flex w-fit rounded-2xl border border-gray-200 bg-white p-1">
            <TabButton active={activeCaseTab === "open"} onClick={() => setActiveCaseTab("open")}>
              Open Cases
            </TabButton>
            <TabButton active={activeCaseTab === "history"} onClick={() => setActiveCaseTab("history")}>
              History
            </TabButton>
          </div>
          <div className="grid gap-3 lg:grid-cols-[280px_180px_220px_auto]">
            <label className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input
                className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm font-semibold text-gray-950 outline-none transition focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                placeholder="Search Case ID or PO ID"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <select
              className="h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-bold text-gray-950 outline-none transition focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as InventoryReceivingDiscrepancyStatus | "ALL")}
            >
              {statusOptions.map((statusValue) => (
                <option key={statusValue} value={statusValue}>
                  {statusValue === "ALL" ? "All statuses" : formatDiscrepancyStatus(statusValue)}
                </option>
              ))}
            </select>
            <select
              className="h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-bold text-gray-950 outline-none transition focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
            >
              <option value="">All branches</option>
              {branches.map((branch) => (
                <option key={branch.branch_id} value={branch.branch_id}>
                  {branch.branch_name}
                </option>
              ))}
            </select>
            <button
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 transition hover:bg-gray-50"
              disabled={isLoading}
              type="button"
              onClick={() => void loadCases()}
            >
              <RefreshCw className={isLoading ? "animate-spin" : ""} size={16} />
              Refresh
            </button>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-4 py-3">
          <p className="text-sm font-black text-gray-950">
            {activeCaseTab === "open" ? "Open Receiving Discrepancies" : "Discrepancy History"}
          </p>
          <p className="mt-1 text-xs font-semibold text-gray-500">
            Only discrepancy cases raised during branch receiving appear here.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[1120px] divide-y divide-gray-200 text-left">
            <thead className="bg-gray-50">
              <tr>
                <TableHead>Case ID</TableHead>
                <TableHead>PO ID</TableHead>
                <TableHead>Branch</TableHead>
                <TableHead>Affected Items</TableHead>
                <TableHead>Expected</TableHead>
                <TableHead>Received</TableHead>
                <TableHead>Missing</TableHead>
                <TableHead>Raised By</TableHead>
                <TableHead>Raised At</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                <tr>
                  <td className="px-4 py-10 text-center text-sm font-semibold text-gray-500" colSpan={11}>
                    Loading discrepancy cases...
                  </td>
                </tr>
              ) : visibleCases.length === 0 ? (
                <tr>
                  <td className="px-4 py-12 text-center" colSpan={11}>
                    <ShieldAlert className="mx-auto text-gray-300" size={38} />
                    <p className="mt-3 text-sm font-black text-gray-950">
                      No {activeCaseTab === "open" ? "open" : "history"} discrepancy cases.
                    </p>
                  </td>
                </tr>
              ) : (
                visibleCases.map((item) => (
                  <tr className="transition hover:bg-gray-50/70" key={item.id}>
                    <td className="px-4 py-4 font-mono text-sm font-black text-gray-950">{item.case_number}</td>
                    <td className="px-4 py-4 font-mono text-sm font-bold text-gray-700">{item.po_number}</td>
                    <td className="px-4 py-4 text-sm font-bold text-gray-700">{item.branch_name}</td>
                    <td className="px-4 py-4 text-sm font-bold text-gray-700">{affectedItemCount(item)}</td>
                    <td className="px-4 py-4 text-sm font-bold text-gray-700">{item.expected_units}</td>
                    <td className="px-4 py-4 text-sm font-bold text-gray-700">{item.received_units}</td>
                    <td className="px-4 py-4 text-sm font-black text-red-700">{item.missing_units}</td>
                    <td className="px-4 py-4 text-sm font-semibold text-gray-700">{item.created_by_name || "Unknown"}</td>
                    <td className="px-4 py-4 text-sm font-semibold text-gray-600">{formatDateTime(item.created_at)}</td>
                    <td className="px-4 py-4"><DiscrepancyStatusBadge status={item.status} /></td>
                    <td className="px-4 py-4">
                      <button
                        className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-black text-gray-700 transition hover:bg-gray-50"
                        type="button"
                        onClick={() => setSelectedCase(item)}
                      >
                        <Eye size={14} />
                        View Details
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedCase ? (
        <DiscrepancyDetailsDrawer
          discrepancyCase={selectedCase}
          isUpdating={isUpdating}
          onClose={() => setSelectedCase(null)}
          onRequestBranchScan={requestBranchScan}
          onStatusChange={changeCaseStatus}
        />
      ) : null}
    </div>
  );
}


function BranchInventoryCard({
  onSelect,
  summary,
}: {
  onSelect: () => void;
  summary: InventorySummary;
}) {
  const health = branchHealth(summary);
  const stockSummary = summary.stockLevels?.summary;
  return (
    <article
      className="cursor-pointer rounded-2xl border border-gray-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-[#E8B96A]/60 hover:shadow-md"
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-[0.14em] text-[#E8B96A]">
            Code: {summary.branch.branch_code || "Not set"}
          </p>
          <h2 className="mt-2 truncate text-2xl font-black text-gray-950">
            {summary.branch.branch_name}
          </h2>
          <p className="mt-1 text-sm font-semibold text-gray-500">
            {summary.branch.city || "City not recorded"}
          </p>
        </div>
        <HealthBadge health={health} />
      </div>

      {summary.error ? (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
          {summary.error}
        </p>
      ) : null}

      <div className="mt-5 grid grid-cols-2 gap-3">
        <BranchMetric label="Total Items" value={summary.stockLevels?.levels.length ?? 0} />
        <BranchMetric label="Good" value={stockSummary?.good_count ?? 0} tone="green" />
        <BranchMetric label="Low" value={(stockSummary?.low_count ?? 0) + (stockSummary?.suggested_count ?? 0)} tone="amber" />
        <BranchMetric
          label="Critical"
          value={(stockSummary?.critical_count ?? 0) + (stockSummary?.out_of_stock_count ?? 0)}
          tone="red"
        />
      </div>

      <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50 p-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-gray-500">
              Consumed Today
            </p>
            <p className="mt-1 text-sm font-black text-gray-900">
              {summary.consumedTodayUnits === null
                ? "Not available"
                : `${summary.consumedTodayUnits} units`}
            </p>
          </div>
          <PackageOpen className="text-gray-400" size={18} />
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-gray-100 pt-4">
        <p className="flex items-center gap-1 text-xs font-bold text-gray-500">
          <Clock size={14} />
          {summary.lastUpdated ? `Updated ${formatDateTime(summary.lastUpdated)}` : "No stock updates yet"}
        </p>
        <span className="inline-flex items-center gap-1 text-sm font-black text-[#C0392B]">
          View Inventory
          <ChevronRight size={16} />
        </span>
      </div>
    </article>
  );
}


function BranchInventoryDetail({
  activeTab,
  onBack,
  onRefresh,
  refreshToken,
  selectedSummary,
  setActiveTab,
}: {
  activeTab: DetailTab;
  onBack: () => void;
  onRefresh: () => void;
  refreshToken: number;
  selectedSummary: InventorySummary;
  setActiveTab: (tab: DetailTab) => void;
}) {
  const { branch } = selectedSummary;
  return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <button
              className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-black text-gray-700 transition hover:bg-gray-50"
              type="button"
              onClick={onBack}
            >
              <ArrowLeft size={16} />
              Back to Branches
            </button>
            <p className="mt-5 text-xs font-black uppercase tracking-[0.16em] text-[#E8B96A]">
              Branch Inventory
            </p>
            <h1 className="mt-2 text-3xl font-black text-gray-950">{branch.branch_name}</h1>
            <p className="mt-2 text-sm font-semibold text-gray-600">
              Code: {branch.branch_code || "Not set"} · {branch.city || "City not recorded"}
            </p>
            <p className="mt-1 text-xs font-bold text-gray-500">
              {selectedSummary.lastUpdated
                ? `Last updated ${formatDateTime(selectedSummary.lastUpdated)}`
                : "No stock updates yet"}
            </p>
          </div>
          <button
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 transition hover:bg-gray-50"
            type="button"
            onClick={onRefresh}
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>
      </section>

      <div className="inline-flex rounded-2xl border border-gray-200 bg-white p-1 shadow-sm">
        <TabButton active={activeTab === "live"} onClick={() => setActiveTab("live")}>
          Live Inventory
        </TabButton>
        <TabButton active={activeTab === "consumed"} onClick={() => setActiveTab("consumed")}>
          Consumed
        </TabButton>
        <TabButton active={activeTab === "orders"} onClick={() => setActiveTab("orders")}>
          Orders
        </TabButton>
      </div>

      {activeTab === "live" ? (
        <OpsBranchLiveInventoryTab
          branchId={branch.branch_id}
          initialLevels={selectedSummary.stockLevels}
          refreshToken={refreshToken}
        />
      ) : activeTab === "consumed" ? (
        <ConsumedInventoryTab branchId={branch.branch_id} />
      ) : (
        <OpsBranchOrdersTab branchId={branch.branch_id} branchName={branch.branch_name} />
      )}
    </div>
  );
}


function OpsBranchLiveInventoryTab({
  branchId,
  initialLevels,
  refreshToken,
}: {
  branchId: string;
  initialLevels: BranchStockLevelsResponse | null;
  refreshToken: number;
}) {
  const [stockLevels, setStockLevels] = useState<BranchStockLevelsResponse | null>(initialLevels);
  const [isLoading, setIsLoading] = useState(!initialLevels);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<BranchStockStatus | "ALL">("ALL");
  const [selectedTraceLevel, setSelectedTraceLevel] = useState<BranchStockLevel | null>(null);

  useEffect(() => {
    setStockLevels(initialLevels);
  }, [initialLevels]);

  useEffect(() => {
    void loadStockLevels();
  }, [branchId, refreshToken]);

  async function loadStockLevels() {
    setIsLoading(true);
    setError("");
    try {
      setStockLevels(await getBranchStockLevels(branchId));
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load branch live inventory.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  const filteredLevels = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return (stockLevels?.levels ?? [])
      .filter((level) => {
        if (statusFilter !== "ALL" && level.status !== statusFilter) return false;
        if (!normalizedSearch) return true;
        return `${level.item_name} ${level.pack_description}`
          .toLowerCase()
          .includes(normalizedSearch);
      })
      .sort(
        (first, second) =>
          STATUS_ORDER.indexOf(first.status) - STATUS_ORDER.indexOf(second.status) ||
          first.item_name.localeCompare(second.item_name),
      );
  }, [search, statusFilter, stockLevels]);

  const summary = stockLevels?.summary;

  return (
    <div className="space-y-5">
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Good" value={summary?.good_count ?? 0} tone="green" />
        <SummaryCard label="Low / Suggested" value={(summary?.low_count ?? 0) + (summary?.suggested_count ?? 0)} tone="amber" />
        <SummaryCard label="Critical" value={summary?.critical_count ?? 0} tone="red" />
        <SummaryCard label="Out of Stock" value={summary?.out_of_stock_count ?? 0} tone="red" />
      </section>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
          <label className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm font-semibold text-gray-950 outline-none transition focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
              placeholder="Search inventory item"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((statusValue) => (
              <button
                className={`rounded-full border px-3 py-2 text-xs font-black transition ${
                  statusFilter === statusValue
                    ? "border-[#E7B067] bg-[#FFF4E5] text-[#8A4B08]"
                    : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
                }`}
                key={statusValue}
                type="button"
                onClick={() => setStatusFilter(statusValue)}
              >
                {statusValue === "ALL" ? "All" : formatStatus(statusValue)}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-[940px] divide-y divide-gray-200 text-left">
            <thead className="bg-gray-50">
              <tr>
                <TableHead>Item</TableHead>
                <TableHead>Current Stock</TableHead>
                <TableHead>Min Stock</TableHead>
                <TableHead>Reorder Point</TableHead>
                <TableHead>Max Stock</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last Updated</TableHead>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                <LoadingRows />
              ) : filteredLevels.length === 0 ? (
                <tr>
                  <td className="px-4 py-12 text-center" colSpan={7}>
                    <PackageCheck className="mx-auto text-[#C0392B]" size={38} />
                    <p className="mt-3 text-sm font-black text-gray-950">
                      No live stock records found.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredLevels.map((level) => (
                  <StockLevelRow
                    key={level.item_id}
                    level={level}
                    onOpen={() => setSelectedTraceLevel(level)}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedTraceLevel ? (
        <ItemUnitTraceDrawer
          branchId={branchId}
          level={selectedTraceLevel}
          onClose={() => setSelectedTraceLevel(null)}
        />
      ) : null}
    </div>
  );
}


function OpsBranchOrdersTab({
  branchId,
  branchName,
}: {
  branchId: string;
  branchName: string;
}) {
  const [orders, setOrders] = useState<InventoryOrder[]>([]);
  const [activeOrdersTab, setActiveOrdersTab] = useState<OrdersTab>("active");
  const [selectedOrder, setSelectedOrder] = useState<InventoryOrder | null>(null);
  const [selectedDiscrepancy, setSelectedDiscrepancy] =
    useState<InventoryReceivingDiscrepancyCase | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    void loadOrders();
  }, [branchId]);

  async function loadOrders() {
    setIsLoading(true);
    setError("");
    try {
      const response = await getBranchInventoryOrders(branchId, { limit: 100 });
      setOrders(response.items);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load branch inventory orders.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function openOrderDetails(order: InventoryOrder) {
    setSelectedOrder(order);
    setSelectedDiscrepancy(null);
    setIsDetailLoading(true);
    setDetailError("");
    try {
      const [detail, discrepancy] = await Promise.all([
        getInventoryOrder(order.id),
        getOrderReceivingDiscrepancy(order.id).catch(() => null),
      ]);
      setSelectedOrder(detail);
      setSelectedDiscrepancy(discrepancy);
    } catch (caughtError) {
      setDetailError(
        caughtError instanceof Error ? caughtError.message : "Unable to load order details.",
      );
    } finally {
      setIsDetailLoading(false);
    }
  }

  const activeOrders = useMemo(
    () => orders.filter((order) => ACTIVE_ORDER_STATUSES.includes(order.status)),
    [orders],
  );
  const historyOrders = useMemo(
    () => orders.filter((order) => HISTORY_ORDER_STATUSES.includes(order.status)),
    [orders],
  );
  const visibleOrders = useMemo(() => {
    const source = activeOrdersTab === "active" ? activeOrders : historyOrders;
    const normalized = search.trim().toLowerCase();
    if (!normalized) return source;
    return source.filter((order) =>
      `${order.order_number} ${order.po_number ?? ""} ${order.status} ${order.submitted_by_name}`
        .toLowerCase()
        .includes(normalized),
    );
  }, [activeOrders, activeOrdersTab, historyOrders, search]);

  const totalPoValue = orders.reduce((sum, order) => sum + Number(order.total_po_value || 0), 0);
  const inTransitCount = orders.filter((order) => order.status === "IN_TRANSIT").length;

  return (
    <div className="space-y-5">
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <OrderSummaryCard label="Total Orders" value={orders.length} />
        <OrderSummaryCard label="Active" value={activeOrders.length} tone="blue" />
        <OrderSummaryCard label="In Transit" value={inTransitCount} tone="blue" />
        <OrderSummaryCard label="History" value={historyOrders.length} tone="green" />
        <OrderSummaryCard label="PO Value" value={formatCurrency(totalPoValue)} tone="amber" />
      </section>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex w-fit rounded-2xl border border-gray-200 bg-white p-1">
            <TabButton
              active={activeOrdersTab === "active"}
              onClick={() => setActiveOrdersTab("active")}
            >
              Active Orders
            </TabButton>
            <TabButton
              active={activeOrdersTab === "history"}
              onClick={() => setActiveOrdersTab("history")}
            >
              History
            </TabButton>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="relative min-w-0 sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input
                className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm font-semibold text-gray-950 outline-none transition focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                placeholder="Search PO ID or status"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <button
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 transition hover:bg-gray-50"
              disabled={isLoading}
              type="button"
              onClick={() => void loadOrders()}
            >
              <RefreshCw className={isLoading ? "animate-spin" : ""} size={16} />
              Refresh
            </button>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-4 py-3">
          <p className="text-sm font-black text-gray-950">
            {activeOrdersTab === "active" ? "Active Orders" : "Order History"}
          </p>
          <p className="mt-1 text-xs font-semibold text-gray-500">
            Read-only inventory orders for {branchName}.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[1040px] divide-y divide-gray-200 text-left">
            <thead className="bg-gray-50">
              <tr>
                <TableHead>PO ID</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Submitted At</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Requested Units</TableHead>
                <TableHead>PO Value</TableHead>
                <TableHead>Current Stage</TableHead>
                <TableHead>Actions</TableHead>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                <tr>
                  <td className="px-4 py-10 text-center text-sm font-semibold text-gray-500" colSpan={8}>
                    Loading branch orders...
                  </td>
                </tr>
              ) : visibleOrders.length === 0 ? (
                <tr>
                  <td className="px-4 py-12 text-center" colSpan={8}>
                    <FileText className="mx-auto text-gray-300" size={38} />
                    <p className="mt-3 text-sm font-black text-gray-950">
                      No {activeOrdersTab === "active" ? "active" : "history"} orders found.
                    </p>
                  </td>
                </tr>
              ) : (
                visibleOrders.map((order) => (
                  <tr className="transition hover:bg-gray-50/70" key={order.id}>
                    <td className="px-4 py-4">
                      <p className="font-mono text-sm font-black text-gray-950">
                        {order.po_number || order.order_number}
                      </p>
                    </td>
                    <td className="px-4 py-4">
                      <OrderStatusBadge status={order.status} />
                    </td>
                    <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                      {formatDateTime(order.submitted_at)}
                    </td>
                    <td className="px-4 py-4 text-sm font-bold text-gray-700">
                      {order.items_count}
                    </td>
                    <td className="px-4 py-4 text-sm font-bold text-gray-700">
                      {order.total_requested_units}
                    </td>
                    <td className="px-4 py-4 text-sm font-black text-gray-950">
                      {formatCurrency(order.total_po_value, order.currency)}
                    </td>
                    <td className="px-4 py-4 text-sm font-semibold text-gray-600">
                      {orderStageText(order)}
                    </td>
                    <td className="px-4 py-4">
                      <button
                        className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-black text-gray-700 transition hover:bg-gray-50"
                        type="button"
                        onClick={() => void openOrderDetails(order)}
                      >
                        <Eye size={14} />
                        View Details
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedOrder ? (
        <OrderDetailsDrawer
          discrepancy={selectedDiscrepancy}
          error={detailError}
          isLoading={isDetailLoading}
          onClose={() => {
            setSelectedOrder(null);
            setSelectedDiscrepancy(null);
            setDetailError("");
          }}
          order={selectedOrder}
        />
      ) : null}
    </div>
  );
}


function OrderDetailsDrawer({
  discrepancy,
  error,
  isLoading,
  onClose,
  order,
}: {
  discrepancy: InventoryReceivingDiscrepancyCase | null;
  error: string;
  isLoading: boolean;
  onClose: () => void;
  order: InventoryOrder;
}) {
  return (
    <div className="fixed inset-0 z-[90] bg-black/30" onClick={onClose}>
      <aside
        className="ml-auto flex h-full w-full max-w-[760px] flex-col border-l border-gray-200 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-gray-200 px-5 py-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.16em] text-[#E8B96A]">
                Read-only order
              </p>
              <h2 className="mt-1 font-mono text-xl font-black text-gray-950">
                {order.po_number || order.order_number}
              </h2>
              <p className="mt-1 text-sm font-semibold text-gray-500">
                {order.branch_name}
              </p>
            </div>
            <button
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 transition hover:bg-gray-50 hover:text-gray-900"
              type="button"
              onClick={onClose}
              aria-label="Close order details"
            >
              <X size={18} />
            </button>
          </div>
          <div className="mt-3">
            <OrderStatusBadge status={order.status} />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          {isLoading ? (
            <div className="mb-4 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm font-bold text-gray-600">
              Loading full order details...
            </div>
          ) : null}
          {error ? (
            <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
              {error}
            </div>
          ) : null}

          <section className="grid gap-3 sm:grid-cols-2">
            <DetailTile label="Submitted by" value={order.submitted_by_name} />
            <DetailTile label="Submitted at" value={formatDateTime(order.submitted_at)} />
            <DetailTile label="PO Value" value={formatCurrency(order.total_po_value, order.currency)} />
            <DetailTile label="Requested Units" value={`${order.total_requested_units}`} />
          </section>

          <section className="mt-5 rounded-2xl border border-gray-200 bg-white">
            <div className="border-b border-gray-200 px-4 py-3">
              <p className="text-sm font-black text-gray-950">Order Items</p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[720px] divide-y divide-gray-100 text-left">
                <thead className="bg-gray-50">
                  <tr>
                    <TableHead>Item</TableHead>
                    <TableHead>Requested</TableHead>
                    <TableHead>Unit Price</TableHead>
                    <TableHead>Line Total</TableHead>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(order.items ?? []).length === 0 ? (
                    <tr>
                      <td className="px-4 py-8 text-center text-sm font-semibold text-gray-500" colSpan={4}>
                        Item details are not available.
                      </td>
                    </tr>
                  ) : (
                    (order.items ?? []).map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-4">
                          <p className="text-sm font-black text-gray-950">{item.item_name}</p>
                          <p className="mt-1 text-xs font-semibold text-gray-500">{item.pack_description}</p>
                        </td>
                        <td className="px-4 py-4 text-sm font-bold text-gray-700">
                          {item.requested_units} units
                        </td>
                        <td className="px-4 py-4 text-sm font-bold text-gray-700">
                          {formatCurrency(item.unit_price ?? 0, item.currency)}
                        </td>
                        <td className="px-4 py-4 text-sm font-black text-gray-950">
                          {formatCurrency(item.line_total, item.currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="mt-5 grid gap-4 lg:grid-cols-3">
            <LifecycleCard
              icon={<PackageCheck size={18} />}
              title="Packing"
              rows={[
                ["Packed by", order.packed_by_name ?? "Not packed yet"],
                ["Packed at", order.packed_at ? formatDateTime(order.packed_at) : "Not recorded"],
                ["Package code", order.master_barcode ?? "Not generated"],
                ["Shortage reason", order.packing_shortage_reason ?? "None"],
              ]}
            />
            <LifecycleCard
              icon={<Truck size={18} />}
              title="Dispatch"
              rows={[
                ["Status", order.dispatch_status ? formatStatusText(order.dispatch_status) : "Not dispatched"],
                ["Dispatched by", order.dispatched_by_name ?? "Not recorded"],
                ["Dispatched at", order.dispatched_at ? formatDateTime(order.dispatched_at) : "Not recorded"],
                ["Delivery person", order.delivery_person_name ?? "Not recorded"],
                ["Expected delivery", order.expected_delivery_at ? formatDateTime(order.expected_delivery_at) : "Not recorded"],
              ]}
            />
            <LifecycleCard
              icon={<CheckCircle2 size={18} />}
              title="Receiving"
              rows={[
                ["Received by", order.received_by_name ?? "Not received yet"],
                ["Received at", order.received_at ? formatDateTime(order.received_at) : "Not recorded"],
                ["Receiving status", order.receiving_status ? formatStatusText(order.receiving_status) : "Not recorded"],
                ["Missing reason", order.receiving_missing_reason ?? "None"],
              ]}
            />
          </section>

          {order.discrepancy_case_id || discrepancy ? (
            <section className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-black text-amber-900">Discrepancy Case</p>
              <div className="mt-3 grid gap-2 text-sm font-semibold text-amber-900">
                <p><strong>Case:</strong> {discrepancy?.case_number ?? order.discrepancy_case_number ?? "Recorded"}</p>
                <p><strong>Status:</strong> {discrepancy?.status ? formatStatusText(discrepancy.status) : "Open"}</p>
                <p><strong>Reason:</strong> {discrepancy?.reason ?? order.receiving_missing_reason ?? "Not recorded"}</p>
                {discrepancy ? (
                  <p>
                    <strong>Units:</strong> expected {discrepancy.expected_units}, received {discrepancy.received_units}, missing {discrepancy.missing_units}
                  </p>
                ) : null}
              </div>
              {discrepancy?.missing_unit_barcodes.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {discrepancy.missing_unit_barcodes.map((barcode) => (
                    <span className="rounded-lg bg-white px-2.5 py-1 font-mono text-xs font-bold text-amber-900 ring-1 ring-amber-200" key={barcode}>
                      {barcode}
                    </span>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
      </aside>
    </div>
  );
}


function DiscrepancyDetailsDrawer({
  discrepancyCase,
  isUpdating,
  onClose,
  onRequestBranchScan,
  onStatusChange,
}: {
  discrepancyCase: InventoryReceivingDiscrepancyCase;
  isUpdating: boolean;
  onClose: () => void;
  onRequestBranchScan: (
    discrepancyCase: InventoryReceivingDiscrepancyCase,
    payload: RequestDiscrepancyBranchScanRequest,
  ) => void;
  onStatusChange: (
    discrepancyCase: InventoryReceivingDiscrepancyCase,
    status: InventoryReceivingDiscrepancyStatus,
    resolutionNote?: string | null,
  ) => void;
}) {
  const missingGroups = groupMissingUnitsByItem(discrepancyCase);
  const unresolvedMissingUnits = (discrepancyCase.missing_units_list ?? []).filter(
    (unit) => unit.status !== "RESTORED",
  );
  const canRequestBranchScan =
    ["OPEN", "UNDER_REVIEW"].includes(discrepancyCase.status) &&
    (unresolvedMissingUnits.length > 0 || discrepancyCase.missing_units > 0);
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [reasonType, setReasonType] =
    useState<RequestDiscrepancyBranchScanRequest["reason_type"]>("ITEM_FOUND");
  const [reasonNote, setReasonNote] = useState("");
  const [requestError, setRequestError] = useState("");

  function resolveCase() {
    const note = window.prompt("Resolution note", discrepancyCase.resolution_note ?? "");
    if (note === null) return;
    onStatusChange(discrepancyCase, "RESOLVED", note.trim() || null);
  }

  function closeCase() {
    const note = window.prompt("Reason for closing this discrepancy case");
    if (note === null) return;
    if (!note.trim()) return;
    onStatusChange(discrepancyCase, "CANCELLED", note.trim());
  }

  function submitBranchScanRequest() {
    const note = reasonNote.trim();
    if (reasonType === "OTHER" && !note) {
      setRequestError("Please enter a reason.");
      return;
    }
    setRequestError("");
    onRequestBranchScan(discrepancyCase, {
      reason_type: reasonType,
      reason_note: reasonType === "OTHER" ? note : null,
    });
    setIsRequestModalOpen(false);
  }

  return (
    <div className="fixed inset-0 z-[90] bg-black/30" onClick={onClose}>
      <aside
        className="ml-auto flex h-full w-full max-w-[760px] flex-col border-l border-gray-200 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-gray-200 px-5 py-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.16em] text-[#E8B96A]">
                Receiving discrepancy
              </p>
              <h2 className="mt-1 font-mono text-xl font-black text-gray-950">
                {discrepancyCase.case_number}
              </h2>
              <p className="mt-1 text-sm font-semibold text-gray-500">
                {discrepancyCase.branch_name} · {discrepancyCase.po_number}
              </p>
            </div>
            <button
              aria-label="Close discrepancy details"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 transition hover:bg-gray-50 hover:text-gray-900"
              type="button"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <DiscrepancyStatusBadge status={discrepancyCase.status} />
            {canRequestBranchScan ? (
              <button
                className="rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-black text-violet-700 transition hover:bg-violet-100 disabled:opacity-60"
                disabled={isUpdating}
                type="button"
                onClick={() => setIsRequestModalOpen(true)}
              >
                Request Branch Scan
              </button>
            ) : null}
            {OPEN_DISCREPANCY_STATUSES.includes(discrepancyCase.status) &&
            discrepancyCase.status !== "WAITING_BRANCH_SCAN" ? (
              <>
                {discrepancyCase.status !== "UNDER_REVIEW" ? (
                  <button
                    className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-black text-blue-700 transition hover:bg-blue-100 disabled:opacity-60"
                    disabled={isUpdating}
                    type="button"
                    onClick={() => onStatusChange(discrepancyCase, "UNDER_REVIEW")}
                  >
                    Mark Under Review
                  </button>
                ) : null}
                <button
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-60"
                  disabled={isUpdating}
                  type="button"
                  onClick={resolveCase}
                >
                  Mark Resolved
                </button>
                <button
                  className="rounded-xl border border-gray-200 bg-gray-100 px-3 py-2 text-xs font-black text-gray-700 transition hover:bg-gray-200 disabled:opacity-60"
                  disabled={isUpdating}
                  type="button"
                  onClick={closeCase}
                >
                  Close Case
                </button>
              </>
            ) : null}
          </div>
          {discrepancyCase.status === "WAITING_BRANCH_SCAN" ? (
            <div className="mt-3 rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3">
              <p className="text-sm font-black text-violet-900">Waiting for branch scan</p>
              <p className="mt-1 text-sm font-semibold text-violet-800">
                Requested by {discrepancyCase.branch_scan_requested_by_name ?? "Operations"} on{" "}
                {discrepancyCase.branch_scan_requested_at
                  ? formatDateTime(discrepancyCase.branch_scan_requested_at)
                  : "not recorded"}
                . Reason: {formatBranchScanReason(discrepancyCase.branch_scan_reason_type)}
                {discrepancyCase.branch_scan_reason_note ? ` - ${discrepancyCase.branch_scan_reason_note}` : ""}
              </p>
            </div>
          ) : null}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          <section className="grid gap-3 sm:grid-cols-3">
            <DetailTile label="Expected Units" value={String(discrepancyCase.expected_units)} />
            <DetailTile label="Received Units" value={String(discrepancyCase.received_units)} />
            <DetailTile label="Missing Units" value={String(discrepancyCase.missing_units)} />
            <DetailTile label="Raised By" value={discrepancyCase.created_by_name || "Unknown"} />
            <DetailTile label="Raised At" value={formatDateTime(discrepancyCase.created_at)} />
            <DetailTile label="Resolved By" value={discrepancyCase.resolved_by_name ?? "Not resolved"} />
            <DetailTile
              label="Resolved At"
              value={discrepancyCase.resolved_at ? formatDateTime(discrepancyCase.resolved_at) : "Not resolved"}
            />
          </section>

          <section className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-black text-amber-900">Branch note</p>
            <p className="mt-2 text-sm font-semibold text-amber-900">
              {discrepancyCase.reason || "No reason recorded."}
            </p>
            {discrepancyCase.resolution_note ? (
              <>
                <p className="mt-4 text-sm font-black text-amber-900">Resolution note</p>
                <p className="mt-2 text-sm font-semibold text-amber-900">
                  {discrepancyCase.resolution_note}
                </p>
              </>
            ) : null}
          </section>

          <section className="mt-5 rounded-2xl border border-gray-200 bg-white">
            <div className="border-b border-gray-200 px-4 py-3">
              <p className="text-sm font-black text-gray-950">Items with discrepancy</p>
            </div>
            <div className="divide-y divide-gray-100">
              {missingGroups.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm font-semibold text-gray-500">
                  Missing unit details are not available.
                </p>
              ) : (
                missingGroups.map((group) => (
                  <div className="px-4 py-4" key={group.itemId}>
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <p className="text-sm font-black text-gray-950">{group.itemName}</p>
                        <p className="mt-1 text-xs font-semibold text-gray-500">
                          Missing units: {group.barcodes.length}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {group.barcodes.map((barcode) => (
                        <span
                          className="rounded-lg bg-gray-50 px-2.5 py-1 font-mono text-xs font-bold text-gray-800 ring-1 ring-gray-200"
                          key={barcode}
                        >
                          {barcode}
                        </span>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
        {isRequestModalOpen ? (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-4">
            <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
              <h3 className="text-lg font-black text-gray-950">Request Branch Scan</h3>
              <p className="mt-1 text-sm font-semibold text-gray-600">
                Branch Manager will scan the missing item barcode at the branch.
              </p>
              <label className="mt-4 block">
                <span className="text-xs font-black uppercase tracking-wide text-gray-500">Reason</span>
                <select
                  className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold text-gray-900 focus:border-[#C0392B] focus:outline-none focus:ring-2 focus:ring-[#C0392B]/15"
                  value={reasonType}
                  onChange={(event) => {
                    setReasonType(event.target.value as RequestDiscrepancyBranchScanRequest["reason_type"]);
                    setRequestError("");
                  }}
                >
                  <option value="ITEM_FOUND">Item Found</option>
                  <option value="RECHECK_REQUIRED">Recheck Required</option>
                  <option value="OTHER">Other</option>
                </select>
              </label>
              {reasonType === "OTHER" ? (
                <label className="mt-3 block">
                  <span className="text-xs font-black uppercase tracking-wide text-gray-500">Enter reason</span>
                  <textarea
                    className="mt-1 min-h-24 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-900 focus:border-[#C0392B] focus:outline-none focus:ring-2 focus:ring-[#C0392B]/15"
                    value={reasonNote}
                    onChange={(event) => {
                      setReasonNote(event.target.value);
                      setRequestError("");
                    }}
                  />
                </label>
              ) : null}
              {requestError ? (
                <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
                  {requestError}
                </p>
              ) : null}
              <div className="mt-5 flex justify-end gap-2">
                <button
                  className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-black text-gray-700 transition hover:bg-gray-50"
                  disabled={isUpdating}
                  type="button"
                  onClick={() => setIsRequestModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-black text-white transition hover:bg-[#A93226] disabled:opacity-60"
                  disabled={isUpdating}
                  type="button"
                  onClick={submitBranchScanRequest}
                >
                  Send to Branch
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
}


function StockLevelRow({
  level,
  onOpen,
}: {
  level: BranchStockLevel;
  onOpen: () => void;
}) {
  const percent =
    level.current_quantity && level.max_stock && Number(level.max_stock) > 0
      ? Math.min(100, (Number(level.current_quantity) / Number(level.max_stock)) * 100)
      : 0;
  return (
    <tr
      aria-label={`View unit traceability for ${level.item_name}`}
      className="cursor-pointer align-top transition hover:bg-gray-50/80"
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      tabIndex={0}
    >
      <td className="px-4 py-4">
        <p className="text-sm font-black text-gray-950">{level.item_name}</p>
        <p className="mt-1 text-xs font-semibold text-gray-500">{level.pack_description}</p>
      </td>
      <td className="px-4 py-4">
        <p className="text-base font-black text-gray-950">
          {formatQuantity(level.current_quantity, level.unit)}
        </p>
        <div className="mt-2 h-1.5 w-28 rounded-full bg-gray-100">
          <div
            className={`h-1.5 rounded-full ${statusBarClass(level.status)}`}
            style={{ width: `${percent}%` }}
          />
        </div>
      </td>
      <td className="px-4 py-4 text-sm font-bold text-gray-700">
        {formatQuantity(level.min_stock, level.unit)}
      </td>
      <td className="px-4 py-4 text-sm font-bold text-gray-700">
        {formatQuantity(level.reorder_point, level.unit)}
      </td>
      <td className="px-4 py-4 text-sm font-bold text-gray-700">
        {formatQuantity(level.max_stock, level.unit)}
      </td>
      <td className="px-4 py-4">
        <StockStatusBadge status={level.status} />
      </td>
      <td className="px-4 py-4">
        <p className="text-sm font-semibold text-gray-700">
          {level.last_scanned_at ? formatDateTime(level.last_scanned_at) : "Not counted yet"}
        </p>
        {level.last_scan_type ? (
          <p className="mt-1 text-xs text-gray-500">
            {formatScanType(level.last_scan_type)}
            {level.last_scanned_by_name ? ` by ${level.last_scanned_by_name}` : ""}
          </p>
        ) : null}
      </td>
    </tr>
  );
}


function BranchMetric({
  label,
  tone = "default",
  value,
}: {
  label: string;
  tone?: "amber" | "default" | "green" | "red";
  value: number;
}) {
  const toneClass =
    tone === "green"
      ? "text-emerald-700"
      : tone === "amber"
        ? "text-amber-700"
        : tone === "red"
          ? "text-red-700"
          : "text-gray-950";
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
      <p className="text-xs font-black uppercase tracking-wide text-gray-500">{label}</p>
      <p className={`mt-1 text-xl font-black ${toneClass}`}>{value}</p>
    </div>
  );
}


function OrderSummaryCard({
  label,
  tone = "default",
  value,
}: {
  label: string;
  tone?: "amber" | "blue" | "default" | "green";
  value: number | string;
}) {
  const className =
    tone === "blue"
      ? "bg-blue-50 text-blue-700"
      : tone === "green"
        ? "bg-emerald-50 text-emerald-700"
        : tone === "amber"
          ? "bg-amber-50 text-amber-700"
          : "bg-gray-100 text-gray-900";
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-black uppercase tracking-wide text-gray-500">{label}</p>
      <p className={`mt-3 inline-flex rounded-xl px-3 py-1 text-2xl font-black ${className}`}>
        {value}
      </p>
    </div>
  );
}


function DiscrepancySummaryCard({
  label,
  tone = "default",
  value,
}: {
  label: string;
  tone?: "amber" | "blue" | "default" | "green";
  value: number;
}) {
  const className =
    tone === "blue"
      ? "bg-blue-50 text-blue-700"
      : tone === "green"
        ? "bg-emerald-50 text-emerald-700"
        : tone === "amber"
          ? "bg-amber-50 text-amber-700"
          : "bg-gray-100 text-gray-900";
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-black uppercase tracking-wide text-gray-500">{label}</p>
      <p className={`mt-3 inline-flex rounded-xl px-3 py-1 text-2xl font-black ${className}`}>
        {value}
      </p>
    </div>
  );
}


function SummaryCard({
  label,
  tone,
  value,
}: {
  label: string;
  tone: "amber" | "green" | "red";
  value: number;
}) {
  const className =
    tone === "green"
      ? "bg-emerald-50 text-emerald-700"
      : tone === "amber"
        ? "bg-amber-50 text-amber-700"
        : "bg-red-50 text-red-700";
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-black uppercase tracking-wide text-gray-500">{label}</p>
      <p className={`mt-3 inline-flex rounded-xl px-3 py-1 text-2xl font-black ${className}`}>
        {value}
      </p>
    </div>
  );
}


function DetailTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
      <p className="text-xs font-black uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-2 text-sm font-black text-gray-950">{value}</p>
    </div>
  );
}


function LifecycleCard({
  icon,
  rows,
  title,
}: {
  icon: ReactNode;
  rows: Array<[string, string]>;
  title: string;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4">
      <div className="flex items-center gap-2 text-[#C0392B]">
        {icon}
        <p className="text-sm font-black text-gray-950">{title}</p>
      </div>
      <div className="mt-3 space-y-2">
        {rows.map(([label, value]) => (
          <div key={label}>
            <p className="text-[11px] font-black uppercase tracking-wide text-gray-500">{label}</p>
            <p className="mt-0.5 text-sm font-semibold text-gray-800">{value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}


function HealthBadge({ health }: { health: "CRITICAL" | "GOOD" | "NEEDS_ATTENTION" }) {
  const classes = {
    GOOD: "border-emerald-200 bg-emerald-50 text-emerald-700",
    NEEDS_ATTENTION: "border-amber-200 bg-amber-50 text-amber-700",
    CRITICAL: "border-red-200 bg-red-50 text-red-700",
  };
  const labels = {
    GOOD: "Good",
    NEEDS_ATTENTION: "Needs Attention",
    CRITICAL: "Critical",
  };
  const Icon = health === "GOOD" ? CheckCircle2 : ShieldAlert;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-black ${classes[health]}`}>
      <Icon size={14} />
      {labels[health]}
    </span>
  );
}


function TopTabButton({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={[
        "inline-flex flex-1 items-center justify-center rounded-xl border px-4 py-2.5 text-sm font-black transition sm:flex-none",
        active
          ? "border-[#E7B067] bg-[#FFF4E5] text-[#8A4B08] shadow-sm"
          : "border-transparent bg-white text-gray-700 hover:bg-gray-50",
      ].join(" ")}
      type="button"
      onClick={onClick}
    >
      {label}
    </button>
  );
}


function TabButton({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: string;
  onClick: () => void;
}) {
  return (
    <button
      className={`rounded-xl px-4 py-2 text-sm font-black transition ${
        active
          ? "bg-[#FFF4E5] text-[#8A4B08] shadow-sm ring-1 ring-[#E7B067]"
          : "text-gray-600 hover:bg-gray-50"
      }`}
      type="button"
      onClick={onClick}
    >
      {children}
    </button>
  );
}


function StockStatusBadge({ status }: { status: BranchStockStatus }) {
  const className =
    status === "GOOD"
      ? "bg-emerald-50 text-emerald-700"
      : status === "SUGGESTED"
        ? "bg-amber-50 text-amber-700"
        : status === "LOW"
          ? "bg-orange-50 text-orange-700"
          : status === "CRITICAL" || status === "OUT_OF_STOCK"
            ? "bg-red-50 text-red-700"
            : "bg-gray-100 text-gray-600";
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-black ${className}`}>
      {formatStatus(status)}
    </span>
  );
}


function OrderStatusBadge({ status }: { status: InventoryOrderStatus }) {
  const className =
    status === "RECEIVED"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : status === "PACKED"
        ? "border-green-200 bg-green-50 text-green-700"
        : status === "PACKING" || status === "PARTIALLY_PACKED"
          ? "border-amber-200 bg-amber-50 text-amber-700"
          : status === "IN_TRANSIT" || status === "SUBMITTED"
            ? "border-blue-200 bg-blue-50 text-blue-700"
            : status === "RECEIVED_WITH_DISCREPANCY"
              ? "border-orange-200 bg-orange-50 text-orange-700"
              : "border-gray-200 bg-gray-100 text-gray-700";
  return (
    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-black ${className}`}>
      {formatStatusText(status)}
    </span>
  );
}


function DiscrepancyStatusBadge({ status }: { status: InventoryReceivingDiscrepancyStatus }) {
  const className =
    status === "OPEN"
      ? "border-amber-200 bg-amber-50 text-amber-700"
      : status === "UNDER_REVIEW"
        ? "border-blue-200 bg-blue-50 text-blue-700"
        : status === "WAITING_BRANCH_SCAN"
          ? "border-violet-200 bg-violet-50 text-violet-700"
        : status === "RESOLVED"
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : "border-gray-200 bg-gray-100 text-gray-700";
  return (
    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-black ${className}`}>
      {formatDiscrepancyStatus(status)}
    </span>
  );
}


function LoadingRows() {
  return (
    <>
      {Array.from({ length: 4 }).map((_, row) => (
        <tr key={row}>
          {Array.from({ length: 7 }).map((__, column) => (
            <td className="px-4 py-4" key={column}>
              <div className="h-4 animate-pulse rounded bg-gray-100" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}


function TableHead({ children }: { children: string }) {
  return (
    <th className="whitespace-nowrap px-4 py-3 text-xs font-black uppercase tracking-wide text-gray-500">
      {children}
    </th>
  );
}


function discrepancyStatusBelongsToTab(
  status: InventoryReceivingDiscrepancyStatus,
  tab: DiscrepancyTab,
) {
  return tab === "open"
    ? OPEN_DISCREPANCY_STATUSES.includes(status)
    : HISTORY_DISCREPANCY_STATUSES.includes(status);
}


function affectedItemCount(discrepancyCase: InventoryReceivingDiscrepancyCase) {
  const missingUnits = discrepancyCase.missing_units_list ?? [];
  if (missingUnits.length === 0) return discrepancyCase.missing_units > 0 ? 1 : 0;
  return new Set(missingUnits.map((unit) => unit.item_id)).size;
}


function groupMissingUnitsByItem(discrepancyCase: InventoryReceivingDiscrepancyCase) {
  const grouped = new Map<string, { itemId: string; itemName: string; barcodes: string[] }>();
  for (const unit of discrepancyCase.missing_units_list ?? []) {
    const entry = grouped.get(unit.item_id) ?? {
      itemId: unit.item_id,
      itemName: unit.item_name,
      barcodes: [],
    };
    entry.barcodes.push(unit.unit_barcode);
    grouped.set(unit.item_id, entry);
  }
  if (grouped.size === 0 && discrepancyCase.missing_unit_barcodes.length > 0) {
    grouped.set("unknown", {
      itemId: "unknown",
      itemName: "Missing unit barcodes",
      barcodes: discrepancyCase.missing_unit_barcodes,
    });
  }
  return Array.from(grouped.values()).map((entry) => ({
    ...entry,
    barcodes: entry.barcodes.sort((first, second) => first.localeCompare(second)),
  }));
}


function branchHealth(summary: InventorySummary): "CRITICAL" | "GOOD" | "NEEDS_ATTENTION" {
  const stockSummary = summary.stockLevels?.summary;
  if (!stockSummary || summary.error) return "NEEDS_ATTENTION";
  if (stockSummary.critical_count > 0 || stockSummary.out_of_stock_count > 0) return "CRITICAL";
  if (stockSummary.low_count > 0 || stockSummary.suggested_count > 0) return "NEEDS_ATTENTION";
  return "GOOD";
}


function latestStockUpdate(stockLevels: BranchStockLevelsResponse) {
  const timestamps = stockLevels.levels
    .map((level) => level.last_scanned_at)
    .filter((value): value is string => Boolean(value));
  if (timestamps.length === 0) return null;
  return timestamps.sort((first, second) => new Date(second).getTime() - new Date(first).getTime())[0];
}


function isToday(item: InventoryConsumedUnit) {
  const consumedDate = new Date(item.consumed_at);
  const today = new Date();
  return (
    consumedDate.getFullYear() === today.getFullYear() &&
    consumedDate.getMonth() === today.getMonth() &&
    consumedDate.getDate() === today.getDate()
  );
}


function formatStatus(status: BranchStockStatus) {
  return status
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}


function formatScanType(scanType: string) {
  if (scanType === "INITIAL_LOAD") return "Initial Stock Load";
  if (scanType === "OPENING") return "Opening";
  if (scanType === "STOCK_ADD") return "Stock Add Scan";
  if (scanType === "QUICK" || scanType === "QUICK_AUDIT") return "Quick Audit Scan";
  return "Closing";
}


function orderStageText(order: InventoryOrder) {
  if (order.status === "RECEIVED_WITH_DISCREPANCY") {
    return `Discrepancy ${order.discrepancy_case_number ?? "case open"}`;
  }
  if (order.received_at) return `Received ${formatDateTime(order.received_at)}`;
  if (order.dispatched_at) return `Dispatched ${formatDateTime(order.dispatched_at)}`;
  if (order.packed_at) return `Packed ${formatDateTime(order.packed_at)}`;
  if (order.status === "PACKING") return "Packing in progress";
  if (order.status === "PARTIALLY_PACKED") return "Partially packed";
  if (order.status === "CANCELLED") return "Cancelled";
  return "Submitted";
}


function formatQuantity(value: string | null | undefined, unit: string) {
  if (value === undefined || value === null || value === "") return "Not set";
  const number = Number(value);
  const formatted = Number.isNaN(number)
    ? value
    : new Intl.NumberFormat("en-GB", {
        maximumFractionDigits: 2,
        minimumFractionDigits: number % 1 === 0 ? 0 : 2,
      }).format(number);
  return `${formatted} ${unit === "UNITS" ? "Units" : unit}`;
}


function formatCurrency(value: string | number, currency = "EUR") {
  const number = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(number)) return String(value);
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(number);
}


function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}


function formatStatusText(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}


function formatDiscrepancyStatus(value: InventoryReceivingDiscrepancyStatus) {
  if (value === "CANCELLED") return "Closed";
  if (value === "WAITING_BRANCH_SCAN") return "Waiting for Branch Scan";
  return formatStatusText(value);
}


function formatBranchScanReason(value: string | null | undefined) {
  if (value === "ITEM_FOUND") return "Item Found";
  if (value === "RECHECK_REQUIRED") return "Recheck Required";
  if (value === "OTHER") return "Other";
  return "Not recorded";
}


function statusBarClass(status: BranchStockStatus) {
  if (status === "GOOD") return "bg-emerald-500";
  if (status === "SUGGESTED") return "bg-amber-500";
  if (status === "LOW") return "bg-orange-500";
  if (status === "CRITICAL" || status === "OUT_OF_STOCK") return "bg-red-500";
  return "bg-gray-300";
}
