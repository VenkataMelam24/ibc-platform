import {
  Calendar,
  Euro,
  Eye,
  GitBranch,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  Settings,
  Store,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import BranchFormModal from "../../components/BranchFormModal";
import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import { createBranch, listBranches } from "../../services/branchService";
import type { BranchDetail, BranchListItem, BranchPayload } from "../../types/branch";


type BranchCardData = BranchListItem &
  Partial<
    Pick<
      BranchDetail,
      | "address"
      | "branch_type"
      | "country"
      | "email"
      | "monthly_rent"
      | "opening_date"
      | "phone"
    >
  >;


export default function BranchesPage() {
  const navigate = useNavigate();
  const [branches, setBranches] = useState<BranchListItem[]>([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  async function loadBranches() {
    setIsLoading(true);
    setError("");
    try {
      setBranches(await listBranches());
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load branches.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadBranches();
  }, []);

  async function handleCreate(payload: BranchPayload) {
    setIsSaving(true);
    setError("");
    try {
      const branch = await createBranch(payload);
      setIsModalOpen(false);
      navigate(`/super-admin/branches/${branch.id}`);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to create branch.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  const filteredBranches = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return branches;

    return branches.filter((branch) => {
      const searchableBranch = branch as BranchCardData;
      return [
        searchableBranch.name,
        searchableBranch.code,
        searchableBranch.city,
        searchableBranch.country,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [branches, searchQuery]);

  return (
    <SuperAdminLayout
      title="Branches"
      subtitle="Manage IBC branch locations and operational setup."
    >
      <div className="space-y-6">
        <section className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-3xl font-extrabold tracking-tight text-[#111827]">
                Branches
              </h2>
              <span className="rounded-full border border-[#E8B96A]/30 bg-[#E8B96A]/10 px-3 py-1 text-xs font-extrabold text-[#3D0F0F]">
                {branches.length} branch{branches.length === 1 ? "" : "es"}
              </span>
            </div>
            <p className="mt-2 text-sm font-medium text-[#6B7280]">
              Manage and monitor all IBC locations
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="relative block sm:w-80">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280]"
                size={18}
              />
              <input
                className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 text-sm font-medium text-[#111827] shadow-sm outline-none transition placeholder:text-[#6B7280] focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/25"
                placeholder="Search branches..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </label>
            <button
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#A93226]"
              type="button"
              onClick={() => setIsModalOpen(true)}
            >
              <Plus size={18} />
              Add Branch
            </button>
          </div>
        </section>

        {error ? (
          <section className="rounded-2xl border border-[#C0392B]/25 bg-[#C0392B]/10 p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-extrabold text-[#C0392B]">
                  Unable to load branches
                </h3>
                <p className="mt-1 text-sm text-[#6B7280]">{error}</p>
              </div>
              <button
                className="inline-flex h-10 items-center justify-center rounded-xl bg-[#C0392B] px-4 text-sm font-bold text-white transition hover:bg-[#A93226]"
                type="button"
                onClick={loadBranches}
              >
                Retry
              </button>
            </div>
          </section>
        ) : null}

        {isLoading ? (
          <LoadingGrid />
        ) : branches.length === 0 ? (
          <EmptyState
            description="Add the first IBC branch to begin operational setup."
            title="No branches created yet."
          />
        ) : filteredBranches.length === 0 ? (
          <EmptyState
            actionLabel="Clear Search"
            description="Try adjusting your search or add a new branch."
            title="No branches found"
            onAction={() => setSearchQuery("")}
          />
        ) : (
          <section className="grid gap-5 xl:grid-cols-2">
            {filteredBranches.map((branch) => (
              <BranchCard branch={branch as BranchCardData} key={branch.id} />
            ))}
          </section>
        )}
      </div>

      {isModalOpen ? (
        <BranchFormModal
          isSaving={isSaving}
          mode="create"
          onClose={() => setIsModalOpen(false)}
          onSubmit={handleCreate}
        />
      ) : null}
    </SuperAdminLayout>
  );
}


function BranchCard({ branch }: { branch: BranchCardData }) {
  return (
    <article className="rounded-[20px] border border-black/[0.06] bg-white p-6 shadow-[0_2px_8px_rgba(0,0,0,0.06)] transition duration-200 hover:-translate-y-0.5 hover:border-[#C0392B]/30 hover:shadow-[0_10px_28px_rgba(0,0,0,0.08)]">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-extrabold text-[#111827]">
            {branch.name}
          </h3>
          <p className="mt-1 font-mono text-xs font-bold uppercase tracking-wide text-[#6B7280]">
            {branch.code}
          </p>
        </div>
        <StatusBadge isActive={branch.is_active} />
      </div>

      <div className="mt-5 space-y-3">
        <p className="flex items-center gap-2 text-sm font-medium text-[#6B7280]">
          <MapPin className="shrink-0 text-[#C0392B]" size={17} />
          <span className="truncate">
            {branch.city}
            {branch.country ? `, ${branch.country}` : ""}
          </span>
        </p>
        {branch.address ? (
          <p className="line-clamp-2 text-sm leading-6 text-[#6B7280]">
            {branch.address}
          </p>
        ) : null}
      </div>

      <div className="my-5 h-px bg-gray-100" />

      <section className="grid gap-3 sm:grid-cols-2">
        <DetailItem
          icon={Store}
          label="Branch Type"
          value={formatBranchType(branch.branch_type)}
        />
        <DetailItem
          icon={Calendar}
          label="Opening Date"
          value={formatDate(branch.opening_date)}
        />
        <DetailItem
          icon={Euro}
          label="Monthly Rent"
          value={formatMoney(branch.monthly_rent)}
        />
        <DetailItem icon={Phone} label="Phone" value={branch.phone || "—"} />
        <DetailItem icon={Mail} label="Email" value={branch.email || "—"} />
      </section>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Link
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-extrabold text-[#111827] transition hover:border-[#C0392B]/30 hover:bg-[#C0392B]/[0.03]"
          to={`/super-admin/branches/${branch.id}`}
        >
          <Eye size={17} />
          View Details
        </Link>
        <Link
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-extrabold text-white transition hover:bg-[#A93226]"
          to={`/super-admin/branches/${branch.id}`}
        >
          <Settings size={17} />
          Manage
        </Link>
      </div>
    </article>
  );
}


function DetailItem({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-[#F8F9FA] p-3">
      <div className="flex items-center gap-2">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#E8B96A]/15 text-[#3D0F0F]">
          <Icon size={16} />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#6B7280]">
            {label}
          </p>
          <p className="mt-0.5 truncate text-sm font-bold text-[#111827]">
            {value}
          </p>
        </div>
      </div>
    </div>
  );
}


function LoadingGrid() {
  return (
    <section className="grid gap-5 xl:grid-cols-2">
      {[0, 1, 2, 3].map((item) => (
        <article
          className="h-72 animate-pulse rounded-[20px] border border-gray-100 bg-white p-6 shadow-[0_2px_8px_rgba(0,0,0,0.06)]"
          key={item}
        >
          <div className="flex items-start justify-between">
            <div>
              <div className="h-5 w-44 rounded bg-gray-200" />
              <div className="mt-3 h-3 w-24 rounded bg-gray-100" />
            </div>
            <div className="h-7 w-20 rounded-full bg-gray-100" />
          </div>
          <div className="mt-8 h-4 w-64 rounded bg-gray-100" />
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            <div className="h-16 rounded-2xl bg-gray-100" />
            <div className="h-16 rounded-2xl bg-gray-100" />
            <div className="h-16 rounded-2xl bg-gray-100" />
            <div className="h-16 rounded-2xl bg-gray-100" />
          </div>
        </article>
      ))}
    </section>
  );
}


function EmptyState({
  actionLabel,
  description,
  onAction,
  title,
}: {
  actionLabel?: string;
  description: string;
  onAction?: () => void;
  title: string;
}) {
  return (
    <section className="rounded-[20px] border border-dashed border-gray-200 bg-white px-6 py-12 text-center shadow-sm">
      <GitBranch className="mx-auto text-[#C0392B]" size={38} />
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


function StatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={[
        "inline-flex shrink-0 rounded-full px-3 py-1 text-xs font-extrabold ring-1",
        isActive
          ? "bg-[#27AE60]/10 text-[#1E874B] ring-[#27AE60]/20"
          : "bg-gray-100 text-[#6B7280] ring-gray-200",
      ].join(" ")}
    >
      {isActive ? "Active" : "Inactive"}
    </span>
  );
}


function formatDate(value?: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
  }).format(new Date(`${value}T00:00:00`));
}


function formatMoney(value?: string | null) {
  if (!value) return "—";
  const numericValue = Number(value);
  if (Number.isNaN(numericValue)) return value;
  return new Intl.NumberFormat("en-DE", {
    currency: "EUR",
    maximumFractionDigits: 0,
    style: "currency",
  }).format(numericValue);
}


function formatBranchType(value?: string | null) {
  if (!value) return "—";
  return value
    .split("_")
    .map((part) => part[0] + part.slice(1).toLowerCase())
    .join(" ");
}
