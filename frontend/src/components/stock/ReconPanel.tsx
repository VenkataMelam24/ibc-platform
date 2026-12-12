import { ClipboardCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import {
  listReconItems,
  listStockCounts,
  submitStockCount,
  type ReconItem,
  type StockBalance,
  type StockCount,
  type StockLocation,
} from "../../services/stockService";
import { formatUnitAmount, isWholeUnit, unitName } from "../../utils/units";

function amount(value: string | number, unit: string): string {
  return formatUnitAmount(value, unit);
}

function when(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function resultText(count: StockCount): string {
  const diff = Number(count.difference);
  const what = `${amount(count.counted_quantity, count.unit)} ${count.item_name}`;
  if (diff === 0) return `Counted ${what}: matches the system.`;
  const pct = count.difference_percent !== null ? ` (${Number(count.difference_percent)}%)` : "";
  const direction = diff > 0 ? "more" : "less";
  return (
    `Counted ${what}: ${amount(Math.abs(diff), count.unit)} ${direction} than the system had${pct}. Stock corrected.` +
    (count.alerted ? " Big difference: flagged, and the manager is alerted if someone else counted." : "")
  );
}

/**
 * Recon: count a few items when staff are free. The expected amount is hidden until the count
 * is saved, so people count what is really there instead of confirming a number.
 */
export default function ReconPanel({
  location,
  balances,
  onCounted,
  showRecentCounts = true,
}: {
  location: StockLocation;
  balances: StockBalance[];
  onCounted: (message: string) => Promise<void> | void;
  /** Staff do not see past counts: they show what the system expected. */
  showRecentCounts?: boolean;
}) {
  const [items, setItems] = useState<ReconItem[]>([]);
  const [dueTotal, setDueTotal] = useState(0);
  const [alertPercent, setAlertPercent] = useState(30);
  const [counts, setCounts] = useState<StockCount[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [otherItemId, setOtherItemId] = useState("");
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");

  async function load() {
    try {
      const [suggested, recent] = await Promise.all([
        listReconItems(location, 5),
        showRecentCounts ? listStockCounts(location, { limit: 10 }) : Promise.resolve({ items: [] as StockCount[] }),
      ]);
      setItems(suggested.items);
      setDueTotal(suggested.count_due_total);
      setAlertPercent(suggested.alert_percent);
      setCounts(recent.items);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load recon.");
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.locationType, location.branchId]);

  async function save(itemId: string) {
    const raw = (values[itemId] ?? "").trim();
    const counted = Number(raw);
    if (raw === "" || !Number.isFinite(counted) || counted < 0) {
      setError("Type how much is there (0 or more).");
      return;
    }
    setSavingId(itemId);
    setError("");
    try {
      const count = await submitStockCount(location, itemId, counted);
      setValues((current) => ({ ...current, [itemId]: "" }));
      if (itemId === otherItemId) setOtherItemId("");
      await load();
      await onCounted(resultText(count));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save the count.");
    } finally {
      setSavingId("");
    }
  }

  const otherItem = balances.find((balance) => balance.item_id === otherItemId);

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-gray-950">
            <ClipboardCheck className="h-5 w-5 text-[#A9741E]" />
            Recon
          </h2>
          <p className="mt-1 text-sm font-semibold text-gray-600">
            Free for a minute? Count these and type what is really there. Or say “Alexa, recon start”.
          </p>
        </div>
        {dueTotal > 0 ? (
          <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-extrabold text-amber-800">
            {dueTotal} {dueTotal === 1 ? "item" : "items"} due a count
          </span>
        ) : null}
      </div>

      {error ? (
        <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700" role="alert">
          {error}
        </p>
      ) : null}

      <ul className="mt-4 divide-y divide-gray-100 rounded-xl border border-gray-200">
        {items.map((item) => (
          <ReconRow
            item={{ id: item.item_id, name: item.item_name, unit: item.unit, hint: item.reasons.join(" · ") }}
            key={item.item_id}
            saving={savingId === item.item_id}
            value={values[item.item_id] ?? ""}
            onChange={(value) => setValues((current) => ({ ...current, [item.item_id]: value }))}
            onSave={() => void save(item.item_id)}
          />
        ))}
        {items.length === 0 ? <li className="px-4 py-3 text-sm font-semibold text-gray-500">Nothing to count.</li> : null}
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="text-xs font-extrabold uppercase tracking-wide text-gray-500" htmlFor="recon-other-item">
          Count another item
        </label>
        <select
          className="h-10 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold"
          id="recon-other-item"
          value={otherItemId}
          onChange={(event) => setOtherItemId(event.target.value)}
        >
          <option value="">Choose an item…</option>
          {balances.map((balance) => (
            <option key={balance.item_id} value={balance.item_id}>
              {balance.item_name}
            </option>
          ))}
        </select>
      </div>
      {otherItem ? (
        <ul className="mt-2 rounded-xl border border-gray-200">
          <ReconRow
            item={{ id: otherItem.item_id, name: otherItem.item_name, unit: otherItem.unit, hint: otherItem.pack_description }}
            saving={savingId === otherItem.item_id}
            value={values[otherItem.item_id] ?? ""}
            onChange={(value) => setValues((current) => ({ ...current, [otherItem.item_id]: value }))}
            onSave={() => void save(otherItem.item_id)}
          />
        </ul>
      ) : null}

      {showRecentCounts && counts.length > 0 ? (
        <div className="mt-5">
          <h3 className="text-sm font-extrabold text-gray-950">Recent counts</h3>
          <p className="text-xs font-semibold text-gray-500">
            A difference of {alertPercent}% or more alerts the manager.
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
                  <th className="py-2 pr-3">When</th>
                  <th className="py-2 pr-3">Item</th>
                  <th className="py-2 pr-3">Counted</th>
                  <th className="py-2 pr-3">System had</th>
                  <th className="py-2 pr-3">Difference</th>
                  <th className="py-2">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {counts.map((count) => {
                  const diff = Number(count.difference);
                  return (
                    <tr className={count.alerted ? "bg-red-50" : undefined} key={count.id}>
                      <td className="py-2 pr-3 font-semibold text-gray-600">{when(count.created_at)}</td>
                      <td className="py-2 pr-3 font-bold text-gray-950">{count.item_name}</td>
                      <td className="py-2 pr-3">{amount(count.counted_quantity, count.unit)}</td>
                      <td className="py-2 pr-3 text-gray-600">{amount(count.expected_quantity, count.unit)}</td>
                      <td className={["py-2 pr-3 font-bold", diff === 0 ? "text-gray-500" : count.alerted ? "text-red-700" : "text-amber-700"].join(" ")}>
                        {diff === 0 ? "—" : `${diff > 0 ? "+" : "−"}${amount(Math.abs(diff), count.unit)}`}
                        {count.difference_percent !== null && diff !== 0 ? ` (${Number(count.difference_percent)}%)` : ""}
                      </td>
                      <td className="py-2 font-semibold text-gray-600">
                        {count.counted_by_name ?? "—"}
                        <span className="block text-xs text-gray-400">{count.source === "APP" ? "App" : count.source === "CLAUDE" ? "Claude" : "Alexa"}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function ReconRow({
  item,
  value,
  saving,
  onChange,
  onSave,
}: {
  item: { id: string; name: string; unit: string; hint: string };
  value: string;
  saving: boolean;
  onChange: (value: string) => void;
  onSave: () => void;
}) {
  function submit(event: FormEvent) {
    event.preventDefault();
    onSave();
  }
  return (
    <li className="px-4 py-3">
      <form className="flex flex-wrap items-center gap-3" onSubmit={submit}>
        <div className="min-w-[180px] flex-1">
          <p className="text-sm font-extrabold text-gray-950">{item.name}</p>
          <p className="text-xs font-semibold text-gray-500">{item.hint}</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            aria-label={`Counted ${item.name}`}
            className="h-10 w-28 rounded-xl border border-gray-200 px-3 text-sm font-semibold outline-none focus:border-[#E8B96A]"
            inputMode="decimal"
            min="0"
            placeholder="0"
            step={isWholeUnit(item.unit) ? "1" : "any"}
            type="number"
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
          <span className="text-sm font-semibold text-gray-500">{unitName(item.unit)}</span>
          <button className="btn btn-primary" disabled={saving || value.trim() === ""} type="submit">
            {saving ? "Saving..." : "Save count"}
          </button>
        </div>
      </form>
    </li>
  );
}
