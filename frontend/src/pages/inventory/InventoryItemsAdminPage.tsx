import {
  Activity,
  AlertTriangle,
  Barcode,
  Camera,
  ChevronRight,
  CheckCircle2,
  ClipboardList,
  Copy,
  GitBranch,
  Keyboard,
  History,
  LayoutGrid,
  Lock,
  Package,
  PackageOpen,
  RefreshCw,
  ScanLine,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBasket,
  ShoppingCart,
  StopCircle,
  Warehouse,
  X,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import { listBranches } from "../../services/branchService";
import { formatBerlinDate, formatBerlinDateTime } from "../../utils/dateTime";
import {
  cancelWarehouseQuickScanSession,
  confirmWarehouseQuickScanMissing,
  getAvailableItemUnits,
  getWarehouseQuickScanSummary,
  getWarehouseLiveInventory,
  getWarehouseMovedOutUnits,
  scanWarehouseQuickScanBarcode,
  startWarehouseQuickScanSession,
} from "../../services/inventoryService";
import type { BranchListItem } from "../../types/branch";
import type {
  InventoryUnitRecord,
  InventoryUnitStatus,
  WarehouseLiveInventoryItem,
  WarehouseLiveInventoryResponse,
  WarehouseLiveStockStatus,
  WarehouseMovedOutUnit,
  WarehouseMovedOutUnitsResponse,
  WarehouseQuickScanConfirmResponse,
  WarehouseQuickScanMissingReason,
  WarehouseQuickScanResult,
  WarehouseQuickScanSession,
  WarehouseQuickScanStatus,
  WarehouseQuickScanSummary,
} from "../../types/inventory";
import { SharedBranchInventoryMonitor } from "../operations-manager/InventoryPage";
import ComingNextVersion from "../../components/ComingNextVersion";
import {
  type AppSettings,
  NEXT_VERSION_LABEL,
  getAppSettings,
  isWarehouseLocked,
} from "../../services/appSettingsService";
import InventoryCatalogue from "./InventoryCatalogue";
import WarehouseInventorySetup from "./WarehouseInventorySetup";
import WarehouseProcurementCart from "./WarehouseProcurementCart";


type InventoryView =
  | "landing"
  | "branch-live"
  | "branch-setup"
  | "warehouse-live"
  | "warehouse-master-products"
  | "warehouse-master-vendors"
  | "warehouse-master-prices"
  | "warehouse-master-history"
  | "warehouse-procurement";

type WarehouseStockRow = WarehouseLiveInventoryItem;

type WarehouseLivePane = "available" | "moved-out";

const PAGE_BG = "#F8F9FA";
const CARD_BG = "#FFFFFF";
const BORDER = "rgba(0,0,0,0.08)";
const BORDER_SOFT = "rgba(0,0,0,0.06)";
const TEXT = "#111827";
const MUTED = "#6B7280";
const IBC_RED = "#C0392B";
const GREEN = "#27AE60";
const AMBER = "#F39C12";
const BLUE = "#2980B9";


export default function InventoryItemsAdminPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const basePath = location.pathname.startsWith("/admin")
    ? "/admin/inventory"
    : "/super-admin/inventory";
  const query = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const view = resolveInventoryView(query);
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const warehouseLocked = isWarehouseLocked(appSettings);

  useEffect(() => {
    let active = true;
    getAppSettings()
      .then((settings) => {
        if (active) setAppSettings(settings);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  function navigateTo(nextQuery: string) {
    navigate(`${basePath}?${nextQuery}`);
  }

  return (
    <SuperAdminLayout
      contentClassName="min-h-[calc(100vh-73px)] px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
      title="Inventory"
      subtitle={warehouseLocked ? "Manage branch stock" : "Manage branch stock and warehouse procurement"}
    >
      <div style={{ background: PAGE_BG }} className="-m-4 min-h-[calc(100vh-73px)] p-4 sm:-m-6 sm:p-6 lg:-m-8 lg:p-8">
        {view === "landing" ? (
          <InventoryLandingPage
            navigateTo={navigateTo}
            warehouseLocked={warehouseLocked}
          />
        ) : warehouseLocked && view.startsWith("warehouse") ? (
          // Opened by link or bookmark while warehouse mode is off.
          <ComingNextVersion message="Warehouse stock and procurement are switched off in this release. Branches order directly from their vendors." />
        ) : (
          <InventoryFunctionalView
            basePath={basePath}
            view={view}
          />
        )}
      </div>
    </SuperAdminLayout>
  );
}


function InventoryLandingPage({
  navigateTo,
  warehouseLocked,
}: {
  navigateTo: (query: string) => void;
  warehouseLocked: boolean;
}) {
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <InventoryAnimationStyle />
      <header>
        <h1 className="text-[28px] font-extrabold leading-tight tracking-normal" style={{ color: TEXT }}>
          Inventory
        </h1>
        <p className="mt-1 text-sm font-medium" style={{ color: MUTED }}>
          {warehouseLocked ? "Manage branch stock" : "Manage branch stock and warehouse procurement"}
        </p>
      </header>

      <section className="grid gap-5 lg:grid-cols-3">
        <InventorySectionCard
          animationDelayMs={0}
          icon={GitBranch}
          iconBg="rgba(192,57,43,0.1)"
          iconColor={IBC_RED}
          subtitle="Stock monitoring and branch setup"
          title="Branch"
        >
          <InventoryMenuRow
            icon={Activity}
            iconColor={GREEN}
            subtitle="Monitor current stock levels"
            title="Branch Live Inventory"
            onClick={() => navigateTo("area=branch&view=live")}
          />
          <InventoryMenuRow
            icon={Settings}
            iconColor={BLUE}
            subtitle="Configure items and stock limits"
            title="Branch Inventory Setup"
            onClick={() => navigateTo("area=branch&view=setup")}
          />
        </InventorySectionCard>

        <InventorySectionCard
          animationDelayMs={80}
          icon={Warehouse}
          iconBg="rgba(243,156,18,0.1)"
          iconColor={AMBER}
          locked={warehouseLocked}
          subtitle="Central stock and procurement management"
          title="Warehouse"
        >
          <InventoryMenuRow
            disabled={warehouseLocked}
            icon={ScanLine}
            iconColor={GREEN}
            subtitle="View central stock levels"
            title="Warehouse Live Inventory"
            onClick={() => navigateTo("area=warehouse&view=live")}
          />
          <InventoryMenuRow
            disabled={warehouseLocked}
            icon={ClipboardList}
            iconColor={BLUE}
            subtitle="Master inventory and procurement"
            title="Warehouse Inventory Setup"
            onClick={() => navigateTo("area=warehouse&view=setup&setup=master&masterTab=products")}
          />
        </InventorySectionCard>

        <InventorySectionCard
          animationDelayMs={160}
          icon={ShoppingCart}
          iconBg="rgba(243,156,18,0.1)"
          iconColor={AMBER}
          locked={warehouseLocked}
          subtitle="Product catalogue for warehouse ordering"
          title="Procurement"
        >
          <InventoryMenuRow
            disabled={warehouseLocked}
            icon={LayoutGrid}
            iconColor={AMBER}
            subtitle="Browse and order from vendor catalogue"
            title="Product Catalogue"
            onClick={() => navigateTo("area=warehouse&view=setup&setup=procurement&procurementTab=catalogue")}
          />
          <InventoryMenuRow
            disabled={warehouseLocked}
            icon={ShoppingBasket}
            iconColor={AMBER}
            subtitle="Review selected products grouped by vendor"
            title="Cart by Vendor"
            onClick={() => navigateTo("area=warehouse&view=setup&setup=procurement&procurementTab=cart")}
          />
        </InventorySectionCard>
      </section>
    </div>
  );
}


function InventorySectionCard({
  animationDelayMs,
  children,
  icon: Icon,
  iconBg,
  iconColor,
  locked = false,
  subtitle,
  title,
}: {
  animationDelayMs: number;
  children: ReactNode;
  icon: LucideIcon;
  iconBg: string;
  iconColor: string;
  /** Part of warehouse mode, which comes in the next version: shown but not usable. */
  locked?: boolean;
  subtitle: string;
  title: string;
}) {
  return (
    <article
      aria-disabled={locked || undefined}
      className={[
        "inventory-card-in rounded-[20px] border p-7 transition duration-150",
        locked ? "" : "hover:shadow-lg",
      ].join(" ")}
      style={{
        animationDelay: `${animationDelayMs}ms`,
        background: locked ? "#FBFBFC" : CARD_BG,
        borderColor: BORDER,
      }}
      onMouseEnter={(event) => {
        if (!locked) event.currentTarget.style.borderColor = "rgba(192,57,43,0.2)";
      }}
      onMouseLeave={(event) => {
        event.currentTarget.style.borderColor = BORDER;
      }}
    >
      <div className="flex items-start gap-3">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
          style={{ background: locked ? "rgba(0,0,0,0.04)" : iconBg, color: locked ? MUTED : iconColor }}
        >
          <Icon size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-extrabold tracking-normal" style={{ color: locked ? MUTED : TEXT }}>{title}</h2>
            {locked ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#E8B96A]/60 bg-[#E8B96A]/15 px-2 py-0.5 text-[11px] font-extrabold text-[#8A5A12]">
                <Lock size={11} aria-hidden />
                {NEXT_VERSION_LABEL}
              </span>
            ) : null}
          </div>
          <p className="mt-1 truncate text-[13px] font-medium" style={{ color: MUTED }}>
            {subtitle}
          </p>
        </div>
      </div>

      <div className="mt-5 h-px w-full" style={{ background: BORDER_SOFT }} />
      <div className="mt-1">{children}</div>
    </article>
  );
}


function InventoryMenuRow({
  active = false,
  disabled = false,
  icon: Icon,
  iconColor,
  subtitle,
  title,
  onClick,
}: {
  active?: boolean;
  disabled?: boolean;
  icon: LucideIcon;
  iconColor: string;
  subtitle: string;
  title: string;
  onClick: () => void;
}) {
  if (disabled) {
    return (
      <div
        aria-disabled
        className="flex w-full cursor-not-allowed items-center gap-3 rounded-[10px] px-2 py-3.5 text-left opacity-60"
        title="Coming in the next version"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ color: MUTED }}>
          <Icon size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-extrabold" style={{ color: MUTED }}>{title}</span>
          <span className="mt-0.5 block truncate text-xs font-medium" style={{ color: MUTED }}>
            {subtitle}
          </span>
        </span>
        <Lock className="shrink-0" color={MUTED} size={15} aria-label="Locked" />
      </div>
    );
  }
  return (
    <button
      className="group flex w-full items-center gap-3 rounded-[10px] px-2 py-3.5 text-left transition duration-150"
      style={{ background: active ? "rgba(192,57,43,0.03)" : "transparent" }}
      type="button"
      onClick={onClick}
      onMouseEnter={(event) => {
        event.currentTarget.style.background = active ? "rgba(192,57,43,0.03)" : "rgba(0,0,0,0.02)";
      }}
      onMouseLeave={(event) => {
        event.currentTarget.style.background = active ? "rgba(192,57,43,0.03)" : "transparent";
      }}
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ color: iconColor }}>
        <Icon size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-extrabold" style={{ color: TEXT }}>{title}</span>
        <span className="mt-0.5 block truncate text-xs font-medium" style={{ color: MUTED }}>
          {subtitle}
        </span>
      </span>
      {active ? <span className="h-1 w-1 rounded-full" style={{ background: IBC_RED }} /> : null}
      <ChevronRight
        className="shrink-0 transition duration-150"
        color={MUTED}
        size={18}
      />
    </button>
  );
}


