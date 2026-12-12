import {
  AlertTriangle,
  CalendarDays,
  Clock,
  ClipboardCheck,
  History,
  Inbox,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  Package,
  ScrollText,
  Settings,
  ShoppingCart,
  UserCircle,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";

import AppTopBar from "../components/layout/AppTopBar";
import AvatarInitials from "../components/ui/AvatarInitials";
import { useAuth } from "../services/AuthContext";
import { getAppSettings, type StockMode } from "../services/appSettingsService";
import { getBranchManagerBranches } from "../services/storeStatusService";
import type { BranchCurrentStoreStatus } from "../types/storeStatus";
import { getBranchCode } from "../utils/branchDisplay";


type BranchManagerContextValue = {
  assignedBranches: BranchCurrentStoreStatus[];
  branchError: string;
  isLoadingBranches: boolean;
  refreshBranches: () => Promise<BranchCurrentStoreStatus[]>;
  selectedBranch: BranchCurrentStoreStatus | null;
  selectedBranchId: string;
  setSelectedBranchId: (branchId: string) => void;
  warehouseEnabled: boolean | null;
  stockMode: StockMode;
};

const BranchManagerContext = createContext<BranchManagerContextValue | null>(null);

const navItems: Array<{
  icon: LucideIcon;
  label: string;
  path: string;
}> = [
  { icon: LayoutDashboard, label: "Dashboard", path: "/branch-manager" },
  {
    icon: Clock,
    label: "My Attendance",
    path: "/branch-manager/my-attendance",
  },
  { icon: Users, label: "My Staff", path: "/branch-manager/staff" },
  { icon: Clock, label: "My Availability", path: "/branch-manager/my-availability" },
  { icon: CalendarDays, label: "Roster", path: "/branch-manager/roster" },
  { icon: History, label: "Operations History", path: "/branch-manager/operations-history" },
  { icon: Inbox, label: "Requests", path: "/branch-manager/requests" },
  { icon: Package, label: "Inventory", path: "/branch-manager/inventory" },
  { icon: ListOrdered, label: "Stock Log", path: "/branch-manager/stock-log" },
  { icon: ShoppingCart, label: "Orders", path: "/branch-manager/orders" },
  { icon: AlertTriangle, label: "Incidents", path: "/branch-manager/incidents" },
  { icon: ClipboardCheck, label: "Audit Reports", path: "/branch-manager/audits" },
  { icon: ScrollText, label: "Audit Logs", path: "/branch-manager/audit-logs" },
  { icon: UserCircle, label: "Profile", path: "/branch-manager/profile" },
  { icon: Settings, label: "Settings", path: "/branch-manager/settings" },
];


export function useBranchManager() {
  const context = useContext(BranchManagerContext);
  if (!context) {
    throw new Error("useBranchManager must be used inside BranchManagerLayout");
  }
  return context;
}


export default function BranchManagerLayout() {
  const { logout, user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [assignedBranches, setAssignedBranches] = useState<BranchCurrentStoreStatus[]>(
    [],
  );
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [branchError, setBranchError] = useState("");
  const [isLoadingBranches, setIsLoadingBranches] = useState(true);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [warehouseEnabled, setWarehouseEnabled] = useState<boolean | null>(null);
  const [stockMode, setStockMode] = useState<StockMode>("BARCODE");

  const selectedBranch = useMemo(
    () =>
      assignedBranches.find((branch) => branch.branch_id === selectedBranchId) ??
      null,
    [assignedBranches, selectedBranchId],
  );
  const pageTitle = branchManagerTitle(location.pathname);

  async function refreshBranches() {
    setBranchError("");
    const branchStatuses = await getBranchManagerBranches();
    setAssignedBranches(branchStatuses);
    setSelectedBranchId((current) => {
      if (
        current &&
        branchStatuses.some((branch) => branch.branch_id === current)
      ) {
        return current;
      }
      return branchStatuses[0]?.branch_id ?? "";
    });
    return branchStatuses;
  }

  useEffect(() => {
    let isMounted = true;

    async function loadBranches() {
      setIsLoadingBranches(true);
      try {
        const branchStatuses = await getBranchManagerBranches();
        if (!isMounted) return;
        setAssignedBranches(branchStatuses);
        setSelectedBranchId((current) => {
          if (
            current &&
            branchStatuses.some((branch) => branch.branch_id === current)
          ) {
            return current;
          }
          return branchStatuses[0]?.branch_id ?? "";
        });
      } catch (caughtError) {
        if (!isMounted) return;
        setBranchError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load assigned branches.",
        );
      } finally {
        if (isMounted) {
          setIsLoadingBranches(false);
        }
      }
    }

    void loadBranches();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    getAppSettings()
      .then((settings) => {
        setWarehouseEnabled(settings.warehouse_enabled);
        setStockMode(settings.stock_mode ?? "BARCODE");
      })
      .catch(() => setWarehouseEnabled(true)); // default to ON (hide direct procurement) on error
  }, []);

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  const contextValue: BranchManagerContextValue = {
    assignedBranches,
    branchError,
    isLoadingBranches,
    refreshBranches,
    selectedBranch,
    selectedBranchId,
    setSelectedBranchId,
    warehouseEnabled,
    stockMode,
  };

  return (
    <BranchManagerContext.Provider value={contextValue}>
      <main className="min-h-screen bg-gray-50 text-gray-900">
        <div className="lg:grid lg:min-h-screen lg:grid-cols-[240px_1fr]">
          <aside className="hidden border-r border-white/[0.06] bg-[#141414] lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-[240px] lg:flex-col">
            <SidebarContent
              stockMode={stockMode}
              assignedBranches={assignedBranches}
              branchError={branchError}
              isLoadingBranches={isLoadingBranches}
              onBranchChange={setSelectedBranchId}
              onLogout={handleLogout}
              selectedBranch={selectedBranch}
              selectedBranchId={selectedBranchId}
              userEmail={user?.email}
              userImageUrl={user?.profile_image_url}
              userName={user?.full_name}
            />
          </aside>

          <section className="light-platform min-w-0 bg-gray-50 lg:col-start-2">
            <AppTopBar
              leading={
                <button
                  aria-label="Open menu"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50 lg:hidden"
                  type="button"
                  onClick={() => setIsDrawerOpen(true)}
                >
                  <Menu size={20} />
                </button>
              }
              showNotifications
              showSearch
              subtitle={selectedBranch?.branch_name}
              title={pageTitle}
              variant="light"
            />

            <div className="px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
              <Outlet />
            </div>
          </section>
        </div>

        {isDrawerOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button
              aria-label="Close menu backdrop"
              className="absolute inset-0 bg-black/70"
              type="button"
              onClick={() => setIsDrawerOpen(false)}
            />
            <aside className="absolute inset-y-0 left-0 flex w-[285px] max-w-[86vw] flex-col border-r border-white/[0.06] bg-[#141414] shadow-2xl">
              <div className="flex justify-end p-3">
                <button
                  aria-label="Close menu"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.06] text-[#F5F5F5]/70"
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                >
                  <X size={18} />
                </button>
              </div>
              <SidebarContent
              stockMode={stockMode}
                assignedBranches={assignedBranches}
                branchError={branchError}
                isLoadingBranches={isLoadingBranches}
                onBranchChange={setSelectedBranchId}
                onLinkClick={() => setIsDrawerOpen(false)}
                onLogout={handleLogout}
                selectedBranch={selectedBranch}
                selectedBranchId={selectedBranchId}
                userEmail={user?.email}
                userImageUrl={user?.profile_image_url}
                userName={user?.full_name}
              />
            </aside>
          </div>
        ) : null}
      </main>
    </BranchManagerContext.Provider>
  );
}


