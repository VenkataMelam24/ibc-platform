import { Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import ReconPanel from "../../components/stock/ReconPanel";
import { RecordUsageForm } from "../../components/stock/StockLogView";
import { getStaffBranches } from "../../services/staffAvailabilityService";
import { getStaffProfile } from "../../services/staffMeService";
import {
  listStockBalances,
  listStockMovements,
  undoStockMovement,
  type StockBalance,
  type StockLocation,
  type StockMovement,
} from "../../services/stockService";
import { formatUnitAmount } from "../../utils/units";

/** Staff: take stock out and count stock (recon) from the phone, without Alexa. */
export default function StaffStockPage() {
  const [branchId, setBranchId] = useState<string | null>(null);
  const [branchName, setBranchName] = useState("");
  const [stockMode, setStockMode] = useState<"BARCODE" | "QUANTITY" | null>(null);
  const [balances, setBalances] = useState<StockBalance[]>([]);
  const [mine, setMine] = useState<StockMovement[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [undoingId, setUndoingId] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  const location = useMemo<StockLocation>(() => ({ locationType: "BRANCH", branchId }), [branchId]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [profile, branches] = await Promise.all([getStaffProfile(), getStaffBranches()]);
        if (!alive) return;
        const id = profile.branch_id ?? branches[0]?.id ?? null;
        setBranchId(id);
        setBranchName(profile.branch_name ?? branches.find((b) => b.id === id)?.name ?? "");
        if (!id) setIsLoading(false);
      } catch (err) {
        if (!alive) return;
        setError(err instanceof Error ? err.message : "Could not load your branch.");
        setIsLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (!branchId) return;
    try {
      const [balanceList, movements] = await Promise.all([
        listStockBalances(location),
        listStockMovements(location, { limit: 30 }),
      ]);
      setStockMode(balanceList.stock_mode);
      setBalances(balanceList.items);
      // The server only marks your own entries from the last 15 minutes as undoable.
      setMine(movements.items.filter((m) => m.can_undo).slice(0, 5));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load stock.");
    } finally {
      setIsLoading(false);
    }
  }, [branchId, location]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleUndo(movement: StockMovement) {
    setUndoingId(movement.id);
    setError("");
    try {
      await undoStockMovement(movement.id);
      setNotice(`Undone: ${formatUnitAmount(Math.abs(Number(movement.quantity)), movement.unit)} ${movement.item_name}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not undo.");
    } finally {
      setUndoingId("");
    }
  }

  async function done(message: string) {
    setError("");
    setNotice(message);
    await load();
  }

  return (
    <div className="space-y-4 px-4 py-5">
      <header>
        <h1 className="text-2xl font-extrabold text-gray-950">Stock</h1>
        {branchName ? <p className="text-sm font-semibold text-gray-500">{branchName}</p> : null}
      </header>

      {notice ? (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800" role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700" role="alert">
          {error}
        </p>
      ) : null}

      {isLoading ? (
        <p className="text-sm font-semibold text-gray-500">Loading…</p>
      ) : !branchId ? (
        <p className="rounded-xl bg-white p-4 text-sm font-semibold text-gray-600">You are not assigned to a branch yet.</p>
      ) : stockMode !== "QUANTITY" ? (
        <p className="rounded-xl bg-white p-4 text-sm font-semibold text-gray-600">
          Stock at this branch is tracked with barcode scans. Ask your manager.
        </p>
      ) : (
        <>
          <RecordUsageForm
            balances={balances}
            compact
            location={location}
            onError={(message) => {
              setNotice("");
              setError(message);
            }}
            onRecorded={done}
          />

          {mine.length > 0 ? (
            <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
              <h2 className="text-base font-extrabold text-gray-950">Your last entries</h2>
              <p className="text-xs font-semibold text-gray-500">Made a mistake? You can undo for 15 minutes.</p>
              <ul className="mt-3 divide-y divide-gray-100">
                {mine.map((movement) => (
                  <li className="flex items-center justify-between gap-3 py-2" key={movement.id}>
                    <span className="text-sm font-semibold text-gray-800">
                      {formatUnitAmount(Math.abs(Number(movement.quantity)), movement.unit)} {movement.item_name}
                      <span className="text-gray-500"> · {movement.movement_type === "WASTE" ? "waste" : "used"}</span>
                    </span>
                    <button
                      className="btn btn-secondary btn-sm"
                      disabled={undoingId === movement.id}
                      type="button"
                      onClick={() => void handleUndo(movement)}
                    >
                      <Undo2 size={14} />
                      Undo
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <ReconPanel balances={balances} location={location} showRecentCounts={false} onCounted={done} />
        </>
      )}
    </div>
  );
}
