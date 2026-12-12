import { ArrowLeft, Edit3, Info, Search, UserPlus, Users, X } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";

import AvatarInitials from "../../../components/ui/AvatarInitials";
import { useBranchManager } from "../../../layouts/BranchManagerLayout";
import {
  listBranchManagerStaff,
  updateBranchManagerStaffProfile,
} from "../../../services/branchManagerStaffService";
import {
  createHireRequest,
  listHireRequests,
} from "../../../services/hireRequestService";
import type {
  BranchManagerStaff,
  StaffEmploymentType,
  StaffTrainedArea,
} from "../../../types/branchManagerStaff";
import type {
  HireRequestCreatePayload,
  HireRequestItem,
  HireRequestStatus,
} from "../../../types/hireRequest";

const formInputClass =
  "h-12 w-full rounded-xl border border-white/[0.06] bg-[#1C1C1C] px-3 text-sm font-semibold text-[#F5F5F5] outline-none placeholder:text-[#F5F5F5]/30 focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/15";

const trainedAreaOptions: Array<{ label: string; value: StaffTrainedArea }> = [
  { label: "Kitchen Chef", value: "KITCHEN_CHEF" },
  { label: "Kitchen Helper", value: "KITCHEN_HELPER" },
  { label: "Front of House", value: "FRONT_OF_HOUSE" },
  { label: "Runner", value: "RUNNER" },
];

const employmentTypeOptions: Array<{ label: string; value: StaffEmploymentType }> = [
  { label: "Full Time", value: "FULL_TIME" },
  { label: "Part Time", value: "PART_TIME" },
  { label: "Student", value: "STUDENT" },
  { label: "Mini Job", value: "MINI_JOB" },
];