function SidebarContent({
  stockMode,
  assignedBranches,
  branchError,
  isLoadingBranches,
  onBranchChange,
  onLinkClick,
  onLogout,
  selectedBranch,
  selectedBranchId,
  userEmail,
  userImageUrl,
  userName,
}: {
  stockMode: StockMode;
  assignedBranches: BranchCurrentStoreStatus[];
  branchError: string;
  isLoadingBranches: boolean;
  onBranchChange: (branchId: string) => void;
  onLinkClick?: () => void;
  onLogout: () => void;
  selectedBranch: BranchCurrentStoreStatus | null;
  selectedBranchId: string;
  userEmail?: string;
  userImageUrl?: string | null;
  userName?: string;
}) {
  const { pathname } = useLocation();

  return (
    <>
      <div className="px-5 pb-4 pt-1 lg:pt-6">
        <p className="font-lora text-2xl font-bold tracking-wide text-[#E8B96A]">IBC</p>
        <p className="mt-0.5 text-[11px] font-medium tracking-widest text-[#F5F5F5]/45 uppercase">
          Indian Biryani Company
        </p>

        <BranchIdentityCard
          assignedBranches={assignedBranches}
          branchError={branchError}
          isLoadingBranches={isLoadingBranches}
          onBranchChange={onBranchChange}
          selectedBranch={selectedBranch}
          selectedBranchId={selectedBranchId}
        />
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {navItems
          // The stock log only matters when stock is tracked by quantity (ledger).
          .filter((item) => item.path !== "/branch-manager/stock-log" || stockMode === "QUANTITY")
          .map((item) => {
          const isActive = isBranchManagerNavActive(pathname, item.path);
          return (
            <NavLink
              className={[
                "group flex min-h-11 items-center gap-3 rounded-lg border-l-[3px] px-3 py-2.5 text-sm font-bold transition",
                isActive
                  ? "border-[#E8B96A] bg-[#E8B96A]/[0.08] text-white"
                  : "border-transparent text-[#F5F5F5]/50 hover:bg-white/[0.04] hover:text-white",
              ].join(" ")}
              end={item.path === "/branch-manager"}
              key={item.path}
              to={item.path}
              onClick={onLinkClick}
            >
              <item.icon size={18} strokeWidth={2.1} />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}

      </nav>

      <div className="border-t border-white/[0.06] p-4">
        <div className="flex items-center gap-3">
          <AvatarInitials
            imageUrl={userImageUrl}
            name={userName}
            size="md"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-[#F5F5F5]">
              {userName}
            </p>
            <p className="truncate text-xs text-[#F5F5F5]/45">
              Branch Manager
            </p>
          </div>
        </div>
        <button
          className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-white/[0.06] bg-[#1C1C1C] px-3 text-sm font-bold text-[#F5F5F5]/75 transition hover:bg-white/[0.04] hover:text-white"
          type="button"
          onClick={onLogout}
        >
          <LogOut size={16} />
          Logout
        </button>
        <p className="mt-4 text-center text-[11px] font-bold text-[#F5F5F5]/25">
          v1.0
        </p>
      </div>
    </>
  );
}


function BranchIdentityCard({
  assignedBranches,
  branchError,
  isLoadingBranches,
  onBranchChange,
  selectedBranch,
  selectedBranchId,
}: {
  assignedBranches: BranchCurrentStoreStatus[];
  branchError: string;
  isLoadingBranches: boolean;
  onBranchChange: (branchId: string) => void;
  selectedBranch: BranchCurrentStoreStatus | null;
  selectedBranchId: string;
}) {
  return (
    <section className="mt-5 rounded-lg border border-white/[0.06] bg-[#1C1C1C] p-4">
      <div className="flex items-start gap-3">
        <StatusDot status={selectedBranch?.current_status} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-black text-[#F5F5F5]">
            {isLoadingBranches
              ? "Loading branch"
              : selectedBranch?.branch_name ?? "No branch assigned"}
          </p>
          <p className="mt-1 truncate text-xs font-semibold text-[#F5F5F5]/45">
            {selectedBranch ? getBranchCode(selectedBranch) : "Please contact IBC Admin"}
          </p>
        </div>
      </div>

      {assignedBranches.length > 1 ? (
        <select
          className="mt-4 h-10 w-full rounded-lg border border-white/[0.06] bg-[#0A0A0A] px-3 text-xs font-bold text-[#F5F5F5] outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/15"
          value={selectedBranchId}
          onChange={(event) => onBranchChange(event.target.value)}
        >
          {assignedBranches.map((branch) => (
            <option key={branch.branch_id} value={branch.branch_id}>
              {branch.branch_name}
            </option>
          ))}
        </select>
      ) : null}

      {branchError ? (
        <p className="mt-3 text-xs font-semibold text-[#E74C3C]">{branchError}</p>
      ) : null}
    </section>
  );
}


function StatusDot({ status }: { status?: string | null }) {
  if (status === "OPEN") {
    return (
      <span className="relative mt-1 flex h-3 w-3">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#27AE60] opacity-60" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-[#27AE60]" />
      </span>
    );
  }
  return (
    <span
      className={[
        "mt-1 h-3 w-3 rounded-full",
        status === "CLOSED" ? "bg-[#C0392B]" : "bg-[#F5F5F5]/25",
      ].join(" ")}
    />
  );
}


function branchManagerTitle(pathname: string) {
  if (pathname.includes("/manual-signin-requests")) return "Manual Sign-In Requests";
  if (pathname.includes("/my-attendance")) return "My Attendance";
  if (pathname.includes("/settings/qr-attendance")) return "QR Attendance";
  if (pathname.includes("/attendance/qr")) return "QR Attendance";
  if (pathname.includes("/my-availability")) return "My Availability";
  if (pathname.includes("/operations-history")) return "Operations History";
  if (pathname.includes("/requests")) return "Requests";
  if (pathname.includes("/cover-requests")) return "Cover Requests";
  if (pathname.includes("/workwear")) return "Workwear Requests";
  if (pathname.includes("/staff")) return "My Staff";
  if (pathname.includes("/roster")) return "Roster";
  if (pathname.includes("/stock-log")) return "Stock Log";
  if (pathname.includes("/inventory")) return "Inventory";
  if (pathname.includes("/orders")) return "Orders";
  if (pathname.includes("/incidents")) return "Incidents";
  if (pathname.includes("/workwear")) return "Workwear";
  if (pathname.includes("/audits")) return "Audit Reports";
  if (pathname.includes("/audit-logs")) return "Audit Logs";
  if (pathname.includes("/profile")) return "Profile";
  if (pathname.includes("/settings")) return "Settings";
  if (pathname.includes("/vendor-setup")) return "Vendors";
  if (pathname.includes("/product-catalog")) return "Product Catalogue";
  if (pathname.includes("/vendor-pricing")) return "Vendor Pricing";
  return "Branch Manager";
}


function isBranchManagerNavActive(pathname: string, path: string) {
  if (path === "/branch-manager/requests") {
    return (
      isPathActive(pathname, path) ||
      isPathActive(pathname, "/branch-manager/cover-requests") ||
      isPathActive(pathname, "/branch-manager/workwear") ||
      isPathActive(pathname, "/branch-manager/manual-signin-requests")
    );
  }
  return isPathActive(pathname, path);
}


function isPathActive(pathname: string, path: string) {
  if (path === "/branch-manager") {
    return pathname === path;
  }
  return pathname === path || pathname.startsWith(`${path}/`);
}
