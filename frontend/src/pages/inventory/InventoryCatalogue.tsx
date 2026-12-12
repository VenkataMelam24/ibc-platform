import JsBarcode from "jsbarcode";
import {
  Copy,
  Edit3,
  Package,
  Plus,
  Power,
  Printer,
  Search,
  X,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import {
  createInventoryItem,
  getInventoryItemBarcode,
  getInventoryItems,
  updateInventoryItem,
  updateInventoryItemStatus,
} from "../../services/inventoryService";
import type {
  BarcodePrintData,
  InventoryItem,
  InventoryItemCreateInput,
  InventoryListParams,
  InventoryUnit,
} from "../../types/inventory";


const UNITS: InventoryUnit[] = [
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
const EMPTY_FORM: InventoryItemCreateInput = {
  item_name: "",
  pack_description: "",
  pack_size: "",
  unit: "KG",
  price_per_unit: "",
};
const PAGE_LIMIT = 25;


type InventoryCatalogueProps = {
  branchId?: string;
  hideHeader?: boolean;
  helperNote?: string;
  mode: "admin" | "readonly";
  sectionSubtitle?: string;
  sectionTitle?: string;
  showBranchLimitColumns?: boolean;
  showLimitSummaryCards?: boolean;
  subtitle?: string;
  title: string;
};


export default function InventoryCatalogue({
  branchId,
  hideHeader = false,
  helperNote,
  mode,
  sectionSubtitle,
  sectionTitle,
  showBranchLimitColumns = false,
  showLimitSummaryCards = false,
  subtitle,
  title,
}: InventoryCatalogueProps) {
  const isAdmin = mode === "admin";
  const showReadOnlyBranchLimits = !isAdmin && showBranchLimitColumns;
  const tableColumnCount = isAdmin ? 9 : showReadOnlyBranchLimits ? 8 : 5;
  const location = useLocation();
  const navigate = useNavigate();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [activeCount, setActiveCount] = useState(0);
  const [inactiveCount, setInactiveCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<boolean | "ALL">("ALL");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [form, setForm] = useState<InventoryItemCreateInput>(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [statusTarget, setStatusTarget] = useState<InventoryItem | null>(null);
  const [barcodeData, setBarcodeData] = useState<BarcodePrintData | null>(null);
  const [barcodeError, setBarcodeError] = useState("");
  const [printQuantity, setPrintQuantity] = useState(1);
  const configuredLimitCount = showLimitSummaryCards
    ? items.filter((item) => item.limits_configured).length
    : 0;
  const missingLimitCount = showLimitSummaryCards
    ? items.filter((item) => item.limits_configured === false).length
    : 0;

  async function loadItems(nextPage = page) {
    setIsLoading(true);
    setError("");
    const params: InventoryListParams = {
      limit: PAGE_LIMIT,
      page: nextPage,
      search,
    };
    if (isAdmin) {
      params.isActive = activeFilter;
    }
    if (branchId) {
      params.branchId = branchId;
    }
    params.branchVisibleOnly = true;
    try {
      const response = await getInventoryItems(params);
      setItems(response.items);
      setTotal(response.total);
      setPage(response.page);
      setTotalPages(response.total_pages);
      setActiveCount(response.active_count);
      setInactiveCount(response.inactive_count);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load inventory items.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadItems(1);
  }, [branchId, search, activeFilter, isAdmin]);

  const previewText = useMemo(() => {
    const name = form.item_name.trim() || "Item name";
    const pack = form.pack_description.trim() || "Pack description";
    const price = form.price_per_unit ? formatCurrency(form.price_per_unit) : "€0.00";
    return `${name} · ${pack} · ${price} per unit`;
  }, [form]);

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(searchDraft);
  }

  function openCreateForm() {
    setEditingItem(null);
    setForm(EMPTY_FORM);
    setFormError("");
    setFormOpen(true);
  }

  function openEditForm(item: InventoryItem) {
    setEditingItem(item);
    setForm({
      item_name: item.item_name,
      pack_description: item.pack_description,
      pack_size: normalizeDecimalInput(item.pack_size),
      unit: item.unit,
      price_per_unit: normalizeDecimalInput(item.price_per_unit),
    });
    setFormError("");
    setFormOpen(true);
  }

  async function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.item_name.trim() || !form.pack_description.trim()) {
      setFormError("Item name and pack description are required.");
      return;
    }
    if (Number(form.pack_size) <= 0 || Number.isNaN(Number(form.pack_size))) {
      setFormError("Pack size must be greater than zero.");
      return;
    }
    if (Number(form.price_per_unit) < 0 || Number.isNaN(Number(form.price_per_unit))) {
      setFormError("Price per unit must be a valid decimal value.");
      return;
    }

    setIsSaving(true);
    setFormError("");
    setSuccess("");
    try {
      if (editingItem) {
        const updated = await updateInventoryItem(editingItem.id, form);
        setSuccess(`${updated.item_name} updated. Barcode ${updated.barcode} is unchanged.`);
      } else {
        const created = await createInventoryItem(form);
        setSuccess(`Item created successfully. Barcode ${created.barcode} generated.`);
      }
      setFormOpen(false);
      await loadItems(page);
    } catch (caughtError) {
      setFormError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to save inventory item.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function confirmStatusChange() {
    if (!statusTarget) return;
    setSuccess("");
    setError("");
    try {
      const updated = await updateInventoryItemStatus(statusTarget.id, {
        is_active: !statusTarget.is_active,
      });
      setSuccess(`${updated.item_name} ${updated.is_active ? "reactivated" : "deactivated"}.`);
      setStatusTarget(null);
      await loadItems(page);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update inventory item status.",
      );
    }
  }

  async function openBarcodeModal(item: InventoryItem) {
    setBarcodeError("");
    setPrintQuantity(1);
    try {
      setBarcodeData(await getInventoryItemBarcode(item.id));
    } catch (caughtError) {
      setBarcodeError(
        caughtError instanceof Error ? caughtError.message : "Unable to load barcode.",
      );
    }
  }

  async function copyBarcode(barcode?: string | null) {
    if (!barcode) return;
    await navigator.clipboard.writeText(barcode);
    setSuccess(`Barcode ${barcode} copied.`);
  }

  function adminInventoryBasePath() {
    return location.pathname.startsWith("/admin")
      ? "/admin/inventory"
      : "/super-admin/inventory";
  }

  function openItemDetail(item: InventoryItem, tab?: "limits") {
    if (!isAdmin) return;
    const suffix = tab === "limits" ? "?tab=limits" : "";
    navigate(`${adminInventoryBasePath()}/items/${item.id}${suffix}`);
  }

  return (
    <div className="space-y-6">
      {!hideHeader ? (
        <CatalogueHeader
          isAdmin={isAdmin}
          subtitle={subtitle}
          title={title}
          onCreate={openCreateForm}
        />
      ) : isAdmin ? (
        <div className="flex justify-end">
          <button
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#A93226]"
            type="button"
            onClick={openCreateForm}
          >
            <Plus size={18} />
            Add Item
          </button>
        </div>
      ) : null}

      {sectionTitle ? (
        <div>
          <h2 className="text-xl font-extrabold text-gray-950">{sectionTitle}</h2>
          {sectionSubtitle ? (
            <p className="mt-1 text-sm font-medium text-gray-600">{sectionSubtitle}</p>
          ) : null}
        </div>
      ) : null}

      {helperNote ? (
        <p className="text-sm font-semibold text-gray-500">{helperNote}</p>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Total Items" value={total} />
        <SummaryCard label="Active Items" value={activeCount} tone="green" />
        {showLimitSummaryCards ? (
          <SummaryCard label="Limits Configured" value={configuredLimitCount} tone="green" />
        ) : null}
        {showLimitSummaryCards ? (
          <SummaryCard label="Limits Missing" value={missingLimitCount} tone="amber" />
        ) : null}
        {isAdmin ? <SummaryCard label="Inactive Items" value={inactiveCount} tone="gray" /> : null}
      </div>

      {success ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
          {success}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {error}
        </div>
      ) : null}
      {barcodeError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {barcodeError}
        </div>
      ) : null}

      {formOpen && isAdmin ? (
        <InventoryFormPanel
          editingItem={editingItem}
          form={form}
          formError={formError}
          isSaving={isSaving}
          previewText={previewText}
          onCancel={() => setFormOpen(false)}
          onChange={setForm}
          onSubmit={saveItem}
        />
      ) : null}

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <form className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between" onSubmit={applySearch}>
          <label className="relative block flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input
              className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-10 pr-3 text-sm font-medium text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
              placeholder={isAdmin ? "Search item, pack, or barcode" : "Search item or pack"}
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {isAdmin ? (
              <select
                className="h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-bold text-gray-700 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                value={String(activeFilter)}
                onChange={(event) => {
                  const value = event.target.value;
                  setActiveFilter(value === "ALL" ? "ALL" : value === "true");
                }}
              >
                <option value="ALL">All</option>
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            ) : null}
            <button
              className="h-11 rounded-xl bg-[#C0392B] px-4 text-sm font-semibold !text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:!text-white disabled:opacity-60"
              type="submit"
            >
              Search
            </button>
          </div>
        </form>

        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-left">
            <thead className="bg-gray-50">
              <tr>
                <TableHead>S.No</TableHead>
                <TableHead>Item Name</TableHead>
                <TableHead>Pack Size</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead>Price</TableHead>
                {showReadOnlyBranchLimits ? <TableHead>Min Stock</TableHead> : null}
                {showReadOnlyBranchLimits ? <TableHead>Reorder Point</TableHead> : null}
                {showReadOnlyBranchLimits ? <TableHead>Max Stock</TableHead> : null}
                {isAdmin ? <TableHead>Barcode</TableHead> : null}
                {isAdmin ? <TableHead>Branch Limits</TableHead> : null}
                {isAdmin ? <TableHead>Status</TableHead> : null}
                {isAdmin ? <TableHead>Actions</TableHead> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {isLoading ? (
                <LoadingRows columns={tableColumnCount} />
              ) : items.length === 0 ? (
                <tr>
                  <td className="px-4 py-14 text-center" colSpan={tableColumnCount}>
                    <Package className="mx-auto text-[#C0392B]" size={38} />
                    <p className="mt-3 text-base font-bold text-gray-900">
                      No inventory items available
                    </p>
                    <p className="mt-1 text-sm text-gray-500">
                      {isAdmin
                        ? "Create the first catalogue item to generate a product barcode."
                        : "Active IBC catalogue items will appear here."}
                    </p>
                  </td>
                </tr>
              ) : (
                items.map((item, index) => (
                  <tr className="align-top hover:bg-gray-50/60" key={item.id}>
                    <td className="whitespace-nowrap px-4 py-4 text-sm font-bold text-gray-500">
                      {(page - 1) * PAGE_LIMIT + index + 1}
                    </td>
                    <td className="px-4 py-4">
                      {isAdmin ? (
                        <button
                          className="text-left text-sm font-extrabold text-gray-950 transition hover:text-[#C0392B] hover:underline"
                          type="button"
                          onClick={() => openItemDetail(item)}
                        >
                          {item.item_name}
                        </button>
                      ) : (
                        <p className="text-sm font-extrabold text-gray-950">{item.item_name}</p>
                      )}
                      <p className="mt-1 text-xs font-medium text-gray-500">
                        {item.pack_description}
                      </p>
                    </td>
                    <td className="px-4 py-4">
                      <p className="text-sm font-bold text-gray-900">
                        {formatDecimal(item.pack_size)}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">{formatUnit(item.unit)}</p>
                    </td>
                    <td className="px-4 py-4">
                      <span className="rounded-full bg-[#E8B96A]/15 px-2.5 py-1 text-xs font-extrabold text-[#3D0F0F]">
                        {formatUnit(item.unit)}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <p className="text-sm font-extrabold text-gray-950">
                        {formatCurrency(item.price_per_unit, item.currency)}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">per unit</p>
                    </td>
                    {showReadOnlyBranchLimits ? (
                      <td className="px-4 py-4">
                        <LimitValue value={item.min_stock} unit={item.unit} />
                      </td>
                    ) : null}
                    {showReadOnlyBranchLimits ? (
                      <td className="px-4 py-4">
                        <LimitValue value={item.reorder_point} unit={item.unit} />
                      </td>
                    ) : null}
                    {showReadOnlyBranchLimits ? (
                      <td className="px-4 py-4">
                        <LimitValue value={item.max_stock} unit={item.unit} />
                      </td>
                    ) : null}
                    {isAdmin ? (
                      <td className="px-4 py-4">
                        <p className="font-mono text-sm font-bold text-gray-900">
                          {item.barcode}
                        </p>
                        {item.barcode ? <BarcodeStrip value={item.barcode} /> : null}
                        <div className="mt-2 flex gap-2">
                          <IconButton label="Copy barcode" onClick={() => copyBarcode(item.barcode)}>
                            <Copy size={15} />
                          </IconButton>
                          <IconButton label="Print barcode" onClick={() => openBarcodeModal(item)}>
                            <Printer size={15} />
                          </IconButton>
                        </div>
                      </td>
                    ) : null}
                    {isAdmin ? (
                      <td className="px-4 py-4">
                        <button
                          className="text-left"
                          type="button"
                          onClick={() => openItemDetail(item, "limits")}
                        >
                          <BranchLimitsPill
                            configured={item.branches_configured ?? 0}
                            total={item.total_branches ?? 0}
                          />
                        </button>
                      </td>
                    ) : null}
                    {isAdmin ? (
                      <td className="px-4 py-4">
                        <StatusPill active={item.is_active} />
                      </td>
                    ) : null}
                    {isAdmin ? (
                      <td className="px-4 py-4">
                        <div className="flex gap-2">
                          <IconButton label="Edit item" onClick={() => openEditForm(item)}>
                            <Edit3 size={15} />
                          </IconButton>
                          <IconButton
                            label={item.is_active ? "Deactivate item" : "Reactivate item"}
                            tone={item.is_active ? "red" : "green"}
                            onClick={() => setStatusTarget(item)}
                          >
                            <Power size={15} />
                          </IconButton>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-gray-500">
            Page {page} of {totalPages}
          </p>
          <div className="flex gap-2">
            <button
              className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-bold text-gray-700 transition hover:bg-gray-50 disabled:opacity-40"
              disabled={page <= 1 || isLoading}
              type="button"
              onClick={() => loadItems(page - 1)}
            >
              Previous
            </button>
            <button
              className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-bold text-gray-700 transition hover:bg-gray-50 disabled:opacity-40"
              disabled={page >= totalPages || isLoading}
              type="button"
              onClick={() => loadItems(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {statusTarget ? (
        <ConfirmModal
          body={
            statusTarget.is_active
              ? "This item will be hidden from Branch Managers. You can reactivate it later."
              : "This item will become visible again in the active catalogue."
          }
          confirmLabel={statusTarget.is_active ? "Deactivate" : "Reactivate"}
          title={`${statusTarget.is_active ? "Deactivate" : "Reactivate"} ${statusTarget.item_name}?`}
          onCancel={() => setStatusTarget(null)}
          onConfirm={confirmStatusChange}
        />
      ) : null}

      {barcodeData ? (
        <BarcodePrintModal
          data={barcodeData}
          quantity={printQuantity}
          onClose={() => setBarcodeData(null)}
          onPrint={() => window.print()}
          onQuantityChange={setPrintQuantity}
        />
      ) : null}
    </div>
  );
}


function CatalogueHeader({
  isAdmin,
  onCreate,
  subtitle,
  title,
}: {
  isAdmin: boolean;
  onCreate: () => void;
  subtitle?: string;
  title: string;
}) {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
          Inventory
        </p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-gray-950">
          {title}
        </h1>
        <p className="mt-2 max-w-2xl text-sm font-medium text-gray-600">
          {subtitle}
        </p>
      </div>
      {isAdmin ? (
        <button
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#A93226]"
          type="button"
          onClick={onCreate}
        >
          <Plus size={18} />
          Add Item
        </button>
      ) : null}
    </div>
  );
}


function InventoryFormPanel({
  editingItem,
  form,
  formError,
  isSaving,
  onCancel,
  onChange,
  onSubmit,
  previewText,
}: {
  editingItem: InventoryItem | null;
  form: InventoryItemCreateInput;
  formError: string;
  isSaving: boolean;
  onCancel: () => void;
  onChange: (form: InventoryItemCreateInput) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  previewText: string;
}) {
  return (
    <section className="rounded-2xl border border-[#E8B96A]/35 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold text-gray-950">
            {editingItem ? "Edit Inventory Item" : "Add Inventory Item"}
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Barcode is generated automatically and cannot be changed.
          </p>
        </div>
        <button
          className="rounded-full p-2 text-gray-500 transition hover:bg-gray-100"
          type="button"
          onClick={onCancel}
        >
          <X size={18} />
        </button>
      </div>
      {formError ? (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {formError}
        </div>
      ) : null}
      <form className="mt-5 grid gap-4 lg:grid-cols-2" onSubmit={onSubmit}>
        <FormInput
          label="Item Name"
          value={form.item_name}
          onChange={(value) => onChange({ ...form, item_name: value })}
        />
        <FormInput
          label="Pack Description"
          placeholder="10 kg Bag"
          value={form.pack_description}
          onChange={(value) => onChange({ ...form, pack_description: value })}
        />
        <FormInput
          label="Pack Size"
          step="0.01"
          type="number"
          value={form.pack_size}
          onChange={(value) => onChange({ ...form, pack_size: value })}
        />
        <label className="grid gap-2 text-sm font-bold text-gray-700">
          Unit
          <select
            className="h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-900 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
            value={form.unit}
            onChange={(event) =>
              onChange({ ...form, unit: event.target.value as InventoryUnit })
            }
          >
            {UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {formatUnit(unit)}
              </option>
            ))}
          </select>
        </label>
        <FormInput
          label="Price per Unit (€)"
          step="0.01"
          type="number"
          value={form.price_per_unit}
          onChange={(value) => onChange({ ...form, price_per_unit: value })}
        />
        {editingItem ? (
          <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
            <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
              Barcode
            </p>
            <p className="mt-1 font-mono text-sm font-bold text-gray-950">
              {editingItem.barcode} · Cannot be changed
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
            <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
              Barcode
            </p>
            <p className="mt-1 text-sm font-semibold text-gray-700">
              Barcode will be auto-generated
            </p>
          </div>
        )}
        <div className="rounded-xl border border-[#E8B96A]/25 bg-[#E8B96A]/10 px-4 py-3 lg:col-span-2">
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#3D0F0F]/70">
            Live Preview
          </p>
          <p className="mt-1 text-sm font-bold text-[#3D0F0F]">{previewText}</p>
        </div>
        <div className="flex justify-end gap-3 lg:col-span-2">
          <button
            className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
            type="button"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#A93226] disabled:opacity-60"
            disabled={isSaving}
            type="submit"
          >
            {isSaving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </form>
    </section>
  );
}


function BarcodeStrip({ value }: { value: string }) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  useEffect(() => {
    if (!svgRef.current) return;
    JsBarcode(svgRef.current, value, {
      displayValue: false,
      height: 24,
      margin: 0,
      width: 1,
    });
  }, [value]);
  return <svg className="mt-1 h-7 max-w-[150px]" ref={svgRef} />;
}


function BarcodePrintModal({
  data,
  onClose,
  onPrint,
  onQuantityChange,
  quantity,
}: {
  data: BarcodePrintData;
  onClose: () => void;
  onPrint: () => void;
  onQuantityChange: (quantity: number) => void;
  quantity: number;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <section className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-gray-950">Print Barcode Label</h2>
            <p className="mt-1 text-sm text-gray-500">
              {data.item_name} · {data.pack_description}
            </p>
          </div>
          <button className="rounded-full p-2 text-gray-500 hover:bg-gray-100" type="button" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="mt-5 rounded-2xl border border-gray-200 bg-gray-50 p-5 text-center">
          <p className="text-base font-extrabold text-gray-950">{data.item_name}</p>
          <p className="mt-1 text-sm font-semibold text-gray-600">{data.pack_description}</p>
          <LargeBarcode value={data.barcode} />
          <p className="mt-2 font-mono text-lg font-extrabold text-gray-950">
            {data.barcode}
          </p>
          <p className="mt-1 text-sm font-bold text-gray-600">
            {formatCurrency(data.price_per_unit, data.currency)}
          </p>
        </div>
        <label className="mt-4 grid gap-2 text-sm font-bold text-gray-700">
          Print quantity
          <input
            className="h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
            min={1}
            type="number"
            value={quantity}
            onChange={(event) => onQuantityChange(Math.max(1, Number(event.target.value)))}
          />
        </label>
        <div className="mt-5 flex justify-end gap-3">
          <button className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-bold text-gray-700 hover:bg-gray-50" type="button" onClick={onClose}>
            Close
          </button>
          <button className="inline-flex items-center gap-2 rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white hover:bg-[#A93226]" type="button" onClick={onPrint}>
            <Printer size={16} />
            Print
          </button>
        </div>
      </section>
    </div>
  );
}


function LargeBarcode({ value }: { value: string }) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  useEffect(() => {
    if (!svgRef.current) return;
    JsBarcode(svgRef.current, value, {
      displayValue: false,
      height: 74,
      margin: 8,
      width: 2,
    });
  }, [value]);
  return <svg className="mx-auto mt-4 max-w-full" ref={svgRef} />;
}


function ConfirmModal({
  body,
  confirmLabel,
  onCancel,
  onConfirm,
  title,
}: {
  body: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  title: string;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <section className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
        <h2 className="text-lg font-extrabold text-gray-950">{title}</h2>
        <p className="mt-2 text-sm font-medium text-gray-600">{body}</p>
        <div className="mt-5 flex justify-end gap-3">
          <button className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-bold text-gray-700 hover:bg-gray-50" type="button" onClick={onCancel}>
            Cancel
          </button>
          <button className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white hover:bg-[#A93226]" type="button" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}


function SummaryCard({
  label,
  tone = "red",
  value,
}: {
  label: string;
  tone?: "red" | "green" | "gray" | "amber";
  value: number;
}) {
  const toneClass =
    tone === "green"
      ? "bg-emerald-50 text-emerald-700"
      : tone === "amber"
        ? "bg-amber-50 text-amber-700"
      : tone === "gray"
        ? "bg-gray-100 text-gray-700"
        : "bg-[#C0392B]/10 text-[#C0392B]";
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
        {label}
      </p>
      <p className={`mt-3 inline-flex rounded-xl px-3 py-1 text-2xl font-extrabold ${toneClass}`}>
        {value}
      </p>
    </div>
  );
}


function FormInput({
  label,
  onChange,
  placeholder,
  step,
  type = "text",
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  placeholder?: string;
  step?: string;
  type?: string;
  value: string;
}) {
  return (
    <label className="grid gap-2 text-sm font-bold text-gray-700">
      {label}
      <input
        className="h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
        placeholder={placeholder}
        step={step}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}


function TableHead({ children }: { children: string }) {
  return (
    <th className="whitespace-nowrap px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-gray-500">
      {children}
    </th>
  );
}


function LoadingRows({ columns }: { columns: number }) {
  return (
    <>
      {[0, 1, 2, 3, 4].map((row) => (
        <tr key={row}>
          {Array.from({ length: columns }).map((_, column) => (
            <td className="px-4 py-4" key={column}>
              <div className="h-4 animate-pulse rounded bg-gray-100" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}


function IconButton({
  children,
  label,
  onClick,
  tone = "default",
}: {
  children: ReactNode;
  label: string;
  onClick: () => void;
  tone?: "default" | "green" | "red";
}) {
  const toneClass =
    tone === "green"
      ? "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
      : tone === "red"
        ? "border-red-200 text-red-700 hover:bg-red-50"
        : "border-gray-200 text-gray-600 hover:bg-gray-50";
  return (
    <button
      aria-label={label}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition ${toneClass}`}
      type="button"
      onClick={onClick}
    >
      {children}
    </button>
  );
}


function StatusPill({ active }: { active: boolean }) {
  return (
    <span
      className={[
        "inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold",
        active ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-600",
      ].join(" ")}
    >
      {active ? "Active" : "Inactive"}
    </span>
  );
}


function LimitValue({
  unit,
  value,
}: {
  unit: InventoryUnit;
  value?: string | null;
}) {
  if (value === undefined || value === null || value === "") {
    return <span className="text-sm font-semibold text-gray-400">Not set</span>;
  }
  return (
    <span className="text-sm font-extrabold text-gray-950">
      {formatDecimal(value)} {formatUnit(unit)}
    </span>
  );
}


function BranchLimitsPill({
  configured,
  total,
}: {
  configured: number;
  total: number;
}) {
  const complete = total > 0 && configured === total;
  const none = configured === 0;
  const className = complete
    ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
    : none
      ? "bg-red-50 text-red-700 ring-red-200"
      : "bg-amber-50 text-amber-700 ring-amber-200";
  const marker = complete ? "✓" : none ? "×" : "!";
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold ring-1 ${className}`}
    >
      {configured}/{total} {marker}
    </span>
  );
}


function formatCurrency(value: string, currency = "EUR") {
  return new Intl.NumberFormat("de-DE", {
    currency,
    style: "currency",
  }).format(Number(value || 0));
}


function formatDecimal(value: string) {
  const number = Number(value);
  if (Number.isNaN(number)) return value;
  return new Intl.NumberFormat("en-GB", {
    maximumFractionDigits: 2,
    minimumFractionDigits: number % 1 === 0 ? 0 : 2,
  }).format(number);
}


function normalizeDecimalInput(value: string) {
  return String(Number(value));
}


function formatUnit(unit: InventoryUnit) {
  if (unit === "UNITS") return "Units";
  return unit;
}
