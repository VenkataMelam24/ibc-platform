import { PackageCheck, Warehouse } from "lucide-react";
import { useEffect, useState } from "react";

import {
  listIncomingOrders,
  receiveOrder,
  type StockLocation,
  type TransferOrder,
} from "../../services/stockService";
import AmountLines, { changedLines, formatAmount, hasInvalid, initialValues, type AmountLine } from "./AmountLines";

/** Head office orders on their way to this branch: count what came and confirm. */
export default function IncomingOrders({
  location,
  onConfirmed,
}: {
  location: StockLocation;
  onConfirmed: (message: string) => Promise<void> | void;
}) {
  const [orders, setOrders] = useState<TransferOrder[]>([]);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState("");

  async function load() {
    try {
      setOrders((await listIncomingOrders(location)).items);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load head office orders.");
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.locationType, location.branchId]);

  if (!error && orders.length === 0) return null;

  return (
    <section className="rounded-2xl border border-sky-200 bg-sky-50/60 p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <Warehouse className="text-sky-700" size={20} />
        <h2 className="text-lg font-extrabold text-gray-950">
          Head office orders arriving <span className="text-sky-700">({orders.length})</span>
        </h2>
      </div>
      <p className="mt-1 text-sm font-medium text-gray-600">
        Count what came in and confirm, or say “Alexa, head office delivery vachindi”.
      </p>
      {error ? (
        <p className="mt-3 text-sm font-bold text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-4 space-y-3">
        {orders.map((order) => (
          <IncomingOrderCard
            isOpen={openId === order.order_id}
            key={order.order_id}
            order={order}
            onToggle={() => setOpenId(openId === order.order_id ? "" : order.order_id)}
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

function IncomingOrderCard({
  order,
  isOpen,
  onToggle,
  onConfirmed,
}: {
  order: TransferOrder;
  isOpen: boolean;
  onToggle: () => void;
  onConfirmed: (message: string) => Promise<void>;
}) {
  const lines: AmountLine[] = order.lines
    .filter((line) => Number(line.packed_quantity) > 0)
    .map((line) => ({ id: line.order_item_id, name: line.item_name, unit: line.unit, expected: line.packed_quantity }));
  const [values, setValues] = useState(() => initialValues(lines));
  const [note, setNote] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const changes = changedLines(lines, values);
  const isShort = changes.some((change) => change.value < Number(lines.find((l) => l.id === change.id)?.expected));

  async function handleConfirm() {
    setIsSaving(true);
    setError("");
    try {
      const result = await receiveOrder(
        order.order_id,
        changes.map((change) => ({ orderItemId: change.id, receivedQuantity: change.value })),
        note,
      );
      await onConfirmed(
        result.shortage
          ? `${order.order_number} received short. Case ${result.shortage.case_number} is open for head office.`
          : `${order.order_number} received in full and added to stock.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to confirm.");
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
            {order.order_number}
            {order.delivery_person_name ? ` · with ${order.delivery_person_name}` : ""}
          </span>
          <span className="block text-xs font-semibold text-gray-500">
            {lines.map((line) => `${line.name} ${formatAmount(line.expected, line.unit)}`).join(", ")}
          </span>
        </span>
        <span className="btn btn-secondary btn-sm">{isOpen ? "Close" : "Check & confirm"}</span>
      </button>
      {isOpen ? (
        <div className="border-t border-gray-200 px-4 py-4">
          <AmountLines
            expectedLabel="Sent"
            inputLabel="Arrived"
            lines={lines}
            values={values}
            onChange={(id, value) => setValues((current) => ({ ...current, [id]: value }))}
          />
          {isShort ? (
            <label className="mt-3 block text-xs font-bold uppercase tracking-wide text-gray-500">
              What happened? (optional)
              <input
                className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm normal-case tracking-normal text-gray-900"
                maxLength={1000}
                placeholder="e.g. one crate missing from the van"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
          ) : null}
          {error ? (
            <p className="mt-3 text-sm font-bold text-red-700" role="alert">
              {error}
            </p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              className="btn btn-primary"
              disabled={hasInvalid(lines, values) || isSaving}
              type="button"
              onClick={() => void handleConfirm()}
            >
              <PackageCheck size={16} />
              {isShort ? "Confirm what arrived" : "Everything arrived"}
            </button>
            <button className="btn btn-secondary" disabled={isSaving} type="button" onClick={() => setValues(initialValues(lines))}>
              Reset
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
