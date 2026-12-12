import {
  Coins,
  Edit3,
  ImageIcon,
  Package,
  Plus,
  Search,
  Store,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import {
  createInventoryVendor,
  createInventoryVendorProductPrice,
  createWarehouseSetupProduct,
  getLinkableBranchInventoryItems,
  getInventoryVendorProductPrices,
  getInventoryVendorPriceHistory,
  getInventoryVendors,
  getWarehouseProductAliases,
  getWarehouseSetupProducts,
  InventoryRequestError,
  linkWarehouseProductToBranchProduct,
  removeWarehouseSetupProductImage,
  resolveInventoryAssetUrl,
  updateInventoryVendor,
  updateInventoryVendorProductPrice,
  updateWarehouseSetupProduct,
  uploadWarehouseSetupProductImage,
} from "../../services/inventoryService";
import type {
  InventoryUnit,
  InventoryVendor,
  InventoryVendorInput,
  InventoryVendorProductPrice,
  InventoryVendorProductPriceInput,
  InventoryVendorPriceHistory,
  LinkableBranchInventoryItem,
  WarehouseProductAlias,
  WarehouseSetupProduct,
  WarehouseSetupProductInput,
} from "../../types/inventory";


type SetupTab = "products" | "vendors" | "prices" | "history";
type StatusFilter = "ALL" | "ACTIVE" | "INACTIVE";
type ProductSubmitPayload = {
  product: WarehouseSetupProductInput;
  imageFile: File | null;
  removeImage: boolean;
};

const UNIT_OPTIONS: InventoryUnit[] = [
  "KG",
  "L",
  "G",
  "ML",
  "UNITS",
  "PIECES",
  "TINS",
  "BOXES",
  "BAGS",
];

const EMPTY_PRODUCT_FORM: WarehouseSetupProductInput = {
  product_name: "",
  display_name: "",
  pack_type: "Bag",
  quantity_per_pack: "",
  quantity_unit: "KG",
  category: "",
  image_url: "",
  min_stock: "",
  reorder_point: "",
  max_stock: "",
  is_active: true,
  create_in_branch_inventory: false,
};

const EMPTY_VENDOR_FORM: InventoryVendorInput = {
  vendor_name: "",
  contact_person: "",
  phone: "",
  email: "",
  address: "",
  tax_number: "",
  is_active: true,
  notes: "",
};

const EMPTY_PRICE_FORM: InventoryVendorProductPriceInput = {
  warehouse_product_id: "",
  vendor_id: "",
  unit_price: "",
  currency: "EUR",
  min_order_quantity: "",
  lead_time_days: null,
  effective_from: "",
  is_active: true,
  notes: "",
};

export default function WarehouseInventorySetup({
  branchMode = false,
  initialTab = "products",
}: {
  branchMode?: boolean;
  initialTab?: SetupTab;
}) {
  const [activeTab, setActiveTab] = useState<SetupTab>(initialTab);
  const [products, setProducts] = useState<WarehouseSetupProduct[]>([]);
  const [vendors, setVendors] = useState<InventoryVendor[]>([]);
  const [prices, setPrices] = useState<InventoryVendorProductPrice[]>([]);
  const [aliases, setAliases] = useState<WarehouseProductAlias[]>([]);
  const [priceHistory, setPriceHistory] = useState<InventoryVendorPriceHistory[]>([]);
  const [productSummary, setProductSummary] = useState({ total: 0, active: 0, inactive: 0 });
  const [vendorSummary, setVendorSummary] = useState({ total: 0, active: 0, inactive: 0 });
  const [priceSummary, setPriceSummary] = useState({ total: 0, active: 0, inactive: 0 });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [productModal, setProductModal] = useState<WarehouseSetupProduct | "new" | null>(null);
  const [linkProductModal, setLinkProductModal] = useState<WarehouseSetupProduct | null>(null);
  const [vendorModal, setVendorModal] = useState<InventoryVendor | "new" | null>(null);
  const [priceModal, setPriceModal] = useState<InventoryVendorProductPrice | "new" | null>(null);

  useEffect(() => {
    void loadSetupData();
  }, []);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  async function loadSetupData() {
    setIsLoading(true);
    setError("");
    const [
      productResult,
      vendorResult,
      priceResult,
      aliasResult,
      historyResult,
    ] = await Promise.allSettled([
      getWarehouseSetupProducts(),
      getInventoryVendors(),
      getInventoryVendorProductPrices(),
      getWarehouseProductAliases(),
      getInventoryVendorPriceHistory(),
    ]);
    const loadErrors: string[] = [];

    if (productResult.status === "fulfilled") {
      const productResponse = productResult.value;
      setProducts(productResponse.items);
      setProductSummary({
        total: productResponse.total,
        active: productResponse.active_count,
        inactive: productResponse.inactive_count,
      });
    } else {
      loadErrors.push(formatSetupLoadError("Products", productResult.reason));
    }

    if (vendorResult.status === "fulfilled") {
      const vendorResponse = vendorResult.value;
      setVendors(vendorResponse.items);
      setVendorSummary({
        total: vendorResponse.total,
        active: vendorResponse.active_count,
        inactive: vendorResponse.inactive_count,
      });
    } else {
      loadErrors.push(formatSetupLoadError("Vendors", vendorResult.reason));
    }

    if (priceResult.status === "fulfilled") {
      const priceResponse = priceResult.value;
      setPrices(priceResponse.items);
      setPriceSummary({
        total: priceResponse.total,
        active: priceResponse.active_count,
        inactive: priceResponse.inactive_count,
      });
    } else {
      loadErrors.push(formatSetupLoadError("Vendor Prices", priceResult.reason));
    }

    if (aliasResult.status === "fulfilled") {
      const aliasResponse = aliasResult.value;
      setAliases(aliasResponse.items);
    } else {
      loadErrors.push(formatSetupLoadError("Product Aliases", aliasResult.reason));
    }

    if (historyResult.status === "fulfilled") {
      const historyResponse = historyResult.value;
      setPriceHistory(historyResponse.items);
    } else {
      loadErrors.push(formatSetupLoadError("Price History", historyResult.reason));
    }

    if (loadErrors.length > 0) {
      setError(`Some warehouse setup data could not load: ${loadErrors.join(" | ")}`);
    }
    setIsLoading(false);
  }

  const productAliasesByProduct = useMemo(() => {
    const nextMap = new Map<string, string[]>();
    for (const alias of aliases) {
      if (!alias.is_active) continue;
      nextMap.set(alias.product_id, [...(nextMap.get(alias.product_id) ?? []), alias.alias_name]);
    }
    return nextMap;
  }, [aliases]);

  const visibleProducts = useMemo(
    () => filterBySearchAndStatus(
      products,
      search,
      statusFilter,
      (product) =>
        `${product.product_name} ${product.display_name} ${product.category ?? ""} ${
          productAliasesByProduct.get(product.id)?.join(" ") ?? ""
        }`,
    ),
    [productAliasesByProduct, products, search, statusFilter],
  );
  const visibleVendors = useMemo(
    () => filterBySearchAndStatus(
      vendors,
      search,
      statusFilter,
      (vendor) =>
        `${vendor.vendor_name} ${vendor.contact_person ?? ""} ${vendor.email ?? ""} ${vendor.phone ?? ""}`,
    ),
    [vendors, search, statusFilter],
  );
  const visiblePrices = useMemo(
    () => filterBySearchAndStatus(
      prices,
      search,
      statusFilter,
      (price) => `${price.product_name} ${price.display_name} ${price.vendor_name}`,
    ),
    [prices, search, statusFilter],
  );
  const visibleHistory = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    if (!normalized) return priceHistory;
    return priceHistory.filter((item) =>
      `${item.product_name} ${item.display_name} ${item.vendor_name} ${item.source}`
        .toLowerCase()
        .includes(normalized),
    );
  }, [priceHistory, search]);

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border border-gray-200 bg-white p-2 shadow-sm">
        <div className="grid gap-2 md:grid-cols-4">
          <SetupTabButton
            active={activeTab === "products"}
            icon={<Package size={17} />}
            label="Products"
            onClick={() => setActiveTab("products")}
          />
          <SetupTabButton
            active={activeTab === "vendors"}
            icon={<Store size={17} />}
            label="Vendors"
            onClick={() => setActiveTab("vendors")}
          />
          <SetupTabButton
            active={activeTab === "prices"}
            icon={<Coins size={17} />}
            label="Vendor Prices"
            onClick={() => setActiveTab("prices")}
          />
          <SetupTabButton
            active={activeTab === "history"}
            icon={<Coins size={17} />}
            label="Price History"
            onClick={() => setActiveTab("history")}
          />
        </div>
      </div>

      {error ? <Message tone="error">{error}</Message> : null}
      {success ? <Message tone="success">{success}</Message> : null}

      <Toolbar
        activeTab={activeTab}
        search={search}
        statusFilter={statusFilter}
        onAdd={() => {
          if (activeTab === "products") setProductModal("new");
          if (activeTab === "vendors") setVendorModal("new");
          if (activeTab === "prices") setPriceModal("new");
        }}
        onRefresh={() => void loadSetupData()}
        onSearch={setSearch}
        onStatusChange={setStatusFilter}
      />

      {activeTab === "products" ? (
        <ProductsPane
          branchMode={branchMode}
          isLoading={isLoading}
          products={visibleProducts}
          productAliasesByProduct={productAliasesByProduct}
          summary={productSummary}
          onEdit={setProductModal}
          onLinkBranchProduct={setLinkProductModal}
          onManagePrices={(product) => {
            setSearch(product.display_name);
            setActiveTab("prices");
          }}
        />
      ) : activeTab === "vendors" ? (
        <VendorsPane
          isLoading={isLoading}
          summary={vendorSummary}
          vendors={visibleVendors}
          onEdit={setVendorModal}
          onManagePrices={(vendor) => {
            setSearch(vendor.vendor_name);
            setActiveTab("prices");
          }}
        />
      ) : activeTab === "prices" ? (
        <VendorPricesPane
          branchMode={branchMode}
          isLoading={isLoading}
          prices={visiblePrices}
          summary={priceSummary}
          onEdit={setPriceModal}
        />
      ) : (
        <PriceHistoryPane
          history={visibleHistory}
          isLoading={isLoading}
        />
      )}

      {productModal ? (
        <ProductModal
          branchMode={branchMode}
          aliases={
            productModal === "new"
              ? []
              : productAliasesByProduct.get(productModal.id) ?? []
          }
          product={productModal === "new" ? null : productModal}
          onClose={() => setProductModal(null)}
          onSaved={(message) => {
            setSuccess(message);
            setProductModal(null);
            void loadSetupData();
          }}
          onSubmit={async (payload, product) => {
            const productInput = branchMode
              ? { ...payload.product, create_in_branch_inventory: true }
              : payload.product;
            let savedProduct: WarehouseSetupProduct;
            if (product) {
              savedProduct = await updateWarehouseSetupProduct(product.id, productInput);
            } else {
              savedProduct = await createWarehouseSetupProduct(productInput);
            }
            if (payload.removeImage && !payload.imageFile) {
              savedProduct = await removeWarehouseSetupProductImage(savedProduct.id);
            }
            if (payload.imageFile) {
              await uploadWarehouseSetupProductImage(savedProduct.id, payload.imageFile);
            }
          }}
        />
      ) : null}

      {!branchMode && linkProductModal ? (
        <LinkBranchProductModal
          product={linkProductModal}
          onClose={() => setLinkProductModal(null)}
          onSaved={(message) => {
            setSuccess(message);
            setLinkProductModal(null);
            void loadSetupData();
          }}
        />
      ) : null}

      {vendorModal ? (
        <VendorModal
          vendor={vendorModal === "new" ? null : vendorModal}
          onClose={() => setVendorModal(null)}
          onSaved={(message) => {
            setSuccess(message);
            setVendorModal(null);
            void loadSetupData();
          }}
          onSubmit={async (payload, vendor) => {
            if (vendor) {
              await updateInventoryVendor(vendor.id, payload);
            } else {
              await createInventoryVendor(payload);
            }
          }}
        />
      ) : null}

      {priceModal ? (
        <VendorPriceModal
          branchMode={branchMode}
          price={priceModal === "new" ? null : priceModal}
          products={products}
          vendors={vendors}
          onClose={() => setPriceModal(null)}
          onSaved={(message) => {
            setSuccess(message);
            setPriceModal(null);
            void loadSetupData();
          }}
          onSubmit={async (payload, price) => {
            if (price) {
              await updateInventoryVendorProductPrice(price.id, payload);
            } else {
              await createInventoryVendorProductPrice(payload);
            }
          }}
        />
      ) : null}

    </section>
  );
}


