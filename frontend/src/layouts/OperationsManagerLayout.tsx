import {
  AlertTriangle,
  Bell,
  CalendarDays,
  ClipboardCheck,
  GitBranch,
  History,
  LayoutDashboard,
  Menu,
  Package,
  Repeat,
  ScrollText,
  UserCircle,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";

import AppTopBar from "../components/layout/AppTopBar";
import AvatarInitials from "../components/ui/AvatarInitials";
import { useAuth } from "../services/AuthContext";


const navigationItems: Array<{
  icon: LucideIcon;
  label: string;
  path: string;
}> = [
  { icon: LayoutDashboard, label: "Overview", path: "/operations-manager" },
  { icon: GitBranch, label: "My Branches", path: "/operations-manager/branches" },
  { icon: History, label: "Operations History", path: "/operations-manager/operations-history" },
  { icon: ClipboardCheck, label: "Audit", path: "/operations-manager/audit" },
  { icon: AlertTriangle, label: "Incidents", path: "/operations-manager/incidents" },
  { icon: UserPlus, label: "Hire Requests", path: "/operations-manager/hire-requests" },
  { icon: CalendarDays, label: "Roster", path: "/operations-manager/roster" },
  { icon: Repeat, label: "Cover Requests", path: "/operations-manager/cover-requests" },
  { icon: Package, label: "Inventory", path: "/operations-manager/inventory" },
  { icon: Bell, label: "Notifications", path: "/operations-manager/notifications" },
  { icon: ScrollText, label: "Audit Logs", path: "/operations-manager/audit-logs" },
  { icon: UserCircle, label: "Profile", path: "/operations-manager/profile" },
];


export default function OperationsManagerLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout, user } = useAuth();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const title = operationsManagerTitle(location.pathname);

  function handleLogout() {
    logout();
    setIsDrawerOpen(false);
    navigate("/login", { replace: true });
  }

  return (
    <div
      className="min-h-screen bg-gray-50 text-gray-900"
      style={{ fontFamily: "'DM Sans', Inter, ui-sans-serif, system-ui, sans-serif" }}
    >
      <style>
        {"@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap');"}
      </style>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-gray-200 bg-white/95 px-4 py-4 text-gray-900 backdrop-blur lg:hidden">
        <div>
          <p className="text-xs font-medium text-gray-500">
            Operations Manager
          </p>
        </div>
        <button
          aria-label={isDrawerOpen ? "Close navigation" : "Open navigation"}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
          type="button"
          onClick={() => setIsDrawerOpen((current) => !current)}
        >
          {isDrawerOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </header>

      {isDrawerOpen ? (
        <button
          aria-label="Close navigation overlay"
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          type="button"
          onClick={() => setIsDrawerOpen(false)}
        />
      ) : null}

      <aside
        className={[
          "fixed inset-y-0 left-0 z-50 flex w-[240px] flex-col overflow-hidden border-r border-white/[0.07] bg-[#1A1010] shadow-2xl shadow-black/40 transition-transform duration-200 lg:translate-x-0 lg:shadow-none",
          isDrawerOpen ? "translate-x-0" : "-translate-x-full",
        ].join(" ")}
      >
        <SidebarContent
          userEmail={user?.email}
          userImageUrl={user?.profile_image_url}
          userName={user?.full_name}
          onLogout={handleLogout}
          onNavigate={() => setIsDrawerOpen(false)}
        />
      </aside>

      <main className="light-platform min-h-screen bg-gray-50 text-gray-900 lg:ml-[240px]">
        <AppTopBar
          showNotifications
          showSearch
          title={title}
          variant="light"
        />
        <div className="px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}


function SidebarContent({
  onLogout,
  onNavigate,
  userEmail,
  userImageUrl,
  userName,
}: {
  onLogout: () => void;
  onNavigate: () => void;
  userEmail?: string;
  userImageUrl?: string | null;
  userName?: string | null;
}) {
  return (
    <>
      <div className="bg-[#221515] px-5 py-5">
        <p className="font-lora text-2xl font-bold tracking-wide text-[#E8B96A]">IBC</p>
        <p className="mt-0.5 text-[11px] font-medium tracking-widest text-[#F5ECD7]/50 uppercase">
          Indian Biryani Company
        </p>
        <p className="mt-2 text-sm font-semibold text-[#F5ECD7]/75">
          Operations Manager
        </p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <div className="grid gap-1">
        {navigationItems.map((item) => (
          <NavLink
            className={({ isActive }) =>
              [
                "flex items-center gap-3 rounded-lg border-l-4 px-3 py-3 text-sm font-semibold",
                isActive
                  ? "border-[#E8B96A] bg-[#E8B96A]/[0.08] text-white"
                  : "border-transparent text-[#F5ECD7]/55 hover:bg-white/[0.04] hover:text-white",
              ].join(" ")
            }
            end={item.path === "/operations-manager"}
            key={item.path}
            to={item.path}
            onClick={onNavigate}
          >
            {({ isActive }) => (
              <>
                <item.icon
                  className={isActive ? "text-[#E8B96A]" : undefined}
                  size={18}
                  strokeWidth={2.2}
                />
                <span>{item.label}</span>
              </>
            )}
          </NavLink>
        ))}
        </div>
      </nav>

      <div className="mt-auto border-t border-white/[0.07] p-4">
        <div className="flex items-center gap-3">
          <AvatarInitials
            imageUrl={userImageUrl}
            name={userName}
            size="md"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[#F5ECD7]">
              {userName ?? "Operations Manager"}
            </p>
            <p className="text-xs font-medium text-[#F5ECD7]/45">
              Operations Manager
            </p>
          </div>
        </div>
        <button
          className="mt-4 h-10 w-full rounded-lg border border-white/[0.07] bg-[#221515] px-3 text-sm font-semibold text-[#F5ECD7] hover:border-[#E8B96A]/40 hover:bg-white/[0.04]"
          type="button"
          onClick={onLogout}
        >
          Logout
        </button>
      </div>
    </>
  );
}


function operationsManagerTitle(pathname: string) {
  if (pathname.includes("/hire-requests")) return "Hire Requests";
  if (pathname.includes("/cover-requests")) return "Cover Requests";
  if (pathname.includes("/operations-history")) return "Operations History";
  if (pathname.includes("/audit-logs")) return "Audit Logs";
  if (pathname.includes("/branches")) return "My Branches";
  if (pathname.includes("/audit")) return "Audit";
  if (pathname.includes("/incidents")) return "Incidents";
  if (pathname.includes("/roster")) return "Roster";
  if (pathname.includes("/inventory")) return "Inventory";
  if (pathname.includes("/notifications")) return "Notifications";
  if (pathname.includes("/profile")) return "Profile";
  return "Operations Manager";
}
