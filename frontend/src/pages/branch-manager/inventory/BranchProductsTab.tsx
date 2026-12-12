import { Check, Package, Plus, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  addItemToBranchProcurementCart,
  getBranchProcurementProducts,
} from "../../../services/inventoryService";
import type {
  BranchProcurementProduct,
  WarehouseProcurementVendorPrice,
} from "../../../types/inventory";


type DraftQuantityMap = Record<string, number>;


export default function BranchProductsTab({
  branchId,
  onCartCountChange,
}: {
  branchId: string;
  onCartCountChange?: (count: number) => void;
}) {
  const [products, setProducts] = useState<BranchProcurementProduct[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draftQuantities, setDraftQuantities] = useState<DraftQuantityMap>({});

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await getBranchProcurementProducts(branchId, search || undefined);
      setProducts(response.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load products.");
    } finally {
      setLoading(false);
    }
  }, [branchId, search]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void loadProducts();
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [loadProducts]);

  const handleAdd = async (
    product: BranchProcurementProduct,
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
      const response = await addItemToBranchProcurementCart(
        branchId,
        product.item_id,
        quantity,
        vendorPrice.vendor_price_id,
      );
      onCartCountChange?.(response.cart?.active_items_count ?? 0);
      setNotice(`${quantity}× ${product.item_name} added to cart.`);
      setTimeout(() => setNotice(null), 3000);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add product to cart.");
      return false;
    } finally {
      setActionId(null);
    }
  };

  return (
    <div className="space-y-4">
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

      <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-100 p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-lg font-extrabold text-gray-950">Product Catalogue</h3>
              <p className="mt-1 text-sm font-semibold text-gray-500">
                Browse products with vendor prices and add to your replenishment cart.
              </p>
            </div>
            <div className="relative md:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={17} />
              <input
                className="w-full rounded-xl border border-gray-200 bg-gray-50 py-2 pl-10 pr-3 text-sm font-semibold text-gray-800 outline-none transition focus:border-[#E8B96A] focus:bg-white"
                placeholder="Search products..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>
        </div>
        <div className="p-5">
          {loading ? (
            <div className="rounded-2xl border border-dashed border-gray-200 p-8 text-center text-sm font-bold text-gray-500">
              Loading products...
            </div>
          ) : products.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-200 p-8 text-center">
              <Package className="mx-auto text-gray-400" size={28} />
              <p className="mt-3 text-sm font-extrabold text-gray-900">No products available</p>
              <p className="mt-1 text-sm font-semibold text-gray-500">
                Add active vendor prices in Inventory Setup first.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {products.map((product) => (
                <ProductCard
                  actionId={actionId}
                  draftQuantities={draftQuantities}
                  key={product.item_id}
                  product={product}
                  setDraftQuantities={setDraftQuantities}
                  onAdd={handleAdd}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}


function ProductCard({
  product,
  draftQuantities,
  setDraftQuantities,
  actionId,
  onAdd,
}: {
  product: BranchProcurementProduct;
  draftQuantities: DraftQuantityMap;
  setDraftQuantities: (updater: (current: DraftQuantityMap) => DraftQuantityMap) => void;
  actionId: string | null;
  onAdd: (
    product: BranchProcurementProduct,
    vendorPrice: WarehouseProcurementVendorPrice,
  ) => Promise<boolean | void>;
}) {
  const [addedVendorPriceId, setAddedVendorPriceId] = useState<string | null>(null);
  const vendorPrices = useMemo(
    () =>
      [...product.active_vendor_prices].sort(
        (first, second) => Number(first.unit_price) - Number(second.unit_price),
      ),
    [product.active_vendor_prices],
  );
  const lowestVendorPrice = vendorPrices[0];

  return (
    <article className="flex flex-col overflow-hidden rounded-[18px] border border-black/[0.08] bg-white shadow-sm transition hover:border-[#C0392B]/25 hover:shadow-md">
      <div className="flex h-24 w-full items-center justify-center overflow-hidden bg-gray-50 p-3">
        <div className="flex h-full w-full items-center justify-center text-gray-400">
          <Package size={30} />
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h4 className="line-clamp-2 text-[16px] font-extrabold leading-5 text-gray-950">
                {product.item_name}
              </h4>
            </div>
            {lowestVendorPrice ? (
              <span className="shrink-0 rounded-full bg-[#FFF4E5] px-2.5 py-1 text-[11px] font-black text-[#8A4B08]">
                From {formatMoney(lowestVendorPrice.unit_price, lowestVendorPrice.currency)}
              </span>
            ) : null}
          </div>
          <span className="inline-flex rounded-full border border-black/[0.06] bg-gray-50 px-2.5 py-1 text-[11px] font-black uppercase tracking-[0.08em] text-gray-600">
            {product.pack_description} · {formatQuantity(product.pack_size)} {product.unit}
          </span>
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
                  lowestVendorPrice?.vendor_price_id === price.vendor_price_id
                    ? "border-[#E8B96A] bg-[#FFF8EB]"
                    : "border-black/[0.06] bg-[#FAFAFA]",
                ].join(" ")}
                key={price.vendor_price_id}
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
                {true ? (
                  <div className="mt-2 grid grid-cols-[72px_minmax(0,1fr)] gap-2">
                  <input
                    className="h-9 rounded-lg border border-gray-200 bg-white px-2 text-sm font-bold text-gray-800 outline-none focus:border-[#E8B96A]"
                    min={1}
                    type="number"
                    value={draftQuantities[price.vendor_price_id] ?? 1}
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
                        : "bg-[#C0392B] hover:bg-[#A93226]",
                    ].join(" ")}
                    disabled={actionId === price.vendor_price_id}
                    type="button"
                    onClick={async (event) => {
                      event.stopPropagation();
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
                ) : (
                  <p className="mt-2 text-[11px] font-bold text-gray-400">
                    Higher-price option
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}


function formatMoney(value: string | number, currency: string) {
  const amount = Number(value);
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: currency || "EUR",
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}


function formatQuantity(value: string | number) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return String(value);
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2).replace(/\.?0+$/, "");
}