function ProductsPane({
  branchMode,
  isLoading,
  onEdit,
  onLinkBranchProduct,
  onManagePrices,
  productAliasesByProduct,
  products,
  summary,
}: {
  branchMode: boolean;
  isLoading: boolean;
  onEdit: (product: WarehouseSetupProduct) => void;
  onLinkBranchProduct: (product: WarehouseSetupProduct) => void;
  onManagePrices: (product: WarehouseSetupProduct) => void;
  productAliasesByProduct: Map<string, string[]>;
  products: WarehouseSetupProduct[];
  summary: { total: number; active: number; inactive: number };
}) {
  const productsWithVendors = products.filter((product) => product.linked_vendors_count > 0).length;
  const limitsConfigured = products.filter((product) => product.limits_configured).length;
  const limitsMissing = products.length - limitsConfigured;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-5">
        <SummaryCard icon={<Package size={18} />} label="Total Products" value={summary.total} />
        <SummaryCard icon={<Package size={18} />} label="Active Products" value={summary.active} tone="green" />
        <SummaryCard icon={<Store size={18} />} label="Products with Vendors" value={productsWithVendors} tone="amber" />
        <SummaryCard icon={<Package size={18} />} label="Limits Configured" value={limitsConfigured} tone="green" />
        <SummaryCard icon={<Package size={18} />} label="Limits Missing" value={limitsMissing} tone="amber" />
      </div>
      <DataTable
        columns={branchMode
          ? ["Product", "Pack Setup", "Stock Limits", "Category", "Links", "Lowest Price", "Status", "Actions"]
          : ["Product", "Pack Setup", "Stock Limits", "Category", "Branch Link", "Links", "Lowest Price", "Status", "Actions"]}
        emptyLabel={branchMode ? "No branch products found." : "No warehouse products found."}
        isLoading={isLoading}
      >
        {products.map((product) => (
          <tr className="transition hover:bg-gray-50/70" key={product.id}>
            <Cell>
              <div className="flex items-start gap-3">
                <ProductThumbnail imageUrl={product.image_url} />
                <div className="min-w-0">
                  <p className="font-black text-gray-950">{product.display_name}</p>
                  <p className="mt-1 text-xs font-semibold text-gray-500">
                    {product.product_name} · Updated {formatDate(product.updated_at)}
                  </p>
                  {(productAliasesByProduct.get(product.id)?.length ?? 0) > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(productAliasesByProduct.get(product.id) ?? []).slice(0, 3).map((alias) => (
                        <span
                          className="rounded-full bg-[#FFF4E5] px-2 py-0.5 text-[11px] font-black text-[#8A4B08]"
                          key={alias}
                        >
                          {alias}
                        </span>
                      ))}
                      {(productAliasesByProduct.get(product.id)?.length ?? 0) > 3 ? (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-black text-gray-600">
                          +{(productAliasesByProduct.get(product.id)?.length ?? 0) - 3}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            </Cell>
            <Cell>{product.pack_type} · {formatNumber(product.quantity_per_pack)} {product.quantity_unit}</Cell>
            <Cell>
              <WarehouseLimitValue product={product} />
            </Cell>
            <Cell>
              {product.category || "Not set"}
            </Cell>
            {!branchMode ? (
              <Cell>
                <BranchLinkBadge product={product} />
              </Cell>
            ) : null}
            <Cell>{product.linked_vendors_count} vendors · {product.aliases_count} aliases</Cell>
            <Cell>
              {product.lowest_vendor_price
                ? `${product.lowest_vendor_currency ?? "EUR"} ${formatNumber(product.lowest_vendor_price)}`
                : "Not set"}
            </Cell>
            <Cell><StatusBadge active={product.is_active} /></Cell>
            <Cell>
              <div className="flex flex-wrap gap-2">
                <ActionButton onClick={() => onEdit(product)}>Edit</ActionButton>
                {!branchMode ? (
                  <ActionButton onClick={() => onLinkBranchProduct(product)}>
                    {product.is_branch_linked ? "Change Link" : "Link Branch Product"}
                  </ActionButton>
                ) : null}
                <ActionButton onClick={() => onManagePrices(product)}>Manage Prices</ActionButton>
              </div>
            </Cell>
          </tr>
        ))}
      </DataTable>
    </div>
  );
}


function VendorsPane({
  isLoading,
  onEdit,
  onManagePrices,
  summary,
  vendors,
}: {
  isLoading: boolean;
  onEdit: (vendor: InventoryVendor) => void;
  onManagePrices: (vendor: InventoryVendor) => void;
  summary: { total: number; active: number; inactive: number };
  vendors: InventoryVendor[];
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <SummaryCard icon={<Store size={18} />} label="Total Vendors" value={summary.total} />
        <SummaryCard icon={<Store size={18} />} label="Active Vendors" value={summary.active} tone="green" />
        <SummaryCard icon={<Store size={18} />} label="Inactive Vendors" value={summary.inactive} />
      </div>
      <DataTable
        columns={["Vendor", "Contact", "Email / Phone", "Linked Products", "Status", "Actions"]}
        emptyLabel="No vendors found."
        isLoading={isLoading}
      >
        {vendors.map((vendor) => (
          <tr className="transition hover:bg-gray-50/70" key={vendor.id}>
            <Cell>
              <p className="font-black text-gray-950">{vendor.vendor_name}</p>
              <p className="mt-1 text-xs font-semibold text-gray-500">
                {vendor.tax_number ? `Tax/VAT: ${vendor.tax_number}` : "No tax number"}
              </p>
            </Cell>
            <Cell>{vendor.contact_person || "Not set"}</Cell>
            <Cell>
              <p>{vendor.email || "No email"}</p>
              <p className="mt-1 text-xs text-gray-500">{vendor.phone || "No phone"}</p>
            </Cell>
            <Cell>{vendor.linked_products_count}</Cell>
            <Cell><StatusBadge active={vendor.is_active} /></Cell>
            <Cell>
              <div className="flex flex-wrap gap-2">
                <ActionButton onClick={() => onEdit(vendor)}>Edit</ActionButton>
                <ActionButton onClick={() => onManagePrices(vendor)}>Manage Prices</ActionButton>
              </div>
            </Cell>
          </tr>
        ))}
      </DataTable>
    </div>
  );
}


function VendorPricesPane({
  branchMode,
  isLoading,
  onEdit,
  prices,
  summary,
}: {
  branchMode: boolean;
  isLoading: boolean;
  onEdit: (price: InventoryVendorProductPrice) => void;
  prices: InventoryVendorProductPrice[];
  summary: { total: number; active: number; inactive: number };
}) {
  const productsCovered = new Set(prices.filter((price) => price.is_active).map((price) => price.warehouse_product_id)).size;
  const vendorsLinked = new Set(prices.filter((price) => price.is_active).map((price) => price.vendor_id)).size;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <SummaryCard icon={<Coins size={18} />} label="Active Prices" value={summary.active} tone="green" />
        <SummaryCard icon={<Package size={18} />} label="Products Covered" value={productsCovered} />
        <SummaryCard icon={<Store size={18} />} label="Vendors Linked" value={vendorsLinked} tone="amber" />
      </div>
      <DataTable
        columns={branchMode
          ? ["Product", "Vendor", "Unit Price", "MOQ", "Active", "Last Updated", "Actions"]
          : ["Product", "Vendor", "Unit Price", "MOQ", "Lead Time", "Active", "Last Updated", "Actions"]}
        emptyLabel="No vendor prices found."
        isLoading={isLoading}
      >
        {prices.map((price) => (
          <tr className="transition hover:bg-gray-50/70" key={price.id}>
            <Cell>
              <p className="font-black text-gray-950">{price.display_name}</p>
              <p className="mt-1 text-xs font-semibold text-gray-500">{price.product_name}</p>
            </Cell>
            <Cell>{price.vendor_name}</Cell>
            <Cell>{price.currency} {formatNumber(price.unit_price)}</Cell>
            <Cell>{price.min_order_quantity ? formatNumber(price.min_order_quantity) : "Not set"}</Cell>
            {!branchMode ? (
              <Cell>{price.lead_time_days !== null && price.lead_time_days !== undefined ? `${price.lead_time_days} days` : "Not set"}</Cell>
            ) : null}
            <Cell><StatusBadge active={price.is_active} /></Cell>
            <Cell>{formatDate(price.updated_at)}</Cell>
            <Cell><ActionButton onClick={() => onEdit(price)}>Edit</ActionButton></Cell>
          </tr>
        ))}
      </DataTable>
    </div>
  );
}


