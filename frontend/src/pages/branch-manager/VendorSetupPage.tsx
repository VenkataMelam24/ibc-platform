import {
  Building2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  User,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import {
  createInventoryVendor,
  getInventoryVendors,
  updateInventoryVendor,
} from "../../services/inventoryService";
import type { InventoryVendor, InventoryVendorInput } from "../../types/inventory";


const EMPTY_FORM: InventoryVendorInput = {
  vendor_name: "",
  contact_person: null,
  email: null,
  phone: null,
  address: null,
  tax_number: null,
  is_active: true,
  notes: null,
};


export default function VendorSetupPage() {
  const [vendors, setVendors] = useState<InventoryVendor[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<InventoryVendor | null>(null);

  async function loadVendors() {
    setIsLoading(true);
    setError("");
    try {
      const result = await getInventoryVendors();
      setVendors(result.items);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Unable to load vendors.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadVendors();
  }, []);

  const filteredVendors = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return vendors;
    return vendors.filter((v) =>
      [v.vendor_name, v.contact_person, v.email, v.phone]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(query)),
    );
  }, [vendors, searchQuery]);

  function openAdd() {
    setEditingVendor(null);
    setIsModalOpen(true);
  }

  function openEdit(vendor: InventoryVendor) {
    setEditingVendor(vendor);
    setIsModalOpen(true);
  }

  async function handleSave(input: InventoryVendorInput) {
    if (editingVendor) {
      await updateInventoryVendor(editingVendor.id, input);
    } else {
      await createInventoryVendor(input);
    }
    setIsModalOpen(false);
    await loadVendors();
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-3xl font-extrabold tracking-tight text-[#111827]">
              Vendors
            </h2>
            <span className="rounded-full border border-[#E8B96A]/30 bg-[#E8B96A]/10 px-3 py-1 text-xs font-extrabold text-[#3D0F0F]">
              {vendors.length} vendor{vendors.length === 1 ? "" : "s"}
            </span>
          </div>
          <p className="mt-2 text-sm font-medium text-[#6B7280]">
            Manage suppliers for direct procurement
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
              placeholder="Search vendors..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </label>
          <button
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#A93226]"
            type="button"
            onClick={openAdd}
          >
            <Plus size={18} />
            Add Vendor
          </button>
        </div>
      </section>

      {error ? (
        <section className="rounded-2xl border border-[#C0392B]/25 bg-[#C0392B]/10 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-extrabold text-[#C0392B]">Unable to load vendors</h3>
              <p className="mt-1 text-sm text-[#6B7280]">{error}</p>
            </div>
            <button
              className="inline-flex h-10 items-center justify-center rounded-xl bg-[#C0392B] px-4 text-sm font-bold text-white transition hover:bg-[#A93226]"
              type="button"
              onClick={() => { void loadVendors(); }}
            >
              Retry
            </button>
          </div>
        </section>
      ) : null}

      {isLoading ? (
        <LoadingGrid />
      ) : filteredVendors.length === 0 ? (
        <EmptyState
          description={
            searchQuery
              ? "Try a different search term."
              : "Add a vendor to get started with direct procurement."
          }
          title={searchQuery ? "No vendors found" : "No vendors yet"}
          actionLabel={searchQuery ? "Clear Search" : undefined}
          onAction={searchQuery ? () => setSearchQuery("") : undefined}
        />
      ) : (
        <section className="grid gap-5 xl:grid-cols-2">
          {filteredVendors.map((vendor) => (
            <VendorCard key={vendor.id} vendor={vendor} onEdit={openEdit} />
          ))}
        </section>
      )}

      {isModalOpen ? (
        <VendorModal
          vendor={editingVendor}
          onClose={() => setIsModalOpen(false)}
          onSave={handleSave}
        />
      ) : null}
    </div>
  );
}


