import { PackageOpen, RefreshCw, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";

import { getConsumedUnits } from "../../../services/inventoryService";
import type { InventoryConsumedUnit, StockScanType } from "../../../types/inventory";


type ScanTypeFilter = StockScanType | "ALL";


export default function ConsumedInventoryTab({ branchId }: { branchId: string }) {
  const location = useLocation();
  const [items, setItems] = useState<InventoryConsumedUnit[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [scanType, setScanType] = useState<ScanTypeFilter>("ALL");

  useEffect(() => {
    const state = location.state as { consumedMessage?: string } | null;
    if (state?.consumedMessage) {
      setMessage(state.consumedMessage);
    }
  }, [location.state]);

  useEffect(() => {
    void loadConsumedUnits();
  }, [branchId, scanType]);

  async function loadConsumedUnits() {
    if (!branchId) return;
    setIsLoading(true);
    setError("");
    try {
      const response = await getConsumedUnits(branchId, { scanType });
      setItems(response.items);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load consumed inventory.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  const filteredItems = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    if (!normalized) return items;
    return items.filter((item) =>
      `${item.item_name} ${item.unit_barcode} ${item.reason ?? ""}`
        .toLowerCase()
        .includes(normalized),
    );
  }, [items, search]);

  if (!branchId) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <PackageOpen className="mx-auto text-[#C0392B]" size={38} />
        <p className="mt-3 text-base font-bold text-gray-900">Select a branch</p>
        <p className="mt-1 text-sm text-gray-500">
          Choose an assigned branch to view consumed inventory.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-gray-950">Consumed Inventory</h2>
            <p className="mt-1 text-sm font-medium text-gray-600">
              Unit-level history of stock confirmed as consumed from quick audits and closing scans.
            </p>
          </div>
          <button className="btn btn-secondary" disabled={isLoading} type="button" onClick={() => void loadConsumedUnits()}>
            <RefreshCw className={isLoading ? "animate-spin" : ""} size={16} />
            Refresh
          </button>
        </div>
      </section>

      {message ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
          {message}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {error}
        </div>
      ) : null}

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 lg:grid-cols-[1fr_220px]">
          <label className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm font-semibold text-gray-950 outline-none transition focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
              placeholder="Search item, barcode, or reason"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <select
            className="h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-bold text-gray-700 outline-none transition focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
            value={scanType}
            onChange={(event) => setScanType(event.target.value as ScanTypeFilter)}
          >
            <option value="ALL">All scan types</option>
            <option value="QUICK_AUDIT">Quick Audit</option>
            <option value="CLOSING">Closing</option>
          </select>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-[940px] divide-y divide-gray-200 text-left">
            <thead className="bg-gray-50">
              <tr>
                <TableHead>Date/time</TableHead>
                <TableHead>Item</TableHead>
                <TableHead>Unit barcode</TableHead>
                <TableHead>Scan type</TableHead>
                <TableHead>Consumed by</TableHead>
                <TableHead>Reason</TableHead>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                <tr>
                  <td className="px-4 py-8 text-center text-sm font-semibold text-gray-500" colSpan={6}>
                    Loading consumed inventory...
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td className="px-4 py-12 text-center" colSpan={6}>
                    <PackageOpen className="mx-auto text-gray-400" size={38} />
                    <p className="mt-3 text-sm font-extrabold text-gray-950">
                      No consumed inventory recorded yet.
                    </p>
                    <p className="mt-1 text-sm font-semibold text-gray-500">
                      Confirmed audit or closing differences will appear here.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr className="hover:bg-gray-50/70" key={item.id}>
                    <td className="px-4 py-4 text-sm font-semibold text-gray-600">{formatDateTime(item.consumed_at)}</td>
                    <td className="px-4 py-4 text-sm font-extrabold text-gray-950">{item.item_name}</td>
                    <td className="px-4 py-4 font-mono text-sm font-bold text-gray-950">{item.unit_barcode}</td>
                    <td className="px-4 py-4">
                      <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-extrabold text-amber-700">
                        {formatScanType(item.scan_type)}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-sm font-semibold text-gray-700">{item.consumed_by_name}</td>
                    <td className="px-4 py-4 text-sm font-semibold text-gray-600">{item.reason || "-"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}


function TableHead({ children }: { children: string }) {
  return (
    <th className="whitespace-nowrap px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-gray-500">
      {children}
    </th>
  );
}


function formatScanType(scanType: StockScanType) {
  if (scanType === "CLOSING") return "Closing";
  if (scanType === "QUICK" || scanType === "QUICK_AUDIT") return "Quick Audit";
  if (scanType === "STOCK_ADD") return "Stock Add";
  if (scanType === "OPENING") return "Opening";
  return "Initial Load";
}


function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}
