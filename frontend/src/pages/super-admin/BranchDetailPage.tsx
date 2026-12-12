import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";

import BranchFormModal from "../../components/BranchFormModal";
import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import {
  getBranch,
  updateBranch,
  updateBranchStatus,
} from "../../services/branchService";
import type { AssignedBranchUser, BranchDetail, BranchPayload } from "../../types/branch";
import type { UserStatus } from "../../types/user";


const dayNames = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export default function BranchDetailPage() {
  const { branchId } = useParams();
  const [branch, setBranch] = useState<BranchDetail | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    async function loadBranch() {
      if (!branchId) {
        return;
      }

      setIsLoading(true);
      setError("");
      try {
        setBranch(await getBranch(branchId));
      } catch (caughtError) {
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load branch.",
        );
      } finally {
        setIsLoading(false);
      }
    }

    loadBranch();
  }, [branchId]);

  async function handleUpdate(payload: BranchPayload) {
    if (!branch) {
      return;
    }

    setIsSaving(true);
    setError("");
    try {
      setBranch(await updateBranch(branch.id, payload));
      setIsEditOpen(false);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update branch.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleStatusToggle() {
    if (!branch) {
      return;
    }

    setIsSaving(true);
    setError("");
    try {
      setBranch(await updateBranchStatus(branch.id, !branch.is_active));
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update branch status.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <SuperAdminLayout
      title={branch?.name ?? "Branch Profile"}
      subtitle="View and manage branch setup, hours, people, and financial basics."
    >
      <Link
        className="mb-5 inline-flex text-sm font-semibold text-neutral-600 hover:text-neutral-950"
        to="/super-admin/branches"
      >
        Back to Branches
      </Link>

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {isLoading ? (
        <div className="rounded-lg border border-neutral-200 bg-white px-5 py-10 text-center text-sm text-neutral-500">
          Loading branch profile
        </div>
      ) : branch ? (
        <div className="space-y-6">
          <section className="rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-2xl font-semibold">{branch.name}</h2>
                  <StatusBadge isActive={branch.is_active} />
                </div>
                <p className="mt-2 text-sm font-medium text-neutral-500">
                  Branch Code: {branch.code}
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-semibold hover:bg-neutral-100"
                  type="button"
                  onClick={() => setIsEditOpen(true)}
                >
                  Edit
                </button>
                <button
                  className="rounded-md bg-neutral-950 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isSaving}
                  type="button"
                  onClick={handleStatusToggle}
                >
                  {branch.is_active ? "Deactivate" : "Activate"}
                </button>
              </div>
            </div>
          </section>

          <section className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
            <InfoCard title="Basic Information">
              <DetailGrid
                items={[
                  ["Address", branch.address],
                  ["City", branch.city],
                  ["Country", branch.country],
                  ["Timezone", branch.timezone],
                  ["Phone", branch.phone],
                  ["Email", branch.email],
                  ["Google Maps URL", branch.google_maps_url],
                  ["Opening Date", branch.opening_date],
                  ["Branch Type", branch.branch_type],
                  ["Internal Notes", branch.internal_notes],
                ]}
              />
            </InfoCard>

            <InfoCard title="Financial Setup">
              <DetailGrid
                items={[
                  ["Monthly Rent", formatMoney(branch.monthly_rent)],
                  [
                    "Monthly Fixed Cost Estimate",
                    formatMoney(branch.monthly_fixed_cost_estimate),
                  ],
                ]}
              />
            </InfoCard>
          </section>

          <InfoCard title="Opening Hours">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {branch.opening_hours.map((hour) => (
                <div
                  className="rounded-md border border-neutral-200 bg-neutral-50 p-4"
                  key={hour.day_of_week}
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-semibold">{dayNames[hour.day_of_week - 1]}</p>
                    <span className="text-xs font-semibold text-neutral-500">
                      {hour.is_closed ? "Closed" : "Open"}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-neutral-600">
                    {hour.is_closed
                      ? "No service"
                      : `${hour.opening_time ?? "--:--"} to ${
                          hour.closing_time ?? "--:--"
                        }`}
                  </p>
                </div>
              ))}
            </div>
          </InfoCard>

          <InfoCard title="Assigned People">
            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
              <AssignedRoleGroup
                emptyText="No Branch Manager assigned yet."
                label="Branch Manager"
                users={branch.branch_managers}
              />
              <AssignedRoleGroup
                emptyText="No Operations Manager assigned yet."
                label="Operations Managers"
                users={branch.operations_managers}
              />
              <AssignedRoleGroup
                emptyText="No Stakeholders assigned yet."
                label="Stakeholders"
                showOwnership
                users={branch.stakeholders}
              />
              <AssignedRoleGroup
                emptyText="No Staff assigned yet."
                label={`Staff (${branch.staff_count})`}
                users={branch.staff}
              />
            </div>
          </InfoCard>
        </div>
      ) : null}

      {isEditOpen && branch ? (
        <BranchFormModal
          branch={branch}
          isSaving={isSaving}
          mode="edit"
          onClose={() => setIsEditOpen(false)}
          onSubmit={handleUpdate}
        />
      ) : null}
    </SuperAdminLayout>
  );
}


function StatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={[
        "inline-flex rounded-full px-2.5 py-1 text-xs font-semibold",
        isActive
          ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
          : "bg-neutral-100 text-neutral-600 ring-1 ring-neutral-200",
      ].join(" ")}
    >
      {isActive ? "Active" : "Inactive"}
    </span>
  );
}


function InfoCard({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  return (
    <section className="rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
      <h3 className="text-lg font-semibold">{title}</h3>
      <div className="mt-4">{children}</div>
    </section>
  );
}


function DetailGrid({ items }: { items: [string, string | null | undefined][] }) {
  return (
    <dl className="grid gap-4 md:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            {label}
          </dt>
          <dd className="mt-1 break-words text-sm text-neutral-800">
            {value || "Not set"}
          </dd>
        </div>
      ))}
    </dl>
  );
}


function AssignedRoleGroup({
  emptyText,
  label,
  showOwnership,
  users,
}: {
  emptyText: string;
  label: string;
  showOwnership?: boolean;
  users: AssignedBranchUser[];
}) {
  return (
    <div className="rounded-md border border-neutral-200 bg-neutral-50 p-4">
      <p className="text-sm font-semibold">{label}</p>
      {users.length === 0 ? (
        <p className="mt-2 text-sm text-neutral-500">{emptyText}</p>
      ) : (
        <div className="mt-3 space-y-3">
          {users.map((user) => (
            <div className="rounded-md bg-white p-3 ring-1 ring-neutral-200" key={user.id}>
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold">{user.full_name}</p>
                <UserStatusBadge status={user.status} />
              </div>
              <p className="mt-1 break-words text-xs text-neutral-500">{user.email}</p>
              <p className="mt-1 text-xs text-neutral-500">
                {user.phone || "No phone set"}
              </p>
              {showOwnership && user.ownership_percentage ? (
                <p className="mt-2 inline-flex rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200">
                  Ownership {user.ownership_percentage}%
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


function formatMoney(value: string | null): string | null {
  return value ? `EUR ${value}` : null;
}


function UserStatusBadge({ status }: { status: UserStatus }) {
  const styles: Record<UserStatus, string> = {
    INVITED: "bg-amber-50 text-amber-700 ring-amber-200",
    ACTIVE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    INACTIVE: "bg-neutral-100 text-neutral-600 ring-neutral-200",
  };

  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${styles[status]}`}>
      {status}
    </span>
  );
}
