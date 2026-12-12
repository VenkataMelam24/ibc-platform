import {
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  Clock,
  PackageCheck,
  Search,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  addOnboardingItemToCart,
  getBranchStockLevels,
  getPendingScanVariances,
  getPendingItemOnboarding,
  getTodayScanStatus,
  initializeBranchInventoryEmpty,
  startStockScanSession,
} from "../../../services/inventoryService";
import type {
  BranchInventoryItemOnboarding,
  BranchStockLevel,
  BranchStockLevelsResponse,
  BranchStockStatus,
  InventoryScanVariance,
  StockScanType,
  TodayQuickScanState,
  TodayScanState,
  TodayScanStatusResponse,
} from "../../../types/inventory";
import ScanVarianceReviewModal from "./ScanVarianceReviewModal";
import ItemUnitTraceDrawer from "./ItemUnitTraceDrawer";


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
export default function LiveInventoryTab({
  branchId,
  refreshToken = 0,
  quantityMode = false,
}: {
  branchId: string;
  refreshToken?: number;
  quantityMode?: boolean;
}) {
  const navigate = useNavigate();
  const [scanStatus, setScanStatus] = useState<TodayScanStatusResponse | null>(null);
  const [stockLevels, setStockLevels] = useState<BranchStockLevelsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [secondaryWarning, setSecondaryWarning] = useState("");
  const [actionError, setActionError] = useState("");
  const [setupMessage, setSetupMessage] = useState("");
  const [isInitializingEmpty, setIsInitializingEmpty] = useState(false);
  const [pendingVariances, setPendingVariances] = useState<InventoryScanVariance[]>([]);
  const [pendingOnboarding, setPendingOnboarding] = useState<BranchInventoryItemOnboarding[]>([]);
  const [varianceModalOpen, setVarianceModalOpen] = useState(false);
  const [scanStatusExpanded, setScanStatusExpanded] = useState(false);
  const [setupPromptDismissed, setSetupPromptDismissed] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<BranchStockStatus | "ALL">("ALL");
  const [selectedTraceLevel, setSelectedTraceLevel] = useState<BranchStockLevel | null>(null);
  const [onboardingActionId, setOnboardingActionId] = useState<string | null>(null);

  async function loadLiveInventory() {
    if (!branchId) return;
    setIsLoading(true);
    setError("");
    setSecondaryWarning("");
    try {
      const [todayResult, levelsResult, varianceResult, onboardingResult] = await Promise.allSettled([
        getTodayScanStatus(branchId),
        getBranchStockLevels(branchId),
        getPendingScanVariances(branchId),
        getPendingItemOnboarding(branchId),
      ]);
      const warnings: string[] = [];
      if (levelsResult.status === "fulfilled") {
        setStockLevels(levelsResult.value);
      } else {
        setStockLevels(null);
        throw levelsResult.reason;
      }
      if (todayResult.status === "fulfilled") {
        setScanStatus(todayResult.value);
      } else {
        setScanStatus(null);
        warnings.push("Today's scan status could not be loaded.");
      }
      if (varianceResult.status === "fulfilled") {
        setPendingVariances(varianceResult.value);
      } else {
        setPendingVariances([]);
        warnings.push("Pending stock differences could not be loaded.");
      }
      if (onboardingResult.status === "fulfilled") {
        setPendingOnboarding(onboardingResult.value.items);
      } else {
        setPendingOnboarding([]);
        warnings.push("New item onboarding actions could not be loaded.");
      }
      setSecondaryWarning(warnings.join(" "));
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load live inventory.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadLiveInventory();
  }, [branchId, refreshToken]);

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

  async function openOrStartScan(scanType: StockScanType) {
    if (!branchId) return;
    if (isInitializingEmpty) return;
    if (scanType === "INITIAL_LOAD" && scanStatus?.can_initial_load !== true) {
      setActionError("Initial stock load is only available before branch inventory is initialized.");
      return;
    }
    const existingSessionId = existingSessionFor(scanType);
    if (existingSessionId) {
      navigateToScan(scanType, existingSessionId);
      return;
    }
    setActionError("");
    try {
      const response = await startStockScanSession(branchId, scanType);
      navigateToScan(scanType, response.session_id);
    } catch (caughtError) {
      setActionError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to start stock scan.",
      );
      await loadLiveInventory();
    }
  }

  async function startOnboardingStockLoad(item: BranchInventoryItemOnboarding) {
    if (!branchId || onboardingActionId) return;
    setOnboardingActionId(item.onboarding_id);
    setActionError("");
    try {
      const response = await startStockScanSession(branchId, "STOCK_ADD", {
        expectedItemId: item.item_id,
        onboardingId: item.onboarding_id,
      });
      navigateToScan("STOCK_ADD", response.session_id);
    } catch (caughtError) {
      setActionError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to start item stock load.",
      );
      await loadLiveInventory();
    } finally {
      setOnboardingActionId(null);
    }
  }

  async function addOnboardingToCart(item: BranchInventoryItemOnboarding) {
    if (onboardingActionId) return;
    setOnboardingActionId(item.onboarding_id);
    setActionError("");
    setSetupMessage("");
    try {
      const response = await addOnboardingItemToCart(item.onboarding_id);
      if (response.cart) {
        navigate("/branch-manager/inventory?tab=cart", {
          state: {
            replenishmentMessage:
              response.message || `${item.item_name} added to Replenishment Cart.`,
          },
        });
        return;
      }
      setSetupMessage(
        response.message || `${item.item_name} is already covered by current or incoming stock.`,
      );
      await loadLiveInventory();
    } catch (caughtError) {
      setActionError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to add item to Replenishment Cart.",
      );
      await loadLiveInventory();
    } finally {
      setOnboardingActionId(null);
    }
  }

  function existingSessionFor(scanType: StockScanType) {
    if (scanType === "INITIAL_LOAD") return scanStatus?.initial_load_scan?.session_id ?? null;
    if (scanType === "OPENING") return scanStatus?.opening_scan.session_id ?? null;
    if (scanType === "CLOSING") return scanStatus?.closing_scan.session_id ?? null;
    if (scanType === "STOCK_ADD") return scanStatus?.stock_adds?.session_id ?? null;
    return scanStatus?.quick_scans.session_id ?? null;
  }

  function navigateToScan(scanType: StockScanType, sessionId: string) {
    navigate(`/branch-manager/inventory/scan/${scanTypeToRoute(scanType)}?session=${sessionId}`);
  }

  async function startEmptyInventory() {
    if (!branchId) return;
    setIsInitializingEmpty(true);
    setActionError("");
    setSetupMessage("");
    try {
      const response = await initializeBranchInventoryEmpty(branchId);
      setSetupPromptDismissed(true);
      if (response.cart) {
        navigate("/branch-manager/inventory?tab=cart", {
          state: {
            replenishmentMessage: "Branch inventory started empty. Replenishment cart has been created.",
          },
        });
        return;
      }
      setSetupMessage(
        response.message || "No inventory items are configured for this branch. Please contact Admin.",
      );
      await loadLiveInventory();
    } catch (caughtError) {
      setActionError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to initialize branch inventory as empty.",
      );
      await loadLiveInventory();
    } finally {
      setIsInitializingEmpty(false);
    }
  }

  if (!branchId) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <PackageCheck className="mx-auto text-[#C0392B]" size={38} />
        <p className="mt-3 text-base font-bold text-gray-900">Select a branch</p>
        <p className="mt-1 text-sm text-gray-500">
          Choose an assigned branch to view live inventory.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {error ? (
        <AlertBanner message={error} />
      ) : null}
      {actionError ? (
        <AlertBanner message={actionError} />
      ) : null}
      {secondaryWarning ? (
        <WarningBanner message={secondaryWarning} />
      ) : null}
      {setupMessage ? (
        <NoticeBanner message={setupMessage} />
      ) : null}

      {pendingVariances.length > 0 ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-extrabold text-amber-900">Stock differences pending confirmation</p>
              <p className="mt-1 text-sm font-semibold text-amber-800">
                Stock has not been reduced yet. Confirm consumed items to update live stock and replenishment cart.
              </p>
            </div>
            <button
              className="inline-flex w-fit items-center justify-center rounded-xl border border-amber-300 bg-white px-4 py-2 text-sm font-bold text-amber-800 transition hover:bg-amber-100"
              type="button"
              onClick={() => setVarianceModalOpen(true)}
            >
              Review Differences
            </button>
          </div>
        </section>
      ) : null}

      {pendingOnboarding.length > 0 ? (
        <NewItemOnboardingCard
          actionId={onboardingActionId}
          items={pendingOnboarding}
          onAddToCart={addOnboardingToCart}
          onScanStock={startOnboardingStockLoad}
        />
      ) : null}

      {quantityMode ? (
        <section className="rounded-2xl border border-[#E8B96A]/40 bg-[#E8B96A]/10 p-5 shadow-sm">
          <h2 className="text-lg font-extrabold text-[#3D0F0F]">Stock is tracked by quantity</h2>
          <p className="mt-1 text-sm font-semibold text-[#3D0F0F]/75">
            No barcode scans. Deliveries, usage and waste are recorded in the Stock Log or by Alexa.
          </p>
          <button className="btn btn-primary mt-4" type="button" onClick={() => navigate("/branch-manager/stock-log")}>
            Open Stock Log
          </button>
        </section>
      ) : null}

      {!quantityMode && scanStatus?.can_initial_load === true && !setupPromptDismissed ? (
        <section className="rounded-2xl border border-[#E8B96A]/40 bg-[#E8B96A]/10 p-5 shadow-sm">
          <h2 className="text-lg font-extrabold text-[#3D0F0F]">
            Set up branch inventory
          </h2>
          <p className="mt-1 text-sm font-semibold text-[#3D0F0F]/75">
            Do you already have inventory stock in this branch?
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              className="btn btn-primary"
              disabled={isInitializingEmpty}
              type="button"
              onClick={() => openOrStartScan("INITIAL_LOAD")}
            >
              Yes, load existing stock
            </button>
            <button
              className="btn btn-secondary"
              disabled={isInitializingEmpty}
              type="button"
              onClick={startEmptyInventory}
            >
              {isInitializingEmpty ? "Creating cart..." : "No, start empty"}
            </button>
          </div>
        </section>
      ) : null}

      {quantityMode ? null : (
      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <button
          aria-controls="today-scan-status-content"
          aria-expanded={scanStatusExpanded}
          className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-[#E8B96A]/40"
          type="button"
          onClick={() => setScanStatusExpanded((expanded) => !expanded)}
        >
          <span className="min-w-0">
            <span className="block text-lg font-extrabold text-gray-950">
              Today's Scan Status
            </span>
            <span className="mt-1 block text-sm font-medium text-gray-600">
              Initial load, daily opening/closing scans, stock additions, and quick audits.
            </span>
          </span>
          <ChevronDown
            className={[
              "h-5 w-5 shrink-0 text-gray-500 transition-transform duration-200",
              scanStatusExpanded ? "rotate-180" : "",
            ].join(" ")}
          />
        </button>
        {scanStatusExpanded ? (
          <div
            className={[
              "grid gap-3 border-t border-gray-100 p-5",
              scanStatus?.can_initial_load === true ? "lg:grid-cols-5" : "lg:grid-cols-4",
            ].join(" ")}
            id="today-scan-status-content"
          >
            {scanStatus?.can_initial_load === true ? (
              <MandatoryScanStatus
                label="Initial Stock Load"
                scanType="INITIAL_LOAD"
                state={scanStatus?.initial_load_scan ?? undefined}
                onAction={openOrStartScan}
              />
            ) : null}
            <MandatoryScanStatus
              label="Opening Scan"
              scanType="OPENING"
              state={scanStatus?.opening_scan}
              onAction={openOrStartScan}
            />
            <QuickScanStatus
              label="Stock Add Scans"
              scanType="STOCK_ADD"
              state={scanStatus?.stock_adds ?? undefined}
              onAction={openOrStartScan}
            />
            <QuickScanStatus
              label="Quick Audit Scans"
              scanType="QUICK_AUDIT"
              state={scanStatus?.quick_scans}
              onAction={openOrStartScan}
            />
            <MandatoryScanStatus
              label="Closing Scan"
              scanType="CLOSING"
              state={scanStatus?.closing_scan}
              onAction={openOrStartScan}
            />
          </div>
        ) : null}
      </section>
      )}

      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-gray-950">Current Stock</h2>
            <p className="mt-1 text-sm font-medium text-gray-600">
              Current quantities and reorder risk by item.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StockSummaryCard label="Good" value={stockLevels?.summary.good_count ?? 0} tone="green" />
          <StockSummaryCard label="Low" value={stockLevels?.summary.low_count ?? 0} tone="orange" />
          <StockSummaryCard label="Critical" value={stockLevels?.summary.critical_count ?? 0} tone="red" />
          <StockSummaryCard label="Out of Stock" value={stockLevels?.summary.out_of_stock_count ?? 0} tone="red" />
        </div>

        <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <label className="relative block flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input
              className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-10 pr-3 text-sm font-medium text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
              placeholder="Search item or pack"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((statusValue) => (
              <button
                className={[
                  "rounded-full px-3 py-1.5 text-xs font-extrabold transition",
                  statusFilter === statusValue
                    ? "bg-[#C0392B] !text-white [&_svg]:!text-white"
                    : "border border-gray-200 bg-white text-gray-600 hover:bg-gray-50",
                ].join(" ")}
                key={statusValue}
                type="button"
                onClick={() => setStatusFilter(statusValue)}
              >
                {statusValue === "ALL" ? "All" : formatStatus(statusValue)}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-left">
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
            <tbody className="divide-y divide-gray-100 bg-white">
              {isLoading ? (
                <LoadingRows />
              ) : filteredLevels.length === 0 ? (
                <tr>
                  <td className="px-4 py-14 text-center" colSpan={7}>
                    <PackageCheck className="mx-auto text-[#C0392B]" size={38} />
                    <p className="mt-3 text-base font-bold text-gray-900">
                      No live stock records yet.
                    </p>
                    <p className="mt-1 text-sm text-gray-500">
                      Complete a scan to see stock levels.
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
      {varianceModalOpen ? (
        <ScanVarianceReviewModal
          branchId={branchId}
          variances={pendingVariances}
          onClose={() => setVarianceModalOpen(false)}
          onConfirmed={(message) => {
            setVarianceModalOpen(false);
            setSetupMessage(message);
            void loadLiveInventory();
          }}
        />
      ) : null}
    </div>
  );
}


function NewItemOnboardingCard({
  actionId,
  items,
  onAddToCart,
  onScanStock,
}: {
  actionId: string | null;
  items: BranchInventoryItemOnboarding[];
  onAddToCart: (item: BranchInventoryItemOnboarding) => void;
  onScanStock: (item: BranchInventoryItemOnboarding) => void;
}) {
  return (
    <section className="rounded-2xl border border-[#E8B96A]/50 bg-[#FFF4E5] p-5 shadow-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-[#3D0F0F]">
            New inventory item added
          </h2>
          <p className="mt-1 text-sm font-semibold text-[#3D0F0F]/75">
            Admin added new products to your branch inventory setup. Please confirm whether you already have stock in the branch.
          </p>
        </div>
        <span className="w-fit rounded-full border border-[#E8B96A] bg-white px-3 py-1 text-xs font-extrabold text-[#8A4B08]">
          {items.length} action required
        </span>
      </div>
      <div className="mt-4 grid gap-3">
        {items.map((item) => {
          const busy = actionId === item.onboarding_id;
          return (
            <article
              className="rounded-2xl border border-[#E8B96A]/45 bg-white p-4"
              key={item.onboarding_id}
            >
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="text-base font-extrabold text-gray-950">{item.item_name}</p>
                  <p className="mt-1 text-sm font-semibold text-gray-600">
                    Pack size {formatQuantity(item.pack_size, item.unit)}
                    {item.max_stock ? ` · Max stock ${formatQuantity(item.max_stock, item.unit)}` : ""}
                  </p>
                  <p className="mt-2 text-sm font-bold text-[#3D0F0F]">
                    Do you already have {item.item_name} in this branch?
                  </p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <button
                    className="inline-flex items-center justify-center rounded-xl border border-[#C0392B] bg-[#C0392B] px-4 py-2 text-sm font-bold !text-white transition hover:bg-[#A93226] disabled:!text-white disabled:opacity-60"
                    disabled={Boolean(actionId)}
                    type="button"
                    onClick={() => onScanStock(item)}
                  >
                    {busy ? "Starting..." : "Yes, scan existing stock"}
                  </button>
                  <button
                    className="inline-flex items-center justify-center rounded-xl border border-[#E7B067] bg-white px-4 py-2 text-sm font-bold text-[#8A4B08] transition hover:bg-[#FFF4E5] disabled:opacity-60"
                    disabled={Boolean(actionId)}
                    type="button"
                    onClick={() => onAddToCart(item)}
                  >
                    {busy ? "Working..." : "No, add to Replenishment Cart"}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}


function MandatoryScanStatus({
  label,
  onAction,
  scanType,
  state,
}: {
  label: string;
  onAction: (scanType: StockScanType) => void;
  scanType: StockScanType;
  state?: TodayScanState;
}) {
  const completed = Boolean(state?.completed);
  const inProgress = Boolean(state?.in_progress && state.session_id);
  return (
    <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
      <div className="flex items-start gap-3">
        <StatusIcon completed={completed} inProgress={inProgress} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold text-gray-950">{label}</p>
          <StatusPill completed={completed} inProgress={inProgress} />
          <p className="mt-2 min-h-10 text-xs font-semibold text-gray-500">
            {completed
              ? `${state?.completed_at ? formatDateTime(state.completed_at) : "Completed today"}${state?.completed_by_name ? ` by ${state.completed_by_name}` : ""}`
              : inProgress
                ? "Scan is in progress"
                : "Pending today"}
          </p>
          <button
            className="mt-3 text-xs font-extrabold text-[#C0392B] transition hover:text-[#A93226]"
            type="button"
            onClick={() => onAction(scanType)}
          >
            {completed ? "View Session" : inProgress ? "Continue" : "Start"}
          </button>
        </div>
      </div>
    </div>
  );
}


function QuickScanStatus({
  label,
  onAction,
  scanType,
  state,
}: {
  label: string;
  onAction: (scanType: StockScanType) => void;
  scanType: StockScanType;
  state?: TodayQuickScanState;
}) {
  const inProgress = Boolean(state?.in_progress && state.session_id);
  const count = state?.count ?? 0;
  return (
    <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8B96A]/15 text-[#C0392B]">
          <Zap size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold text-gray-950">{label}</p>
          <span
            className={[
              "mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold",
              inProgress
                ? "bg-amber-50 text-amber-700"
                : count > 0
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-gray-100 text-gray-600",
            ].join(" ")}
          >
            {inProgress
              ? "In progress"
              : count > 0
                ? `${count} completed today`
                : `No ${label.toLowerCase()}`}
          </span>
          <p className="mt-2 min-h-10 text-xs font-semibold text-gray-500">
            {state?.last_completed_at
              ? `${formatDateTime(state.last_completed_at)}${state.last_completed_by_name ? ` by ${state.last_completed_by_name}` : ""}`
              : scanType === "STOCK_ADD"
                ? "Scan newly received unit labels"
                : "Optional anytime stock verification"}
          </p>
          <button
            className="mt-3 text-xs font-extrabold text-[#C0392B] transition hover:text-[#A93226]"
            type="button"
            onClick={() => onAction(scanType)}
          >
            {inProgress ? "Continue" : `Start ${formatScanType(scanType)}`}
          </button>
        </div>
      </div>
    </div>
  );
}


function StatusIcon({ completed, inProgress }: { completed: boolean; inProgress: boolean }) {
  if (completed) {
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
        <CheckCircle2 size={18} />
      </div>
    );
  }
  if (inProgress) {
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
        <Clock size={18} />
      </div>
    );
  }
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-500">
      <CalendarCheck size={18} />
    </div>
  );
}


function StatusPill({ completed, inProgress }: { completed: boolean; inProgress: boolean }) {
  const label = completed ? "Completed" : inProgress ? "In progress" : "Pending";
  const className = completed
    ? "bg-emerald-50 text-emerald-700"
    : inProgress
      ? "bg-amber-50 text-amber-700"
      : "bg-gray-100 text-gray-600";
  return (
    <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold ${className}`}>
      {label}
    </span>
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
      className="cursor-pointer align-top transition hover:bg-gray-50/80 focus-within:bg-gray-50/80"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      aria-label={`View unit traceability for ${level.item_name}`}
    >
      <td className="px-4 py-4">
        <p className="text-sm font-extrabold text-gray-950">{level.item_name}</p>
        <p className="mt-1 text-xs font-medium text-gray-500">
          {level.pack_description}
        </p>
      </td>
      <td className="px-4 py-4">
        <p className="text-base font-extrabold text-gray-950">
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
          {level.last_scanned_at ? formatDateTime(level.last_scanned_at) : "Never scanned"}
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


function StockSummaryCard({
  label,
  tone,
  value,
}: {
  label: string;
  tone: "green" | "orange" | "red";
  value: number;
}) {
  const className =
    tone === "green"
      ? "bg-emerald-50 text-emerald-700"
      : tone === "orange"
        ? "bg-orange-50 text-orange-700"
        : "bg-red-50 text-red-700";
  return (
    <div className="flex min-h-24 flex-col justify-between rounded-2xl border border-gray-200 bg-white p-4">
      <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
        {label}
      </p>
      <p className={`mt-3 inline-flex w-fit rounded-xl px-3 py-1 text-2xl font-extrabold ${className}`}>
        {value}
      </p>
    </div>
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
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold ${className}`}>
      {formatStatus(status)}
    </span>
  );
}


function AlertBanner({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
      {message}
    </div>
  );
}


function NoticeBanner({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
      {message}
    </div>
  );
}


function WarningBanner({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
      {message}
    </div>
  );
}


function LoadingRows() {
  return (
    <>
      {[0, 1, 2, 3].map((row) => (
        <tr key={row}>
          {Array.from({ length: 7 }).map((_, column) => (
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
    <th className="whitespace-nowrap px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-gray-500">
      {children}
    </th>
  );
}


function formatScanType(scanType: StockScanType) {
  if (scanType === "INITIAL_LOAD") return "Initial Stock Load";
  if (scanType === "OPENING") return "Opening";
  if (scanType === "STOCK_ADD") return "Stock Add Scan";
  if (scanType === "QUICK" || scanType === "QUICK_AUDIT") return "Quick Audit Scan";
  return "Closing";
}


function scanTypeToRoute(scanType: StockScanType) {
  if (scanType === "INITIAL_LOAD") return "initial-load";
  if (scanType === "STOCK_ADD") return "stock-add";
  if (scanType === "QUICK" || scanType === "QUICK_AUDIT") return "quick-audit";
  return scanType.toLowerCase();
}


function formatStatus(status: BranchStockStatus) {
  return status
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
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


function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}


function statusBarClass(status: BranchStockStatus) {
  if (status === "GOOD") return "bg-emerald-500";
  if (status === "SUGGESTED") return "bg-amber-500";
  if (status === "LOW") return "bg-orange-500";
  if (status === "CRITICAL" || status === "OUT_OF_STOCK") return "bg-red-500";
  return "bg-gray-300";
}
