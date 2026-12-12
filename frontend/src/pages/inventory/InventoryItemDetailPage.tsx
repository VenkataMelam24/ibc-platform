import JsBarcode from "jsbarcode";
import {
  ArrowLeft,
  Check,
  Copy,
  Edit3,
  GitBranch,
  Pencil,
  Printer,
  Save,
  X,
} from "lucide-react";
import {
  FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";

import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import {
  getInventoryItem,
  getInventoryItemBarcode,
  getInventoryItemBranchLimits,
  saveInventoryItemBranchLimits,
  updateInventoryItem,
  updateInventoryItemBranchLimit,
} from "../../services/inventoryService";
import type {
  BarcodePrintData,
  BranchStockLimitInput,
  BranchStockLimitRead,
  BranchStockLimitsResponse,
  InventoryItem,
  InventoryItemCreateInput,
  InventoryUnit,
} from "../../types/inventory";


type DetailTab = "details" | "limits";
type LimitDraft = BranchStockLimitRead & {
  maxDraft: string;
  minDraft: string;
  reorderDraft: string;
};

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


export default function InventoryItemDetailPage() {
  const { itemId } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<DetailTab>(
    searchParams.get("tab") === "limits" ? "limits" : "details",
  );
  const [item, setItem] = useState<InventoryItem | null>(null);
  const [limits, setLimits] = useState<BranchStockLimitsResponse | null>(null);
  const [limitDrafts, setLimitDrafts] = useState<LimitDraft[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoadingItem, setIsLoadingItem] = useState(true);
  const [isLoadingLimits, setIsLoadingLimits] = useState(false);
  const [isSavingAll, setIsSavingAll] = useState(false);
  const [savedBranchId, setSavedBranchId] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<InventoryItemCreateInput | null>(null);
  const [barcodeData, setBarcodeData] = useState<BarcodePrintData | null>(null);

  const basePath = location.pathname.startsWith("/admin")
    ? "/admin/inventory"
    : "/super-admin/inventory";

  async function loadItem() {
    if (!itemId) return;
    setIsLoadingItem(true);
    setError("");
    try {
      const response = await getInventoryItem(itemId);
      setItem(response);
      setEditForm({
        item_name: response.item_name,
        pack_description: response.pack_description,
        pack_size: normalizeDecimalInput(response.pack_size),
        unit: response.unit,
        price_per_unit: normalizeDecimalInput(response.price_per_unit),
      });
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Unable to load item.",
      );
    } finally {
      setIsLoadingItem(false);
    }
  }

  async function loadLimits() {
    if (!itemId) return;
    setIsLoadingLimits(true);
    setError("");
    try {
      const response = await getInventoryItemBranchLimits(itemId);
      setLimits(response);
      setLimitDrafts(response.limits.map(toDraft));
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load branch stock limits.",
      );
    } finally {
      setIsLoadingLimits(false);
    }
  }

  useEffect(() => {
    void loadItem();
  }, [itemId]);

  useEffect(() => {
    if (activeTab === "limits" && !limits) {
      void loadLimits();
    }
  }, [activeTab, limits]);

  const validationErrors = useMemo(() => {
    return limitDrafts.flatMap((draft) => {
      const errorMessage = validateLimitDraft(draft);
      return errorMessage ? [`${draft.branch_name}: ${errorMessage}`] : [];
    });
  }, [limitDrafts]);

  function updateDraft(branchId: string, field: keyof Pick<LimitDraft, "maxDraft" | "minDraft" | "reorderDraft">, value: string) {
    setLimitDrafts((current) =>
      current.map((draft) =>
        draft.branch_id === branchId ? { ...draft, [field]: value } : draft,
      ),
    );
  }

  async function saveRow(draft: LimitDraft) {
    if (!itemId || validateLimitDraft(draft)) return;
    setError("");
    setSuccess("");
    try {
      const response = await updateInventoryItemBranchLimit(itemId, draft.branch_id, {
        max_stock: draft.maxDraft,
        min_stock: draft.minDraft,
        reorder_point: draft.reorderDraft,
      });
      setLimits(response);
      setLimitDrafts(response.limits.map(toDraft));
      setSavedBranchId(draft.branch_id);
      setSuccess(`Stock limits saved for ${draft.branch_name}.`);
      window.setTimeout(() => setSavedBranchId(""), 1600);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to save branch stock limits.",
      );
    }
  }

  async function saveAll() {
    if (!itemId) return;
    const partialError = limitDrafts.find((draft) => {
      const values = [draft.minDraft, draft.reorderDraft, draft.maxDraft];
      const filled = values.filter((value) => value.trim()).length;
      return filled > 0 && filled < 3;
    });
    if (partialError || validationErrors.length > 0) {
      setError("Fix errors before saving.");
      return;
    }

    const payload: BranchStockLimitInput[] = limitDrafts
      .filter((draft) => hasCompleteLimitValues(draft))
      .map((draft) => ({
        branch_id: draft.branch_id,
        max_stock: draft.maxDraft,
        min_stock: draft.minDraft,
        reorder_point: draft.reorderDraft,
      }));
    setIsSavingAll(true);
    setError("");
    setSuccess("");
    try {
      const response = await saveInventoryItemBranchLimits(itemId, payload);
      setLimits(response);
      setLimitDrafts(response.limits.map(toDraft));
      setSuccess("Stock limits saved for all branches.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to save branch stock limits.",
      );
    } finally {
      setIsSavingAll(false);
    }
  }

  async function saveItemDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!itemId || !editForm) return;
    setError("");
    setSuccess("");
    try {
      const updated = await updateInventoryItem(itemId, editForm);
      setItem(updated);
      setIsEditing(false);
      setSuccess("Item details updated.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Unable to update item.",
      );
    }
  }

  async function openPrintModal() {
    if (!itemId) return;
    try {
      setBarcodeData(await getInventoryItemBarcode(itemId));
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Unable to load barcode.",
      );
    }
  }

  async function copyBarcode() {
    if (!item?.barcode) return;
    await navigator.clipboard.writeText(item.barcode);
    setSuccess(`Barcode ${item.barcode} copied.`);
  }

  return (
    <SuperAdminLayout title="Inventory Item" subtitle="Manage inventory item details.">
      <div className="space-y-6">
        <button
          className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
          type="button"
          onClick={() => navigate(basePath)}
        >
          <ArrowLeft size={16} />
          Back
        </button>

        {error ? <Alert tone="red">{error}</Alert> : null}
        {success ? <Alert tone="green">{success}</Alert> : null}

        {isLoadingItem ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="h-8 w-72 animate-pulse rounded bg-gray-100" />
            <div className="mt-3 h-4 w-96 animate-pulse rounded bg-gray-100" />
          </div>
        ) : item ? (
          <>
            <header className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
                    Inventory Item
                  </p>
                  <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-gray-950">
                    {item.item_name}
                  </h1>
                  <p className="mt-2 text-sm font-semibold text-gray-500">
                    {item.pack_description}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill active={item.is_active} />
                  <span className="rounded-xl bg-gray-100 px-3 py-1.5 font-mono text-sm font-extrabold text-gray-800">
                    {item.barcode}
                  </span>
                  <button
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
                    type="button"
                    onClick={copyBarcode}
                  >
                    <Copy size={16} />
                  </button>
                </div>
              </div>
            </header>

            <div className="rounded-2xl border border-gray-200 bg-white p-2 shadow-sm">
              <div className="grid gap-2 sm:grid-cols-2">
                <TabButton
                  active={activeTab === "details"}
                  label="Item Details"
                  onClick={() => setActiveTab("details")}
                />
                <TabButton
                  active={activeTab === "limits"}
                  badge={
                    <LimitCountBadge
                      configured={limits?.configured_branches ?? item.branches_configured ?? 0}
                      total={limits?.total_branches ?? item.total_branches ?? 0}
                    />
                  }
                  label="Branch Stock Limits"
                  onClick={() => setActiveTab("limits")}
                />
              </div>
            </div>

            {activeTab === "details" ? (
              <ItemDetailsTab
                editForm={editForm}
                isEditing={isEditing}
                item={item}
                onCancelEdit={() => {
                  setIsEditing(false);
                  setEditForm({
                    item_name: item.item_name,
                    pack_description: item.pack_description,
                    pack_size: normalizeDecimalInput(item.pack_size),
                    unit: item.unit,
                    price_per_unit: normalizeDecimalInput(item.price_per_unit),
                  });
                }}
                onEdit={() => setIsEditing(true)}
                onFormChange={setEditForm}
                onPrint={openPrintModal}
                onSave={saveItemDetails}
              />
            ) : (
              <BranchLimitsTab
                drafts={limitDrafts}
                isLoading={isLoadingLimits}
                isSavingAll={isSavingAll}
                savedBranchId={savedBranchId}
                unit={limits?.unit ?? item.unit}
                validationErrors={validationErrors}
                onSaveAll={saveAll}
                onSaveRow={saveRow}
                onUpdateDraft={updateDraft}
              />
            )}
          </>
        ) : null}

        {barcodeData ? (
          <BarcodePrintModal
            data={barcodeData}
            onClose={() => setBarcodeData(null)}
            onPrint={() => window.print()}
          />
        ) : null}
      </div>
    </SuperAdminLayout>
  );
}