function InventoryFunctionalView({
  basePath,
  view,
}: {
  basePath: string;
  view: InventoryView;
}) {
  const navigate = useNavigate();
  const meta = functionalViewMeta(view);
  const isProcurement = view === "warehouse-procurement";

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {!isProcurement && (
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <button
              className="inline-flex items-center gap-1 text-sm font-extrabold transition hover:text-[#C0392B]"
              style={{ color: MUTED }}
              type="button"
              onClick={() => navigate(basePath)}
            >
              <ChevronRight className="rotate-180" size={16} />
              Inventory
            </button>
            <h1 className="mt-2 text-[28px] font-extrabold leading-tight tracking-normal" style={{ color: TEXT }}>
              {meta.title}
            </h1>
            <p className="mt-1 text-sm font-medium" style={{ color: MUTED }}>
              {meta.subtitle}
            </p>
          </div>
        </header>
      )}
      {renderInventoryView(view, basePath)}
    </div>
  );
}


function renderInventoryView(view: InventoryView, basePath: string) {
  if (view === "branch-live") return <BranchLiveInventorySection />;
  if (view === "branch-setup") return <BranchInventorySetupSection />;
  if (view === "warehouse-live") return <WarehouseLiveInventorySection />;
  if (view === "warehouse-procurement") return <WarehouseProcurementCart basePath={basePath} />;
  if (view === "warehouse-master-vendors") return <WarehouseInventorySetup initialTab="vendors" />;
  if (view === "warehouse-master-prices") return <WarehouseInventorySetup initialTab="prices" />;
  if (view === "warehouse-master-history") return <WarehouseInventorySetup initialTab="history" />;
  return <WarehouseInventorySetup initialTab="products" />;
}


function functionalViewMeta(view: InventoryView) {
  if (view === "branch-live") {
    return {
      title: "Branch Live Inventory",
      subtitle: "Monitor current stock levels",
    };
  }
  if (view === "branch-setup") {
    return {
      title: "Branch Inventory Setup",
      subtitle: "Configure items and stock limits",
    };
  }
  if (view === "warehouse-live") {
    return {
      title: "Warehouse Live Inventory",
      subtitle: "View central stock levels",
    };
  }
  if (view === "warehouse-procurement") {
    return {
      title: "Procurement Products",
      subtitle: "Browse and order from vendor catalogue",
    };
  }
  return {
    title: "Warehouse Master Inventory",
    subtitle: "Products, vendors and pricing",
  };
}


function resolveInventoryView(query: URLSearchParams): InventoryView {
  const area = query.get("area");
  const view = query.get("view");
  const setup = query.get("setup");
  const masterTab = query.get("masterTab");

  if (area === "branch" && view === "live") return "branch-live";
  if (area === "branch" && view === "setup") return "branch-setup";
  if (area === "warehouse" && view === "live") return "warehouse-live";
  if (area === "warehouse" && view === "setup" && setup === "procurement") {
    return "warehouse-procurement";
  }
  if (area === "warehouse" && view === "setup" && setup === "master") {
    if (masterTab === "vendors") return "warehouse-master-vendors";
    if (masterTab === "prices") return "warehouse-master-prices";
    if (masterTab === "history") return "warehouse-master-history";
    return "warehouse-master-products";
  }
  return "landing";
}


function BranchInventorySetupSection() {
  return (
    <section className="space-y-5">
      <InventoryCatalogue
        hideHeader
        mode="admin"
        title="Branch Inventory Setup"
        subtitle="Configure products, pack sizes, prices, and branch stock rules."
      />
    </section>
  );
}


function BranchLiveInventorySection() {
  return (
    <SharedBranchInventoryMonitor
      emptyMessage="Branch inventory records will appear here as branches are configured."
      emptyTitle="No branches available"
      headerEyebrow="Branch Live Inventory"
      headerSubtitle="Monitor current stock levels"
      headerTitle="Branch Live Inventory"
    />
  );
}


