import { PackageCheck, Truck } from "lucide-react";
import { useEffect, useState } from "react";

import {
  confirmDelivery,
  listPendingDeliveries,
  type PendingDelivery,
  type StockLocation,
} from "../../services/stockService";
import { formatUnitAmount, unitName } from "../../utils/units";

function amount(value: string | number, unit: string): string {
  return formatUnitAmount(value, unit);
}

type LineState = { received: string; expiry: string };

/** Validated vendor deliveries waiting for someone at this location to confirm what arrived. */
export default function PendingDeliveries({
  location,
  onConfirmed,
}: {
  location: StockLocation;
  onConfirmed: (message: string) => Promise<void> | void;
}) {
  const [deliveries, setDeliveries] = useState<PendingDelivery[]>([]);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState("");

  async function load() {
    try {
      const result = await listPendingDeliveries(location);
      setDeliveries(result.items);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load deliveries.");
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.locationType, location.branchId]);

  if (!error && deliveries.length === 0) return null;

  return (
    <section className="rounded-2xl border border-[#E8B96A]/60 bg-[#FFF8EA] p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <Truck className="text-[#B9822F]" size={20} />
        <h2 className="text-lg font-extrabold text-gray-950">
          Deliveries to confirm {deliveries.length ? <span className="text-[#B9822F]">({deliveries.length})</span> : null}
        </h2>
      </div>
      <p className="mt-1 text-sm font-medium text-gray-600">
        The invoice is checked. Count what came in and confirm, or say “Alexa, delivery vachindi”.
      </p>
      {error ? (
        <p className="mt-3 text-sm font-bold text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-4 space-y-3">
        {deliveries.map((delivery) => (
          <DeliveryCard
            delivery={delivery}
            isOpen={openId === delivery.invoice_id}
            key={delivery.invoice_id}
            onToggle={() => setOpenId(openId === delivery.invoice_id ? "" : delivery.invoice_id)}
            onConfirmed={async (message) => {
              setOpenId("");
              await load();
              await onConfirmed(message);
            }}
          />
        ))}
      </div>
    </section>
  );
}

function DeliveryCard({
  delivery,
  isOpen,
  onToggle,
  onConfirmed,
}: {
  delivery: PendingDelivery;
  isOpen: boolean;
  onToggle: () => void;
  onConfirmed: (message: string) => Promise<void>;
}) {
  const initial = (): Record<string, LineState> =>
    Object.fromEntries(
      delivery.lines.map((line) => [line.purchase_order_item_id, { received: String(Number(line.expected_amount)), expiry: "" }]),
    );
  const [lines, setLines] = useState<Record<string, LineState>>(initial);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const blocked = delivery.unlinked_products.length > 0;
  const invalid = delivery.lines.some((line) => {
    const value = lines[line.purchase_order_item_id]?.received ?? "";
    return value === "" || Number(value) < 0 || Number.isNaN(Number(value));
  });
  const shortLines = delivery.lines.filter(
    (line) => Number(lines[line.purchase_order_item_id]?.received) < Number(line.expected_amount),
  );

  function setLine(id: string, patch: Partial<LineState>) {
    setLines((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
  }

  async function handleConfirm() {
    setIsSaving(true);
    setError("");
    try {
      const changes = delivery.lines
        .map((line) => {
          const state = lines[line.purchase_order_item_id];
          const received = Number(state.received);
          const differs = received !== Number(line.expected_amount);
          if (!differs && !state.expiry) return null;
          return {
            purchaseOrderItemId: line.purchase_order_item_id,
            receivedQuantity: differs ? received : undefined,
            expiryDate: state.expiry || undefined,
          };
        })
        .filter((change): change is NonNullable<typeof change> => change !== null);
      const result = await confirmDelivery(delivery.invoice_id, changes);
      const short = result.lines.filter((line) => Number(line.short_amount) > 0).length;
      await onConfirmed(
        `${result.vendor_name} delivery added to stock${short ? `, ${short} line${short === 1 ? "" : "s"} short` : ""}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to confirm the delivery.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white">
      <button
        aria-expanded={isOpen}
        className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left"
        type="button"
        onClick={onToggle}
      >
        <span>
          <span className="block text-sm font-extrabold text-gray-950">
            {delivery.vendor_name}
            {delivery.invoice_number ? ` · invoice ${delivery.invoice_number}` : ""}
          </span>
          <span className="block text-xs font-semibold text-gray-500">
            {delivery.po_number} · {delivery.lines.map((line) => `${line.item_name} ${amount(line.expected_amount, line.unit)}`).join(", ")}
          </span>
        </span>
        <span className="btn btn-secondary btn-sm">{isOpen ? "Close" : "Check & confirm"}</span>
      </button>
      {isOpen ? (
        <div className="border-t border-gray-200 px-4 py-4">
          {blocked ? (
            <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
              Not linked to an inventory item: {delivery.unlinked_products.join(", ")}. Fix the product link first.
            </p>
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
                  <th className="py-2 pr-3">Item</th>
                  <th className="py-2 pr-3">Expected</th>
                  <th className="py-2 pr-3">Arrived</th>
                  <th className="py-2">Expiry (optional)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {delivery.lines.map((line) => {
                  const state = lines[line.purchase_order_item_id];
                  const isShort = Number(state.received) < Number(line.expected_amount);
                  return (
                    <tr key={line.purchase_order_item_id}>
                      <td className="py-2 pr-3 font-bold text-gray-900">{line.item_name}</td>
                      <td className="py-2 pr-3 tabular-nums text-gray-700">{amount(line.expected_amount, line.unit)}</td>
                      <td className="py-2 pr-3">
                        <label className="flex items-center gap-2">
                          <span className="sr-only">Arrived {line.item_name}</span>
                          <input
                            className={[
                              "w-28 rounded-lg border px-2 py-1.5 font-semibold tabular-nums",
                              isShort ? "border-amber-400 bg-amber-50" : "border-gray-300",
                            ].join(" ")}
                            inputMode="decimal"
                            min="0"
                            step="0.001"
                            type="number"
                            value={state.received}
                            onChange={(event) => setLine(line.purchase_order_item_id, { received: event.target.value })}
                          />
                          <span className="text-xs font-semibold text-gray-500">{unitName(line.unit)}</span>
                        </label>
                      </td>
                      <td className="py-2">
                        <input
                          aria-label={`Expiry date for ${line.item_name}`}
                          className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
                          type="date"
                          value={state.expiry}
                          onChange={(event) => setLine(line.purchase_order_item_id, { expiry: event.target.value })}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {shortLines.length ? (
            <p className="mt-3 text-sm font-bold text-amber-800">
              Short: {shortLines.map((line) => `${line.item_name} ${amount(Number(line.expected_amount) - Number(lines[line.purchase_order_item_id].received), line.unit)}`).join(", ")}. The manager will be told.
            </p>
          ) : null}
          {error ? (
            <p className="mt-3 text-sm font-bold text-red-700" role="alert">
              {error}
            </p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              className="btn btn-primary"
              disabled={blocked || invalid || isSaving}
              type="button"
              onClick={() => void handleConfirm()}
            >
              <PackageCheck size={16} />
              {shortLines.length ? "Confirm what arrived" : "Everything arrived"}
            </button>
            <button className="btn btn-secondary" disabled={isSaving} type="button" onClick={() => setLines(initial())}>
              Reset
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