function VendorCard({
  vendor,
  onEdit,
}: {
  vendor: InventoryVendor;
  onEdit: (vendor: InventoryVendor) => void;
}) {
  return (
    <article className="rounded-[20px] border border-black/[0.06] bg-white p-6 shadow-[0_2px_8px_rgba(0,0,0,0.06)] transition duration-200 hover:-translate-y-0.5 hover:border-[#C0392B]/30 hover:shadow-[0_10px_28px_rgba(0,0,0,0.08)]">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-extrabold text-[#111827]">
            {vendor.vendor_name}
          </h3>
          <p className="mt-1 text-xs font-semibold text-[#6B7280]">
            {vendor.linked_products_count} product{vendor.linked_products_count === 1 ? "" : "s"} linked
          </p>
        </div>
        <span
          className={[
            "inline-flex shrink-0 rounded-full px-3 py-1 text-xs font-extrabold ring-1",
            vendor.is_active
              ? "bg-[#27AE60]/10 text-[#1E874B] ring-[#27AE60]/20"
              : "bg-gray-100 text-[#6B7280] ring-gray-200",
          ].join(" ")}
        >
          {vendor.is_active ? "Active" : "Inactive"}
        </span>
      </div>

      <div className="mt-5 space-y-2.5">
        {vendor.contact_person ? (
          <p className="flex items-center gap-2 text-sm text-[#6B7280]">
            <User className="shrink-0 text-[#C0392B]" size={16} />
            <span className="truncate">{vendor.contact_person}</span>
          </p>
        ) : null}
        {vendor.phone ? (
          <p className="flex items-center gap-2 text-sm text-[#6B7280]">
            <Phone className="shrink-0 text-[#C0392B]" size={16} />
            <span className="truncate">{vendor.phone}</span>
          </p>
        ) : null}
        {vendor.email ? (
          <p className="flex items-center gap-2 text-sm text-[#6B7280]">
            <Mail className="shrink-0 text-[#C0392B]" size={16} />
            <span className="truncate">{vendor.email}</span>
          </p>
        ) : null}
        {vendor.address ? (
          <p className="flex items-center gap-2 text-sm text-[#6B7280]">
            <MapPin className="shrink-0 text-[#C0392B]" size={16} />
            <span className="line-clamp-2">{vendor.address}</span>
          </p>
        ) : null}
      </div>

      <div className="mt-5">
        <button
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white text-sm font-extrabold text-[#111827] transition hover:border-[#C0392B]/30 hover:bg-[#C0392B]/[0.03]"
          type="button"
          onClick={() => onEdit(vendor)}
        >
          <Pencil size={16} />
          Edit Vendor
        </button>
      </div>
    </article>
  );
}


function VendorModal({
  vendor,
  onClose,
  onSave,
}: {
  vendor: InventoryVendor | null;
  onClose: () => void;
  onSave: (input: InventoryVendorInput) => Promise<void>;
}) {
  const [form, setForm] = useState<InventoryVendorInput>(
    vendor
      ? {
          vendor_name: vendor.vendor_name,
          contact_person: vendor.contact_person ?? null,
          email: vendor.email ?? null,
          phone: vendor.phone ?? null,
          address: vendor.address ?? null,
          tax_number: vendor.tax_number ?? null,
          is_active: vendor.is_active,
          notes: vendor.notes ?? null,
        }
      : EMPTY_FORM,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.vendor_name.trim()) {
      setError("Vendor name is required.");
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      await onSave(form);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Failed to save vendor.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  function field(key: keyof InventoryVendorInput) {
    return String(form[key] ?? "");
  }

  function setField(key: keyof InventoryVendorInput, value: string | boolean) {
    setForm((prev) => ({ ...prev, [key]: value === "" ? null : value }));
  }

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
          <h2 className="text-lg font-extrabold text-[#111827]">
            {vendor ? "Edit Vendor" : "Add Vendor"}
          </h2>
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
          <FormField label="Vendor Name *">
            <input
              className={inputCls}
              placeholder="e.g. Fresh Farms Ltd"
              required
              value={field("vendor_name")}
              onChange={(e) => setField("vendor_name", e.target.value)}
            />
          </FormField>
          <FormField label="Contact Person">
            <input
              className={inputCls}
              placeholder="e.g. Ahmed Al-Rashid"
              value={field("contact_person")}
              onChange={(e) => setField("contact_person", e.target.value)}
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Email">
              <input
                className={inputCls}
                placeholder="vendor@example.com"
                type="email"
                value={field("email")}
                onChange={(e) => setField("email", e.target.value)}
              />
            </FormField>
            <FormField label="Phone">
              <input
                className={inputCls}
                placeholder="+971 50 123 4567"
                value={field("phone")}
                onChange={(e) => setField("phone", e.target.value)}
              />
            </FormField>
          </div>
          <FormField label="Address">
            <textarea
              className={`${inputCls} resize-none`}
              placeholder="Full address..."
              rows={2}
              value={field("address")}
              onChange={(e) => setField("address", e.target.value)}
            />
          </FormField>

          <label className="flex cursor-pointer items-center gap-3">
            <input
              checked={form.is_active}
              className="h-4 w-4 accent-[#C0392B]"
              type="checkbox"
              onChange={(e) => setField("is_active", e.target.checked)}
            />
            <span className="text-sm font-semibold text-[#111827]">Active vendor</span>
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
              {isSaving ? "Saving…" : vendor ? "Save Changes" : "Add Vendor"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


function FormField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-extrabold uppercase tracking-wide text-[#6B7280]">
        {label}
      </label>
      {children}
    </div>
  );
}


function LoadingGrid() {
  return (
    <section className="grid gap-5 xl:grid-cols-2">
      {[0, 1, 2, 3].map((i) => (
        <article
          className="h-48 animate-pulse rounded-[20px] border border-gray-100 bg-white p-6 shadow-[0_2px_8px_rgba(0,0,0,0.06)]"
          key={i}
        >
          <div className="h-5 w-44 rounded bg-gray-200" />
          <div className="mt-4 h-3 w-32 rounded bg-gray-100" />
          <div className="mt-4 h-3 w-48 rounded bg-gray-100" />
          <div className="mt-3 h-3 w-40 rounded bg-gray-100" />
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
      <Building2 className="mx-auto text-[#C0392B]" size={38} />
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
