import {
  Boxes,
  CalendarDays,
  Clock,
  Home,
  Package,
  Search,
  UserCircle,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";

import GlobalSearch from "../components/GlobalSearch";
import NotificationBell from "../components/notifications/NotificationBell";
import { useAuth } from "../services/AuthContext";


const navItems: Array<{ icon: LucideIcon; label: string; path: string }> = [
  { icon: Home,         label: "Home",         path: "/staff" },
  { icon: Boxes,        label: "Stock",        path: "/staff/stock" },
  { icon: CalendarDays, label: "Roster",       path: "/staff/roster" },
  { icon: Clock,        label: "Availability", path: "/staff/availability" },
  { icon: Package,      label: "Requests",     path: "/staff/requests" },
  { icon: UserCircle,   label: "Profile",      path: "/staff/profile" },
];


export default function StaffLayout() {
  const location = useLocation();
  const { user } = useAuth();
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  return (
    /* Desktop: centered phone shell on dark bg. Mobile: full screen */
    <div className="flex min-h-screen items-center justify-center bg-[#1A0F0F] md:bg-[#1A0F0F]">
      <div
        className="relative flex flex-col overflow-hidden bg-[#F5F5F0]"
        style={{
          width: "100%",
          maxWidth: "430px",
          height: "100dvh",
        }}
      >

        {/* ── Gradient header ── */}
        <header
          className="relative shrink-0 px-4 pb-3"
          style={{
            background: "linear-gradient(135deg, #4A1020 0%, #6B1E2E 60%, #8B3040 100%)",
            paddingTop: "calc(env(safe-area-inset-top, 12px) + 10px)",
          }}
        >
          {/* Decorative circle — clipped within its own layer so the header stays overflow-visible for dropdowns */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-none">
            <div
              className="absolute -right-8 -top-8 h-28 w-28 rounded-full opacity-10"
              style={{ background: "#E8A820" }}
            />
          </div>

          <div className="relative flex items-center justify-between">
            <div className="flex items-center gap-3">
              {/* Avatar */}
              {user?.profile_image_url ? (
                <img
                  alt={user.full_name}
                  className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-white/30"
                  src={`${import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000"}${user.profile_image_url}`}
                />
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20 text-sm font-black text-white ring-2 ring-white/30">
                  {initials(user?.full_name)}
                </div>
              )}
              <div>
                <p className="font-lora text-[17px] font-bold leading-tight text-white">
                  {greeting()}, {firstName(user?.full_name)} 👋
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                aria-label="Search"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur transition active:bg-white/25"
                type="button"
                onClick={() => setIsSearchOpen(true)}
              >
                <Search size={15} strokeWidth={2.2} />
              </button>
              <NotificationBell variant="light" bellClassName="h-8 w-8 rounded-full bg-white/15 text-white backdrop-blur border-transparent hover:bg-white/25" />
            </div>
          </div>
        </header>

        {/* ── Scrollable content ── */}
        <main className="flex-1 overflow-y-auto overscroll-contain">
          <div className="px-3 py-4 pb-6">
            <Outlet />
          </div>
        </main>

        {/* ── Bottom navigation ── */}
        <nav
          className="shrink-0 bg-white"
          style={{
            boxShadow: "0 -1px 0 rgba(0,0,0,0.08), 0 -4px 16px rgba(0,0,0,0.06)",
            paddingBottom: "env(safe-area-inset-bottom, 4px)",
          }}
        >
          <div className="grid grid-cols-6">
            {navItems.map((item) => (
              <NavLink
                className={({ isActive }) =>
                  [
                    "flex flex-col items-center justify-center gap-0.5 pt-2 pb-1.5 text-[9px] font-bold tracking-wide transition-colors",
                    isActive ? "text-[#6B1E2E]" : "text-[#9CA3AF]",
                  ].join(" ")
                }
                end={item.path === "/staff"}
                key={item.path}
                to={item.path}
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={[
                        "flex h-8 w-8 items-center justify-center rounded-xl transition-all duration-200",
                        isActive
                          ? "bg-[#6B1E2E] text-white shadow-sm shadow-[#6B1E2E]/40"
                          : "text-[#9CA3AF]",
                      ].join(" ")}
                    >
                      <item.icon size={17} strokeWidth={isActive ? 2.5 : 2} />
                    </span>
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>
      </div>

      <GlobalSearch
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
      />
    </div>
  );
}


function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function firstName(fullName?: string) {
  return fullName?.split(" ")[0] ?? "there";
}

function initials(fullName?: string) {
  if (!fullName) return "?";
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
