import { CalendarCheck, ChevronRight, Clock, Users, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { useBranchManager } from "../../layouts/BranchManagerLayout";
import { getBranchAvailability } from "../../services/staffAvailabilityService";
import type { BranchAvailabilitySummary } from "../../types/staffAvailability";


export default function MyStaffPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    assignedBranches,
    branchError,
    isLoadingBranches,
    selectedBranch,
    selectedBranchId,
    setSelectedBranchId,
  } = useBranchManager();
  const [availabilitySummary, setAvailabilitySummary] =
    useState<BranchAvailabilitySummary | null>(null);
  const [availabilityError, setAvailabilityError] = useState("");
  const [isAvailabilityLoading, setIsAvailabilityLoading] = useState(false);
  const weekStartDate = useMemo(() => nextMondayIso(), []);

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
      setAvailabilitySummary(null);
      return;
    }

    let isMounted = true;
    async function loadAvailability() {
      setIsAvailabilityLoading(true);
      setAvailabilityError("");
      try {
        const summary = await getBranchAvailability(selectedBranchId, weekStartDate);
        if (isMounted) {
          setAvailabilitySummary(summary);
        }
      } catch (caughtError) {
        if (!isMounted) return;
        setAvailabilitySummary(null);
        setAvailabilityError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load staff availability.",
        );
      } finally {
        if (isMounted) {
          setIsAvailabilityLoading(false);
        }
      }
    }

    void loadAvailability();
    return () => {
      isMounted = false;
    };
  }, [selectedBranchId, weekStartDate]);

  const submittedCount = availabilitySummary?.staff.length ?? 0;
  const pendingCount = availabilitySummary?.not_submitted_staff.length ?? 0;
  const staffCount = submittedCount + pendingCount;
  const availabilitySubtitle = availabilitySummary
    ? `${submittedCount} Submitted · ${pendingCount} Pending`
    : isAvailabilityLoading
      ? "Availability loading..."
      : availabilityError
        ? "Not connected yet"
        : "Availability loading...";
  const progress = staffCount > 0 ? Math.round((submittedCount / staffCount) * 100) : 0;

  if (isLoadingBranches) {
    return <LandingSkeleton />;
  }

  if (!assignedBranches.length) {
    return (
      <section className="rounded-2xl border border-white/[0.06] bg-[#141414] p-8 text-center">
        <h1 className="text-xl font-black text-[#F5F5F5]">
          No branch assigned yet.
        </h1>
        <p className="mt-2 text-sm text-[#F5F5F5]/50">
          Please contact IBC Admin.
        </p>
        {branchError ? (
          <p className="mt-4 text-sm text-[#E74C3C]">{branchError}</p>
        ) : null}
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
            Workforce
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-[#F5F5F5]">
            My Staff
          </h1>
          <p className="mt-2 text-sm text-[#F5F5F5]/50">
            Manage your branch team
          </p>
        </div>
        {assignedBranches.length > 1 ? (
          <BranchSwitcher
            assignedBranches={assignedBranches}
            selectedBranchId={selectedBranchId}
            onBranchChange={setSelectedBranchId}
          />
        ) : null}
      </header>

      {selectedBranch ? (
        <section className="rounded-2xl border border-white/[0.06] bg-[#141414] p-4">
          <p className="text-sm font-black text-[#F5F5F5]">
            {selectedBranch.branch_name}
          </p>
          <p className="mt-1 text-xs text-[#F5F5F5]/45">
            Staff profile data is loaded from assigned branch profile records.
          </p>
        </section>
      ) : null}

      {availabilityError ? (
        <p className="rounded-lg border border-[#E74C3C]/30 bg-[#E74C3C]/10 px-4 py-3 text-sm font-semibold text-[#F5F5F5]">
          {availabilityError}
        </p>
      ) : null}

      {staffCount === 0 && !isAvailabilityLoading ? (
        <p className="rounded-lg border border-white/[0.06] bg-[#141414] px-4 py-3 text-sm text-[#F5F5F5]/50">
          No staff assigned to this branch yet.
        </p>
      ) : null}

      {isAvailabilityLoading ? (
        <OptionCardSkeleton />
      ) : (
        <section className="grid gap-4 xl:grid-cols-3">
          <StaffOptionCard
            accent="#C0392B"
            description="View and edit branch staff trained areas and employment type"
            icon={Users}
            subtitle={`${staffCount} ${staffCount === 1 ? "team member" : "team members"}`}
            title="All Staff"
            onClick={() => navigate(`/branch-manager/staff/all?branchId=${selectedBranchId}`)}
          />
          <StaffOptionCard
            accent="#27AE60"
            description="Today's schedule and attendance will appear after roster is connected"
            icon={CalendarCheck}
            subtitle="Roster not connected yet"
            title="Today's Staff"
            onClick={() => navigate(`/branch-manager/staff/today?branchId=${selectedBranchId}`)}
          />
          <StaffOptionCard
            accent="#E8B96A"
            description="Weekly availability submissions from your team"
            icon={Clock}
            progress={progress}
            subtitle={availabilitySubtitle}
            title="Availability"
            onClick={() =>
              navigate(`/branch-manager/staff/availability?branchId=${selectedBranchId}`)
            }
          />
        </section>
      )}
    </div>
  );
}


function StaffOptionCard({
  accent,
  description,
  icon: Icon,
  onClick,
  progress,
  subtitle,
  title,
}: {
  accent: string;
  description: string;
  icon: LucideIcon;
  onClick: () => void;
  progress?: number;
  subtitle: string;
  title: string;
}) {
  return (
    <button
      className="group flex min-h-[260px] flex-col rounded-2xl border border-white/[0.06] bg-[#141414] p-6 text-left transition hover:border-[#E8B96A]/35 hover:bg-white/[0.03]"
      type="button"
      onClick={onClick}
    >
      <span
        className="inline-flex h-12 w-12 items-center justify-center rounded-full"
        style={{ backgroundColor: `${accent}20`, color: accent }}
      >
        <Icon size={22} strokeWidth={2.4} />
      </span>
      <h2 className="mt-6 text-xl font-black text-[#F5F5F5]">{title}</h2>
      <p className="mt-2 text-sm font-black text-[#F5F5F5]/70">{subtitle}</p>
      <p className="mt-3 flex-1 text-sm leading-6 text-[#F5F5F5]/45">
        {description}
      </p>
      {typeof progress === "number" ? (
        <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className="h-full rounded-full bg-[#E8B96A]"
            style={{ width: `${progress}%` }}
          />
        </div>
      ) : null}
      <span className="mt-6 flex items-center justify-end text-[#C0392B]">
        <ChevronRight size={22} strokeWidth={2.5} />
      </span>
    </button>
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
    <label className="block xl:w-[340px]">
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


function LandingSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-24 animate-pulse rounded-2xl bg-[#141414]" />
      <OptionCardSkeleton />
    </div>
  );
}


function OptionCardSkeleton() {
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      {[0, 1, 2].map((item) => (
        <div
          className="h-[260px] animate-pulse rounded-2xl bg-[#141414]"
          key={item}
        />
      ))}
    </div>
  );
}


function nextMondayIso() {
  const today = new Date();
  const day = today.getDay();
  const daysUntilMonday = day === 1 ? 7 : (8 - day) % 7 || 1;
  const monday = new Date(today);
  monday.setDate(today.getDate() + daysUntilMonday);
  return monday.toISOString().slice(0, 10);
}
