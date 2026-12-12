import {
  AlertTriangle,
  Bell,
  CalendarDays,
  CheckSquare,
  ClipboardCheck,
  GitBranch,
  History,
  Home,
  Inbox,
  LayoutDashboard,
  Package,
  QrCode,
  ScrollText,
  Search,
  SearchX,
  Settings,
  Shirt,
  ShoppingCart,
  UserCircle,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { useNavigate } from "react-router-dom";

import { useAuth } from "../services/AuthContext";
import { globalSearch } from "../services/searchService";
import type { UserRole } from "../types/auth";
import type { SearchGroup, SearchResult } from "../types/search";


type SearchCategory =
  | "Navigation"
  | "Attendance"
  | "Roster"
  | "Requests"
  | "Inventory"
  | "Orders"
  | "Incidents"
  | "Settings"
  | "Admin";

type SearchItem = {
  category: string;
  icon: LucideIcon;
  id: string;
  keywords: string[];
  roles: UserRole[];
  subtitle: string;
  title: string;
  url: string;
};

type SearchRecentItem = Omit<SearchItem, "roles" | "keywords"> & {
  keywords?: string[];
  role?: UserRole;
  roles?: UserRole[];
};

type DisplayItem = SearchItem | SearchRecentItem;

type DisplaySection = {
  items: DisplayItem[];
  title: string;
};

const RECENT_STORAGE_KEY = "ibc.globalSearch.recent";

const ADMIN_ROLES: UserRole[] = ["SUPER_ADMIN", "IBC_ADMIN"];

const SEARCH_ITEMS: SearchItem[] = [
  {
    id: "branch-manager-dashboard",
    title: "Dashboard",
    subtitle: "Branch overview, today, workforce, and branch activity.",
    category: "Navigation",
    url: "/branch-manager",
    icon: LayoutDashboard,
    keywords: ["dashboard", "home", "overview", "today", "workforce"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-my-attendance",
    title: "My Attendance",
    subtitle: "Scan QR to sign in or sign out for your shift.",
    category: "Attendance",
    url: "/branch-manager/my-attendance",
    icon: QrCode,
    keywords: ["attendance", "sign in", "signin", "sign out", "logout", "qr", "scan", "shift", "login"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-qr-attendance",
    title: "QR Attendance",
    subtitle: "Manage and print the branch attendance QR code.",
    category: "Settings",
    url: "/branch-manager/settings/qr-attendance",
    icon: QrCode,
    keywords: ["qr", "branch qr", "attendance qr", "scan code", "print qr", "regenerate qr", "settings"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-my-staff",
    title: "My Staff",
    subtitle: "View branch staff, today’s staff, and attendance state.",
    category: "Attendance",
    url: "/branch-manager/staff",
    icon: Users,
    keywords: ["staff", "today staff", "workforce", "attendance", "signed in", "absent", "late"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-my-availability",
    title: "My Availability",
    subtitle: "Submit your availability for next week.",
    category: "Roster",
    url: "/branch-manager/my-availability",
    icon: CalendarDays,
    keywords: ["availability", "submit availability", "next week", "schedule availability"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-roster",
    title: "Roster",
    subtitle: "Build, preview, and publish weekly rosters.",
    category: "Roster",
    url: "/branch-manager/roster",
    icon: CalendarDays,
    keywords: ["roster", "schedule", "weekly roster", "shifts", "builder", "roster view"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-requests",
    title: "Requests",
    subtitle: "Open cover, workwear, and manual sign-in requests.",
    category: "Requests",
    url: "/branch-manager/requests",
    icon: Inbox,
    keywords: ["requests", "approvals", "cover", "workwear", "manual"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-cover-requests",
    title: "Cover Requests",
    subtitle: "Review staff shift cover and cross-branch requests.",
    category: "Requests",
    url: "/branch-manager/cover-requests",
    icon: CheckSquare,
    keywords: ["cover", "cover request", "shift cover", "cross branch", "approval"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-workwear",
    title: "Workwear Requests",
    subtitle: "Review staff workwear and uniform requests.",
    category: "Requests",
    url: "/branch-manager/workwear",
    icon: Shirt,
    keywords: ["workwear", "uniform", "clothes", "request"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-manual-signin",
    title: "Manual Sign-In Requests",
    subtitle: "Approve manual attendance sign-in and sign-out exceptions.",
    category: "Requests",
    url: "/branch-manager/manual-signin-requests",
    icon: ClipboardCheck,
    keywords: ["manual", "manual sign in", "manual signin", "manual sign out", "approval", "attendance request", "qr failed"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-inventory",
    title: "Inventory",
    subtitle: "Inventory setup, live stock, replenishment, and consumed stock.",
    category: "Inventory",
    url: "/branch-manager/inventory",
    icon: Package,
    keywords: ["inventory", "stock", "live inventory", "setup", "replenishment", "cart", "consumed"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-orders",
    title: "Orders",
    subtitle: "Review branch orders and receiving work.",
    category: "Orders",
    url: "/branch-manager/orders",
    icon: ShoppingCart,
    keywords: ["orders", "branch orders", "place order", "order stock"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-incidents",
    title: "Incidents",
    subtitle: "Log and review branch incidents.",
    category: "Incidents",
    url: "/branch-manager/incidents",
    icon: AlertTriangle,
    keywords: ["incident", "issue", "report", "log incident"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-audits",
    title: "Audit Reports",
    subtitle: "Open branch audit reports.",
    category: "Admin",
    url: "/branch-manager/audits",
    icon: ClipboardCheck,
    keywords: ["audit", "audit reports", "branch audit", "inspection"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-audit-logs",
    title: "Audit Logs",
    subtitle: "View branch manager audit log activity.",
    category: "Admin",
    url: "/branch-manager/audit-logs",
    icon: ScrollText,
    keywords: ["audit logs", "logs", "activity", "history"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-operations-history",
    title: "Operations History",
    subtitle: "Review daily branch operations, attendance, sales, and activity history.",
    category: "Navigation",
    url: "/branch-manager/operations-history",
    icon: History,
    keywords: [
      "operations history",
      "daily operations",
      "branch history",
      "open close",
      "attendance history",
      "sales history",
      "past operations",
      "yesterday",
      "logs",
    ],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "branch-manager-settings",
    title: "Settings",
    subtitle: "Branch manager settings and QR attendance.",
    category: "Settings",
    url: "/branch-manager/settings",
    icon: Settings,
    keywords: ["settings", "qr attendance", "branch settings"],
    roles: ["BRANCH_MANAGER"],
  },
  {
    id: "staff-home",
    title: "Home",
    subtitle: "Staff dashboard, today’s shift, and attendance status.",
    category: "Navigation",
    url: "/staff",
    icon: Home,
    keywords: ["dashboard", "home", "shift", "attendance", "qr", "scan", "sign in", "sign out"],
    roles: ["STAFF"],
  },
  {
    id: "staff-roster",
    title: "Roster",
    subtitle: "View your weekly staff roster.",
    category: "Roster",
    url: "/staff/roster",
    icon: CalendarDays,
    keywords: ["roster", "schedule", "shift", "weekly roster"],
    roles: ["STAFF"],
  },
  {
    id: "staff-availability",
    title: "Availability",
    subtitle: "Submit next week’s availability.",
    category: "Roster",
    url: "/staff/availability",
    icon: CalendarDays,
    keywords: ["availability", "next week", "submit availability"],
    roles: ["STAFF"],
  },
  {
    id: "staff-requests",
    title: "Requests",
    subtitle: "Open cover, workwear, and manual request options.",
    category: "Requests",
    url: "/staff/requests",
    icon: Inbox,
    keywords: ["request", "cover request", "workwear", "manual request"],
    roles: ["STAFF"],
  },
  {
    id: "staff-profile",
    title: "Profile",
    subtitle: "View account and staff profile details.",
    category: "Settings",
    url: "/staff/profile",
    icon: UserCircle,
    keywords: ["profile", "account", "details"],
    roles: ["STAFF"],
  },
  {
    id: "operations-overview",
    title: "Overview",
    subtitle: "Operations manager overview and branch performance.",
    category: "Navigation",
    url: "/operations-manager",
    icon: LayoutDashboard,
    keywords: ["dashboard", "overview", "operations", "home"],
    roles: ["OPERATIONS_MANAGER"],
  },
  {
    id: "operations-branches",
    title: "My Branches",
    subtitle: "Review assigned branches and branch details.",
    category: "Navigation",
    url: "/operations-manager/branches",
    icon: Users,
    keywords: ["branches", "my branches", "stores", "branch details"],
    roles: ["OPERATIONS_MANAGER"],
  },
  {
    id: "operations-audit",
    title: "Audit",
    subtitle: "Run and review operational audits.",
    category: "Admin",
    url: "/operations-manager/audit",
    icon: ClipboardCheck,
    keywords: ["audit", "audit reports", "inspection"],
    roles: ["OPERATIONS_MANAGER"],
  },
  {
    id: "operations-incidents",
    title: "Incidents",
    subtitle: "Review incidents across assigned operations.",
    category: "Incidents",
    url: "/operations-manager/incidents",
    icon: AlertTriangle,
    keywords: ["incident", "issue", "report"],
    roles: ["OPERATIONS_MANAGER"],
  },
  {
    id: "operations-hire-requests",
    title: "Hire Requests",
    subtitle: "Review hiring requests.",
    category: "Requests",
    url: "/operations-manager/hire-requests",
    icon: UserPlus,
    keywords: ["hire", "hiring", "requests", "staff request"],
    roles: ["OPERATIONS_MANAGER"],
  },
  {
    id: "operations-roster",
    title: "Roster",
    subtitle: "Review roster coverage across operations.",
    category: "Roster",
    url: "/operations-manager/roster",
    icon: CalendarDays,
    keywords: ["roster", "schedule", "shifts"],
    roles: ["OPERATIONS_MANAGER"],
  },
  {
    id: "operations-cover-requests",
    title: "Cover Requests",
    subtitle: "Review cover requests across branches.",
    category: "Requests",
    url: "/operations-manager/cover-requests",
    icon: CheckSquare,
    keywords: ["cover", "cover requests", "approval", "cross branch"],
    roles: ["OPERATIONS_MANAGER"],
  },
  {
    id: "operations-inventory",
    title: "Inventory",
    subtitle: "Operations inventory visibility.",
    category: "Inventory",
    url: "/operations-manager/inventory",
    icon: Package,
    keywords: ["inventory", "stock", "operations inventory"],
    roles: ["OPERATIONS_MANAGER"],
  },
  {
    id: "operations-notifications",
    title: "Notifications",
    subtitle: "Operations manager notifications.",
    category: "Navigation",
    url: "/operations-manager/notifications",
    icon: Bell,
    keywords: ["notifications", "alerts", "messages"],
    roles: ["OPERATIONS_MANAGER"],
  },
  {
    id: "operations-history",
    title: "Operations History",
    subtitle: "Review daily branch operations, attendance, sales, and activity history.",
    category: "Navigation",
    url: "/operations-manager/operations-history",
    icon: History,
    keywords: [
      "operations history",
      "daily operations",
      "branch history",
      "open close",
      "attendance history",
      "sales history",
      "past operations",
      "yesterday",
      "logs",
    ],
    roles: ["OPERATIONS_MANAGER"],
  },
  {
    id: "operations-audit-logs",
    title: "Audit Logs",
    subtitle: "View operations audit log activity.",
    category: "Admin",
    url: "/operations-manager/audit-logs",
    icon: ScrollText,
    keywords: ["audit logs", "logs", "activity"],
    roles: ["OPERATIONS_MANAGER"],
  },
  {
    id: "super-dashboard",
    title: "Dashboard",
    subtitle: "Admin dashboard and overview.",
    category: "Admin",
    url: "/super-admin",
    icon: LayoutDashboard,
    keywords: ["dashboard", "home", "overview", "admin"],
    roles: ADMIN_ROLES,
  },
  {
    id: "super-todays-operations",
    title: "Today's Operations",
    subtitle: "Daily operations, missing availability, and branch status.",
    category: "Admin",
    url: "/super-admin/operations/today",
    icon: CheckSquare,
    keywords: ["today", "operations", "missing availability", "daily"],
    roles: ADMIN_ROLES,
  },
  {
    id: "super-operations-history",
    title: "Operations History",
    subtitle: "Review daily branch operations, attendance, sales, and activity history.",
    category: "Navigation",
    url: "/super-admin/operations-history",
    icon: History,
    keywords: [
      "operations history",
      "daily operations",
      "branch history",
      "open close",
      "attendance history",
      "sales history",
      "past operations",
      "yesterday",
      "logs",
    ],
    roles: ADMIN_ROLES,
  },
  {
    id: "super-branches",
    title: "Branches",
    subtitle: "Manage IBC branches.",
    category: "Admin",
    url: "/super-admin/branches",
    icon: Users,
    keywords: ["branches", "stores", "branch management"],
    roles: ADMIN_ROLES,
  },
  {
    id: "super-users",
    title: "Users",
    subtitle: "Invite and manage users.",
    category: "Admin",
    url: "/super-admin/users",
    icon: Users,
    keywords: ["users", "staff", "invite", "admin", "roles"],
    roles: ADMIN_ROLES,
  },
  {
    id: "super-hire-requests",
    title: "Hire Requests",
    subtitle: "Review hiring requests.",
    category: "Requests",
    url: "/super-admin/hire-requests",
    icon: UserPlus,
    keywords: ["hire", "hiring", "requests"],
    roles: ADMIN_ROLES,
  },
  {
    id: "super-roster",
    title: "Roster",
    subtitle: "Admin roster visibility.",
    category: "Roster",
    url: "/super-admin/roster",
    icon: CalendarDays,
    keywords: ["roster", "schedule", "shifts"],
    roles: ADMIN_ROLES,
  },
  {
    id: "super-inventory",
    title: "Inventory",
    subtitle: "Warehouse, branch inventory, and procurement.",
    category: "Inventory",
    url: "/super-admin/inventory",
    icon: Package,
    keywords: ["inventory", "warehouse", "branch inventory", "procurement", "stock"],
    roles: ADMIN_ROLES,
  },
  {
    id: "super-receive-delivery",
    title: "Receive Delivery",
    subtitle: "Receive by PO and warehouse-made stock.",
    category: "Inventory",
    url: "/super-admin/inventory/receive",
    icon: Package,
    keywords: ["receive", "delivery", "po", "vendor po", "invoice", "warehouse made"],
    roles: ADMIN_ROLES,
  },
  {
    id: "super-branch-orders",
    title: "Branch Orders",
    subtitle: "Review branch inventory orders.",
    category: "Orders",
    url: "/super-admin/inventory/orders",
    icon: ShoppingCart,
    keywords: ["orders", "branch orders", "packing", "dispatch"],
    roles: ADMIN_ROLES,
  },
  {
    id: "super-consumption-reversal",
    title: "Consumption Reversal",
    subtitle: "Review and reverse consumed inventory.",
    category: "Inventory",
    url: "/super-admin/inventory/consumption-reversal",
    icon: Package,
    keywords: ["consumption", "reversal", "consumed inventory"],
    roles: ADMIN_ROLES,
  },
  {
    id: "super-audit-reports",
    title: "Audit Reports",
    subtitle: "Review branch audit reports.",
    category: "Admin",
    url: "/super-admin/audits",
    icon: ClipboardCheck,
    keywords: ["audit", "audit reports", "branch audit"],
    roles: ADMIN_ROLES,
  },
  {
    id: "super-audit-logs",
    title: "Audit Logs",
    subtitle: "View admin audit logs.",
    category: "Admin",
    url: "/super-admin/audit-logs",
    icon: ScrollText,
    keywords: ["audit logs", "logs", "activity"],
    roles: ADMIN_ROLES,
  },
  {
    id: "stakeholder-dashboard",
    title: "Dashboard",
    subtitle: "Stakeholder dashboard and overview.",
    category: "Navigation",
    url: "/stakeholder",
    icon: LayoutDashboard,
    keywords: ["dashboard", "home", "stakeholder", "overview"],
    roles: ["STAKEHOLDER"],
  },
  {
    id: "stakeholder-operations-history",
    title: "Operations History",
    subtitle: "Review daily branch operations, attendance, sales, and activity history.",
    category: "Navigation",
    url: "/stakeholder/operations-history",
    icon: History,
    keywords: [
      "operations history",
      "daily operations",
      "branch history",
      "open close",
      "attendance history",
      "sales history",
      "past operations",
      "yesterday",
      "logs",
    ],
    roles: ["STAKEHOLDER"],
  },
  {
    id: "stakeholder-audits",
    title: "Audit Reports",
    subtitle: "Stakeholder audit reports.",
    category: "Admin",
    url: "/stakeholder/audits",
    icon: ClipboardCheck,
    keywords: ["audit", "audits", "reports"],
    roles: ["STAKEHOLDER"],
  },
  {
    id: "stakeholder-audit-logs",
    title: "Audit Logs",
    subtitle: "Stakeholder audit logs.",
    category: "Admin",
    url: "/stakeholder/audit-logs",
    icon: ScrollText,
    keywords: ["audit logs", "logs", "activity"],
    roles: ["STAKEHOLDER"],
  },
];

const QUICK_ACTIONS_BY_ROLE: Record<UserRole, string[]> = {
  SUPER_ADMIN: [
    "super-dashboard",
    "super-users",
    "super-branches",
    "super-todays-operations",
    "super-audit-logs",
  ],
  IBC_ADMIN: [
    "super-dashboard",
    "super-users",
    "super-branches",
    "super-todays-operations",
    "super-audit-logs",
  ],
  OPERATIONS_MANAGER: [
    "operations-overview",
    "operations-branches",
    "operations-roster",
    "operations-incidents",
    "operations-audit-logs",
  ],
  BRANCH_MANAGER: [
    "branch-manager-my-attendance",
    "branch-manager-roster",
    "branch-manager-requests",
    "branch-manager-inventory",
    "branch-manager-incidents",
  ],
  STAKEHOLDER: [
    "stakeholder-dashboard",
    "stakeholder-audits",
    "stakeholder-audit-logs",
  ],
  STAFF: [
    "staff-home",
    "staff-roster",
    "staff-availability",
    "staff-requests",
  ],
};

const CATEGORY_ORDER: SearchCategory[] = [
  "Navigation",
  "Attendance",
  "Roster",
  "Requests",
  "Inventory",
  "Orders",
  "Incidents",
  "Settings",
  "Admin",
];

const BACKEND_SEARCH_DEBOUNCE_MS = 250;
const BACKEND_SEARCH_MIN_LENGTH = 2;

const BACKEND_ICON_MAP: Record<string, LucideIcon> = {
  ClipboardCheck,
  GitBranch,
  Package,
  ShoppingCart,
  Users,
};


export default function GlobalSearch({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recentItems, setRecentItems] = useState<SearchRecentItem[]>(() => loadRecentItems());
  const [backendGroups, setBackendGroups] = useState<SearchGroup[]>([]);
  const [backendError, setBackendError] = useState("");
  const [isBackendLoading, setIsBackendLoading] = useState(false);

  const role = user?.role;
  const roleItems = useMemo(() => {
    if (!role) return [];
    return SEARCH_ITEMS.filter((item) => item.roles.includes(role)).map((item) =>
      role === "IBC_ADMIN" ? withAdminUrl(item) : item,
    );
  }, [role]);

  const normalizedQuery = normalizeText(query);

  const sections = useMemo<DisplaySection[]>(() => {
    if (!role) return [];
    if (!normalizedQuery) {
      const quickItems = (QUICK_ACTIONS_BY_ROLE[role] ?? [])
        .map((id) => roleItems.find((item) => item.id === id))
        .filter((item): item is SearchItem => Boolean(item));
      const visibleRecentItems = recentItems
        .filter((recentItem) => !recentItem.role || recentItem.role === role)
        .map((recentItem) =>
          roleItems.find((item) => item.id === recentItem.id) ?? recentItem,
        )
        .filter((item) => item.url)
        .filter((item) => roleItems.some((roleItem) => roleItem.url === item.url) || !("roles" in item && item.roles));
      return [
        { title: "Quick Actions", items: quickItems },
        { title: "Recent", items: visibleRecentItems },
      ].filter((section) => section.items.length > 0);
    }

    const ranked = roleItems
      .map((item) => ({ item, score: scoreItem(item, normalizedQuery) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title))
      .map((entry) => entry.item);

    const staticSections = CATEGORY_ORDER.map((category) => ({
      title: category,
      items: ranked.filter((item) => item.category === category),
    })).filter((section) => section.items.length > 0);

    const dynamicSections = backendGroups
      .map((group) => ({
        title: group.label,
        items: group.results.map((result) => backendResultToItem(group, result)),
      }))
      .filter((section) => section.items.length > 0);

    return [...staticSections, ...dynamicSections];
  }, [backendGroups, normalizedQuery, recentItems, role, roleItems]);

  const flatItems = useMemo(
    () => sections.flatMap((section) => section.items),
    [sections],
  );

  useEffect(() => {
    if (!isOpen) return;
    setQuery("");
    setSelectedIndex(0);
    setBackendGroups([]);
    setBackendError("");
    setIsBackendLoading(false);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || normalizedQuery.length < BACKEND_SEARCH_MIN_LENGTH) {
      setBackendGroups([]);
      setBackendError("");
      setIsBackendLoading(false);
      return;
    }

    let isCancelled = false;
    setIsBackendLoading(true);
    setBackendError("");

    const timeoutId = window.setTimeout(() => {
      globalSearch(normalizedQuery)
        .then((response) => {
          if (isCancelled) return;
          setBackendGroups(response.groups);
        })
        .catch(() => {
          if (isCancelled) return;
          setBackendGroups([]);
          setBackendError("Data search is unavailable right now.");
        })
        .finally(() => {
          if (!isCancelled) {
            setIsBackendLoading(false);
          }
        });
    }, BACKEND_SEARCH_DEBOUNCE_MS);

    return () => {
      isCancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [isOpen, normalizedQuery]);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedIndex((current) =>
      flatItems.length === 0 ? 0 : Math.min(current, flatItems.length - 1),
    );
  }, [flatItems.length, isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setSelectedIndex((current) =>
          flatItems.length ? (current + 1) % flatItems.length : 0,
        );
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setSelectedIndex((current) =>
          flatItems.length ? (current - 1 + flatItems.length) % flatItems.length : 0,
        );
        return;
      }
      if (event.key === "Enter" && flatItems[selectedIndex]) {
        event.preventDefault();
        selectItem(flatItems[selectedIndex]);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [flatItems, isOpen, onClose, selectedIndex]);

  if (!isOpen) return null;

  function handleOverlayClick(event: MouseEvent<HTMLDivElement>) {
    if (dialogRef.current && !dialogRef.current.contains(event.target as Node)) {
      onClose();
    }
  }

  function selectItem(item: DisplayItem) {
    const recentItem = toRecentItem(item, role);
    const nextRecentItems = [
      recentItem,
      ...recentItems.filter(
        (entry) => entry.id !== recentItem.id && entry.url !== recentItem.url,
      ),
    ].slice(0, 5);
    setRecentItems(nextRecentItems);
    saveRecentItems(nextRecentItems);
    navigate(item.url);
    onClose();
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
    }
  }

  return (
    <>
      <style>
        {`
          @keyframes ibcSearchIn {
            from {
              opacity: 0;
              transform: translateX(-50%) translateY(-8px) scale(0.97);
            }
            to {
              opacity: 1;
              transform: translateX(-50%) translateY(0) scale(1);
            }
          }
          .ibc-search-scroll::-webkit-scrollbar {
            width: 4px;
          }
          .ibc-search-scroll::-webkit-scrollbar-track {
            background: transparent;
          }
          .ibc-search-scroll::-webkit-scrollbar-thumb {
            background: rgba(0,0,0,0.1);
            border-radius: 999px;
          }
        `}
      </style>
      <div
        className="fixed inset-0 z-[49] bg-[rgba(0,0,0,0.45)] backdrop-blur-[3px]"
        role="presentation"
        onMouseDown={handleOverlayClick}
      >
      <section
        aria-label="Global search"
        aria-modal="true"
        className="fixed left-1/2 top-[15%] z-[50] w-[640px] max-w-[92vw] -translate-x-1/2 overflow-hidden rounded-2xl border border-black/10 bg-white text-[#111827]"
        ref={dialogRef}
        role="dialog"
        style={{
          animation: "ibcSearchIn 150ms ease-out",
          animationFillMode: "both",
          boxShadow:
            "0 25px 50px rgba(0,0,0,0.12), 0 8px 16px rgba(0,0,0,0.08)",
        }}
      >
        <div className="group flex h-14 items-center gap-3 border-b border-black/[0.08] px-5">
          <Search
            className="shrink-0 text-[#9CA3AF] transition-colors group-focus-within:text-[#C0392B]"
            size={18}
          />
          <input
            className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] font-medium text-[#111827] outline-none ring-0 placeholder:text-[#9CA3AF] focus:border-0 focus:outline-none focus:ring-0"
            placeholder="Search anything..."
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
          />
          <button
            aria-label="Close search"
            className="inline-flex h-8 w-8 items-center justify-center text-black/40 transition-colors hover:text-black/70 focus:outline-none"
            type="button"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        <div className="ibc-search-scroll max-h-[440px] overflow-y-auto py-2">
          <SearchSections
            backendError={backendError}
            isBackendLoading={isBackendLoading}
            query={query}
            sections={sections}
            selectedItem={flatItems[selectedIndex]}
            onHover={(item) => setSelectedIndex(flatItems.findIndex((entry) => entry.id === item.id))}
            onSelect={selectItem}
          />
          {!flatItems.length && !isBackendLoading ? <NoResults query={query} /> : null}
        </div>

        <div className="flex h-9 items-center justify-between gap-3 border-t border-black/[0.06] bg-[#F9FAFB] px-4 text-[11px] text-[#9CA3AF]">
          <span className="flex min-w-0 items-center gap-1.5">
            <KeyHint>↑↓</KeyHint>
            <span className="truncate">navigate</span>
            <span className="text-[#D1D5DB]">·</span>
            <KeyHint>↵</KeyHint>
            <span>select</span>
            <span className="text-[#D1D5DB]">·</span>
            <KeyHint>esc</KeyHint>
            <span>close</span>
          </span>
          <span className="shrink-0 font-semibold">IBC Search</span>
        </div>
      </section>
      </div>
    </>
  );
}


function SearchSections({
  backendError,
  isBackendLoading,
  onHover,
  onSelect,
  query,
  sections,
  selectedItem,
}: {
  backendError: string;
  isBackendLoading: boolean;
  onHover: (item: DisplayItem) => void;
  onSelect: (item: DisplayItem) => void;
  query: string;
  sections: DisplaySection[];
  selectedItem?: DisplayItem;
}) {
  return (
    <div>
      {sections.map((section, sectionIndex) => (
        <section
          className={[
            "py-1",
            sectionIndex > 0 ? "mt-1 border-t border-black/[0.05] pt-1" : "",
          ].join(" ")}
          key={section.title}
        >
          <h3 className="px-5 py-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#9CA3AF]">
            {section.title}
          </h3>
          <div>
            {section.items.map((item) => (
              <SearchResultRow
                item={item}
                key={`${section.title}-${item.id}`}
                query={query}
                sectionTitle={section.title}
                selected={selectedItem?.id === item.id}
                onHover={() => onHover(item)}
                onSelect={() => onSelect(item)}
              />
            ))}
          </div>
        </section>
      ))}
      {isBackendLoading ? <SearchLoadingSection /> : null}
      {backendError ? (
        <p className="px-5 py-2 text-xs font-medium text-[#9CA3AF]">
          {backendError}
        </p>
      ) : null}
    </div>
  );
}


function SearchResultRow({
  item,
  onHover,
  onSelect,
  query,
  sectionTitle,
  selected,
}: {
  item: DisplayItem;
  onHover: () => void;
  onSelect: () => void;
  query: string;
  sectionTitle: string;
  selected: boolean;
}) {
  const Icon = item.icon;
  const tone = categoryTone(item.category, sectionTitle);

  return (
    <button
      className={[
        "flex h-11 w-full items-center gap-3 rounded-none border-l-2 py-0 pl-[18px] pr-3 text-left transition-colors duration-100",
        selected
          ? "border-[#C0392B] bg-[#C0392B]/[0.06]"
          : "border-transparent hover:bg-[#F8F9FA]",
      ].join(" ")}
      type="button"
      onClick={onSelect}
      onMouseEnter={onHover}
    >
      <span
        className={[
          "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
          tone.iconBg,
        ].join(" ")}
      >
        <Icon className="text-white" size={15} strokeWidth={2.2} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-semibold leading-4 text-[#111827]">
          {highlightTitle(item.title, query)}
        </span>
        <span className="mt-0.5 block truncate text-xs font-medium leading-4 text-[#9CA3AF]">
          {item.subtitle}
        </span>
      </span>
      <span className="ml-auto shrink-0 text-[10px] font-bold uppercase tracking-[0.05em] text-[#9CA3AF]">
        {item.category}
      </span>
    </button>
  );
}


function SearchLoadingSection() {
  return (
    <section className="mt-1 border-t border-black/[0.05] py-1 pt-1">
      <h3 className="px-5 py-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#9CA3AF]">
        Searching data...
      </h3>
      <div>
        {[0, 1, 2, 3].map((row) => (
          <div
            className="flex h-11 w-full items-center gap-3 px-5"
            key={row}
          >
            <span className="h-8 w-8 shrink-0 animate-pulse rounded-lg bg-gray-100" />
            <span className="min-w-0 space-y-2">
              <span className="block h-3 w-[120px] animate-pulse rounded bg-gray-100" />
              <span className="block h-2.5 w-20 animate-pulse rounded bg-gray-100" />
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}


function NoResults({ query }: { query: string }) {
  return (
    <div className="px-5 py-10 text-center">
      <SearchX className="mx-auto text-[#D1D5DB]" size={32} />
      <p className="mt-3 text-sm font-bold text-[#374151]">
        No results for “{query}”
      </p>
      <p className="mt-1 text-[13px] font-medium text-[#9CA3AF]">
        Try searching staff names, orders, inventory items, incidents, or pages.
      </p>
    </div>
  );
}


function KeyHint({ children }: { children: string }) {
  return (
    <kbd className="rounded bg-black/[0.06] px-[5px] py-px font-mono text-[10px] font-semibold leading-none text-[#6B7280]">
      {children}
    </kbd>
  );
}


function highlightTitle(title: string, query: string) {
  const normalizedQuery = query.trim();
  if (!normalizedQuery) return title;
  const index = title.toLowerCase().indexOf(normalizedQuery.toLowerCase());
  if (index < 0) return title;
  return (
    <>
      {title.slice(0, index)}
      <mark className="rounded-sm bg-[rgba(232,185,106,0.3)] px-px text-inherit">
        {title.slice(index, index + normalizedQuery.length)}
      </mark>
      {title.slice(index + normalizedQuery.length)}
    </>
  );
}


function scoreItem(item: DisplayItem, query: string) {
  const title = normalizeText(item.title);
  const subtitle = normalizeText(item.subtitle);
  const category = normalizeText(item.category);
  const keywords = (item.keywords ?? []).map(normalizeText);
  if (title === query) return 100;
  if (title.startsWith(query)) return 90;
  if (title.includes(query)) return 80;
  if (keywords.some((keyword) => keyword === query)) return 75;
  if (keywords.some((keyword) => keyword.startsWith(query))) return 70;
  if (keywords.some((keyword) => keyword.includes(query))) return 64;
  if (subtitle.includes(query)) return 48;
  if (category.includes(query)) return 38;
  const tokens = query.split(/\s+/).filter(Boolean);
  if (tokens.length > 1 && tokens.every((token) => `${title} ${subtitle} ${keywords.join(" ")}`.includes(token))) {
    return 58;
  }
  return 0;
}


function normalizeText(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}


function categoryTone(category: string, sectionTitle?: string) {
  if (sectionTitle === "Recent") {
    return { iconBg: "bg-[#6B7280]" };
  }
  if (category === "Staff" || category === "Users") {
    return { iconBg: "bg-[#2980B9]" };
  }
  if (category === "Orders") {
    return { iconBg: "bg-[#27AE60]" };
  }
  if (category === "Incidents") {
    return { iconBg: "bg-[#C0392B]" };
  }
  if (category === "Inventory") {
    return { iconBg: "bg-[#F39C12]" };
  }
  if (category === "Branches") {
    return { iconBg: "bg-[#8E44AD]" };
  }
  if (
    category === "Admin" ||
    category === "Navigation" ||
    category === "Attendance" ||
    category === "Roster" ||
    category === "Requests" ||
    category === "Settings" ||
    category === "Audit Reports"
  ) {
    return { iconBg: "bg-[#111827]" };
  }
  return { iconBg: "bg-[#6B7280]" };
}


function withAdminUrl(item: SearchItem): SearchItem {
  if (
    item.url === "/super-admin/roster" ||
    item.url.startsWith("/super-admin/inventory")
  ) {
    return { ...item, url: item.url.replace("/super-admin", "/admin") };
  }
  return item;
}


function backendResultToItem(group: SearchGroup, result: SearchResult): SearchRecentItem {
  return {
    category: group.label,
    icon: BACKEND_ICON_MAP[result.icon] ?? Search,
    id: `backend:${result.type}:${result.id}`,
    keywords: [result.type, group.label],
    subtitle: result.subtitle,
    title: result.title,
    url: result.url,
  };
}


function toRecentItem(item: DisplayItem, role?: UserRole): SearchRecentItem {
  return {
    category: item.category,
    icon: item.icon,
    id: item.id,
    keywords: item.keywords ?? [],
    role,
    subtitle: item.subtitle,
    title: item.title,
    url: item.url,
  };
}


function loadRecentItems() {
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((value): SearchRecentItem | null => {
        if (typeof value === "string") {
          return {
            category: "Navigation",
            icon: Search,
            id: value,
            keywords: [],
            subtitle: "",
            title: value,
            url: "",
          };
        }
        if (
          !value ||
          typeof value.id !== "string" ||
          typeof value.title !== "string" ||
          typeof value.subtitle !== "string" ||
          typeof value.url !== "string" ||
          typeof value.category !== "string"
        ) {
          return null;
        }
        return {
          category: value.category,
          icon: BACKEND_ICON_MAP[value.icon] ?? iconForCategory(value.category),
          id: value.id,
          keywords: Array.isArray(value.keywords)
            ? value.keywords.filter((keyword: unknown): keyword is string => typeof keyword === "string")
            : [],
          role: typeof value.role === "string" ? (value.role as UserRole) : undefined,
          subtitle: value.subtitle,
          title: value.title,
          url: value.url,
        };
      })
      .filter((item): item is SearchRecentItem => Boolean(item));
  } catch {
    return [];
  }
}


function saveRecentItems(items: SearchRecentItem[]) {
  try {
    window.localStorage.setItem(
      RECENT_STORAGE_KEY,
      JSON.stringify(
        items.slice(0, 5).map((item) => ({
          category: item.category,
          icon: iconNameForItem(item),
          id: item.id,
          keywords: item.keywords ?? [],
          role: item.role,
          subtitle: item.subtitle,
          title: item.title,
          url: item.url,
        })),
      ),
    );
  } catch {
    // Local storage can be unavailable in private browsing; search still works.
  }
}


function iconForCategory(category: string): LucideIcon {
  if (category === "Inventory") return Package;
  if (category === "Orders") return ShoppingCart;
  if (category === "Branches") return GitBranch;
  if (category === "Staff" || category === "Users") return Users;
  if (category === "Audit Reports") return ClipboardCheck;
  return Search;
}


function iconNameForItem(item: DisplayItem) {
  if (item.icon === ClipboardCheck) return "ClipboardCheck";
  if (item.icon === GitBranch) return "GitBranch";
  if (item.icon === Package) return "Package";
  if (item.icon === ShoppingCart) return "ShoppingCart";
  if (item.icon === Users) return "Users";
  return "";
}