function ProductThumbnail({ imageUrl }: { imageUrl?: string | null }) {
  const resolvedUrl = resolveInventoryAssetUrl(imageUrl);
  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
      {resolvedUrl ? (
        <img
          alt=""
          className="h-full w-full object-cover"
          src={resolvedUrl}
        />
      ) : (
        <ImageIcon className="text-gray-400" size={19} />
      )}
    </div>
  );
}


function BranchLinkBadge({ product }: { product: WarehouseSetupProduct }) {
  if (product.is_branch_linked) {
    return (
      <div>
        <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-black text-emerald-700">
          Branch linked
        </span>
        <p className="mt-1 text-xs font-semibold text-gray-500">
          {product.branch_inventory_item_name ?? "Branch product"}
          {product.branch_inventory_item_code ? ` · ${product.branch_inventory_item_code}` : ""}
        </p>
      </div>
    );
  }
  return (
    <div>
      <span className="inline-flex rounded-full bg-gray-100 px-2.5 py-1 text-xs font-black text-gray-600">
        Warehouse only
      </span>
      <p className="mt-1 text-xs font-semibold text-gray-500">
        {product.product_code ? `Code ${product.product_code}` : "No branch product linked"}
      </p>
    </div>
  );
}


function WarehouseLimitValue({ product }: { product: WarehouseSetupProduct }) {
  if (!product.limits_configured) {
    return <span className="text-sm font-semibold text-gray-500">Not set</span>;
  }
  return (
    <div className="space-y-1 text-sm font-semibold text-gray-700">
      <p>Min {formatQuantityWithUnit(product.min_stock, product.quantity_unit)}</p>
      <p>Reorder {formatQuantityWithUnit(product.reorder_point, product.quantity_unit)}</p>
      <p>Max {formatQuantityWithUnit(product.max_stock, product.quantity_unit)}</p>
    </div>
  );
}