function WarehouseLiveInventorySection() {
  const [rows, setRows] = useState<WarehouseStockRow[]>([]);
  const [summary, setSummary] = useState<WarehouseLiveInventoryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [selectedRow, setSelectedRow] = useState<WarehouseStockRow | null>(null);
  const [activePane, setActivePane] = useState<WarehouseLivePane>("available");
  const [isQuickScanOpen, setIsQuickScanOpen] = useState(false);

  useEffect(() => {
    void loadWarehouseStock();
  }, []);

  async function loadWarehouseStock() {
    setIsLoading(true);
    setError("");
    try {
      const response = await getWarehouseLiveInventory();
      setSummary(response);
      setRows(response.items);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load warehouse live inventory.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  const filteredRows = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    if (!normalizedSearch) return rows;
    return rows.filter((row) =>
      [
        row.product_name,
        row.display_name,
        row.product_code ?? "",
        row.category ?? "",
        row.pack_type,
        row.quantity_per_pack,
        row.quantity_unit,
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalizedSearch),
    );
  }, [rows, search]);

  const totalProducts = summary?.total ?? rows.length;
  const inStockProducts =
    summary?.in_stock_count ??
    rows.filter((row) => Number(row.current_stock_quantity ?? row.current_stock) > 0).length;
  const noStockProducts =
    summary?.no_stock_count ?? rows.filter((row) => row.stock_status === "NO_STOCK").length;
  const reorderNeeded =
    summary?.reorder_needed_count ?? rows.filter((row) => row.stock_status === "REORDER_NEEDED").length;
  const belowMin =
    summary?.below_min_count ?? rows.filter((row) => row.stock_status === "BELOW_MIN").length;
  const limitsMissing =
    summary?.limits_missing_count ?? rows.filter((row) => row.stock_status === "LIMITS_MISSING").length;

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#C0392B]/10 text-[#C0392B]">
              <ScanLine size={24} />
            </span>
            <div>
              <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#E8B96A]">
                Warehouse Live Inventory
              </p>
              <h2 className="mt-2 text-2xl font-extrabold text-gray-950">
                Warehouse Stock
              </h2>
              <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-gray-600">
                Live Inventory includes all warehouse products, including items not yet received.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#C0392B] bg-[#C0392B] px-4 text-sm font-black text-white shadow-[0_4px_14px_rgba(192,57,43,0.2)] transition hover:bg-[#A93226]"
              type="button"
              onClick={() => setIsQuickScanOpen(true)}
            >
              <ScanLine size={16} />
              Quick Scan
            </button>
            <button
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 transition hover:bg-gray-50 disabled:opacity-60"
              disabled={isLoading}
              type="button"
              onClick={() => void loadWarehouseStock()}
            >
              <RefreshCw className={isLoading ? "animate-spin" : ""} size={16} />
              Refresh
            </button>
          </div>
        </div>
      </div>

      <div className="inline-flex rounded-2xl border border-gray-200 bg-white p-1 shadow-sm">
        {[
          { id: "available" as const, label: "Available in Warehouse" },
          { id: "moved-out" as const, label: "Moved Out / Traceability" },
        ].map((pane) => (
          <button
            className={[
              "rounded-xl px-4 py-2 text-sm font-extrabold transition",
              activePane === pane.id
                ? "bg-[#C0392B] text-white shadow-sm"
                : "text-gray-600 hover:bg-gray-50 hover:text-gray-950",
            ].join(" ")}
            key={pane.id}
            type="button"
            onClick={() => setActivePane(pane.id)}
          >
            {pane.label}
          </button>
        ))}
      </div>

      {activePane === "available" ? (
        <>
      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
        <WarehouseStockSummary label="Total Products" value={totalProducts} />
        <WarehouseStockSummary label="In Stock" value={inStockProducts} />
        <WarehouseStockSummary label="No Stock" tone="red" value={noStockProducts} />
        <WarehouseStockSummary label="Reorder Needed" tone="amber" value={reorderNeeded} />
        <WarehouseStockSummary label="Below Min" tone="red" value={belowMin} />
        <WarehouseStockSummary label="Limits Missing" tone="muted" value={limitsMissing} />
      </div>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}

      <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-100 p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-lg font-extrabold text-gray-950">Current Warehouse Stock</h3>
              <p className="mt-1 text-sm font-semibold text-gray-500">
                All active warehouse products are shown, including zero-stock products.
              </p>
            </div>
            <label className="relative md:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={17} />
              <input
                className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-3 text-sm font-semibold text-gray-800 outline-none transition focus:border-[#E8B96A] focus:bg-white"
                placeholder="Search warehouse stock"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[1120px] divide-y divide-gray-200 text-left">
            <thead className="bg-gray-50">
              <tr>
                {[
                  "Item",
                  "Current Stock",
                  "Min Stock",
                  "Reorder Point",
                  "Max Stock",
                  "Status",
                  "Latest Received",
                ].map((column) => (
                  <th className="px-4 py-3 text-xs font-black uppercase tracking-[0.12em] text-gray-500" key={column}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                <tr>
                  <td className="px-4 py-10 text-center text-sm font-bold text-gray-500" colSpan={7}>
                    Loading warehouse stock...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td className="px-4 py-12 text-center text-sm font-bold text-gray-500" colSpan={7}>
                    No warehouse products found.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr
                    className="cursor-pointer transition hover:bg-[#FFF8EB]"
                    key={row.warehouse_product_id}
                    tabIndex={0}
                    onClick={() => setSelectedRow(row)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedRow(row);
                      }
                    }}
                  >
                    <td className="px-4 py-4 align-top">
                      <p className="font-black text-gray-950">{row.display_name || row.product_name}</p>
                      <p className="mt-1 text-xs font-semibold text-gray-500">
                        {row.pack_type} · {formatPackSize(row.quantity_per_pack, row.quantity_unit)}
                      </p>
                      <p className="mt-1 text-xs font-semibold text-gray-400">
                        {row.category || "Uncategorised warehouse product"}
                      </p>
                    </td>
                    <td className="px-4 py-4 align-top text-sm font-black text-gray-950">
                      <span>
                        {formatNumber(Number(row.current_stock_quantity ?? row.current_stock))}{" "}
                        {row.stock_unit ?? row.quantity_unit}
                      </span>
                      <div className="mt-2 h-2 w-44 rounded-full bg-gray-200">
                        <div
                          className="h-2 rounded-full bg-emerald-500"
                          style={{
                            width: `${warehouseStockProgressWidth(row)}%`,
                          }}
                        />
                      </div>
                      <p className="mt-1 text-xs font-semibold text-gray-500">
                        {(row.available_packs_count ?? row.available_packs)} available packs
                      </p>
                    </td>
                    <td className="px-4 py-4 align-top text-sm font-semibold text-gray-700">
                      {formatWarehouseLimit(row.min_stock, row.stock_unit ?? row.quantity_unit)}
                    </td>
                    <td className="px-4 py-4 align-top text-sm font-semibold text-gray-700">
                      {formatWarehouseLimit(row.reorder_point, row.stock_unit ?? row.quantity_unit)}
                    </td>
                    <td className="px-4 py-4 align-top text-sm font-semibold text-gray-700">
                      {formatWarehouseLimit(row.max_stock, row.stock_unit ?? row.quantity_unit)}
                    </td>
                    <td className="px-4 py-4 align-top">
                      <WarehouseStockStatusBadge status={row.stock_status} />
                    </td>
                    <td className="px-4 py-4 align-top text-sm font-semibold text-gray-700">
                      <span>{row.latest_received_at ? formatDateTime(row.latest_received_at) : "Never scanned"}</span>
                      {row.latest_received_at ? (
                        <p className="mt-1 text-xs font-semibold text-gray-500">Received in warehouse</p>
                      ) : null}
                      <p className="mt-1 text-xs font-black text-[#C0392B]">View units</p>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {selectedRow ? (
        <WarehouseUnitTraceDrawer
          row={selectedRow}
          onClose={() => setSelectedRow(null)}
        />
      ) : null}
        </>
      ) : (
        <WarehouseMovedOutTraceabilityPane />
      )}
      {isQuickScanOpen ? (
        <WarehouseQuickScanDrawer
          onClose={() => setIsQuickScanOpen(false)}
          onCompleted={() => void loadWarehouseStock()}
        />
      ) : null}
    </section>
  );
}


const QUICK_SCAN_REASON_OPTIONS: Array<{ value: WarehouseQuickScanMissingReason; label: string }> = [
  { value: "CONSUMED", label: "Consumed / Used" },
  { value: "MISSING", label: "Missing" },
  { value: "DAMAGED", label: "Damaged" },
  { value: "COUNT_CORRECTION", label: "Count Correction" },
  { value: "OTHER", label: "Other" },
];


