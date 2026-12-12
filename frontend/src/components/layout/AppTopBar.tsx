import { Search } from "lucide-react";
import {
  useEffect,
  useState,
  type ReactNode,
} from "react";

import GlobalSearch from "../GlobalSearch";
import NotificationBell from "../notifications/NotificationBell";
import AvatarInitials from "../ui/AvatarInitials";
import { useAuth } from "../../services/AuthContext";


type AppTopBarProps = {
  title: string;
  subtitle?: string;
  variant?: "light" | "dark";
  showSearch?: boolean;
  showNotifications?: boolean;
  className?: string;
  leading?: ReactNode;
};


export default function AppTopBar({
  className = "",
  showNotifications = true,
  showSearch = true,
  leading,
  subtitle,
  title,
  variant = "light",
}: AppTopBarProps) {
  const { user } = useAuth();
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const isDark = variant === "dark";
  const wrapperClass = isDark
    ? "border-white/[0.06] bg-[#0A0A0A]/95 text-[#F5F5F5]"
    : "border-gray-200 bg-white/95 text-gray-950 shadow-sm";
  const iconButtonClass = isDark
    ? "border-white/[0.07] bg-[#141414] text-[#F5F5F5]/65 hover:border-[#E8B96A]/50 hover:text-[#E8B96A] focus:ring-[#E8B96A]/25"
    : "border-gray-200 bg-white text-[#6B7280] hover:border-[#E8B96A]/60 hover:text-[#3D0F0F] focus:ring-[#E8B96A]/35";

  useEffect(() => {
    if (!showSearch) return;

    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsSearchOpen(true);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showSearch]);

  return (
    <>
      <header
        className={[
          "sticky top-0 z-20 border-b px-4 py-4 backdrop-blur sm:px-6 lg:px-8",
          wrapperClass,
          className,
        ].join(" ")}
      >
        <div className="flex min-w-0 items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            {leading ? <div className="shrink-0">{leading}</div> : null}
            <div className="min-w-0">
              <h1 className="truncate text-xl font-extrabold tracking-tight">
                {title}
              </h1>
              {subtitle ? (
                <p
                  className={[
                    "mt-1 truncate text-sm",
                    isDark ? "text-[#F5F5F5]/50" : "text-gray-500",
                  ].join(" ")}
                >
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {showSearch ? (
              <button
                aria-label="Search"
                className={[
                  "inline-flex h-10 w-10 items-center justify-center rounded-full border transition focus:outline-none focus:ring-2",
                  iconButtonClass,
                ].join(" ")}
                type="button"
                onClick={() => setIsSearchOpen(true)}
              >
                <Search size={18} />
              </button>
            ) : null}
            {showNotifications ? (
              <NotificationBell variant={isDark ? "dark" : "light"} />
            ) : null}
            <div className="flex min-w-0 items-center gap-3">
              <AvatarInitials
                imageUrl={user?.profile_image_url}
                name={user?.full_name}
                size="md"
              />
              <div className="hidden min-w-0 text-right md:block">
                <p className="max-w-[180px] truncate text-sm font-bold">
                  {user?.full_name ?? "IBC User"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <GlobalSearch
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
      />
    </>
  );
}
