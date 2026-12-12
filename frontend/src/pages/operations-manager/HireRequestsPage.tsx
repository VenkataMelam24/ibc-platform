import { CheckCircle2, Filter, UserPlus, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { getOperationsManagerBranches } from "../../services/operationsManagerService";
import {
  listHireRequests,
  submitOpsDecision,
} from "../../services/hireRequestService";
import type {
  HireRequestItem,
  HireRequestSource,
  HireRequestStatus,
} from "../../types/hireRequest";
import type { OperationsManagerBranch } from "../../types/operationsManager";


type ModalState =
  | { request: HireRequestItem; type: "approve" }
  | { request: HireRequestItem; type: "reject" }
  | null;


export default function HireRequestsPage() {
  const [branches, setBranches] = useState<OperationsManagerBranch[]>([]);
  const [requests, setRequests] = useState<HireRequestItem[]>([]);
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<HireRequestStatus | "ALL">("ALL");
  const [sourceFilter, setSourceFilter] = useState<HireRequestSource | "ALL">("ALL");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [modal, setModal] = useState<ModalState>(null);
  const [rejectReason, setRejectReason] = useState("");

  async function loadData() {
    setIsLoading(true);
    setError("");
    try {
      const [branchList, requestList] = await Promise.all([
        getOperationsManagerBranches(),
        listHireRequests({
          branchId: branchFilter === "ALL" ? undefined : branchFilter,
          limit: 100,
          source: sourceFilter,
          status: statusFilter,
        }),
      ]);
      setBranches(branchList);
      setRequests(requestList.items);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load hire requests.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, [branchFilter, sourceFilter, statusFilter]);

  const pendingCount = useMemo(
    () => requests.filter((request) => request.status === "PENDING_OPS_APPROVAL").length,
    [requests],
  );

  async function handleDecision() {
    if (!modal) return;
    const note = rejectReason.trim();
    if (modal.type === "reject" && !note) {
      setError("Rejection reason is required.");
      return;
    }
    setIsSaving(true);
    setError("");
    setSuccess("");
    try {
      await submitOpsDecision(modal.request.id, {
        decision: modal.type === "approve" ? "APPROVED" : "REJECTED",
        note: modal.type === "reject" ? note : null,
      });
      setSuccess(
        modal.type === "approve"
          ? "Request approved. Head Office has been notified."
          : "Request rejected. Branch Manager and Head Office have been notified.",
      );
      setModal(null);
      setRejectReason("");
      await loadData();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update hire request.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-5 shadow-lg shadow-black/10 sm:p-6">
        <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E8B96A]">
          Workforce
        </p>
        <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#F5ECD7]">
              Hire Requests
            </h1>
            <p className="mt-2 text-sm text-[#F5ECD7]/55">
              Review new staff requests from your branches.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <FilterSelect
              label="Branch"
              value={branchFilter}
              onChange={setBranchFilter}
            >
              <option value="ALL">All assigned branches</option>
              {branches.map((branch) => (
                <option key={branch.branch_id} value={branch.branch_id}>
                  {branch.branch_name}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Source"
              value={sourceFilter}
              onChange={(value) => setSourceFilter(value as HireRequestSource | "ALL")}
            >
              <option value="ALL">All sources</option>
              <option value="BRANCH_REQUEST">Branch Requests</option>
              <option value="DIRECT">Direct Hires</option>
            </FilterSelect>
            <FilterSelect
              label="Status"
              value={statusFilter}
              onChange={(value) => setStatusFilter(value as HireRequestStatus | "ALL")}
            >
              <option value="ALL">All statuses</option>
              <option value="PENDING_OPS_APPROVAL">Pending review</option>
              <option value="APPROVED_BY_OPS">Approved by Ops</option>
              <option value="REJECTED_BY_OPS">Rejected</option>
              <option value="ACCOUNT_CREATED">Account created</option>
            </FilterSelect>
          </div>
        </div>
      </section>

      {error ? <Alert tone="error" message={error} /> : null}
      {success ? <Alert tone="success" message={success} /> : null}

      {isLoading ? (
        <div className="grid gap-4">
          {[0, 1, 2].map((item) => (
            <div
              className="h-44 animate-pulse rounded-2xl bg-[#1A1010]"
              key={item}
            />
          ))}
        </div>
      ) : requests.length ? (
        <section className="grid gap-4">
          <div className="rounded-xl border border-white/[0.07] bg-[#1A1010] px-4 py-3 text-sm font-semibold text-[#F5ECD7]/65">
            {pendingCount} pending review
          </div>
          {requests.map((request) => (
            <RequestCard
              key={request.id}
              request={request}
              onApprove={() => setModal({ request, type: "approve" })}
              onReject={() => {
                setRejectReason("");
                setModal({ request, type: "reject" });
              }}
            />
          ))}
        </section>
      ) : (
        <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-8 text-center">
          <UserPlus className="mx-auto text-[#E8B96A]" size={34} />
          <h2 className="mt-4 text-xl font-extrabold text-[#F5ECD7]">
            No hire requests found.
          </h2>
          <p className="mt-2 text-sm text-[#F5ECD7]/55">
            New Branch Manager requests for assigned branches will appear here.
          </p>
        </section>
      )}

      {modal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
          <section className="w-full max-w-lg rounded-2xl border border-white/[0.08] bg-[#1A1010] p-5 text-[#F5ECD7] shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-extrabold">
                  {modal.type === "approve" ? "Approve Hire Request" : "Reject Hire Request"}
                </h2>
                <p className="mt-2 text-sm text-[#F5ECD7]/55">
                  {modal.type === "approve"
                    ? `Approve ${modal.request.candidate_name} to join ${modal.request.branch_name}?`
                    : `Reject ${modal.request.candidate_name}'s request for ${modal.request.branch_name}.`}
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="rounded-lg p-2 text-[#F5ECD7]/45 hover:bg-white/[0.06] hover:text-white"
                type="button"
                onClick={() => setModal(null)}
              >
                <X size={18} />
              </button>
            </div>
            {modal.type === "reject" ? (
              <label className="mt-5 block">
                <span className="mb-2 block text-xs font-extrabold uppercase tracking-[0.14em] text-[#F5ECD7]/45">
                  Rejection Reason
                </span>
                <textarea
                  className="min-h-[120px] w-full rounded-xl border border-white/[0.07] bg-[#221515] px-3 py-3 text-sm font-semibold text-[#F5ECD7] outline-none focus:border-[#E8B96A]/60 focus:ring-2 focus:ring-[#E8B96A]/15"
                  value={rejectReason}
                  onChange={(event) => setRejectReason(event.target.value)}
                />
              </label>
            ) : null}
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
              <button
                className="rounded-xl border border-white/[0.07] px-4 py-2 text-sm font-bold text-[#F5ECD7]/70 hover:text-white"
                disabled={isSaving}
                type="button"
                onClick={() => setModal(null)}
              >
                Cancel
              </button>
              <button
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isSaving}
                type="button"
                onClick={handleDecision}
              >
                <CheckCircle2 size={16} />
                {isSaving ? "Saving..." : "Confirm"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}


function RequestCard({
  onApprove,
  onReject,
  request,
}: {
  onApprove: () => void;
  onReject: () => void;
  request: HireRequestItem;
}) {
  if (request.source === "DIRECT") {
    const creator = request.created_by_name ?? "Head Office";
    return (
      <article className="rounded-2xl border border-white/[0.07] border-l-[#2980B9] border-l-[3px] bg-[#1A1010] p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-extrabold text-[#F5ECD7]">
                {request.candidate_name}
              </h2>
              <SourceBadge source="DIRECT" />
            </div>
            <p className="mt-2 text-sm text-[#F5ECD7]/55">
              {request.candidate_email}
              {request.candidate_phone ? ` · ${request.candidate_phone}` : ""}
            </p>
            <p className="mt-3 text-sm font-semibold text-[#F5ECD7]/70">
              {request.branch_name}
            </p>
            <p className="mt-1 text-sm text-[#8FD3FF]">
              Directly added by {creator} on {formatDateTime(request.created_at)}
            </p>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-extrabold text-[#F5ECD7]">
              {request.candidate_name}
            </h2>
            <SourceBadge source={request.source} />
            <StatusBadge status={request.status} />
          </div>
          <p className="mt-2 text-sm text-[#F5ECD7]/55">
            {request.candidate_email}
            {request.candidate_phone ? ` · ${request.candidate_phone}` : ""}
          </p>
          <p className="mt-3 text-sm font-semibold text-[#F5ECD7]/70">
            {request.branch_name} · Submitted by {request.branch_manager_name ?? "Branch Manager"}
          </p>
          <p className="mt-1 text-xs uppercase tracking-[0.12em] text-[#F5ECD7]/35">
            Submitted {formatDateTime(request.created_at)}
          </p>
        </div>
        {request.source === "BRANCH_REQUEST" && request.status === "PENDING_OPS_APPROVAL" ? (
          <div className="flex gap-3">
            <button
              className="rounded-xl border border-[#27AE60]/40 px-4 py-2 text-sm font-bold text-[#27AE60] hover:bg-[#27AE60]/10"
              type="button"
              onClick={onApprove}
            >
              Approve
            </button>
            <button
              className="rounded-xl border border-[#E74C3C]/40 px-4 py-2 text-sm font-bold text-[#E74C3C] hover:bg-[#E74C3C]/10"
              type="button"
              onClick={onReject}
            >
              Reject
            </button>
          </div>
        ) : null}
      </div>
      {request.ops_decision_note ? (
        <p className="mt-4 rounded-xl border border-white/[0.07] bg-[#221515] px-3 py-2 text-sm text-[#F5ECD7]/65">
          Note: {request.ops_decision_note}
        </p>
      ) : null}
    </article>
  );
}


function SourceBadge({ source }: { source: HireRequestSource }) {
  if (source === "DIRECT") {
    return (
      <span className="rounded-full border border-[#2980B9]/30 bg-[#2980B9]/15 px-3 py-1 text-[11px] font-extrabold text-[#8FD3FF]">
        Direct Hire
      </span>
    );
  }
  return (
    <span className="rounded-full border border-[#E8B96A]/25 bg-[#E8B96A]/10 px-3 py-1 text-[11px] font-extrabold text-[#E8B96A]">
      Branch Request
    </span>
  );
}


function FilterSelect({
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
    <label className="block min-w-[220px]">
      <span className="mb-2 flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.14em] text-[#F5ECD7]/45">
        <Filter size={13} />
        {label}
      </span>
      <select
        className="h-11 w-full rounded-xl border border-white/[0.07] bg-[#221515] px-3 text-sm font-bold text-[#F5ECD7] outline-none focus:border-[#E8B96A]/60"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  );
}


function StatusBadge({ status }: { status: HireRequestStatus }) {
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
      label: "Pending Ops Review",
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
        "rounded-full border px-3 py-1 text-[11px] font-extrabold",
        config[status].className,
      ].join(" ")}
    >
      {config[status].label}
    </span>
  );
}


function Alert({ message, tone }: { message: string; tone: "error" | "success" }) {
  return (
    <p
      className={[
        "rounded-xl border px-4 py-3 text-sm font-semibold",
        tone === "success"
          ? "border-[#27AE60]/30 bg-[#27AE60]/10 text-[#F5ECD7]"
          : "border-[#E74C3C]/30 bg-[#E74C3C]/10 text-[#F5ECD7]",
      ].join(" ")}
    >
      {message}
    </p>
  );
}


function formatDateTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}
