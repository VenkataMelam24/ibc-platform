import {
  Copy,
  Filter,
  UserPlus,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import { listBranches } from "../../services/branchService";
import {
  createAccountFromHireRequest,
  listHireRequests,
} from "../../services/hireRequestService";
import type { BranchListItem } from "../../types/branch";
import type {
  CreateAccountResponse,
  HireRequestItem,
  HireRequestSource,
  HireRequestStatus,
} from "../../types/hireRequest";


export default function HireRequestsPage() {
  const [branches, setBranches] = useState<BranchListItem[]>([]);
  const [requests, setRequests] = useState<HireRequestItem[]>([]);
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<HireRequestStatus | "ALL">("ALL");
  const [sourceFilter, setSourceFilter] = useState<HireRequestSource | "ALL">("ALL");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<HireRequestItem | null>(null);
  const [inviteResult, setInviteResult] = useState<CreateAccountResponse | null>(null);

  async function loadData() {
    setIsLoading(true);
    setError("");
    try {
      const [branchList, requestList] = await Promise.all([
        listBranches(),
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

  const summary = useMemo(
    () => ({
      awaiting: requests.filter((request) => request.status === "APPROVED_BY_OPS").length,
      created: requests.filter((request) => request.status === "ACCOUNT_CREATED").length,
      direct: requests.filter((request) => request.source === "DIRECT").length,
      pending: requests.filter(
        (request) => request.status === "PENDING_OPS_APPROVAL",
      ).length,
      total: requests.length,
    }),
    [requests],
  );

  async function handleCreateAccount() {
    if (!selectedRequest) return;
    setIsCreating(true);
    setError("");
    setSuccess("");
    try {
      const response = await createAccountFromHireRequest(selectedRequest.id);
      setInviteResult(response);
      setSuccess(
        `Account created and invite generated for ${selectedRequest.candidate_name}.`,
      );
      await loadData();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to create staff account.",
      );
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <SuperAdminLayout
      title="Hire Requests"
      subtitle="All new staff requests across IBC branches"
    >
      <div className="space-y-6">
        <section className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#C0392B]">
            Workforce
          </p>
          <div className="mt-3 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-gray-950">
                Hire Requests
              </h1>
              <p className="mt-2 text-sm text-gray-500">
                All new staff requests across IBC branches.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <FilterSelect
                label="Branch"
                value={branchFilter}
                onChange={setBranchFilter}
              >
                <option value="ALL">All branches</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </FilterSelect>
              <FilterSelect
                label="Source"
                value={sourceFilter}
                onChange={(value) =>
                  setSourceFilter(value as HireRequestSource | "ALL")
                }
              >
                <option value="ALL">All sources</option>
                <option value="BRANCH_REQUEST">Branch Requests</option>
                <option value="DIRECT">Direct Hires</option>
              </FilterSelect>
              <FilterSelect
                label="Status"
                value={statusFilter}
                onChange={(value) =>
                  setStatusFilter(value as HireRequestStatus | "ALL")
                }
              >
                <option value="ALL">All statuses</option>
                <option value="PENDING_OPS_APPROVAL">Pending Ops Review</option>
                <option value="APPROVED_BY_OPS">Awaiting Account Creation</option>
                <option value="REJECTED_BY_OPS">Rejected</option>
                <option value="ACCOUNT_CREATED">Account Created</option>
              </FilterSelect>
            </div>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-5">
          <SummaryPill label="Total Requests" value={summary.total} />
          <SummaryPill label="Pending Ops Review" value={summary.pending} />
          <SummaryPill label="Awaiting Account Creation" value={summary.awaiting} />
          <SummaryPill label="Accounts Created" value={summary.created} />
          <SummaryPill label="Direct Hires" tone="blue" value={summary.direct} />
        </section>

        {error ? <Alert tone="error" message={error} /> : null}
        {success ? <Alert tone="success" message={success} /> : null}

        {isLoading ? (
          <div className="grid gap-4">
            {[0, 1, 2].map((item) => (
              <div
                className="h-52 animate-pulse rounded-xl border border-neutral-200 bg-white"
                key={item}
              />
            ))}
          </div>
        ) : requests.length ? (
          <section className="grid gap-4">
            {requests.map((request) => (
              <RequestCard
                key={request.id}
                request={request}
                onCreate={() => {
                  setInviteResult(null);
                  setError("");
                  setSuccess("");
                  setSelectedRequest(request);
                }}
              />
            ))}
          </section>
        ) : (
          <section className="rounded-xl border border-neutral-200 bg-white p-8 text-center shadow-sm">
            <UserPlus className="mx-auto text-[#C0392B]" size={34} />
            <h2 className="mt-4 text-xl font-extrabold text-gray-950">
              No hire requests found.
            </h2>
            <p className="mt-2 text-sm text-gray-500">
              Branch Manager hiring requests will appear here after submission.
            </p>
          </section>
        )}

        {selectedRequest ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
            <section className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-extrabold text-gray-950">
                    Create Staff Account
                  </h2>
                  <p className="mt-2 text-sm text-gray-500">
                    This will create a staff invite, assign them to the branch,
                    and generate an invite link/OTP.
                  </p>
                </div>
                <button
                  aria-label="Close modal"
                  className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                  type="button"
                  onClick={() => {
                    setSelectedRequest(null);
                    setInviteResult(null);
                  }}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="mt-5 grid gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4 sm:grid-cols-2">
                <ModalFact label="Candidate" value={selectedRequest.candidate_name} />
                <ModalFact label="Email" value={selectedRequest.candidate_email} />
                <ModalFact
                  label="Phone"
                  value={selectedRequest.candidate_phone ?? "Not provided"}
                />
                <ModalFact label="Branch" value={selectedRequest.branch_name} />
              </div>

              {inviteResult ? (
                <section className="mt-5 rounded-xl border border-[#27AE60]/25 bg-[#27AE60]/10 p-4">
                  <h3 className="font-extrabold text-gray-950">
                    {inviteResult.email_sent
                      ? `Invite emailed to ${selectedRequest.candidate_email}`
                      : "Invite created"}
                  </h3>
                  <p className="mt-1 text-sm text-gray-700">
                    {inviteResult.email_sent
                      ? "They get the link and code by email. If it does not arrive (check spam), resend the invite from Users."
                      : "The invite email could not be sent. Share these details with them yourself."}
                  </p>
                  {inviteResult.invite_link ? (
                    <CopyRow label="Invite Link" value={inviteResult.invite_link} />
                  ) : null}
                  {inviteResult.otp ? (
                    <CopyRow label="OTP" value={inviteResult.otp} />
                  ) : null}
                </section>
              ) : null}

              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
                <button
                  className="rounded-xl border border-neutral-200 px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-50"
                  disabled={isCreating}
                  type="button"
                  onClick={() => {
                    setSelectedRequest(null);
                    setInviteResult(null);
                  }}
                >
                  Close
                </button>
                {!inviteResult ? (
                  <button
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={isCreating}
                    type="button"
                    onClick={handleCreateAccount}
                  >
                    <UserPlus size={16} />
                    {isCreating ? "Creating..." : "Accept and Create Account"}
                  </button>
                ) : null}
              </div>
            </section>
          </div>
        ) : null}
      </div>
    </SuperAdminLayout>
  );
}


function RequestCard({
  onCreate,
  request,
}: {
  onCreate: () => void;
  request: HireRequestItem;
}) {
  if (request.source === "DIRECT") {
    const creator = request.created_by_name ?? "Head Office";
    const creatorRole = request.created_by_role ?? "Head Office";
    const actionedAt = request.admin_actioned_at ?? request.created_at;

    return (
      <article className="overflow-hidden rounded-xl border border-[#2980B9]/25 bg-white shadow-sm">
        <div className="p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-xl font-extrabold text-gray-950">
                  {request.candidate_name}
                </h2>
                <SourceBadge source="DIRECT" />
              </div>
              <p className="mt-2 text-sm text-gray-500">
                {request.candidate_email}
                {request.candidate_phone ? ` · ${request.candidate_phone}` : ""}
              </p>
              <p className="mt-3 text-sm font-semibold text-gray-700">
                {request.branch_name}
              </p>
              <p className="mt-1 text-sm font-semibold text-[#2980B9]">
                Created directly by {creator} · {creatorRole}
              </p>
            </div>
          </div>
          <div className="mt-5 rounded-lg border border-[#2980B9]/20 bg-[#2980B9]/10 p-3">
            <div className="flex items-start gap-3">
              <span className="mt-1 h-3 w-3 rounded-full bg-[#2980B9]" />
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#1B6FA0]">
                  Account Created
                </p>
                <p className="mt-1 text-sm font-semibold text-gray-700">
                  Account created by {creator} on {formatDateTime(actionedAt)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
      <div className="p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-extrabold text-gray-950">
                {request.candidate_name}
              </h2>
              <SourceBadge source={request.source} />
              <StatusBadge status={request.status} />
            </div>
            <p className="mt-2 text-sm text-gray-500">
              {request.candidate_email}
              {request.candidate_phone ? ` · ${request.candidate_phone}` : ""}
            </p>
            <p className="mt-3 text-sm font-semibold text-gray-700">
              {request.branch_name} · Submitted by {request.branch_manager_name ?? "Branch Manager"}
            </p>
          </div>
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <TimelineItem
            label="Submitted by Branch Manager"
            value={formatDateTime(request.created_at)}
          />
          <TimelineItem
            label={
              request.status === "REJECTED_BY_OPS"
                ? "Rejected by Ops Manager"
                : "Approved by Ops Manager"
            }
            value={
              request.ops_reviewed_at
                ? `${request.ops_manager_name ?? "Operations Manager"} · ${formatDateTime(
                    request.ops_reviewed_at,
                  )}`
                : "Pending"
            }
          />
          <TimelineItem
            label="Account Created by Admin"
            value={
              request.admin_actioned_at
                ? `${request.admin_actioned_by_name ?? "Admin"} · ${formatDateTime(
                    request.admin_actioned_at,
                  )}`
                : "Pending"
            }
          />
        </div>
        {request.ops_decision_note ? (
          <p className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-gray-600">
            Ops note: {request.ops_decision_note}
          </p>
        ) : null}
      </div>
      {request.source === "BRANCH_REQUEST" && request.status === "APPROVED_BY_OPS" ? (
        <button
          className="flex w-full items-center justify-center gap-2 bg-[#C0392B] px-4 py-4 text-sm font-extrabold text-white hover:bg-[#A93226]"
          type="button"
          onClick={onCreate}
        >
          <UserPlus size={17} />
          Accept and Create Account
        </button>
      ) : null}
    </article>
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
      <span className="mb-2 flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.14em] text-gray-500">
        <Filter size={13} />
        {label}
      </span>
      <select
        className="h-11 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm font-bold text-gray-900 outline-none focus:border-[#C0392B]/60 focus:ring-2 focus:ring-[#C0392B]/10"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  );
}


function SummaryPill({
  label,
  tone = "default",
  value,
}: {
  label: string;
  tone?: "blue" | "default";
  value: number;
}) {
  return (
    <article
      className={[
        "rounded-xl border bg-white p-4 shadow-sm",
        tone === "blue" ? "border-[#2980B9]/25" : "border-neutral-200",
      ].join(" ")}
    >
      <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-gray-400">
        {label}
      </p>
      <p
        className={[
          "mt-2 text-3xl font-extrabold",
          tone === "blue" ? "text-[#2980B9]" : "text-gray-950",
        ].join(" ")}
      >
        {value}
      </p>
    </article>
  );
}


function SourceBadge({ source }: { source: HireRequestSource }) {
  if (source === "DIRECT") {
    return (
      <span className="rounded-full bg-[#2980B9]/10 px-3 py-1 text-xs font-extrabold text-[#1B6FA0]">
        Direct Hire
      </span>
    );
  }
  return (
    <span className="rounded-full bg-[#E8B96A]/15 px-3 py-1 text-xs font-extrabold text-[#8A5A0A]">
      Branch Request
    </span>
  );
}


function StatusBadge({ status }: { status: HireRequestStatus }) {
  const config: Record<HireRequestStatus, { label: string; className: string }> = {
    ACCOUNT_CREATED: {
      label: "Account Created",
      className: "bg-[#27AE60]/10 text-[#1F8F50]",
    },
    APPROVED_BY_OPS: {
      label: "Awaiting Account Creation",
      className: "bg-[#2D9CDB]/10 text-[#1B6FA0]",
    },
    PENDING_OPS_APPROVAL: {
      label: "Pending Ops Review",
      className: "bg-[#F39C12]/10 text-[#A96500]",
    },
    REJECTED_BY_OPS: {
      label: "Rejected",
      className: "bg-[#E74C3C]/10 text-[#C0392B]",
    },
  };
  return (
    <span className={["rounded-full px-3 py-1 text-xs font-extrabold", config[status].className].join(" ")}>
      {config[status].label}
    </span>
  );
}


function TimelineItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
      <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-gray-400">
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-gray-700">{value}</p>
    </div>
  );
}


function ModalFact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-gray-400">
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-gray-800">{value}</p>
    </div>
  );
}


function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="mt-3 rounded-lg border border-[#27AE60]/20 bg-white/70 p-3">
      <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-gray-500">
        {label}
      </p>
      <div className="mt-2 flex items-center gap-2">
        <code className="min-w-0 flex-1 overflow-x-auto rounded bg-neutral-100 px-2 py-1 text-xs text-gray-800">
          {value}
        </code>
        <button
          aria-label={`Copy ${label}`}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-200 bg-white text-gray-600 hover:text-[#C0392B]"
          type="button"
          onClick={() => void navigator.clipboard?.writeText(value)}
        >
          <Copy size={15} />
        </button>
      </div>
    </div>
  );
}


function Alert({ message, tone }: { message: string; tone: "error" | "success" }) {
  return (
    <p
      className={[
        "rounded-xl border px-4 py-3 text-sm font-semibold",
        tone === "success"
          ? "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F8F50]"
          : "border-[#E74C3C]/25 bg-[#E74C3C]/10 text-[#C0392B]",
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
