import {
  Activity,
  BarChart3,
  ListOrdered,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  GitBranch,
  Handshake,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PackagePlus,
  RotateCcw,
  ScrollText,
  Search,
  Settings,
  TrendingUp,
  UserCircle,
  UserPlus,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import GlobalSearch from "../components/GlobalSearch";
import NotificationBell from "../components/notifications/NotificationBell";
import AvatarInitials from "../components/ui/AvatarInitials";
import { useAuth } from "../services/AuthContext";
import ComingNextVersion from "../components/ComingNextVersion";
import {
  getAppSettings,
  isLockedPath,
  lockedAdminPaths,
  NEXT_VERSION_LABEL,
  type AppSettings,
} from "../services/appSettingsService";
import { getAdminDashboardTitle, getRoleDisplayName } from "../utils/roleDisplay";


const STOCK_LOG_PATH = "/super-admin/stock-log";

type NavigationItem = {
  icon: LucideIcon;
  label: string;
  path: string;
};

const navigationGroups: Array<{
  label: string;
  items: NavigationItem[];
}> = [
  {
    label: "Overview",
    items: [
      { icon: LayoutDashboard, label: "Dashboard", path: "/super-admin" },
      {
        icon: Activity,
        label: "Today's Operations",
        path: "/super-admin/operations/today",
      },
    ],
  },
  {
    label: "Management",
    items: [
      { icon: GitBranch, label: "Branches", path: "/super-admin/branches" },
      { icon: Users, label: "Users", path: "/super-admin/users" },
      { icon: UserPlus, label: "Hire Requests", path: "/super-admin/hire-requests" },
      {
        icon: Handshake,
        label: "Stakeholders",
        path: "/super-admin/stakeholders",
      },
    ],
  },
  {
    label: "Operations",
    items: [
      { icon: CalendarDays, label: "Roster", path: "/super-admin/roster" },
      { icon: History, label: "Operations History", path: "/super-admin/operations-history" },
      { icon: ClipboardCheck, label: "Audit Reports", path: "/super-admin/audits" },
      { icon: Package, label: "Inventory", path: "/super-admin/inventory" },
      { icon: PackagePlus, label: "Receive Delivery", path: "/super-admin/inventory/receive" },
      { icon: ListOrdered, label: "Stock Log", path: STOCK_LOG_PATH },
      { icon: ClipboardList, label: "Branch Orders", path: "/super-admin/inventory/orders" },
      {
        icon: RotateCcw,
        label: "Consumption Reversal",
        path: "/super-admin/inventory/consumption-reversal",
      },
      { icon: TrendingUp, label: "Sales", path: "/super-admin/sales" },
      { icon: Wallet, label: "Payroll", path: "/super-admin/payroll" },
      { icon: ScrollText, label: "Audit Logs", path: "/super-admin/audit-logs" },
      { icon: BarChart3, label: "Reports", path: "/super-admin/reports" },
    ],
  },
];

const standaloneNavigationItems: NavigationItem[] = [
  { icon: Settings, label: "Settings", path: "/super-admin/settings" },
  { icon: UserCircle, label: "Profile", path: "/super-admin/profile" },
];


export default function SuperAdminLayout({
  children,
  contentClassName = "min-h-[calc(100vh-73px)] bg-[#F8F4EC] px-4 py-6 sm:px-6 lg:px-8 lg:py-8",
  title,
  subtitle: _subtitle,
}: {
  children: ReactNode;
  contentClassName?: string;
  title: string;
  subtitle?: string;
}) {
  const { logout, user } = useAuth();
  const location = useLocation();
  const roleDisplayName = getRoleDisplayName(user?.role);
  const displayTitle =
    title === "Super Admin Dashboard" ? getAdminDashboardTitle(user?.role) : title;
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isQuantityMode, setIsQuantityMode] = useState(false);
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const lockedPaths = useMemo(() => lockedAdminPaths(appSettings), [appSettings]);
  const isOnLockedPage = isLockedPath(location.pathname, lockedPaths);
  const defaultExpandedGroups = useMemo(
    () => initialExpandedGroups(location.pathname),
    [location.pathname],
  );
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    defaultExpandedGroups,
  );

  useEffect(() => {
    setExpandedGroups(defaultExpandedGroups);
  }, [defaultExpandedGroups]);

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    getAppSettings()
      .then((settings) => {
        setAppSettings(settings);
        setIsQuantityMode(settings.stock_mode === "QUANTITY");
      })
      .catch(() => setIsQuantityMode(false));
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsSearchOpen(true);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <main className="h-screen overflow-hidden bg-[#F8F4EC] text-[#2D1F17]">
      {/* Mobile overlay */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      <div className="h-screen lg:grid lg:grid-cols-[240px_1fr]">
        <aside className={[
          "fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col overflow-hidden border-r border-[#E8A820]/15 bg-[#6B1E2E] text-[#F8F4EC] transition-transform duration-300 lg:z-30 lg:w-[240px] lg:translate-x-0",
          isMobileMenuOpen ? "translate-x-0" : "-translate-x-full",
        ].join(" ")}>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.035]"
            style={{
              backgroundImage:
                "repeating-linear-gradient(135deg, #F8F4EC 0 1px, transparent 1px 12px)",
            }}
          />

          <div className="relative shrink-0 bg-[#4A1020] px-5 py-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-lora text-2xl font-bold tracking-wide text-[#F8F4EC]">
                  IBC
                </p>
                <p className="mt-0.5 text-[11px] font-medium tracking-widest text-[#F8F4EC]/60 uppercase">
                  Indian Biryani Company
                </p>
              </div>
              <button
                aria-label="Close menu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#F8F4EC]/60 transition hover:bg-white/[0.08] hover:text-[#F8F4EC] lg:hidden"
                type="button"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <nav className="relative flex-1 overflow-y-auto overscroll-contain px-3 py-4 pb-6">
            {navigationGroups.map((group) => (
              <div
                className="mt-2 first:mt-1"
                key={group.label}
              >
                <button
                  className="mb-1 flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#E8A820]/55 transition hover:bg-white/[0.04] hover:text-[#E8A820]"
                  type="button"
                  onClick={() =>
                    setExpandedGroups((current) => ({
                      ...current,
                      [group.label]: !current[group.label],
                    }))
                  }
                >
                  <span>{group.label}</span>
                  {expandedGroups[group.label] ? (
                    <ChevronDown size={15} />
                  ) : (
                    <ChevronRight size={15} />
                  )}
                </button>
                <div
                  className={[
                    "grid gap-1 overflow-hidden transition-all duration-200",
                    expandedGroups[group.label]
                      ? "max-h-[520px] opacity-100"
                      : "max-h-0 opacity-0",
                  ].join(" ")}
                >
                  {group.items
                    // The stock log only matters when stock is tracked by quantity.
                    .filter((item) => item.path !== STOCK_LOG_PATH || isQuantityMode)
                    .map((item) =>
                      isLockedPath(item.path, lockedPaths) ? (
                        <LockedSidebarItem item={item} key={item.label} />
                      ) : (
                        <SidebarLink item={item} key={item.label} />
                      ),
                    )}
                </div>
              </div>
            ))}

          </nav>

          <div className="relative shrink-0 border-t border-[#E8A820]/15 px-3 py-3">
            <div className="grid gap-1">
              {standaloneNavigationItems.map((item) => (
                <SidebarLink item={item} key={item.label} />
              ))}
            </div>
          </div>

          <div className="relative shrink-0 border-t border-[#E8A820]/20 p-4">
            <div className="flex items-center gap-3">
              <AvatarInitials
                imageUrl={user?.profile_image_url}
                name={user?.full_name}
                size="md"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#F8F4EC]">
                  {user?.full_name}
                </p>
                <p className="truncate text-xs text-[#F8F4EC]/55">
                  {roleDisplayName}
                </p>
              </div>
            </div>
            <button
              className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#E8A820]/25 px-3 text-sm font-semibold text-[#F8F4EC] transition hover:bg-white/[0.06] hover:text-white"
              type="button"
              onClick={logout}
            >
              <LogOut size={16} />
              Logout
            </button>
            <p className="mt-4 text-center text-[11px] font-semibold text-[#F8F4EC]/35">
              v1.0
            </p>
          </div>
        </aside>

        <section className="light-platform h-screen min-w-0 overflow-y-auto overscroll-contain bg-[#F8F4EC] lg:col-start-2">
          <header className="sticky top-0 z-20 border-b border-[#D4C5B4] bg-[#F8F4EC]/95 px-4 py-4 text-[#2D1F17] backdrop-blur lg:px-8">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                {/* Hamburger — mobile only */}
                <button
                  aria-label="Open menu"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#D4C5B4] bg-white text-[#6B5E52] transition hover:bg-[#F8F4EC] lg:hidden"
                  type="button"
                  onClick={() => setIsMobileMenuOpen(true)}
                >
                  <Menu size={18} />
                </button>
                <h1 className="truncate text-lg font-bold tracking-tight text-[#2D1F17] sm:text-xl">
                  {displayTitle}
                </h1>
              </div>

              <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                <button
                  aria-label="Search"
                  className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#D4C5B4] bg-white text-[#6B7280] transition hover:border-[#E8A820]/60 hover:text-[#6B1E2E] focus:outline-none focus:ring-2 focus:ring-[#E8A820]/35 sm:h-10 sm:w-10"
                  type="button"
                  onClick={() => setIsSearchOpen(true)}
                >
                  <Search size={18} />
                </button>
                <NotificationBell />
                <div className="hidden items-center gap-3 sm:flex">
                  <AvatarInitials
                    imageUrl={user?.profile_image_url}
                    name={user?.full_name}
                    size="md"
                  />
                  <div className="hidden text-right lg:block">
                    <p className="text-sm font-semibold text-[#2D1F17]">
                      {user?.full_name}
                    </p>
                    {roleDisplayName ? (
                      <p className="text-xs text-[#6B5E52]">
                        {roleDisplayName}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </header>

          <div className={contentClassName}>
            {isOnLockedPage ? <ComingNextVersion /> : children}
          </div>
        </section>
      </div>
      <GlobalSearch
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
      />
    </main>
  );
}


