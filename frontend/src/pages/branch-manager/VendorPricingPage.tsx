import {
  DollarSign,
  Plus,
  Search,
  Tags,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import {
  createInventoryVendorProductPrice,
  getInventoryVendorProductPrices,
  getInventoryVendors,
  getWarehouseProcurementProducts,
} from "../../services/inventoryService";
import type {
  InventoryVendor,
  InventoryVendorProductPrice,
  InventoryVendorProductPriceInput,
  WarehouseProcurementProduct,
} from "../../types/inventory";


const EMPTY_FORM: InventoryVendorProductPriceInput = {
  warehouse_product_id: "",
  vendor_id: "",
  unit_price: "",
  currency: "AED",
  min_order_quantity: null,
  lead_time_days: null,
  effective_from: null,
  is_active: true,
  notes: null,
};


export default function VendorPricingPage() {
  const [prices, setPrices] = useState<InventoryVendorProductPrice[]>([]);
  const [vendors, setVendors] = useState<InventoryVendor[]>([]);
  const [products, setProducts] = useState<WarehouseProcurementProduct[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);

  async function loadAll() {
    setIsLoading(true);
    setError("");
    try {
      const [priceRes, vendorRes, productRes] = await Promise.all([
        getInventoryVendorProductPrices(),
        getInventoryVendors(),
        getWarehouseProcurementProducts(),
      ]);
      setPrices(priceRes.items);
      setVendors(vendorRes.items);
      setProducts(productRes.items);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Unable to load vendor prices.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  const filteredPrices = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return prices;
    return prices.filter((p) =>
      [p.product_name, p.display_name, p.vendor_name, p.currency]
        .some((val) => val.toLowerCase().includes(query)),
    );
  }, [prices, searchQuery]);

  async function handleSave(input: InventoryVendorProductPriceInput) {
    await createInventoryVendorProductPrice(input);
    setIsModalOpen(false);
    await loadAll();
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-3xl font-extrabold tracking-tight text-[#111827]">
              Vendor Pricing
            </h2>
            <span className="rounded-full border border-[#E8B96A]/30 bg-[#E8B96A]/10 px-3 py-1 text-xs font-extrabold text-[#3D0F0F]">
              {prices.length} price{prices.length === 1 ? "" : "s"}
            </span>
          </div>
          <p className="mt-2 text-sm font-medium text-[#6B7280]">
            Set vendor prices for warehouse products
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative block sm:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280]"
              size={18}
            />
            <input
              className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 text-sm font-medium text-[#111827] shadow-sm outline-none transition placeholder:text-[#6B7280] focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
              placeholder="Search prices..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </label>
          <button
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#A93226]"
            type="button"
            onClick={() => setIsModalOpen(true)}
          >
            <Plus size={18} />
            Add Price
          </button>
        </div>
      </section>

      {error ? (
        <section className="rounded-2xl border border-[#C0392B]/25 bg-[#C0392B]/10 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-extrabold text-[#C0392B]">Unable to load prices</h3>
              <p className="mt-1 text-sm text-[#6B7280]">{error}</p>
            </div>
            <button
              className="inline-flex h-10 items-center justify-center rounded-xl bg-[#C0392B] px-4 text-sm font-bold text-white transition hover:bg-[#A93226]"
              type="button"
              onClick={() => { void loadAll(); }}
            >
              Retry
            </button>
          </div>
        </section>
      ) : null}

      {isLoading ? (
        <LoadingList />
      ) : filteredPrices.length === 0 ? (
        <EmptyState
          title={searchQuery ? "No prices found" : "No vendor prices yet"}
          description={
            searchQuery
              ? "Try a different search term."
              : "Add a vendor price to start direct procurement."
          }
          actionLabel={searchQuery ? "Clear Search" : undefined}
          onAction={searchQuery ? () => setSearchQuery("") : undefined}
        />
      ) : (
        <section className="overflow-hidden rounded-[20px] border border-black/[0.06] bg-white shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="px-5 py-4 text-left text-xs font-extrabold uppercase tracking-wide text-[#6B7280]">
                    Product
                  </th>
                  <th className="px-5 py-4 text-left text-xs font-extrabold uppercase tracking-wide text-[#6B7280]">
                    Vendor
                  </th>
                  <th className="px-5 py-4 text-right text-xs font-extrabold uppercase tracking-wide text-[#6B7280]">
                    Price / Unit
                  </th>
                  <th className="px-5 py-4 text-center text-xs font-extrabold uppercase tracking-wide text-[#6B7280]">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filteredPrices.map((price) => (
                  <PriceRow key={price.id} price={price} />
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {isModalOpen ? (
        <AddPriceModal
          vendors={vendors}
          products={products}
          onClose={() => setIsModalOpen(false)}
          onSave={handleSave}
        />
      ) : null}
    </div>
  );
}


function PriceRow({ price }: { price: InventoryVendorProductPrice }) {
  return (
    <tr className="transition hover:bg-[#F8F9FA]">
      <td className="px-5 py-4">
        <p className="font-extrabold text-[#111827]">{price.display_name}</p>
        <p className="mt-0.5 text-xs text-[#6B7280]">{price.product_name}</p>
      </td>
      <td className="px-5 py-4">
        <p className="font-semibold text-[#111827]">{price.vendor_name}</p>
      </td>
      <td className="px-5 py-4 text-right">
        <p className="font-extrabold text-[#111827]">
          {price.currency} {Number(price.unit_price).toFixed(2)}
        </p>
      </td>
      <td className="px-5 py-4 text-center">
        <span
          className={[
            "inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold ring-1",
            price.is_active
              ? "bg-[#27AE60]/10 text-[#1E874B] ring-[#27AE60]/20"
              : "bg-gray-100 text-[#6B7280] ring-gray-200",
          ].join(" ")}
        >
          {price.is_active ? "Active" : "Inactive"}
        </span>
      </td>
    </tr>
  );
}


function AddPriceModal({
  vendors,
  products,
  onClose,
  onSave,
}: {
  vendors: InventoryVendor[];
  products: WarehouseProcurementProduct[];
  onClose: () => void;
  onSave: (input: InventoryVendorProductPriceInput) => Promise<void>;
}) {
  const [form, setForm] = useState<InventoryVendorProductPriceInput>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.vendor_id) { setError("Please select a vendor."); return; }
    if (!form.warehouse_product_id) { setError("Please select a product."); return; }
    if (!form.unit_price || Number(form.unit_price) <= 0) {
      setError("Please enter a valid price.");
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      await onSave(form);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Failed to save price.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  function setField<K extends keyof InventoryVendorProductPriceInput>(
    key: K,
    value: InventoryVendorProductPriceInput[K],
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const activeVendors = vendors.filter((v) => v.is_active);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        aria-label="Close backdrop"
        className="absolute inset-0 bg-black/50"
        type="button"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-lg rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-[#111827]">Add Vendor Price</h2>
          <button
            aria-label="Close"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 text-[#6B7280] hover:bg-gray-50"
            type="button"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <form className="space-y-4" onSubmit={(e) => { void handleSubmit(e); }}>
          <FormField label="Vendor *">
            <select
              className={selectCls}
              value={form.vendor_id}
              onChange={(e) => setField("vendor_id", e.target.value)}
            >
              <option value="">Select vendor…</option>
              {activeVendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.vendor_name}
                </option>
              ))}
            </select>
          </FormField>

          <FormField label="Product *">
            <select
              className={selectCls}
              value={form.warehouse_product_id}
              onChange={(e) => setField("warehouse_product_id", e.target.value)}
            >
              <option value="">Select product…</option>
              {products.map((p) => (
                <option key={p.warehouse_product_id} value={p.warehouse_product_id}>
                  {p.display_name}
                </option>
              ))}
            </select>
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Price per Unit *">
              <input
                className={inputCls}
                min="0"
                placeholder="0.00"
                step="0.01"
                type="number"
                value={form.unit_price}
                onChange={(e) => setField("unit_price", e.target.value)}
              />
            </FormField>
            <FormField label="Currency">
              <select
                className={selectCls}
                value={form.currency}
                onChange={(e) => setField("currency", e.target.value)}
              >
                <option value="AED">AED</option>
                <option value="EUR">EUR</option>
                <option value="USD">USD</option>
                <option value="GBP">GBP</option>
                <option value="SAR">SAR</option>
              </select>
            </FormField>
          </div>

          <label className="flex cursor-pointer items-center gap-3">
            <input
              checked={form.is_active}
              className="h-4 w-4 accent-[#C0392B]"
              type="checkbox"
              onChange={(e) => setField("is_active", e.target.checked)}
            />
            <span className="text-sm font-semibold text-[#111827]">Active price</span>
          </label>

          {error ? (
            <p className="rounded-lg bg-[#C0392B]/10 px-4 py-2.5 text-sm font-semibold text-[#C0392B]">
              {error}
            </p>
          ) : null}

          <div className="flex gap-3 pt-1">
            <button
              className="h-11 flex-1 rounded-xl border border-gray-200 text-sm font-extrabold text-[#6B7280] transition hover:bg-gray-50"
              disabled={isSaving}
              type="button"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className="h-11 flex-1 rounded-xl bg-[#C0392B] text-sm font-extrabold text-white transition hover:bg-[#A93226] disabled:opacity-60"
              disabled={isSaving}
              type="submit"
            >
              {isSaving ? "Saving…" : "Add Price"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-extrabold uppercase tracking-wide text-[#6B7280]">
        {label}
      </label>
      {children}
    </div>
  );
}


function LoadingList() {
  return (
    <section className="overflow-hidden rounded-[20px] border border-gray-100 bg-white shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
      <div className="space-y-0 divide-y divide-gray-50">
        {[0, 1, 2, 3, 4].map((i) => (
          <div className="flex animate-pulse items-center gap-4 px-5 py-4" key={i}>
            <div className="flex-1">
              <div className="h-4 w-36 rounded bg-gray-200" />
              <div className="mt-2 h-3 w-24 rounded bg-gray-100" />
            </div>
            <div className="h-4 w-28 rounded bg-gray-100" />
            <div className="h-4 w-20 rounded bg-gray-100" />
          </div>
        ))}
      </div>
    </section>
  );
}


function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <section className="rounded-[20px] border border-dashed border-gray-200 bg-white px-6 py-12 text-center shadow-sm">
      <Tags className="mx-auto text-[#C0392B]" size={38} />
      <h3 className="mt-4 text-lg font-extrabold text-[#111827]">{title}</h3>
      <p className="mt-2 text-sm text-[#6B7280]">{description}</p>
      {actionLabel && onAction ? (
        <button
          className="mt-5 inline-flex h-10 items-center justify-center rounded-xl border border-[#C0392B]/25 px-4 text-sm font-extrabold text-[#C0392B] transition hover:bg-[#C0392B]/[0.04]"
          type="button"
          onClick={onAction}
        >
          {actionLabel}
        </button>
      ) : null}
    </section>
  );
}


const inputCls =
  "h-11 w-full rounded-xl border border-gray-200 bg-[#F8F9FA] px-3 text-sm font-medium text-[#111827] outline-none transition placeholder:text-[#9CA3AF] focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25";

const selectCls =
  "h-11 w-full rounded-xl border border-gray-200 bg-[#F8F9FA] px-3 text-sm font-medium text-[#111827] outline-none transition focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25";
