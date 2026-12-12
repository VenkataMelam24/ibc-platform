import {
  CalendarClock,
  Copy,
  PackageOpen,
  Search,
  ShieldCheck,
  Timer,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";

import { getBranchItemUnitTrace } from "../../../services/inventoryService";
import type {
  BranchItemUnitTrace,
  BranchItemUnitTraceResponse,
  BranchStockLevel,
  InventoryUnit,
} from "../../../types/inventory";

type UnitFilter = "ALL" | "EXPIRING_SOON" | "EXPIRED" | "RECENT";

export default function ItemUnitTraceDrawer({
  branchId,
  level,
  onClose,
}: {
  branchId: string;
  level: BranchStockLevel;
  onClose: () => void;
}) {
  const [trace, setTrace] = useState<BranchItemUnitTraceResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<UnitFilter>("ALL");

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError("");
    setTrace(null);
    getBranchItemUnitTrace(branchId, level.item_id)
      .then((response) => {
        if (active) setTrace(response);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load unit traceability.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [branchId, level.item_id]);

  const filteredUnits = useMemo(() => {
    const query = search.trim().toLowerCase();
    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    return (trace?.units ?? []).filter((unit) => {
      const matchesSearch =
        !query ||
        unit.unit_barcode.toLowerCase().includes(query) ||
        unit.po_number?.toLowerCase().includes(query) ||
        unit.package_code?.toLowerCase().includes(query);
      if (!matchesSearch) return false;
      if (filter === "EXPIRING_SOON") {
        return unit.days_to_expiry !== null && unit.days_to_expiry !== undefined && unit.days_to_expiry >= 0 && unit.days_to_expiry <= 30;
      }
      if (filter === "EXPIRED") {
        return unit.days_to_expiry !== null && unit.days_to_expiry !== undefined && unit.days_to_expiry < 0;
      }
      if (filter === "RECENT") {
        return unit.received_at_branch
          ? now - new Date(unit.received_at_branch).getTime() <= sevenDaysMs
          : false;
      }
      return true;
    });
  }, [filter, search, trace?.units]);

  const summary = trace ?? {
    available_units_count: 0,
    current_quantity: level.current_quantity ?? "0",
    expiring_soon_count: 0,
    pack_size: level.pack_size,
    unit: level.unit,
  };

  return (
    <div className="fixed inset-0 z-[90] bg-black/30" onClick={onClose}>
      <aside
        className="ml-auto flex h-full w-full max-w-[720px] flex-col border-l border-gray-200 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-gray-200 px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wide text-[#B2761B]">
                Unit traceability
              </p>
              <h2 className="mt-1 text-xl font-extrabold text-gray-950">
                {level.item_name}
              </h2>
              <p className="mt-1 text-sm font-medium text-gray-500">
                Current branch units and traceability
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 transition hover:bg-gray-50 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8B96A]"
              aria-label="Close unit traceability drawer"
            >
              <X size={18} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <StockStatusBadge status={level.status} />
            <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600">
              {level.pack_description}
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              label="Current Stock"
              value={formatQuantity(summary.current_quantity, summary.unit)}
              icon={<PackageOpen size={18} />}
            />
            <SummaryCard
              label="Available Units"
              value={`${summary.available_units_count}`}
              icon={<ShieldCheck size={18} />}
            />
            <SummaryCard
              label="Pack Size"
              value={formatQuantity(summary.pack_size, summary.unit)}
              icon={<Copy size={18} />}
            />
            <SummaryCard
              label="Expiring Soon"
              value={`${summary.expiring_soon_count}`}
              icon={<Timer size={18} />}
            />
          </div>

          <div className="mt-4 rounded-2xl border border-gray-200 bg-gray-50 p-4">
            <div className="grid gap-3 text-sm sm:grid-cols-3">
              <MetaLine label="Oldest received" value={formatDateTime(trace?.oldest_received_at)} />
              <MetaLine label="Last updated" value={formatDateTime(trace?.last_updated)} />
              <MetaLine label="Visible units" value={`${filteredUnits.length}`} />
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center">
            <label className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search barcode, PO, or package"
                className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-10 pr-3 text-sm font-semibold text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#E8B96A] focus:ring-2 focus:ring-[#E8B96A]/30"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {FILTER_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setFilter(option.value)}
                  className={`rounded-full border px-3 py-2 text-xs font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8B96A] ${
                    filter === option.value
                      ? "border-[#E7B067] bg-[#FFF4E5] text-[#8A4B08]"
                      : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 overflow-hidden rounded-2xl border border-gray-200 bg-white">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
              <div>
                <p className="text-sm font-extrabold text-gray-950">Current Branch Units</p>
                <p className="text-xs font-medium text-gray-500">
                  Active AVAILABLE units at this branch.
                </p>
              </div>
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-extrabold text-gray-600">
                {filteredUnits.length} units
              </span>
            </div>

            {isLoading ? (
              <div className="space-y-3 p-4">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="h-16 animate-pulse rounded-xl bg-gray-100" />
                ))}
              </div>
            ) : error ? (
              <div className="p-8 text-center">
                <p className="text-sm font-bold text-red-700">{error}</p>
              </div>
            ) : filteredUnits.length === 0 ? (
              <div className="p-10 text-center">
                <PackageOpen className="mx-auto text-gray-300" size={42} />
                <p className="mt-3 text-sm font-extrabold text-gray-800">
                  No active barcoded units found.
                </p>
                <p className="mt-1 text-xs font-medium text-gray-500">
                  Try a different search or filter.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-[900px] divide-y divide-gray-100 text-left">
                  <thead className="bg-gray-50">
                    <tr>
                      <TableHead>Barcode</TableHead>
                      <TableHead>Received</TableHead>
                      <TableHead>Received By</TableHead>
                      <TableHead>Expiry</TableHead>
                      <TableHead>PO / Package</TableHead>
                      <TableHead>Status</TableHead>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredUnits.map((unit) => (
                      <UnitRow key={unit.inventory_unit_id} unit={unit} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}

const FILTER_OPTIONS: Array<{ value: UnitFilter; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "EXPIRING_SOON", label: "Expiring Soon" },
  { value: "EXPIRED", label: "Expired" },
  { value: "RECENT", label: "Recently Received" },
];

function SummaryCard({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2 text-[#C0392B]">{icon}</div>
      <p className="mt-3 text-xs font-extrabold uppercase tracking-wide text-gray-500">
        {label}
      </p>
      <p className="mt-1 text-lg font-extrabold text-gray-950">{value}</p>
    </div>
  );
}

function UnitRow({ unit }: { unit: BranchItemUnitTrace }) {
  return (
    <tr className="align-top transition hover:bg-gray-50/70">
      <td className="px-4 py-4">
        <div className="flex items-center gap-2">
          <code className="rounded-lg bg-gray-100 px-2 py-1 text-xs font-extrabold text-gray-900">
            {unit.unit_barcode}
          </code>
          <button
            type="button"
            onClick={() => void navigator.clipboard?.writeText(unit.unit_barcode)}
            className="rounded-md p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
            aria-label={`Copy ${unit.unit_barcode}`}
          >
            <Copy size={14} />
          </button>
        </div>
        <p className="mt-2 text-xs font-medium text-gray-500">
          Batch {unit.batch_number ?? "not recorded"}
        </p>
      </td>
      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
        {formatDateTime(unit.received_at_branch)}
      </td>
      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
        {unit.received_by_name ?? "Not recorded"}
      </td>
      <td className="px-4 py-4">
        <ExpiryBadge unit={unit} />
      </td>
      <td className="px-4 py-4">
        <p className="text-sm font-extrabold text-gray-900">
          {unit.po_number ?? "No PO"}
        </p>
        <p className="mt-1 max-w-[220px] truncate font-mono text-xs text-gray-500">
          {unit.package_code ?? "No package code"}
        </p>
        <p className="mt-1 flex items-center gap-1 text-xs font-medium text-gray-500">
          <CalendarClock size={13} />
          Dispatched {formatDateTime(unit.dispatched_at)}
        </p>
      </td>
      <td className="px-4 py-4">
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-extrabold text-emerald-700">
          {unit.status}
        </span>
        {unit.last_seen_scan_at ? (
          <p className="mt-2 text-xs font-medium text-gray-500">
            Last seen {formatDateTime(unit.last_seen_scan_at)}
          </p>
        ) : null}
      </td>
    </tr>
  );
}

function ExpiryBadge({ unit }: { unit: BranchItemUnitTrace }) {
  if (!unit.expiry_date || unit.days_to_expiry === null || unit.days_to_expiry === undefined) {
    return <span className="text-sm font-semibold text-gray-500">No expiry date</span>;
  }
  if (unit.days_to_expiry < 0) {
    return (
      <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-extrabold text-red-700">
        Expired
      </span>
    );
  }
  if (unit.days_to_expiry <= 30) {
    return (
      <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-extrabold text-amber-700">
        {unit.days_to_expiry} days left
      </span>
    );
  }
  return (
    <span className="text-sm font-semibold text-gray-700">
      {formatDate(unit.expiry_date)}
    </span>
  );
}

function MetaLine({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 font-bold text-gray-900">{value}</p>
    </div>
  );
}

function TableHead({ children }: { children: ReactNode }) {
  return (
    <th className="px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-gray-500">
      {children}
    </th>
  );
}

function StockStatusBadge({ status }: { status: BranchStockLevel["status"] }) {
  const className =
    status === "GOOD"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : status === "SUGGESTED" || status === "LOW"
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : status === "CRITICAL" || status === "OUT_OF_STOCK"
          ? "border-red-200 bg-red-50 text-red-700"
          : "border-gray-200 bg-gray-50 text-gray-600";
  return (
    <span className={`rounded-full border px-3 py-1 text-xs font-extrabold ${className}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

function formatQuantity(value: string | number | null | undefined, unit: InventoryUnit) {
  if (value === null || value === undefined || value === "") return `0 ${unit}`;
  const numberValue = Number(value);
  if (Number.isNaN(numberValue)) return `${value} ${unit}`;
  return `${numberValue.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}`;
}

function formatDateTime(value?: string | null) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Berlin",
  }).format(date);
}

function formatDate(value?: string | null) {
  if (!value) return "No expiry date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No expiry date";
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}