function LockedSidebarItem({ item }: { item: NavigationItem }) {
  const Icon = item.icon;
  return (
    <div
      aria-disabled="true"
      className="flex cursor-not-allowed items-center gap-3 rounded-lg border-l-4 border-transparent px-3 py-3 text-sm font-semibold text-[#F8F4EC]/35"
      title="Coming in the next version"
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      <span className="shrink-0 rounded-full border border-[#E8A820]/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#E8A820]/80">
        {NEXT_VERSION_LABEL}
      </span>
    </div>
  );
}

function SidebarLink({ item }: { item: NavigationItem }) {
  const location = useLocation();
  const { user } = useAuth();
  const targetPath =
    user?.role === "IBC_ADMIN" && shouldUseAdminPath(item.path)
      ? item.path.replace("/super-admin", "/admin")
      : item.path;
  const isItemActive =
    targetPath.endsWith("/inventory")
      ? location.pathname === targetPath ||
        location.pathname.startsWith(`${targetPath}/items`)
      : targetPath.endsWith("/inventory/orders")
        ? location.pathname === targetPath ||
          location.pathname.startsWith(`${targetPath}/orders/`)
      : targetPath === "/super-admin"
        ? location.pathname === targetPath
        : location.pathname === targetPath ||
          location.pathname.startsWith(`${targetPath}/`);
  return (
    <NavLink
      className={() =>
        [
          "group relative flex items-center gap-3 rounded-lg border-l-4 px-3 py-3 text-sm font-semibold transition-all duration-200",
          isItemActive
            ? "border-[#E8A820] bg-[linear-gradient(90deg,rgba(192,57,43,0.2),transparent)] text-white"
            : "border-transparent text-[#F8F4EC]/70 hover:bg-white/[0.04] hover:text-white",
        ].join(" ")
      }
      to={targetPath}
    >
      {() => (
        <>
          <item.icon
            className={isItemActive ? "text-[#E8A820]" : ""}
            size={18}
            strokeWidth={2.2}
          />
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {item.label === "Today's Operations" ? (
            <>
              {/* TODO: Show real alert dot once operations alert count is passed into layout. */}
              <span className="hidden h-2 w-2 rounded-full bg-[#C0392B]" />
            </>
          ) : null}
        </>
      )}
    </NavLink>
  );
}


function initialExpandedGroups(pathname: string) {
  const normalizedPathname = pathname.startsWith("/admin/")
    ? pathname.replace("/admin", "/super-admin")
    : pathname;
  return navigationGroups.reduce<Record<string, boolean>>((expanded, group) => {
    const routeInGroup = group.items.some((item) =>
      item.path === "/super-admin"
        ? normalizedPathname === item.path
        : normalizedPathname.startsWith(item.path),
    );
    expanded[group.label] = group.label === "Overview" || routeInGroup;
    return expanded;
  }, {});
}


function shouldUseAdminPath(path: string) {
  return (
    path === "/super-admin/roster" ||
    path === "/super-admin/profile" ||
    path.startsWith("/super-admin/inventory")
  );
}