function WarehouseQuickScanDrawer({
  onClose,
  onCompleted,
}: {
  onClose: () => void;
  onCompleted: () => void;
}) {
  const [session, setSession] = useState<WarehouseQuickScanSession | null>(null);
  const [summary, setSummary] = useState<WarehouseQuickScanSummary | null>(null);
  const [lastResult, setLastResult] = useState<WarehouseQuickScanResult | null>(null);
  const [completeResult, setCompleteResult] = useState<WarehouseQuickScanConfirmResponse | null>(null);
  const [manualBarcode, setManualBarcode] = useState("");
  const [reason, setReason] = useState<WarehouseQuickScanMissingReason | "">("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [isStarting, setIsStarting] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  const activeSessionId = session?.session_id;
  const isClosed = session?.status === "COMPLETED" || session?.status === "CANCELLED" || Boolean(completeResult);
  const missingCount = summary?.missing_units_count ?? 0;
  const canConfirm = !isClosed && summary && !isConfirming && (missingCount === 0 || Boolean(reason));

  async function refreshSummary(sessionId: string) {
    const nextSummary = await getWarehouseQuickScanSummary(sessionId);
    setSummary(nextSummary);
  }

  async function startCount() {
    setIsStarting(true);
    setError("");
    setCompleteResult(null);
    try {
      const nextSession = await startWarehouseQuickScanSession();
      setSession(nextSession);
      await refreshSummary(nextSession.session_id);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unable to start warehouse quick scan.");
    } finally {
      setIsStarting(false);
    }
  }

  async function submitBarcode(rawBarcode: string) {
    if (!activeSessionId || isClosed) return;
    const barcode = rawBarcode.trim();
    if (!barcode) {
      setError("Enter or scan a barcode.");
      return;
    }
    setIsScanning(true);
    setError("");
    try {
      const result = await scanWarehouseQuickScanBarcode(activeSessionId, barcode);
      setLastResult(result);
      setManualBarcode("");
      await refreshSummary(activeSessionId);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unable to record barcode.");
    } finally {
      setIsScanning(false);
    }
  }

  async function confirmMissing() {
    if (!activeSessionId || !canConfirm) return;
    setIsConfirming(true);
    setError("");
    try {
      const result = await confirmWarehouseQuickScanMissing(activeSessionId, {
        reason: missingCount > 0 ? reason || null : null,
        note: note.trim() || null,
      });
      setCompleteResult(result);
      setSession((current) => current ? { ...current, status: "COMPLETED" } : current);
      setScannerOpen(false);
      onCompleted();
      await refreshSummary(activeSessionId);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unable to complete warehouse quick scan.");
    } finally {
      setIsConfirming(false);
    }
  }

  async function cancelCount() {
    if (!activeSessionId || isClosed) {
      onClose();
      return;
    }
    const shouldCancel = window.confirm("Cancel this stock count? No stock changes will be made.");
    if (!shouldCancel) return;
    setError("");
    try {
      await cancelWarehouseQuickScanSession(activeSessionId);
      onClose();
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unable to cancel warehouse quick scan.");
    }
  }

  return (
    <div className="fixed inset-0 z-[100] bg-black/35" onClick={() => void cancelCount()}>
      <aside
        className="ml-auto flex h-full w-full max-w-[960px] flex-col bg-[#F8F9FA] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-gray-200 bg-white px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#C0392B]">
                Warehouse Quick Scan
              </p>
              <h2 className="mt-1 text-2xl font-extrabold text-gray-950">Quick Stock Count</h2>
              <p className="mt-1 text-sm font-semibold text-gray-600">
                Scan physical unit labels to verify warehouse stock.
              </p>
            </div>
            <button
              aria-label="Close warehouse quick scan"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 transition hover:bg-gray-50 hover:text-gray-900"
              type="button"
              onClick={cancelCount}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {error ? (
            <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
              {error}
            </div>
          ) : null}

          {!session ? (
            <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#C0392B]/10 text-[#C0392B]">
                  <ScanLine size={22} />
                </span>
                <div>
                  <h3 className="text-lg font-extrabold text-gray-950">Start / Active Count</h3>
                  <p className="mt-1 max-w-2xl text-sm font-semibold leading-6 text-gray-600">
                    Quick Scan compares currently available warehouse unit labels with the labels physically scanned.
                  </p>
                </div>
              </div>
              <button
                className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-5 text-sm font-black text-white shadow-[0_4px_14px_rgba(192,57,43,0.2)] transition hover:bg-[#A93226] disabled:opacity-60"
                disabled={isStarting}
                type="button"
                onClick={() => void startCount()}
              >
                <ScanLine size={17} />
                {isStarting ? "Starting..." : "Start New Count"}
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-4">
                <WarehouseQuickScanStat label="Expected units" value={summary?.expected_units_count ?? session.expected_units_count} />
                <WarehouseQuickScanStat label="Scanned units" tone="green" value={summary?.matched_units_count ?? 0} />
                <WarehouseQuickScanStat label="Missing units" tone={missingCount > 0 ? "red" : "green"} value={missingCount} />
                <WarehouseQuickScanStat label="Unknown scans" tone={summary?.unknown_scans_count ? "red" : "muted"} value={summary?.unknown_scans_count ?? 0} />
              </div>

              {completeResult ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-800">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 shrink-0" size={24} />
                    <div>
                      <h3 className="text-lg font-extrabold">Stock count completed</h3>
                      <p className="mt-1 text-sm font-bold">{completeResult.message}</p>
                      <p className="mt-2 text-sm font-semibold">
                        {completeResult.changed_units_count} unit(s) changed. Warehouse Live Inventory has been refreshed.
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              {!isClosed ? (
                <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
                  <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <h3 className="text-lg font-extrabold text-gray-950">Scanner</h3>
                        <p className="mt-1 text-sm font-semibold text-gray-500">
                          Scan or enter existing warehouse unit labels only.
                        </p>
                      </div>
                      <button
                        className="inline-flex w-fit items-center gap-2 rounded-xl border SKIP transition hover:bg-[#C0392B]/5"
                        type="button"
                        onClick={() => setScannerOpen((value) => !value)}
                      >
                        <Camera size={16} />
                        {scannerOpen ? "Hide Camera" : "Open Camera"}
                      </button>
                    </div>

                    {scannerOpen ? (
                      <WarehouseQuickScanCamera
                        disabled={isScanning || isClosed}
                        onScan={(barcode) => submitBarcode(barcode)}
                      />
                    ) : null}

                    <form
                      className="mt-4 flex flex-col gap-2 sm:flex-row"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void submitBarcode(manualBarcode);
                      }}
                    >
                      <label className="relative flex-1">
                        <Barcode className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={17} />
                        <input
                          className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-3 font-mono text-sm font-bold text-gray-900 outline-none transition focus:border-[#E8B96A] focus:bg-white"
                          placeholder="IBC000005-0001"
                          value={manualBarcode}
                          onChange={(event) => setManualBarcode(event.target.value)}
                        />
                      </label>
                      <button
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-5 text-sm font-black text-white transition hover:bg-[#A93226] disabled:opacity-60"
                        disabled={isScanning || !manualBarcode.trim()}
                        type="submit"
                      >
                        <Keyboard size={16} />
                        {isScanning ? "Checking..." : "Add Scan"}
                      </button>
                    </form>

                    {lastResult ? <WarehouseQuickScanFeedback result={lastResult} /> : null}
                  </div>

                  <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                    <h3 className="text-lg font-extrabold text-gray-950">Recent Scans</h3>
                    <div className="mt-4 space-y-2">
                      {(summary?.recent_scans ?? []).length === 0 ? (
                        <p className="rounded-xl bg-gray-50 px-3 py-4 text-sm font-bold text-gray-500">
                          No scans yet.
                        </p>
                      ) : (
                        summary?.recent_scans.slice(0, 8).map((scan) => (
                          <div className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-2" key={scan.id}>
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-mono text-sm font-black text-gray-900">{scan.barcode}</p>
                              <WarehouseQuickScanStatusBadge status={scan.scan_status} />
                            </div>
                            <p className="mt-1 truncate text-xs font-semibold text-gray-500">
                              {scan.product_name || scan.message || "No product"}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ) : null}

              <WarehouseQuickScanProductSummaryList summary={summary} />

              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <h3 className="text-lg font-extrabold text-gray-950">Review Missing</h3>
                {missingCount > 0 ? (
                  <div className="mt-3 space-y-4">
                    <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-800">
                      <div className="flex gap-2">
                        <AlertTriangle className="mt-0.5 shrink-0" size={18} />
                        <span>This will remove {missingCount} missing unit(s) from available warehouse stock.</span>
                      </div>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <label className="block">
                        <span className="text-sm font-extrabold text-gray-800">Mark missing units as</span>
                        <select
                          className="mt-1 h-11 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm font-bold text-gray-800 outline-none focus:border-[#E8B96A] focus:bg-white"
                          value={reason}
                          onChange={(event) => setReason(event.target.value as WarehouseQuickScanMissingReason | "")}
                        >
                          <option value="">Select reason</option>
                          {QUICK_SCAN_REASON_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-sm font-extrabold text-gray-800">Reason / note</span>
                        <textarea
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-800 outline-none focus:border-[#E8B96A] focus:bg-white"
                          placeholder="Physical stock count missing during morning count"
                          value={note}
                          onChange={(event) => setNote(event.target.value)}
                        />
                      </label>
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">
                    All expected warehouse units were scanned. No stock change needed.
                  </p>
                )}

                {!completeResult ? (
                  <div className="mt-5 flex flex-wrap gap-2">
                    <button
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-5 text-sm font-black text-white transition hover:bg-[#A93226] disabled:opacity-60"
                      disabled={!canConfirm}
                      type="button"
                      onClick={() => void confirmMissing()}
                    >
                      <CheckCircle2 size={17} />
                      {missingCount > 0 ? "Confirm Missing Units" : "Complete Count"}
                    </button>
                    <button
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-5 text-sm font-black text-gray-700 transition hover:bg-gray-50"
                      type="button"
                      onClick={() => void cancelCount()}
                    >
                      Cancel Count
                    </button>
                  </div>
                ) : (
                  <button
                    className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-5 text-sm font-black text-white transition hover:bg-[#A93226]"
                    type="button"
                    onClick={onClose}
                  >
                    Done
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}


function WarehouseQuickScanStat({
  label,
  tone = "default",
  value,
}: {
  label: string;
  tone?: "default" | "green" | "muted" | "red";
  value: number;
}) {
  const valueClass =
    tone === "green"
      ? "text-emerald-700"
      : tone === "red"
        ? "text-red-700"
        : tone === "muted"
          ? "text-gray-500"
          : "text-gray-950";
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-gray-500">{label}</p>
      <p className={["mt-2 text-2xl font-extrabold", valueClass].join(" ")}>{value}</p>
    </div>
  );
}


function WarehouseQuickScanFeedback({ result }: { result: WarehouseQuickScanResult }) {
  const tone = quickScanStatusTone(result.scan_status);
  const icon = tone === "success"
    ? <CheckCircle2 size={22} />
    : tone === "warning"
      ? <AlertTriangle size={22} />
      : <XCircle size={22} />;
  const classes = tone === "success"
    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
    : tone === "warning"
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : "border-red-200 bg-red-50 text-red-800";
  return (
    <div className={["mt-4 rounded-2xl border px-4 py-3", classes].join(" ")}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <div>
          <p className="text-sm font-black">{quickScanStatusLabel(result.scan_status)}</p>
          <p className="mt-1 text-sm font-bold">{result.message}</p>
          {result.product_name ? (
            <p className="mt-1 text-xs font-semibold">
              {result.product_name} · {result.scanned_count}/{result.expected_count} scanned
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}


function WarehouseQuickScanProductSummaryList({
  summary,
}: {
  summary: WarehouseQuickScanSummary | null;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <h3 className="text-lg font-extrabold text-gray-950">Product Summary</h3>
      <div className="mt-4 space-y-3">
        {(summary?.products ?? []).length === 0 ? (
          <p className="rounded-xl bg-gray-50 px-3 py-4 text-sm font-bold text-gray-500">
            Start a count to see product progress.
          </p>
        ) : (
          summary?.products.map((product) => {
            const progress = product.expected_count > 0
              ? Math.min(100, Math.round((product.scanned_count / product.expected_count) * 100))
              : 0;
            return (
              <div className="rounded-2xl border border-gray-100 bg-gray-50 p-4" key={product.warehouse_product_id ?? product.product_name}>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-black text-gray-950">{product.product_name}</p>
                    <p className="mt-1 text-sm font-semibold text-gray-600">
                      {product.expected_count} expected · {product.scanned_count} scanned · {product.missing_count} missing
                    </p>
                  </div>
                  <span
                    className={[
                      "inline-flex w-fit rounded-full border px-2.5 py-1 text-xs font-extrabold",
                      product.missing_count > 0
                        ? "border-red-200 bg-red-50 text-red-700"
                        : "border-emerald-200 bg-emerald-50 text-emerald-700",
                    ].join(" ")}
                  >
                    {product.missing_count > 0 ? "Missing" : "Matched"}
                  </span>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-white">
                  <div className="h-full rounded-full bg-[#C0392B]" style={{ width: `${progress}%` }} />
                </div>
                {product.missing_units.length > 0 ? (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-black text-[#C0392B]">
                      View missing barcodes
                    </summary>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {product.missing_units.map((unit) => (
                        <span className="rounded-lg bg-white px-2 py-1 font-mono text-xs font-bold text-gray-700" key={unit.stock_unit_id}>
                          {unit.barcode}
                        </span>
                      ))}
                    </div>
                  </details>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}


const QUICK_SCAN_CAMERA_ID = "warehouse-quick-scan-reader";


function WarehouseQuickScanCamera({
  disabled,
  onScan,
}: {
  disabled: boolean;
  onScan: (barcode: string) => Promise<void>;
}) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isProcessingRef = useRef(false);
  const [isCameraRunning, setIsCameraRunning] = useState(false);
  const [cameraError, setCameraError] = useState("");

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  async function startCamera() {
    if (disabled || scannerRef.current) return;
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera scanning is not supported in this browser. Use manual entry instead.");
      return;
    }
    try {
      await waitForElement(QUICK_SCAN_CAMERA_ID);
      const scanner = new Html5Qrcode(QUICK_SCAN_CAMERA_ID, {
        verbose: false,
        formatsToSupport: [
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.QR_CODE,
        ],
        useBarCodeDetectorIfSupported: true,
      });
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 14,
          qrbox: quickScanQrbox,
          aspectRatio: 1.6,
          disableFlip: true,
        },
        (decodedText) => {
          void handleDetected(decodedText);
        },
        () => undefined,
      );
      setIsCameraRunning(true);
    } catch {
      setCameraError("Camera access was blocked. Allow permission or use manual entry.");
      try {
        scannerRef.current?.clear();
      } catch {
        // Ignore scanner cleanup errors.
      }
      scannerRef.current = null;
      setIsCameraRunning(false);
    }
  }

  async function handleDetected(decodedText: string) {
    if (isProcessingRef.current || disabled) return;
    const barcode = decodedText.trim();
    if (!barcode) return;
    isProcessingRef.current = true;
    try {
      scannerRef.current?.pause(true);
      await onScan(barcode);
    } finally {
      window.setTimeout(() => {
        try {
          scannerRef.current?.resume();
        } catch {
          // Scanner may have been closed.
        }
        isProcessingRef.current = false;
      }, 700);
    }
  }

  async function stopCamera() {
    const scanner = scannerRef.current;
    if (!scanner) return;
    try {
      await scanner.stop();
    } catch {
      // Ignore stop errors from already-stopped cameras.
    }
    try {
      scanner.clear();
    } catch {
      // Ignore clear errors from browser media teardown.
    }
    scannerRef.current = null;
    isProcessingRef.current = false;
    setIsCameraRunning(false);
  }

  return (
    <div className="mt-4 rounded-2xl border border-gray-200 bg-gray-950 p-3">
      {cameraError ? (
        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
          {cameraError}
        </div>
      ) : null}
      <div className="relative overflow-hidden rounded-xl bg-black">
        <div className="min-h-[280px] w-full" id={QUICK_SCAN_CAMERA_ID} />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-[130px] w-[min(calc(100%-36px),440px)] rounded-2xl border-4 border-[#E8B96A] shadow-[0_0_0_999px_rgba(0,0,0,0.25)]" />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          className="inline-flex items-center gap-2 rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-black text-white transition hover:bg-[#A93226] disabled:opacity-60"
          disabled={disabled || isCameraRunning}
          type="button"
          onClick={() => void startCamera()}
        >
          <Camera size={16} />
          Start camera
        </button>
        <button
          className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-sm font-black text-white transition hover:bg-white/15 disabled:opacity-50"
          disabled={!isCameraRunning}
          type="button"
          onClick={() => void stopCamera()}
        >
          <StopCircle size={16} />
          Stop camera
        </button>
      </div>
    </div>
  );
}


function WarehouseQuickScanStatusBadge({ status }: { status: WarehouseQuickScanStatus }) {
  const tone = quickScanStatusTone(status);
  const classes = tone === "success"
    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : tone === "warning"
      ? "border-amber-200 bg-amber-50 text-amber-700"
      : "border-red-200 bg-red-50 text-red-700";
  return (
    <span className={["rounded-full border px-2 py-0.5 text-[11px] font-black", classes].join(" ")}>
      {quickScanStatusLabel(status)}
    </span>
  );
}


function quickScanStatusTone(status: WarehouseQuickScanStatus) {
  if (status === "MATCHED") return "success";
  if (status === "DUPLICATE") return "warning";
  return "error";
}


function quickScanStatusLabel(status: WarehouseQuickScanStatus) {
  const labels: Record<WarehouseQuickScanStatus, string> = {
    MATCHED: "Matched",
    DUPLICATE: "Duplicate",
    UNKNOWN: "Unknown",
    NOT_AVAILABLE: "Not available",
    WRONG_SCOPE: "Wrong scope",
  };
  return labels[status] ?? status;
}


function WarehouseUnitTraceDrawer({
  onClose,
  row,
}: {
  onClose: () => void;
  row: WarehouseStockRow;
}) {
  const [units, setUnits] = useState<InventoryUnitRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [traceFilter, setTraceFilter] = useState<"all" | "expiring-soon" | "expired" | "recently-received">("all");

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError("");
    setUnits([]);
    if (!row.inventory_item_id) {
      setIsLoading(false);
      return () => {
        active = false;
      };
    }
    getAvailableItemUnits(row.inventory_item_id)
      .then((response) => {
        if (active) setUnits(response);
      })
      .catch((caughtError: unknown) => {
        if (!active) return;
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Failed to load warehouse unit traceability.",
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [row.inventory_item_id]);

  const filteredUnits = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return units.filter((unit) => {
      const poPackageText = warehouseUnitPoPackageText(unit).toLowerCase();
      const matchesSearch = !normalizedSearch
        || `${unit.unit_barcode} ${unit.batch_number} ${unit.received_by_name} ${poPackageText} ${unit.status} ${unit.current_location}`
          .toLowerCase()
          .includes(normalizedSearch);
      if (!matchesSearch) return false;
      if (traceFilter === "all") return true;
      if (traceFilter === "expiring-soon") return isUnitExpiringSoon(unit.expiry_date);
      if (traceFilter === "expired") return isUnitExpired(unit.expiry_date);
      return isUnitRecentlyReceived(unit.received_at);
    });
  }, [search, traceFilter, units]);

  const latestReceived = latestUnitReceivedAt(units);
  const oldestReceived = oldestUnitReceivedAt(units);
  const expiringSoonCount = units.filter((unit) => isUnitExpiringSoon(unit.expiry_date)).length;
  const currentStockQuantity = Number(row.current_stock_quantity ?? row.current_stock ?? "0");
  const stockUnit = row.stock_unit ?? row.quantity_unit;
  const stockStatusLabel = warehouseTraceStockLabel(row.stock_status);

  return (
    <div className="fixed inset-0 z-[90] bg-black/30" onClick={onClose}>
      <aside
        className="ml-auto flex h-full w-full max-w-[680px] flex-col border-l border-gray-200 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-gray-200 px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wide text-[#B2761B]">
                Unit Traceability
              </p>
              <h2 className="mt-1 text-xl font-extrabold text-gray-950">
                {row.display_name || row.product_name}
              </h2>
              <p className="mt-1 text-sm font-medium text-gray-500">
                Current warehouse units and traceability
              </p>
            </div>
            <button
              aria-label="Close unit traceability drawer"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 transition hover:bg-gray-50 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8B96A]"
              type="button"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-700">
              {stockStatusLabel}
            </span>
            <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600">
              {formatPackSize(row.quantity_per_pack, row.quantity_unit)}
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <WarehouseTraceSummaryCard
              icon={<Package size={18} />}
              label="Current Stock"
              value={`${formatNumber(currentStockQuantity)} ${stockUnit}`}
            />
            <WarehouseTraceSummaryCard
              icon={<ShieldCheck size={18} />}
              label="Available Units"
              value={`${units.length}`}
            />
            <WarehouseTraceSummaryCard
              icon={<PackageOpen size={18} />}
              label="Pack Size"
              value={formatPackSize(row.quantity_per_pack, row.quantity_unit)}
            />
            <WarehouseTraceSummaryCard
              icon={<AlertTriangle size={18} />}
              label="Expiring Soon"
              value={`${expiringSoonCount}`}
            />
          </div>

          <div className="mt-4 rounded-2xl border border-gray-200 bg-gray-50 p-4">
            <div className="grid gap-3 text-sm sm:grid-cols-3">
              <TraceMetaLine label="Oldest received" value={oldestReceived ? formatDateTime(oldestReceived) : "Not recorded"} />
              <TraceMetaLine label="Last updated" value={latestReceived ? formatDateTime(latestReceived) : "Not recorded"} />
              <TraceMetaLine label="Visible units" value={`${filteredUnits.length}`} />
            </div>
          </div>

          <div className="mt-5 space-y-3">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
              <input
                className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-10 pr-3 text-sm font-semibold text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#E8B96A] focus:ring-2 focus:ring-[#E8B96A]/30"
                placeholder="Search barcode, PO, or package"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {[
                { id: "all" as const, label: "All" },
                { id: "expiring-soon" as const, label: "Expiring Soon" },
                { id: "expired" as const, label: "Expired" },
                { id: "recently-received" as const, label: "Recently Received" },
              ].map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setTraceFilter(option.id)}
                  className={[
                    "rounded-full border px-4 py-2 text-sm font-extrabold transition",
                    traceFilter === option.id
                      ? "border-[#E8B96A] bg-[#FFF8EB] text-[#8A4B08]"
                      : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50",
                  ].join(" ")}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 overflow-hidden rounded-2xl border border-gray-200 bg-white">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
              <div>
                <p className="text-sm font-extrabold text-gray-950">Current Warehouse Units</p>
                <p className="text-xs font-medium text-gray-500">
                  Active AVAILABLE units in warehouse.
                </p>
              </div>
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-extrabold text-gray-600">
                {filteredUnits.length} units
              </span>
            </div>

            {isLoading ? (
              <div className="space-y-3 p-4">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div className="h-16 animate-pulse rounded-xl bg-gray-100" key={index} />
                ))}
              </div>
            ) : error ? (
              <div className="p-8 text-center">
                <p className="text-sm font-bold text-red-700">{error}</p>
              </div>
            ) : filteredUnits.length === 0 ? (
              <div className="p-10 text-center">
                <PackageOpen className="mx-auto text-gray-300" size={42} />
                <p className="mt-3 text-sm font-extrabold text-gray-800">
                  No available warehouse units found.
                </p>
                <p className="mt-1 text-xs font-medium text-gray-500">
                  Try a different search.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-[900px] divide-y divide-gray-100 text-left">
                  <thead className="bg-gray-50">
                    <tr>
                      <TraceTableHead>Barcode</TraceTableHead>
                      <TraceTableHead>Received</TraceTableHead>
                      <TraceTableHead>Received By</TraceTableHead>
                      <TraceTableHead>Expiry</TraceTableHead>
                      <TraceTableHead>PO / Package</TraceTableHead>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredUnits.map((unit) => (
                      <WarehouseUnitRow key={unit.id} unit={unit} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}


function WarehouseMovedOutTraceabilityPane() {
  const [response, setResponse] = useState<WarehouseMovedOutUnitsResponse | null>(null);
  const [branches, setBranches] = useState<BranchListItem[]>([]);
  const [selectedUnit, setSelectedUnit] = useState<WarehouseMovedOutUnit | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<InventoryUnitStatus | "">("");
  const [branchFilter, setBranchFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const limit = 50;

  useEffect(() => {
    listBranches()
      .then((items) => setBranches(items.filter((branch) => branch.is_active)))
      .catch(() => setBranches([]));
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void loadMovedOutUnits();
    }, 200);
    return () => window.clearTimeout(timeout);
  }, [search, statusFilter, branchFilter, dateFrom, dateTo, page]);

  function resetToFirstPage(next: () => void) {
    next();
    setPage(1);
  }

  async function loadMovedOutUnits() {
    setIsLoading(true);
    setError("");
    try {
      const result = await getWarehouseMovedOutUnits({
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        branchId: branchFilter || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        page,
        limit,
      });
      setResponse(result);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load moved-out warehouse units.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  const summary = response?.summary ?? {
    total_moved_out: 0,
    packed_count: 0,
    in_transit_count: 0,
    at_branch_count: 0,
    consumed_count: 0,
    issue_count: 0,
  };

  return (
    <section className="space-y-5">
      <div className="grid gap-3 lg:grid-cols-5">
        <WarehouseMovedOutSummaryCard label="Total Moved Out" value={summary.total_moved_out} />
        <WarehouseMovedOutSummaryCard label="Packed" value={summary.packed_count} tone="blue" />
        <WarehouseMovedOutSummaryCard label="In Transit" value={summary.in_transit_count} tone="amber" />
        <WarehouseMovedOutSummaryCard label="At Branch" value={summary.at_branch_count} tone="green" />
        <WarehouseMovedOutSummaryCard label="Consumed / Issues" value={summary.consumed_count + summary.issue_count} tone="red" />
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-100 p-5">
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(260px,1fr)_150px_170px_140px_140px_auto]">
            <label className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={17} />
                <input
                  className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-3 text-sm font-semibold text-gray-800 outline-none transition focus:border-[#E8B96A] focus:bg-white"
                  placeholder="Barcode, product, PO, branch"
                  value={search}
                  onChange={(event) => resetToFirstPage(() => setSearch(event.target.value))}
                />
              </label>
              <select
                className="h-11 rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm font-bold text-gray-700 outline-none transition focus:border-[#E8B96A] focus:bg-white"
                value={statusFilter}
                onChange={(event) => resetToFirstPage(() => setStatusFilter(event.target.value as InventoryUnitStatus | ""))}
              >
                <option value="">All statuses</option>
                {WAREHOUSE_MOVED_OUT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
              <select
                className="h-11 rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm font-bold text-gray-700 outline-none transition focus:border-[#E8B96A] focus:bg-white"
                value={branchFilter}
                onChange={(event) => resetToFirstPage(() => setBranchFilter(event.target.value))}
              >
                <option value="">All branches</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
              <input
                className="h-11 rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm font-bold text-gray-700 outline-none transition focus:border-[#E8B96A] focus:bg-white"
                type="date"
                value={dateFrom}
                onChange={(event) => resetToFirstPage(() => setDateFrom(event.target.value))}
              />
              <input
                className="h-11 rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm font-bold text-gray-700 outline-none transition focus:border-[#E8B96A] focus:bg-white"
                type="date"
                value={dateTo}
                onChange={(event) => resetToFirstPage(() => setDateTo(event.target.value))}
              />
              <button
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 transition hover:bg-gray-50 disabled:opacity-60"
                disabled={isLoading}
                type="button"
                onClick={() => void loadMovedOutUnits()}
              >
                <RefreshCw className={isLoading ? "animate-spin" : ""} size={16} />
                Refresh
              </button>
            </div>
        </div>


        {error ? (
          <div className="m-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
            {error}
          </div>
        ) : null}

        <div className="overflow-x-auto">
          <table className="min-w-[1180px] divide-y divide-gray-200 text-left">
            <thead className="bg-gray-50">
              <tr>
                {[
                  "Unit Barcode",
                  "Product",
                  "Warehouse Received",
                  "Packed / Dispatched",
                  "Destination Branch",
                  "Branch Received",
                  "Current Status",
                  "Last Event",
                  "Action",
                ].map((column) => (
                  <th className="px-4 py-3 text-xs font-black uppercase tracking-[0.12em] text-gray-500" key={column}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                <tr>
                  <td className="px-4 py-12 text-center text-sm font-bold text-gray-500" colSpan={9}>
                    Loading moved-out units...
                  </td>
                </tr>
              ) : response?.items.length === 0 ? (
                <tr>
                  <td className="px-4 py-12 text-center text-sm font-bold text-gray-500" colSpan={9}>
                    No moved-out warehouse units found.
                  </td>
                </tr>
              ) : (
                response?.items.map((unit) => (
                  <WarehouseMovedOutUnitRow
                    key={unit.unit_id}
                    unit={unit}
                    onSelect={() => setSelectedUnit(unit)}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-gray-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-bold text-gray-500">
            Showing page {response?.page ?? page} of {response?.total_pages ?? 1} ({response?.total ?? 0} units)
          </p>
          <div className="flex items-center gap-2">
            <button
              className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-black text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
              disabled={isLoading || page <= 1}
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </button>
            <button
              className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-black text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
              disabled={isLoading || page >= (response?.total_pages ?? 1)}
              type="button"
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {selectedUnit ? (
        <WarehouseMovedOutTimelineDrawer
          unit={selectedUnit}
          onClose={() => setSelectedUnit(null)}
        />
      ) : null}
    </section>
  );
}


function WarehouseMovedOutUnitRow({
  onSelect,
  unit,
}: {
  onSelect: () => void;
  unit: WarehouseMovedOutUnit;
}) {
  return (
    <tr
      className="cursor-pointer align-top transition hover:bg-[#FFF8EB]"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <td className="px-4 py-4">
        <code className="rounded-lg bg-gray-100 px-2 py-1 text-xs font-extrabold text-gray-900">
          {unit.unit_barcode}
        </code>
        <p className="mt-2 text-xs font-bold text-gray-500">Batch {unit.batch_number || "not recorded"}</p>
      </td>
      <td className="px-4 py-4">
        <p className="font-black text-gray-950">{unit.item_name}</p>
        <p className="mt-1 text-xs font-semibold text-gray-500">
          {unit.pack_description || formatPackSize(unit.pack_size, unit.unit)}
        </p>
      </td>
      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
        {formatOptionalDateTime(unit.warehouse_received_at)}
        <p className="mt-1 text-xs text-gray-500">{unit.warehouse_received_by_name || "Not recorded"}</p>
      </td>
      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
        <p>{unit.packed_at ? formatDateTime(unit.packed_at) : "Not packed"}</p>
        <p className="mt-1 text-xs text-gray-500">
          {unit.dispatched_at ? `Dispatched ${formatDateTime(unit.dispatched_at)}` : unit.order_number || "No dispatch"}
        </p>
      </td>
      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
        {unit.destination_branch_name || unit.current_branch_name || "Not assigned"}
      </td>
      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
        {unit.branch_received_at ? formatDateTime(unit.branch_received_at) : "Not received"}
      </td>
      <td className="px-4 py-4">
        <WarehouseLifecycleBadge unit={unit} />
        <p className="mt-2 text-xs font-bold text-gray-500">
          {unit.current_location.replace(/_/g, " ")}
        </p>
      </td>
      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
        {formatOptionalDateTime(unit.last_event_at)}
      </td>
      <td className="px-4 py-4">
        <button
          className="inline-flex items-center gap-2 rounded-xl border border-[#C0392B]/20 bg-[#C0392B]/5 px-3 py-2 text-xs font-black text-[#C0392B] transition hover:bg-[#C0392B]/10"
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onSelect();
          }}
        >
          <History size={14} />
          View Timeline
        </button>
      </td>
    </tr>
  );
}


function WarehouseMovedOutTimelineDrawer({
  onClose,
  unit,
}: {
  onClose: () => void;
  unit: WarehouseMovedOutUnit;
}) {
  const events = warehouseLifecycleEvents(unit);
  return (
    <div className="fixed inset-0 z-[90] bg-black/30" onClick={onClose}>
      <aside
        className="ml-auto flex h-full w-full max-w-[680px] flex-col border-l border-gray-200 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-gray-200 px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wide text-[#B2761B]">
                Unit Lifecycle Timeline
              </p>
              <h2 className="mt-1 text-xl font-extrabold text-gray-950">
                {unit.unit_barcode}
              </h2>
              <p className="mt-1 text-sm font-medium text-gray-500">
                {unit.item_name} · {unit.pack_description || formatPackSize(unit.pack_size, unit.unit)}
              </p>
            </div>
            <button
              aria-label="Close lifecycle timeline drawer"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 transition hover:bg-gray-50 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8B96A]"
              type="button"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <WarehouseLifecycleBadge unit={unit} />
            <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600">
              {unit.current_location.replace(/_/g, " ")}
            </span>
            {unit.current_branch_name ? (
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600">
                {unit.current_branch_name}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <TraceMetaCard label="Product Barcode" value={unit.product_barcode || "Not recorded"} />
            <TraceMetaCard label="Batch" value={unit.batch_number || "Not recorded"} />
            <TraceMetaCard label="Last Event" value={formatOptionalDateTime(unit.last_event_at)} />
          </div>

          <div className="mt-6 space-y-4">
            {events.map((event, index) => (
              <div className="relative pl-8" key={`${event.title}-${index}`}>
                <span className={[
                  "absolute left-0 top-1 flex h-5 w-5 items-center justify-center rounded-full border-2 bg-white",
                  timelineToneClass(event.tone),
                ].join(" ")}
                />
                {index < events.length - 1 ? (
                  <span className="absolute bottom-[-20px] left-[9px] top-7 w-px bg-gray-200" />
                ) : null}
                <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-sm font-extrabold text-gray-950">{event.title}</p>
                      <p className="mt-1 text-xs font-bold text-gray-500">{event.detail}</p>
                    </div>
                    <p className="text-xs font-extrabold text-gray-500">{event.timestamp}</p>
                  </div>
                  {event.meta.length > 0 ? (
                    <div className="mt-3 grid gap-2 text-xs font-semibold text-gray-600 sm:grid-cols-2">
                      {event.meta.map((line) => (
                        <span className="rounded-lg bg-gray-50 px-2 py-1" key={line}>{line}</span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}


const WAREHOUSE_MOVED_OUT_STATUSES: InventoryUnitStatus[] = [
  "PACKED",
  "IN_TRANSIT",
  "AVAILABLE",
  "CONSUMED",
  "MISSING_IN_TRANSIT",
  "DAMAGED",
  "EXPIRED",
  "RETIRED",
];


function WarehouseMovedOutSummaryCard({
  label,
  tone = "default",
  value,
}: {
  label: string;
  tone?: "default" | "blue" | "amber" | "green" | "red";
  value: number;
}) {
  const toneClass = {
    default: "text-gray-950",
    blue: "text-[#2980B9]",
    amber: "text-[#8A4B08]",
    green: "text-[#146B3A]",
    red: "text-[#C0392B]",
  }[tone];
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-gray-500">
        {label}
      </p>
      <p className={["mt-2 text-2xl font-extrabold", toneClass].join(" ")}>
        {value}
      </p>
    </div>
  );
}


function TraceMetaCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
      <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 break-words text-sm font-black text-gray-950">{value}</p>
    </div>
  );
}


function WarehouseLifecycleBadge({ unit }: { unit: WarehouseMovedOutUnit }) {
  const tone = lifecycleTone(unit);
  const toneClasses = {
    green: "border-emerald-200 bg-emerald-50 text-emerald-700",
    blue: "border-blue-200 bg-blue-50 text-blue-700",
    amber: "border-amber-200 bg-amber-50 text-amber-800",
    red: "border-red-200 bg-red-50 text-red-700",
    gray: "border-gray-200 bg-gray-100 text-gray-700",
    purple: "border-purple-200 bg-purple-50 text-purple-700",
  }[tone];
  return (
    <span className={["rounded-full border px-2.5 py-1 text-xs font-extrabold", toneClasses].join(" ")}>
      {unit.lifecycle_stage}
    </span>
  );
}


function lifecycleTone(unit: WarehouseMovedOutUnit): "green" | "blue" | "amber" | "red" | "gray" | "purple" {
  if (unit.consumption_reversed || unit.lifecycle_stage.toLowerCase().includes("restored")) return "purple";
  if (unit.current_status === "AVAILABLE" && unit.current_location === "BRANCH") return "green";
  if (unit.current_status === "PACKED") return "blue";
  if (unit.current_status === "IN_TRANSIT") return "amber";
  if (["MISSING_IN_TRANSIT", "DAMAGED", "EXPIRED", "RETIRED"].includes(unit.current_status)) return "red";
  if (unit.current_status === "CONSUMED") return "gray";
  return "blue";
}


function warehouseLifecycleEvents(unit: WarehouseMovedOutUnit) {
  const events: Array<{
    title: string;
    timestamp: string;
    detail: string;
    tone: "green" | "blue" | "amber" | "red" | "gray" | "purple";
    meta: string[];
  }> = [
    {
      title: "Warehouse Received",
      timestamp: formatOptionalDateTime(unit.warehouse_received_at),
      detail: `Batch ${unit.batch_number || "not recorded"}`,
      tone: "green",
      meta: [
        `Received by ${unit.warehouse_received_by_name || "not recorded"}`,
        unit.expiry_date ? `Expiry ${formatDate(unit.expiry_date)}` : "No expiry date",
      ],
    },
  ];
  if (unit.labels_printed_at) {
    events.push({
      title: "Label Confirmed / Available in Warehouse",
      timestamp: formatDateTime(unit.labels_printed_at),
      detail: "Unit label confirmed after warehouse receive.",
      tone: "green",
      meta: [],
    });
  }
  if (unit.packed_at) {
    events.push({
      title: "Packed for Branch",
      timestamp: formatDateTime(unit.packed_at),
      detail: unit.order_number ? `Order ${unit.order_number}` : "Packed for branch order",
      tone: "blue",
      meta: [
        `Packed by ${unit.packed_by_name || "not recorded"}`,
        unit.destination_branch_name ? `Destination ${unit.destination_branch_name}` : "Destination not recorded",
      ],
    });
  }
  if (unit.dispatched_at) {
    events.push({
      title: "Dispatched",
      timestamp: formatDateTime(unit.dispatched_at),
      detail: unit.destination_branch_name ? `To ${unit.destination_branch_name}` : "Dispatched to branch",
      tone: "amber",
      meta: [
        `Dispatched by ${unit.dispatched_by_name || "not recorded"}`,
        unit.delivery_person ? `Delivery ${unit.delivery_person}` : "Delivery person not recorded",
      ],
    });
  }
  if (unit.branch_received_at) {
    events.push({
      title: "Branch Received",
      timestamp: formatDateTime(unit.branch_received_at),
      detail: unit.destination_branch_name || unit.current_branch_name || "Received at branch",
      tone: "green",
      meta: [`Received by ${unit.branch_received_by_name || "not recorded"}`],
    });
  }
  if (unit.missing_marked_at) {
    events.push({
      title: "Missing / Discrepancy",
      timestamp: formatDateTime(unit.missing_marked_at),
      detail: unit.discrepancy_case_number ? `Case ${unit.discrepancy_case_number}` : "Marked missing in transit",
      tone: "red",
      meta: unit.missing_restored_at
        ? [`Restored ${formatDateTime(unit.missing_restored_at)}`, `Restored by ${unit.missing_restored_by_name || "not recorded"}`]
        : [],
    });
  }
  if (unit.consumed_at) {
    events.push({
      title: unit.consumption_reversed ? "Consumed Then Reversed" : "Consumed",
      timestamp: formatDateTime(unit.consumed_at),
      detail: unit.consumption_reason || "Consumption recorded",
      tone: unit.consumption_reversed ? "purple" : "gray",
      meta: [
        `Consumed by ${unit.consumed_by_name || "not recorded"}`,
        unit.consumption_scan_type ? `Scan ${unit.consumption_scan_type.replace(/_/g, " ")}` : "Scan type not recorded",
      ],
    });
  }
  if (unit.reversed_at) {
    events.push({
      title: "Consumption Reversed / Restored",
      timestamp: formatDateTime(unit.reversed_at),
      detail: unit.reversal_reason || "Reversal recorded",
      tone: "purple",
      meta: [`Reversed by ${unit.reversed_by_name || "not recorded"}`],
    });
  }
  if (["DAMAGED", "EXPIRED", "RETIRED"].includes(unit.current_status)) {
    events.push({
      title: unit.current_status.replace(/_/g, " "),
      timestamp: formatOptionalDateTime(unit.last_event_at),
      detail: "Current issue state",
      tone: "red",
      meta: [],
    });
  }
  return events;
}


function timelineToneClass(tone: "green" | "blue" | "amber" | "red" | "gray" | "purple") {
  return {
    green: "border-emerald-400",
    blue: "border-blue-400",
    amber: "border-amber-400",
    red: "border-red-400",
    gray: "border-gray-400",
    purple: "border-purple-400",
  }[tone];
}


function WarehouseTraceSummaryCard({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2 text-[#C0392B]">{icon}</div>
      <p className="mt-3 text-xs font-extrabold uppercase tracking-wide text-gray-500">
        {label}
      </p>
      <p className="mt-1 text-lg font-extrabold text-gray-950">{value}</p>
    </div>
  );
}


function TraceMetaLine({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 font-bold text-gray-900">{value}</p>
    </div>
  );
}


function TraceTableHead({ children }: { children: ReactNode }) {
  return (
    <th className="px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-gray-500">
      {children}
    </th>
  );
}


function WarehouseUnitRow({ unit }: { unit: InventoryUnitRecord }) {
  return (
    <tr className="align-top transition hover:bg-gray-50/70">
      <td className="px-4 py-4">
        <div className="flex items-center gap-2">
          <code className="rounded-lg bg-gray-100 px-2 py-1 text-xs font-extrabold text-gray-900">
            {unit.unit_barcode}
          </code>
          <button
            aria-label={`Copy ${unit.unit_barcode}`}
            className="rounded-md p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
            type="button"
            onClick={() => void navigator.clipboard?.writeText(unit.unit_barcode)}
          >
            <Copy size={14} />
          </button>
        </div>
        <p className="mt-2 text-xs font-medium text-gray-500">
          Batch {unit.batch_number || "not recorded"}
        </p>
      </td>
      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
        {formatDateTime(unit.received_at)}
      </td>
      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
        {unit.received_by_name || "Not recorded"}
      </td>
      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
        {formatDate(unit.expiry_date)}
      </td>
      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
        <p className="font-black text-gray-900">{warehouseUnitPoLine(unit)}</p>
        <p className="mt-1 text-xs font-medium text-gray-500">{warehouseUnitPackageLine(unit)}</p>
      </td>
    </tr>
  );
}


function WarehouseStockSummary({
  label,
  tone = "default",
  value,
}: {
  label: string;
  tone?: "default" | "amber" | "muted" | "red";
  value: number;
}) {
  const valueClass =
    tone === "amber"
      ? "text-[#8A4B08]"
      : tone === "red"
        ? "text-red-700"
        : tone === "muted"
          ? "text-gray-500"
          : "text-gray-950";
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-gray-500">
        {label}
      </p>
      <p className={["mt-2 text-2xl font-extrabold", valueClass].join(" ")}>
        {value}
      </p>
    </div>
  );
}


function WarehouseStockStatusBadge({ status }: { status: WarehouseLiveStockStatus }) {
  const styles: Record<WarehouseLiveStockStatus, string> = {
    NO_STOCK: "border-red-200 bg-red-50 text-red-700",
    BELOW_MIN: "border-red-200 bg-red-50 text-red-700",
    REORDER_NEEDED: "border-amber-200 bg-amber-50 text-amber-700",
    HEALTHY: "border-emerald-200 bg-emerald-50 text-emerald-700",
    OVER_MAX: "border-blue-200 bg-blue-50 text-blue-700",
    LIMITS_MISSING: "border-gray-200 bg-gray-100 text-gray-700",
  };
  const labels: Record<WarehouseLiveStockStatus, string> = {
    NO_STOCK: "Out Of Stock",
    BELOW_MIN: "Below Min",
    REORDER_NEEDED: "Reorder Needed",
    HEALTHY: "Good",
    OVER_MAX: "Over Max",
    LIMITS_MISSING: "Limits Missing",
  };
  return (
    <span className={["inline-flex rounded-full border px-2.5 py-1 text-xs font-extrabold", styles[status]].join(" ")}>
      {labels[status]}
    </span>
  );
}


function formatWarehouseLimit(value: string | null | undefined, unit: string) {
  if (value == null) return "—";
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return "—";
  return `${formatNumber(numericValue)} ${unit}`;
}


function warehouseStockProgressWidth(row: WarehouseStockRow) {
  const currentStock = Number(row.current_stock_quantity ?? row.current_stock);
  if (!Number.isFinite(currentStock) || currentStock <= 0) return 0;
  const maxStock = Number(row.max_stock);
  if (Number.isFinite(maxStock) && maxStock > 0) {
    return Math.max(5, Math.min(100, (currentStock / maxStock) * 100));
  }
  return 100;
}


function warehouseTraceStockLabel(status: WarehouseLiveStockStatus) {
  const labels: Record<WarehouseLiveStockStatus, string> = {
    NO_STOCK: "Out Of Stock",
    BELOW_MIN: "Below Min",
    REORDER_NEEDED: "Reorder Needed",
    HEALTHY: "Good",
    OVER_MAX: "Over Max",
    LIMITS_MISSING: "Limits Missing",
  };
  return labels[status] ?? "Available";
}


function isUnitExpiringSoon(expiryDate?: string | null) {
  if (!expiryDate) return false;
  const expiry = new Date(expiryDate);
  if (Number.isNaN(expiry.getTime())) return false;
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const expiryDay = Date.UTC(expiry.getUTCFullYear(), expiry.getUTCMonth(), expiry.getUTCDate());
  const days = Math.floor((expiryDay - today) / (1000 * 60 * 60 * 24));
  return days >= 0 && days <= 30;
}


function isUnitExpired(expiryDate?: string | null) {
  if (!expiryDate) return false;
  const expiry = new Date(expiryDate);
  if (Number.isNaN(expiry.getTime())) return false;
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const expiryDay = Date.UTC(expiry.getUTCFullYear(), expiry.getUTCMonth(), expiry.getUTCDate());
  return expiryDay < today;
}


function isUnitRecentlyReceived(receivedAt?: string | null) {
  if (!receivedAt) return false;
  const received = new Date(receivedAt);
  if (Number.isNaN(received.getTime())) return false;
  const days = (Date.now() - received.getTime()) / (1000 * 60 * 60 * 24);
  return days >= 0 && days <= 7;
}


function oldestUnitReceivedAt(units: InventoryUnitRecord[]) {
  const timestamps = units
    .map((unit) => new Date(unit.received_at).getTime())
    .filter((value) => Number.isFinite(value));
  if (timestamps.length === 0) return null;
  return new Date(Math.min(...timestamps)).toISOString();
}


function warehouseUnitPoPackageText(unit: InventoryUnitRecord) {
  return [warehouseUnitPoLine(unit), warehouseUnitPackageLine(unit)].join(" ");
}


function warehouseUnitPoLine(unit: InventoryUnitRecord) {
  const note = (unit.notes || "").trim();
  const poMatch = note.match(/PO[\s:-]*([A-Za-z0-9-]+)/i);
  if (poMatch && poMatch[1]) return `PO ${poMatch[1]}`;
  return "No PO";
}


function warehouseUnitPackageLine(unit: InventoryUnitRecord) {
  const note = (unit.notes || "").trim();
  const packageMatch = note.match(/package[\s:-]*([A-Za-z0-9-]+)/i);
  if (packageMatch && packageMatch[1]) return `Package ${packageMatch[1]}`;
  return unit.batch_number ? `Batch ${unit.batch_number}` : "No package code";
}


function latestUnitReceivedAt(units: InventoryUnitRecord[]) {
  const timestamps = units
    .map((unit) => new Date(unit.received_at).getTime())
    .filter((value) => Number.isFinite(value));
  if (timestamps.length === 0) return null;
  return new Date(Math.max(...timestamps)).toISOString();
}


function formatNumber(value: number) {
  return new Intl.NumberFormat("en-IE", {
    maximumFractionDigits: 2,
  }).format(value);
}


function formatPackSize(packSize: string, unit: string) {
  const size = Number(packSize);
  if (!Number.isFinite(size)) return `${packSize} ${unit}`;
  return `${formatNumber(size)} ${unit}`;
}


function formatDate(value?: string | null) {
  if (!value) return "No expiry date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No expiry date";
  return formatBerlinDate(date);
}


function formatDateTime(value: string) {
  return formatBerlinDateTime(value);
}


function formatOptionalDateTime(value?: string | null) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return formatBerlinDateTime(date);
}


function quickScanQrbox(viewfinderWidth: number, viewfinderHeight: number) {
  return {
    height: Math.floor(Math.min(viewfinderHeight * 0.55, 180)),
    width: Math.floor(Math.min(viewfinderWidth * 0.78, 520)),
  };
}


function waitForElement(id: string) {
  return new Promise<void>((resolve) => {
    if (document.getElementById(id)) {
      resolve();
      return;
    }
    window.requestAnimationFrame(() => resolve());
  });
}


function InventoryAnimationStyle() {
  return (
    <style>
      {`
        @keyframes inventoryCardIn {
          from {
            opacity: 0;
            transform: translateY(12px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .inventory-card-in {
          animation: inventoryCardIn 220ms ease-out both;
        }
      `}
    </style>
  );
}
