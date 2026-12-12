import { ChevronDown, Play, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { useBranchManager } from "../../../layouts/BranchManagerLayout";
import {
  getReplenishmentCart,
  getTodayScanStatus,
  startStockScanSession,
} from "../../../services/inventoryService";
import type {
  StockScanType,
  TodayScanStatusResponse,
} from "../../../types/inventory";
import InventoryCatalogue from "../../inventory/InventoryCatalogue";
import WarehouseInventorySetup from "../../inventory/WarehouseInventorySetup";
import BranchProductsTab from "./BranchProductsTab";
import ConsumedInventoryTab from "./ConsumedInventoryTab";
import LiveInventoryTab from "./LiveInventoryTab";
import ReplenishmentCartTab from "./ReplenishmentCartTab";


type InventoryTab = "setup" | "live" | "cart" | "consumed" | "products";


export default function BranchManagerInventoryItemsPage() {
  const { selectedBranchId, warehouseEnabled, stockMode } = useBranchManager();
  const isQuantityMode = stockMode === "QUANTITY";
  const [searchParams, setSearchParams] = useSearchParams();
  const [liveRefreshToken, setLiveRefreshToken] = useState(0);
  const [cartCount, setCartCount] = useState(0);
  const [activeTab, setActiveTab] = useState<InventoryTab>(tabFromQuery(searchParams.get("tab")));

  useEffect(() => {
    setActiveTab(tabFromQuery(searchParams.get("tab")));
  }, [searchParams]);

  useEffect(() => {
    void loadCartCount();
  }, [selectedBranchId]);

  async function loadCartCount() {
    if (!selectedBranchId) {
      setCartCount(0);
      return;
    }
    try {
      const response = await getReplenishmentCart(selectedBranchId);
      setCartCount(response.cart?.active_items_count ?? 0);
    } catch {
      setCartCount(0);
    }
  }

  function changeTab(tab: InventoryTab) {
    setActiveTab(tab);
    // Live Inventory is the default tab, so it needs no ?tab= in the URL.
    setSearchParams(tab === "live" ? {} : { tab });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
            Inventory
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-gray-950">
            Branch Inventory
          </h1>
        </div>
        {activeTab === "live" && !isQuantityMode ? (
          <LiveInventoryHeaderActions
            branchId={selectedBranchId}
            onRefresh={() => setLiveRefreshToken((token) => token + 1)}
          />
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2 rounded-2xl border border-gray-200 bg-white p-2 shadow-sm">
        <InventoryTabButton
          active={activeTab === "live"}
          label="Live Inventory"
          onClick={() => changeTab("live")}
        />
        <InventoryTabButton
          active={activeTab === "cart"}
          badge={cartCount}
          label="Replenishment Cart"
          onClick={() => changeTab("cart")}
        />
        {warehouseEnabled === false ? (
          <InventoryTabButton
            active={activeTab === "products"}
            label="Products"
            onClick={() => changeTab("products")}
          />
        ) : null}
        <InventoryTabButton
          active={activeTab === "setup"}
          label={warehouseEnabled === false ? "Branch Inventory Setup" : "Inventory Setup"}
          onClick={() => changeTab("setup")}
        />
        {isQuantityMode ? null : (
          <InventoryTabButton
            active={activeTab === "consumed"}
            label="Consumed"
            onClick={() => changeTab("consumed")}
          />
        )}
      </div>

      {activeTab === "setup" ? (
        warehouseEnabled === false ? (
          <WarehouseInventorySetup branchMode />
        ) : (
          <InventoryCatalogue
            branchId={selectedBranchId}
            hideHeader
            mode="readonly"
            sectionTitle="Inventory Setup"
            showBranchLimitColumns
            showLimitSummaryCards
            title="Branch Inventory"
          />
        )
      ) : activeTab === "products" ? (
        <BranchProductsTab
          branchId={selectedBranchId}
          onCartCountChange={setCartCount}
        />
      ) : activeTab === "live" ? (
        <LiveInventoryTab
          branchId={selectedBranchId}
          quantityMode={isQuantityMode}
          refreshToken={liveRefreshToken}
        />
      ) : activeTab === "cart" ? (
        <ReplenishmentCartTab
          branchId={selectedBranchId}
          warehouseEnabled={warehouseEnabled === false ? false : true}
          onCartCountChange={setCartCount}
        />
      ) : (
        <ConsumedInventoryTab branchId={selectedBranchId} />
      )}
    </div>
  );
}


const RED_CTA =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-[#C0392B] bg-[#C0392B] px-4 py-2 text-sm font-bold !text-white transition hover:border-[#A93226] hover:bg-[#A93226] disabled:!text-white disabled:opacity-60 [&_svg]:!text-white";


function LiveInventoryHeaderActions({
  branchId,
  onRefresh,
}: {
  branchId: string;
  onRefresh: () => void;
}) {
  const navigate = useNavigate();
  const [scanStatus, setScanStatus] = useState<TodayScanStatusResponse | null>(null);
  const [scanMenuOpen, setScanMenuOpen] = useState(false);
  const [startingType, setStartingType] = useState<StockScanType | null>(null);
  const [actionError, setActionError] = useState("");

  async function loadScanStatus() {
    if (!branchId) return null;
    try {
      const response = await getTodayScanStatus(branchId);
      setScanStatus(response);
      return response;
    } catch {
      return null;
    }
  }

  useEffect(() => {
    void loadScanStatus();
  }, [branchId]);

  async function openOrStartScan(scanType: StockScanType) {
    if (!branchId) return;
    setScanMenuOpen(false);
    setActionError("");
    const latestStatus = (await loadScanStatus()) ?? scanStatus;
    if (scanType === "INITIAL_LOAD" && !canInitialLoad(latestStatus)) {
      setActionError("Initial stock load is only available before branch inventory is initialized.");
      return;
    }
    const existingSessionId = existingSessionFor(scanType, latestStatus);
    if (existingSessionId) {
      navigateToScan(scanType, existingSessionId);
      return;
    }
    setStartingType(scanType);
    try {
      const response = await startStockScanSession(branchId, scanType);
      navigateToScan(scanType, response.session_id);
    } catch (caughtError) {
      setActionError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to start stock scan.",
      );
      await loadScanStatus();
    } finally {
      setStartingType(null);
    }
  }

  async function handleRefresh() {
    setActionError("");
    await loadScanStatus();
    onRefresh();
  }

  function navigateToScan(scanType: StockScanType, sessionId: string) {
    navigate(`/branch-manager/inventory/scan/${scanTypeToRoute(scanType)}?session=${sessionId}`);
  }

  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      <div className="flex flex-wrap gap-2">
        <div className="relative">
          <button
            className={RED_CTA}
            disabled={Boolean(startingType) || !branchId}
            type="button"
            onClick={() => setScanMenuOpen((open) => !open)}
          >
            <Play size={16} />
            {startingType ? "Starting..." : "Start Scan"}
            <ChevronDown size={16} />
          </button>
          {scanMenuOpen ? (
            <div className="absolute right-0 z-20 mt-2 w-64 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl">
              {canInitialLoad(scanStatus) ? (
                <ScanMenuItem
                  detail={scanMenuDetail("INITIAL_LOAD")}
                  label={scanMenuLabel("INITIAL_LOAD", scanStatus)}
                  onClick={() => openOrStartScan("INITIAL_LOAD")}
                />
              ) : null}
              <ScanMenuItem
                detail={scanMenuDetail("OPENING")}
                label={scanMenuLabel("OPENING", scanStatus)}
                onClick={() => openOrStartScan("OPENING")}
              />
              <ScanMenuItem
                detail={scanMenuDetail("STOCK_ADD")}
                label={scanMenuLabel("STOCK_ADD", scanStatus)}
                onClick={() => openOrStartScan("STOCK_ADD")}
              />
              <ScanMenuItem
                detail={scanMenuDetail("QUICK_AUDIT")}
                label={scanMenuLabel("QUICK_AUDIT", scanStatus)}
                onClick={() => openOrStartScan("QUICK_AUDIT")}
              />
              <ScanMenuItem
                detail={scanMenuDetail("CLOSING")}
                label={scanMenuLabel("CLOSING", scanStatus)}
                onClick={() => openOrStartScan("CLOSING")}
              />
            </div>
          ) : null}
        </div>
        <button
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
          type="button"
          onClick={handleRefresh}
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>
      {actionError ? (
        <p className="max-w-sm text-right text-xs font-semibold text-red-700">
          {actionError}
        </p>
      ) : null}
    </div>
  );
}


function ScanMenuItem({
  detail,
  label,
  onClick,
}: {
  detail: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className="block w-full px-4 py-3 text-left transition hover:bg-gray-50"
      type="button"
      onClick={onClick}
    >
      <span className="block text-sm font-extrabold text-gray-950">{label}</span>
      <span className="mt-0.5 block text-xs font-semibold text-gray-500">{detail}</span>
    </button>
  );
}


function tabFromQuery(value: string | null): InventoryTab {
  if (value === "setup" || value === "cart" || value === "consumed" || value === "products") return value;
  return "live";
}


function scanMenuLabel(
  scanType: StockScanType,
  status: TodayScanStatusResponse | null,
) {
  const existing = scanMenuExistingSession(scanType, status);
  if (existing?.inProgress) return `Continue ${formatScanType(scanType)} Scan`;
  if (existing?.completed) return `View ${formatScanType(scanType)} Scan`;
  return `Start ${formatScanType(scanType)} Scan`;
}


function scanMenuDetail(scanType: StockScanType) {
  if (scanType === "INITIAL_LOAD") return "Use when setting up branch inventory for the first time";
  if (scanType === "OPENING") return "Mandatory daily stock count at opening";
  if (scanType === "STOCK_ADD") return "Scan newly received stock into branch inventory";
  if (scanType === "QUICK" || scanType === "QUICK_AUDIT") return "Optional stock verification anytime";
  return "Mandatory end-of-day stock count and usage calculation";
}


function scanMenuExistingSession(
  scanType: StockScanType,
  status: TodayScanStatusResponse | null,
) {
  if (scanType === "INITIAL_LOAD") {
    return {
      completed: Boolean(status?.initial_load_scan?.completed),
      inProgress: Boolean(status?.initial_load_scan?.in_progress),
      sessionId: status?.initial_load_scan?.session_id ?? null,
    };
  }
  if (scanType === "OPENING") {
    return {
      completed: Boolean(status?.opening_scan.completed),
      inProgress: Boolean(status?.opening_scan.in_progress),
      sessionId: status?.opening_scan.session_id ?? null,
    };
  }
  if (scanType === "CLOSING") {
    return {
      completed: Boolean(status?.closing_scan.completed),
      inProgress: Boolean(status?.closing_scan.in_progress),
      sessionId: status?.closing_scan.session_id ?? null,
    };
  }
  if (scanType === "STOCK_ADD") {
    return {
      completed: false,
      inProgress: Boolean(status?.stock_adds?.in_progress),
      sessionId: status?.stock_adds?.session_id ?? null,
    };
  }
  return {
    completed: false,
    inProgress: Boolean(status?.quick_scans.in_progress),
    sessionId: status?.quick_scans.session_id ?? null,
  };
}


function existingSessionFor(
  scanType: StockScanType,
  status: TodayScanStatusResponse | null,
) {
  return scanMenuExistingSession(scanType, status)?.sessionId ?? null;
}


function canInitialLoad(status: TodayScanStatusResponse | null) {
  return status?.can_initial_load === true;
}


function formatScanType(scanType: StockScanType) {
  if (scanType === "INITIAL_LOAD") return "Initial Stock Load";
  if (scanType === "OPENING") return "Opening";
  if (scanType === "STOCK_ADD") return "Stock Add";
  if (scanType === "QUICK" || scanType === "QUICK_AUDIT") return "Quick Audit";
  return "Closing";
}


function scanTypeToRoute(scanType: StockScanType) {
  if (scanType === "INITIAL_LOAD") return "initial-load";
  if (scanType === "STOCK_ADD") return "stock-add";
  if (scanType === "QUICK" || scanType === "QUICK_AUDIT") return "quick-audit";
  return scanType.toLowerCase();
}


function InventoryTabButton({
  active,
  badge = 0,
  label,
  onClick,
}: {
  active: boolean;
  badge?: number;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={[
        "rounded-xl px-4 py-2 text-sm font-extrabold transition",
        active
          ? "bg-[#C0392B] text-white shadow-sm"
          : "border border-gray-200 bg-white text-gray-600 hover:border-[#E8B96A]/70 hover:bg-[#E8B96A]/10 hover:text-[#3D0F0F]",
      ].join(" ")}
      type="button"
      onClick={onClick}
    >
      <span className="inline-flex items-center gap-2">
        {label}
        {badge > 0 ? (
          <span
            className={[
              "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-black",
              active ? "bg-white text-[#C0392B]" : "bg-[#C0392B] text-white",
            ].join(" ")}
          >
            {badge}
          </span>
        ) : null}
      </span>
    </button>
  );
}
