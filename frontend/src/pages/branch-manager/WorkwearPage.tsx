import { ArrowLeft, Check, Package, X } from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { useBranchManager } from "../../layouts/BranchManagerLayout";
import {
  listBranchWorkwearRequests,
  reviewWorkwearRequest,
} from "../../services/workwearRequestService";
import type {
  WorkwearRequestItem,
  WorkwearRequestStatus,
  WorkwearReviewDecision,
} from "../../types/workwearRequest";


type StatusFilter = WorkwearRequestStatus | "ALL";


export default function WorkwearPage() {
  const { assignedBranches, selectedBranchId } = useBranchManager();
  const [requests, setRequests] = useState<WorkwearRequestItem[]>([]);
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [reviewTarget, setReviewTarget] = useState<WorkwearRequestItem | null>(null);
  const [reviewDecision, setReviewDecision] =
    useState<WorkwearReviewDecision>("APPROVED");
  const [reviewNote, setReviewNote] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isReviewing, setIsReviewing] = useState(false);

  async function loadRequests() {
    setIsLoading(true);
    setError("");
    try {
      const response = await listBranchWorkwearRequests({
        branchId: branchFilter === "ALL" ? undefined : branchFilter,
        status: statusFilter,
      });
      setRequests(response.items);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load workwear requests.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadRequests();
  }, [branchFilter, statusFilter]);

  useEffect(() => {
    if (assignedBranches.length <= 1) {
      setBranchFilter("ALL");
      return;
    }
    if (selectedBranchId) {
      setBranchFilter(selectedBranchId);
    }
  }, [assignedBranches.length, selectedBranchId]);

  const summary = useMemo(
    () => ({
      total: requests.length,
      pending: requests.filter((request) => request.status === "PENDING").length,
      approved: requests.filter((request) => request.status === "APPROVED").length,
      rejected: requests.filter((request) => request.status === "REJECTED").length,
    }),
    [requests],
  );

  function openReviewModal(
    request: WorkwearRequestItem,
    decision: WorkwearReviewDecision,
  ) {
    setReviewTarget(request);
    setReviewDecision(decision);
    setReviewNote("");
    setReviewError("");
    setError("");
    setSuccess("");
  }

  async function handleReviewSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reviewTarget) return;
    const normalizedNote = reviewNote.trim();
    if (reviewDecision === "REJECTED" && !normalizedNote) {
      setReviewError("Rejection reason is required.");
      return;
    }
    setIsReviewing(true);
    setReviewError("");
    try {
      await reviewWorkwearRequest(reviewTarget.id, {
        decision: reviewDecision,
        note: normalizedNote || null,
      });
      setReviewTarget(null);
      setSuccess(
        reviewDecision === "APPROVED"
          ? "Workwear request approved."
          : "Workwear request rejected.",
      );
      await loadRequests();
    } catch (caughtError) {
      setReviewError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to review workwear request.",
      );
    } finally {
      setIsReviewing(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <Link
            className="mb-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-black text-gray-700 transition hover:border-[#C0392B]/25 hover:text-[#C0392B]"
            to="/branch-manager/requests"
          >
            <ArrowLeft size={16} />
            Back to Requests
          </Link>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
            Workwear
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-gray-900">
            Workwear Requests
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            Review uniform and workwear requests from your team.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          {assignedBranches.length > 1 ? (
            <label className="block">
              <span className="mb-2 block text-xs font-black uppercase tracking-[0.12em] text-gray-500">
                Branch
              </span>
              <select
                className="h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-bold text-gray-900 outline-none focus:border-[#E8B96A]"
                value={branchFilter}
                onChange={(event) => setBranchFilter(event.target.value)}
              >
                <option value="ALL">All assigned branches</option>
                {assignedBranches.map((branch) => (
                  <option key={branch.branch_id} value={branch.branch_id}>
                    {branch.branch_name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="block">
            <span className="mb-2 block text-xs font-black uppercase tracking-[0.12em] text-gray-500">
              Status
            </span>
            <select
              className="h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm font-bold text-gray-900 outline-none focus:border-[#E8B96A]"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            >
              <option value="ALL">All</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="FULFILLED">Fulfilled</option>
            </select>
          </label>
        </div>
      </header>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="rounded-2xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-4 py-3 text-sm font-bold text-[#166534]">
          {success}
        </div>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Total Requests" value={summary.total} />
        <SummaryCard label="Pending Review" value={summary.pending} />
        <SummaryCard label="Approved" value={summary.approved} />
        <SummaryCard label="Rejected" value={summary.rejected} />
      </section>

      <section className="space-y-3">
        {isLoading ? (
          [0, 1, 2].map((item) => (
            <div className="h-36 animate-pulse rounded-3xl bg-white" key={item} />
          ))
        ) : requests.length ? (
          requests.map((request) => (
            <RequestCard
              key={request.id}
              request={request}
              onApprove={() => openReviewModal(request, "APPROVED")}
              onReject={() => openReviewModal(request, "REJECTED")}
            />
          ))
        ) : (
          <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-8 text-center shadow-sm">
            <Package className="mx-auto text-gray-400" size={34} />
            <h2 className="mt-4 text-lg font-black text-gray-900">
              No workwear requests found.
            </h2>
          </div>
        )}
      </section>

      {reviewTarget ? (
        <ReviewModal
          decision={reviewDecision}
          error={reviewError}
          isSubmitting={isReviewing}
          note={reviewNote}
          request={reviewTarget}
          onCancel={() => setReviewTarget(null)}
          onNoteChange={setReviewNote}
          onSubmit={handleReviewSubmit}
        />
      ) : null}
    </div>
  );
}


function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">
        {label}
      </p>
      <p className="mt-3 text-3xl font-black text-gray-900">{value}</p>
    </article>
  );
}


function RequestCard({
  onApprove,
  onReject,
  request,
}: {
  onApprove: () => void;
  onReject: () => void;
  request: WorkwearRequestItem;
}) {
  return (
    <article className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#C0392B]/10 text-sm font-black text-[#C0392B]">
              {initials(request.staff_name)}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-black text-gray-900">
                {request.staff_name}
              </h2>
              <p className="truncate text-sm font-semibold text-gray-500">
                {request.branch_name ?? "Branch not available"}
              </p>
            </div>
          </div>
          <div className="mt-4">
            <p className="text-xl font-black text-gray-900">{request.item_type}</p>
            <p className="mt-1 text-sm font-semibold text-gray-500">
              Size: {request.size || "Not Applicable"} · Requested{" "}
              {formatDateTime(request.created_at)}
            </p>
          </div>
          {request.notes ? (
            <p className="mt-4 rounded-2xl bg-gray-50 px-4 py-3 text-sm leading-6 text-gray-600">
              {request.notes}
            </p>
          ) : null}
          {request.reviewed_by_name && request.reviewed_at ? (
            <p className="mt-3 text-sm text-gray-500">
              Reviewed by {request.reviewed_by_name} ·{" "}
              {formatDateTime(request.reviewed_at)}
            </p>
          ) : null}
          {request.review_note ? (
            <p className="mt-2 text-sm font-semibold text-gray-600">
              Note: {request.review_note}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-col gap-3">
          <StatusBadge status={request.status} />
          {request.status === "PENDING" ? (
            <div className="flex gap-2">
              <button
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#27AE60] px-4 text-sm font-black text-[color:#FFFFFF]"
                type="button"
                onClick={onApprove}
              >
                <Check size={16} />
                Approve
              </button>
              <button
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-red-200 px-4 text-sm font-black text-red-700"
                type="button"
                onClick={onReject}
              >
                <X size={16} />
                Reject
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}


function ReviewModal({
  decision,
  error,
  isSubmitting,
  note,
  onCancel,
  onNoteChange,
  onSubmit,
  request,
}: {
  decision: WorkwearReviewDecision;
  error: string;
  isSubmitting: boolean;
  note: string;
  onCancel: () => void;
  onNoteChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  request: WorkwearRequestItem;
}) {
  const isRejecting = decision === "REJECTED";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 backdrop-blur-sm">
      <form
        className="w-full max-w-lg rounded-3xl border border-gray-200 bg-white p-6 shadow-xl"
        onSubmit={onSubmit}
      >
        <h2 className="text-xl font-black text-gray-900">
          {isRejecting
            ? "Reject this workwear request"
            : "Approve this workwear request?"}
        </h2>
        <p className="mt-2 text-sm leading-6 text-gray-500">
          {request.staff_name} requested {request.item_type}{" "}
          {request.size || "Not Applicable"}.
        </p>
        <label className="mt-5 block">
          <span className="mb-2 block text-sm font-black text-gray-700">
            {isRejecting ? "Reason" : "Note optional"}
          </span>
          <textarea
            className="min-h-28 w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm text-gray-900 outline-none focus:border-[#E8B96A]"
            required={isRejecting}
            value={note}
            onChange={(event) => onNoteChange(event.target.value)}
          />
        </label>
        {error ? (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
            {error}
          </p>
        ) : null}
        <div className="mt-6 flex justify-end gap-3">
          <button
            className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-black text-gray-700"
            disabled={isSubmitting}
            type="button"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className={[
              "min-h-11 rounded-xl px-4 text-sm font-black text-[color:#FFFFFF] disabled:opacity-60",
              isRejecting ? "bg-[#E74C3C]" : "bg-[#27AE60]",
            ].join(" ")}
            disabled={isSubmitting}
            type="submit"
          >
            {isSubmitting
              ? "Saving..."
              : isRejecting
                ? "Reject Request"
                : "Approve Request"}
          </button>
        </div>
      </form>
    </div>
  );
}


function StatusBadge({ status }: { status: WorkwearRequestStatus }) {
  const styles: Record<WorkwearRequestStatus, string> = {
    PENDING: "bg-[#F39C12]/10 text-[#9A5B00]",
    APPROVED: "bg-[#2980B9]/10 text-[#1D4F73]",
    FULFILLED: "bg-[#27AE60]/10 text-[#166534]",
    REJECTED: "bg-[#E74C3C]/10 text-[#B91C1C]",
  };
  return (
    <span
      className={`inline-flex justify-center rounded-full px-3 py-1 text-xs font-black ${styles[status]}`}
    >
      {status}
    </span>
  );
}


function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}


function formatDateTime(value?: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}
