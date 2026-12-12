import {
  Minus,
  PackageCheck,
  Plus,
  RefreshCw,
  Send,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import {
  clearReplenishmentCart,
  generateReplenishmentCart,
  getPendingScanVariances,
  getReplenishmentCart,
  InventoryRequestError,
  markReplenishmentCartReviewed,
  submitReplenishmentCart,
  updateReplenishmentCartItem,
} from "../../../services/inventoryService";
import { downloadDirectPOPdf } from "../../../services/branchDirectProcurementService";
import type {
  BranchReplenishmentCart,
  BranchReplenishmentCartItem,
  BranchReplenishmentWaitingCoveredItem,
  BranchStockStatus,
  InventoryScanVariance,
  InventoryUnit,
} from "../../../types/inventory";


type CartError = {
  message: string;
  endpoint?: string;
  status?: number;
  detail?: string;
};


export default function ReplenishmentCartTab({
  branchId,
  warehouseEnabled,
  onCartCountChange,
}: {
  branchId: string;
  warehouseEnabled: boolean;
  onCartCountChange?: (count: number) => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [cart, setCart] = useState<BranchReplenishmentCart | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [updatingItemId, setUpdatingItemId] = useState<string | null>(null);
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [submitNotes, setSubmitNotes] = useState("");
  const [waitingCoveredItems, setWaitingCoveredItems] = useState<BranchReplenishmentWaitingCoveredItem[]>([]);
  const [pendingVariances, setPendingVariances] = useState<InventoryScanVariance[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<CartError | null>(null);

  const activeItems = useMemo(
    () => (cart?.items ?? []).filter((item) => !item.is_removed),
    [cart],
  );
  const displayedItems = useMemo(
    () => [...(cart?.items ?? [])].sort((first, second) => {
      const vendorOrder = (first.recommended_vendor_name ?? "").localeCompare(
        second.recommended_vendor_name ?? "",
      );
      return vendorOrder || first.item_name.localeCompare(second.item_name);
    }),
    [cart],
  );
  const vendorGroups = useMemo(() => {
    const groups = new Map<string, {
      vendorId: string;
      vendorName: string;
      currency: string;
      items: BranchReplenishmentCartItem[];
      subtotal: number;
      totalPacks: number;
    }>();
    for (const item of displayedItems.filter((row) => !row.is_removed)) {
      const vendorId = item.recommended_vendor_id ?? "unassigned";
      const currency = item.recommended_currency ?? "EUR";
      const key = `${vendorId}-${currency}`;
      const group = groups.get(key) ?? {
        vendorId,
        vendorName: item.recommended_vendor_name ?? "Vendor price required",
        currency,
        items: [],
        subtotal: 0,
        totalPacks: 0,
      };
      group.items.push(item);
      group.totalPacks += item.manager_units;
      group.subtotal += Number(item.recommended_unit_price ?? 0) * item.manager_units;
      groups.set(key, group);
    }
    return Array.from(groups.values());
  }, [displayedItems]);
  const submittableItems = useMemo(
    () => activeItems.filter((item) => item.manager_units > 0),
    [activeItems],
  );
  const isCartSubmitted = cart?.status === "SUBMITTED";
  const isCartEditable = cart?.status === "DRAFT" || cart?.status === "REVIEWED";
  const canSubmitCart = Boolean(cart && isCartEditable && submittableItems.length > 0);
  const totalRequestedUnits = useMemo(
    () => submittableItems.reduce((total, item) => total + item.manager_units, 0),
    [submittableItems],
  );

  useEffect(() => {
    void loadCart();
  }, [branchId]);

  useEffect(() => {
    const state = location.state as { replenishmentMessage?: string } | null;
    if (state?.replenishmentMessage) {
      setMessage(state.replenishmentMessage);
    }
  }, [location.state]);

  useEffect(() => {
    onCartCountChange?.(isCartEditable ? cart?.active_items_count ?? 0 : 0);
  }, [cart?.active_items_count, cart?.status, onCartCountChange]);

  async function loadCart() {
    if (!branchId) return;
    setIsLoading(true);
    setError(null);
    try {
      const [response, variances] = await Promise.all([
        getReplenishmentCart(branchId),
        getPendingScanVariances(branchId),
      ]);
      setCart(response.cart ?? null);
      setWaitingCoveredItems(response.waiting_covered_items ?? response.cart?.waiting_covered_items ?? []);
      setPendingVariances(variances);
      if (!response.cart && response.message) {
        setMessage(response.message);
      }
    } catch (caughtError) {
      setCart(null);
      setError(toCartError(caughtError, "Unable to load replenishment cart."));
    } finally {
      setIsLoading(false);
    }
  }

  async function regenerateCart() {
    if (!branchId) return;
    setIsGenerating(true);
    setError(null);
    setMessage("");
    try {
      const response = await generateReplenishmentCart(branchId);
      const variances = await getPendingScanVariances(branchId);
      setCart(response.cart ?? null);
      setWaitingCoveredItems(response.waiting_covered_items ?? response.cart?.waiting_covered_items ?? []);
      setPendingVariances(variances);
      setMessage(response.message || (response.cart ? "Cart regenerated from latest live stock." : "No active replenishment cart available."));
    } catch (caughtError) {
      setError(toCartError(caughtError, "Unable to generate replenishment cart."));
    } finally {
      setIsGenerating(false);
    }
  }

  async function clearCart() {
    if (!cart) return;
    if (isCartSubmitted) return;
    const confirmed = window.confirm("Clear this replenishment cart draft?");
    if (!confirmed) return;
    setIsClearing(true);
    setError(null);
    setMessage("");
    try {
      await clearReplenishmentCart(cart.id);
      setCart(null);
      setMessage("Cart cleared.");
    } catch (caughtError) {
      setError(toCartError(caughtError, "Unable to clear cart."));
    } finally {
      setIsClearing(false);
    }
  }

  async function markReviewed() {
    if (!cart) return;
    if (isCartSubmitted) return;
    setIsReviewing(true);
    setError(null);
    setMessage("");
    try {
      const response = await markReplenishmentCartReviewed(cart.id);
      setCart(response);
      setMessage("Cart marked reviewed.");
    } catch (caughtError) {
      setError(toCartError(caughtError, "Unable to mark cart reviewed."));
    } finally {
      setIsReviewing(false);
    }
  }

  async function updateItem(
    item: BranchReplenishmentCartItem,
    nextUnits: number,
    options: { note?: string | null; isRemoved?: boolean | null } = {},
  ) {
    if (!cart) return;
    if (isCartSubmitted) return;
    if (options.isRemoved && item.trigger_type === "REQUIRED") {
      const confirmed = window.confirm("This is a required low-stock item. Remove anyway?");
      if (!confirmed) return;
    }
    const managerUnits = Math.max(0, Math.floor(nextUnits));
    setUpdatingItemId(item.id);
    setError(null);
    setMessage("");
    try {
      const response = await updateReplenishmentCartItem(item.id, {
        manager_units: managerUnits,
        item_note: options.note !== undefined ? options.note : item.item_note ?? null,
        is_removed: options.isRemoved,
      });
      setCart(response);
    } catch (caughtError) {
      setError(toCartError(caughtError, "Unable to update cart item."));
    } finally {
      setUpdatingItemId(null);
    }
  }

  async function submitCart() {
    if (!cart || !canSubmitCart) return;
    setIsSubmitting(true);
    setError(null);
    setMessage("");
    try {
      const response = await submitReplenishmentCart(cart.id, {
        notes: submitNotes.trim() || null,
      });
      setCart(null);
      setMessage(
        response.message || "Order submitted successfully.",
      );
      if (!warehouseEnabled && response.direct_purchase_orders?.length) {
        // Emailed orders went to the vendor with the PDF; download only the ones that were not,
        // so the manager can send those themselves.
        for (const purchaseOrder of response.direct_purchase_orders.filter((po) => !po.vendor_emailed_at)) {
          const blob = await downloadDirectPOPdf(branchId, purchaseOrder.id);
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement("a");
          anchor.href = url;
          anchor.download = `${purchaseOrder.po_number}.pdf`;
          anchor.click();
          URL.revokeObjectURL(url);
        }
      }
      setSubmitNotes("");
      setIsSubmitModalOpen(false);
      navigate("/branch-manager/orders", {
        state: { notice: response.message, emailNotes: response.vendor_email_notes ?? [] },
      });
    } catch (caughtError) {
      setError(toCartError(
        caughtError,
        warehouseEnabled
          ? "Unable to submit cart to Head Office."
          : "Unable to create direct vendor orders.",
      ));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!branchId) {
    return (
      <EmptyState
        actionLabel=""
        isBusy={false}
        message="Choose an assigned branch to view replenishment."
        title="Select a branch"
        onAction={undefined}
      />
    );
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-gray-950">Replenishment Cart</h2>
            <p className="mt-1 text-sm font-medium text-gray-600">
              {warehouseEnabled
                ? "Review low-stock items and prepare quantities to bring stock back to max level."
                : "Review branch stock suggestions. Products are assigned to the lowest-priced active vendor."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn btn-primary"
              disabled={isGenerating}
              type="button"
              onClick={regenerateCart}
            >
              <RefreshCw className={isGenerating ? "animate-spin" : ""} size={16} />
              {cart && !isCartSubmitted ? "Regenerate Cart" : "Generate New Cart"}
            </button>
            <button
              className="btn btn-secondary"
              disabled={!cart || isClearing || isCartSubmitted}
              type="button"
              onClick={clearCart}
            >
              <Trash2 size={16} />
              {isClearing ? "Clearing..." : "Clear Cart"}
            </button>
          </div>
        </div>
      </section>

      {message ? <Notice tone="success" message={message} /> : null}
      {error ? <Notice tone="error" {...error} /> : null}
      {pendingVariances.length > 0 ? (
        <Notice
          tone="warning"
          message="Stock differences are pending confirmation. Replenishment will update only after consumption is confirmed."
        />
      ) : null}

      {isLoading ? (
        <div className="h-64 animate-pulse rounded-2xl bg-gray-100" />
      ) : !cart || isCartSubmitted || activeItems.length === 0 ? (
        <>
          <EmptyState
            actionLabel={isGenerating ? "Generating..." : "Generate New Cart"}
            isBusy={isGenerating}
            message={
              waitingCoveredItems.length > 0
                ? "Some low-stock items are already covered by waiting-for-arrival orders."
                : "Submitted orders are available in Orders."
            }
            secondaryActionLabel="View Orders"
            title={
              waitingCoveredItems.length > 0
                ? "No new replenishment needed"
                : "No active replenishment cart"
            }
            onSecondaryAction={() => navigate("/branch-manager/orders")}
            onAction={regenerateCart}
          />
          <WaitingCoveredSection items={waitingCoveredItems} />
        </>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard label="Required Items" value={cart.required_count} tone="red" />
            <SummaryCard label="Suggested Items" value={cart.suggested_count} tone="amber" />
            <SummaryCard label="Total Items" value={cart.active_items_count} tone="default" />
            <SummaryCard label="Last Generated" value={formatDateTime(cart.generated_at)} tone="default" />
          </section>

          <section className="rounded-2xl border border-[#E8B96A]/40 bg-[#E8B96A]/10 p-4">
            <p className="text-sm font-bold text-[#3D0F0F]">
              {warehouseEnabled
                ? "This cart is ready for manager review. Submit it to Head Office after confirming quantities."
                : "This cart is ready for manager review. Items are grouped by the lowest-priced active vendor."}
            </p>
            <p className="mt-1 text-xs font-semibold text-[#3D0F0F]/75">
              Waiting for Arrival Stock is calculated from submitted/packing/packed branch orders that have not yet been received by the branch.
            </p>
          </section>

          <WaitingCoveredSection items={waitingCoveredItems} />

          {!warehouseEnabled ? (
            <section className="space-y-4 rounded-2xl bg-gray-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3 px-1">
                <div>
                  <h3 className="text-xl font-extrabold text-gray-950">Cart by Vendor</h3>
                  <p className="mt-1 text-sm font-semibold text-gray-500">
                    {vendorGroups.length} vendor{vendorGroups.length === 1 ? "" : "s"} · {activeItems.length} items
                  </p>
                </div>
              </div>
              {vendorGroups.map((group) => (
                <article className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm" key={`${group.vendorId}-${group.currency}`}>
                  <header className="flex flex-col gap-3 border-b border-gray-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h4 className="text-lg font-extrabold text-gray-950">{group.vendorName}</h4>
                      <p className="mt-1 text-xs font-bold text-gray-500">
                        {group.items.length} item{group.items.length === 1 ? "" : "s"} · {group.totalPacks} packs
                      </p>
                    </div>
                    <p className="text-lg font-extrabold text-[#6B1E2E]">
                      {formatMoney(group.subtotal, group.currency)}
                    </p>
                  </header>
                  <div className="overflow-x-auto">
                    <table className="min-w-[1000px] divide-y divide-gray-200 text-left">
                      <CartTableHead />
                      <tbody className="divide-y divide-gray-100">
                        {group.items.map((item) => (
                          <CartItemRow
                            item={item}
                            isLocked={isCartSubmitted}
                            isUpdating={updatingItemId === item.id}
                            key={item.id}
                            showVendor={false}
                            onUpdate={updateItem}
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                </article>
              ))}
            </section>
          ) : (
            <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
              <table className="min-w-[1100px] divide-y divide-gray-200 text-left">
                <CartTableHead showVendor={!warehouseEnabled} />
                <tbody className="divide-y divide-gray-100">
                  {displayedItems.map((item) => (
                    <CartItemRow
                      item={item}
                      isLocked={isCartSubmitted}
                      isUpdating={updatingItemId === item.id}
                      key={item.id}
                      showVendor={!warehouseEnabled}
                      onUpdate={updateItem}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            </section>
          )}

          <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
              <button
                className="btn btn-success"
                disabled={isReviewing || cart.status !== "DRAFT"}
                type="button"
                onClick={markReviewed}
              >
                {isReviewing ? "Marking..." : "Mark Reviewed"}
              </button>
              <button
                className={canSubmitCart ? "btn btn-primary" : "btn btn-disabled"}
                disabled={!canSubmitCart || isSubmitting}
                title={warehouseEnabled
                  ? "Submit this reviewed cart to Head Office."
                  : "Create one direct purchase order for each recommended vendor."}
                type="button"
                onClick={() => setIsSubmitModalOpen(true)}
              >
                <Send size={16} />
                {isSubmitting
                  ? "Submitting..."
                  : warehouseEnabled
                    ? "Submit to Head Office"
                    : "Create Vendor Orders"}
              </button>
            </div>
          </section>

          {isSubmitModalOpen ? (
            <SubmitCartModal
              cart={cart}
              isSubmitting={isSubmitting}
              notes={submitNotes}
              totalRequestedUnits={totalRequestedUnits}
              warehouseEnabled={warehouseEnabled}
              onCancel={() => setIsSubmitModalOpen(false)}
              onConfirm={submitCart}
              onNotesChange={setSubmitNotes}
            />
          ) : null}
        </>
      )}
    </div>
  );
}


function toCartError(error: unknown, fallbackMessage: string): CartError {
  if (error instanceof InventoryRequestError) {
    return {
      message: error.message,
      endpoint: error.endpoint,
      status: error.status,
      detail: error.detail,
    };
  }
  if (error instanceof Error) {
    return { message: error.message };
  }
  return { message: fallbackMessage };
}


function CartItemRow({
  isLocked,
  isUpdating,
  item,
  onUpdate,
  showVendor,
}: {
  isLocked: boolean;
  isUpdating: boolean;
  item: BranchReplenishmentCartItem;
  onUpdate: (
    item: BranchReplenishmentCartItem,
    nextUnits: number,
    options?: { note?: string | null; isRemoved?: boolean | null },
  ) => void;
  showVendor: boolean;
}) {
  const [note, setNote] = useState(item.item_note ?? "");

  useEffect(() => {
    setNote(item.item_note ?? "");
  }, [item.item_note]);

  return (
    <tr className={item.is_removed ? "bg-gray-50 opacity-60" : "bg-white hover:bg-gray-50/60"}>
      <td className="px-4 py-4">
        <p className="text-sm font-extrabold text-gray-950">{item.item_name}</p>
        <p className="mt-1 text-xs font-semibold text-gray-500">{item.pack_description}</p>
      </td>
      {showVendor ? (
        <td className="px-4 py-4">
          <p className="text-sm font-extrabold text-gray-950">
            {item.recommended_vendor_name ?? "No active vendor"}
          </p>
          <p className="mt-1 text-xs font-semibold text-emerald-700">
            {item.recommended_unit_price != null
              ? formatMoney(item.recommended_unit_price, item.recommended_currency ?? "EUR")
              : "Price required"}
          </p>
        </td>
      ) : null}
      <td className="px-4 py-4">
        <div className="flex items-center gap-2">
          <button
            className="btn btn-secondary btn-icon"
            disabled={isLocked || isUpdating || item.manager_units <= 0}
            type="button"
            onClick={() => onUpdate(item, item.manager_units - 1)}
          >
            <Minus size={15} />
          </button>
          <input
            className="h-9 w-20 rounded-xl border border-gray-200 px-2 text-center text-sm font-bold outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
            min={0}
            disabled={isLocked || isUpdating}
            type="number"
            value={item.manager_units}
            onChange={(event) => onUpdate(item, Number(event.target.value || 0))}
          />
          <button
            className="btn btn-secondary btn-icon"
            disabled={isLocked || isUpdating}
            type="button"
            onClick={() => onUpdate(item, item.manager_units + 1)}
          >
            <Plus size={15} />
          </button>
        </div>
        <p className="mt-1 text-xs font-semibold text-gray-500">
          Covers {formatQuantity(item.covered_quantity, item.unit)}
        </p>
      </td>
      <td className="px-4 py-4">
        <StatusPill status={item.stock_status} trigger={item.trigger_type} />
      </td>
      <td className="px-4 py-4 text-sm font-bold text-gray-800">
        {formatQuantity(item.current_quantity, item.unit)}
      </td>
      <td className="px-4 py-4 text-sm font-semibold text-blue-700">
        {formatQuantity(item.waiting_for_arrival_quantity, item.unit)}
        {item.waiting_order_refs.length > 0 ? (
          <p className="mt-1 text-xs font-semibold text-gray-500">
            PO: {item.waiting_order_refs.join(", ")}
          </p>
        ) : null}
      </td>
      <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
        {formatQuantity(item.effective_quantity, item.unit)}
      </td>
      <td className="px-4 py-4 text-sm font-semibold text-gray-600">
        {formatQuantity(item.reorder_point, item.unit)}
      </td>
      <td className="px-4 py-4 text-sm font-semibold text-gray-600">
        {formatQuantity(item.max_stock, item.unit)}
      </td>
      <td className="px-4 py-4">
        {item.trigger_type === "MANUAL" && item.suggested_units === 0 ? (
          <p className="text-sm font-semibold text-gray-500">Added by you</p>
        ) : (
          <>
            <p className="text-sm font-extrabold text-gray-950">
              {item.suggested_units} packs
            </p>
            <p className="mt-1 text-xs font-semibold text-gray-500">
              Covers {formatQuantity(String(Number(item.suggested_units) * Number(item.pack_size)), item.unit)}
            </p>
          </>
        )}
      </td>
      <td className="px-4 py-4">
        <div className="flex min-w-56 gap-2">
          <input
            className="h-9 min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-sm font-semibold outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
            placeholder="Optional note"
            disabled={isLocked || isUpdating}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <button
            className="btn btn-secondary btn-sm"
            disabled={isLocked || isUpdating}
            type="button"
            onClick={() => onUpdate(item, item.manager_units, { note })}
          >
            Save
          </button>
        </div>
      </td>
      <td className="px-4 py-4">
        {item.is_removed ? (
          <button
            className="btn btn-secondary btn-sm"
            disabled={isLocked || isUpdating}
            type="button"
            onClick={() => onUpdate(item, item.manager_units || item.suggested_units, { isRemoved: false })}
          >
            Restore
          </button>
        ) : (
          <button
            className="btn btn-danger btn-sm"
            disabled={isLocked || isUpdating}
            type="button"
            onClick={() => onUpdate(item, item.manager_units, { isRemoved: true })}
          >
            Remove
          </button>
        )}
      </td>
    </tr>
  );
}


function SubmitCartModal({
  cart,
  isSubmitting,
  notes,
  onCancel,
  onConfirm,
  onNotesChange,
  totalRequestedUnits,
  warehouseEnabled,
}: {
  cart: BranchReplenishmentCart;
  isSubmitting: boolean;
  notes: string;
  onCancel: () => void;
  onConfirm: () => void;
  onNotesChange: (value: string) => void;
  totalRequestedUnits: number;
  warehouseEnabled: boolean;
}) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#A93226]/65 px-4 py-8 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-2xl bg-white shadow-2xl shadow-[#2A0808]/25">
        <div className="border-b border-gray-200 px-5 py-4">
          <h3 className="text-lg font-extrabold text-gray-950">
            {warehouseEnabled ? "Submit cart to Head Office?" : "Create direct vendor orders?"}
          </h3>
          <p className="mt-1 text-sm font-semibold leading-6 text-gray-600">
            {warehouseEnabled
              ? "This will create a Head Office inventory order and lock this cart from further editing."
              : "This will create separate purchase orders grouped by the lowest-priced active vendor and lock this cart."}
          </p>
        </div>
        <div className="space-y-4 px-5 py-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <SummaryTile label="Required items" value={cart.required_count} />
            <SummaryTile label="Suggested items" value={cart.suggested_count} />
            <SummaryTile label="Total active items" value={cart.active_items_count} />
            <SummaryTile label="Requested units" value={totalRequestedUnits} />
          </div>
          <label className="block">
            <span className="mb-2 block text-sm font-bold text-gray-700">
              {warehouseEnabled ? "Notes for Head Office" : "Notes for vendors"}
            </span>
            <textarea
              className="min-h-24 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
              maxLength={2000}
              placeholder="Optional notes"
              value={notes}
              onChange={(event) => onNotesChange(event.target.value)}
            />
          </label>
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-gray-200 px-5 py-4 sm:flex-row sm:justify-end">
          <button
            className="btn btn-secondary"
            disabled={isSubmitting}
            type="button"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={isSubmitting}
            type="button"
            onClick={onConfirm}
          >
            <Send size={16} />
            {isSubmitting ? "Submitting..." : "Submit Order"}
          </button>
        </div>
      </div>
    </div>
  );
}


function SummaryTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-xl font-extrabold text-gray-950">{value}</p>
    </div>
  );
}


function WaitingCoveredSection({
  items,
}: {
  items: BranchReplenishmentWaitingCoveredItem[];
}) {
  if (items.length === 0) return null;
  return (
    <section className="overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-sm">
      <div className="border-b border-blue-100 bg-blue-50 px-5 py-4">
        <h3 className="text-lg font-extrabold text-blue-950">
          Already Ordered / Waiting for Arrival
        </h3>
        <p className="mt-1 text-sm font-semibold text-blue-800">
          These low-stock items already have submitted Head Office orders and will not be added again.
        </p>
        <p className="mt-1 text-xs font-semibold text-blue-700">
          Waiting for Arrival Stock is calculated from submitted/packing/packed branch orders that have not yet been received by the branch.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-[900px] divide-y divide-gray-200 text-left">
          <thead className="bg-gray-50">
            <tr>
              <TableHead>Item</TableHead>
              <TableHead>Current Stock</TableHead>
              <TableHead>Waiting for Arrival</TableHead>
              <TableHead>Effective Stock</TableHead>
              <TableHead>PO IDs</TableHead>
              <TableHead>Status</TableHead>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {items.map((item) => (
              <tr className="hover:bg-gray-50/70" key={item.item_id}>
                <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                  {item.item_name}
                </td>
                <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                  {formatQuantity(item.current_quantity, item.unit)}
                </td>
                <td className="px-4 py-4 text-sm font-bold text-blue-700">
                  {formatQuantity(item.waiting_for_arrival_quantity, item.unit)}
                </td>
                <td className="px-4 py-4 text-sm font-extrabold text-gray-950">
                  {formatQuantity(item.effective_quantity, item.unit)}
                </td>
                <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                  {item.waiting_order_refs.length > 0 ? item.waiting_order_refs.join(", ") : "-"}
                </td>
                <td className="px-4 py-4">
                  <span className="inline-flex rounded-full bg-blue-50 px-2.5 py-1 text-xs font-extrabold text-blue-700">
                    Covered by pending order
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}


function EmptyState({
  actionLabel,
  isBusy,
  message,
  onAction,
  onSecondaryAction,
  secondaryActionLabel,
  title,
}: {
  actionLabel: string;
  isBusy: boolean;
  message: string;
  onAction?: () => void;
  onSecondaryAction?: () => void;
  secondaryActionLabel?: string;
  title: string;
}) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-10 text-center shadow-sm">
      <PackageCheck className="mx-auto text-emerald-600" size={42} />
      <h2 className="mt-3 text-lg font-extrabold text-gray-950">{title}</h2>
      <p className="mt-1 text-sm font-semibold text-gray-500">{message}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {onAction && actionLabel ? (
          <button
            className="btn btn-primary"
            disabled={isBusy}
            type="button"
            onClick={onAction}
          >
            <RefreshCw className={isBusy ? "animate-spin" : ""} size={16} />
            {actionLabel}
          </button>
        ) : null}
        {onSecondaryAction && secondaryActionLabel ? (
          <button
            className="btn btn-secondary"
            type="button"
            onClick={onSecondaryAction}
          >
            {secondaryActionLabel}
          </button>
        ) : null}
      </div>
    </section>
  );
}


function SummaryCard({
  label,
  tone,
  value,
}: {
  label: string;
  tone: "red" | "amber" | "default";
  value: number | string;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">{label}</p>
      <p
        className={[
          "mt-2 text-2xl font-extrabold",
          tone === "red" ? "text-red-700" : tone === "amber" ? "text-amber-700" : "text-gray-950",
        ].join(" ")}
      >
        {value}
      </p>
    </div>
  );
}


function Notice({
  detail,
  endpoint,
  message,
  status,
  tone,
}: {
  detail?: string;
  endpoint?: string;
  message: string;
  status?: number;
  tone: "success" | "error" | "warning";
}) {
  const className =
    tone === "success"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : tone === "warning"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : "border-red-200 bg-red-50 text-red-700";
  return (
    <div
      className={[
        "rounded-2xl border px-4 py-3 text-sm font-bold",
        className,
      ].join(" ")}
    >
      <p>{message}</p>
      {tone === "error" && (endpoint || status || detail) ? (
        <dl className="mt-2 space-y-1 text-xs font-semibold">
          {endpoint ? (
            <div>
              <dt className="inline">Endpoint: </dt>
              <dd className="inline break-all">{endpoint}</dd>
            </div>
          ) : null}
          {status ? (
            <div>
              <dt className="inline">HTTP status: </dt>
              <dd className="inline">{status}</dd>
            </div>
          ) : null}
          {detail && detail !== message ? (
            <div>
              <dt className="inline">Backend detail: </dt>
              <dd className="inline">{detail}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </div>
  );
}


function StatusPill({
  status,
  trigger,
}: {
  status?: BranchStockStatus | null;
  trigger: string;
}) {
  const required = trigger === "REQUIRED";
  return (
    <span
      className={[
        "inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold",
        required ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700",
      ].join(" ")}
    >
      {status ?? trigger}
    </span>
  );
}


function TableHead({ children }: { children: string }) {
  return (
    <th className="whitespace-nowrap px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-gray-500">
      {children}
    </th>
  );
}


function CartTableHead({ showVendor = false }: { showVendor?: boolean }) {
  return (
    <thead className="bg-gray-50">
      <tr>
        <TableHead>Item</TableHead>
        {showVendor ? <TableHead>Vendor</TableHead> : null}
        <TableHead>Your Order</TableHead>
        <TableHead>Status</TableHead>
        <TableHead>Current</TableHead>
        <TableHead>Waiting</TableHead>
        <TableHead>Effective</TableHead>
        <TableHead>Reorder</TableHead>
        <TableHead>Max</TableHead>
        <TableHead>System Suggests</TableHead>
        <TableHead>Note</TableHead>
        <TableHead>Action</TableHead>
      </tr>
    </thead>
  );
}


function formatDecimal(value: string | number) {
  const number = Number(value);
  if (Number.isNaN(number)) return String(value);
  return new Intl.NumberFormat("en-GB", {
    maximumFractionDigits: 2,
    minimumFractionDigits: number % 1 === 0 ? 0 : 2,
  }).format(number);
}


function formatUnit(unit: InventoryUnit) {
  return unit === "UNITS" ? "Units" : unit;
}


function formatQuantity(value: string | null | undefined, unit: InventoryUnit) {
  if (value === undefined || value === null || value === "") return "Not set";
  return `${formatDecimal(value)} ${formatUnit(unit)}`;
}


function formatMoney(value: string | number, currency: string) {
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(value));
}


function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}
