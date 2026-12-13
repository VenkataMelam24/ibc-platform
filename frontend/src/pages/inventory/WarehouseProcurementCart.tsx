import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronRight,
  Eye,
  FileText,
  Package,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import JsBarcode from "jsbarcode";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { formatBerlinDateOnly, formatBerlinDateTime } from "../../utils/dateTime";
import {
  addWarehouseProcurementCartItem,
  clearWarehouseProcurementCart,
  createWarehouseVendorPOFromCart,
  getWarehouseProcurementCart,
  getWarehouseProcurementProducts,
  getWarehouseReorderSuggestions,
  getWarehouseVendorInvoices,
  getWarehouseVendorReceivingSessionLabelData,
  removeWarehouseProcurementCartItem,
  resolveInventoryAssetUrl,
  updateWarehouseProcurementCartItem,
  downloadWarehouseVendorPurchaseOrderPdf,
  getWarehouseVendorReceivingSession,
  receiveWarehouseVendorPurchaseOrder,
  regenerateWarehouseProcurementCart,
  resolveWarehouseVendorInvoice,
  uploadWarehouseVendorInvoice,
  validateWarehouseVendorInvoice,
  markWarehouseVendorReceivingSessionLabelsPrinted,
} from "../../services/inventoryService";
import type {
  WarehouseProcurementCart,
  WarehouseProcurementCartItem,
  WarehouseProcurementCartVendorGroup,
  WarehouseProcurementProduct,
  WarehouseProcurementVendorPrice,
  RegenerateWarehouseProcurementCartResponse,
  WarehouseReorderSuggestion,
  WarehouseReorderSuggestionsResponse,
  WarehouseVendorPO,
  WarehouseVendorPOItem,
  WarehouseVendorPOListResponse,
  WarehouseVendorPOStatus,
  ReceiveVendorPOLineRequest,
  ReceiveVendorPORequest,
  ReceiveVendorPOResponse,
  MarkVendorSessionLabelsPrintedResponse,
  WarehouseVendorInvoice,
  WarehouseVendorInvoiceLineResolution,
  WarehouseVendorReceivingSessionRead,
  LabelDataUnit,
  ReceivingSessionLabelDataResponse,
} from "../../types/inventory";
import UnitBarcodeLabel from "../../components/inventory/UnitBarcodeLabel";
import { getAppSettings } from "../../services/appSettingsService";


type DraftQuantityMap = Record<string, number>;
type CartEditMap = Record<string, { quantity: number; notes: string }>;
type ProcurementTab = "catalogue" | "cart";

export type VendorReceivingApi = {
  uploadInvoice: (poId: string, file: File) => Promise<WarehouseVendorInvoice>;
  resolveInvoice: (
    invoiceId: string,
    lines: WarehouseVendorInvoiceLineResolution[],
  ) => Promise<WarehouseVendorInvoice>;
  validateInvoice: (invoiceId: string, markReview?: boolean) => Promise<WarehouseVendorInvoice>;
  receivePurchaseOrder: (poId: string, payload: ReceiveVendorPORequest) => Promise<ReceiveVendorPOResponse>;
  getReceivingSession: (sessionId: string) => Promise<WarehouseVendorReceivingSessionRead>;
  getLabelData: (sessionId: string) => Promise<ReceivingSessionLabelDataResponse>;
  markLabelsPrinted: (sessionId: string) => Promise<MarkVendorSessionLabelsPrintedResponse>;
};

const warehouseReceivingApi: VendorReceivingApi = {
  uploadInvoice: uploadWarehouseVendorInvoice,
  resolveInvoice: resolveWarehouseVendorInvoice,
  validateInvoice: validateWarehouseVendorInvoice,
  receivePurchaseOrder: receiveWarehouseVendorPurchaseOrder,
  getReceivingSession: getWarehouseVendorReceivingSession,
  getLabelData: getWarehouseVendorReceivingSessionLabelData,
  markLabelsPrinted: markWarehouseVendorReceivingSessionLabelsPrinted,
};


