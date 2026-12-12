import {
  AlertCircle,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Eye,
  Info,
  PackageCheck,
  RefreshCw,
  Search,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationsRead,
} from "../../services/notificationService";
import type { NotificationItem, NotificationSeverity } from "../../types/notification";
import { BERLIN_TIME_ZONE, formatBerlinDateTime, getBerlinToday } from "../../utils/dateTime";


type NotificationFilter = "all" | "unread" | "read";


export default function OperationsManagerNotificationsPage() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [search, setSearch] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState("");

  async function loadNotifications(nextFilter = filter, options: { initial?: boolean } = {}) {
    if (options.initial) {
      setIsLoading(true);
    } else {
      setIsRefreshing(true);
    }
    setError("");
    try {
      const isRead =
        nextFilter === "read" ? true : nextFilter === "unread" ? false : undefined;
      const response = await listNotifications(isRead, 100, 0);
      setNotifications(stableSortNotifications(response.items));
      setUnreadCount(response.unread_count);
      setTotalCount(response.total ?? response.items.length);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load notifications.",
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }

  useEffect(() => {
    void loadNotifications(filter, { initial: true });
  }, []);

  useEffect(() => {
    void loadNotifications(filter);
  }, [filter]);

  const visibleNotifications = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return notifications;
    return notifications.filter((notification) =>
      [
        notification.title,
        notification.message,
        notification.type,
        notification.branch_name ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [notifications, search]);

  const todayCount = useMemo(
    () => notifications.filter((notification) => isToday(notification.created_at)).length,
    [notifications],
  );
  const actionRequiredCount = useMemo(
    () =>
      notifications.filter(
        (notification) =>
          !notification.is_read &&
          (notification.severity === "WARNING" || notification.severity === "CRITICAL"),
      ).length,
    [notifications],
  );

  async function openNotification(notification: NotificationItem) {
    if (!notification.is_read) {
      await markRead([notification.id]);
    }
    const targetUrl = operationsManagerTargetUrl(notification);
    if (targetUrl) {
      navigate(targetUrl);
    }
  }

  async function markRead(notificationIds: string[]) {
    try {
      const nextUnreadCount = await markNotificationsRead(notificationIds);
      setUnreadCount(nextUnreadCount);
      setNotifications((current) =>
        current.map((notification) =>
          notificationIds.includes(notification.id)
            ? {
                ...notification,
                is_read: true,
                read_at: notification.read_at ?? new Date().toISOString(),
              }
            : notification,
        ),
      );
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to mark notification as read.",
      );
    }
  }

  async function markAllRead() {
    try {
      const nextUnreadCount = await markAllNotificationsRead();
      setUnreadCount(nextUnreadCount);
      setNotifications((current) =>
        current.map((notification) => ({
          ...notification,
          is_read: true,
          read_at: notification.read_at ?? new Date().toISOString(),
        })),
      );
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to mark all notifications as read.",
      );
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
              Operations alerts
            </p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-gray-950">
              Notifications
            </h1>
            <p className="mt-2 max-w-2xl text-sm font-semibold text-gray-500">
              View system alerts and action updates assigned to you.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-black text-gray-700 transition hover:bg-gray-50 disabled:opacity-60"
              disabled={isRefreshing}
              type="button"
              onClick={() => loadNotifications(filter)}
            >
              <RefreshCw className={isRefreshing ? "animate-spin" : ""} size={16} />
              Refresh
            </button>
            <button
              className="inline-flex items-center gap-2 rounded-xl border border-[#C0392B] bg-[#C0392B] px-4 py-2 text-sm font-black text-white transition hover:bg-[#A93226] disabled:opacity-60"
              disabled={unreadCount === 0}
              type="button"
              onClick={markAllRead}
            >
              <CheckCircle2 size={16} />
              Mark all as read
            </button>
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Total" value={totalCount} tone="neutral" />
        <SummaryCard label="Unread" value={unreadCount} tone="amber" />
        <SummaryCard label="Today" value={todayCount} tone="blue" />
        <SummaryCard label="Action Required" value={actionRequiredCount} tone="red" />
      </section>

      <section className="rounded-3xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-100 p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="grid w-full max-w-md grid-cols-3 rounded-2xl bg-gray-100 p-1">
              <FilterButton active={filter === "all"} onClick={() => setFilter("all")}>
                All
              </FilterButton>
              <FilterButton active={filter === "unread"} onClick={() => setFilter("unread")}>
                Unread
              </FilterButton>
              <FilterButton active={filter === "read"} onClick={() => setFilter("read")}>
                Read
              </FilterButton>
            </div>
            <label className="relative w-full xl:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={17} />
              <input
                className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-10 pr-3 text-sm font-semibold text-gray-900 outline-none transition focus:border-[#E8B96A] focus:ring-2 focus:ring-[#E8B96A]/20"
                placeholder="Search notifications"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
          </div>
        </div>

        {error ? (
          <div className="mx-4 mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
            {error}
          </div>
        ) : null}

        <div className="p-4">
          {isLoading ? (
            <div className="space-y-3">
              {[0, 1, 2, 3].map((item) => (
                <div className="h-28 animate-pulse rounded-2xl bg-gray-100" key={item} />
              ))}
            </div>
          ) : visibleNotifications.length ? (
            <div className="space-y-3">
              {visibleNotifications.map((notification) => (
                <NotificationRow
                  key={notification.id}
                  notification={notification}
                  onMarkRead={() => markRead([notification.id])}
                  onOpen={() => openNotification(notification)}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-gray-200 p-12 text-center">
              <Bell className="mx-auto text-[#E8B96A]" size={34} />
              <h2 className="mt-4 text-lg font-black text-gray-950">No notifications yet</h2>
              <p className="mt-1 text-sm font-semibold text-gray-500">
                System alerts and discrepancy updates will appear here.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}


function NotificationRow({
  notification,
  onMarkRead,
  onOpen,
}: {
  notification: NotificationItem;
  onMarkRead: () => void;
  onOpen: () => void;
}) {
  const visual = notificationVisual(notification.severity, notification.type);
  const Icon = visual.icon;
  const targetUrl = operationsManagerTargetUrl(notification);
  return (
    <article
      className={[
        "group rounded-2xl border bg-white p-4 transition hover:bg-gray-50/80",
        notification.is_read
          ? "border-gray-200"
          : "border-[#E8B96A]/45 border-l-4 bg-[#FFF8ED]",
      ].join(" ")}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <button
          className="flex min-w-0 flex-1 gap-4 text-left"
          type="button"
          onClick={onOpen}
        >
          <span className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${visual.className}`}>
            <Icon size={20} />
          </span>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2">
              {!notification.is_read ? (
                <span className="h-2.5 w-2.5 rounded-full bg-[#C0392B]" />
              ) : null}
              <span className="text-base font-black text-gray-950">{notification.title}</span>
              <SeverityBadge severity={notification.severity} />
              <span className="rounded-full bg-gray-100 px-2 py-1 text-[11px] font-black text-gray-600">
                {notification.is_read ? "Read" : "Unread"}
              </span>
            </span>
            <span className="mt-1 block text-sm font-semibold leading-6 text-gray-600">
              {notification.message}
            </span>
            <span className="mt-3 flex flex-wrap items-center gap-2 text-xs font-bold text-gray-500">
              <span className="rounded-full bg-gray-100 px-2 py-1">
                {notification.branch_name ?? "Organisation Wide"}
              </span>
              <span>{formatDateTime(notification.created_at)}</span>
              <span>{relativeTime(notification.created_at)}</span>
            </span>
          </span>
        </button>
        <div className="flex shrink-0 flex-wrap gap-2 lg:justify-end">
          {!notification.is_read ? (
            <button
              className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-black text-gray-700 transition hover:bg-gray-50"
              type="button"
              onClick={onMarkRead}
            >
              Mark read
            </button>
          ) : null}
          <button
            className="inline-flex items-center gap-2 rounded-xl border SKIP transition hover:bg-[#C0392B]/5 disabled:border-gray-200 disabled:text-gray-400"
            disabled={!targetUrl}
            type="button"
            onClick={onOpen}
          >
            <Eye size={14} />
            View
          </button>
        </div>
      </div>
    </article>
  );
}


function SummaryCard({
  label,
  tone,
  value,
}: {
  label: string;
  tone: "amber" | "blue" | "neutral" | "red";
  value: number;
}) {
  const className =
    tone === "amber"
      ? "border-amber-200 bg-amber-50 text-amber-700"
      : tone === "blue"
        ? "border-blue-200 bg-blue-50 text-blue-700"
        : tone === "red"
          ? "border-red-200 bg-red-50 text-red-700"
          : "border-gray-200 bg-white text-gray-950";
  return (
    <div className={`rounded-2xl border p-5 shadow-sm ${className}`}>
      <p className="text-xs font-black uppercase tracking-wide opacity-75">{label}</p>
      <p className="mt-2 text-3xl font-black">{value}</p>
    </div>
  );
}


function FilterButton({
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
        "rounded-xl px-3 py-2 text-sm font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8B96A]/40",
        active
          ? "border border-[#E7B067] bg-[#FFF4E5] text-[#8A4B08] shadow-sm"
          : "text-gray-600 hover:bg-white hover:text-gray-950",
      ].join(" ")}
      type="button"
      onClick={onClick}
    >
      {children}
    </button>
  );
}


function SeverityBadge({ severity }: { severity: NotificationSeverity }) {
  const className =
    severity === "CRITICAL"
      ? "bg-red-50 text-red-700 ring-red-200"
      : severity === "WARNING"
        ? "bg-amber-50 text-amber-700 ring-amber-200"
        : severity === "SUCCESS"
          ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
          : "bg-blue-50 text-blue-700 ring-blue-200";
  return (
    <span className={`rounded-full px-2 py-1 text-[11px] font-black ring-1 ${className}`}>
      {formatStatus(severity)}
    </span>
  );
}


function notificationVisual(
  severity: NotificationSeverity,
  type?: string,
): {
  className: string;
  icon: LucideIcon;
} {
  if (type?.startsWith("INVENTORY_")) {
    return {
      className:
        severity === "SUCCESS"
          ? "bg-emerald-50 text-emerald-700"
          : severity === "CRITICAL"
            ? "bg-red-50 text-red-700"
            : "bg-amber-50 text-amber-700",
      icon: PackageCheck,
    };
  }
  if (severity === "CRITICAL") {
    return { className: "bg-red-50 text-red-700", icon: AlertTriangle };
  }
  if (severity === "WARNING") {
    return { className: "bg-amber-50 text-amber-700", icon: AlertCircle };
  }
  if (severity === "SUCCESS") {
    return { className: "bg-emerald-50 text-emerald-700", icon: CheckCircle2 };
  }
  return { className: "bg-blue-50 text-blue-700", icon: Info };
}


function operationsManagerTargetUrl(notification: NotificationItem) {
  const caseId = notification.metadata?.discrepancy_case_id;
  if (
    typeof caseId === "string" &&
    (notification.type === "INVENTORY_RECEIVING_DISCREPANCY" ||
      notification.type === "INVENTORY_DISCREPANCY_UNIT_RESTORED")
  ) {
    return `/operations-manager/inventory?tab=discrepancy&case=${caseId}`;
  }
  if (notification.target_url?.startsWith("/super-admin/inventory")) {
    return "/operations-manager/inventory";
  }
  if (!notification.target_url) return "";
  return notification.target_url.startsWith("/")
    ? notification.target_url
    : `/${notification.target_url}`;
}


function stableSortNotifications(items: NotificationItem[]) {
  return [...items].sort((first, second) => {
    const dateDiff = new Date(second.created_at).getTime() - new Date(first.created_at).getTime();
    if (dateDiff !== 0) return dateDiff;
    return second.id.localeCompare(first.id);
  });
}


function isToday(value: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: BERLIN_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value)) === getBerlinToday();
}


function formatDateTime(value: string) {
  return formatBerlinDateTime(value);
}


function relativeTime(value: string) {
  const timestamp = new Date(value).getTime();
  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 60) return "Just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} ${diffMinutes === 1 ? "minute" : "minutes"} ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} ${diffHours === 1 ? "hour" : "hours"} ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} ${diffDays === 1 ? "day" : "days"} ago`;
  return formatDateTime(value);
}


function formatStatus(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
