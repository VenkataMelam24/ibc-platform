import {
  Eye,
  Filter,
  PackageCheck,
  RefreshCw,
  Search,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import { listBranches } from "../../services/branchService";
import { getInventoryOrders } from "../../services/inventoryService";
import type { BranchListItem } from "../../types/branch";
import type {
  InventoryOrder,
  InventoryOrderStatus,
} from "../../types/inventory";


const ORDER_STATUSES: Array<InventoryOrderStatus | "ALL"> = [
  "ALL",
  "SUBMITTED",
  "PACKING",
  "PARTIALLY_PACKED",
  "PACKED",
  "IN_TRANSIT",
  "SHORTAGE",
  "RECEIVED",
  "RECEIVED_WITH_DISCREPANCY",
  "CANCELLED",
];
const ONGOING_STATUSES = new Set<InventoryOrderStatus>([
  "SUBMITTED",
  "PACKING",
  "PARTIALLY_PACKED",
  "PACKED",
  "IN_TRANSIT",
  "SHORTAGE",
]);
const HISTORY_STATUSES = new Set<InventoryOrderStatus>([
  "RECEIVED",
  "RECEIVED_WITH_DISCREPANCY",
  "CANCELLED",
]);
const PAGE_SIZE = 20;
type OrdersTab = "ONGOING" | "HISTORY";


export default function InventoryOrdersPage() {
  const location = useLocation();
  const basePath = location.pathname.startsWith("/admin")
    ? "/admin/inventory/orders"
    : "/super-admin/inventory/orders";
  const [orders, setOrders] = useState<InventoryOrder[]>([]);
  const [branches, setBranches] = useState<BranchListItem[]>([]);
  const [activeTab, setActiveTab] = useState<OrdersTab>("ONGOING");
  const [status, setStatus] = useState<InventoryOrderStatus | "ALL">("ALL");
  const [branchId, setBranchId] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadOrders() {
    setIsLoading(true);
    setError("");
    try {
      const firstPage = await getInventoryOrders({
        status: "ALL",
        branchId: branchId || undefined,
        page: 1,
        limit: 100,
      });
      const allOrders = [...firstPage.items];
      for (let nextPage = 2; nextPage <= firstPage.total_pages; nextPage += 1) {
        const response = await getInventoryOrders({
          status: "ALL",
          branchId: branchId || undefined,
          page: nextPage,
          limit: 100,
        });
        allOrders.push(...response.items);
      }
      setOrders(allOrders);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load branch orders.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function loadBranches() {
    try {
      setBranches(await listBranches());
    } catch {
      setBranches([]);
    }
  }

  useEffect(() => {
    void loadBranches();
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [branchId]);

  useEffect(() => {
    setPage(1);
    if (status !== "ALL" && !statusBelongsToTab(status, activeTab)) {
      setStatus("ALL");
    }
  }, [activeTab, status]);

  const statusOptions = useMemo(
    () => ORDER_STATUSES.filter((statusValue) => statusValue === "ALL" || statusBelongsToTab(statusValue, activeTab)),
    [activeTab],
  );

  const ongoingCount = useMemo(
    () => orders.filter((order) => ONGOING_STATUSES.has(order.status)).length,
    [orders],
  );
  const historyCount = useMemo(
    () => orders.filter((order) => HISTORY_STATUSES.has(order.status)).length,
    [orders],
  );

  const visibleOrders = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (!statusBelongsToTab(order.status, activeTab)) return false;
      if (status !== "ALL" && order.status !== status) return false;
      if (!query) return true;
      return (order.po_number ?? order.order_number).toLowerCase().includes(query);
    });
  }, [activeTab, orders, search, status]);
  const total = visibleOrders.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pagedOrders = visibleOrders.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(searchDraft);
    setPage(1);
  }

  function resetFilters() {
    setStatus("ALL");
    setBranchId("");
    setSearch("");
    setSearchDraft("");
    setPage(1);
  }

  return (
    <SuperAdminLayout
      title="Branch Orders"
      subtitle="Review inventory requests submitted by branches to Head Office."
    >
      <div className="space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
              Inventory
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-gray-950">
              Branch Orders
            </h1>
            <p className="mt-2 max-w-3xl text-sm font-medium text-gray-600">
              Review inventory requests submitted by branches to Head Office.
            </p>
          </div>
          <button
            className="btn btn-secondary"
            disabled={isLoading}
            type="button"
            onClick={loadOrders}
          >
            <RefreshCw className={isLoading ? "animate-spin" : ""} size={16} />
            Refresh
          </button>
        </div>

        <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 lg:grid-cols-[1fr_220px_260px_auto] lg:items-end">
            <form onSubmit={applySearch}>
              <label className="block">
                <span className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                  <Search size={14} />
                  PO ID
                </span>
                <input
                  className="h-11 w-full rounded-xl border border-gray-200 px-3 text-sm font-semibold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                  placeholder="Search PO ID"
                  value={searchDraft}
                  onChange={(event) => setSearchDraft(event.target.value)}
                />
              </label>
            </form>
            <label className="block">
              <span className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                <Filter size={14} />
                Status
              </span>
              <select
                className="h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                value={status}
                onChange={(event) => {
                  setPage(1);
                  setStatus(event.target.value as InventoryOrderStatus | "ALL");
                }}
              >
                {statusOptions.map((statusValue) => (
                  <option value={statusValue} key={statusValue}>
                    {statusValue === "ALL" ? "All statuses" : formatStatus(statusValue)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-gray-500">
                Branch
              </span>
              <select
                className="h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                value={branchId}
                onChange={(event) => {
                  setPage(1);
                  setBranchId(event.target.value);
                }}
              >
                <option value="">All branches</option>
                {branches.map((branch) => (
                  <option value={branch.id} key={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn btn-secondary" type="button" onClick={resetFilters}>
              Clear
            </button>
          </div>
        </section>

        {error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
            {error}
          </div>
        ) : null}

        <section className="rounded-2xl border border-gray-200 bg-white p-2 shadow-sm">
          <div className="inline-flex w-full rounded-2xl bg-gray-50 p-1 sm:w-auto">
            <TabButton
              active={activeTab === "ONGOING"}
              count={ongoingCount}
              label="Ongoing"
              onClick={() => setActiveTab("ONGOING")}
            />
            <TabButton
              active={activeTab === "HISTORY"}
              count={historyCount}
              label="History"
              onClick={() => setActiveTab("HISTORY")}
            />
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-[1080px] divide-y divide-gray-200 text-left">
              <thead className="bg-gray-50">
                <tr>
                  <TableHead>PO ID</TableHead>
                  <TableHead>Branch</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Submitted By</TableHead>
                  <TableHead>Submitted At</TableHead>
                  <TableHead>Items</TableHead>
                  <TableHead>Requested Units</TableHead>
                  <TableHead>PO Value</TableHead>
                  <TableHead>Actions</TableHead>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {isLoading ? (
                  <tr>
                    <td className="px-4 py-8 text-center text-sm font-semibold text-gray-500" colSpan={9}>
                      Loading branch orders...
                    </td>
                  </tr>
                ) : pagedOrders.length === 0 ? (
                  <tr>
                    <td className="px-4 py-12 text-center" colSpan={9}>
                      <PackageCheck className="mx-auto text-gray-400" size={38} />
                      <p className="mt-3 text-sm font-extrabold text-gray-950">
                        {activeTab === "ONGOING" ? "No ongoing branch orders." : "No order history yet."}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-gray-500">
                        {activeTab === "ONGOING"
                          ? "Submitted and in-transit orders will appear here."
                          : "Received and closed orders will appear here."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  pagedOrders.map((order) => (
                    <tr className="hover:bg-gray-50/70" key={order.id}>
                      <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                        {order.po_number ?? order.order_number}
                      </td>
                      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                        {order.branch_name}
                      </td>
                      <td className="px-4 py-4">
                        <StatusBadge status={order.status} />
                      </td>
                      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                        {order.submitted_by_name || "Unknown"}
                      </td>
                      <td className="px-4 py-4 text-sm font-semibold text-gray-600">
                        {formatDateTime(order.submitted_at)}
                      </td>
                      <td className="px-4 py-4 text-sm font-bold text-gray-950">
                        {order.items_count}
                      </td>
                      <td className="px-4 py-4 text-sm font-bold text-gray-950">
                        {order.total_requested_units}
                      </td>
                      <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                        {formatCurrency(order.total_po_value, order.currency)}
                      </td>
                      <td className="px-4 py-4">
                        <Link className="btn btn-secondary btn-sm" to={`${basePath}/${order.id}`}>
                          <Eye size={15} />
                          View Details
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <div className="flex items-center justify-between text-sm font-semibold text-gray-600">
          <span>{total} order{total === 1 ? "" : "s"}</span>
          <div className="flex items-center gap-2">
            <button
              className="btn btn-secondary btn-sm"
              disabled={page <= 1 || isLoading}
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </button>
            <span>
              Page {page} of {totalPages}
            </span>
            <button
              className="btn btn-secondary btn-sm"
              disabled={page >= totalPages || isLoading}
              type="button"
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </SuperAdminLayout>
  );
}


function StatusBadge({ status }: { status: InventoryOrderStatus }) {
  const className =
    status === "SUBMITTED"
      ? "bg-blue-50 text-blue-700"
      : status === "PACKING"
        ? "bg-amber-50 text-amber-700"
        : status === "PACKED"
          ? "bg-emerald-50 text-emerald-700"
          : status === "PARTIALLY_PACKED"
            ? "bg-orange-50 text-orange-700"
            : status === "IN_TRANSIT"
              ? "bg-sky-50 text-sky-700"
              : status === "RECEIVED"
                ? "bg-emerald-50 text-emerald-700"
                : status === "RECEIVED_WITH_DISCREPANCY"
                  ? "bg-red-50 text-red-700"
                  : "bg-gray-100 text-gray-600";
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold ${className}`}>
      {formatStatus(status)}
    </span>
  );
}


function TabButton({
  active,
  count,
  label,
  onClick,
}: {
  active: boolean;
  count: number;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={[
        "inline-flex flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-extrabold transition focus-visible:ring-2 focus-visible:ring-[#E8B96A]/40 sm:flex-none",
        active
          ? "border-[#E7B067] bg-[#FFF4E5] text-[#8A4B08] shadow-sm"
          : "border-transparent bg-white text-gray-700 hover:bg-gray-50",
      ].join(" ")}
      type="button"
      onClick={onClick}
    >
      <span>{label}</span>
      <span
        className={[
          "rounded-full px-2 py-0.5 text-xs font-black",
          active ? "bg-white/80 text-[#8A4B08]" : "bg-gray-100 text-gray-700",
        ].join(" ")}
      >
        {count}
      </span>
    </button>
  );
}


function TableHead({ children }: { children: string }) {
  return (
    <th className="whitespace-nowrap px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-gray-500">
      {children}
    </th>
  );
}


function statusBelongsToTab(status: InventoryOrderStatus, tab: OrdersTab) {
  if (tab === "ONGOING") return ONGOING_STATUSES.has(status);
  return HISTORY_STATUSES.has(status);
}


function formatStatus(status: InventoryOrderStatus) {
  return status.replace(/_/g, " ");
}


function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}


function formatCurrency(value: string | number | null | undefined, currency = "EUR") {
  const number = Number(value ?? 0);
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: currency || "EUR",
  }).format(Number.isNaN(number) ? 0 : number);
}
