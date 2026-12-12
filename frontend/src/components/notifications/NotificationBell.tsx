import {
  AlertCircle,
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle,
  ClipboardCheck,
  Info,
  LogIn,
  PackageCheck,
  Repeat,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationsRead,
} from "../../services/notificationService";
import type {
  NotificationItem,
  NotificationSeverity,
} from "../../types/notification";
import { formatBerlinDateTime } from "../../utils/dateTime";


export default function NotificationBell({
  variant = "light",
  bellClassName,
}: {
  variant?: "light" | "dark";
  bellClassName?: string;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [tab, setTab] = useState<"new" | "history">("new");
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const panelRef = useRef<HTMLDivElement | null>(null);

  async function refreshUnreadCount() {
    try {
      setUnreadCount(await getUnreadCount());
    } catch {
      setUnreadCount(0);
    }
  }

  async function loadItems(activeTab = tab) {
    setIsLoading(true);
    setError("");
    try {
      const response = await listNotifications(activeTab === "history");
      setNotifications(response.items);
      setUnreadCount(response.unread_count);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load notifications.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function handleNotificationClick(notification: NotificationItem) {
    if (!notification.is_read) {
      try {
        setUnreadCount(await markNotificationsRead([notification.id]));
      } catch {
        // Keep navigation responsive even if the read-state request fails.
      }
    }
    setIsOpen(false);
    if (notification.target_url) {
      navigate(notification.target_url);
    }
  }

  async function handleMarkRead(notification: NotificationItem) {
    try {
      setUnreadCount(await markNotificationsRead([notification.id]));
      await loadItems(tab);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to mark notification as read.",
      );
    }
  }

  async function handleMarkAllRead() {
    try {
      setUnreadCount(await markAllNotificationsRead());
      await loadItems(tab);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to mark notifications as read.",
      );
    }
  }

  useEffect(() => {
    void refreshUnreadCount();
  }, [location.pathname]);

  useEffect(() => {
    if (isOpen) {
      void loadItems(tab);
    }
  }, [isOpen, tab]);

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    function handleMouseDown(event: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [isOpen]);

  const buttonClass =
    variant === "dark"
      ? "border-neutral-700 bg-neutral-950 text-neutral-200 hover:border-amber-300/60 hover:text-amber-100 focus:ring-amber-300/30"
      : "border-gray-200 bg-white text-[#6B7280] hover:border-[#E8B96A]/60 hover:text-[#3D0F0F] focus:ring-[#E8B96A]/35";

  return (
    <div className="relative" ref={panelRef}>
      <button
        aria-label="Notifications"
        className={`relative inline-flex h-10 w-10 items-center justify-center rounded-full border transition focus:outline-none focus:ring-2 ${bellClassName ?? buttonClass}`}
        type="button"
        onClick={() => setIsOpen((current) => !current)}
      >
        <Bell size={18} />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-[#C0392B] px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </button>
      {isOpen ? (
        <NotificationPanel
          error={error}
          isLoading={isLoading}
          notifications={notifications}
          onMarkAllRead={handleMarkAllRead}
          onMarkRead={handleMarkRead}
          onNotificationClick={handleNotificationClick}
          onRetry={() => loadItems(tab)}
          onTabChange={setTab}
          tab={tab}
          unreadCount={unreadCount}
        />
      ) : null}
    </div>
  );
}


function NotificationPanel({
  error,
  isLoading,
  notifications,
  onMarkAllRead,
  onMarkRead,
  onNotificationClick,
  onRetry,
  onTabChange,
  tab,
  unreadCount,
}: {
  error: string;
  isLoading: boolean;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  onMarkRead: (notification: NotificationItem) => void;
  onNotificationClick: (notification: NotificationItem) => void;
  onRetry: () => void;
  onTabChange: (tab: "new" | "history") => void;
  tab: "new" | "history";
  unreadCount: number;
}) {
  return (
    <aside className="absolute right-0 top-12 z-50 w-[min(92vw,390px)] overflow-hidden rounded-2xl border border-gray-200 bg-white text-gray-950 shadow-2xl shadow-gray-900/15">
      <div className="border-b border-gray-100 px-5 py-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-gray-950">
              Notifications
            </h2>
            <p className="mt-1 text-xs font-semibold text-[#6B7280]">
              {unreadCount} unread {unreadCount === 1 ? "notification" : "notifications"}
            </p>
          </div>
          {tab === "new" && unreadCount > 0 ? (
            <button
              className="text-xs font-extrabold text-[#C0392B] hover:text-[#A93226]"
              type="button"
              onClick={onMarkAllRead}
            >
              Mark all as read
            </button>
          ) : null}
        </div>
        <div className="mt-4 grid grid-cols-2 rounded-xl bg-gray-100 p-1">
          <TabButton active={tab === "new"} onClick={() => onTabChange("new")}>
            New
          </TabButton>
          <TabButton
            active={tab === "history"}
            onClick={() => onTabChange("history")}
          >
            History
          </TabButton>
        </div>
      </div>

      <div className="max-h-[520px] overflow-y-auto p-3">
        {error ? (
          <div className="rounded-xl border border-[#C0392B]/20 bg-[#C0392B]/10 p-4">
            <p className="text-sm font-semibold text-[#C0392B]">{error}</p>
            <button
              className="mt-3 text-xs font-extrabold text-[#C0392B] underline"
              type="button"
              onClick={onRetry}
            >
              Retry
            </button>
          </div>
        ) : null}

        {isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((item) => (
              <div
                className="h-24 animate-pulse rounded-xl bg-gray-100"
                key={item}
              />
            ))}
          </div>
        ) : notifications.length > 0 ? (
          <div className="space-y-2">
            {notifications.map((notification) => (
              <NotificationCard
                key={notification.id}
                notification={notification}
                onClick={() => onNotificationClick(notification)}
                onMarkRead={() => onMarkRead(notification)}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-gray-200 p-6 text-center">
            <Bell className="mx-auto text-[#E8B96A]" size={26} />
            <p className="mt-3 text-sm font-extrabold text-gray-950">
              {tab === "new" ? "No new notifications" : "No notification history yet"}
            </p>
          </div>
        )}
      </div>
    </aside>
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
      className={[
        "rounded-lg px-3 py-2 text-xs font-extrabold transition",
        active
          ? "bg-white text-[#3D0F0F] shadow-sm"
          : "text-[#6B7280] hover:text-[#111827]",
      ].join(" ")}
      type="button"
      onClick={onClick}
    >
      {children}
    </button>
  );
}


function NotificationCard({
  notification,
  onClick,
  onMarkRead,
}: {
  notification: NotificationItem;
  onClick: () => void;
  onMarkRead: () => void;
}) {
  const visual = notificationVisual(notification.severity, notification.type);
  const Icon = visual.icon;
  return (
    <article
      className={[
        "group cursor-pointer rounded-xl border p-4 transition hover:-translate-y-0.5 hover:shadow-md",
        notification.is_read
          ? "border-gray-100 bg-white"
          : "border-[#E8B96A]/30 bg-[#E8B96A]/[0.06]",
      ].join(" ")}
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick();
        }
      }}
    >
      <div className="flex gap-3">
        <span
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${visual.className}`}
        >
          <Icon size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm font-extrabold text-gray-950">
              {notification.title}
            </p>
            {!notification.is_read ? (
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#C0392B]" />
            ) : null}
          </div>
          <p className="mt-1 text-sm leading-5 text-[#6B7280]">
            {notification.message}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#6B7280]">
            <span className="rounded-full bg-gray-100 px-2 py-1">
              {notification.branch_name ?? "Organisation Wide"}
            </span>
            <span>{relativeTime(notification.created_at)}</span>
          </div>
          {!notification.is_read ? (
            <button
              className="mt-3 text-xs font-extrabold text-[#C0392B] hover:text-[#A93226]"
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onMarkRead();
              }}
            >
              Mark as read
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}


function notificationVisual(
  severity: NotificationSeverity,
  type?: string,
): {
  className: string;
  icon: LucideIcon;
} {
  if (type === "ROSTER_AVAILABILITY_CONFLICT") {
    return {
      className: "bg-[#F39C12]/10 text-[#B9770E]",
      icon: AlertTriangle,
    };
  }
  if (type === "STAFF_AVAILABILITY_REMINDER") {
    return {
      className: "bg-[#F39C12]/10 text-[#B9770E]",
      icon: CalendarClock,
    };
  }
  if (type === "ROSTER_CANCELLED") {
    return {
      className: "bg-[#E74C3C]/10 text-[#C0392B]",
      icon: AlertTriangle,
    };
  }
  if (
    type === "ROSTER_SHIFT_REMOVED" ||
    type === "ROSTER_SHIFT_ASSIGNED" ||
    type === "ROSTER_SHIFT_UPDATED"
  ) {
    return {
      className:
        type === "ROSTER_SHIFT_ASSIGNED"
          ? "bg-[#27AE60]/10 text-[#27AE60]"
          : type === "ROSTER_SHIFT_UPDATED"
            ? "bg-[#F39C12]/10 text-[#B9770E]"
          : "bg-[#F39C12]/10 text-[#B9770E]",
      icon: CalendarClock,
    };
  }
  if (
    type === "ROSTER_COVER_REQUEST" ||
    type === "ROSTER_COVER_REQUEST_APPROVED" ||
    type === "ROSTER_COVER_REQUEST_REJECTED" ||
    type === "ROSTER_COVER_REQUEST_APPLIED"
  ) {
    return {
      className:
        type === "ROSTER_COVER_REQUEST_APPLIED" ||
        type === "ROSTER_COVER_REQUEST_APPROVED"
          ? "bg-[#27AE60]/10 text-[#27AE60]"
          : type === "ROSTER_COVER_REQUEST_REJECTED"
            ? "bg-[#E74C3C]/10 text-[#C0392B]"
            : "bg-[#F39C12]/10 text-[#B9770E]",
      icon: type === "ROSTER_COVER_REQUEST_REJECTED" ? AlertTriangle : Repeat,
    };
  }
  if (
    type === "BRANCH_AUDIT_SUBMITTED"
  ) {
    return {
      className:
        severity === "WARNING"
          ? "bg-[#F39C12]/10 text-[#B9770E]"
          : "bg-[#2980B9]/10 text-[#2980B9]",
      icon: ClipboardCheck,
    };
  }
  if (
    type === "MANUAL_SIGNIN_REQUESTED" ||
    type === "MANUAL_SIGNIN_APPROVED" ||
    type === "MANUAL_SIGNIN_REJECTED"
  ) {
    return {
      className:
        severity === "SUCCESS"
          ? "bg-[#27AE60]/10 text-[#27AE60]"
          : severity === "CRITICAL"
            ? "bg-[#C0392B]/10 text-[#C0392B]"
            : "bg-[#F39C12]/10 text-[#B9770E]",
      icon: LogIn,
    };
  }
  if (
    type === "INVENTORY_OPENING_SCAN_PENDING" ||
    type === "INVENTORY_CLOSING_SCAN_PENDING"
  ) {
    return {
      className: "bg-[#F39C12]/10 text-[#B9770E]",
      icon: PackageCheck,
    };
  }
  if (
    type === "STAFF_ACCOUNT_CREATED_DIRECTLY" ||
    type === "HIRE_REQUEST_SUBMITTED" ||
    type === "HIRE_REQUEST_APPROVED" ||
    type === "HIRE_REQUEST_REJECTED" ||
    type === "HIRE_ACCOUNT_CREATION_REQUIRED" ||
    type === "HIRE_ACCOUNT_CREATED"
  ) {
    return {
      className:
        severity === "SUCCESS"
          ? "bg-[#27AE60]/10 text-[#27AE60]"
          : "bg-[#2980B9]/10 text-[#2980B9]",
      icon: UserPlus,
    };
  }
  if (severity === "CRITICAL") {
    return {
      className: "bg-[#C0392B]/10 text-[#C0392B]",
      icon: AlertTriangle,
    };
  }
  if (severity === "WARNING") {
    return {
      className: "bg-[#F39C12]/10 text-[#B9770E]",
      icon: AlertCircle,
    };
  }
  if (severity === "SUCCESS") {
    return {
      className: "bg-[#27AE60]/10 text-[#27AE60]",
      icon: CheckCircle,
    };
  }
  return {
    className: "bg-[#2980B9]/10 text-[#2980B9]",
    icon: Info,
  };
}


function relativeTime(value: string) {
  const timestamp = new Date(value).getTime();
  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 60) return "Just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes} ${diffMinutes === 1 ? "minute" : "minutes"} ago`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours} ${diffHours === 1 ? "hour" : "hours"} ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) {
    return `${diffDays} ${diffDays === 1 ? "day" : "days"} ago`;
  }
  return formatBerlinDateTime(value);
}
