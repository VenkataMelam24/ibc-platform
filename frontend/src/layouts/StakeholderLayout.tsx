import { BarChart3, History, Home, LogOut, ScrollText, UserCircle, type LucideIcon } from "lucide-react";
import { NavLink, useNavigate } from "react-router-dom";
import type { ReactNode } from "react";

import AppTopBar from "../components/layout/AppTopBar";
import { useAuth } from "../services/AuthContext";


const navItems: Array<{ icon: LucideIcon; label: string; path: string }> = [
  { icon: Home, label: "Dashboard", path: "/stakeholder" },
  { icon: History, label: "Operations History", path: "/stakeholder/operations-history" },
  { icon: BarChart3, label: "Audit Reports", path: "/stakeholder/audits" },
  { icon: ScrollText, label: "Audit Logs", path: "/stakeholder/audit-logs" },
  { icon: UserCircle, label: "Profile", path: "/stakeholder/profile" },
];


export default function StakeholderLayout({
  children,
  subtitle,
  title,
}: {
  children: ReactNode;
  subtitle?: string;
  title: string;
}) {
  const { logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <main className="light-platform min-h-screen bg-gray-50 text-gray-900">
      <AppTopBar
        showNotifications
        showSearch
        subtitle={subtitle}
        title={title}
        variant="light"
      />

      <div className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 overflow-x-auto px-4 sm:px-6 lg:px-8">
          <nav className="flex min-w-0 items-center gap-1">
            {navItems.map((item) => (
              <NavLink
                className={({ isActive }) =>
                  [
                    "inline-flex h-12 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-bold transition",
                    isActive
                      ? "border-[#C0392B] text-[#3D0F0F]"
                      : "border-transparent text-gray-500 hover:text-gray-900",
                  ].join(" ")
                }
                end={item.path === "/stakeholder"}
                key={item.path}
                to={item.path}
              >
                <item.icon size={16} strokeWidth={2.2} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          <button
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm font-bold text-gray-600 transition hover:border-[#E8B96A]/60 hover:text-[#3D0F0F]"
            type="button"
            onClick={handleLogout}
          >
            <LogOut size={15} />
            Logout
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
        {children}
      </div>
    </main>
  );
}