function PriceHistoryPane({
  history,
  isLoading,
}: {
  history: InventoryVendorPriceHistory[];
  isLoading: boolean;
}) {
  return (
    <DataTable
      columns={["Product", "Vendor", "Old Price", "New Price", "Source", "Changed By", "Changed At"]}
      emptyLabel="No price history recorded yet."
      isLoading={isLoading}
    >
      {history.map((item) => (
        <tr className="transition hover:bg-gray-50/70" key={item.id}>
          <Cell>
            <p className="font-black text-gray-950">{item.display_name}</p>
            <p className="mt-1 text-xs font-semibold text-gray-500">{item.product_name}</p>
          </Cell>
          <Cell>{item.vendor_name}</Cell>
          <Cell>{item.old_price ? `${item.currency} ${formatNumber(item.old_price)}` : "New price"}</Cell>
          <Cell>{item.currency} {formatNumber(item.new_price)}</Cell>
          <Cell>{item.source.replace(/_/g, " ")}</Cell>
          <Cell>{item.changed_by_name || "System"}</Cell>
          <Cell>{formatDate(item.changed_at)}</Cell>
        </tr>
      ))}
    </DataTable>
  );
}


function Toolbar({
  activeTab,
  onAdd,
  onRefresh,
  onSearch,
  onStatusChange,
  search,
  statusFilter,
}: {
  activeTab: SetupTab;
  onAdd: () => void;
  onRefresh: () => void;
  onSearch: (value: string) => void;
  onStatusChange: (value: StatusFilter) => void;
  search: string;
  statusFilter: StatusFilter;
}) {
  const addLabel =
    activeTab === "products"
      ? "Add Product"
      : activeTab === "vendors"
        ? "Add Vendor"
        : "Add Vendor Price";
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="grid gap-3 sm:grid-cols-[1fr_180px] xl:w-[560px]">
          <label className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm font-semibold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
              placeholder="Search setup records"
              value={search}
              onChange={(event) => onSearch(event.target.value)}
            />
          </label>
          <select
            className="h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-bold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
            value={statusFilter}
            onChange={(event) => onStatusChange(event.target.value as StatusFilter)}
          >
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active only</option>
            <option value="INACTIVE">Inactive only</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="inline-flex h-11 items-center justify-center rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 hover:bg-gray-50"
            type="button"
            onClick={onRefresh}
          >
            Refresh
          </button>
          {activeTab === "history" ? null : (
            <button
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white shadow-sm hover:bg-[#A93226]"
              type="button"
              onClick={onAdd}
            >
              <Plus size={16} />
              {addLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}


function ProductModal({
  aliases,
  branchMode,
  onClose,
  onSaved,
  onSubmit,
  product,
}: {
  aliases: string[];
  branchMode: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
  onSubmit: (payload: ProductSubmitPayload, product: WarehouseSetupProduct | null) => Promise<void>;
  product: WarehouseSetupProduct | null;
}) {
  const [form, setForm] = useState<WarehouseSetupProductInput>(() =>
    product
      ? {
          product_name: product.product_name,
          display_name: product.display_name,
          pack_type: product.pack_type,
          quantity_per_pack: product.quantity_per_pack,
          quantity_unit: product.quantity_unit,
          category: product.category ?? "",
          image_url: product.image_url ?? "",
          min_stock: product.min_stock ?? "",
          reorder_point: product.reorder_point ?? "",
          max_stock: product.max_stock ?? "",
          is_active: product.is_active,
          create_in_branch_inventory: branchMode ? true : product.create_in_branch_inventory,
        }
      : branchMode
        ? { ...EMPTY_PRODUCT_FORM, create_in_branch_inventory: true }
        : EMPTY_PRODUCT_FORM,
  );
  const [aliasNames, setAliasNames] = useState<string[]>(() => normalizeAliasNames(aliases));
  const [aliasInput, setAliasInput] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!imageFile) {
      setImagePreviewUrl(null);
      return;
    }
    const previewUrl = URL.createObjectURL(imageFile);
    setImagePreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [imageFile]);

  function addAlias() {
    const nextAlias = aliasInput.trim();
    if (!nextAlias) return;
    setAliasNames((currentAliases) => normalizeAliasNames([...currentAliases, nextAlias]));
    setAliasInput("");
  }

  function removeAlias(aliasToRemove: string) {
    setAliasNames((currentAliases) =>
      currentAliases.filter((aliasName) => aliasName.toLowerCase() !== aliasToRemove.toLowerCase()),
    );
  }

  async function submit() {
    if (!form.product_name.trim() || !form.pack_type.trim() || Number(form.quantity_per_pack) <= 0 || !form.quantity_unit) {
      setError("Product name, pack type, quantity per pack, and unit are required.");
      return;
    }
    const limitError = validateWarehouseLimitForm(form);
    if (limitError) {
      setError(limitError);
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      const finalAliases = normalizeAliasNames([...aliasNames, aliasInput]);
      setAliasNames(finalAliases);
      setAliasInput("");
      await onSubmit(
        {
          product: { ...form, aliases: finalAliases },
          imageFile,
          removeImage,
        },
        product,
      );
      onSaved(product ? "Product updated." : "Product added.");
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unable to save product.");
    } finally {
      setIsSaving(false);
    }
  }

  const currentImageUrl = removeImage ? null : resolveInventoryAssetUrl(product?.image_url);
  const visibleImageUrl = imagePreviewUrl ?? currentImageUrl;

  return (
    <Modal onClose={onClose} title={product ? "Edit Product" : "Add Product"}>
      {error ? <Message tone="error">{error}</Message> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput label="Product name" value={form.product_name} onChange={(value) => setForm({ ...form, product_name: value })} />
        <TextInput label="Display name" value={form.display_name ?? ""} onChange={(value) => setForm({ ...form, display_name: value })} />
        <TextInput label="Pack type" value={form.pack_type} onChange={(value) => setForm({ ...form, pack_type: value })} />
        <TextInput label="Quantity per pack" type="number" value={form.quantity_per_pack} onChange={(value) => setForm({ ...form, quantity_per_pack: value })} />
        <SelectInput label="Unit" value={form.quantity_unit} onChange={(value) => setForm({ ...form, quantity_unit: value as InventoryUnit })}>
          {UNIT_OPTIONS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
        </SelectInput>
        <TextInput label="Category" value={form.category ?? ""} onChange={(value) => setForm({ ...form, category: value })} />
        <CheckboxInput label="Active product" checked={form.is_active ?? true} onChange={(value) => setForm({ ...form, is_active: value })} />
      </div>
      <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
        <span className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">
          {branchMode ? "Branch Stock Limits" : "Warehouse Stock Limits"}
        </span>
        <p className="mt-2 text-xs font-semibold leading-5 text-gray-500">
          {branchMode
            ? "Configure this branch's replenishment thresholds."
            : "Configure central warehouse planning thresholds. Leave all three fields empty if limits are not needed yet."}
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <TextInput
            label={`Min Stock (${form.quantity_unit})`}
            type="number"
            value={form.min_stock ?? ""}
            onChange={(value) => setForm({ ...form, min_stock: value })}
          />
          <TextInput
            label={`Reorder Point (${form.quantity_unit})`}
            type="number"
            value={form.reorder_point ?? ""}
            onChange={(value) => setForm({ ...form, reorder_point: value })}
          />
          <TextInput
            label={`Max Stock (${form.quantity_unit})`}
            type="number"
            value={form.max_stock ?? ""}
            onChange={(value) => setForm({ ...form, max_stock: value })}
          />
        </div>
      </div>
      {!branchMode ? (
      <div className="rounded-2xl border border-gray-200 bg-white p-4">
        <CheckboxInput
          label="Create in Branch Inventory also"
          checked={form.create_in_branch_inventory ?? false}
          onChange={(value) => setForm({ ...form, create_in_branch_inventory: value })}
        />
        <p className="mt-2 text-xs font-semibold leading-5 text-gray-500">
          {(form.create_in_branch_inventory ?? false)
            ? "Branch managers can see and order this product. The same barcode/product code will be used."
            : "This product remains warehouse-only. Branches cannot see or order it."}
        </p>
        {product?.is_branch_linked ? (
          <p className="mt-2 text-xs font-bold text-emerald-700">
            Linked branch product: {product.branch_inventory_item_name ?? "Branch product"}
            {product.branch_inventory_item_code ? ` · ${product.branch_inventory_item_code}` : ""}
          </p>
        ) : null}
      </div>
      ) : null}
      <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
        <span className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">Product Image</span>
        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-gray-200 bg-white">
            {visibleImageUrl ? (
              <img alt="Product preview" className="h-full w-full object-cover" src={visibleImageUrl} />
            ) : (
              <ImageIcon className="text-gray-400" size={30} />
            )}
          </div>
          <div className="flex-1 space-y-3">
            <p className="text-sm font-semibold leading-6 text-gray-600">
              Upload a JPG, PNG, or WEBP image. The image appears in the product setup and product catalogue.
            </p>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white hover:bg-[#A93226]">
                <Upload size={15} />
                Choose Image
                <input
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  type="file"
                  onChange={(event) => {
                    const selectedFile = event.target.files?.[0] ?? null;
                    setImageFile(selectedFile);
                    if (selectedFile) {
                      setRemoveImage(false);
                    }
                    event.target.value = "";
                  }}
                />
              </label>
              {visibleImageUrl ? (
                <button
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 hover:bg-gray-100"
                  type="button"
                  onClick={() => {
                    setImageFile(null);
                    setRemoveImage(Boolean(product?.image_url));
                  }}
                >
                  <Trash2 size={15} />
                  Remove
                </button>
              ) : null}
            </div>
            {imageFile ? (
              <p className="text-xs font-bold text-gray-500">{imageFile.name}</p>
            ) : null}
          </div>
        </div>
      </div>
      <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block flex-1">
            <span className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">Alias Names</span>
            <input
              className="mt-2 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
              placeholder="Basmati Rice, Rice Bag, Premium Rice"
              value={aliasInput}
              onChange={(event) => setAliasInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addAlias();
                }
              }}
            />
          </label>
          <button
            className="inline-flex h-11 items-center justify-center rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 hover:bg-gray-100"
            type="button"
            onClick={addAlias}
          >
            Add Alias
          </button>
        </div>
        {aliasNames.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {aliasNames.map((aliasName) => (
              <span
                className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF4E5] px-3 py-1 text-xs font-black text-[#8A4B08]"
                key={aliasName}
              >
                {aliasName}
                <button
                  aria-label={`Remove ${aliasName}`}
                  className="rounded-full text-[#8A4B08]/70 hover:text-[#C0392B]"
                  type="button"
                  onClick={() => removeAlias(aliasName)}
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-xs font-semibold text-gray-500">
            Add vendor invoice names, common misspellings, or OCR-friendly product names for this product.
          </p>
        )}
      </div>
      <ModalActions isSaving={isSaving} onCancel={onClose} onSubmit={submit} submitLabel={product ? "Save Product" : "Add Product"} />
    </Modal>
  );
}


function LinkBranchProductModal({
  onClose,
  onSaved,
  product,
}: {
  onClose: () => void;
  onSaved: (message: string) => void;
  product: WarehouseSetupProduct;
}) {
  const [items, setItems] = useState<LinkableBranchInventoryItem[]>([]);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    const timeout = window.setTimeout(() => {
      getLinkableBranchInventoryItems({ search })
        .then((response) => {
          if (!isMounted) return;
          setItems(response.items);
          setSelectedId((current) => current || response.items[0]?.id || "");
        })
        .catch((caughtError) => {
          if (!isMounted) return;
          setError(caughtError instanceof Error ? caughtError.message : "Unable to load branch products.");
        })
        .finally(() => {
          if (isMounted) setIsLoading(false);
        });
    }, 250);
    return () => {
      isMounted = false;
      window.clearTimeout(timeout);
    };
  }, [search]);

  async function submit() {
    if (!selectedId) {
      setError("Select a branch product to link.");
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      await linkWarehouseProductToBranchProduct(product.id, selectedId);
      onSaved("Branch product linked.");
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unable to link branch product.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal onClose={onClose} title="Link Branch Product">
      {error ? <Message tone="error">{error}</Message> : null}
      <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
        <span className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">Warehouse Product</span>
        <p className="mt-2 text-sm font-black text-gray-950">{product.display_name}</p>
        <p className="mt-1 text-xs font-semibold text-gray-500">
          {product.pack_type} · {formatNumber(product.quantity_per_pack)} {product.quantity_unit}
          {product.product_code ? ` · ${product.product_code}` : ""}
        </p>
      </div>
      <TextInput
        label="Search branch products"
        value={search}
        onChange={(value) => {
          setSearch(value);
          setSelectedId("");
        }}
      />
      <label className="block">
        <span className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">Branch product</span>
        <select
          className="mt-2 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
          disabled={isLoading || items.length === 0}
          value={selectedId}
          onChange={(event) => setSelectedId(event.target.value)}
        >
          {isLoading ? (
            <option value="">Loading branch products...</option>
          ) : items.length === 0 ? (
            <option value="">No unlinked branch products found</option>
          ) : (
            items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.item_name} · {item.pack_description} · {item.barcode}
              </option>
            ))
          )}
        </select>
      </label>
      <p className="text-xs font-semibold leading-5 text-gray-500">
        Only active branch products that are not already linked to another warehouse product are shown.
      </p>
      <ModalActions
        isSaving={isSaving}
        onCancel={onClose}
        onSubmit={submit}
        submitLabel="Link Product"
      />
    </Modal>
  );
}


function VendorModal({
  onClose,
  onSaved,
  onSubmit,
  vendor,
}: {
  onClose: () => void;
  onSaved: (message: string) => void;
  onSubmit: (payload: InventoryVendorInput, vendor: InventoryVendor | null) => Promise<void>;
  vendor: InventoryVendor | null;
}) {
  const [form, setForm] = useState<InventoryVendorInput>(() =>
    vendor
      ? {
          vendor_name: vendor.vendor_name,
          contact_person: vendor.contact_person ?? "",
          phone: vendor.phone ?? "",
          email: vendor.email ?? "",
          address: vendor.address ?? "",
          tax_number: vendor.tax_number ?? "",
          is_active: vendor.is_active,
          notes: vendor.notes ?? "",
        }
      : EMPTY_VENDOR_FORM,
  );
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function submit() {
    if (!form.vendor_name.trim()) {
      setError("Vendor name is required.");
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      await onSubmit(form, vendor);
      onSaved(vendor ? "Vendor updated." : "Vendor added.");
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unable to save vendor.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal onClose={onClose} title={vendor ? "Edit Vendor" : "Add Vendor"}>
      {error ? <Message tone="error">{error}</Message> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput label="Vendor name" value={form.vendor_name} onChange={(value) => setForm({ ...form, vendor_name: value })} />
        <TextInput label="Contact person" value={form.contact_person ?? ""} onChange={(value) => setForm({ ...form, contact_person: value })} />
        <TextInput label="Phone" value={form.phone ?? ""} onChange={(value) => setForm({ ...form, phone: value })} />
        <TextInput label="Email" type="email" value={form.email ?? ""} onChange={(value) => setForm({ ...form, email: value })} />
        <TextInput label="Tax/VAT number" value={form.tax_number ?? ""} onChange={(value) => setForm({ ...form, tax_number: value })} />
        <CheckboxInput label="Active vendor" checked={form.is_active} onChange={(value) => setForm({ ...form, is_active: value })} />
        <TextareaInput className="sm:col-span-2" label="Address" value={form.address ?? ""} onChange={(value) => setForm({ ...form, address: value })} />
        <TextareaInput className="sm:col-span-2" label="Notes" value={form.notes ?? ""} onChange={(value) => setForm({ ...form, notes: value })} />
      </div>
      <ModalActions isSaving={isSaving} onCancel={onClose} onSubmit={submit} submitLabel={vendor ? "Save Vendor" : "Add Vendor"} />
    </Modal>
  );
}


function VendorPriceModal({
  branchMode,
  onClose,
  onSaved,
  onSubmit,
  price,
  products,
  vendors,
}: {
  branchMode: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
  onSubmit: (payload: InventoryVendorProductPriceInput, price: InventoryVendorProductPrice | null) => Promise<void>;
  price: InventoryVendorProductPrice | null;
  products: WarehouseSetupProduct[];
  vendors: InventoryVendor[];
}) {
  const [form, setForm] = useState<InventoryVendorProductPriceInput>(() =>
    price
      ? {
          warehouse_product_id: price.warehouse_product_id,
          vendor_id: price.vendor_id,
          unit_price: price.unit_price,
          currency: price.currency,
          min_order_quantity: price.min_order_quantity ?? "",
          lead_time_days: price.lead_time_days,
          effective_from: price.effective_from ?? "",
          is_active: price.is_active,
          notes: price.notes ?? "",
        }
      : EMPTY_PRICE_FORM,
  );
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function submit() {
    if (!form.warehouse_product_id || !form.vendor_id || Number(form.unit_price) <= 0) {
      setError("Product, vendor, and unit price are required.");
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      await onSubmit({
        ...form,
        lead_time_days: form.lead_time_days === null || form.lead_time_days === undefined || String(form.lead_time_days) === ""
          ? null
          : Number(form.lead_time_days),
      }, price);
      onSaved(price ? "Vendor price updated." : "Vendor price added.");
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unable to save vendor price.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal onClose={onClose} title={price ? "Edit Vendor Price" : "Add Vendor Price"}>
      {error ? <Message tone="error">{error}</Message> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectInput label="Product" value={form.warehouse_product_id} onChange={(value) => setForm({ ...form, warehouse_product_id: value })}>
          <option value="">Select product</option>
          {products.map((product) => <option key={product.id} value={product.id}>{product.display_name}</option>)}
        </SelectInput>
        <SelectInput label="Vendor" value={form.vendor_id} onChange={(value) => setForm({ ...form, vendor_id: value })}>
          <option value="">Select vendor</option>
          {vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.vendor_name}</option>)}
        </SelectInput>
        <TextInput label="Unit price" type="number" value={form.unit_price} onChange={(value) => setForm({ ...form, unit_price: value })} />
        <TextInput label="Currency" value={form.currency} onChange={(value) => setForm({ ...form, currency: value.toUpperCase().slice(0, 3) })} />
        <TextInput label="Min order quantity" type="number" value={form.min_order_quantity ?? ""} onChange={(value) => setForm({ ...form, min_order_quantity: value })} />
        {!branchMode ? (
          <TextInput label="Lead time days" type="number" value={form.lead_time_days?.toString() ?? ""} onChange={(value) => setForm({ ...form, lead_time_days: value ? Number(value) : null })} />
        ) : null}
        <TextInput label="Effective from" type="date" value={form.effective_from ?? ""} onChange={(value) => setForm({ ...form, effective_from: value })} />
        <CheckboxInput label="Active price" checked={form.is_active} onChange={(value) => setForm({ ...form, is_active: value })} />
        <TextareaInput className="sm:col-span-2" label="Notes" value={form.notes ?? ""} onChange={(value) => setForm({ ...form, notes: value })} />
      </div>
      <ModalActions isSaving={isSaving} onCancel={onClose} onSubmit={submit} submitLabel={price ? "Save Price" : "Add Price"} />
    </Modal>
  );
}


function DataTable({
  children,
  columns,
  emptyLabel,
  isLoading,
}: {
  children: ReactNode;
  columns: string[];
  emptyLabel: string;
  isLoading: boolean;
}) {
  const hasRows = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="min-w-[980px] divide-y divide-gray-200 text-left">
          <thead className="bg-gray-50">
            <tr>
              {columns.map((column) => (
                <th className="px-4 py-3 text-xs font-black uppercase tracking-[0.12em] text-gray-500" key={column}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {isLoading ? (
              <tr>
                <td className="px-4 py-10 text-center text-sm font-bold text-gray-500" colSpan={columns.length}>
                  Loading setup records...
                </td>
              </tr>
            ) : !hasRows ? (
              <tr>
                <td className="px-4 py-12 text-center text-sm font-bold text-gray-500" colSpan={columns.length}>
                  {emptyLabel}
                </td>
              </tr>
            ) : (
              children
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}


function Modal({
  children,
  onClose,
  title,
}: {
  children: ReactNode;
  onClose: () => void;
  title: string;
}) {
  return (
    <div className="fixed inset-0 z-[90] bg-black/35 px-4 py-6" onMouseDown={onClose}>
      <section
        className="mx-auto max-h-[calc(100vh-48px)] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <h3 className="text-lg font-black text-gray-950">{title}</h3>
          <button
            aria-label="Close modal"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 hover:bg-gray-50"
            type="button"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>
        <div className="space-y-4 px-5 py-5">{children}</div>
      </section>
    </div>
  );
}


function ModalActions({
  isSaving,
  onCancel,
  onSubmit,
  submitLabel,
}: {
  isSaving: boolean;
  onCancel: () => void;
  onSubmit: () => void;
  submitLabel: string;
}) {
  return (
    <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end">
      <button
        className="inline-flex h-11 items-center justify-center rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 hover:bg-gray-50"
        type="button"
        onClick={onCancel}
      >
        Cancel
      </button>
      <button
        className="inline-flex h-11 items-center justify-center rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white hover:bg-[#A93226] disabled:opacity-60"
        disabled={isSaving}
        type="button"
        onClick={onSubmit}
      >
        {isSaving ? "Saving..." : submitLabel}
      </button>
    </div>
  );
}


function TextInput({
  label,
  onChange,
  type = "text",
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  type?: string;
  value: string;
}) {
  return (
    <label className="block">
      <span className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">{label}</span>
      <input
        className="mt-2 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
        min={type === "number" ? "0" : undefined}
        step={type === "number" ? "0.01" : undefined}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}


function SelectInput({
  children,
  label,
  onChange,
  value,
}: {
  children: ReactNode;
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <label className="block">
      <span className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">{label}</span>
      <select
        className="mt-2 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  );
}


function TextareaInput({
  className = "",
  label,
  onChange,
  value,
}: {
  className?: string;
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">{label}</span>
      <textarea
        className="mt-2 min-h-24 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-950 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}


function CheckboxInput({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex h-full min-h-11 items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-3">
      <input
        checked={checked}
        className="h-4 w-4 rounded border-gray-300 text-[#C0392B] focus:ring-[#E8B96A]"
        type="checkbox"
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="text-sm font-black text-gray-700">{label}</span>
    </label>
  );
}


function SetupTabButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={[
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-black transition",
        active
          ? "border-[#E7B067] bg-[#FFF4E5] text-[#8A4B08]"
          : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50",
      ].join(" ")}
      type="button"
      onClick={onClick}
    >
      {icon}
      {label}
    </button>
  );
}


function SummaryCard({
  icon,
  label,
  tone = "neutral",
  value,
}: {
  icon: ReactNode;
  label: string;
  tone?: "neutral" | "green" | "amber";
  value: number;
}) {
  const toneClass =
    tone === "green"
      ? "bg-emerald-50 text-emerald-700"
      : tone === "amber"
        ? "bg-[#FFF4E5] text-[#8A4B08]"
        : "bg-gray-50 text-gray-700";
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-3">
        <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${toneClass}`}>
          {icon}
        </span>
        <div>
          <p className="text-2xl font-black text-gray-950">{value}</p>
          <p className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">{label}</p>
        </div>
      </div>
    </div>
  );
}


function ActionButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-black text-gray-700 hover:bg-gray-50"
      type="button"
      onClick={onClick}
    >
      <Edit3 size={13} />
      {children}
    </button>
  );
}


function Cell({ children }: { children: ReactNode }) {
  return <td className="px-4 py-4 text-sm font-bold text-gray-700">{children}</td>;
}


function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={[
        "inline-flex rounded-full px-2.5 py-1 text-xs font-black",
        active ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-600",
      ].join(" ")}
    >
      {active ? "Active" : "Inactive"}
    </span>
  );
}


function Message({ children, tone }: { children: ReactNode; tone: "error" | "success" }) {
  return (
    <div
      className={[
        "rounded-2xl border px-4 py-3 text-sm font-bold",
        tone === "error"
          ? "border-red-200 bg-red-50 text-red-700"
          : "border-emerald-200 bg-emerald-50 text-emerald-700",
      ].join(" ")}
    >
      {children}
    </div>
  );
}


function filterBySearchAndStatus<T extends { is_active: boolean }>(
  rows: T[],
  search: string,
  statusFilter: StatusFilter,
  getSearchValue: (row: T) => string,
) {
  const normalized = search.trim().toLowerCase();
  return rows.filter((row) => {
    if (statusFilter === "ACTIVE" && !row.is_active) return false;
    if (statusFilter === "INACTIVE" && row.is_active) return false;
    if (!normalized) return true;
    return getSearchValue(row).toLowerCase().includes(normalized);
  });
}


function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}


function formatNumber(value: string | number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return `${value}`;
  return new Intl.NumberFormat("en-GB", {
    maximumFractionDigits: 2,
    minimumFractionDigits: parsed % 1 === 0 ? 0 : 2,
  }).format(parsed);
}


function formatQuantityWithUnit(value: string | number | null | undefined, unit: InventoryUnit) {
  if (value === null || value === undefined || value === "") return "Not set";
  return `${formatNumber(value)} ${unit}`;
}


function validateWarehouseLimitForm(form: WarehouseSetupProductInput) {
  const rawValues = [form.min_stock, form.reorder_point, form.max_stock];
  const hasAnyLimit = rawValues.some((value) => String(value ?? "").trim() !== "");
  if (!hasAnyLimit) {
    return "Stock limits are required: enter Min, Reorder Point and Max.";
  }
  const hasAllLimits = rawValues.every((value) => String(value ?? "").trim() !== "");
  if (!hasAllLimits) {
    return "Stock limits are required: enter Min, Reorder Point and Max.";
  }
  const minStock = Number(form.min_stock);
  const reorderPoint = Number(form.reorder_point);
  const maxStock = Number(form.max_stock);
  if (![minStock, reorderPoint, maxStock].every((value) => Number.isFinite(value) && value >= 0)) {
    return "Stock limits must be zero or more.";
  }
  if (minStock > reorderPoint || reorderPoint > maxStock) {
    return "Stock limits must follow Min ≤ Reorder Point ≤ Max.";
  }
  return null;
}


function formatSetupLoadError(section: string, error: unknown) {
  if (error instanceof InventoryRequestError) {
    const endpoint = error.endpoint ? ` (${error.endpoint})` : "";
    return `${section}: ${error.message}${endpoint}`;
  }
  if (error instanceof Error) {
    return `${section}: ${error.message}`;
  }
  return `${section}: unknown error`;
}


function normalizeAliasNames(aliasNames: string[]) {
  const normalizedAliases: string[] = [];
  const seenAliases = new Set<string>();
  for (const rawAlias of aliasNames) {
    const aliasName = rawAlias.trim();
    if (!aliasName) continue;
    const aliasKey = aliasName.toLowerCase();
    if (seenAliases.has(aliasKey)) continue;
    seenAliases.add(aliasKey);
    normalizedAliases.push(aliasName);
  }
  return normalizedAliases;
}
