import { PackageOpen, Send, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";

import {
  dispatchOrder,
  listOpenShortages,
  listWarehouseOrders,
  packOrder,
  resolveShortage,
  type ShortageResolution,
  type TransferOrder,
  type TransferShortage,
} from "../../services/stockService";
import AmountLines, { changedLines, formatAmount, hasInvalid, initialValues, type AmountLine } from "./AmountLines";

/** Warehouse work in quantity mode: branch orders to pack and dispatch, and shortages to settle. */
export default function WarehouseOrders({ onChanged }: { onChanged: (message: string) => Promise<void> | void }) {
  const [orders, setOrders] = useState<TransferOrder[]>([]);
  const [shortages, setShortages] = useState<TransferShortage[]>([]);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState("");

  async function load() {
    try {
      const [orderList, shortageList] = await Promise.all([listWarehouseOrders(), listOpenShortages()]);
      setOrders(orderList.items);
      setShortages(shortageList.items);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load warehouse orders.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function done(message: string) {
    setOpenId("");
    await load();
    await onChanged(message);
  }

  if (!error && orders.length === 0 && shortages.length === 0) return null;

  return (
    <section className="rounded-2xl border border-sky-200 bg-sky-50/60 p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <PackageOpen className="text-sky-700" size={20} />
        <h2 className="text-lg font-extrabold text-gray-950">Branch orders</h2>
      </div>
      {error ? (
        <p className="mt-3 text-sm font-bold text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-4 space-y-3">
        {orders.map((order) => (
          <OrderCard
            isOpen={openId === order.order_id}
            key={order.order_id}
            order={order}
            onDone={done}
            onToggle={() => setOpenId(openId === order.order_id ? "" : order.order_id)}
          />
        ))}
      </div>
      {shortages.length ? (
        <>
          <h3 className="mt-6 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-amber-800">
            <TriangleAlert size={16} /> Shortages to settle ({shortages.length})
          </h3>
          <div className="mt-3 space-y-3">
            {shortages.map((shortage) => (
              <ShortageCard key={shortage.case_id} shortage={shortage} onDone={done} />
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}

function OrderCard({
  order,
  isOpen,
  onToggle,
  onDone,
}: {
  order: TransferOrder;
  isOpen: boolean;
  onToggle: () => void;
  onDone: (message: string) => Promise<void>;
}) {
  const isPacked = order.status === "PACKED" || order.status === "PARTIALLY_PACKED";
  const lines: AmountLine[] = order.lines.map((line) => ({
    id: line.order_item_id,
    name: line.item_name,
    unit: line.unit,
    expected: isPacked ? line.packed_quantity : line.requested_quantity,
    hint: line.warehouse_stock !== null ? `In warehouse: ${formatAmount(line.warehouse_stock, line.unit)}` : undefined,
  }));
  const [values, setValues] = useState(() => initialValues(lines));
  const [reason, setReason] = useState("");
  const [person, setPerson] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const changes = changedLines(lines, values);
  const isShort = changes.some((change) => change.value < Number(lines.find((l) => l.id === change.id)?.expected));

  async function run(action: () => Promise<string>) {
    setIsSaving(true);
    setError("");
    try {
      await onDone(await action());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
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
            {order.order_number} · {order.branch_name}
            <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-bold text-gray-600">
              {isPacked ? "Packed, ready to send" : "To pack"}
            </span>
          </span>
          <span className="block text-xs font-semibold text-gray-500">
            {lines.map((line) => `${line.name} ${formatAmount(line.expected, line.unit)}`).join(", ")}
          </span>
        </span>
        <span className="btn btn-secondary btn-sm">{isOpen ? "Close" : isPacked ? "Dispatch" : "Pack"}</span>
      </button>
      {isOpen ? (
        <div className="border-t border-gray-200 px-4 py-4">
          {isPacked ? (
            <>
              {order.packing_shortage_reason ? (
                <p className="mb-3 text-sm font-bold text-amber-800">Packed short: {order.packing_shortage_reason}</p>
              ) : null}
              <label className="block text-xs font-bold uppercase tracking-wide text-gray-500">
                Delivery person (optional)
                <input
                  className="mt-1 block w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm normal-case tracking-normal text-gray-900"
                  maxLength={255}
                  value={person}
                  onChange={(event) => setPerson(event.target.value)}
                />
              </label>
              <button
                className="btn btn-primary mt-4"
                disabled={isSaving}
                type="button"
                onClick={() =>
                  void run(async () => {
                    await dispatchOrder(order.order_id, { deliveryPersonName: person });
                    return `${order.order_number} sent to ${order.branch_name}. Warehouse stock is updated.`;
                  })
                }
              >
                <Send size={16} /> Send to branch
              </button>
            </>
          ) : (
            <>
              <AmountLines
                expectedLabel="Ordered"
                inputLabel="Packed"
                lines={lines}
                values={values}
                onChange={(id, value) => setValues((current) => ({ ...current, [id]: value }))}
              />
              {isShort ? (
                <label className="mt-3 block text-xs font-bold uppercase tracking-wide text-gray-500">
                  Why less? (required)
                  <input
                    className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm normal-case tracking-normal text-gray-900"
                    maxLength={1000}
                    placeholder="e.g. not enough onions in the warehouse"
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
              ) : null}
              <button
                className="btn btn-primary mt-4"
                disabled={hasInvalid(lines, values) || (isShort && !reason.trim()) || isSaving}
                type="button"
                onClick={() =>
                  void run(async () => {
                    await packOrder(
                      order.order_id,
                      changes.map((change) => ({ orderItemId: change.id, packedQuantity: change.value })),
                      reason,
                    );
                    return `${order.order_number} packed${isShort ? " short" : ""}.`;
                  })
                }
              >
                <PackageOpen size={16} /> {isShort ? "Mark packed (short)" : "Mark packed"}
              </button>
            </>
          )}
          {error ? (
            <p className="mt-3 text-sm font-bold text-red-700" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const RESOLUTIONS: Array<{ value: ShortageResolution; label: string; help: string }> = [
  { value: "FOUND_AT_BRANCH", label: "Found at branch", help: "It turned up: add it to the branch's stock." },
  { value: "BACK_AT_WAREHOUSE", label: "Back at warehouse", help: "It never left or came back: add it to the warehouse." },
  { value: "TRANSIT_LOSS", label: "Lost in transit", help: "Write it off. Needs a note." },
];

function ShortageCard({
  shortage,
  onDone,
}: {
  shortage: TransferShortage;
  onDone: (message: string) => Promise<void>;
}) {
  const [resolution, setResolution] = useState<ShortageResolution>("FOUND_AT_BRANCH");
  const [note, setNote] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const needsNote = resolution === "TRANSIT_LOSS";

  async function handleResolve() {
    setIsSaving(true);
    setError("");
    try {
      await resolveShortage(shortage.case_id, resolution, note);
      await onDone(`${shortage.case_number} settled.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to settle.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-amber-200 bg-white px-4 py-3">
      <p className="text-sm font-extrabold text-gray-950">
        {shortage.case_number} · {shortage.order_number} · {shortage.branch_name}
      </p>
      <p className="text-xs font-semibold text-gray-600">
        {shortage.lines
          .map((line) => `${line.item_name}: ${formatAmount(line.missing, line.unit)} missing (sent ${formatAmount(line.expected, line.unit)})`)
          .join("; ")}
      </p>
      {shortage.reason ? <p className="mt-1 text-xs italic text-gray-500">“{shortage.reason}”</p> : null}
      <fieldset className="mt-3 flex flex-wrap gap-2">
        <legend className="sr-only">How was it settled?</legend>
        {RESOLUTIONS.map((option) => (
          <label
            className={[
              "cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-bold",
              resolution === option.value ? "border-[#C0392B] bg-[#C0392B] text-white" : "border-gray-300 text-gray-700",
            ].join(" ")}
            key={option.value}
            title={option.help}
          >
            <input
              checked={resolution === option.value}
              className="sr-only"
              name={`resolution-${shortage.case_id}`}
              type="radio"
              value={option.value}
              onChange={() => setResolution(option.value)}
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      <p className="mt-1 text-xs text-gray-500">{RESOLUTIONS.find((option) => option.value === resolution)?.help}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          aria-label={`Note for ${shortage.case_number}`}
          className="min-w-[240px] flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm"
          maxLength={1000}
          placeholder={needsNote ? "What happened? (required)" : "Note (optional)"}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <button
          className="btn btn-primary btn-sm"
          disabled={isSaving || (needsNote && !note.trim())}
          type="button"
          onClick={() => void handleResolve()}
        >
          Settle
        </button>
      </div>
      {error ? (
        <p className="mt-2 text-sm font-bold text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
