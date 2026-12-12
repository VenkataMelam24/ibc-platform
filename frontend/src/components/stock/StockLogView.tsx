import { ListOrdered, RefreshCw, Undo2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";

import IncomingOrders from "./IncomingOrders";
import PendingDeliveries from "./PendingDeliveries";
import ReconPanel from "./ReconPanel";
import WarehouseOrders from "./WarehouseOrders";
import { formatUnitAmount, isWholeUnit, unitName } from "../../utils/units";
import {
  listStockBalances,
  listStockMovements,
  recordStockUsage,
  undoStockMovement,
  type StockBalance,
  type StockMovement,
  type StockLocation,
  type StockMovementType,
  type UsageKind,
} from "../../services/stockService";

const PAGE_SIZE = 50;

const TYPE_FILTERS: Array<{ label: string; types: StockMovementType[] }> = [
  { label: "All", types: [] },
  { label: "Used", types: ["USED"] },
  { label: "Waste", types: ["WASTE"] },
  { label: "Deliveries & transfers", types: ["VENDOR_RECEIPT", "TRANSFER_IN", "TRANSFER_OUT"] },
  { label: "Recon", types: ["RECON_ADJUST"] },
  { label: "Undo", types: ["UNDO"] },
  { label: "Opening", types: ["OPENING"] },
];

const TYPE_LABEL: Record<StockMovementType, string> = {
  OPENING: "Opening stock",
  VENDOR_RECEIPT: "Delivery",
  TRANSFER_OUT: "Sent out",
  TRANSFER_IN: "Received",
  USED: "Used",
  WASTE: "Waste",
  RECON_ADJUST: "Recon",
  UNDO: "Undo",
};

const SOURCE_LABEL: Record<StockMovement["source"], string> = {
  APP: "App",
  ALEXA: "Alexa",
  CLAUDE: "Claude",
  SYSTEM: "System",
};

function formatAmount(value: string | number, unit: string, signed = false): string {
  return formatUnitAmount(value, unit, signed);
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** The stock log for one location (a branch or the head office warehouse). */
export default function StockLogView({
  locationType,
  branchId,
  locationName,
  stockMode,
  warehouseEnabled = true,
  isReady = true,
}: {
  locationType: StockLocation["locationType"];
  branchId?: string | null;
  locationName?: string | null;
  stockMode: "BARCODE" | "QUANTITY";
  /** Head office orders only exist while warehouse mode is on. */
  warehouseEnabled?: boolean;
  isReady?: boolean;
}) {
  const location = useMemo<StockLocation>(() => ({ locationType, branchId: branchId ?? null }), [locationType, branchId]);
  const isQuantityMode = stockMode === "QUANTITY";
  const isWarehouse = locationType === "WAREHOUSE";

  const [balances, setBalances] = useState<StockBalance[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [total, setTotal] = useState(0);
  const [typeFilter, setTypeFilter] = useState(0);
  const [sourceFilter, setSourceFilter] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [undoingId, setUndoingId] = useState("");

  async function load(offset = 0) {
    if (!isWarehouse && !branchId) return;
    setIsLoading(true);
    setError("");
    try {
      const [movementPage, balanceList] = await Promise.all([
        listStockMovements(location, {
          movementTypes: TYPE_FILTERS[typeFilter].types,
          source: sourceFilter || undefined,
          limit: PAGE_SIZE,
          offset,
        }),
        offset === 0 ? listStockBalances(location) : Promise.resolve(null),
      ]);
      setMovements((current) => (offset === 0 ? movementPage.items : [...current, ...movementPage.items]));
      setTotal(movementPage.total);
      if (balanceList) setBalances(balanceList.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load the stock log.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (isReady) void load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, locationType, branchId, typeFilter, sourceFilter]);

  async function handleUndo(movement: StockMovement) {
    setUndoingId(movement.id);
    setError("");
    setNotice("");
    try {
      await undoStockMovement(movement.id);
      setNotice(`Undone: ${formatAmount(Math.abs(Number(movement.quantity)), movement.unit)} ${movement.item_name}.`);
      await load(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to undo.");
    } finally {
      setUndoingId("");
    }
  }

  if (!isWarehouse && !branchId) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <ListOrdered className="mx-auto text-[#C0392B]" size={38} />
        <p className="mt-3 text-base font-bold text-gray-900">Select a branch</p>
        <p className="mt-1 text-sm text-gray-500">Choose a branch to see its stock log.</p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">Quantity stock</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-gray-950">Stock Log</h1>
          <p className="mt-2 max-w-3xl text-sm font-medium text-gray-600">
            Every change to {isWarehouse ? "the warehouse" : "this branch"}'s stock: deliveries, usage, waste and
            corrections, from the app or Alexa.
          </p>
          {locationName ? (
            <p className="mt-1 text-xs font-bold uppercase tracking-wide text-gray-500">{locationName}</p>
          ) : null}
        </div>
        <button className="btn btn-secondary" disabled={isLoading} type="button" onClick={() => void load(0)}>
          <RefreshCw className={isLoading ? "animate-spin" : ""} size={16} />
          Refresh
        </button>
      </div>

      {!isQuantityMode ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
          Stock is tracked with barcodes right now. This log fills up once quantity stock mode is turned on.
        </div>
      ) : null}
      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700" role="alert">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800" role="status">
          {notice}
        </div>
      ) : null}

      {isQuantityMode && isReady && isWarehouse ? (
        <WarehouseOrders
          onChanged={async (message) => {
            setNotice(message);
            setError("");
            await load(0);
          }}
        />
      ) : null}

      {isQuantityMode && isReady && !isWarehouse && warehouseEnabled ? (
        <IncomingOrders
          location={location}
          onConfirmed={async (message) => {
            setNotice(message);
            setError("");
            await load(0);
          }}
        />
      ) : null}

      {isQuantityMode && isReady ? (
        <PendingDeliveries
          location={location}
          onConfirmed={async (message) => {
            setNotice(message);
            setError("");
            await load(0);
          }}
        />
      ) : null}

      {isQuantityMode ? (
        <RecordUsageForm
          balances={balances}
          onRecorded={async (message) => {
            setNotice(message);
            setError("");
            await load(0);
          }}
          onError={(message) => {
            setError(message);
            setNotice("");
          }}
          location={location}
        />
      ) : null}

      {isQuantityMode && isReady ? (
        <ReconPanel
          balances={balances}
          location={location}
          onCounted={async (message) => {
            setNotice(message);
            setError("");
            await load(0);
          }}
        />
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-gray-200 px-5 py-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-gray-950">History</h2>
            <p className="mt-1 text-sm font-semibold text-gray-500">
              {total} entr{total === 1 ? "y" : "ies"}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="text-xs font-bold uppercase tracking-wide text-gray-500">
              Type
              <select
                className="mt-1 block rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold normal-case tracking-normal text-gray-900"
                value={typeFilter}
                onChange={(event) => setTypeFilter(Number(event.target.value))}
              >
                {TYPE_FILTERS.map((filter, index) => (
                  <option key={filter.label} value={index}>
                    {filter.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold uppercase tracking-wide text-gray-500">
              From
              <select
                className="mt-1 block rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold normal-case tracking-normal text-gray-900"
                value={sourceFilter}
                onChange={(event) => setSourceFilter(event.target.value)}
              >
                <option value="">Anywhere</option>
                <option value="APP">App</option>
                <option value="ALEXA">Alexa</option>
                <option value="CLAUDE">Claude</option>
                <option value="SYSTEM">System</option>
              </select>
            </label>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[860px] w-full divide-y divide-gray-200 text-left">
            <thead className="bg-gray-50">
              <tr>
                <Th>When</Th>
                <Th>Item</Th>
                <Th>Change</Th>
                <Th>Type</Th>
                <Th>By</Th>
                <Th>Note</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {movements.length === 0 ? (
                <tr>
                  <td className="px-4 py-8 text-center text-sm font-semibold text-gray-500" colSpan={7}>
                    {isLoading ? "Loading..." : "No stock changes yet."}
                  </td>
                </tr>
              ) : (
                movements.map((movement) => {
                  const quantity = Number(movement.quantity);
                  const undone = Boolean(movement.undone_by_movement_id);
                  return (
                    <tr key={movement.id} className={undone ? "bg-gray-50/70 text-gray-400" : ""}>
                      <Td>
                        <span className="whitespace-nowrap">{formatTime(movement.created_at)}</span>
                      </Td>
                      <Td>
                        <span className="font-bold text-gray-900">{movement.item_name}</span>
                      </Td>
                      <Td>
                        <span
                          className={[
                            "font-extrabold tabular-nums",
                            undone ? "line-through" : quantity < 0 ? "text-red-700" : "text-emerald-700",
                          ].join(" ")}
                        >
                          {formatAmount(movement.quantity, movement.unit, true)}
                        </span>
                      </Td>
                      <Td>
                        {TYPE_LABEL[movement.movement_type]}
                        {undone ? <span className="ml-2 rounded bg-gray-200 px-1.5 py-0.5 text-[11px] font-bold text-gray-600">Undone</span> : null}
                      </Td>
                      <Td>
                        <span className="font-semibold text-gray-800">{movement.actor_name ?? "—"}</span>
                        <span className="block text-xs text-gray-500">
                          {SOURCE_LABEL[movement.source]}
                          {movement.device_name ? ` · ${movement.device_name}` : ""}
                        </span>
                      </Td>
                      <Td>
                        {/* Long or unbroken text (e.g. a voice transcript) must never widen the table. */}
                        <div className="max-w-[18rem] [overflow-wrap:anywhere]">
                          {movement.note ? (
                            <span className="line-clamp-2 text-sm text-gray-700" title={clip(movement.note, 500)}>
                              {clip(movement.note, 200)}
                            </span>
                          ) : null}
                          {movement.spoken_text ? (
                            <span className="line-clamp-2 text-xs italic text-gray-500" title={clip(movement.spoken_text, 500)}>
                              “{clip(movement.spoken_text, 200)}”
                            </span>
                          ) : null}
                        </div>
                      </Td>
                      <Td>
                        {movement.can_undo ? (
                          <button
                            className="btn btn-secondary btn-sm"
                            disabled={undoingId === movement.id}
                            type="button"
                            onClick={() => void handleUndo(movement)}
                          >
                            <Undo2 size={14} />
                            Undo
                          </button>
                        ) : null}
                      </Td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {movements.length < total ? (
          <div className="border-t border-gray-200 px-5 py-3 text-center">
            <button className="btn btn-secondary btn-sm" disabled={isLoading} type="button" onClick={() => void load(movements.length)}>
              Load more
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}

export function RecordUsageForm({
  balances,
  location,
  onRecorded,
  onError,
  compact = false,
}: {
  balances: StockBalance[];
  location: StockLocation;
  onRecorded: (message: string) => Promise<void>;
  onError: (message: string) => void;
  /** Phone layout: one field per row, no "when Alexa is not around" hint. */
  compact?: boolean;
}) {
  const [itemId, setItemId] = useState("");
  const [kind, setKind] = useState<UsageKind>("USED");
  const [amountMode, setAmountMode] = useState<"unit" | "packs">("unit");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const item = balances.find((row) => row.item_id === itemId);
  const amountNumber = Number(amount);
  // The item's own unit (kg, litres, tins, ...) is the default; counted units take whole numbers only.
  const wholeOnly = amountMode === "packs" || (item ? isWholeUnit(item.unit) : false);
  const canUsePacks = Boolean(item) && !(isWholeUnit(item!.unit) && Number(item!.pack_size) === 1);
  const isValid = Boolean(item) && amount !== "" && amountNumber > 0 && (!wholeOnly || Number.isInteger(amountNumber));
  const amountInUnit = item ? (amountMode === "packs" ? amountNumber * Number(item.pack_size) : amountNumber) : 0;
  // Stock never goes below zero (the server refuses it too).
  const inStock = item ? Math.max(Number(item.quantity), 0) : 0;
  const isTooMuch = Boolean(item) && isValid && amountInUnit > inStock + 1e-9;

  function reset() {
    setAmount("");
    setNote("");
    setIsConfirming(false);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!isValid || !item || isTooMuch) return;
    if (!isConfirming) {
      setIsConfirming(true);
      return;
    }
    setIsSaving(true);
    try {
      await recordStockUsage(
        location,
        {
          itemId: item.item_id,
          kind,
          quantity: amountMode === "unit" ? amountNumber : undefined,
          packs: amountMode === "packs" ? amountNumber : undefined,
          note,
        },
      );
      const verb = kind === "USED" ? "used" : "wasted";
      await onRecorded(`Recorded: ${formatAmount(amountInUnit, item.unit)} ${item.item_name} ${verb}.`);
      reset();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Unable to record.");
      setIsConfirming(false);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm" onSubmit={handleSubmit}>
      <h2 className="text-lg font-extrabold text-gray-950">Take stock out</h2>
      <p className="mt-1 text-sm font-medium text-gray-500">
        {compact
          ? "Took something from the shelf? Note it here."
          : "For when Alexa is not around. Staff can also just say “Alexa, 2 kg onions use chestunam”."}
      </p>
      <div
        className={
          compact
            ? "mt-4 grid gap-4"
            : "mt-4 grid gap-4 md:grid-cols-[minmax(0,1.8fr)_auto_minmax(0,1.8fr)_minmax(0,1.3fr)] md:items-end"
        }
      >
        <Field label="Item">
          <select
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-900"
            required
            value={itemId}
            onChange={(event) => {
              setItemId(event.target.value);
              // Every item starts in its own unit (rice in kg, oil in litres, tomatoes in tins).
              setAmountMode("unit");
              setAmount("");
              setIsConfirming(false);
            }}
          >
            <option value="">Choose an item…</option>
            {balances.map((row) => (
              <option key={row.item_id} value={row.item_id}>
                {row.item_name} — {formatAmount(row.quantity, row.unit)} in stock
              </option>
            ))}
          </select>
        </Field>
        <Field label="Reason">
          <div className="flex rounded-lg border border-gray-300 p-0.5" role="group">
            {(["USED", "WASTE"] as const).map((value) => (
              <button
                aria-pressed={kind === value}
                className={[
                  "rounded-md px-3 py-1.5 text-sm font-bold",
                  kind === value ? "bg-[#C0392B] text-white" : "text-gray-600 hover:bg-gray-100",
                ].join(" ")}
                key={value}
                type="button"
                onClick={() => {
                  setKind(value);
                  setIsConfirming(false);
                }}
              >
                {value === "USED" ? "Used" : "Waste"}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Amount">
          <div className="flex gap-2">
            <input
              className="min-w-[5.5rem] flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold tabular-nums text-gray-900"
              aria-describedby={isTooMuch ? "take-out-too-much" : undefined}
              aria-invalid={isTooMuch || undefined}
              aria-label={item ? `Amount in ${amountMode === "unit" ? unitName(item.unit) : "packs"}` : "Amount"}
              inputMode="decimal"
              min="0"
              required
              step={wholeOnly ? "1" : "0.001"}
              type="number"
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value);
                setIsConfirming(false);
              }}
            />
            {/* The unit follows the chosen item (kg, litres, tins, ...); packs only when the item has them. */}
            <select
              aria-label="Unit"
              className="w-28 shrink-0 rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm font-semibold text-gray-900 disabled:bg-gray-50 disabled:text-gray-500"
              disabled={!item || !canUsePacks}
              value={amountMode}
              onChange={(event) => {
                setAmountMode(event.target.value as "unit" | "packs");
                setIsConfirming(false);
              }}
            >
              <option value="unit">{item ? unitName(item.unit) : "unit"}</option>
              {item && canUsePacks ? <option value="packs">packs ({item.pack_description})</option> : null}
            </select>
          </div>
        </Field>
        <Field label="Note (optional)">
          <input
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900"
            maxLength={500}
            placeholder={kind === "WASTE" ? "Why, e.g. spoiled" : "e.g. lunch prep"}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" disabled={!isValid || isTooMuch || isSaving} type="submit">
          {isConfirming ? "Yes, record it" : "Record"}
        </button>
        {isTooMuch && item ? (
          <p className="text-sm font-bold text-[#C0392B]" id="take-out-too-much" role="alert">
            Only {formatAmount(inStock, item.unit)} {item.item_name} in stock. Check the amount. If the shelf really
            has more, count it first in Recon below (or confirm the delivery).
          </p>
        ) : null}
        {isConfirming && item && !isTooMuch ? (
          <>
            <p className="text-sm font-bold text-gray-800" role="status">
              Take {formatAmount(amountInUnit, item.unit)} {item.item_name} out as {kind === "USED" ? "used" : "waste"}?
              {" "}Left after: {formatAmount(Number(item.quantity) - amountInUnit, item.unit)}.
            </p>
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => setIsConfirming(false)}>
              Change
            </button>
          </>
        ) : null}
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-xs font-bold uppercase tracking-wide text-gray-500">
      {label}
      <div className="mt-1 normal-case tracking-normal">{children}</div>
    </label>
  );
}

function Th({ children }: { children: ReactNode }) {
  return <th className="px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-gray-500">{children}</th>;
}

function Td({ children }: { children: ReactNode }) {
  return <td className="px-4 py-3 align-top text-sm">{children}</td>;
}