export default function WarehouseProcurementCartPage({ basePath }: { basePath?: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [products, setProducts] = useState<WarehouseProcurementProduct[]>([]);
  const [cart, setCart] = useState<WarehouseProcurementCart | null>(null);
  const [reorderSuggestions, setReorderSuggestions] = useState<WarehouseReorderSuggestionsResponse | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [regeneratingCart, setRegeneratingCart] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draftQuantities, setDraftQuantities] = useState<DraftQuantityMap>({});
  const [cartEdits, setCartEdits] = useState<CartEditMap>({});
  const [poConfirmGroup, setPoConfirmGroup] = useState<WarehouseProcurementCartVendorGroup | null>(null);
  const [poNotes, setPoNotes] = useState("");
  // Extracted Vendor PO states to ReceiveDeliveryPage
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState(false);
  const activeTab = resolveProcurementTab(location.search);

  function setActiveTab(tab: ProcurementTab) {
    const query = new URLSearchParams(location.search);
    query.set("procurementTab", tab);
    navigate(`${location.pathname}?${query.toString()}`);
  }

  const loadData = useCallback(async (mode: "initial" | "refresh" = "refresh") => {
    if (mode === "initial") {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setError(null);
    try {
      const [productsResponse, cartResponse, suggestionsResponse] = await Promise.all([
        getWarehouseProcurementProducts({ search }),
        getWarehouseProcurementCart(),
        getWarehouseReorderSuggestions(),
      ]);
      setProducts(productsResponse.items);
      setCart(cartResponse);
      setReorderSuggestions(suggestionsResponse);
      setCartEdits(buildCartEditMap(cartResponse));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load warehouse procurement cart.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [search]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void loadData("initial");
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [loadData]);



  const totalVendorGroups = cart?.vendor_groups.length ?? 0;
  const hasCartItems = (cart?.total_items ?? 0) > 0;

  const updateCartState = (nextCart: WarehouseProcurementCart) => {
    setCart(nextCart);
    setCartEdits(buildCartEditMap(nextCart));
  };

  const handleAdd = async (
    product: WarehouseProcurementProduct,
    vendorPrice: WarehouseProcurementVendorPrice,
  ): Promise<boolean> => {
    const quantity = draftQuantities[vendorPrice.vendor_price_id] ?? 1;
    if (quantity <= 0) {
      setError("Quantity must be greater than zero.");
      return false;
    }
    setActionId(vendorPrice.vendor_price_id);
    setError(null);
    setNotice(null);
    try {
      const nextCart = await addWarehouseProcurementCartItem({
        vendor_price_id: vendorPrice.vendor_price_id,
        quantity,
      });
      updateCartState(nextCart);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add product to cart.");
      return false;
    } finally {
      setActionId(null);
    }
  };

  const handleUpdateItem = async (
    item: WarehouseProcurementCartItem,
    nextEdit?: { quantity: number; notes: string },
  ) => {
    const edit = nextEdit ?? cartEdits[item.id] ?? { quantity: item.quantity, notes: item.notes ?? "" };
    if (edit.quantity <= 0) {
      setError("Quantity must be greater than zero.");
      return;
    }
    setActionId(item.id);
    setError(null);
    setNotice(null);
    try {
      const nextCart = await updateWarehouseProcurementCartItem(item.id, {
        quantity: edit.quantity,
        notes: edit.notes.trim() || null,
      });
      updateCartState(nextCart);
      setNotice("Cart item updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update cart item.");
    } finally {
      setActionId(null);
    }
  };

  const handleRemoveItem = async (item: WarehouseProcurementCartItem) => {
    setActionId(item.id);
    setError(null);
    setNotice(null);
    try {
      const nextCart = await removeWarehouseProcurementCartItem(item.id);
      updateCartState(nextCart);
      setNotice("Cart item removed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to remove cart item.");
    } finally {
      setActionId(null);
    }
  };

  const handleClearCart = async () => {
    if (!hasCartItems) {
      return;
    }
    setIsClearConfirmOpen(true);
  };

  const handleConfirmClearCart = async () => {
    setActionId("clear-cart");
    setError(null);
    setNotice(null);
    try {
      const nextCart = await clearWarehouseProcurementCart();
      updateCartState(nextCart);
      setNotice("Procurement cart cleared.");
      setIsClearConfirmOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to clear cart.");
    } finally {
      setActionId(null);
    }
  };

  const handleRegenerateCart = async () => {
    setRegeneratingCart(true);
    setError(null);
    setNotice(null);
    try {
      const result = await regenerateWarehouseProcurementCart();
      const [cartResponse, suggestionsResponse] = await Promise.all([
        getWarehouseProcurementCart(),
        getWarehouseReorderSuggestions(),
      ]);
      updateCartState(cartResponse);
      setNotice(formatRegenerateNotice(result));
      setReorderSuggestions(suggestionsResponse);
      setActiveTab("cart");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to generate warehouse cart.");
    } finally {
      setRegeneratingCart(false);
    }
  };

  const handleAdjustItemQuantity = async (
    item: WarehouseProcurementCartItem,
    nextQuantity: number,
  ) => {
    if (nextQuantity < 1) return;
    const nextEdit = {
      quantity: nextQuantity,
      notes: cartEdits[item.id]?.notes ?? item.notes ?? "",
    };
    setCartEdits((current) => ({
      ...current,
      [item.id]: nextEdit,
    }));
    await handleUpdateItem(item, nextEdit);
  };

  const handleCreateVendorPO = async () => {
    if (!poConfirmGroup) return;
    const actionKey = `create-po-${poConfirmGroup.vendor_id}-${poConfirmGroup.currency}`;
    setActionId(actionKey);
    setError(null);
    setNotice(null);
    try {
      const result = await createWarehouseVendorPOFromCart(poConfirmGroup.vendor_id, {
        vendor_id: poConfirmGroup.vendor_id,
        notes: poNotes.trim() || null,
      });
      updateCartState(result.cart);
      setNotice(`${result.purchase_order.po_number} created for ${result.purchase_order.vendor_name}.`);
      setPoConfirmGroup(null);
      setPoNotes("");
      setNotice(`Purchase Order ${result.purchase_order.po_number} created successfully.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create vendor purchase order.");
    } finally {
      setActionId(null);
    }
  };



  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          {basePath ? (
            <button
              className="inline-flex items-center gap-1 text-sm font-extrabold transition hover:text-[#C0392B]"
              style={{ color: "#6B7280" }}
              type="button"
              onClick={() => navigate(basePath)}
            >
              <ChevronRight className="rotate-180" size={16} />
              Inventory
            </button>
          ) : null}
          <h1 className="mt-2 text-[28px] font-extrabold leading-tight tracking-normal text-[#111827]">
            Procurement Products
          </h1>
          <p className="mt-1 text-sm font-medium text-[#6B7280]">
            Browse and order from vendor catalogue
          </p>
        </div>
        <button
          className="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-extrabold text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:opacity-60"
          disabled={refreshing}
          type="button"
          onClick={() => void loadData("refresh")}
        >
          <RefreshCw className={refreshing ? "animate-spin" : ""} size={16} />
          Refresh
        </button>
      </header>

      <div className="inline-flex rounded-2xl border border-gray-200 bg-white p-1 shadow-sm">
        {[
          { id: "catalogue" as const, label: "Product Catalogue" },
          { id: "cart" as const, label: "Cart by Vendor" },
        ].map((tab) => (
          <button
            className={[
              "rounded-xl px-4 py-2 text-sm font-extrabold transition",
              activeTab === tab.id
                ? "bg-[#C0392B] text-white shadow-sm"
                : "text-gray-600 hover:bg-gray-50 hover:text-gray-950",
            ].join(" ")}
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700">
          {notice}
        </div>
      ) : null}

      <WarehouseReorderPanel
        isLoading={loading}
        isRegenerating={regeneratingCart}
        suggestions={reorderSuggestions}
        onRegenerate={handleRegenerateCart}
      />

      {activeTab === "catalogue" ? (
        <>
          <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="border-b border-gray-100 p-5">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <h3 className="text-lg font-extrabold text-gray-950">Product Catalogue</h3>
                  <p className="mt-1 text-sm font-semibold text-gray-500">
                    Active warehouse master products with active vendor prices are shown as orderable cards.
                  </p>
                </div>
                <div className="relative md:w-80">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={17} />
                  <input
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 py-2 pl-10 pr-3 text-sm font-semibold text-gray-800 outline-none transition focus:border-[#E8B96A] focus:bg-white"
                    placeholder="Search products, aliases, vendors"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>
              </div>
            </div>
            <div className="p-5">
              {loading ? (
                <div className="rounded-2xl border border-dashed border-gray-200 p-8 text-center text-sm font-bold text-gray-500">
                  Loading procurement products...
                </div>
              ) : products.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-gray-200 p-8 text-center">
                  <Package className="mx-auto text-gray-400" size={28} />
                  <p className="mt-3 text-sm font-extrabold text-gray-900">No addable warehouse products</p>
                  <p className="mt-1 text-sm font-semibold text-gray-500">
                    Add active vendor prices in Warehouse Inventory Setup first.
                  </p>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {products.map((product) => (
                    <ProductCard
                      actionId={actionId}
                      draftQuantities={draftQuantities}
                      key={product.warehouse_product_id}
                      product={product}
                      setDraftQuantities={setDraftQuantities}
                      onAdd={handleAdd}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      ) : activeTab === "cart" ? (
        <>
          <div className="rounded-2xl border border-black/[0.08] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
            <div className="flex flex-col gap-4 border-b border-black/[0.06] px-5 py-5 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h3 className="text-[22px] font-extrabold leading-tight text-[#111827]">Cart by Vendor</h3>
                <p className="mt-1 text-[13px] font-semibold text-[#6B7280]">Items grouped by vendor — ready to create purchase orders</p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <span className="inline-flex min-h-9 items-center justify-center rounded-full border border-black/[0.08] bg-white px-4 text-sm font-bold text-[#374151]">
                  {totalVendorGroups} vendors · {cart?.total_items ?? 0} items · {formatMoney(cart?.grand_total ?? "0", "EUR")} total
                </span>
                <button
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-[#C0392B]/25 bg-white px-3 text-xs font-extrabold text-[#C0392B] transition hover:bg-[#C0392B]/5 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={!hasCartItems || actionId === "clear-cart"}
                  type="button"
                  onClick={handleClearCart}
                >
                  <Trash2 size={14} />
                  Clear Cart
                </button>
              </div>
            </div>
            <div className="space-y-4 bg-[#F8F9FA] p-5">
              {!hasCartItems ? (
                <EmptyCartState onBrowse={() => setActiveTab("catalogue")} />
              ) : (
                cart?.vendor_groups.map((group, index) => {
                  const accent = vendorAccent(index);
                  return (
                    <VendorCartGroupCard
                      accent={accent}
                      actionId={actionId}
                      cartEdits={cartEdits}
                      group={group}
                      key={`${group.vendor_id}-${group.currency}`}
                      onAdjust={handleAdjustItemQuantity}
                      onCreatePO={() => {
                        setPoConfirmGroup(group);
                        setPoNotes("");
                      }}
                      onRemove={handleRemoveItem}
                    />
                  );
                })
              )}
            </div>
          </div>
        </>
      ) : null}
      {poConfirmGroup ? (
        <CreateVendorPOModal
          actionId={actionId}
          group={poConfirmGroup}
          notes={poNotes}
          setNotes={setPoNotes}
          onClose={() => {
            setPoConfirmGroup(null);
            setPoNotes("");
          }}
          onConfirm={handleCreateVendorPO}
        />
      ) : null}

      {isClearConfirmOpen ? (
        <ClearCartConfirmModal
          isClearing={actionId === "clear-cart"}
          onCancel={() => setIsClearConfirmOpen(false)}
          onConfirm={handleConfirmClearCart}
        />
      ) : null}
    </section>
  );
}


function WarehouseReorderPanel({
  isLoading,
  isRegenerating,
  suggestions,
  onRegenerate,
}: {
  isLoading: boolean;
  isRegenerating: boolean;
  suggestions: WarehouseReorderSuggestionsResponse | null;
  onRegenerate: () => Promise<void>;
}) {
  const items = suggestions?.items ?? [];
  const visibleItems = items.filter(
    (item) =>
      item.issue != null
      || item.stock_status === "NO_STOCK"
      || item.stock_status === "BELOW_MIN"
      || item.stock_status === "REORDER_NEEDED",
  );
  const reorderCount = suggestions?.reorder_needed_count ?? 0;
  const missingCount = suggestions?.limits_missing_count ?? 0;
  const noVendorCount = suggestions?.no_vendor_price_count ?? 0;
  return (
    <section className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-black/[0.06] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-[#111827]">Warehouse Reorder Suggestions</h2>
          <p className="mt-1 text-sm font-semibold text-[#6B7280]">
            Generates cart lines when current warehouse stock is at or below reorder point.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <span className="inline-flex min-h-9 items-center justify-center rounded-full border border-black/[0.08] bg-[#F9FAFB] px-4 text-xs font-extrabold text-[#374151]">
            {reorderCount} reorder · {missingCount} missing limits · {noVendorCount} no vendor
          </span>
          <button
            className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#C0392B] px-4 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isLoading || isRegenerating}
            type="button"
            onClick={() => void onRegenerate()}
          >
            <RefreshCw className={isRegenerating ? "animate-spin" : ""} size={14} />
            Regenerate Cart from Reorder Points
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        {isLoading ? (
          <div className="p-5 text-sm font-bold text-[#6B7280]">Loading reorder suggestions...</div>
        ) : visibleItems.length === 0 ? (
          <div className="flex items-center gap-3 p-5 text-sm font-bold text-[#6B7280]">
            <Check className="text-emerald-600" size={18} />
            No warehouse products currently need reorder.
          </div>
        ) : (
          <table className="min-w-full divide-y divide-black/[0.06] text-left">
            <thead className="bg-[#F9FAFB] text-[11px] font-black uppercase tracking-[0.12em] text-[#6B7280]">
              <tr>
                <th className="px-5 py-3">Product</th>
                <th className="px-4 py-3">Current</th>
                <th className="px-4 py-3">Min</th>
                <th className="px-4 py-3">Reorder</th>
                <th className="px-4 py-3">Max</th>
                <th className="px-4 py-3">Suggested</th>
                <th className="px-4 py-3">Default Vendor</th>
                <th className="px-4 py-3">Estimated</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06]">
              {visibleItems.map((item) => (
                <WarehouseReorderRow item={item} key={item.warehouse_product_id} />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}


function WarehouseReorderRow({ item }: { item: WarehouseReorderSuggestion }) {
  const unit = item.quantity_unit;
  const suggestedPacks = Number(item.suggested_packs ?? 0);
  return (
    <tr className="text-sm">
      <td className="px-5 py-3">
        <p className="font-extrabold text-[#111827]">{item.display_name || item.product_name}</p>
        <p className="mt-0.5 text-xs font-semibold text-[#6B7280]">{item.product_code ?? "No product code"}</p>
      </td>
      <td className="px-4 py-3 font-bold text-[#374151]">{formatQuantity(item.current_stock_quantity ?? item.current_stock)} {unit}</td>
      <td className="px-4 py-3 font-semibold text-[#6B7280]">{formatLimit(item.min_stock, unit)}</td>
      <td className="px-4 py-3 font-semibold text-[#6B7280]">{formatLimit(item.reorder_point, unit)}</td>
      <td className="px-4 py-3 font-semibold text-[#6B7280]">{formatLimit(item.max_stock, unit)}</td>
      <td className="px-4 py-3 font-extrabold text-[#111827]">
        {item.suggested_qty > 0 ? `${item.suggested_qty} ${unit}` : "—"}
        {suggestedPacks > 0 ? (
          <p className="mt-0.5 text-xs font-semibold text-[#6B7280]">
            {suggestedPacks} pack{suggestedPacks === 1 ? "" : "s"}
          </p>
        ) : null}
      </td>
      <td className="px-4 py-3">
        <p className="font-bold text-[#374151]">{item.default_vendor_name ?? "Not configured"}</p>
        {item.default_unit_price ? (
          <p className="mt-0.5 text-xs font-semibold text-[#6B7280]">
            {formatMoney(item.default_unit_price, item.currency ?? "EUR")} each
          </p>
        ) : null}
      </td>
      <td className="px-4 py-3 font-bold text-[#374151]">
        {item.estimated_total ? formatMoney(item.estimated_total, item.currency ?? "EUR") : "—"}
      </td>
      <td className="px-5 py-3">
        <WarehouseReorderStatusBadge item={item} />
      </td>
    </tr>
  );
}


function WarehouseReorderStatusBadge({ item }: { item: WarehouseReorderSuggestion }) {
  if (item.issue === "limits_missing") {
    return <StatusPill tone="slate" label="LIMITS MISSING" icon={<AlertTriangle size={12} />} />;
  }
  if (item.issue === "no_vendor_price") {
    return <StatusPill tone="amber" label="NO VENDOR" icon={<AlertTriangle size={12} />} />;
  }
  if (item.stock_status === "BELOW_MIN") {
    return <StatusPill tone="red" label="BELOW MIN" />;
  }
  if (item.stock_status === "NO_STOCK") {
    return <StatusPill tone="red" label="NO STOCK" />;
  }
  if (item.stock_status === "REORDER_NEEDED") {
    return <StatusPill tone="amber" label="REORDER NEEDED" />;
  }
  if (item.stock_status === "LIMITS_MISSING") {
    return <StatusPill tone="slate" label="LIMITS MISSING" icon={<AlertTriangle size={12} />} />;
  }
  return <StatusPill tone="green" label="HEALTHY" />;
}


function StatusPill({
  icon,
  label,
  tone,
}: {
  icon?: ReactNode;
  label: string;
  tone: "amber" | "green" | "red" | "slate";
}) {
  const styles = {
    amber: "border-amber-200 bg-amber-50 text-amber-700",
    green: "border-emerald-200 bg-emerald-50 text-emerald-700",
    red: "border-red-200 bg-red-50 text-red-700",
    slate: "border-gray-200 bg-gray-50 text-gray-600",
  }[tone];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-black ${styles}`}>
      {icon}
      {label}
    </span>
  );
}


function VendorCartGroupCard({
  accent,
  actionId,
  cartEdits,
  group,
  onAdjust,
  onCreatePO,
  onRemove,
}: {
  accent: string;
  actionId: string | null;
  cartEdits: CartEditMap;
  group: WarehouseProcurementCartVendorGroup;
  onAdjust: (item: WarehouseProcurementCartItem, nextQuantity: number) => Promise<void>;
  onCreatePO: () => void;
  onRemove: (item: WarehouseProcurementCartItem) => Promise<void>;
}) {
  const createActionId = `create-po-${group.vendor_id}-${group.currency}`;
  return (
    <article className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <div
        className="border-l-4 bg-[#F8F9FA] px-5 py-4"
        style={{ borderLeftColor: accent }}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
              style={{
                backgroundColor: colorWithAlpha(accent, 0.15),
                color: accent,
              }}
            >
              {vendorInitials(group.vendor_name)}
            </span>
            <div>
              <p className="text-base font-extrabold text-[#111827]">{group.vendor_name}</p>
              <p className="mt-0.5 text-xs font-semibold text-[#6B7280]">
                {group.item_count} item{group.item_count === 1 ? "" : "s"} · {group.total_quantity} pack{group.total_quantity === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 sm:justify-end">
            <p className="text-lg font-extrabold text-[#111827] transition-colors">
              {formatMoney(group.subtotal, group.currency)}
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white">
        {group.items.map((item, index) => (
          <CartItemRow
            actionId={actionId}
            edit={cartEdits[item.id] ?? { quantity: item.quantity, notes: item.notes ?? "" }}
            item={item}
            key={item.id}
            isLast={index === group.items.length - 1}
            onAdjust={onAdjust}
            onRemove={onRemove}
          />
        ))}
      </div>

      <div className="flex flex-col gap-3 border-t border-black/[0.06] bg-[#FAFAFA] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm">
          <span className="font-semibold text-[#6B7280]">Subtotal</span>
          <span className="ml-2 font-extrabold text-[#111827]">{formatMoney(group.subtotal, group.currency)}</span>
        </p>
        <button
          className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-[#C0392B]/30 bg-white px-4 text-sm font-extrabold text-[#C0392B] transition hover:border-[#C0392B] hover:bg-[#C0392B]/5 disabled:cursor-wait disabled:opacity-60"
          disabled={actionId === createActionId}
          type="button"
          onClick={onCreatePO}
        >
          <FileText size={15} />
          Create Vendor PO
        </button>
      </div>
    </article>
  );
}


function EmptyCartState({ onBrowse }: { onBrowse: () => void }) {
  return (
    <div className="rounded-2xl border border-black/[0.08] bg-white px-5 py-12 text-center">
      <ShoppingCart className="mx-auto text-gray-300" size={48} />
      <p className="mt-4 text-base font-extrabold text-[#111827]">Your cart is empty</p>
      <p className="mt-1 text-[13px] font-semibold text-[#6B7280]">
        Browse the product catalogue to add items
      </p>
      <button
        className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border border-[#C0392B]/30 bg-white px-4 text-sm font-extrabold text-[#C0392B] transition hover:bg-[#C0392B]/5"
        type="button"
        onClick={onBrowse}
      >
        Browse Products
        <ArrowRight size={16} />
      </button>
    </div>
  );
}


function CartBottomSummaryBar({
  cart,
  onProceed,
}: {
  cart: WarehouseProcurementCart | null;
  onProceed: () => void;
}) {
  if (!cart || cart.total_items <= 0) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-10 border-t border-black/[0.08] bg-white px-4 py-4 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] sm:px-6 lg:left-[320px] lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm font-semibold text-[#6B7280]">
          {cart.vendor_groups.length} vendors
          <span className="mx-2">·</span>
          {cart.total_items} total items
          <span className="mx-2">·</span>
          {cart.total_quantity} total packs
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <p className="text-xl font-extrabold text-[#111827]">
            {formatMoney(cart.grand_total, "EUR")}
          </p>
          <button
            className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-[#C0392B] px-6 text-sm font-extrabold text-white transition hover:bg-[#C0392B]"
            type="button"
            onClick={onProceed}
          >
            Proceed to Purchase Orders
            <ArrowRight size={17} />
          </button>
        </div>
      </div>
    </div>
  );
}


function ClearCartConfirmModal({
  isClearing,
  onCancel,
  onConfirm,
}: {
  isClearing: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  return (
    <div className="fixed inset-0 z-[96] flex items-center justify-center bg-black/35 px-4" onClick={onCancel}>
      <div
        className="w-full max-w-md rounded-2xl border border-black/[0.08] bg-white p-5 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#C0392B]/10 text-[#C0392B]">
            <Trash2 size={18} />
          </span>
          <div>
            <h3 className="text-lg font-extrabold text-[#111827]">Clear all items from cart?</h3>
            <p className="mt-1 text-sm font-semibold text-[#6B7280]">This cannot be undone.</p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            className="h-10 rounded-xl border border-black/[0.08] bg-white px-4 text-sm font-extrabold text-[#374151] transition hover:bg-gray-50"
            type="button"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="h-10 rounded-xl bg-[#C0392B] px-4 text-sm font-extrabold text-white transition hover:bg-[#C0392B] disabled:cursor-wait disabled:opacity-60"
            disabled={isClearing}
            type="button"
            onClick={() => void onConfirm()}
          >
            Clear Cart
          </button>
        </div>
      </div>
    </div>
  );
}


function CreateVendorPOModal({
  actionId,
  group,
  notes,
  onClose,
  onConfirm,
  setNotes,
}: {
  actionId: string | null;
  group: WarehouseProcurementCartVendorGroup;
  notes: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  setNotes: (value: string) => void;
}) {
  const actionKey = `create-po-${group.vendor_id}-${group.currency}`;
  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/35 px-4" onClick={onClose}>
      <div
        className="w-full max-w-lg rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#C0392B]">Create Vendor PO</p>
            <h3 className="mt-2 text-xl font-extrabold text-gray-950">{group.vendor_name}</h3>
            <p className="mt-1 text-sm font-semibold text-gray-500">
              {group.item_count} line{group.item_count === 1 ? "" : "s"} · {group.total_quantity} pack{group.total_quantity === 1 ? "" : "s"} · {formatMoney(group.subtotal, group.currency)}
            </p>
          </div>
          <button
            aria-label="Close create vendor PO modal"
            className="rounded-full border border-gray-200 p-2 text-gray-500 transition hover:bg-gray-50"
            type="button"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>
        <div className="mt-4 rounded-2xl border border-gray-200 bg-gray-50 p-3">
          <div className="space-y-2">
            {group.items.map((item) => (
              <div className="flex justify-between gap-3 text-sm" key={item.id}>
                <span className="font-bold text-gray-700">{item.display_name} × {item.quantity}</span>
                <span className="font-extrabold text-gray-950">{formatMoney(item.line_total, item.currency)}</span>
              </div>
            ))}
          </div>
        </div>
        <label className="mt-4 block">
          <span className="text-xs font-extrabold uppercase tracking-wide text-gray-500">Notes</span>
          <textarea
            className="mt-2 min-h-24 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-800 outline-none focus:border-[#E8B96A]"
            placeholder="Optional notes for this vendor PO"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button
            className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-extrabold text-gray-700 transition hover:bg-gray-50"
            type="button"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-extrabold text-white transition hover:bg-[#C0392B] disabled:cursor-wait disabled:opacity-60"
            disabled={actionId === actionKey}
            type="button"
            onClick={() => void onConfirm()}
          >
            Create PO
          </button>
        </div>
      </div>
    </div>
  );
}


export function VendorPurchaseOrdersPanel({
  actionId,
  onRefresh,
  onView,
  poList,
  poLoading,
  poPage,
  poSearch,
  poStatus,
  setPoPage,
  setPoSearch,
  setPoStatus,
}: {
  actionId: string | null;
  onRefresh: () => Promise<void>;
  onView: (po: WarehouseVendorPO) => Promise<void>;
  poList: WarehouseVendorPOListResponse | null;
  poLoading: boolean;
  poPage: number;
  poSearch: string;
  poStatus: WarehouseVendorPOStatus | "";
  setPoPage: (value: number | ((current: number) => number)) => void;
  setPoSearch: (value: string) => void;
  setPoStatus: (value: WarehouseVendorPOStatus | "") => void;
}) {
  const totalPages = Math.max(1, Math.ceil((poList?.total ?? 0) / (poList?.limit ?? 20)));
  return (
    <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="border-b border-gray-100 p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="text-lg font-extrabold text-gray-950">Vendor Purchase Orders</h3>
            <p className="mt-1 text-sm font-semibold text-gray-500">
              Purchase orders created from the warehouse procurement cart.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-[minmax(220px,1fr)_180px_auto]">
            <label className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={17} />
              <input
                className="h-10 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-3 text-sm font-semibold text-gray-800 outline-none focus:border-[#E8B96A] focus:bg-white"
                placeholder="Search PO, vendor, product"
                value={poSearch}
                onChange={(event) => {
                  setPoSearch(event.target.value);
                  setPoPage(1);
                }}
              />
            </label>
            <select
              className="h-10 rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm font-bold text-gray-700 outline-none focus:border-[#E8B96A] focus:bg-white"
              value={poStatus}
              onChange={(event) => {
                setPoStatus(event.target.value as WarehouseVendorPOStatus | "");
                setPoPage(1);
              }}
            >
              <option value="">All statuses</option>
              {WAREHOUSE_VENDOR_PO_STATUSES.map((status) => (
                <option key={status} value={status}>{status.replace(/_/g, " ")}</option>
              ))}
            </select>
            <button
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-extrabold text-gray-700 transition hover:bg-gray-50 disabled:opacity-60"
              disabled={poLoading}
              type="button"
              onClick={() => void onRefresh()}
            >
              <RefreshCw className={poLoading ? "animate-spin" : ""} size={15} />
              Refresh
            </button>
          </div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-[900px] divide-y divide-gray-200 text-left">
          <thead className="bg-gray-50">
            <tr>
              {["PO Number", "Vendor", "Status", "Created", "Items", "Total Quantity", "Total Value", "Actions"].map((column) => (
                <th className="px-4 py-3 text-xs font-black uppercase tracking-[0.12em] text-gray-500" key={column}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {poLoading ? (
              <tr>
                <td className="px-4 py-10 text-center text-sm font-bold text-gray-500" colSpan={8}>Loading vendor POs...</td>
              </tr>
            ) : poList?.items.length === 0 ? (
              <tr>
                <td className="px-4 py-10 text-center text-sm font-bold text-gray-500" colSpan={8}>No vendor purchase orders found.</td>
              </tr>
            ) : (
              poList?.items.map((po) => (
                <tr className="transition hover:bg-[#FFF8EB]" key={po.id}>
                  <td className="px-4 py-4">
                    <code className="rounded-lg bg-gray-100 px-2 py-1 text-xs font-extrabold text-gray-900">{po.po_number}</code>
                  </td>
                  <td className="px-4 py-4 text-sm font-extrabold text-gray-950">{po.vendor_name}</td>
                  <td className="px-4 py-4"><VendorPOStatusBadge status={po.status} workStatus={po.receiving_work_status} /></td>
                  <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                    {formatDateTime(po.created_at)}
                    <p className="mt-1 text-xs text-gray-500">{po.created_by_name}</p>
                  </td>
                  <td className="px-4 py-4 text-sm font-semibold text-gray-700">{po.item_count}</td>
                  <td className="px-4 py-4 text-sm font-semibold text-gray-700">{po.total_quantity}</td>
                  <td className="px-4 py-4 text-sm font-extrabold text-gray-950">{formatMoney(po.total_value, po.currency)}</td>
                  <td className="px-4 py-4">
                    <button
                      className="inline-flex items-center gap-2 rounded-xl border border-[#C0392B]/20 bg-[#C0392B]/5 px-3 py-2 text-xs font-black text-[#C0392B] transition hover:bg-[#C0392B]/10 disabled:opacity-60"
                      disabled={actionId === `view-po-${po.id}`}
                      type="button"
                      onClick={() => void onView(po)}
                    >
                      <Eye size={14} />
                      View Details
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-3 border-t border-gray-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm font-bold text-gray-500">
          Page {poPage} of {totalPages} · {poList?.total ?? 0} POs
        </p>
        <div className="flex gap-2">
          <button
            className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-extrabold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
            disabled={poLoading || poPage <= 1}
            type="button"
            onClick={() => setPoPage((current) => Math.max(1, current - 1))}
          >
            Previous
          </button>
          <button
            className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-extrabold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
            disabled={poLoading || poPage >= totalPages}
            type="button"
            onClick={() => setPoPage((current) => current + 1)}
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}


export function VendorPODetailDrawer({
  onClose,
  po: initialPo,
  onRefreshPO,
}: {
  onClose: () => void;
  po: WarehouseVendorPO;
  onRefreshPO: () => void;
}) {
  const [po, setPo] = useState(initialPo);
  const [downloading, setDownloading] = useState(false);
  const [isReceiveWizardOpen, setIsReceiveWizardOpen] = useState(false);
  const [initialReceivingSession, setInitialReceivingSession] = useState<WarehouseVendorReceivingSessionRead | null>(null);
  const [invoices, setInvoices] = useState<WarehouseVendorInvoice[]>([]);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<WarehouseVendorInvoice | null>(null);

  useEffect(() => {
    setPo(initialPo);
  }, [initialPo]);

  const loadInvoices = useCallback(async () => {
    try {
      const result = await getWarehouseVendorInvoices(initialPo.id);
      setInvoices(result.items);
    } catch (err: any) {
      setInvoiceError(err.message || "Unable to load invoices.");
    }
  }, [initialPo.id]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices]);

  const handleDownloadPdf = async () => {
    try {
      setDownloading(true);
      await downloadWarehouseVendorPurchaseOrderPdf(po.id, po.po_number);
    } catch (err: any) {
      alert(err.message || "Failed to download PDF");
    } finally {
      setDownloading(false);
    }
  };

  async function openReceiveAction() {
    if (po.next_action === "resolve_issues") {
      const issueInvoice = invoices.find((invoice) =>
        ["MISMATCH_FOUND", "MANUAL_REVIEW", "REJECTED"].includes(invoice.status),
      );
      if (issueInvoice) {
        setSelectedInvoice(issueInvoice);
      } else {
        alert("This PO has a recorded receiving issue. Review the invoice history and item received quantities before continuing.");
      }
      return;
    }
    if (po.next_action === "confirm_labels" && po.latest_receiving_session_id) {
      try {
        setInitialReceivingSession(await getWarehouseVendorReceivingSession(po.latest_receiving_session_id));
      } catch (err: any) {
        alert(err.message || "Unable to load pending labels.");
        return;
      }
    } else {
      setInitialReceivingSession(null);
    }
    setIsReceiveWizardOpen(true);
  }

  const actionLabel = po.next_action === "confirm_labels"
    ? "Continue Labels"
    : po.next_action === "receive_remaining"
      ? "Receive Remaining"
      : po.next_action === "resolve_issues"
        ? "Resolve Issues"
        : po.next_action === "receive_delivery"
          ? "Receive Delivery"
          : "";
  const canShowReceiveAction = Boolean(actionLabel);
  return (
    <div className="fixed inset-0 z-[90] bg-black/30" onClick={onClose}>
      <aside
        className="ml-auto flex h-full w-full max-w-[720px] flex-col border-l border-gray-200 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-gray-200 px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wide text-[#B2761B]">Vendor Purchase Order</p>
              <h2 className="mt-1 text-xl font-extrabold text-gray-950">{po.po_number}</h2>
              <p className="mt-1 text-sm font-medium text-gray-500">{po.vendor_name}</p>
            </div>
            <button
              aria-label="Close vendor PO drawer"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 transition hover:bg-gray-50 hover:text-gray-900"
              type="button"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <VendorPOStatusBadge status={po.status} workStatus={po.receiving_work_status} />
            <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600">
              {po.item_count} item{po.item_count === 1 ? "" : "s"}
            </span>
            <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600">
              {formatMoney(po.total_value, po.currency)}
            </span>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <PODetailMeta label="Created By" value={po.created_by_name || "Not recorded"} />
            <PODetailMeta label="Created At" value={formatDateTime(po.created_at)} />
            <PODetailMeta label="Total Packs" value={String(po.total_quantity)} />
          </div>
          {po.notes ? (
            <div className="mt-4 rounded-2xl border border-gray-200 bg-gray-50 p-4 text-sm font-semibold text-gray-700">
              {po.notes}
            </div>
          ) : null}
          <div className="mt-5 overflow-hidden rounded-2xl border border-gray-200">
            <div className="border-b border-gray-100 bg-gray-50 px-4 py-3">
              <p className="text-sm font-extrabold text-gray-950">Items</p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[760px] divide-y divide-gray-100 text-left">
                <thead className="bg-white">
                  <tr>
                    {["Product", "Pack", "Quantity", "Unit Price", "Line Total", "Received"].map((column) => (
                      <th className="px-4 py-3 text-xs font-black uppercase tracking-[0.12em] text-gray-500" key={column}>{column}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(po.items ?? []).map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-4">
                        <p className="text-sm font-extrabold text-gray-950">{item.display_name || item.product_name}</p>
                        <p className="mt-1 text-xs font-semibold text-gray-500">{item.product_name}</p>
                      </td>
                      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                        {item.pack_type} · {formatQuantity(item.quantity_per_pack)} {item.quantity_unit}
                      </td>
                      <td className="px-4 py-4 text-sm font-semibold text-gray-700">{item.quantity}</td>
                      <td className="px-4 py-4 text-sm font-semibold text-gray-700">{formatMoney(item.unit_price, item.currency)}</td>
                      <td className="px-4 py-4 text-sm font-extrabold text-gray-950">{formatMoney(item.line_total, item.currency)}</td>
                      <td className="px-4 py-4 text-sm font-semibold text-gray-700">{item.received_quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="mt-5 rounded-2xl border border-gray-200 bg-white p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h3 className="text-base font-extrabold text-gray-950">Invoices</h3>
                <p className="mt-1 text-sm font-semibold text-gray-500">
                  Invoice history and validation status for this PO.
                </p>
              </div>
            </div>
            {invoiceError ? (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
                {invoiceError}
              </div>
            ) : null}
            <div className="mt-4 space-y-2">
              {invoices.length === 0 ? (
                <p className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-4 text-sm font-bold text-gray-500">
                  No invoices uploaded for this PO.
                </p>
              ) : (
                invoices.map((invoice) => (
                  <button
                    className="flex w-full flex-col gap-2 rounded-xl border border-gray-200 bg-gray-50 p-3 text-left transition hover:border-[#C0392B]/30 hover:bg-white sm:flex-row sm:items-center sm:justify-between"
                    key={invoice.id}
                    type="button"
                    onClick={() => setSelectedInvoice(invoice)}
                  >
                    <div>
                      <p className="text-sm font-extrabold text-gray-950">{invoice.file_name}</p>
                      <p className="mt-1 text-xs font-semibold text-gray-500">
                        {invoice.invoice_number ? `Invoice ${invoice.invoice_number} · ` : ""}
                        {formatDateTime(invoice.created_at)}
                      </p>
                    </div>
                    <InvoiceStatusBadge status={invoice.status} />
                  </button>
                ))
              )}
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-extrabold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
              disabled={downloading}
              type="button"
              onClick={() => void handleDownloadPdf()}
            >
              <FileText size={16} />
              {downloading ? "Downloading..." : "Download PDF"}
            </button>
            {canShowReceiveAction ? (
              <button
                className="inline-flex items-center gap-2 rounded-xl border border-transparent bg-[#C0392B] px-4 py-2 text-sm font-extrabold text-white transition hover:bg-[#C0392B]/90 shadow-sm"
                type="button"
                onClick={() => void openReceiveAction()}
              >
                <Package size={16} />
                {actionLabel}
              </button>
            ) : null}
          </div>
        </div>
      </aside>

      {isReceiveWizardOpen ? (
        <ReceiveDeliveryWizard
          po={po}
          initialSession={initialReceivingSession}
          onClose={() => setIsReceiveWizardOpen(false)}
          onInvoiceUpdated={() => {
            void loadInvoices();
          }}
          onReceived={(nextPo) => {
            setPo(nextPo);
            void loadInvoices();
            onRefreshPO();
          }}
        />
      ) : null}
      {selectedInvoice ? (
        <InvoiceValidationModal
          invoice={selectedInvoice}
          po={po}
          onClose={() => setSelectedInvoice(null)}
          onUpdated={(invoice) => {
            setSelectedInvoice(invoice);
            void loadInvoices();
          }}
        />
      ) : null}
    </div>
  );
}


type ReceiveWizardStep = 1 | 2 | 3 | 4 | 5 | 6;
type ConditionLineState = {
  accepted: number;
  rejected: number;
  reason: string;
  note: string;
  expiryDate: string;
};
type ReceiveResolutionDraft = {
  purchaseOrderItemId: string;
  // For an invoice line with an unknown name: "same" (one of our ordered products) or "not_ordered".
  productDecision: "" | "same" | "not_ordered";
  saveAlias: boolean;
  quantityDecision: string;
  effectiveReceivedQuantity: number | null;
  priceDecision: string;
  totalReviewed: boolean;
};


export function ReceiveDeliveryWizard({
  api = warehouseReceivingApi,
  initialSession,
  onClose,
  onInvoiceUpdated,
  onReceived,
  po,
}: {
  api?: VendorReceivingApi;
  initialSession?: WarehouseVendorReceivingSessionRead | null;
  onClose: () => void;
  onInvoiceUpdated: (invoice: WarehouseVendorInvoice) => void;
  onReceived: (po: WarehouseVendorPO) => void;
  po: WarehouseVendorPO;
}) {
  const [step, setStep] = useState<ReceiveWizardStep>(initialSession ? 6 : 1);
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [invoice, setInvoice] = useState<WarehouseVendorInvoice | null>(null);
  const [conditionLines, setConditionLines] = useState<Record<string, ConditionLineState>>({});
  const [resolutionDrafts, setResolutionDrafts] = useState<Record<string, ReceiveResolutionDraft>>({});
  const [notes, setNotes] = useState("");
  const [totalMismatchReviewed, setTotalMismatchReviewed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isReceiving, setIsReceiving] = useState(false);
  const [isConfirmingLabels, setIsConfirmingLabels] = useState(false);
  const [sessionData, setSessionData] = useState<WarehouseVendorReceivingSessionRead | null>(initialSession ?? null);
  const [resolutionInvoice, setResolutionInvoice] = useState<WarehouseVendorInvoice | null>(null);
  const [labelData, setLabelData] = useState<ReceivingSessionLabelDataResponse | null>(null);
  const [isLoadingLabels, setIsLoadingLabels] = useState(false);
  // Quantity stock mode: no condition check or labels here. After the invoice is checked,
  // the delivery is counted and confirmed in the Stock Log (or by Alexa).
  const [isQuantityMode, setIsQuantityMode] = useState(false);
  const wizardNavigate = useNavigate();
  const wizardLocation = useLocation();

  useEffect(() => {
    getAppSettings()
      .then((settings) => setIsQuantityMode(settings.stock_mode === "QUANTITY"))
      .catch(() => setIsQuantityMode(false));
  }, []);

  const summary = invoice?.validation_summary ?? {};
  const productIssues = Number(summary.product_mismatches ?? 0);
  const quantityIssues = Number(summary.quantity_mismatches ?? 0);
  const priceIssues = Number(summary.price_mismatches ?? 0);
  const totalIssues = Number(summary.total_mismatches ?? 0);
  const lineItemsByPoId = useMemo(() => {
    const map: Record<string, WarehouseVendorInvoice["lines"][number]> = {};
    for (const line of invoice?.lines ?? []) {
      if (line.purchase_order_item_id && line.invoice_product_name !== "Missing from invoice") {
        map[line.purchase_order_item_id] = line;
      }
    }
    return map;
  }, [invoice]);
  const validationResolved = invoice ? receiveResolutionComplete(invoice, po, resolutionDrafts, totalMismatchReviewed) : false;

  useEffect(() => {
    if (initialSession) {
      setSessionData(initialSession);
      setStep(6);
      void loadReceivingLabels(initialSession.id);
    }
  }, [initialSession]);

  async function uploadInvoice() {
    if (!invoiceFile) {
      setError("Select a PDF, JPG, or PNG invoice first.");
      return;
    }
    setError(null);
    setIsUploading(true);
    try {
      const uploaded = await api.uploadInvoice(po.id, invoiceFile);
      setInvoice(uploaded);
      onInvoiceUpdated(uploaded);
      const drafts = buildReceiveResolutionDrafts(uploaded);
      setResolutionDrafts(drafts);
      setConditionLines(buildInitialConditionLines(po, uploaded, drafts));
      setStep(hasBlockingInvoiceIssues(uploaded) ? 3 : 2);
    } catch (err: any) {
      setError(err.message || "Unable to upload and validate invoice.");
    } finally {
      setIsUploading(false);
    }
  }

  async function confirmReceive() {
    setError(null);
    if (!invoice) {
      setError("Upload and validate an invoice before confirming receipt.");
      return;
    }
    if (!validationResolved) {
      setError("Resolve or review invoice differences before confirming receive.");
      return;
    }
    const validationError = validateConditionLines(po, conditionLines, lineItemsByPoId);
    if (validationError) {
      setError(validationError);
      return;
    }
    const lines: ReceiveVendorPOLineRequest[] = (po.items ?? []).flatMap((item) => {
      const state = conditionLines[item.id];
      if (!state || state.accepted <= 0) return [];
      const remaining = Math.max(0, item.quantity - item.received_quantity);
      const invoiceLine = lineItemsByPoId[item.id];
      const draft = Object.values(resolutionDrafts).find((entry) => entry.purchaseOrderItemId === item.id);
      const invoiceQty = nullableNumber(invoiceLine?.quantity) ?? 0;
      const isExplicitExtraAccepted =
        draft?.quantityDecision === "use_invoice_quantity" &&
        invoiceQty > item.quantity &&
        state.accepted > remaining;
      return [{
        purchase_order_item_id: item.id,
        quantity_received: state.accepted,
        expiry_date: state.expiryDate || null,
        rejected_quantity: state.rejected,
        rejection_reason: state.reason || null,
        rejection_note: state.note || null,
        allow_over_receive: isExplicitExtraAccepted,
      }];
    });
    if (lines.length === 0) {
      setError("Accepted good quantity must be greater than zero for at least one product.");
      return;
    }
    setIsReceiving(true);
    try {
      const response = await api.receivePurchaseOrder(po.id, {
        invoice_id: invoice.id,
        notes: buildReceivingWizardNotes(notes, invoice, conditionLines, po),
        lines,
      });
      setSessionData(response.receiving_session);
      onReceived(response.purchase_order);
      setStep(6);
      void loadReceivingLabels(response.receiving_session.id);
    } catch (err: any) {
      setError(err.message || "Unable to confirm receive delivery.");
    } finally {
      setIsReceiving(false);
    }
  }

  async function saveResolveDecisionsAndContinue() {
    if (!invoice) return;
    if (!receiveResolutionComplete(invoice, po, resolutionDrafts, totalMismatchReviewed)) {
      setError("Please resolve all product, quantity, and price decisions before continuing.");
      return;
    }
    setError(null);
    try {
      const updated = await api.resolveInvoice(
        invoice.id,
        invoice.lines.map((line) => {
          const draft = resolutionDrafts[line.id] ?? buildReceiveResolutionDraft(line);
          if (draft.productDecision === "not_ordered") {
            // Not one of our products: nothing to receive, no quantity or price to record.
            return { invoice_line_id: line.id, product_decision: "not_ordered" as const };
          }
          const poItem = po.items?.find((item) => item.id === draft.purchaseOrderItemId);
          const invoiceQty = nullableNumber(line.quantity);
          const orderedQty = poItem?.quantity ?? nullableNumber(line.po_quantity) ?? 0;
          const effectiveQty = draft.effectiveReceivedQuantity ?? invoiceQty ?? orderedQty;
          return {
            invoice_line_id: line.id,
            purchase_order_item_id: draft.purchaseOrderItemId || undefined,
            save_alias: draft.saveAlias,
            quantity_decision: draft.quantityDecision || undefined,
            effective_received_quantity: effectiveQty,
            shortage_quantity: Math.max(0, orderedQty - effectiveQty),
            extra_quantity_accepted: Math.max(0, effectiveQty - orderedQty),
            extra_quantity_rejected: Math.max(0, (invoiceQty ?? 0) - effectiveQty),
            price_decision: draft.priceDecision || undefined,
            effective_unit_price: draft.priceDecision === "accepted"
              ? line.unit_price ?? undefined
              : line.po_unit_price ?? undefined,
            total_difference_reviewed: draft.totalReviewed || totalMismatchReviewed || undefined,
          };
        }),
      );
      setInvoice(updated);
      const nextDrafts = buildReceiveResolutionDrafts(updated);
      setResolutionDrafts(nextDrafts);
      setConditionLines(buildInitialConditionLines(po, updated, nextDrafts));
      onInvoiceUpdated(updated);
      if (hasBlockingInvoiceIssues(updated)) {
        setError("Product mapping saved. Review any remaining quantity or price differences.");
        setStep(3);
      } else {
        setStep(4);
      }
    } catch (err: any) {
      setError(err.message || "Unable to save receiving decisions.");
    }
  }

  async function loadReceivingLabels(sessionId: string) {
    setIsLoadingLabels(true);
    setError(null);
    try {
      const data = await api.getLabelData(sessionId);
      setLabelData(data);
      if (data.labels.length === 0) {
        setError("No generated labels found for this receiving session.");
      }
    } catch (err: any) {
      setError(err.message || "Labels were generated but could not be loaded.");
    } finally {
      setIsLoadingLabels(false);
    }
  }

  async function confirmLabels() {
    if (!sessionData) return;
    setIsConfirmingLabels(true);
    setError(null);
    try {
      const response = await api.markLabelsPrinted(sessionData.id);
      setSessionData(response.receiving_session);
      onReceived(response.purchase_order);
      await loadReceivingLabels(response.receiving_session.id);
    } catch (err: any) {
      setError(err.message || "Unable to confirm labels.");
    } finally {
      setIsConfirmingLabels(false);
    }
  }

  function printLabels(nextLabels: LabelDataUnit[]) {
    if (nextLabels.length === 0) {
      setError("No print data is available for these labels.");
      return;
    }
    try {
      printBarcodeLabels(nextLabels);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to prepare labels for printing.");
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" onClick={(event) => event.stopPropagation()}>
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-6 py-5">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#C0392B]">Receive Delivery</p>
            <h3 className="mt-1 text-xl font-extrabold text-gray-950">{po.po_number}</h3>
            <p className="mt-1 text-sm font-semibold text-gray-500">{po.vendor_name}</p>
          </div>
          <button className="rounded-full border border-gray-200 p-2 text-gray-500 hover:bg-gray-50" type="button" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="border-b border-gray-100 bg-gray-50 px-6 py-3">
          <div className="grid gap-2 md:grid-cols-6">
            {(isQuantityMode
              ? ["Upload Invoice", "Validate", "Resolve", "Count & confirm"]
              : ["Upload Invoice", "Validate", "Resolve", "Condition", "Confirm", "Labels"]
            ).map((label, index) => {
              const id = (index + 1) as ReceiveWizardStep;
              return (
                <div className={["rounded-xl px-3 py-2 text-center text-xs font-extrabold", step === id ? "bg-[#C0392B] text-white" : step > id ? "bg-emerald-50 text-emerald-700" : "bg-white text-gray-500"].join(" ")} key={label}>
                  {index + 1}. {label}
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {error ? (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700">{error}</div>
          ) : null}

          {step === 1 ? (
            <div className="rounded-2xl border border-gray-200 bg-white p-5">
              <h4 className="text-lg font-extrabold text-gray-950">Upload Invoice</h4>
              <p className="mt-1 text-sm font-semibold text-gray-500">The invoice is read (OCR) and checked against this PO.</p>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
                <label className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-gray-200 bg-white px-4 text-sm font-extrabold text-gray-700 transition hover:bg-gray-50">
                  Choose File
                  <input
                    accept="application/pdf,image/jpeg,image/png"
                    className="hidden"
                    type="file"
                    onChange={(event) => setInvoiceFile(event.target.files?.[0] ?? null)}
                  />
                </label>
                <span className="text-sm font-bold text-gray-500">{invoiceFile?.name ?? "No file selected"}</span>
                <button
                  className="inline-flex h-11 items-center justify-center rounded-xl bg-[#C0392B] px-4 text-sm font-extrabold text-white transition hover:bg-[#C0392B] disabled:opacity-60"
                  disabled={isUploading}
                  type="button"
                  onClick={() => void uploadInvoice()}
                >
                  {isUploading ? "Reading invoice..." : "Upload / Validate"}
                </button>
              </div>
            </div>
          ) : null}

          {invoice && step === 2 ? (
            <div className="space-y-4">
              <InvoiceValidationSummary invoice={invoice} />
              {!invoice.lines.length ? (
                <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700" role="alert">
                  No items could be read from this invoice
                  {typeof invoice.validation_summary?.error === "string" ? ` (${invoice.validation_summary.error})` : ""}.
                  Upload a clearer photo or PDF of the full invoice, or contact head office.
                </div>
              ) : validationResolved ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-extrabold text-emerald-800">
                  Invoice validated successfully. All invoice items match the PO.
                </div>
              ) : (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-800">
                  Resolve product, quantity, or price differences before receiving. Total/tax differences can be reviewed and accepted.
                </div>
              )}
              {summary.raw_text_preview ? (
                <details className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2">
                  <summary className="cursor-pointer text-sm font-extrabold text-gray-700">Raw OCR text</summary>
                  <pre className="mt-3 max-h-56 overflow-auto whitespace-pre-wrap text-xs font-semibold text-gray-600">{String(summary.raw_text_preview)}</pre>
                </details>
              ) : null}
              <InvoiceLinesReview invoice={invoice} po={po} />
            </div>
          ) : null}

          {invoice && step === 3 ? (
            <ResolveDeliveryDifferences
              invoice={invoice}
              po={po}
              resolutionDrafts={resolutionDrafts}
              setResolutionDrafts={setResolutionDrafts}
              totalMismatchReviewed={totalMismatchReviewed}
              setTotalMismatchReviewed={setTotalMismatchReviewed}
              onOpenTechnicalEditor={() => setResolutionInvoice(invoice)}
            />
          ) : null}

          {isQuantityMode && step >= 4 ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
              <h4 className="text-lg font-extrabold text-gray-950">Invoice checked</h4>
              <p className="mt-1 text-sm font-semibold text-gray-700">
                Now count what actually arrived and confirm it: open the Stock Log and use “Deliveries to confirm”,
                or say “Alexa, delivery vachindi”. Stock is added when the delivery is confirmed.
              </p>
              <button
                className="mt-4 rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-extrabold text-white"
                type="button"
                onClick={() => {
                  onClose();
                  wizardNavigate(
                    wizardLocation.pathname.startsWith("/branch-manager") ? "/branch-manager/stock-log" : "/super-admin/stock-log",
                  );
                }}
              >
                Open Stock Log
              </button>
            </div>
          ) : null}

          {!isQuantityMode && (step === 4 || step === 5) ? (
            <PhysicalConditionStep
              conditionLines={conditionLines}
              invoiceLinesByPoId={lineItemsByPoId}
              po={po}
              setConditionLines={setConditionLines}
            />
          ) : null}

          {!isQuantityMode && step === 5 ? (
            <div className="mt-4 rounded-2xl border border-gray-200 bg-white p-4">
              <label className="text-sm font-bold text-gray-700">Receiving notes</label>
              <textarea className="mt-2 min-h-20 w-full rounded-xl border border-gray-200 p-3 text-sm font-semibold outline-none focus:border-[#E8B96A]" value={notes} onChange={(event) => setNotes(event.target.value)} />
            </div>
          ) : null}

          {step === 6 && sessionData ? (
            <div className="space-y-5">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
                <Check className="mx-auto text-emerald-600" size={32} />
                <h4 className="mt-2 text-lg font-extrabold text-emerald-900">Delivery received</h4>
                <p className="mt-1 text-sm font-semibold text-emerald-700">
                  Generated {sessionData.created_units_count} barcode labels from accepted good packs only.
                </p>
              </div>
              <div className="rounded-2xl border border-gray-200 bg-white p-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <h4 className="text-lg font-extrabold text-gray-950">Generated Barcode Labels</h4>
                    <p className="mt-1 text-sm font-semibold text-gray-500">
                      {isLoadingLabels
                        ? "Loading generated label data..."
                        : `${labelData?.total_labels ?? 0} labels ready for printing.`}
                    </p>
                  </div>
                  <button
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-extrabold text-white transition hover:bg-[#C0392B] disabled:cursor-not-allowed disabled:bg-gray-300"
                    disabled={!labelData || labelData.labels.length === 0}
                    type="button"
                    onClick={() => printLabels(labelData?.labels ?? [])}
                  >
                    <Printer size={16} />
                    Print Labels
                  </button>
                </div>
                {!isLoadingLabels && (!labelData || labelData.labels.length === 0) ? (
                  <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800">
                    No generated labels found for this receiving session.
                  </div>
                ) : null}
                <div className="mt-5 space-y-4">
                  {groupLabelsByProduct(labelData?.labels ?? []).map((group) => (
                    <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4" key={group.key}>
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-sm font-extrabold text-gray-950">{group.productName}</p>
                          <p className="text-xs font-semibold text-gray-500">
                            {group.packDescription} · {formatQuantity(group.packSize)} {group.unit}
                          </p>
                        </div>
                        <span className="rounded-full bg-white px-3 py-1 text-xs font-black text-gray-600">
                          {group.labels.length} label{group.labels.length === 1 ? "" : "s"}
                        </span>
                      </div>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {group.labels.map((label) => (
                          <div className="rounded-2xl border border-gray-200 bg-white p-3" key={label.unit_barcode}>
                            <UnitBarcodeLabel label={label} />
                            <div className="mt-2 flex flex-wrap gap-1 text-[11px] font-bold text-gray-500">
                              {label.status ? <span>{label.status.replace(/_/g, " ")}</span> : null}
                              {label.current_location ? <span>· {label.current_location}</span> : null}
                              {label.batch_number ? <span>· {label.batch_number}</span> : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              {sessionData.status === "PENDING_LABELS" ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
                  <h4 className="font-extrabold text-amber-900">Label confirmation required</h4>
                  <p className="mt-1 text-sm font-semibold text-amber-800">Stock remains PENDING_LABELS until labels are printed and attached.</p>
                  <button className="mt-4 rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-extrabold text-white disabled:opacity-60" disabled={isConfirmingLabels} type="button" onClick={() => void confirmLabels()}>
                    {isConfirmingLabels ? "Confirming..." : "Confirm Labels Attached"}
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5 text-sm font-extrabold text-blue-900">
                  Labels confirmed. Stock is now AVAILABLE in Live Inventory.
                </div>
              )}
            </div>
          ) : null}
        </div>
        <div className="flex justify-between gap-3 border-t border-gray-100 bg-gray-50 px-6 py-4">
          <button className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-extrabold text-gray-700 hover:bg-gray-100" type="button" onClick={onClose}>
            Close
          </button>
          <div className="flex gap-2">
            {step > 1 && step < (isQuantityMode ? 4 : 6) ? (
              <button className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-extrabold text-gray-700 hover:bg-gray-100" type="button" onClick={() => setStep((current) => Math.max(1, current - 1) as ReceiveWizardStep)}>
                Back
              </button>
            ) : null}
            {step === 2 || step === 3 ? (
              <button className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-extrabold text-white disabled:opacity-50" disabled={!validationResolved} type="button" onClick={() => step === 3 ? void saveResolveDecisionsAndContinue() : setStep(4)}>
                {isQuantityMode ? "Finish invoice check" : "Continue to Condition Check"}
              </button>
            ) : null}
            {step === 4 && !isQuantityMode ? (
              <button className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-extrabold text-white" type="button" onClick={() => setStep(5)}>
                Review Receive
              </button>
            ) : null}
            {step === 5 && !isQuantityMode ? (
              <button className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-extrabold text-white disabled:opacity-60" disabled={isReceiving} type="button" onClick={() => void confirmReceive()}>
                {isReceiving ? "Receiving..." : "Confirm Receive Delivery"}
              </button>
            ) : null}
          </div>
        </div>
        {resolutionInvoice ? (
          <InvoiceValidationModal
            api={api}
            invoice={resolutionInvoice}
            po={po}
            onClose={() => setResolutionInvoice(null)}
            onUpdated={(updated) => {
              setResolutionInvoice(updated);
              setInvoice(updated);
              const nextDrafts = buildReceiveResolutionDrafts(updated);
              setResolutionDrafts(nextDrafts);
              setConditionLines(buildInitialConditionLines(po, updated, nextDrafts));
              setTotalMismatchReviewed(false);
              onInvoiceUpdated(updated);
              if (!hasBlockingInvoiceIssues(updated)) {
                setStep(2);
              }
            }}
          />
        ) : null}
      </div>
    </div>
  );
}


function InvoiceValidationSummary({ invoice }: { invoice: WarehouseVendorInvoice }) {
  const summary = invoice.validation_summary ?? {};
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <PODetailMeta label="Invoice Number" value={invoice.invoice_number || "Not read"} />
        <PODetailMeta label="Invoice Date" value={invoice.invoice_date || "Not read"} />
        <PODetailMeta label="Supplier" value={invoice.supplier_name || "Not read"} />
        <PODetailMeta
          label="Grand Total"
          value={invoice.grand_total ? formatMoney(invoice.grand_total, invoice.currency) : "Not read"}
        />
      </div>
      <div className="grid gap-3 md:grid-cols-5">
        <InvoiceSummaryTile label="Matched" value={summaryValue(summary, "matched_lines")} />
        <InvoiceSummaryTile label="Product Issues" value={summaryValue(summary, "product_mismatches")} />
        <InvoiceSummaryTile label="Quantity Issues" value={summaryValue(summary, "quantity_mismatches")} />
        <InvoiceSummaryTile label="Price Issues" value={summaryValue(summary, "price_mismatches")} />
        <InvoiceSummaryTile label="Total Issues" value={summaryValue(summary, "total_mismatches")} />
      </div>
      <InvoiceFinancialCheck invoice={invoice} />
    </div>
  );
}


function InvoiceFinancialCheck({ invoice }: { invoice: WarehouseVendorInvoice }) {
  const summary = invoice.validation_summary ?? {};
  const lineTotal = summary.calculated_line_total != null ? String(summary.calculated_line_total) : null;
  const netTotal = invoice.subtotal ?? (summary.invoice_net_total != null ? String(summary.invoice_net_total) : null);
  const taxTotal = summary.stated_tax_total != null ? String(summary.stated_tax_total) : invoice.tax_total;
  const grossTotal = invoice.grand_total ?? (summary.invoice_gross_total != null ? String(summary.invoice_gross_total) : null);
  const totalIssues = Number(summary.total_mismatches ?? 0);
  const currency = invoice.currency || "EUR";
  if (!lineTotal && !netTotal && !taxTotal && !grossTotal) return null;

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4" aria-label="Invoice financial reconciliation">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-extrabold text-gray-950">Invoice totals check</h4>
          <p className="mt-1 text-sm font-semibold text-gray-600">
            VAT percentages are recorded as printed. The system does not recalculate tax from those rates.
          </p>
        </div>
        <span className={totalIssues > 0 ? "rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900" : "rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-800"}>
          {totalIssues > 0 ? `${totalIssues} total difference${totalIssues === 1 ? "" : "s"}` : "Totals agree"}
        </span>
      </div>
      <dl className="mt-4 grid gap-3 sm:grid-cols-4">
        <div><dt className="text-xs font-bold text-gray-500">Product line total</dt><dd className="mt-1 text-sm font-extrabold text-gray-950">{lineTotal ? formatMoney(lineTotal, currency) : "Not read"}</dd></div>
        <div><dt className="text-xs font-bold text-gray-500">Invoice net</dt><dd className="mt-1 text-sm font-extrabold text-gray-950">{netTotal ? formatMoney(netTotal, currency) : "Not read"}</dd></div>
        <div><dt className="text-xs font-bold text-gray-500">Stated VAT total</dt><dd className="mt-1 text-sm font-extrabold text-gray-950">{taxTotal ? formatMoney(taxTotal, currency) : "Not read"}</dd></div>
        <div><dt className="text-xs font-bold text-gray-500">Invoice gross</dt><dd className="mt-1 text-sm font-extrabold text-gray-950">{grossTotal ? formatMoney(grossTotal, currency) : "Not read"}</dd></div>
      </dl>
      {invoice.tax_breakdown.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2" aria-label="VAT amounts stated on invoice">
          {invoice.tax_breakdown.map((tax, index) => (
            <span className="rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-bold text-gray-700" key={`${tax.rate}-${index}`}>
              {Number(tax.rate).toLocaleString(undefined, { maximumFractionDigits: 3 })}% VAT: {formatMoney(tax.tax_amount, currency)}
            </span>
          ))}
        </div>
      ) : null}
      {netTotal && taxTotal && grossTotal ? (
        <p className={totalIssues > 0 ? "mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900" : "mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800"}>
          {formatMoney(netTotal, currency)} net + {formatMoney(taxTotal, currency)} VAT = {formatMoney(grossTotal, currency)} gross
          {totalIssues > 0 ? " — these totals do not agree." : " — check passed."}
        </p>
      ) : null}
    </section>
  );
}


function InvoiceLinesReview({
  invoice,
  po,
}: {
  invoice: WarehouseVendorInvoice;
  po: WarehouseVendorPO;
}) {
  const poItemsById = new Map((po.items ?? []).map((item) => [item.id, item]));
  return (
    <div className="overflow-x-auto rounded-2xl border border-gray-200">
      <table className="min-w-[980px] divide-y divide-gray-100 text-left">
        <thead className="bg-gray-50">
          <tr>
            {["Invoice Product", "PO Product", "Invoice Qty", "PO/Received Qty", "Invoice Price", "Line Total", "Status"].map((column) => (
              <th className="px-4 py-3 text-xs font-black uppercase tracking-[0.12em] text-gray-500" key={column}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {invoice.lines.length === 0 ? (
            <tr>
              <td className="px-4 py-8 text-center text-sm font-bold text-gray-500" colSpan={7}>
                No invoice line items were extracted. Review the raw OCR text before receiving.
              </td>
            </tr>
          ) : (
            invoice.lines.map((line) => {
              const poItem = line.purchase_order_item_id ? poItemsById.get(line.purchase_order_item_id) : null;
              return (
                <tr key={line.id}>
                  <td className="px-4 py-4 text-sm font-bold text-gray-900">{line.invoice_product_name}</td>
                  <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                    {poItem ? (poItem.display_name || poItem.product_name) : (line.matched_product_name || "Unmapped")}
                  </td>
                  <td className="px-4 py-4 text-sm font-semibold text-gray-700">{line.quantity ? formatQuantity(line.quantity) : "-"}</td>
                  <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                    {line.po_quantity ?? "-"} / {line.po_received_quantity ?? 0}
                  </td>
                  <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                    {line.unit_price ? formatMoney(line.unit_price, line.currency) : "-"}
                  </td>
                  <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                    {line.line_total ? formatMoney(line.line_total, line.currency) : "-"}
                  </td>
                  <td className="px-4 py-4">
                    <InvoiceStatusBadge status={invoiceLineBadgeStatus(line.match_status)} />
                    {line.mismatch_reasons.length > 0 ? (
                      <p className="mt-1 text-xs font-semibold text-gray-500">{line.mismatch_reasons.join(", ")}</p>
                    ) : null}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}


type ResolvePoItem = NonNullable<WarehouseVendorPO["items"]>[number];
type ResolveInvoiceLine = WarehouseVendorInvoice["lines"][number];
type ResolveIssue =
  | { kind: "name"; key: string; line: ResolveInvoiceLine }
  | {
      kind: "qty";
      key: string;
      line: ResolveInvoiceLine;
      item: ResolvePoItem | null;
      productName: string;
      ordered: number;
      invoiceQty: number;
      missing: boolean;
    }
  | {
      kind: "price";
      key: string;
      line: ResolveInvoiceLine;
      productName: string;
      orderPrice: number;
      invoicePrice: number;
    }
  | { kind: "total"; key: string };

const QUANTITY_DECISIONS = ["use_po_quantity", "use_invoice_quantity", "custom_quantity"];
const PRICE_TOLERANCE = 0.01;

function poItemName(item: ResolvePoItem | null | undefined) {
  return item ? item.display_name || item.product_name : "";
}

function poItemPack(item: ResolvePoItem | null | undefined) {
  if (!item) return "";
  return [formatQuantity(item.quantity_per_pack), String(item.quantity_unit || "").toLowerCase(), String(item.pack_type || "").toLowerCase()]
    .filter(Boolean)
    .join(" ");
}

// The ordered product an unknown invoice name most likely means: the only product the invoice
// did not list, or the only one sharing a word with the invoice name ("Basmati Reis" -> "Basmati Rice").
function suggestPoItemForInvoiceName(invoiceName: string, candidates: ResolvePoItem[]) {
  if (candidates.length === 1) return candidates[0];
  const words = (text: string) => new Set(text.toLowerCase().split(/[^a-z0-9äöüß]+/).filter((word) => word.length >= 3));
  const invoiceWords = words(invoiceName);
  const sharing = candidates.filter((item) => [...words(poItemName(item))].some((word) => invoiceWords.has(word)));
  return sharing.length === 1 ? sharing[0] : null;
}

function packs(value: number) {
  return `${formatQuantity(value)} pack${value === 1 ? "" : "s"}`;
}

// Every difference between the invoice and the order, in the order the user decides them:
// product names first, then quantities, then prices, then the invoice totals. Quantity and
// price questions for an invoice line appear as soon as it is matched to an ordered product.
function buildResolveIssues(
  invoice: WarehouseVendorInvoice,
  po: WarehouseVendorPO,
  drafts: Record<string, ReceiveResolutionDraft>,
): ResolveIssue[] {
  const items = po.items ?? [];
  const draftFor = (line: ResolveInvoiceLine) => drafts[line.id] ?? buildReceiveResolutionDraft(line);
  const isMissing = (line: ResolveInvoiceLine) => line.invoice_product_name === "Missing from invoice";
  const nameLines = invoice.lines.filter((line) => !isMissing(line) && (line.mismatch_reasons ?? []).includes("PRODUCT_MISMATCH"));
  const mappedItemIds = new Set(
    nameLines
      .map(draftFor)
      .filter((draft) => draft.productDecision === "same" && draft.purchaseOrderItemId)
      .map((draft) => draft.purchaseOrderItemId),
  );
  const names: ResolveIssue[] = [];
  const quantities: ResolveIssue[] = [];
  const prices: ResolveIssue[] = [];

  for (const line of invoice.lines) {
    const reasons = line.mismatch_reasons ?? [];
    const draft = draftFor(line);
    if (isMissing(line)) {
      if (line.purchase_order_item_id && mappedItemIds.has(line.purchase_order_item_id)) continue;
      const item = items.find((candidate) => candidate.id === line.purchase_order_item_id) ?? null;
      quantities.push({
        kind: "qty",
        key: `qty-${line.id}`,
        line,
        item,
        productName: poItemName(item) || line.matched_product_name || "Ordered product",
        ordered: item?.quantity ?? nullableNumber(line.po_quantity) ?? 0,
        invoiceQty: 0,
        missing: true,
      });
      continue;
    }
    if (reasons.includes("PRODUCT_MISMATCH")) {
      names.push({ kind: "name", key: `name-${line.id}`, line });
      const item = draft.productDecision === "same" ? items.find((candidate) => candidate.id === draft.purchaseOrderItemId) : undefined;
      if (!item) continue;
      const invoiceQty = nullableNumber(line.quantity);
      if (invoiceQty !== null && invoiceQty !== item.quantity) {
        quantities.push({ kind: "qty", key: `qty-${line.id}`, line, item, productName: poItemName(item), ordered: item.quantity, invoiceQty, missing: false });
      }
      const invoicePrice = nullableNumber(line.unit_price);
      const orderPrice = Number(item.unit_price);
      if (invoicePrice !== null && Number.isFinite(orderPrice) && Math.abs(invoicePrice - orderPrice) > PRICE_TOLERANCE) {
        prices.push({ kind: "price", key: `price-${line.id}`, line, productName: poItemName(item), orderPrice, invoicePrice });
      }
      continue;
    }
    const item = items.find((candidate) => candidate.id === line.purchase_order_item_id) ?? null;
    const productName = poItemName(item) || line.matched_product_name || line.invoice_product_name;
    if (reasons.includes("QUANTITY_MISMATCH")) {
      quantities.push({
        kind: "qty",
        key: `qty-${line.id}`,
        line,
        item,
        productName,
        ordered: item?.quantity ?? nullableNumber(line.po_quantity) ?? 0,
        invoiceQty: nullableNumber(line.quantity) ?? 0,
        missing: false,
      });
    }
    if (reasons.includes("PRICE_MISMATCH")) {
      prices.push({
        kind: "price",
        key: `price-${line.id}`,
        line,
        productName,
        orderPrice: nullableNumber(item?.unit_price ?? line.po_unit_price) ?? 0,
        invoicePrice: nullableNumber(line.unit_price) ?? 0,
      });
    }
  }
  const totals: ResolveIssue[] =
    Number(invoice.validation_summary?.total_mismatches ?? 0) > 0 ||
    invoice.lines.some((line) => (line.mismatch_reasons ?? []).includes("LINE_TOTAL_MISMATCH"))
      ? [{ kind: "total", key: "total" }]
      : [];
  return [...names, ...quantities, ...prices, ...totals];
}

function isResolveIssueDecided(
  issue: ResolveIssue,
  drafts: Record<string, ReceiveResolutionDraft>,
  totalReviewed: boolean,
) {
  if (issue.kind === "total") return totalReviewed;
  const draft = drafts[issue.line.id] ?? buildReceiveResolutionDraft(issue.line);
  if (issue.kind === "name") {
    return draft.productDecision === "not_ordered" || (draft.productDecision === "same" && Boolean(draft.purchaseOrderItemId));
  }
  if (issue.kind === "qty") {
    return (
      QUANTITY_DECISIONS.includes(draft.quantityDecision) &&
      draft.effectiveReceivedQuantity !== null &&
      draft.effectiveReceivedQuantity >= 0
    );
  }
  return ["accepted", "keep_old"].includes(draft.priceDecision);
}

function ResolveDeliveryDifferences({
  invoice,
  onOpenTechnicalEditor,
  po,
  resolutionDrafts,
  setResolutionDrafts,
  setTotalMismatchReviewed,
  totalMismatchReviewed,
}: {
  invoice: WarehouseVendorInvoice;
  onOpenTechnicalEditor: () => void;
  po: WarehouseVendorPO;
  resolutionDrafts: Record<string, ReceiveResolutionDraft>;
  setResolutionDrafts: (updater: (current: Record<string, ReceiveResolutionDraft>) => Record<string, ReceiveResolutionDraft>) => void;
  setTotalMismatchReviewed: (value: boolean) => void;
  totalMismatchReviewed: boolean;
}) {
  const issues = buildResolveIssues(invoice, po, resolutionDrafts);
  const decidedCount = issues.filter((issue) => isResolveIssueDecided(issue, resolutionDrafts, totalMismatchReviewed)).length;
  const draftFor = (line: ResolveInvoiceLine) => resolutionDrafts[line.id] ?? buildReceiveResolutionDraft(line);
  const updateDraft = (lineId: string, patch: Partial<ReceiveResolutionDraft>) => {
    setResolutionDrafts((current) => ({
      ...current,
      [lineId]: {
        ...(current[lineId] ?? buildReceiveResolutionDraft(invoice.lines.find((line) => line.id === lineId)!)),
        ...patch,
      },
    }));
  };
  // Ordered products the invoice did not list by our name: the likely match for an unknown name.
  const unlistedItems = (po.items ?? []).filter((item) =>
    invoice.lines.some((line) => line.invoice_product_name === "Missing from invoice" && line.purchase_order_item_id === item.id),
  );
  const undecidedNames = issues.some((issue) => issue.kind === "name" && !isResolveIssueDecided(issue, resolutionDrafts, totalMismatchReviewed));
  const currency = invoice.currency || po.currency;
  const vendorLabel = invoice.supplier_name || invoice.vendor_name || po.vendor_name;

  return (
    <div className="space-y-5">
      <div>
        <h4 className="text-xl font-extrabold text-gray-950">Check what is different</h4>
        <p className="mt-1 text-sm font-semibold text-gray-600">
          We compared invoice <span className="font-extrabold text-gray-900">{invoice.invoice_number || invoice.file_name}</span> from{" "}
          <span className="font-extrabold text-gray-900">{vendorLabel}</span> with your order{" "}
          <span className="font-extrabold text-gray-900">{po.po_number}</span>.
        </p>
      </div>

      {issues.length === 0 ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-extrabold text-emerald-800">
          Everything on the invoice matches your order. You can continue.
        </div>
      ) : (
        <div className="rounded-2xl border border-gray-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-extrabold text-gray-900">
              {issues.length === 1 ? "1 thing needs your decision" : `${issues.length} things need your decision`}
            </p>
            <p className={["text-sm font-extrabold", decidedCount === issues.length ? "text-emerald-700" : "text-gray-500"].join(" ")}>
              {decidedCount} of {issues.length} decided
            </p>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(decidedCount / issues.length) * 100}%` }} />
          </div>
        </div>
      )}

      {issues.map((issue, index) => {
        const decided = isResolveIssueDecided(issue, resolutionDrafts, totalMismatchReviewed);
        const number = index + 1;

        if (issue.kind === "name") {
          const { line } = issue;
          const draft = draftFor(line);
          const suggested = suggestPoItemForInvoiceName(line.invoice_product_name, unlistedItems);
          const selectedId = draft.purchaseOrderItemId || suggested?.id || "";
          const selectedItem = (po.items ?? []).find((item) => item.id === selectedId) ?? null;
          return (
            <ResolveCard key={issue.key} number={number} decided={decided} title="Is this the same product?"
              subtitle="The invoice uses a name we don't know yet.">
              <CompareRow
                left={
                  <>
                    <p className="text-base font-extrabold text-gray-950">{line.invoice_product_name}</p>
                    <p className="mt-1 text-sm font-semibold text-gray-600">
                      {line.quantity != null ? packs(Number(line.quantity)) : "Quantity not read"}
                      {line.unit_price != null ? ` · ${formatMoney(line.unit_price, line.currency || currency)} each` : ""}
                    </p>
                  </>
                }
                right={
                  <>
                    <select
                      aria-label="Product we ordered"
                      className="h-11 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm font-bold text-gray-900"
                      value={selectedId}
                      onChange={(event) => updateDraft(line.id, { purchaseOrderItemId: event.target.value, productDecision: event.target.value ? draft.productDecision : "" })}
                    >
                      <option value="">Choose the product we ordered</option>
                      {(po.items ?? []).map((item) => (
                        <option key={item.id} value={item.id}>
                          {poItemName(item)} ({poItemPack(item)}): {packs(item.quantity)}
                        </option>
                      ))}
                    </select>
                    {selectedItem ? (
                      <p className="mt-2 text-sm font-semibold text-gray-600">
                        {packs(selectedItem.quantity)} · {formatMoney(selectedItem.unit_price, selectedItem.currency || currency)} each
                      </p>
                    ) : null}
                  </>
                }
              />
              <div className="mt-4 grid gap-2">
                <ChoiceButton
                  active={draft.productDecision === "same"}
                  disabled={!selectedId}
                  title={selectedItem ? `Yes, it's "${poItemName(selectedItem)}"` : "Yes, it's a product we ordered"}
                  detail={selectedId ? "The vendor just calls it by a different name." : "Choose the product on the right first."}
                  onClick={() => updateDraft(line.id, { productDecision: "same", purchaseOrderItemId: selectedId, saveAlias: true })}
                />
                <ChoiceButton
                  active={draft.productDecision === "not_ordered"}
                  title="No, this is something we didn't order"
                  detail="It won't be added to stock. Talk to the vendor about it."
                  onClick={() => updateDraft(line.id, { productDecision: "not_ordered", purchaseOrderItemId: "", saveAlias: false })}
                />
              </div>
              {draft.productDecision === "same" && selectedItem ? (
                <label className="mt-3 flex items-start gap-2 rounded-xl bg-gray-50 px-3 py-2 text-sm font-bold text-gray-700">
                  <input className="mt-0.5" checked={draft.saveAlias} type="checkbox" onChange={(event) => updateDraft(line.id, { saveAlias: event.target.checked })} />
                  <span>
                    Remember: "{line.invoice_product_name}" from {vendorLabel} is our "{poItemName(selectedItem)}". Next time it matches automatically.
                  </span>
                </label>
              ) : null}
            </ResolveCard>
          );
        }

        if (issue.kind === "qty") {
          const { line, ordered, invoiceQty, missing } = issue;
          const draft = draftFor(line);
          const difference = Math.abs(invoiceQty - ordered);
          const isShortage = invoiceQty < ordered;
          const choose = (quantityDecision: string, effectiveReceivedQuantity: number) =>
            updateDraft(line.id, { quantityDecision, effectiveReceivedQuantity });
          const customValue = draft.quantityDecision === "custom_quantity" ? draft.effectiveReceivedQuantity ?? 0 : "";
          return (
            <ResolveCard
              key={issue.key}
              number={number}
              decided={decided}
              title={missing ? "Ordered, but not on the invoice" : "How many actually arrived?"}
              subtitle={
                missing
                  ? `The invoice doesn't list ${issue.productName}.`
                  : isShortage
                    ? `The invoice has ${packs(difference)} less than we ordered.`
                    : `The invoice has ${packs(difference)} more than we ordered.`
              }
            >
              <CompareRow
                left={
                  missing ? (
                    <p className="text-base font-extrabold text-gray-500">Not on this invoice</p>
                  ) : (
                    <>
                      <p className="text-2xl font-extrabold text-gray-950">{packs(invoiceQty)}</p>
                      <p className="mt-1 text-sm font-semibold text-gray-600">{line.invoice_product_name}</p>
                    </>
                  )
                }
                right={
                  <>
                    <p className="text-2xl font-extrabold text-gray-950">{packs(ordered)}</p>
                    <p className="mt-1 text-sm font-semibold text-gray-600">
                      {issue.productName}{issue.item ? ` (${poItemPack(issue.item)})` : ""}
                    </p>
                  </>
                }
              />
              {missing && undecidedNames ? (
                <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900">
                  If the invoice lists it under another name, answer the product question above first.
                </p>
              ) : null}
              <p className="mt-4 text-sm font-extrabold text-gray-800">Count the delivery. What arrived?</p>
              <div className="mt-2 grid gap-2">
                {missing ? (
                  <>
                    <ChoiceButton active={draft.quantityDecision === "use_invoice_quantity"} title="Nothing arrived"
                      detail={`Record ${packs(ordered)} as not delivered.`} onClick={() => choose("use_invoice_quantity", 0)} />
                    <ChoiceButton active={draft.quantityDecision === "use_po_quantity"} title={`All ${packs(ordered)} arrived anyway`}
                      detail="The vendor forgot to put it on the invoice." onClick={() => choose("use_po_quantity", ordered)} />
                  </>
                ) : isShortage ? (
                  <>
                    <ChoiceButton active={draft.quantityDecision === "use_invoice_quantity"} title={`Only ${packs(invoiceQty)} arrived`}
                      detail={`Record ${packs(difference)} as not delivered.`} onClick={() => choose("use_invoice_quantity", invoiceQty)} />
                    <ChoiceButton active={draft.quantityDecision === "use_po_quantity"} title={`All ${packs(ordered)} arrived`}
                      detail="The invoice is wrong; we got the full order." onClick={() => choose("use_po_quantity", ordered)} />
                  </>
                ) : (
                  <>
                    <ChoiceButton active={draft.quantityDecision === "use_invoice_quantity"} title={`${packs(invoiceQty)} arrived, keep them all`}
                      detail={`Accept the ${packs(difference)} extra.`} onClick={() => choose("use_invoice_quantity", invoiceQty)} />
                    <ChoiceButton active={draft.quantityDecision === "use_po_quantity"} title={`Keep only the ${packs(ordered)} we ordered`}
                      detail={`Send back or reject the ${packs(difference)} extra.`} onClick={() => choose("use_po_quantity", ordered)} />
                  </>
                )}
                <div
                  className={[
                    "flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3",
                    draft.quantityDecision === "custom_quantity" ? "border-[#C0392B] bg-[#C0392B]/5" : "border-gray-200 bg-white",
                  ].join(" ")}
                >
                  <span className="text-sm font-extrabold text-gray-900">A different amount: I counted</span>
                  <input
                    aria-label="Packs counted"
                    className="h-10 w-24 rounded-lg border border-gray-300 px-2 text-sm font-bold"
                    min={0}
                    type="number"
                    value={customValue}
                    onChange={(event) => choose("custom_quantity", numericInputValue(event.target.value))}
                  />
                  <span className="text-sm font-bold text-gray-600">packs</span>
                </div>
              </div>
              {decided ? (
                <p className="mt-3 text-sm font-extrabold text-emerald-800">
                  We'll record {packs(draft.effectiveReceivedQuantity ?? 0)} received
                  {(draft.effectiveReceivedQuantity ?? 0) < ordered ? `, ${packs(ordered - (draft.effectiveReceivedQuantity ?? 0))} short` : ""}.
                </p>
              ) : null}
            </ResolveCard>
          );
        }

        if (issue.kind === "price") {
          const { line, orderPrice, invoicePrice } = issue;
          const draft = draftFor(line);
          const diff = invoicePrice - orderPrice;
          const pct = orderPrice ? (diff / orderPrice) * 100 : 0;
          const lineCurrency = line.currency || currency;
          const quantity = draft.effectiveReceivedQuantity ?? nullableNumber(line.quantity) ?? 0;
          const sign = diff >= 0 ? "+" : "−";
          return (
            <ResolveCard key={issue.key} number={number} decided={decided} title="Which price is right?"
              subtitle={`${issue.productName} costs ${diff >= 0 ? "more" : "less"} on the invoice than our price.`}>
              <CompareRow
                left={
                  <>
                    <p className="text-2xl font-extrabold text-gray-950">{formatMoney(invoicePrice, lineCurrency)}</p>
                    <p className="mt-1 text-sm font-semibold text-gray-600">per pack</p>
                  </>
                }
                right={
                  <>
                    <p className="text-2xl font-extrabold text-gray-950">{formatMoney(orderPrice, lineCurrency)}</p>
                    <p className="mt-1 text-sm font-semibold text-gray-600">per pack</p>
                  </>
                }
              />
              <p className="mt-3 text-sm font-bold text-gray-700">
                Difference: {sign}{formatMoney(Math.abs(diff), lineCurrency)} per pack ({sign}{Math.abs(pct).toFixed(1)}%)
                {quantity ? `, ${sign}${formatMoney(Math.abs(diff * quantity), lineCurrency)} on this delivery` : ""}.
              </p>
              <div className="mt-3 grid gap-2">
                <ChoiceButton active={draft.priceDecision === "accepted"} title={`Accept ${formatMoney(invoicePrice, lineCurrency)}`}
                  detail="Use the new price from now on for this vendor." onClick={() => updateDraft(line.id, { priceDecision: "accepted" })} />
                <ChoiceButton active={draft.priceDecision === "keep_old"} title={`Keep ${formatMoney(orderPrice, lineCurrency)}`}
                  detail="Mark the price as disputed and check it with the vendor." onClick={() => updateDraft(line.id, { priceDecision: "keep_old" })} />
              </div>
            </ResolveCard>
          );
        }

        const summary = invoice.validation_summary ?? {};
        const net = invoice.subtotal ?? (summary.invoice_net_total as string | undefined);
        const tax = invoice.tax_total ?? (summary.stated_tax_total as string | undefined);
        const gross = invoice.grand_total ?? (summary.invoice_gross_total as string | undefined);
        const details = Array.isArray(summary.total_issue_details) ? (summary.total_issue_details as Array<Record<string, unknown>>) : [];
        return (
          <ResolveCard key={issue.key} number={number} decided={decided} title="Check the invoice totals"
            subtitle="The amounts on the invoice don't add up the way we expected.">
            <dl className="grid gap-2 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm sm:grid-cols-3">
              <div><dt className="font-bold text-gray-500">Net amount</dt><dd className="text-lg font-extrabold text-gray-950">{net ? formatMoney(net, currency) : "Not read"}</dd></div>
              <div><dt className="font-bold text-gray-500">VAT</dt><dd className="text-lg font-extrabold text-gray-950">{tax ? formatMoney(tax, currency) : "Not read"}</dd></div>
              <div><dt className="font-bold text-gray-500">Invoice total</dt><dd className="text-lg font-extrabold text-gray-950">{gross ? formatMoney(gross, currency) : "Not read"}</dd></div>
            </dl>
            {details.length ? (
              <ul className="mt-3 space-y-1 text-sm font-semibold text-gray-700">
                {details.map((detail, detailIndex) => (
                  <li key={detailIndex}>
                    {detail.type === "NET_TOTAL_MISMATCH"
                      ? `The product lines add up to ${formatMoney(String(detail.line_total_sum ?? 0), currency)}, but the invoice says net ${formatMoney(String(detail.invoice_net_total ?? 0), currency)}.`
                      : detail.type === "GROSS_TOTAL_MISMATCH"
                        ? `Net plus VAT is ${formatMoney(String(detail.expected_gross_total ?? 0), currency)}, but the invoice total says ${formatMoney(String(detail.invoice_gross_total ?? 0), currency)}.`
                        : String(detail.message ?? "")}
                  </li>
                ))}
              </ul>
            ) : null}
            <label className="mt-4 flex items-center gap-2 text-sm font-extrabold text-gray-900">
              <input checked={totalMismatchReviewed} type="checkbox" onChange={(event) => setTotalMismatchReviewed(event.target.checked)} />
              I checked the totals with the paper invoice
            </label>
          </ResolveCard>
        );
      })}

      <button className="text-xs font-bold text-gray-400 underline" type="button" onClick={onOpenTechnicalEditor}>
        Open detailed resolution table
      </button>
    </div>
  );
}


function ResolveCard({
  children,
  decided,
  number,
  subtitle,
  title,
}: {
  children: ReactNode;
  decided: boolean;
  number: number;
  subtitle: string;
  title: string;
}) {
  return (
    <section className={["rounded-2xl border bg-white p-5 shadow-sm", decided ? "border-emerald-200" : "border-amber-300"].join(" ")}>
      <div className="flex items-start gap-3">
        <span
          className={[
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold",
            decided ? "bg-emerald-600 text-white" : "bg-amber-100 text-amber-900",
          ].join(" ")}
        >
          {decided ? <Check className="h-4 w-4" /> : number}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="text-base font-extrabold text-gray-950">{title}</h5>
            <span className={["rounded-full px-2.5 py-0.5 text-xs font-extrabold", decided ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"].join(" ")}>
              {decided ? "Decided" : "Needs your decision"}
            </span>
          </div>
          <p className="mt-0.5 text-sm font-semibold text-gray-600">{subtitle}</p>
          <div className="mt-4">{children}</div>
        </div>
      </div>
    </section>
  );
}


function CompareRow({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
        <p className="mb-2 text-xs font-extrabold uppercase tracking-[0.08em] text-gray-500">On the invoice</p>
        {left}
      </div>
      <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
        <p className="mb-2 text-xs font-extrabold uppercase tracking-[0.08em] text-gray-500">What we ordered</p>
        {right}
      </div>
    </div>
  );
}


function ChoiceButton({
  active,
  detail,
  disabled = false,
  onClick,
  title,
}: {
  active: boolean;
  detail: string;
  disabled?: boolean;
  onClick: () => void;
  title: string;
}) {
  return (
    <button
      aria-pressed={active}
      className={[
        "flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50",
        active ? "border-[#C0392B] bg-[#C0392B]/5" : "border-gray-200 bg-white hover:border-[#C0392B]/40",
      ].join(" ")}
      disabled={disabled}
      type="button"
      onClick={onClick}
    >
      <span
        className={[
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2",
          active ? "border-[#C0392B] bg-[#C0392B]" : "border-gray-300 bg-white",
        ].join(" ")}
      >
        {active ? <span className="h-2 w-2 rounded-full bg-white" /> : null}
      </span>
      <span>
        <span className="block text-sm font-extrabold text-gray-950">{title}</span>
        <span className="mt-0.5 block text-sm font-semibold text-gray-600">{detail}</span>
      </span>
    </button>
  );
}


function DecisionButton({ active, children, onClick }: { active: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button
      className={[
        "rounded-xl border px-3 py-2 text-sm font-extrabold transition",
        active
          ? "border-[#C0392B] bg-[#C0392B] text-white"
          : "border-gray-200 bg-white text-gray-700 hover:border-[#C0392B]/30 hover:bg-[#C0392B]/5",
      ].join(" ")}
      type="button"
      onClick={onClick}
    >
      {children}
    </button>
  );
}


function PhysicalConditionStep({
  conditionLines,
  invoiceLinesByPoId,
  po,
  setConditionLines,
}: {
  conditionLines: Record<string, ConditionLineState>;
  invoiceLinesByPoId: Record<string, WarehouseVendorInvoice["lines"][number]>;
  po: WarehouseVendorPO;
  setConditionLines: (updater: (current: Record<string, ConditionLineState>) => Record<string, ConditionLineState>) => void;
}) {
  const acceptAll = () => {
    setConditionLines((current) => {
      const next = { ...current };
      for (const item of po.items ?? []) {
        const effectiveQty = effectiveReceivedQuantityForLine(invoiceLinesByPoId[item.id], item);
        const remaining = Math.max(0, item.quantity - item.received_quantity);
        next[item.id] = {
          ...(next[item.id] ?? emptyConditionLine()),
          accepted: Math.max(0, Math.round(effectiveQty ?? remaining)),
          rejected: 0,
          reason: "",
          note: "",
        };
      }
      return next;
    });
  };

  const updateLine = (itemId: string, patch: Partial<ConditionLineState>) => {
    setConditionLines((current) => ({
      ...current,
      [itemId]: {
        ...(current[itemId] ?? emptyConditionLine()),
        ...patch,
      },
    }));
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white">
      <div className="flex flex-col gap-3 border-b border-gray-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h4 className="text-lg font-extrabold text-gray-950">Physical Condition Check</h4>
          <p className="mt-1 text-sm font-semibold text-gray-500">
            Only accepted good packs will generate warehouse barcode labels.
          </p>
        </div>
        <button
          className="rounded-xl border border-[#C0392B]/25 bg-white px-4 py-2 text-sm font-extrabold text-[#C0392B] transition hover:bg-[#C0392B]/5"
          type="button"
          onClick={acceptAll}
        >
          Accept All
        </button>
      </div>
      <div className="divide-y divide-gray-100">
        {(po.items ?? []).map((item) => {
          const state = conditionLines[item.id] ?? emptyConditionLine();
          const invoiceQty = invoiceQuantityForItem(invoiceLinesByPoId[item.id]);
          const effectiveQty = effectiveReceivedQuantityForLine(invoiceLinesByPoId[item.id], item);
          const remaining = Math.max(0, item.quantity - item.received_quantity);
          return (
            <div className="grid gap-4 px-5 py-4 xl:grid-cols-[minmax(0,1fr)_120px_120px_180px_minmax(180px,1fr)] xl:items-start" key={item.id}>
              <div>
                <p className="text-sm font-extrabold text-gray-950">{item.display_name || item.product_name}</p>
                <p className="mt-1 text-xs font-semibold text-gray-500">
                  {item.pack_type} · {formatQuantity(item.quantity_per_pack)} {item.quantity_unit}
                </p>
                <p className="mt-2 text-xs font-bold text-gray-500">
                  Ordered {item.quantity} · Invoice {invoiceQty ?? "not read"} · Confirmed received {effectiveQty ?? remaining} · Already received {item.received_quantity}
                </p>
              </div>
              <label>
                <span className="text-xs font-black uppercase tracking-wide text-gray-500">Good</span>
                <input
                  className="mt-1 h-10 w-full rounded-xl border border-gray-200 px-3 text-sm font-bold outline-none focus:border-[#E8B96A]"
                  min={0}
                  type="number"
                  value={state.accepted}
                  onChange={(event) => {
                    const accepted = numericInputValue(event.target.value);
                    updateLine(item.id, {
                      accepted,
                      rejected: Math.max(0, Math.round((effectiveQty ?? accepted) - accepted)),
                    });
                  }}
                />
              </label>
              <label>
                <span className="text-xs font-black uppercase tracking-wide text-gray-500">Rejected</span>
                <input
                  className="mt-1 h-10 w-full rounded-xl border border-gray-200 px-3 text-sm font-bold outline-none focus:border-[#E8B96A]"
                  min={0}
                  type="number"
                  value={state.rejected}
                  onChange={(event) => updateLine(item.id, { rejected: numericInputValue(event.target.value) })}
                />
              </label>
              <label>
                <span className="text-xs font-black uppercase tracking-wide text-gray-500">Expiry</span>
                <input
                  className="mt-1 h-10 w-full rounded-xl border border-gray-200 px-3 text-sm font-bold outline-none focus:border-[#E8B96A]"
                  type="date"
                  value={state.expiryDate}
                  onChange={(event) => updateLine(item.id, { expiryDate: event.target.value })}
                />
              </label>
              <div className="grid gap-2">
                <label>
                  <span className="text-xs font-black uppercase tracking-wide text-gray-500">Reason</span>
                  <select
                    className="mt-1 h-10 w-full rounded-xl border border-gray-200 px-3 text-sm font-bold outline-none focus:border-[#E8B96A]"
                    value={state.reason}
                    onChange={(event) => updateLine(item.id, { reason: event.target.value })}
                  >
                    <option value="">No issue</option>
                    <option value="damaged_pack">Damaged pack</option>
                    <option value="expired">Expired</option>
                    <option value="wrong_packaging">Wrong packaging</option>
                    <option value="poor_quality">Poor quality</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <input
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm font-semibold outline-none focus:border-[#E8B96A]"
                  placeholder="Optional note"
                  value={state.note}
                  onChange={(event) => updateLine(item.id, { note: event.target.value })}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}


function buildInitialConditionLines(
  po: WarehouseVendorPO,
  invoice: WarehouseVendorInvoice,
  drafts: Record<string, ReceiveResolutionDraft> = buildReceiveResolutionDrafts(invoice),
): Record<string, ConditionLineState> {
  const invoiceLinesByPoId: Record<string, WarehouseVendorInvoice["lines"][number]> = {};
  for (const line of invoice.lines ?? []) {
    if (line.purchase_order_item_id && line.invoice_product_name !== "Missing from invoice") {
      invoiceLinesByPoId[line.purchase_order_item_id] = line;
    }
  }
  const lines: Record<string, ConditionLineState> = {};
  for (const item of po.items ?? []) {
    const draft = Object.values(drafts).find((entry) => entry.purchaseOrderItemId === item.id);
    const invoiceQty = invoiceQuantityForItem(invoiceLinesByPoId[item.id]);
    const remaining = Math.max(0, item.quantity - item.received_quantity);
    const effectiveQty = draft?.effectiveReceivedQuantity ?? effectiveReceivedQuantityForLine(invoiceLinesByPoId[item.id], item) ?? invoiceQty ?? remaining;
    lines[item.id] = {
      accepted: Math.max(0, Math.round(effectiveQty)),
      rejected: 0,
      reason: "",
      note: "",
      expiryDate: "",
    };
  }
  return lines;
}


function emptyConditionLine(): ConditionLineState {
  return {
    accepted: 0,
    rejected: 0,
    reason: "",
    note: "",
    expiryDate: "",
  };
}


function hasBlockingInvoiceIssues(invoice: WarehouseVendorInvoice) {
  const summary = invoice.validation_summary ?? {};
  return (
    Number(summary.product_mismatches ?? 0) > 0 ||
    Number(summary.quantity_mismatches ?? 0) > 0 ||
    Number(summary.price_mismatches ?? 0) > 0 ||
    invoice.status === "MISMATCH_FOUND" ||
    invoice.status === "MANUAL_REVIEW"
  );
}


function buildReceiveResolutionDrafts(invoice: WarehouseVendorInvoice): Record<string, ReceiveResolutionDraft> {
  return Object.fromEntries(invoice.lines.map((line) => [line.id, buildReceiveResolutionDraft(line)]));
}


function buildReceiveResolutionDraft(line: WarehouseVendorInvoice["lines"][number]): ReceiveResolutionDraft {
  const resolution = line.manual_resolution ?? {};
  const missingFromInvoice = line.invoice_product_name === "Missing from invoice";
  const effective = nullableNumber(resolution.effective_received_quantity) ?? (missingFromInvoice ? 0 : nullableNumber(line.quantity) ?? nullableNumber(line.po_quantity));
  return {
    purchaseOrderItemId: String(resolution.mapped_purchase_order_item_id ?? line.purchase_order_item_id ?? ""),
    productDecision: resolution.mapped_purchase_order_item_id
      ? "same"
      : resolution.product_decision === "NOT_ORDERED"
        ? "not_ordered"
        : "",
    saveAlias: Boolean(resolution.alias_saved),
    quantityDecision: String(resolution.quantity_decision ?? ""),
    effectiveReceivedQuantity: effective,
    priceDecision: String(resolution.price_decision ?? ""),
    totalReviewed: Boolean(resolution.total_difference_reviewed),
  };
}


function receiveResolutionComplete(
  invoice: WarehouseVendorInvoice,
  po: WarehouseVendorPO,
  drafts: Record<string, ReceiveResolutionDraft>,
  totalReviewed: boolean,
) {
  // Nothing read from the invoice is never a match: there is nothing to compare.
  if (!invoice.lines.length) return false;
  return buildResolveIssues(invoice, po, drafts).every((issue) => isResolveIssueDecided(issue, drafts, totalReviewed));
}


function validateConditionLines(
  po: WarehouseVendorPO,
  conditionLines: Record<string, ConditionLineState>,
  invoiceLinesByPoId: Record<string, WarehouseVendorInvoice["lines"][number]>,
) {
  for (const item of po.items ?? []) {
    const state = conditionLines[item.id] ?? emptyConditionLine();
    if (!Number.isFinite(state.accepted) || !Number.isFinite(state.rejected)) {
      return `Invalid condition quantity for ${item.display_name || item.product_name}.`;
    }
    if (state.accepted < 0 || state.rejected < 0) {
      return `Accepted and rejected quantities cannot be negative for ${item.display_name || item.product_name}.`;
    }
    if (state.rejected > 0 && !state.reason) {
      return `Select a rejection reason for ${item.display_name || item.product_name}.`;
    }
    const invoiceQty = invoiceQuantityForItem(invoiceLinesByPoId[item.id]);
    const effectiveQty = effectiveReceivedQuantityForLine(invoiceLinesByPoId[item.id], item) ?? invoiceQty;
    if (effectiveQty !== null && state.accepted + state.rejected > effectiveQty) {
      return `Accepted plus rejected quantity for ${item.display_name || item.product_name} cannot exceed confirmed received quantity ${formatQuantity(effectiveQty)}.`;
    }
  }
  return null;
}


function buildReceivingWizardNotes(
  notes: string,
  invoice: WarehouseVendorInvoice | null,
  conditionLines: Record<string, ConditionLineState>,
  po: WarehouseVendorPO,
) {
  const conditionSummary = (po.items ?? [])
    .map((item) => {
      const state = conditionLines[item.id] ?? emptyConditionLine();
      if (state.rejected <= 0) return null;
      return `${item.display_name || item.product_name}: accepted ${state.accepted}, rejected ${state.rejected}${state.reason ? ` (${state.reason})` : ""}${state.note ? ` - ${state.note}` : ""}`;
    })
    .filter(Boolean)
    .join("; ");
  return [
    invoice ? `Invoice ${invoice.invoice_number || invoice.file_name} validated through receiving wizard.` : null,
    conditionSummary ? `Condition issues: ${conditionSummary}` : null,
    notes.trim() || null,
  ].filter(Boolean).join("\n");
}


function invoiceQuantityForItem(line?: WarehouseVendorInvoice["lines"][number]) {
  if (!line?.quantity) return null;
  const value = Number(line.quantity);
  return Number.isFinite(value) ? value : null;
}


function effectiveReceivedQuantityForLine(
  line: WarehouseVendorInvoice["lines"][number] | undefined,
  item: WarehouseVendorPOItem,
) {
  if (!line) return null;
  const manual = line.manual_resolution ?? {};
  return nullableNumber(manual.effective_received_quantity) ?? invoiceQuantityForItem(line) ?? item.quantity;
}


function nullableNumber(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}


function numericInputValue(value: string) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.floor(parsed));
}


function groupLabelsByProduct(labels: LabelDataUnit[]) {
  const groups = new Map<string, {
    key: string;
    productName: string;
    packDescription: string;
    packSize: string;
    unit: string;
    labels: LabelDataUnit[];
  }>();
  for (const label of labels) {
    const key = `${label.item_name}-${label.pack_description}-${label.pack_size}-${label.unit}`;
    const existing = groups.get(key);
    if (existing) {
      existing.labels.push(label);
    } else {
      groups.set(key, {
        key,
        productName: label.item_name,
        packDescription: label.pack_description,
        packSize: label.pack_size,
        unit: label.unit,
        labels: [label],
      });
    }
  }
  return Array.from(groups.values());
}


function printBarcodeLabels(labels: LabelDataUnit[]) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("title", "IBC label print frame");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  document.body.appendChild(iframe);

  const printWindow = iframe.contentWindow;
  const printDocument = printWindow?.document;
  if (!printWindow || !printDocument) {
    iframe.remove();
    throw new Error("Unable to open label print frame.");
  }

  printDocument.open();
  printDocument.write(buildPrintableLabelsDocument(labels));
  printDocument.close();

  const cleanup = () => {
    window.setTimeout(() => iframe.remove(), 500);
  };
  printWindow.onafterprint = cleanup;
  window.setTimeout(() => {
    printWindow.focus();
    printWindow.print();
    window.setTimeout(cleanup, 3000);
  }, 250);
}


function buildPrintableLabelsDocument(labels: LabelDataUnit[]) {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>IBC Barcode Labels</title>
    <style>
      @page {
        size: 50mm 30mm;
        margin: 0;
      }
      * {
        box-sizing: border-box;
      }
      html,
      body {
        width: 50mm;
        margin: 0;
        padding: 0;
        background: #ffffff;
        color: #111827;
        font-family: Arial, Helvetica, sans-serif;
      }
      .unit-label {
        width: 50mm;
        height: 30mm;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        border: 1px solid #111827;
        background: #ffffff;
        padding: 1.2mm;
        break-inside: avoid;
        page-break-inside: avoid;
        print-color-adjust: exact;
        -webkit-print-color-adjust: exact;
      }
      .unit-label:not(:last-child) {
        break-after: page;
        page-break-after: always;
      }
      .label-top {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 2mm;
      }
      .brand {
        margin: 0;
        color: #3D0F0F;
        font-size: 7px;
        font-weight: 900;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }
      .product {
        max-width: 34mm;
        margin: 0.3mm 0 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 7px;
        font-weight: 700;
        line-height: 1.1;
      }
      .date {
        margin: 0;
        white-space: nowrap;
        color: #4B5563;
        font-size: 7px;
        font-weight: 700;
      }
      .barcode {
        display: flex;
        height: 15.5mm;
        align-items: center;
        justify-content: center;
        padding: 0.5mm 0;
        background: #ffffff;
      }
      .barcode svg {
        width: 100%;
        height: 100%;
      }
      .code {
        margin: 0;
        text-align: center;
        font-family: "Courier New", monospace;
        font-size: 10px;
        font-weight: 900;
        line-height: 1;
      }
      .bottom {
        display: grid;
        grid-template-columns: 1fr auto;
        gap: 1mm;
        align-items: end;
        margin-top: 0.8mm;
      }
      .pack,
      .ref,
      .expiry {
        margin: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .pack {
        color: #374151;
        font-size: 6.5px;
        font-weight: 700;
      }
      .ref {
        color: #6B7280;
        font-size: 5.8px;
        font-weight: 600;
      }
      .expiry {
        color: #4B5563;
        font-size: 5.8px;
        font-weight: 700;
        text-align: right;
      }
    </style>
  </head>
  <body>
    ${labels.map(printableLabelHtml).join("")}
  </body>
</html>`;
}


function printableLabelHtml(label: LabelDataUnit) {
  return `<div class="unit-label">
    <div class="label-top">
      <div>
        <p class="brand">IBC</p>
        <p class="product">${escapePrintHtml(label.item_name)}</p>
      </div>
      <p class="date">${escapePrintHtml(formatPrintDate(label.received_date))}</p>
    </div>
    <div class="barcode">${barcodeSvg(label.unit_barcode)}</div>
    <div>
      <p class="code">${escapePrintHtml(label.unit_barcode)}</p>
      <div class="bottom">
        <div>
          <p class="pack">${escapePrintHtml(label.pack_description)} · ${escapePrintHtml(formatQuantity(label.pack_size))} ${escapePrintHtml(label.unit)}</p>
          <p class="ref">${escapePrintHtml(label.po_number ? `PO: ${label.po_number}` : `Product: ${label.product_barcode}`)}</p>
          <p class="ref">${escapePrintHtml(label.batch_number ? `Batch: ${label.batch_number}` : "")}</p>
        </div>
        <p class="expiry">${label.expiry_date ? `EXP ${escapePrintHtml(formatPrintDate(label.expiry_date))}` : "NO EXP"}</p>
      </div>
    </div>
  </div>`;
}


function barcodeSvg(value: string) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  JsBarcode(svg, value, {
    format: "CODE128",
    displayValue: false,
    height: 55,
    margin: 8,
    width: 2,
    background: "#ffffff",
    lineColor: "#000000",
  });
  return svg.outerHTML;
}


function escapePrintHtml(value: string | number | null | undefined) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}


function formatPrintDate(value: string) {
  return formatBerlinDateOnly(value) || value;
}


function PODetailMeta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
      <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-sm font-black text-gray-950">{value}</p>
    </div>
  );
}


function InvoiceStatusBadge({ status }: { status: WarehouseVendorInvoice["status"] }) {
  const tone: Record<WarehouseVendorInvoice["status"], string> = {
    MATCHED: "bg-emerald-50 text-emerald-700",
    MANUAL_REVIEW: "bg-purple-50 text-purple-700",
    MISMATCH_FOUND: "bg-amber-50 text-amber-700",
    OCR_PROCESSED: "bg-blue-50 text-blue-700",
    REJECTED: "bg-red-50 text-red-700",
    UPLOADED: "bg-gray-100 text-gray-700",
    VALIDATED: "bg-emerald-100 text-emerald-800",
  };
  return (
    <span className={["inline-flex rounded-full px-2.5 py-1 text-xs font-black", tone[status]].join(" ")}>
      {status.replace(/_/g, " ")}
    </span>
  );
}


function InvoiceValidationModal({
  api = warehouseReceivingApi,
  invoice,
  onClose,
  onUpdated,
  po,
}: {
  api?: VendorReceivingApi;
  invoice: WarehouseVendorInvoice;
  onClose: () => void;
  onUpdated: (invoice: WarehouseVendorInvoice) => void;
  po: WarehouseVendorPO;
}) {
  const [lineDrafts, setLineDrafts] = useState<Record<string, {
    purchaseOrderItemId: string;
    saveAlias: boolean;
    quantityDecision: string;
    priceDecision: string;
  }>>(() => buildInvoiceDrafts(invoice));
  const [actionError, setActionError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const summary = invoice.validation_summary ?? {};
  const poItems = po.items ?? [];
  const pendingMappedPoItemIds = new Set(
    invoice.lines
      .filter((line) => line.invoice_product_name !== "Missing from invoice")
      .map((line) => (lineDrafts[line.id] ?? buildInvoiceDraft(line)).purchaseOrderItemId)
      .filter(Boolean),
  );
  const visibleInvoiceLines = invoice.lines.filter(
    (line) =>
      line.invoice_product_name !== "Missing from invoice" ||
      !pendingMappedPoItemIds.has(line.purchase_order_item_id ?? ""),
  );

  const saveResolutions = async () => {
    setIsSaving(true);
    setActionError(null);
    try {
      const updated = await api.resolveInvoice(
        invoice.id,
        invoice.lines.map((line) => {
          const draft = lineDrafts[line.id] ?? {
            purchaseOrderItemId: line.purchase_order_item_id ?? "",
            saveAlias: false,
            quantityDecision: "",
            priceDecision: "",
          };
          return {
            invoice_line_id: line.id,
            purchase_order_item_id: draft.purchaseOrderItemId || undefined,
            save_alias: draft.saveAlias,
            quantity_decision: draft.quantityDecision || undefined,
            price_decision: draft.priceDecision || undefined,
          };
        }),
      );
      onUpdated(updated);
      setLineDrafts(buildInvoiceDrafts(updated));
    } catch (err: any) {
      setActionError(err.message || "Unable to save invoice resolutions.");
    } finally {
      setIsSaving(false);
    }
  };

  const markValidated = async (markReview = false) => {
    setIsSaving(true);
    setActionError(null);
    try {
      const updated = await api.validateInvoice(invoice.id, markReview);
      onUpdated(updated);
    } catch (err: any) {
      setActionError(err.message || "Unable to update invoice status.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/45 p-4" onClick={onClose}>
      <div
        className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-6 py-5">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#C0392B]">Invoice Validation</p>
            <h3 className="mt-1 text-xl font-extrabold text-gray-950">{invoice.file_name}</h3>
            <p className="mt-1 text-sm font-semibold text-gray-500">{invoice.po_number} · {invoice.vendor_name}</p>
          </div>
          <button className="rounded-full border border-gray-200 p-2 text-gray-500 hover:bg-gray-50" type="button" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {actionError ? (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
              {actionError}
            </div>
          ) : null}
          {summary.error ? (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800">
              {String(summary.error)}
            </div>
          ) : null}
          {summary.raw_text_preview ? (
            <details className="mb-4 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2">
              <summary className="cursor-pointer text-sm font-extrabold text-gray-700">Raw OCR text</summary>
              <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap text-xs font-semibold text-gray-600">
                {String(summary.raw_text_preview)}
              </pre>
            </details>
          ) : null}
          <div className="grid gap-3 md:grid-cols-4">
            <PODetailMeta label="Invoice Number" value={invoice.invoice_number || "Not read"} />
            <PODetailMeta label="Invoice Date" value={invoice.invoice_date || "Not read"} />
            <PODetailMeta label="Supplier" value={invoice.supplier_name || "Not read"} />
            <PODetailMeta label="Grand Total" value={invoice.grand_total ? formatMoney(invoice.grand_total, invoice.currency) : "Not read"} />
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-5">
            <InvoiceSummaryTile label="Matched" value={summaryValue(summary, "matched_lines")} />
            <InvoiceSummaryTile label="Product Issues" value={summaryValue(summary, "product_mismatches")} />
            <InvoiceSummaryTile label="Quantity Issues" value={summaryValue(summary, "quantity_mismatches")} />
            <InvoiceSummaryTile label="Price Issues" value={summaryValue(summary, "price_mismatches")} />
            <InvoiceSummaryTile label="Total Issues" value={summaryValue(summary, "total_mismatches")} />
          </div>
          <div className="mt-4">
            <InvoiceFinancialCheck invoice={invoice} />
          </div>
          <div className="mt-5 overflow-x-auto rounded-2xl border border-gray-200">
            <table className="min-w-[1100px] divide-y divide-gray-100 text-left">
              <thead className="bg-gray-50">
                <tr>
                  {["Invoice Product", "Matched PO Product", "PO/Received Qty", "Invoice Qty", "PO Price", "Invoice Price", "Status", "Resolution"].map((column) => (
                    <th className="px-4 py-3 text-xs font-black uppercase tracking-[0.12em] text-gray-500" key={column}>{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visibleInvoiceLines.map((line) => {
                  const draft = lineDrafts[line.id] ?? buildInvoiceDraft(line);
                  const hasPendingProductMapping =
                    line.mismatch_reasons.includes("PRODUCT_MISMATCH") &&
                    Boolean(draft.purchaseOrderItemId) &&
                    draft.purchaseOrderItemId !== (line.purchase_order_item_id ?? "");
                  return (
                    <tr key={line.id}>
                      <td className="px-4 py-4 text-sm font-bold text-gray-900">{line.invoice_product_name}</td>
                      <td className="px-4 py-4">
                        <select
                          className="h-10 min-w-52 rounded-xl border border-gray-200 px-3 text-sm font-bold text-gray-800"
                          value={draft.purchaseOrderItemId}
                          onChange={(event) => setLineDrafts((current) => ({
                            ...current,
                            [line.id]: { ...draft, purchaseOrderItemId: event.target.value },
                          }))}
                        >
                          <option value="">Unmapped</option>
                          {poItems.map((item) => (
                            <option key={item.id} value={item.id}>{item.display_name || item.product_name}</option>
                          ))}
                        </select>
                        <label className="mt-2 flex items-center gap-2 text-xs font-bold text-gray-500">
                          <input
                            checked={draft.saveAlias}
                            type="checkbox"
                            onChange={(event) => setLineDrafts((current) => ({
                              ...current,
                              [line.id]: { ...draft, saveAlias: event.target.checked },
                            }))}
                          />
                          Save invoice name as alias
                        </label>
                      </td>
                      <td className="px-4 py-4 text-sm font-semibold text-gray-700">
                        {line.po_quantity ?? "-"} / {line.po_received_quantity ?? 0}
                      </td>
                      <td className="px-4 py-4 text-sm font-semibold text-gray-700">{line.quantity ?? "-"}</td>
                      <td className="px-4 py-4 text-sm font-semibold text-gray-700">{line.po_unit_price ? formatMoney(line.po_unit_price, line.currency) : "-"}</td>
                      <td className="px-4 py-4 text-sm font-semibold text-gray-700">{line.unit_price ? formatMoney(line.unit_price, line.currency) : "-"}</td>
                      <td className="px-4 py-4">
                        {hasPendingProductMapping ? (
                          <>
                            <span className="inline-flex rounded-full bg-blue-50 px-2.5 py-1 text-xs font-black text-blue-700">
                              MAPPING SELECTED
                            </span>
                            <p className="mt-1 text-xs font-semibold text-blue-700">Save resolutions to confirm</p>
                          </>
                        ) : (
                          <InvoiceStatusBadge status={invoiceLineBadgeStatus(line.match_status)} />
                        )}
                        {!hasPendingProductMapping && line.mismatch_reasons.length > 0 ? (
                          <p className="mt-1 text-xs font-semibold text-gray-500">{line.mismatch_reasons.join(", ")}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-4">
                        <div className="space-y-2">
                          <select
                            className="h-9 w-full rounded-lg border border-gray-200 px-2 text-xs font-bold text-gray-700"
                            value={draft.quantityDecision}
                            onChange={(event) => setLineDrafts((current) => ({
                              ...current,
                              [line.id]: { ...draft, quantityDecision: event.target.value },
                            }))}
                          >
                            <option value="">Quantity decision</option>
                            <option value="use_invoice_quantity">Use invoice quantity</option>
                            <option value="use_po_quantity">Use PO quantity</option>
                          </select>
                          <select
                            className="h-9 w-full rounded-lg border border-gray-200 px-2 text-xs font-bold text-gray-700"
                            value={draft.priceDecision}
                            onChange={(event) => setLineDrafts((current) => ({
                              ...current,
                              [line.id]: { ...draft, priceDecision: event.target.value },
                            }))}
                          >
                            <option value="">Price decision</option>
                            <option value="accepted">Accept invoice price</option>
                            <option value="keep_old">Keep old price</option>
                          </select>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t border-gray-100 bg-gray-50 px-6 py-4 sm:flex-row sm:justify-end">
          <button className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-extrabold text-gray-700" type="button" onClick={() => void markValidated(true)} disabled={isSaving}>
            Mark Needs Review
          </button>
          <button className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-extrabold text-gray-700" type="button" onClick={() => void saveResolutions()} disabled={isSaving}>
            Save Resolutions
          </button>
          <button className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-extrabold text-white" type="button" onClick={() => void markValidated(false)} disabled={isSaving}>
            Mark Validated
          </button>
        </div>
      </div>
    </div>
  );
}


function InvoiceSummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
      <p className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">{label}</p>
      <p className="mt-2 text-xl font-extrabold text-gray-950">{value}</p>
    </div>
  );
}


function buildInvoiceDrafts(invoice: WarehouseVendorInvoice) {
  return Object.fromEntries(invoice.lines.map((line) => [line.id, buildInvoiceDraft(line)]));
}


function buildInvoiceDraft(line: WarehouseVendorInvoice["lines"][number]) {
  const resolution = line.manual_resolution ?? {};
  return {
    purchaseOrderItemId: String(resolution.mapped_purchase_order_item_id ?? line.purchase_order_item_id ?? ""),
    saveAlias: Boolean(resolution.alias_saved),
    quantityDecision: String(resolution.quantity_decision ?? ""),
    priceDecision: String(resolution.price_decision ?? ""),
  };
}


function summaryValue(summary: Record<string, unknown>, key: string) {
  const value = summary[key];
  return value === undefined || value === null ? "0" : String(value);
}


function invoiceLineBadgeStatus(status: WarehouseVendorInvoice["lines"][number]["match_status"]): WarehouseVendorInvoice["status"] {
  if (status === "MATCHED" || status === "RESOLVED") return "MATCHED";
  if (status === "MANUAL_REVIEW") return "MANUAL_REVIEW";
  return "MISMATCH_FOUND";
}


function VendorPOStatusBadge({ status, workStatus }: { status: WarehouseVendorPOStatus; workStatus?: string | null }) {
  const effectiveStatus = workStatus === "LABELS_PENDING" ? "LABELS_PENDING" : status;
  const displayStatus = effectiveStatus === "DRAFT" ? "SENT" : effectiveStatus;
  const tone = {
    DRAFT: "border-blue-200 bg-blue-50 text-blue-700",
    SENT: "border-blue-200 bg-blue-50 text-blue-700",
    PARTIALLY_RECEIVED: "border-amber-200 bg-amber-50 text-amber-800",
    RECEIVED: "border-emerald-200 bg-emerald-50 text-emerald-700",
    LABELS_PENDING: "border-amber-200 bg-amber-50 text-amber-800",
    CANCELLED: "border-red-200 bg-red-50 text-red-700",
    CLOSED: "border-gray-200 bg-gray-100 text-gray-700",
  }[effectiveStatus] ?? "border-gray-200 bg-gray-100 text-gray-700";
  return (
    <span className={["rounded-full border px-2.5 py-1 text-xs font-extrabold", tone].join(" ")}>
      {displayStatus.replace(/_/g, " ")}
    </span>
  );
}


const WAREHOUSE_VENDOR_PO_STATUSES: WarehouseVendorPOStatus[] = [
  "SENT",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CANCELLED",
  "CLOSED",
];


function resolveProcurementTab(search: string): ProcurementTab {
  const tab = new URLSearchParams(search).get("procurementTab");
  if (tab === "orders") return "cart";
  if (tab === "cart") return "cart";
  return "catalogue";
}


function ProductCard({
  product,
  draftQuantities,
  setDraftQuantities,
  actionId,
  onAdd,
}: {
  product: WarehouseProcurementProduct;
  draftQuantities: DraftQuantityMap;
  setDraftQuantities: (updater: (current: DraftQuantityMap) => DraftQuantityMap) => void;
  actionId: string | null;
  onAdd: (
    product: WarehouseProcurementProduct,
    vendorPrice: WarehouseProcurementVendorPrice,
  ) => Promise<boolean | void>;
}) {
  const [addedVendorPriceId, setAddedVendorPriceId] = useState<string | null>(null);
  const imageUrl = resolveInventoryAssetUrl(product.image_url);
  const vendorPrices = useMemo(
    () =>
      [...product.active_vendor_prices].sort(
        (first, second) => Number(first.unit_price) - Number(second.unit_price),
      ),
    [product.active_vendor_prices],
  );
  const [selectedVendorPriceId, setSelectedVendorPriceId] = useState(
    () => vendorPrices[0]?.vendor_price_id ?? "",
  );
  const selectedVendorPriceIdSafe =
    vendorPrices.find((price) => price.vendor_price_id === selectedVendorPriceId)
      ?.vendor_price_id ?? vendorPrices[0]?.vendor_price_id;
  const lowestVendorPrice = vendorPrices[0];

  return (
    <article className="flex flex-col overflow-hidden rounded-[18px] border border-black/[0.08] bg-white shadow-sm transition hover:border-[#C0392B]/25 hover:shadow-md">
      <div className="flex h-40 w-full items-center justify-center overflow-hidden bg-gray-50 p-3 sm:h-44">
        {imageUrl ? (
          <img
            alt={product.display_name}
            className="max-h-full max-w-full object-contain"
            src={imageUrl}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-gray-400">
            <Package size={34} />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h4 className="line-clamp-2 text-[16px] font-extrabold leading-5 text-gray-950">
                {product.display_name}
              </h4>
              {product.product_name !== product.display_name ? (
                <p className="mt-1 truncate text-xs font-bold text-gray-500">
                  {product.product_name}
                </p>
              ) : null}
            </div>
            {lowestVendorPrice ? (
              <span className="shrink-0 rounded-full bg-[#FFF4E5] px-2.5 py-1 text-[11px] font-black text-[#8A4B08]">
                From {formatMoney(lowestVendorPrice.unit_price, lowestVendorPrice.currency)}
              </span>
            ) : null}
          </div>
          <span className="inline-flex rounded-full border border-black/[0.06] bg-gray-50 px-2.5 py-1 text-[11px] font-black uppercase tracking-[0.08em] text-gray-600">
            {product.pack_type} · {formatQuantity(product.quantity_per_pack)} {product.quantity_unit}
          </span>
          {product.aliases.length ? (
            <p className="truncate text-[11px] font-semibold text-gray-500">
              {product.aliases.slice(0, 2).join(", ")}
              {product.aliases.length > 3 ? (
                ` +${product.aliases.length - 2}`
              ) : null}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">
            Vendor Options
          </p>
          <div className="space-y-2">
            {vendorPrices.map((price) => (
              <div
                className={[
                  "rounded-xl border p-2.5 transition",
                  selectedVendorPriceIdSafe === price.vendor_price_id
                    ? "border-[#E8B96A] bg-[#FFF8EB]"
                    : "border-black/[0.06] bg-[#FAFAFA] hover:border-gray-200",
                ].join(" ")}
                key={price.vendor_price_id}
                onClick={() => setSelectedVendorPriceId(price.vendor_price_id)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-gray-950">
                      {price.vendor_name}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] font-bold text-gray-500">
                      {price.min_order_quantity ? `MOQ ${formatQuantity(price.min_order_quantity)}` : "MOQ not set"}
                      {" · "}
                      {price.lead_time_days ? `${price.lead_time_days} day lead` : "Lead time not set"}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-extrabold text-gray-950">
                    {formatMoney(price.unit_price, price.currency)}
                  </p>
                </div>
                <div className="mt-2 grid grid-cols-[72px_minmax(0,1fr)] gap-2">
                  <input
                    className="h-9 rounded-lg border border-gray-200 bg-white px-2 text-sm font-bold text-gray-800 outline-none focus:border-[#E8B96A]"
                    min={1}
                    type="number"
                    value={draftQuantities[price.vendor_price_id] ?? 1}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      setDraftQuantities((current) => ({
                        ...current,
                        [price.vendor_price_id]: Number.isFinite(value) ? value : 1,
                      }));
                    }}
                  />
                  <button
                    className={[
                      "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-extrabold text-white transition disabled:cursor-wait disabled:opacity-70",
                      addedVendorPriceId === price.vendor_price_id
                        ? "bg-[#27AE60] hover:bg-[#219653]"
                        : "bg-[#C0392B] hover:bg-[#C0392B]"
                    ].join(" ")}
                    disabled={actionId === price.vendor_price_id}
                    type="button"
                    onClick={async (event) => {
                      event.stopPropagation();
                      setSelectedVendorPriceId(price.vendor_price_id);
                      const success = await onAdd(product, price);
                      if (success) {
                        setAddedVendorPriceId(price.vendor_price_id);
                        setTimeout(() => setAddedVendorPriceId(null), 2000);
                      }
                    }}
                  >
                    {addedVendorPriceId === price.vendor_price_id ? (
                      <>
                        <Check size={14} />
                        Added
                      </>
                    ) : (
                      <>
                        <Plus size={14} />
                        Add
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}


function CartItemRow({
  item,
  edit,
  isLast,
  actionId,
  onAdjust,
  onRemove,
}: {
  item: WarehouseProcurementCartItem;
  edit: { quantity: number; notes: string };
  isLast: boolean;
  actionId: string | null;
  onAdjust: (item: WarehouseProcurementCartItem, nextQuantity: number) => Promise<void>;
  onRemove: (item: WarehouseProcurementCartItem) => Promise<void>;
}) {
  const isUpdating = actionId === item.id;
  return (
    <div className={["px-5 py-4", isLast ? "" : "border-b border-black/[0.05]"].join(" ")}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.42fr)] lg:items-center">
        <div className="min-w-0">
          <p className="truncate text-sm font-extrabold text-[#111827]">{item.display_name}</p>
          <p className="mt-1 text-xs font-semibold text-[#6B7280]">
            {formatQuantity(item.quantity_per_pack)} {item.quantity_unit} {item.pack_type} · {formatMoney(item.unit_price, item.currency)} per pack
          </p>
        </div>
        <div className="flex items-center justify-between gap-3 lg:justify-end">
          <div className="inline-flex items-center gap-2">
            <button
              aria-label={`Decrease ${item.display_name} quantity`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.12] bg-white text-lg font-bold leading-none text-[#111827] transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-45"
              disabled={isUpdating || edit.quantity <= 1}
              type="button"
              onClick={() => void onAdjust(item, edit.quantity - 1)}
            >
              -
            </button>
            <span className="min-w-10 text-center text-[15px] font-extrabold text-[#111827]">
              {edit.quantity}
            </span>
            <button
              aria-label={`Increase ${item.display_name} quantity`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.12] bg-white text-lg font-bold leading-none text-[#111827] transition hover:bg-gray-100 disabled:cursor-wait disabled:opacity-60"
              disabled={isUpdating}
              type="button"
              onClick={() => void onAdjust(item, edit.quantity + 1)}
            >
              +
            </button>
          </div>
          <p className="min-w-[70px] text-right text-sm font-extrabold text-[#111827] transition-colors">
            {formatMoney(item.line_total, item.currency)}
          </p>
          <button
            aria-label={`Remove ${item.display_name}`}
            className="ml-1 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-transparent text-gray-400 transition hover:text-[#C0392B] disabled:cursor-wait disabled:opacity-60"
            disabled={isUpdating}
            type="button"
            onClick={() => void onRemove(item)}
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}


function buildCartEditMap(cart: WarehouseProcurementCart): CartEditMap {
  const edits: CartEditMap = {};
  cart.vendor_groups.forEach((group) => {
    group.items.forEach((item) => {
      edits[item.id] = {
        quantity: item.quantity,
        notes: item.notes ?? "",
      };
    });
  });
  return edits;
}


const VENDOR_ACCENTS = ["#C0392B", "#2980B9", "#27AE60", "#F39C12", "#8E44AD"];


function vendorAccent(index: number) {
  return VENDOR_ACCENTS[index % VENDOR_ACCENTS.length];
}


function vendorInitials(name: string) {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  return initials || "V";
}


function colorWithAlpha(hexColor: string, alpha: number) {
  const normalized = hexColor.replace("#", "");
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}


function formatMoney(value: string | number, currency: string) {
  const amount = Number(value);
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: currency || "EUR",
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}


function formatLimit(value: string | null | undefined, unit: string) {
  if (value === null || value === undefined || String(value).trim() === "") {
    return "Not set";
  }
  return `${formatQuantity(value)} ${unit}`;
}


function formatQuantity(value: string | number) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return String(value);
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2).replace(/\.?0+$/, "");
}


function formatRegenerateNotice(result: RegenerateWarehouseProcurementCartResponse) {
  if (result.created_count === 0) {
    return "No warehouse products need reorder right now.";
  }
  const details = [
    result.skipped_limits_missing_count
      ? `${result.skipped_limits_missing_count} product${result.skipped_limits_missing_count === 1 ? "" : "s"} skipped because limits are missing.`
      : "",
    result.skipped_no_vendor_count
      ? `${result.skipped_no_vendor_count} product${result.skipped_no_vendor_count === 1 ? "" : "s"} skipped because no vendor price is configured.`
      : "",
  ].filter(Boolean);
  return [result.message, ...details].join(" ");
}


function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return formatBerlinDateTime(date);
}