function ItemDetailsTab({
  editForm,
  isEditing,
  item,
  onCancelEdit,
  onEdit,
  onFormChange,
  onPrint,
  onSave,
}: {
  editForm: InventoryItemCreateInput | null;
  isEditing: boolean;
  item: InventoryItem;
  onCancelEdit: () => void;
  onEdit: () => void;
  onFormChange: (form: InventoryItemCreateInput) => void;
  onPrint: () => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <section className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
              Item Information
            </p>
            <h2 className="mt-1 text-xl font-extrabold text-gray-950">Item Details</h2>
          </div>
          {!isEditing ? (
            <button
              className="inline-flex items-center gap-2 rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white hover:bg-[#A93226]"
              type="button"
              onClick={onEdit}
            >
              <Pencil size={16} />
              Edit Item Details
            </button>
          ) : null}
        </div>

        {isEditing && editForm ? (
          <form className="mt-5 grid gap-4 md:grid-cols-2" onSubmit={onSave}>
            <FormInput
              label="Item Name"
              value={editForm.item_name}
              onChange={(value) => onFormChange({ ...editForm, item_name: value })}
            />
            <FormInput
              label="Pack Description"
              value={editForm.pack_description}
              onChange={(value) =>
                onFormChange({ ...editForm, pack_description: value })
              }
            />
            <FormInput
              label="Pack Size"
              step="0.01"
              type="number"
              value={editForm.pack_size}
              onChange={(value) => onFormChange({ ...editForm, pack_size: value })}
            />
            <label className="grid gap-2 text-sm font-bold text-gray-700">
              Unit
              <select
                className="h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-900 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                value={editForm.unit}
                onChange={(event) =>
                  onFormChange({
                    ...editForm,
                    unit: event.target.value as InventoryUnit,
                  })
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
              label="Price per Unit"
              step="0.01"
              type="number"
              value={editForm.price_per_unit}
              onChange={(value) =>
                onFormChange({ ...editForm, price_per_unit: value })
              }
            />
            <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
              <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
                Barcode
              </p>
              <p className="mt-1 font-mono text-sm font-bold text-gray-950">
                {item.barcode} · Cannot be changed
              </p>
            </div>
            <div className="flex justify-end gap-3 md:col-span-2">
              <button
                className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-bold text-gray-700 hover:bg-gray-50"
                type="button"
                onClick={onCancelEdit}
              >
                Cancel
              </button>
              <button
                className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white hover:bg-[#A93226]"
                type="submit"
              >
                Save Changes
              </button>
            </div>
          </form>
        ) : (
          <dl className="mt-5 grid gap-4 md:grid-cols-2">
            <DetailRow label="Item Name" value={item.item_name} />
            <DetailRow label="Pack Description" value={item.pack_description} />
            <DetailRow
              label="Pack Size"
              value={`${formatDecimal(item.pack_size)} ${formatUnit(item.unit)}`}
            />
            <DetailRow label="Price per Unit" value={formatCurrency(item.price_per_unit, item.currency)} />
            <DetailRow label="Status" value={item.is_active ? "Active" : "Inactive"} />
            <DetailRow label="Created" value={formatDateTime(item.created_at)} />
            <DetailRow label="Updated" value={formatDateTime(item.updated_at)} />
          </dl>
        )}
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-5 text-center shadow-sm">
        <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
          Barcode
        </p>
        {item.barcode ? <LargeBarcode value={item.barcode} /> : null}
        <p className="mt-2 font-mono text-lg font-extrabold text-gray-950">
          {item.barcode}
        </p>
        <button
          className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white hover:bg-[#A93226]"
          type="button"
          onClick={onPrint}
        >
          <Printer size={16} />
          Print Label
        </button>
      </div>
    </section>
  );
}


function BranchLimitsTab({
  drafts,
  isLoading,
  isSavingAll,
  onSaveAll,
  onSaveRow,
  onUpdateDraft,
  savedBranchId,
  unit,
  validationErrors,
}: {
  drafts: LimitDraft[];
  isLoading: boolean;
  isSavingAll: boolean;
  onSaveAll: () => void;
  onSaveRow: (draft: LimitDraft) => void;
  onUpdateDraft: (
    branchId: string,
    field: keyof Pick<LimitDraft, "maxDraft" | "minDraft" | "reorderDraft">,
    value: string,
  ) => void;
  savedBranchId: string;
  unit: InventoryUnit;
  validationErrors: string[];
}) {
  const configuredCount = drafts.filter((draft) => draft.is_configured).length;
  const totalCount = drafts.length;

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-xl font-extrabold text-gray-950">
            Branch Stock Limits
          </h2>
          <p className="mt-1 text-sm font-semibold text-gray-500">
            Set minimum, reorder point, and maximum stock levels for each branch.
          </p>
          <span className="mt-3 inline-flex rounded-full bg-[#E8B96A]/15 px-3 py-1 text-xs font-extrabold text-[#3D0F0F]">
            Unit: {formatUnit(unit)}
          </span>
        </div>
        <button
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white hover:bg-[#A93226] disabled:opacity-60"
          disabled={isSavingAll || isLoading}
          type="button"
          onClick={onSaveAll}
        >
          <Save size={16} />
          {isSavingAll ? "Saving..." : "Save All Changes"}
        </button>
      </div>

      {!isLoading ? (
        <LimitStatusBanner configured={configuredCount} total={totalCount} />
      ) : null}

      {validationErrors.length ? (
        <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3">
          <p className="text-sm font-extrabold text-red-700">Fix errors before saving</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm font-semibold text-red-700">
            {validationErrors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      ) : drafts.some(hasCompleteLimitValues) ? (
        <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700">
          All limits are valid. Ready to save.
        </div>
      ) : null}

      <div className="mt-5 overflow-x-auto">
        {isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2, 3].map((item) => (
              <div className="h-14 animate-pulse rounded-xl bg-gray-100" key={item} />
            ))}
          </div>
        ) : drafts.length === 0 ? (
          <div className="py-14 text-center">
            <GitBranch className="mx-auto text-[#C0392B]" size={38} />
            <h3 className="mt-3 text-base font-extrabold text-gray-950">
              No branches configured in the system yet
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              Add branches first to set stock limits.
            </p>
          </div>
        ) : (
          <table className="min-w-[980px] w-full divide-y divide-gray-200 text-left">
            <thead className="bg-gray-50">
              <tr>
                <TableHead>Branch</TableHead>
                <TableHead>Min Stock</TableHead>
                <TableHead>Reorder Point</TableHead>
                <TableHead>Max Stock</TableHead>
                <TableHead>Visual Range</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Action</TableHead>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {drafts.map((draft) => {
                const rowError = validateLimitDraft(draft);
                return (
                  <tr className="align-top" key={draft.branch_id}>
                    <td className="px-4 py-4">
                      <p className="text-sm font-extrabold text-gray-950">
                        {draft.branch_name}
                      </p>
                      <p className="mt-1 text-xs font-semibold text-gray-500">
                        {draft.branch_code}
                        {draft.city ? ` · ${draft.city}` : ""}
                      </p>
                    </td>
                    <LimitInputCell
                      error={rowError}
                      field="minDraft"
                      value={draft.minDraft}
                      unit={unit}
                      onChange={(value) => onUpdateDraft(draft.branch_id, "minDraft", value)}
                    />
                    <LimitInputCell
                      error={rowError}
                      field="reorderDraft"
                      value={draft.reorderDraft}
                      unit={unit}
                      onChange={(value) => onUpdateDraft(draft.branch_id, "reorderDraft", value)}
                    />
                    <LimitInputCell
                      error={rowError}
                      field="maxDraft"
                      value={draft.maxDraft}
                      unit={unit}
                      onChange={(value) => onUpdateDraft(draft.branch_id, "maxDraft", value)}
                    />
                    <td className="px-4 py-4">
                      <VisualRange draft={draft} unit={unit} />
                    </td>
                    <td className="px-4 py-4">
                      <LimitRowStatus draft={draft} rowError={rowError} />
                    </td>
                    <td className="px-4 py-4">
                      <button
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 text-gray-600 transition hover:bg-gray-50 disabled:opacity-40"
                        disabled={Boolean(rowError) || !hasCompleteLimitValues(draft)}
                        type="button"
                        onClick={() => onSaveRow(draft)}
                      >
                        {savedBranchId === draft.branch_id ? (
                          <Check className="text-emerald-600" size={16} />
                        ) : (
                          <Save size={16} />
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}


function LimitInputCell({
  onChange,
  unit,
  value,
}: {
  error: string | null;
  field: string;
  onChange: (value: string) => void;
  unit: InventoryUnit;
  value: string;
}) {
  return (
    <td className="px-4 py-4">
      <div className="flex items-center gap-2">
        <input
          className="h-10 w-24 rounded-xl border border-gray-200 px-3 text-sm font-bold text-gray-900 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
          min={0}
          step="0.01"
          type="number"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <span className="text-xs font-bold text-gray-500">{formatUnit(unit)}</span>
      </div>
    </td>
  );
}


function VisualRange({ draft, unit }: { draft: LimitDraft; unit: InventoryUnit }) {
  if (validateLimitDraft(draft) || !hasCompleteLimitValues(draft)) {
    return <p className="text-sm font-semibold text-gray-400">Set values to see range</p>;
  }
  return (
    <div className="min-w-[220px]">
      <div className="grid h-2 overflow-hidden rounded-full bg-gray-100 grid-cols-3">
        <div className="bg-red-400" />
        <div className="bg-amber-400" />
        <div className="bg-emerald-500" />
      </div>
      <p className="mt-2 text-xs font-semibold text-gray-500">
        Min: {draft.minDraft} {formatUnit(unit)} · Reorder: {draft.reorderDraft}{" "}
        {formatUnit(unit)} · Max: {draft.maxDraft} {formatUnit(unit)}
      </p>
    </div>
  );
}


function LimitRowStatus({
  draft,
  rowError,
}: {
  draft: LimitDraft;
  rowError: string | null;
}) {
  if (!draft.minDraft && !draft.reorderDraft && !draft.maxDraft) {
    return <Badge tone="gray">Not Set</Badge>;
  }
  if (rowError) {
    return <Badge tone="amber">Incomplete</Badge>;
  }
  return <Badge tone="green">Configured</Badge>;
}


function LimitStatusBanner({
  configured,
  total,
}: {
  configured: number;
  total: number;
}) {
  if (total === 0) return null;
  if (configured === total) {
    return <Alert tone="green">All branches have stock limits configured.</Alert>;
  }
  if (configured === 0) {
    return (
      <Alert tone="red">
        No branches have stock limits set. Stock alerts will not work until limits are configured.
      </Alert>
    );
  }
  return <Alert tone="amber">{total - configured} branches need stock limits configured.</Alert>;
}


function TabButton({
  active,
  badge,
  label,
  onClick,
}: {
  active: boolean;
  badge?: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={[
        "inline-flex h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold transition",
        active
          ? "bg-[#C0392B] text-white shadow-sm"
          : "bg-white text-gray-600 hover:bg-gray-50",
      ].join(" ")}
      type="button"
      onClick={onClick}
    >
      {label}
      {badge}
    </button>
  );
}


function LimitCountBadge({
  configured,
  total,
}: {
  configured: number;
  total: number;
}) {
  const tone = total > 0 && configured === total ? "green" : configured === 0 ? "red" : "amber";
  return <Badge tone={tone}>{configured}/{total}</Badge>;
}


function Badge({
  children,
  tone,
}: {
  children: ReactNode;
  tone: "amber" | "gray" | "green" | "red";
}) {
  const className =
    tone === "green"
      ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
      : tone === "red"
        ? "bg-red-50 text-red-700 ring-red-200"
        : tone === "amber"
          ? "bg-amber-50 text-amber-700 ring-amber-200"
          : "bg-gray-100 text-gray-600 ring-gray-200";
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold ring-1 ${className}`}>
      {children}
    </span>
  );
}


function Alert({ children, tone }: { children: ReactNode; tone: "amber" | "green" | "red" }) {
  const className =
    tone === "green"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : tone === "amber"
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : "border-red-200 bg-red-50 text-red-700";
  return (
    <div className={`mt-4 rounded-2xl border px-4 py-3 text-sm font-bold ${className}`}>
      {children}
    </div>
  );
}


function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
      <dt className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
        {label}
      </dt>
      <dd className="mt-1 text-sm font-bold text-gray-950">{value}</dd>
    </div>
  );
}


function FormInput({
  label,
  onChange,
  step,
  type = "text",
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  step?: string;
  type?: string;
  value: string;
}) {
  return (
    <label className="grid gap-2 text-sm font-bold text-gray-700">
      {label}
      <input
        className="h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-900 outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
        step={step}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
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


function TableHead({ children }: { children: string }) {
  return (
    <th className="whitespace-nowrap px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-gray-500">
      {children}
    </th>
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


function BarcodePrintModal({
  data,
  onClose,
  onPrint,
}: {
  data: BarcodePrintData;
  onClose: () => void;
  onPrint: () => void;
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


function toDraft(limit: BranchStockLimitRead): LimitDraft {
  return {
    ...limit,
    maxDraft: limit.max_stock ?? "",
    minDraft: limit.min_stock ?? "",
    reorderDraft: limit.reorder_point ?? "",
  };
}


function validateLimitDraft(draft: LimitDraft): string | null {
  const values = [draft.minDraft, draft.reorderDraft, draft.maxDraft];
  const filled = values.filter((value) => value.trim()).length;
  if (filled === 0) return null;
  if (filled < 3) return "Minimum, reorder point, and maximum stock are required.";
  const min = Number(draft.minDraft);
  const reorder = Number(draft.reorderDraft);
  const max = Number(draft.maxDraft);
  if ([min, reorder, max].some((value) => Number.isNaN(value))) {
    return "Stock limits must be valid decimal values.";
  }
  if (min < 0) return "Minimum stock must be greater than or equal to 0.";
  if (reorder <= min) return "Reorder point must be greater than minimum stock.";
  if (max <= reorder) return "Maximum stock must be greater than reorder point.";
  return null;
}


function hasCompleteLimitValues(draft: LimitDraft) {
  return Boolean(draft.minDraft && draft.reorderDraft && draft.maxDraft);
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


function formatDateTime(value?: string | null) {
  if (!value) return "Not set";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}