export default function AllStaffPage() {
  const [searchParams] = useSearchParams();
  const {
    assignedBranches,
    branchError,
    isLoadingBranches,
    selectedBranch,
    selectedBranchId,
    setSelectedBranchId,
  } = useBranchManager();
  const [staffProfiles, setStaffProfiles] = useState<BranchManagerStaff[]>([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [hireRequests, setHireRequests] = useState<HireRequestItem[]>([]);
  const [hireRequestError, setHireRequestError] = useState("");
  const [hireRequestSuccess, setHireRequestSuccess] = useState("");
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<BranchManagerStaff | null>(null);
  const [isLoadingHireRequests, setIsLoadingHireRequests] = useState(false);
  const [isSubmittingHireRequest, setIsSubmittingHireRequest] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState("");
  const [profileError, setProfileError] = useState("");
  const [formState, setFormState] = useState({
    candidateEmail: "",
    candidateName: "",
    candidatePhone: "",
  });

  useEffect(() => {
    const queryBranchId = searchParams.get("branchId");
    if (
      queryBranchId &&
      assignedBranches.some((branch) => branch.branch_id === queryBranchId)
    ) {
      setSelectedBranchId(queryBranchId);
    }
  }, [assignedBranches, searchParams, setSelectedBranchId]);

  useEffect(() => {
    if (!selectedBranchId) {
      setStaffProfiles([]);
      return;
    }

    let isMounted = true;
    async function loadStaff() {
      setIsLoading(true);
      setError("");
      try {
        const response = await listBranchManagerStaff(selectedBranchId);
        if (isMounted) {
          setStaffProfiles(response.items);
        }
      } catch (caughtError) {
        if (!isMounted) return;
        setStaffProfiles([]);
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load assigned staff.",
        );
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void loadStaff();
    return () => {
      isMounted = false;
    };
  }, [selectedBranchId]);

  useEffect(() => {
    if (!selectedBranchId) {
      setHireRequests([]);
      return;
    }
    void loadHireRequests();
  }, [selectedBranchId]);

  const filteredStaff = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return staffProfiles;
    return staffProfiles.filter((staff) =>
      [
        staff.name,
        staff.email,
        staff.phone ?? "",
        displayEmploymentType(staff.employment_type),
        displayTrainedAreas(staff.trained_areas),
      ].some((value) =>
        value.toLowerCase().includes(query),
      ),
    );
  }, [search, staffProfiles]);

  async function handleSaveProfile(payload: {
    employment_type: StaffEmploymentType | null;
    phone: string | null;
    trained_areas: StaffTrainedArea[];
  }) {
    if (!editingStaff) return;
    setIsSavingProfile(true);
    setProfileError("");
    setProfileSuccess("");
    try {
      const updated = await updateBranchManagerStaffProfile(editingStaff.id, payload);
      setStaffProfiles((current) =>
        current.map((staff) => (staff.id === updated.id ? updated : staff)),
      );
      setEditingStaff(null);
      setProfileSuccess("Staff profile updated.");
    } catch (caughtError) {
      setProfileError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update staff profile.",
      );
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function loadHireRequests() {
    if (!selectedBranchId) return;
    setIsLoadingHireRequests(true);
    setHireRequestError("");
    try {
      const response = await listHireRequests({
        branchId: selectedBranchId,
        limit: 50,
      });
      setHireRequests(response.items);
    } catch (caughtError) {
      setHireRequests([]);
      setHireRequestError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load hire requests.",
      );
    } finally {
      setIsLoadingHireRequests(false);
    }
  }

  async function handleSubmitHireRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedBranchId) return;

    const candidateName = formState.candidateName.trim();
    const candidateEmail = formState.candidateEmail.trim();
    const candidatePhone = formState.candidatePhone.trim();
    if (!candidateName || !candidateEmail) {
      setHireRequestError("Full name and email address are required.");
      return;
    }

    const payload: HireRequestCreatePayload = {
      branch_id: selectedBranchId,
      candidate_name: candidateName,
      candidate_email: candidateEmail,
      candidate_phone: candidatePhone || null,
    };

    setIsSubmittingHireRequest(true);
    setHireRequestError("");
    setHireRequestSuccess("");
    try {
      await createHireRequest(payload);
      setIsAddOpen(false);
      setFormState({
        candidateEmail: "",
        candidateName: "",
        candidatePhone: "",
      });
      setHireRequestSuccess(
        "Hire request submitted successfully. Awaiting Operations Manager approval.",
      );
      await loadHireRequests();
    } catch (caughtError) {
      setHireRequestError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to submit hire request.",
      );
    } finally {
      setIsSubmittingHireRequest(false);
    }
  }

  if (isLoadingBranches) {
    return <StaffListSkeleton />;
  }

  if (!assignedBranches.length) {
    return (
      <EmptyState
        detail={branchError || "Please contact IBC Admin."}
        title="No branch assigned yet."
      />
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <Link
            className="inline-flex items-center gap-2 text-sm font-black text-[#E8B96A] hover:text-[#f2c97e]"
            to="/branch-manager/staff"
          >
            <ArrowLeft size={17} />
            Back
          </Link>
          <p className="mt-5 text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
            Workforce
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-black tracking-tight text-[#F5F5F5]">
              All Staff
            </h1>
            <span className="rounded-full bg-white/[0.06] px-3 py-1 text-xs font-black text-[#F5F5F5]/65">
              {staffProfiles.length} {staffProfiles.length === 1 ? "member" : "members"}
            </span>
          </div>
          <p className="mt-2 text-sm text-[#F5F5F5]/50">
            {selectedBranch?.branch_name}
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row xl:items-end">
          <button
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white transition hover:bg-[#A93226]"
            type="button"
            onClick={() => {
              setHireRequestError("");
              setHireRequestSuccess("");
              setIsAddOpen((current) => !current);
            }}
          >
            {isAddOpen ? <X size={17} /> : <UserPlus size={17} />}
            {isAddOpen ? "Close" : "Add Staff"}
          </button>
          {assignedBranches.length > 1 ? (
            <BranchSwitcher
              assignedBranches={assignedBranches}
              selectedBranchId={selectedBranchId}
              onBranchChange={setSelectedBranchId}
            />
          ) : null}
          <label className="relative block sm:w-[300px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#F5F5F5]/35"
              size={17}
            />
            <input
              className="h-12 w-full rounded-xl border border-white/[0.06] bg-[#141414] pl-10 pr-3 text-sm font-semibold text-[#F5F5F5] outline-none placeholder:text-[#F5F5F5]/30 focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/15"
              placeholder="Search staff"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
        </div>
      </header>

      {isAddOpen ? (
        <section className="rounded-2xl border border-[#C0392B]/25 bg-[#141414] p-5 shadow-xl shadow-black/20">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-lg font-black text-[#F5F5F5]">
                Request new staff member
              </h2>
              <p className="mt-1 text-sm text-[#F5F5F5]/50">
                This request will be sent to the Operations Manager for approval
                before an account is created.
              </p>
            </div>
            <button
              aria-label="Close add staff form"
              className="hidden h-9 w-9 items-center justify-center rounded-lg border border-white/[0.06] text-[#F5F5F5]/55 hover:text-white sm:inline-flex"
              type="button"
              onClick={() => setIsAddOpen(false)}
            >
              <X size={17} />
            </button>
          </div>

          <form
            className="mt-5 grid gap-4 lg:grid-cols-4"
            onSubmit={handleSubmitHireRequest}
          >
            <FieldLabel label="Full Name">
              <input
                className={formInputClass}
                required
                value={formState.candidateName}
                onChange={(event) =>
                  setFormState((current) => ({
                    ...current,
                    candidateName: event.target.value,
                  }))
                }
              />
            </FieldLabel>
            <FieldLabel label="Email Address">
              <input
                className={formInputClass}
                required
                type="email"
                value={formState.candidateEmail}
                onChange={(event) =>
                  setFormState((current) => ({
                    ...current,
                    candidateEmail: event.target.value,
                  }))
                }
              />
            </FieldLabel>
            <FieldLabel label="Phone Number">
              <input
                className={formInputClass}
                value={formState.candidatePhone}
                onChange={(event) =>
                  setFormState((current) => ({
                    ...current,
                    candidatePhone: event.target.value,
                  }))
                }
              />
            </FieldLabel>
            {assignedBranches.length > 1 ? (
              <FieldLabel label="Branch">
                <select
                  className={formInputClass}
                  value={selectedBranchId}
                  onChange={(event) => setSelectedBranchId(event.target.value)}
                >
                  {assignedBranches.map((branch) => (
                    <option key={branch.branch_id} value={branch.branch_id}>
                      {branch.branch_name}
                    </option>
                  ))}
                </select>
              </FieldLabel>
            ) : null}
            <div className="flex flex-col gap-3 lg:col-span-4 sm:flex-row">
              <button
                className="inline-flex h-11 items-center justify-center rounded-xl bg-[#C0392B] px-5 text-sm font-black text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isSubmittingHireRequest}
                type="submit"
              >
                {isSubmittingHireRequest ? "Submitting..." : "Submit Request"}
              </button>
              <button
                className="inline-flex h-11 items-center justify-center rounded-xl border border-white/[0.06] px-5 text-sm font-black text-[#F5F5F5]/65 transition hover:text-white"
                disabled={isSubmittingHireRequest}
                type="button"
                onClick={() => setIsAddOpen(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {hireRequestSuccess ? (
        <p className="rounded-lg border border-[#27AE60]/30 bg-[#27AE60]/10 px-4 py-3 text-sm font-semibold text-[#F5F5F5]">
          {hireRequestSuccess}
        </p>
      ) : null}

      {hireRequestError ? (
        <p className="rounded-lg border border-[#E74C3C]/30 bg-[#E74C3C]/10 px-4 py-3 text-sm font-semibold text-[#F5F5F5]">
          {hireRequestError}
        </p>
      ) : null}

      {profileSuccess ? (
        <p className="rounded-lg border border-[#27AE60]/30 bg-[#27AE60]/10 px-4 py-3 text-sm font-semibold text-[#F5F5F5]">
          {profileSuccess}
        </p>
      ) : null}

      {profileError ? (
        <p className="rounded-lg border border-[#E74C3C]/30 bg-[#E74C3C]/10 px-4 py-3 text-sm font-semibold text-[#F5F5F5]">
          {profileError}
        </p>
      ) : null}

      {error ? (
        <p className="rounded-lg border border-[#E74C3C]/30 bg-[#E74C3C]/10 px-4 py-3 text-sm font-semibold text-[#F5F5F5]">
          {error}
        </p>
      ) : null}

      {isLoading ? (
        <StaffListSkeleton />
      ) : filteredStaff.length ? (
        <section className="grid gap-4 lg:grid-cols-2">
          {filteredStaff.map((staff) => (
            <StaffProfileCard
              branchName={selectedBranch?.branch_name ?? "Assigned branch"}
              key={staff.id}
              staff={staff}
              onEdit={() => {
                setProfileError("");
                setProfileSuccess("");
                setEditingStaff(staff);
              }}
            />
          ))}
        </section>
      ) : (
        <EmptyState title="No staff found for this branch." />
      )}

      <section className="rounded-2xl border border-white/[0.06] bg-[#141414] p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-black text-[#F5F5F5]">Hire History</h2>
            <p className="mt-1 text-sm text-[#F5F5F5]/45">
              Branch requests and direct Head Office staff additions.
            </p>
          </div>
          <span className="inline-flex w-fit rounded-full bg-white/[0.06] px-3 py-1 text-xs font-black text-[#F5F5F5]/65">
            {hireRequests.length} {hireRequests.length === 1 ? "request" : "requests"}
          </span>
        </div>

        {isLoadingHireRequests ? (
          <div className="mt-5 grid gap-3 lg:grid-cols-2">
            {[0, 1].map((item) => (
              <div className="h-32 animate-pulse rounded-xl bg-[#1C1C1C]" key={item} />
            ))}
          </div>
        ) : hireRequests.length ? (
          <div className="mt-5 grid gap-3 lg:grid-cols-2">
            {hireRequests.map((request) => (
              <HireRequestCard key={request.id} request={request} />
            ))}
          </div>
        ) : (
          <p className="mt-5 rounded-xl border border-white/[0.06] bg-[#1C1C1C] px-4 py-5 text-sm text-[#F5F5F5]/45">
            No hire requests for this branch yet.
          </p>
        )}
      </section>

      {editingStaff ? (
        <EditStaffProfileModal
          isSaving={isSavingProfile}
          staff={editingStaff}
          onClose={() => setEditingStaff(null)}
          onSave={handleSaveProfile}
        />
      ) : null}
    </div>
  );
}


function FieldLabel({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-black uppercase tracking-[0.14em] text-[#F5F5F5]/40">
        {label}
      </span>
      {children}
    </label>
  );
}


function HireRequestCard({ request }: { request: HireRequestItem }) {
  if (request.source === "DIRECT") {
    return <DirectHireCard request={request} />;
  }

  return (
    <article className="rounded-xl border border-white/[0.06] bg-[#1C1C1C] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-black text-[#F5F5F5]">
            {request.candidate_name}
          </h3>
          <p className="mt-1 truncate text-sm text-[#F5F5F5]/50">
            {request.candidate_email}
          </p>
          {request.candidate_phone ? (
            <p className="mt-1 text-sm text-[#F5F5F5]/40">
              {request.candidate_phone}
            </p>
          ) : null}
        </div>
        <HireStatusBadge status={request.status} />
      </div>
      <p className="mt-4 text-xs font-semibold uppercase tracking-[0.12em] text-[#F5F5F5]/35">
        Submitted {formatDateTime(request.created_at)}
      </p>
      {request.status === "REJECTED_BY_OPS" && request.ops_decision_note ? (
        <p className="mt-3 rounded-lg border border-[#E74C3C]/25 bg-[#E74C3C]/10 px-3 py-2 text-sm text-[#F5F5F5]/70">
          Reason: {request.ops_decision_note}
        </p>
      ) : null}
      {request.status === "ACCOUNT_CREATED" ? (
        <p className="mt-3 rounded-lg border border-[#27AE60]/25 bg-[#27AE60]/10 px-3 py-2 text-sm text-[#F5F5F5]/70">
          Account invite created.
        </p>
      ) : null}
    </article>
  );
}


function DirectHireCard({ request }: { request: HireRequestItem }) {
  const creator = request.created_by_name ?? "Head Office";
  const actionedAt = request.admin_actioned_at ?? request.created_at;

  return (
    <article className="rounded-xl border border-[#2980B9]/30 bg-[#1C1C1C] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-base font-black text-[#F5F5F5]">
              {request.candidate_name}
            </h3>
            <span title="This staff member was added directly by Head Office">
              <Info className="shrink-0 text-[#8FD3FF]" size={15} />
            </span>
          </div>
          <p className="mt-1 truncate text-sm text-[#F5F5F5]/50">
            {request.candidate_email}
          </p>
          {request.candidate_phone ? (
            <p className="mt-1 text-sm text-[#F5F5F5]/40">
              {request.candidate_phone}
            </p>
          ) : null}
        </div>
        <span className="shrink-0 rounded-full border border-[#2980B9]/35 bg-[#2980B9]/15 px-3 py-1 text-[11px] font-black text-[#8FD3FF]">
          Directly Hired
        </span>
      </div>
      <p className="mt-4 text-sm text-[#F5F5F5]/55">
        Added directly by {creator} · {formatDateTime(request.created_at)}
      </p>
      <p className="mt-2 rounded-lg border border-[#2980B9]/25 bg-[#2980B9]/10 px-3 py-2 text-sm text-[#F5F5F5]/70">
        Account created by {creator} on {formatDateTime(actionedAt)}
      </p>
    </article>
  );
}


function HireStatusBadge({ status }: { status: HireRequestStatus }) {
  const config: Record<HireRequestStatus, { label: string; className: string }> = {
    ACCOUNT_CREATED: {
      label: "Account Created",
      className: "border-[#27AE60]/30 bg-[#27AE60]/15 text-[#27AE60]",
    },
    APPROVED_BY_OPS: {
      label: "Approved by Ops",
      className: "border-[#2D9CDB]/30 bg-[#2D9CDB]/15 text-[#8FD3FF]",
    },
    PENDING_OPS_APPROVAL: {
      label: "Pending Approval",
      className: "border-[#F39C12]/30 bg-[#F39C12]/15 text-[#F39C12]",
    },
    REJECTED_BY_OPS: {
      label: "Rejected",
      className: "border-[#E74C3C]/30 bg-[#E74C3C]/15 text-[#E74C3C]",
    },
  };
  return (
    <span
      className={[
        "shrink-0 rounded-full border px-3 py-1 text-[11px] font-black",
        config[status].className,
      ].join(" ")}
    >
      {config[status].label}
    </span>
  );
}


function StaffProfileCard({
  branchName,
  onEdit,
  staff,
}: {
  branchName: string;
  onEdit: () => void;
  staff: BranchManagerStaff;
}) {
  return (
    <article className="rounded-2xl border border-white/[0.06] bg-[#141414] p-5">
      <div className="flex items-start gap-4">
        <AvatarInitials
          className="h-12 w-12 text-sm font-black"
          imageUrl={staff.profile_image_url}
          name={staff.name}
          size="md"
        />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-black text-[#F5F5F5]">
            {staff.name}
          </h2>
          <p className="mt-1 truncate text-sm text-[#F5F5F5]/50">
            {staff.email}
          </p>
          <p className="mt-1 text-sm text-[#F5F5F5]/40">
            {staff.phone || "No phone saved"}
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <ProfileMeta label="Role" value={displayRole(staff.role)} />
        <ProfileMeta label="Assigned Branch" value={branchName} />
        <ProfileMeta
          label="Trained Areas"
          value={displayTrainedAreas(staff.trained_areas)}
        />
        <ProfileMeta
          label="Employment Type"
          value={displayEmploymentType(staff.employment_type)}
        />
      </div>
      <button
        className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#E8B96A]/35 px-4 text-sm font-black text-[#E8B96A] transition hover:border-[#E8B96A]/70 hover:bg-[#E8B96A]/10"
        type="button"
        onClick={onEdit}
      >
        <Edit3 size={15} />
        Edit Profile
      </button>
    </article>
  );
}


function EditStaffProfileModal({
  isSaving,
  onClose,
  onSave,
  staff,
}: {
  isSaving: boolean;
  onClose: () => void;
  onSave: (payload: {
    employment_type: StaffEmploymentType | null;
    phone: string | null;
    trained_areas: StaffTrainedArea[];
  }) => Promise<void>;
  staff: BranchManagerStaff;
}) {
  const [trainedAreas, setTrainedAreas] = useState<StaffTrainedArea[]>(
    staff.trained_areas ?? [],
  );
  const [employmentType, setEmploymentType] = useState<StaffEmploymentType | "">(
    staff.employment_type ?? "",
  );
  const [phone, setPhone] = useState(staff.phone ?? "");

  function toggleArea(value: StaffTrainedArea) {
    setTrainedAreas((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await onSave({
      trained_areas: trainedAreas,
      employment_type: employmentType || null,
      phone: phone.trim() || null,
    });
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 px-4 py-8">
      <div className="mx-auto max-w-2xl rounded-2xl border border-white/[0.08] bg-[#141414] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] px-6 py-5">
          <div>
            <h2 className="text-xl font-black text-[#F5F5F5]">
              Edit Staff Profile
            </h2>
            <p className="mt-1 text-sm text-[#F5F5F5]/50">
              {staff.name} · {staff.email}
            </p>
          </div>
          <button
            aria-label="Close edit profile modal"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.06] text-[#F5F5F5]/55 hover:text-white"
            disabled={isSaving}
            type="button"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>

        <form className="space-y-6 px-6 py-6" onSubmit={handleSubmit}>
          <section>
            <p className="text-xs font-black uppercase tracking-[0.14em] text-[#F5F5F5]/40">
              Trained Areas
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {trainedAreaOptions.map((option) => (
                <label
                  className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-[#1C1C1C] px-4 py-3 text-sm font-bold text-[#F5F5F5]/75"
                  key={option.value}
                >
                  <input
                    checked={trainedAreas.includes(option.value)}
                    className="h-4 w-4 accent-[#C0392B]"
                    type="checkbox"
                    onChange={() => toggleArea(option.value)}
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Employment Type">
              <select
                className={formInputClass}
                value={employmentType}
                onChange={(event) =>
                  setEmploymentType(event.target.value as StaffEmploymentType | "")
                }
              >
                <option value="">Not set</option>
                {employmentTypeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Phone">
              <input
                className={formInputClass}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </FieldLabel>
          </section>

          <div className="flex flex-col gap-3 border-t border-white/[0.06] pt-5 sm:flex-row sm:justify-end">
            <button
              className="inline-flex h-11 items-center justify-center rounded-xl border border-white/[0.08] px-5 text-sm font-black text-[#F5F5F5]/65 transition hover:text-white"
              disabled={isSaving}
              type="button"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className="inline-flex h-11 items-center justify-center rounded-xl bg-[#C0392B] px-5 text-sm font-black text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isSaving}
              type="submit"
            >
              {isSaving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


function displayTrainedAreas(values?: StaffTrainedArea[] | null) {
  if (!values?.length) return "Not set";
  return values
    .map((value) => trainedAreaOptions.find((option) => option.value === value)?.label)
    .filter(Boolean)
    .join(", ");
}


function displayEmploymentType(value?: StaffEmploymentType | null) {
  if (!value) return "Not set";
  return employmentTypeOptions.find((option) => option.value === value)?.label ?? value;
}


function displayRole(value: BranchManagerStaff["role"]) {
  return value === "BRANCH_MANAGER" ? "Branch Manager" : "Staff";
}


function ProfileMeta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-[#1C1C1C] p-3">
      <p className="text-[11px] font-black uppercase tracking-[0.12em] text-[#F5F5F5]/35">
        {label}
      </p>
      <p className="mt-1 text-sm font-bold text-[#F5F5F5]/75">{value}</p>
    </div>
  );
}


function BranchSwitcher({
  assignedBranches,
  onBranchChange,
  selectedBranchId,
}: {
  assignedBranches: Array<{ branch_id: string; branch_name: string }>;
  onBranchChange: (branchId: string) => void;
  selectedBranchId: string;
}) {
  return (
    <label className="block sm:w-[260px]">
      <span className="mb-2 block text-xs font-black uppercase tracking-[0.14em] text-[#F5F5F5]/40">
        Branch
      </span>
      <select
        className="h-12 w-full rounded-xl border border-white/[0.06] bg-[#141414] px-3 text-sm font-black text-[#F5F5F5] outline-none focus:border-[#E8B96A]/70 focus:ring-2 focus:ring-[#E8B96A]/15"
        value={selectedBranchId}
        onChange={(event) => onBranchChange(event.target.value)}
      >
        {assignedBranches.map((branch) => (
          <option key={branch.branch_id} value={branch.branch_id}>
            {branch.branch_name}
          </option>
        ))}
      </select>
    </label>
  );
}


function StaffListSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {[0, 1, 2, 3].map((item) => (
        <div
          className="h-56 animate-pulse rounded-2xl bg-[#141414]"
          key={item}
        />
      ))}
    </div>
  );
}


function EmptyState({ detail, title }: { detail?: string; title: string }) {
  return (
    <section className="rounded-2xl border border-white/[0.06] bg-[#141414] p-8 text-center">
      <Users className="mx-auto text-[#E8B96A]" size={30} />
      <h2 className="mt-4 text-lg font-black text-[#F5F5F5]">{title}</h2>
      {detail ? <p className="mt-2 text-sm text-[#F5F5F5]/50">{detail}</p> : null}
    </section>
  );
}


function formatDateTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}
