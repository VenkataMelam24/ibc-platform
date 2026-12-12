import { CheckCircle, XCircle } from "lucide-react";
import { useEffect, useState } from "react";

import {
  listCoverRequests,
  respondCoverRequest,
} from "../../services/rosterCoverRequestService";
import { useAuth } from "../../services/AuthContext";
import type {
  CoverRequestDecision,
  RosterCoverRequest,
} from "../../types/rosterCoverRequest";


type CoverRequestsPanelMode = "staff" | "branch-manager" | "operations";


export default function CoverRequestsPanel({
  assignedBranchIds = [],
  mode,
}: {
  assignedBranchIds?: string[];
  mode: CoverRequestsPanelMode;
}) {
  const { user } = useAuth();
  const [requests, setRequests] = useState<RosterCoverRequest[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [activeRequestId, setActiveRequestId] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function loadRequests() {
    setIsLoading(true);
    setError("");
    try {
      const response = await listCoverRequests();
      setRequests(response.items);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load cover requests.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadRequests();
  }, []);

  async function handleRespond(
    request: RosterCoverRequest,
    decision: CoverRequestDecision,
  ) {
    setActiveRequestId(request.id);
    setError("");
    setSuccess("");
    try {
      await respondCoverRequest(request.id, decision, notes[request.id] ?? "");
      setSuccess(
        decision === "APPROVED" ? "Cover request approved." : "Cover request rejected.",
      );
      await loadRequests();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to respond to cover request.",
      );
    } finally {
      setActiveRequestId("");
    }
  }

  return (
    <div className="space-y-5">
      {error ? (
        <p className="rounded-xl border border-[#E74C3C]/25 bg-[#E74C3C]/10 px-4 py-3 text-sm font-black text-[#C0392B]">
          {error}
        </p>
      ) : null}
      {success ? (
        <p className="rounded-xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-4 py-3 text-sm font-black text-[#1F7A43]">
          {success}
        </p>
      ) : null}

      {isLoading ? (
        [0, 1, 2].map((item) => (
          <div className="h-36 animate-pulse rounded-2xl bg-white" key={item} />
        ))
      ) : requests.length ? (
        requests.map((request) => {
          const canRespond = canRespondToRequest(
            request,
            mode,
            assignedBranchIds,
            user?.id,
          );
          const requestedPersonLabel =
            request.requested_staff_role_label ??
            (request.requested_staff_is_home_manager ? "Branch Manager" : "Staff");
          return (
            <article
              className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"
              key={request.id}
            >
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-black text-gray-900">
                      {request.role_name}
                    </h3>
                    <StatusPill status={request.status} />
                  </div>
                  <p className="mt-2 text-sm font-bold text-gray-600">
                    {request.day_of_week} · {toTime(request.shift_start)}-
                    {toTime(request.shift_end)} · Week of {formatDate(request.week_start)}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-gray-500">
                    {request.source_branch_name} requesting{" "}
                    {request.requested_staff_name} · {requestedPersonLabel} from{" "}
                    {request.target_branch_name}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-gray-500">
                    Original staff: {request.original_staff_name}
                  </p>
                  {request.reason ? (
                    <p className="mt-3 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
                      {request.reason}
                    </p>
                  ) : null}
                </div>
                <div className="grid gap-2 text-xs font-black text-gray-600 sm:min-w-56">
                  <DecisionLine label="Requested Person" value={request.staff_decision} />
                  {request.requested_staff_is_home_manager ? (
                    <p className="rounded-lg bg-[#E8B96A]/15 px-3 py-2 text-[#8A5A12]">
                      Requested person is also the home Branch Manager. One approval
                      completes both steps.
                    </p>
                  ) : (
                    <DecisionLine
                      label="Home Branch Manager"
                      value={request.home_manager_decision}
                    />
                  )}
                  <p className="rounded-lg bg-gray-50 px-3 py-2 text-[#6B7280]">
                    {approvalStatusText(request)}
                  </p>
                </div>
              </div>

              {canRespond ? (
                <div className="mt-5 rounded-2xl border border-gray-200 bg-gray-50 p-4">
                  <textarea
                    className="min-h-20 w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm text-gray-900 outline-none focus:border-[#C0392B]"
                    placeholder="Optional note"
                    value={notes[request.id] ?? ""}
                    onChange={(event) =>
                      setNotes((current) => ({
                        ...current,
                        [request.id]: event.target.value,
                      }))
                    }
                  />
                  <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:justify-end">
                    <button
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#E74C3C]/25 bg-[#E74C3C]/10 px-4 text-sm font-black text-[#C0392B] disabled:opacity-50"
                      disabled={activeRequestId === request.id}
                      type="button"
                      onClick={() => handleRespond(request, "REJECTED")}
                    >
                      <XCircle size={16} />
                      Reject
                    </button>
                    <button
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-4 text-sm font-black text-[#1F7A43] disabled:opacity-50"
                      disabled={activeRequestId === request.id}
                      type="button"
                      onClick={() => handleRespond(request, "APPROVED")}
                    >
                      <CheckCircle size={16} />
                      Approve
                    </button>
                  </div>
                </div>
              ) : null}
            </article>
          );
        })
      ) : (
        <section className="rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center shadow-sm">
          <h2 className="text-lg font-black text-gray-900">No cover requests</h2>
          <p className="mt-2 text-sm font-semibold text-gray-500">
            Cross-branch roster cover requests will appear here.
          </p>
        </section>
      )}
    </div>
  );
}


function canRespondToRequest(
  request: RosterCoverRequest,
  mode: CoverRequestsPanelMode,
  assignedBranchIds: string[],
  currentUserId?: string,
) {
  if (["REJECTED", "APPLIED", "CANCELLED"].includes(request.status)) return false;
  if (currentUserId === request.requested_staff_id && !request.staff_decision) {
    return true;
  }
  if (mode === "staff") return !request.staff_decision;
  if (mode === "branch-manager") {
    if (request.requested_staff_is_home_manager) return false;
    return (
      !request.home_manager_decision &&
      assignedBranchIds.includes(request.target_branch_id)
    );
  }
  return false;
}


function approvalStatusText(request: RosterCoverRequest) {
  if (request.status === "APPLIED") return "Applied";
  if (request.status === "REJECTED") return "Rejected";
  if (request.requested_staff_is_home_manager) {
    return request.staff_decision
      ? "Same person approval completed"
      : "Waiting for requested Branch Manager approval";
  }
  if (!request.staff_decision && !request.home_manager_decision) {
    return "Waiting for staff and home branch manager approval";
  }
  if (!request.staff_decision) return "Waiting for staff approval";
  if (!request.home_manager_decision) return "Waiting for home manager approval";
  return "Ready to apply";
}


function DecisionLine({
  label,
  value,
}: {
  label: string;
  value?: CoverRequestDecision | null;
}) {
  const text = value ?? "Pending";
  const className =
    value === "APPROVED"
      ? "text-[#1F7A43]"
      : value === "REJECTED"
        ? "text-[#C0392B]"
        : "text-[#B9770E]";
  return (
    <p className="flex justify-between gap-4 rounded-lg bg-gray-50 px-3 py-2">
      <span>{label}</span>
      <span className={className}>{text}</span>
    </p>
  );
}


function StatusPill({ status }: { status: string }) {
  const tone = status === "APPLIED" ? "green" : status === "REJECTED" ? "red" : "amber";
  const className = {
    amber: "border-[#F39C12]/30 bg-[#F39C12]/10 text-[#8A5A12]",
    green: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F7A43]",
    red: "border-[#E74C3C]/25 bg-[#E74C3C]/10 text-[#C0392B]",
  }[tone];
  return (
    <span className={`rounded-full border px-3 py-1 text-xs font-black ${className}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}


function toTime(value: string) {
  return value.slice(0, 5);
}


function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}
