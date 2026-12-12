import { Package, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { getWarehouseProcurementProducts } from "../../services/inventoryService";
import type { WarehouseProcurementProduct } from "../../types/inventory";


export default function ProductCatalogPage() {
  const [products, setProducts] = useState<WarehouseProcurementProduct[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  async function loadProducts() {
    setIsLoading(true);
    setError("");
    try {
      const result = await getWarehouseProcurementProducts();
      setProducts(result.items);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Unable to load products.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadProducts();
  }, []);

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return products;
    return products.filter((p) =>
      [p.product_name, p.display_name, p.pack_type, ...p.aliases]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(query)),
    );
  }, [products, searchQuery]);

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-3xl font-extrabold tracking-tight text-[#111827]">
              Product Catalogue
            </h2>
            <span className="rounded-full border border-[#E8B96A]/30 bg-[#E8B96A]/10 px-3 py-1 text-xs font-extrabold text-[#3D0F0F]">
              {products.length} product{products.length === 1 ? "" : "s"}
            </span>
          </div>
          <p className="mt-2 text-sm font-medium text-[#6B7280]">
            Warehouse product catalogue — read-only view
          </p>
        </div>

        <label className="relative block sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280]"
            size={18}
          />
          <input
            className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 text-sm font-medium text-[#111827] shadow-sm outline-none transition placeholder:text-[#6B7280] focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
            placeholder="Search products..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </label>
      </section>

      {error ? (
        <section className="rounded-2xl border border-[#C0392B]/25 bg-[#C0392B]/10 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-extrabold text-[#C0392B]">Unable to load products</h3>
              <p className="mt-1 text-sm text-[#6B7280]">{error}</p>
            </div>
            <button
              className="inline-flex h-10 items-center justify-center rounded-xl bg-[#C0392B] px-4 text-sm font-bold text-white transition hover:bg-[#A93226]"
              type="button"
              onClick={() => { void loadProducts(); }}
            >
              Retry
            </button>
          </div>
        </section>
      ) : null}

      {isLoading ? (
        <LoadingGrid />
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          title={searchQuery ? "No products found" : "No products in catalogue"}
          description={
            searchQuery
              ? "Try a different search term."
              : "Products are managed by the admin team."
          }
          actionLabel={searchQuery ? "Clear Search" : undefined}
          onAction={searchQuery ? () => setSearchQuery("") : undefined}
        />
      ) : (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredProducts.map((product) => (
            <ProductCard key={product.warehouse_product_id} product={product} />
          ))}
        </section>
      )}
    </div>
  );
}


function ProductCard({ product }: { product: WarehouseProcurementProduct }) {
  const vendorCount = product.active_vendor_prices.length;

  return (
    <article className="rounded-[20px] border border-black/[0.06] bg-white p-5 shadow-[0_2px_8px_rgba(0,0,0,0.06)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(0,0,0,0.08)]">
      <div className="flex items-start gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8B96A]/15 text-[#3D0F0F]">
          <Package size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-extrabold text-[#111827]">
            {product.display_name}
          </h3>
          <p className="mt-0.5 truncate text-xs font-semibold text-[#6B7280]">
            {product.product_name}
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <div className="flex items-center justify-between rounded-xl bg-[#F8F9FA] px-3 py-2">
          <span className="text-xs font-bold uppercase tracking-wide text-[#6B7280]">
            Unit
          </span>
          <span className="text-sm font-extrabold text-[#111827]">
            {product.quantity_unit}
          </span>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-[#F8F9FA] px-3 py-2">
          <span className="text-xs font-bold uppercase tracking-wide text-[#6B7280]">
            Pack type
          </span>
          <span className="text-sm font-extrabold text-[#111827]">
            {product.pack_type}
          </span>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-[#F8F9FA] px-3 py-2">
          <span className="text-xs font-bold uppercase tracking-wide text-[#6B7280]">
            Qty / pack
          </span>
          <span className="text-sm font-extrabold text-[#111827]">
            {product.quantity_per_pack}
          </span>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-[#F8F9FA] px-3 py-2">
          <span className="text-xs font-bold uppercase tracking-wide text-[#6B7280]">
            Vendors
          </span>
          <span
            className={[
              "text-sm font-extrabold",
              vendorCount > 0 ? "text-[#1E874B]" : "text-[#6B7280]",
            ].join(" ")}
          >
            {vendorCount === 0 ? "None" : `${vendorCount} active`}
          </span>
        </div>
      </div>

      {product.aliases.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {product.aliases.map((alias) => (
            <span
              className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-[#6B7280]"
              key={alias}
            >
              {alias}
            </span>
          ))}
        </div>
      ) : null}
    </article>
  );
}


function LoadingGrid() {
  return (
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <article
          className="h-52 animate-pulse rounded-[20px] border border-gray-100 bg-white p-5 shadow-[0_2px_8px_rgba(0,0,0,0.06)]"
          key={i}
        >
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-gray-200" />
            <div className="flex-1">
              <div className="h-4 w-32 rounded bg-gray-200" />
              <div className="mt-2 h-3 w-24 rounded bg-gray-100" />
            </div>
          </div>
          <div className="mt-4 space-y-2">
            <div className="h-8 rounded-xl bg-gray-100" />
            <div className="h-8 rounded-xl bg-gray-100" />
          </div>
        </article>
      ))}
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
      <Package className="mx-auto text-[#C0392B]" size={38} />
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
