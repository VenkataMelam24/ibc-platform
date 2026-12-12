import {
  CheckCircle2,
  Edit3,
  Plus,
  Search,
  RefreshCw,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";

import AvatarInitials from "../../components/ui/AvatarInitials";
import PageHeader from "../../components/ui/PageHeader";
import RoleBadge from "../../components/ui/RoleBadge";
import UIStatusBadge from "../../components/ui/StatusBadge";
import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import { listBranches } from "../../services/branchService";
import { useAuth } from "../../services/AuthContext";
import {
  inviteUser,
  listUsers,
  resendInvite,
  updateUserRoleAssignment,
  updateUser,
  updateUserMcpAccess,
  updateUserStatus,
} from "../../services/userService";
import type { UserRole } from "../../types/auth";
import type { BranchListItem } from "../../types/branch";
import type {
  UserBranchAssignmentInput,
  UserInvitePayload,
  UserInviteResponse,
  UserListItem,
  UserRoleAssignmentPayload,
  UserStatus,
  UserUpdatePayload,
} from "../../types/user";
import { getRoleDisplayName } from "../../utils/roleDisplay";


const lowerOperationalRoles: UserRole[] = [
  "OPERATIONS_MANAGER",
  "BRANCH_MANAGER",
  "STAKEHOLDER",
  "STAFF",
];

const roleLabels: Record<UserRole, string> = {
  SUPER_ADMIN: "Super User",
  IBC_ADMIN: "Admin",
  OPERATIONS_MANAGER: "Operations Manager",
  BRANCH_MANAGER: "Branch Manager",
  STAKEHOLDER: "Stakeholder",
  STAFF: "Staff",
};


export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<UserListItem[]>([]);
  const [branches, setBranches] = useState<BranchListItem[]>([]);
  const [error, setError] = useState("");
  const [inviteInfo, setInviteInfo] = useState<UserInviteResponse | null>(null);
  const [editingUser, setEditingUser] = useState<UserListItem | null>(null);
  const [assigningUser, setAssigningUser] = useState<UserListItem | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "ALL">("ALL");
  const [statusFilter, setStatusFilter] = useState<UserStatus | "ALL">("ALL");

  async function loadData() {
    setIsLoading(true);
    setError("");
    try {
      const [userList, branchList] = await Promise.all([listUsers(), listBranches()]);
      setUsers(userList);
      setBranches(branchList);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load users.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  const availableRoles = useMemo(() => {
    if (currentUser?.role === "SUPER_ADMIN") {
      return ["IBC_ADMIN", ...lowerOperationalRoles] as UserRole[];
    }
    return lowerOperationalRoles;
  }, [currentUser?.role]);

  const filteredUsers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return users.filter((targetUser) => {
      const matchesSearch =
        !query ||
        [
          targetUser.full_name,
          targetUser.email,
          targetUser.phone,
          ...targetUser.assigned_branches.flatMap((branch) => [
            branch.branch_name,
            branch.branch_code,
          ]),
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query));

      const matchesRole = roleFilter === "ALL" || targetUser.role === roleFilter;
      const matchesStatus =
        statusFilter === "ALL" || targetUser.status === statusFilter;

      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [roleFilter, searchQuery, statusFilter, users]);

  const hasActiveFilters =
    searchQuery.trim() !== "" || roleFilter !== "ALL" || statusFilter !== "ALL";

  function clearFilters() {
    setSearchQuery("");
    setRoleFilter("ALL");
    setStatusFilter("ALL");
  }

  async function handleInvite(payload: UserInvitePayload) {
    setIsSaving(true);
    setError("");
    try {
      const response = await inviteUser(payload);
      setInviteInfo(response);
      setIsAddOpen(false);
      await loadData();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to invite user.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleUpdate(payload: UserUpdatePayload) {
    if (!editingUser) {
      return;
    }

    setIsSaving(true);
    setError("");
    try {
      await updateUser(editingUser.id, payload);
      setEditingUser(null);
      await loadData();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update user.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRoleAssignment(payload: UserRoleAssignmentPayload) {
    if (!assigningUser) {
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      await updateUserRoleAssignment(assigningUser.id, payload);
      setAssigningUser(null);
      await loadData();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update role and branch assignment.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleStatusChange(targetUser: UserListItem) {
    setIsSaving(true);
    setError("");
    try {
      const nextStatus: UserStatus =
        targetUser.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
      await updateUserStatus(targetUser.id, nextStatus);
      await loadData();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update user status.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleMcpAccess(targetUser: UserListItem, enabled: boolean) {
    setIsSaving(true);
    setError("");
    try {
      await updateUserMcpAccess(targetUser.id, enabled);
      await loadData();
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unable to change Claude access.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleResendInvite(targetUser: UserListItem) {
    setIsSaving(true);
    setError("");
    try {
      setInviteInfo(await resendInvite(targetUser.id));
      await loadData();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to resend invite.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <SuperAdminLayout
      title="Users"
      subtitle="Invite and manage IBC admins, operations managers, branch managers, stakeholders, and staff."
    >
      <PageHeader
        title="Users"
        subtitle="Invite and manage IBC admins, operations managers, branch managers, stakeholders, and staff."
        meta={
          <span className="rounded-full bg-[#E8B96A]/20 px-3 py-1 text-xs font-semibold text-[#3D0F0F] ring-1 ring-[#E8B96A]/35">
            {hasActiveFilters
              ? `${filteredUsers.length} of ${users.length}`
              : users.length}{" "}
            user{(hasActiveFilters ? filteredUsers.length : users.length) === 1 ? "" : "s"}
          </span>
        }
        action={
          <button
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#C0392B] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#A93226]"
            type="button"
            onClick={() => setIsAddOpen(true)}
          >
            <Plus size={18} />
            Add User
          </button>
        }
      />

      <section className="mb-5 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm shadow-gray-900/5">
        <div className="grid gap-3 lg:grid-cols-[1fr_220px_180px_auto] lg:items-end">
          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-gray-500">
              Search
            </span>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                size={18}
              />
              <input
                className="h-11 w-full rounded-xl border border-gray-200 bg-[#F8F9FA] pl-10 pr-4 text-sm font-medium text-gray-950 outline-none transition placeholder:text-gray-400 focus:border-[#E8B96A]/70 focus:bg-white focus:ring-2 focus:ring-[#E8B96A]/25"
                placeholder="Search users, email, phone, branch..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </div>
          </label>

          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-gray-500">
              Role
            </span>
            <select
              className="h-11 w-full rounded-xl border border-gray-200 bg-[#F8F9FA] px-3 text-sm font-semibold text-gray-950 outline-none transition focus:border-[#E8B96A]/70 focus:bg-white focus:ring-2 focus:ring-[#E8B96A]/25"
              value={roleFilter}
              onChange={(event) =>
                setRoleFilter(event.target.value as UserRole | "ALL")
              }
            >
              <option value="ALL">All Roles</option>
              {Object.keys(roleLabels).map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-gray-500">
              Status
            </span>
            <select
              className="h-11 w-full rounded-xl border border-gray-200 bg-[#F8F9FA] px-3 text-sm font-semibold text-gray-950 outline-none transition focus:border-[#E8B96A]/70 focus:bg-white focus:ring-2 focus:ring-[#E8B96A]/25"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as UserStatus | "ALL")
              }
            >
              <option value="ALL">All Status</option>
              <option value="INVITED">INVITED</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
          </label>

          <button
            className="h-11 rounded-xl border border-gray-200 px-4 text-sm font-extrabold text-gray-700 transition hover:border-[#C0392B]/30 hover:bg-[#C0392B]/[0.03] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!hasActiveFilters}
            type="button"
            onClick={clearFilters}
          >
            Clear Filters
          </button>
        </div>
      </section>

      <section className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-gray-200 bg-white px-4 py-3 shadow-sm shadow-gray-900/5">
        <span className="mr-1 text-xs font-bold uppercase tracking-wide text-gray-500">
          Role legend
        </span>
        {(Object.keys(roleLabels) as UserRole[]).map((role) => (
          <RoleBadge key={role} role={role} />
        ))}
      </section>

      {error ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 shadow-sm">
          {error}
        </div>
      ) : null}

      {inviteInfo ? (
        <InviteInfoPanel inviteInfo={inviteInfo} onClose={() => setInviteInfo(null)} />
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-[0_1px_3px_rgba(0,0,0,0.08),0_8px_24px_rgba(0,0,0,0.04)]">
        <div className="hidden grid-cols-[1.3fr_0.75fr_0.6fr_1.1fr_0.7fr_0.65fr_1.1fr] border-b border-gray-200 bg-gray-50/80 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-gray-500 xl:grid">
          <div>User</div>
          <div>Role</div>
          <div>Status</div>
          <div>Assigned Branches</div>
          <div>Last Active</div>
          <div title="Claude (all tools) for admins and managers a super user turns on. Alexa works for everyone.">Claude</div>
          <div className="text-right">Actions</div>
        </div>

        {isLoading ? (
          <LoadingRows />
        ) : users.length === 0 ? (
          <UserEmptyState
            description="Invite your first user to get started."
            title="No users found"
          />
        ) : filteredUsers.length === 0 ? (
          <UserEmptyState
            actionLabel="Clear Filters"
            description="Try adjusting your filters or search term."
            title="No users found"
            onAction={clearFilters}
          />
        ) : (
          filteredUsers.map((targetUser) => {
            const manageable = canManageUser(currentUser?.role, targetUser.role);
            const isCurrentUser = currentUser?.id === targetUser.id;
            return (
              <article
                className="grid min-h-16 gap-3 border-b border-gray-100 px-5 py-4 transition last:border-b-0 hover:bg-[#C0392B]/[0.03] xl:grid-cols-[1.3fr_0.75fr_0.6fr_1.1fr_0.7fr_0.65fr_1.1fr] xl:items-center"
                key={targetUser.id}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <AvatarInitials
                    imageUrl={targetUser.profile_image_url}
                    name={targetUser.full_name}
                  />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-gray-950">
                      {targetUser.full_name}
                    </p>
                    <p className="truncate text-sm text-gray-500">
                      {targetUser.email}
                    </p>
                  </div>
                </div>
                <div>
                  <RoleBadge role={targetUser.role} />
                </div>
                <div>
                  <UIStatusBadge status={targetUser.status} />
                </div>
                <div className="text-sm text-gray-600">
                  {formatAssignments(targetUser)}
                </div>
                <div className="text-sm font-medium text-gray-500">
                  {formatLastActive(targetUser)}
                </div>
                <div>
                  <McpAccessSwitch
                    canChange={currentUser?.role === "SUPER_ADMIN" && targetUser.role !== "SUPER_ADMIN"}
                    disabled={isSaving}
                    user={targetUser}
                    onChange={(enabled) => void handleMcpAccess(targetUser, enabled)}
                  />
                </div>
                <div className="flex flex-wrap gap-2 xl:justify-end">
                  <button
                    className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 transition hover:border-[#E8B96A] hover:bg-[#E8B96A]/10 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={!manageable}
                    title="Edit user"
                    type="button"
                    onClick={() => setEditingUser(targetUser)}
                  >
                    <Edit3 size={16} />
                    Edit
                  </button>
                  <button
                    className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 transition hover:border-[#E8B96A] hover:bg-[#E8B96A]/10 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={!manageable}
                    title="Change role and branch assignment"
                    type="button"
                    onClick={() => setAssigningUser(targetUser)}
                  >
                    <RefreshCw size={16} />
                    Role &amp; Branch
                  </button>
                  {targetUser.status !== "INVITED" ? (
                    <button
                      className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 transition hover:border-[#E8B96A] hover:bg-[#E8B96A]/10 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={!manageable || isCurrentUser || isSaving}
                      title={
                        targetUser.status === "ACTIVE"
                          ? "Deactivate user"
                          : "Activate user"
                      }
                      type="button"
                      onClick={() => handleStatusChange(targetUser)}
                    >
                      {targetUser.status === "ACTIVE" ? (
                        <UserMinus size={16} />
                      ) : (
                        <CheckCircle2 size={16} />
                      )}
                      {targetUser.status === "ACTIVE" ? "Deactivate" : "Activate"}
                    </button>
                  ) : null}
                  {targetUser.status === "INVITED" ? (
                    <button
                      className="inline-flex items-center gap-2 rounded-lg bg-[#C0392B] px-3 py-2 text-sm font-semibold text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={!manageable || isSaving}
                      title="Resend invite"
                      type="button"
                      onClick={() => handleResendInvite(targetUser)}
                    >
                      <RefreshCw size={16} />
                      Resend
                    </button>
                  ) : null}
                </div>
                <div className="hidden">
                  <p className="font-semibold">{targetUser.full_name}</p>
                  <p className="text-sm text-neutral-500 xl:hidden">
                    {targetUser.email}
                  </p>
                </div>
              </article>
            );
          })
        )}
      </section>

      {isAddOpen ? (
        <UserFormModal
          availableRoles={availableRoles}
          branches={branches}
          isSaving={isSaving}
          mode="invite"
          onClose={() => setIsAddOpen(false)}
          onSubmit={handleInvite}
        />
      ) : null}

      {editingUser ? (
        <UserFormModal
          availableRoles={availableRoles}
          branches={branches}
          isSaving={isSaving}
          mode="edit"
          user={editingUser}
          onClose={() => setEditingUser(null)}
          onSubmit={handleUpdate}
        />
      ) : null}

      {assigningUser ? (
        <RoleAssignmentModal
          availableRoles={availableRoles}
          branches={branches}
          isSaving={isSaving}
          user={assigningUser}
          onClose={() => setAssigningUser(null)}
          onSubmit={handleRoleAssignment}
        />
      ) : null}
    </SuperAdminLayout>
  );
}


function UserFormModal({
  availableRoles,
  branches,
  isSaving,
  mode,
  onClose,
  onSubmit,
  user,
}: {
  availableRoles: UserRole[];
  branches: BranchListItem[];
  isSaving: boolean;
  mode: "invite" | "edit";
  onClose: () => void;
  onSubmit: (payload: UserInvitePayload & UserUpdatePayload) => Promise<void>;
  user?: UserListItem;
}) {
  const initialRole = user?.role && availableRoles.includes(user.role)
    ? user.role
    : availableRoles[0];
  const [form, setForm] = useState({
    full_name: user?.full_name ?? "",
    email: user?.email ?? "",
    phone: user?.phone ?? "",
    role: initialRole,
  });
  const [assignments, setAssignments] = useState<UserBranchAssignmentInput[]>(
    user?.assigned_branches.map((assignment) => ({
      branch_id: assignment.branch_id,
      ownership_percentage: assignment.ownership_percentage,
      is_primary: assignment.is_primary,
    })) ?? [],
  );

  const isStakeholder = form.role === "STAKEHOLDER";

  function toggleBranch(branchId: string, checked: boolean) {
    setAssignments((current) => {
      if (!checked) {
        return current.filter((assignment) => assignment.branch_id !== branchId);
      }
      return [
        ...current,
        {
          branch_id: branchId,
          ownership_percentage: isStakeholder ? "0" : null,
        },
      ];
    });
  }

  function updateAssignment(
    branchId: string,
    field: keyof UserBranchAssignmentInput,
    value: string | boolean | null,
  ) {
    setAssignments((current) =>
      current.map((assignment) =>
        assignment.branch_id === branchId
          ? {
              ...assignment,
              [field]: value,
            }
          : assignment,
      ),
    );
  }

  function updateRole(role: UserRole) {
    setForm((current) => ({ ...current, role }));
    if (role !== "STAKEHOLDER") {
      setAssignments((current) =>
        current.map((assignment) => ({
          ...assignment,
          ownership_percentage: null,
        })),
      );
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedAssignments =
      mode === "edit"
        ? normaliseBranchAssignments(
            user?.assigned_branches.map((assignment) => ({
              branch_id: assignment.branch_id,
              ownership_percentage: assignment.ownership_percentage,
              is_primary: assignment.is_primary,
            })) ?? [],
            user?.role ?? form.role,
          )
        : normaliseBranchAssignments(assignments, form.role);
    await onSubmit({
      full_name: form.full_name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim() || null,
      role: mode === "edit" ? user?.role ?? form.role : form.role,
      branch_assignments: normalizedAssignments,
    });
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#A93226]/70 px-4 py-8 backdrop-blur-sm">
      <div className="mx-auto max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl shadow-[#2A0808]/25">
        <div className="flex items-start justify-between border-b border-gray-200 bg-[#F8F9FA] px-6 py-5">
          <div>
            <h2 className="text-xl font-bold text-gray-950">
              {mode === "invite" ? "Add User" : "Edit User"}
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Invite users and assign branch access based on their role.
            </p>
          </div>
          <button
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-500 hover:border-[#E8B96A] hover:text-[#3D0F0F]"
            title="Close modal"
            type="button"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>

        <form className="space-y-6 px-6 py-6" onSubmit={handleSubmit}>
          <section className="grid gap-4 md:grid-cols-2">
            <Field
              label="Full Name"
              required
              value={form.full_name}
              onChange={(value) => setForm((current) => ({ ...current, full_name: value }))}
            />
            <Field
              disabled={mode === "edit"}
              label="Email"
              required
              type="email"
              value={form.email}
              onChange={(value) => setForm((current) => ({ ...current, email: value }))}
            />
            <Field
              label="Phone"
              value={form.phone}
              onChange={(value) => setForm((current) => ({ ...current, phone: value }))}
            />
            <label className="block">
              <span className="mb-2 block text-sm font-medium text-gray-700">
                Role
              </span>
              <select
                className="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm outline-none focus:border-[#E8B96A] focus:ring-2 focus:ring-[#E8B96A]/20"
                disabled={mode === "edit"}
                value={form.role}
                onChange={(event) => updateRole(event.target.value as UserRole)}
              >
                {availableRoles.map((role) => (
                  <option key={role} value={role}>
                    {getRoleDisplayName(role)}
                  </option>
                ))}
              </select>
            </label>
          </section>

          {mode === "invite" ? (
            <section>
            <h3 className="text-sm font-bold uppercase tracking-wide text-gray-500">
              Branch Assignments
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              Select the branch access for this user. The system will automatically
              set a default branch.
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {branches.length === 0 ? (
                <p className="text-sm text-gray-500">
                  No branches available yet.
                </p>
              ) : (
                branches.map((branch) => {
                  const assignment = assignments.find(
                    (item) => item.branch_id === branch.id,
                  );
                  return (
                    <div
                      className="rounded-xl border border-gray-200 bg-[#F8F9FA] p-4 hover:border-[#E8B96A]/60"
                      key={branch.id}
                    >
                      <label className="flex items-start gap-3">
                        <input
                          checked={Boolean(assignment)}
                          className="mt-1"
                          type="checkbox"
                          onChange={(event) =>
                            toggleBranch(branch.id, event.target.checked)
                          }
                        />
                        <span>
                          <span className="block text-sm font-semibold">
                            {branch.name}
                          </span>
                          <span className="text-xs text-gray-500">
                            {branch.code} · {branch.city}
                          </span>
                        </span>
                      </label>
                      {assignment ? (
                        <div className="mt-3">
                          {isStakeholder ? (
                            <input
                              className="h-10 w-full rounded-lg border border-gray-300 px-3 text-sm outline-none focus:border-[#E8B96A] focus:ring-2 focus:ring-[#E8B96A]/20"
                              max="100"
                              min="0"
                              placeholder="Ownership %"
                              step="0.01"
                              type="number"
                              value={assignment.ownership_percentage ?? ""}
                              onChange={(event) =>
                                updateAssignment(
                                  branch.id,
                                  "ownership_percentage",
                                  event.target.value,
                                )
                              }
                            />
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
            </section>
          ) : null}

          <div className="flex justify-end gap-3 border-t border-gray-200 pt-5">
            <button
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              type="button"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className="inline-flex items-center gap-2 rounded-lg bg-[#C0392B] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isSaving}
              type="submit"
            >
              <UserPlus size={16} />
              {isSaving
                ? "Saving..."
                : mode === "invite"
                  ? "Send Invite"
                  : "Save User"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


function RoleAssignmentModal({
  availableRoles,
  branches,
  isSaving,
  onClose,
  onSubmit,
  user,
}: {
  availableRoles: UserRole[];
  branches: BranchListItem[];
  isSaving: boolean;
  onClose: () => void;
  onSubmit: (payload: UserRoleAssignmentPayload) => Promise<void>;
  user: UserListItem;
}) {
  const [role, setRole] = useState<UserRole>(user.role);
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>(
    user.assigned_branches.map((assignment) => assignment.branch_id),
  );
  const [primaryBranchId, setPrimaryBranchId] = useState<string | null>(
    user.assigned_branches.find((assignment) => assignment.is_primary)?.branch_id ??
      user.assigned_branches[0]?.branch_id ??
      null,
  );
  const [effectiveFrom, setEffectiveFrom] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [reason, setReason] = useState("");
  const [localError, setLocalError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);

  const oldBranchLabel = formatAssignments(user);
  const newBranchLabel = branchSummary(selectedBranchIds, branches);
  const requiresBranchAssignment =
    role === "BRANCH_MANAGER" || role === "STAFF";

  function toggleBranch(branchId: string, checked: boolean) {
    setSelectedBranchIds((current) => {
      if (checked) {
        if (current.includes(branchId)) {
          return current;
        }
        const next = [...current, branchId];
        if (!primaryBranchId) {
          setPrimaryBranchId(branchId);
        }
        return next;
      }
      const next = current.filter((id) => id !== branchId);
      if (primaryBranchId === branchId) {
        setPrimaryBranchId(next[0] ?? null);
      }
      return next;
    });
  }

  async function confirmAssignment() {
    await onSubmit({
      role,
      branch_ids: selectedBranchIds,
      primary_branch_id: primaryBranchId,
      effective_from: effectiveFrom || null,
      reason: reason.trim() || null,
    });
  }

  function openConfirmation() {
    setLocalError("");
    if (requiresBranchAssignment && selectedBranchIds.length === 0) {
      setLocalError("Selected role requires at least one branch assignment.");
      return;
    }
    if (
      selectedBranchIds.length > 0 &&
      (!primaryBranchId || !selectedBranchIds.includes(primaryBranchId))
    ) {
      setLocalError("Select a valid primary branch.");
      return;
    }
    setConfirmOpen(true);
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#A93226]/70 px-4 py-8 backdrop-blur-sm">
      <div className="mx-auto max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl shadow-[#2A0808]/25">
        <div className="flex items-start justify-between border-b border-gray-200 bg-[#F8F9FA] px-6 py-5">
          <div>
            <h2 className="text-xl font-bold text-gray-950">Role &amp; Branch Assignment</h2>
            <p className="mt-1 text-sm text-gray-500">
              Update access without creating a new account. Profile and history remain linked.
            </p>
          </div>
          <button
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-500 hover:border-[#E8B96A] hover:text-[#3D0F0F]"
            title="Close modal"
            type="button"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>

        <div className="space-y-6 px-6 py-6">
          <section className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
            <p className="font-semibold text-gray-900">{user.full_name}</p>
            <p>{user.email}</p>
            <p className="mt-2">
              Current role: <span className="font-semibold">{getRoleDisplayName(user.role)}</span>
            </p>
            <p>
              Current branches: <span className="font-semibold">{oldBranchLabel}</span>
            </p>
          </section>

          <section className="grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="mb-2 block text-sm font-medium text-gray-700">Role</span>
              <select
                className="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm outline-none focus:border-[#E8B96A] focus:ring-2 focus:ring-[#E8B96A]/20"
                value={role}
                onChange={(event) => setRole(event.target.value as UserRole)}
              >
                {availableRoles.map((option) => (
                  <option key={option} value={option}>
                    {getRoleDisplayName(option)}
                  </option>
                ))}
              </select>
            </label>
            <Field
              label="Effective From"
              required
              type="date"
              value={effectiveFrom}
              onChange={setEffectiveFrom}
            />
          </section>

          <section>
            <h3 className="text-sm font-bold uppercase tracking-wide text-gray-500">
              Branch Assignments
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              Required for Staff and Branch Manager roles.
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {branches.map((branch) => {
                const checked = selectedBranchIds.includes(branch.id);
                return (
                  <label
                    className="flex items-start gap-3 rounded-xl border border-gray-200 bg-[#F8F9FA] p-4 hover:border-[#E8B96A]/60"
                    key={branch.id}
                  >
                    <input
                      checked={checked}
                      className="mt-1"
                      type="checkbox"
                      onChange={(event) => toggleBranch(branch.id, event.target.checked)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-gray-900">
                        {branch.name}
                      </span>
                      <span className="text-xs text-gray-500">{branch.code} · {branch.city}</span>
                      {checked ? (
                        <span className="mt-2 block">
                          <input
                            checked={primaryBranchId === branch.id}
                            className="mr-2"
                            name="primary-branch"
                            type="radio"
                            onChange={() => setPrimaryBranchId(branch.id)}
                          />
                          <span className="text-xs font-semibold text-gray-600">Primary branch</span>
                        </span>
                      ) : null}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-gray-700">
              Reason (optional)
            </span>
            <textarea
              className="min-h-24 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#E8B96A] focus:ring-2 focus:ring-[#E8B96A]/20"
              placeholder="Promoted to Branch Manager"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>

          {localError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
              {localError}
            </div>
          ) : null}

          <div className="flex justify-end gap-3 border-t border-gray-200 pt-5">
            <button
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              type="button"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className="inline-flex items-center gap-2 rounded-lg bg-[#C0392B] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isSaving}
              type="button"
              onClick={openConfirmation}
            >
              Confirm Assignment
            </button>
          </div>
        </div>
      </div>

      {confirmOpen ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-gray-950">Confirm role assignment</h3>
            <p className="mt-2 text-sm text-gray-600">
              This will change this user&apos;s access in the app. Their profile and historical records remain unchanged.
            </p>
            <div className="mt-4 space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700">
              <p>
                <span className="font-semibold">Role:</span>{" "}
                {getRoleDisplayName(user.role)} → {getRoleDisplayName(role)}
              </p>
              <p>
                <span className="font-semibold">Branch:</span>{" "}
                {oldBranchLabel} → {newBranchLabel}
              </p>
              <p>
                <span className="font-semibold">Effective from:</span>{" "}
                {effectiveFrom || "Today"}
              </p>
              <p>
                <span className="font-semibold">Reason:</span>{" "}
                {reason.trim() || "Not provided"}
              </p>
            </div>
            <p className="mt-3 text-xs font-medium text-gray-500">
              Role changes take effect after the user logs in again.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                disabled={isSaving}
                type="button"
                onClick={() => setConfirmOpen(false)}
              >
                Cancel
              </button>
              <button
                className="rounded-lg bg-[#C0392B] px-4 py-2 text-sm font-semibold text-white hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isSaving}
                type="button"
                onClick={() => {
                  void confirmAssignment();
                }}
              >
                {isSaving ? "Saving..." : "Confirm Assignment"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}


function InviteInfoPanel({
  inviteInfo,
  onClose,
}: {
  inviteInfo: UserInviteResponse;
  onClose: () => void;
}) {
  return (
    <section className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h3 className="font-bold text-emerald-900">
            {inviteInfo.email_sent ? `Invite emailed to ${inviteInfo.user.email}` : "Invite created"}
          </h3>
          <p className="mt-1 text-sm text-emerald-800">
            {inviteInfo.email_sent
              ? "They get the link and code by email. If it does not arrive (check spam), use Resend invite."
              : "The invite email could not be sent. Share this link and code with them yourself."}
          </p>
        </div>
        <button
          className="rounded-md border border-emerald-300 px-3 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-100"
          type="button"
          onClick={onClose}
        >
          Dismiss
        </button>
      </div>
      {inviteInfo.invite_link && inviteInfo.otp ? (
        <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_auto]">
          <CodeBlock label="Invite Link" value={inviteInfo.invite_link} />
          <CodeBlock label="OTP" value={inviteInfo.otp} />
        </div>
      ) : null}
    </section>
  );
}


function normaliseBranchAssignments(
  assignments: UserBranchAssignmentInput[],
  role: UserRole,
): UserBranchAssignmentInput[] {
  return assignments.map((assignment, index) => ({
    branch_id: assignment.branch_id,
    is_primary: index === 0,
    ownership_percentage:
      role === "STAKEHOLDER" ? assignment.ownership_percentage || null : null,
  }));
}


function LoadingRows() {
  return (
    <div className="divide-y divide-gray-100">
      {[0, 1, 2, 3, 4].map((item) => (
        <div
          className="grid min-h-16 animate-pulse gap-3 px-5 py-4 xl:grid-cols-[1.3fr_0.75fr_0.6fr_1.1fr_0.7fr_0.65fr_1.1fr]"
          key={item}
        >
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-gray-100" />
            <div>
              <div className="h-4 w-36 rounded bg-gray-200" />
              <div className="mt-2 h-3 w-48 rounded bg-gray-100" />
            </div>
          </div>
          <div className="h-7 w-28 rounded-full bg-gray-100" />
          <div className="h-7 w-20 rounded-full bg-gray-100" />
          <div className="h-4 w-44 rounded bg-gray-100" />
          <div className="h-4 w-24 rounded bg-gray-100" />
          <div className="h-9 w-36 rounded bg-gray-100 xl:justify-self-end" />
        </div>
      ))}
    </div>
  );
}


function UserEmptyState({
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
    <div className="px-5 py-14 text-center">
      <Users className="mx-auto text-[#C0392B]" size={38} />
      <h3 className="mt-4 text-lg font-extrabold text-gray-950">{title}</h3>
      <p className="mt-2 text-sm text-gray-500">{description}</p>
      {actionLabel && onAction ? (
        <button
          className="mt-5 inline-flex h-10 items-center justify-center rounded-xl border border-[#C0392B]/25 px-4 text-sm font-extrabold text-[#C0392B] transition hover:bg-[#C0392B]/[0.04]"
          type="button"
          onClick={onAction}
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}


function CodeBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white p-3 ring-1 ring-emerald-200">
      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
        {label}
      </p>
      <div className="mt-2 flex gap-2">
        <code className="min-w-0 flex-1 break-all rounded bg-neutral-100 px-2 py-1 text-sm">
          {value}
        </code>
        <button
          className="rounded-lg border border-gray-300 px-3 text-sm font-semibold hover:bg-gray-50"
          type="button"
          onClick={() => navigator.clipboard?.writeText(value)}
        >
          Copy
        </button>
      </div>
    </div>
  );
}


function Field({
  disabled,
  label,
  onChange,
  required,
  type = "text",
  value,
}: {
  disabled?: boolean;
  label: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: string;
  value: string;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-gray-700">{label}</span>
      <input
        className="h-11 w-full rounded-lg border border-gray-300 px-3 text-sm outline-none focus:border-[#E8B96A] focus:ring-2 focus:ring-[#E8B96A]/20 disabled:bg-gray-100"
        disabled={disabled}
        required={required}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}


/** Claude (MCP, all tools): super admins always; a super admin turns it on for admins and managers.
 * Alexa (voice tools) needs no switch: every active user can use it. */
function McpAccessSwitch({
  user,
  canChange,
  disabled,
  onChange,
}: {
  user: UserListItem;
  canChange: boolean;
  disabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const on = Boolean(user.mcp_access);
  if (user.role === "STAFF" || user.role === "STAKEHOLDER") {
    // Claude is for admins and managers; everyone can use Alexa (voice tools only).
    return (
      <span className="text-xs font-semibold text-gray-400" title="Staff use Alexa. Claude is for admins and managers.">
        <span className="xl:hidden">Claude access: </span>Alexa only
      </span>
    );
  }
  if (user.role === "SUPER_ADMIN") {
    return (
      <span className="text-xs font-semibold text-gray-500">
        <span className="xl:hidden">Claude access: </span>Always on
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 text-xs font-semibold text-gray-600" title="Claude access (Alexa works for everyone)">
      <span className="xl:hidden">Claude access</span>
      <button
        aria-checked={on}
        aria-label={`Claude access for ${user.full_name}`}
        className={[
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50",
          on ? "bg-[#C0392B]" : "bg-gray-300",
        ].join(" ")}
        disabled={!canChange || disabled}
        role="switch"
        type="button"
        onClick={() => onChange(!on)}
      >
        <span
          className={[
            "inline-block h-4 w-4 rounded-full bg-white shadow transition",
            on ? "translate-x-[18px]" : "translate-x-0.5",
          ].join(" ")}
        />
      </button>
      {on ? "On" : "Off"}
    </span>
  );
}

function StatusBadge({ status }: { status: UserStatus }) {
  const styles: Record<UserStatus, string> = {
    INVITED: "bg-amber-50 text-amber-700 ring-amber-200",
    ACTIVE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    INACTIVE: "bg-neutral-100 text-neutral-600 ring-neutral-200",
  };

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${styles[status]}`}>
      {status}
    </span>
  );
}


function canManageUser(currentRole: UserRole | undefined, targetRole: UserRole) {
  if (targetRole === "SUPER_ADMIN") {
    return false;
  }
  if (currentRole === "SUPER_ADMIN") {
    return true;
  }
  return currentRole === "IBC_ADMIN" && lowerOperationalRoles.includes(targetRole);
}


function formatLastActive(user: UserListItem) {
  const lastLoginAt = (user as UserListItem & { last_login_at?: string | null })
    .last_login_at;
  if (!lastLoginAt) {
    return "Never logged in";
  }

  const lastLoginDate = new Date(lastLoginAt);
  if (Number.isNaN(lastLoginDate.getTime())) {
    return "—";
  }

  const diffMs = Date.now() - lastLoginDate.getTime();
  if (diffMs < 60_000) return "Just now";

  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) {
    return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  }

  const days = Math.floor(hours / 24);
  if (days < 30) {
    return `${days} day${days === 1 ? "" : "s"} ago`;
  }

  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
  }).format(lastLoginDate);
}


function formatAssignments(user: UserListItem) {
  if (user.assigned_branches.length === 0) {
    return user.role === "SUPER_ADMIN" || user.role === "IBC_ADMIN"
      ? "Organisation-wide"
      : "Not assigned";
  }
  const [firstBranch, ...rest] = user.assigned_branches;
  const firstLabel = `${firstBranch.branch_name} (${firstBranch.branch_code})`;
  return rest.length > 0 ? `${firstLabel} +${rest.length} more` : firstLabel;
}


function branchSummary(branchIds: string[], branches: BranchListItem[]) {
  if (branchIds.length === 0) {
    return "Not assigned";
  }
  const labels: string[] = [];
  for (const branchId of branchIds) {
    const branch = branches.find((item) => item.id === branchId);
    if (!branch) {
      continue;
    }
    labels.push(`${branch.name} (${branch.code})`);
  }
  return labels.join(", ");
}
