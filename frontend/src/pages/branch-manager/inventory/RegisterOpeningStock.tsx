import { CheckCircle2, ClipboardList, Mic, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import {
  type OpeningStockItem,
  type OpeningStockList,
  listOpeningStock,
  registerOpeningStock,
} from "../../../services/stockService";

const COUNTED_UNITS = new Set(["UNITS", "PIECES", "TINS", "BOXES", "BAGS"]);

function formatAmount(value: string | number, unit: string) {
  const n = Number(value);
  const text = Number.isInteger(n) ? String(n) : String(Number(n.toFixed(3)));
  return `${text} ${unit.toLowerCase()}`;
}

/** First-time setup for a new branch: shown on Live Inventory until every item's current stock
 * is registered. Hidden for staff (the API refuses them) and once everything is registered. */
export function OpeningStockCard({ branchId, onRegistered }: { branchId: string; onRegistered: () => void }) {
  const [data, setData] = useState<OpeningStockList | null>(null);
  const [open, setOpen] = useState(false);

  async function load() {
    try {
      setData(await listOpeningStock({ locationType: "BRANCH", branchId }));
    } catch {
      setData(null); // not allowed (staff) or not in quantity mode: show nothing
    }
  }

  useEffect(() => {
    void load();
  }, [branchId]);

  if (!data || data.total === 0 || data.registered >= data.total) return null;
  const left = data.total - data.registered;

  return (
    <>
      <section className="rounded-2xl border border-[#E8B96A]/50 bg-[#FFF8EC] p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E8B96A]/25 text-[#8A5A12]">
              <ClipboardList size={20} aria-hidden />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-[#3D0F0F]">Register current inventory</h2>
              <p className="mt-0.5 text-sm font-semibold text-[#3D0F0F]/75">
                {data.registered === 0
                  ? `Enter how much of each item is on the shelf now, so stock starts from the right numbers. ${data.total} items.`
                  : `${left} of ${data.total} items still need their current stock.`}
              </p>
              <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#3D0F0F]/60">
                <Mic size={12} aria-hidden /> Or say "Alexa, open I B C kitchen" and then "register stock".
              </p>
            </div>
          </div>
          <button
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-[#C0392B] px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-[#A93226]"
            type="button"
            onClick={() => setOpen(true)}
          >
            Register stock
          </button>
        </div>
      </section>
      {open ? (
        <RegisterOpeningStockModal
          branchId={branchId}
          items={data.items}
          onClose={() => setOpen(false)}
          onSaved={async () => {
            setOpen(false);
            await load();
            onRegistered();
          }}
        />
      ) : null}
    </>
  );
}

function RegisterOpeningStockModal({
  branchId,
  items,
  onClose,
  onSaved,
}: {
  branchId: string;
  items: OpeningStockItem[];
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const todo = useMemo(() => items.filter((item) => !item.registered), [items]);
  const done = useMemo(() => items.filter((item) => item.registered), [items]);

  const filled = todo.filter((item) => (amounts[item.item_id] ?? "").trim() !== "");
  const invalid = filled.find((item) => {
    const n = Number(amounts[item.item_id]);
    if (!Number.isFinite(n) || n < 0) return true;
    return COUNTED_UNITS.has(item.unit.toUpperCase()) && !Number.isInteger(n);
  });

  async function save() {
    if (invalid) {
      setError(`Check the amount for ${invalid.item_name}.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await registerOpeningStock(
        { locationType: "BRANCH", branchId },
        filled.map((item) => ({ item_id: item.item_id, quantity: String(Number(amounts[item.item_id])) })),
      );
      await onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not register the stock.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="opening-stock-title">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl">
        <header className="flex items-start justify-between gap-3 border-b border-gray-100 p-5">
          <div>
            <h2 id="opening-stock-title" className="text-lg font-extrabold text-gray-950">Register current inventory</h2>
            <p className="mt-1 text-sm text-gray-600">
              Count what is on the shelf now and enter it in each item's unit. Leave an item empty to do it
              later; enter 0 if there is none. Each item is registered once; after that, use a recon count to
              correct it.
            </p>
          </div>
          <button aria-label="Close" className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100" type="button" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-3">
          {todo.length === 0 ? (
            <p className="py-6 text-center text-sm font-semibold text-gray-500">Every item is registered.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {todo.map((item) => {
                const value = amounts[item.item_id] ?? "";
                const n = Number(value);
                const packs = value.trim() !== "" && Number.isFinite(n) && Number(item.pack_size) > 0
                  ? n / Number(item.pack_size)
                  : null;
                return (
                  <li className="flex items-center gap-3 py-3" key={item.item_id}>
                    <div className="min-w-0 flex-1">
                      <label className="block truncate font-semibold text-gray-900" htmlFor={`open-${item.item_id}`}>
                        {item.item_name}
                      </label>
                      <p className="text-xs text-gray-500">
                        Pack: {item.pack_description}
                        {packs !== null && packs > 0 ? ` · about ${Number(packs.toFixed(1))} pack${packs === 1 ? "" : "s"}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        className="h-10 w-24 rounded-xl border border-gray-200 px-3 text-right font-semibold focus:border-[#C0392B] focus:outline-none"
                        id={`open-${item.item_id}`}
                        inputMode="decimal"
                        min={0}
                        placeholder="0"
                        type="number"
                        value={value}
                        onChange={(event) => setAmounts((current) => ({ ...current, [item.item_id]: event.target.value }))}
                      />
                      <span className="w-12 text-sm font-semibold text-gray-600">{item.unit.toLowerCase()}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {done.length > 0 ? (
            <details className="mt-3 rounded-xl border border-gray-100 bg-gray-50 px-4 py-2">
              <summary className="cursor-pointer text-sm font-semibold text-gray-700">
                Already registered ({done.length})
              </summary>
              <ul className="mt-2 space-y-1 pb-2">
                {done.map((item) => (
                  <li className="flex items-center justify-between text-sm text-gray-600" key={item.item_id}>
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 size={14} className="text-[#166534]" aria-hidden /> {item.item_name}
                    </span>
                    <span>{formatAmount(item.quantity, item.unit)}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>

        <footer className="border-t border-gray-100 p-4">
          {error ? <p className="mb-3 text-sm font-semibold text-red-600" role="alert">{error}</p> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-gray-500">{filled.length} of {todo.length} items filled</p>
            <div className="flex gap-2">
              <button className="h-11 flex-1 rounded-xl border border-gray-200 px-4 text-sm font-bold text-gray-700 hover:bg-gray-50 sm:flex-none" type="button" onClick={onClose}>
                Cancel
              </button>
              <button
                className="h-11 flex-1 rounded-xl bg-[#C0392B] px-5 text-sm font-extrabold text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
                disabled={busy || filled.length === 0}
                type="button"
                onClick={() => void save()}
              >
                {busy ? "Saving..." : `Register ${filled.length || ""} item${filled.length === 1 ? "" : "s"}`.replace("  ", " ")}
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
