import { Package, Plus, X } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import CoverRequestsPanel from "../../components/roster/CoverRequestsPanel";
import {
  createWorkwearRequest,
  listMyWorkwearRequests,
} from "../../services/workwearRequestService";
import type {
  WorkwearRequestCreatePayload,
  WorkwearRequestItem,
  WorkwearRequestStatus,
} from "../../types/workwearRequest";


type MainTab = "workwear" | "cover";
type WorkwearPane = "request" | "history";

const itemTypes = [
  "Chef Jacket",
  "Chef Trousers",
  "Apron",
  "Cap",
  "Safety Shoes",
  "T-Shirt",
  "Other",
];

const sizes = ["XS", "S", "M", "L", "XL", "XXL", "3XL", "Not Applicable"];


export default function RequestsPage() {
  const [tab, setTab] = useState<MainTab>("workwear");
  const [pane, setPane] = useState<WorkwearPane>("request");
  const [requests, setRequests] = useState<WorkwearRequestItem[]>([]);
  const [form, setForm] = useState<WorkwearRequestCreatePayload>({
    item_type: itemTypes[0],
    size: sizes[0],
    notes: "",
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function loadRequests() {
    setIsLoading(true);
    setError("");
    try {
      const response = await listMyWorkwearRequests();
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
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setIsSubmitting(true);
    try {
      await createWorkwearRequest({
        item_type: form.item_type,
        size: form.size || null,
        notes: form.notes?.trim() || null,
      });
      setForm({ item_type: itemTypes[0], size: sizes[0], notes: "" });
      setSuccess("Workwear request submitted.");
      await loadRequests();
      setPane("history");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to submit workwear request.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-3">
      {/* Main tabs */}
      <div className="flex gap-1 rounded-xl bg-gray-100 p-1">
        <TabButton active={tab === "workwear"} onClick={() => setTab("workwear")}>
          Work Wear
        </TabButton>
        <TabButton active={tab === "cover"} onClick={() => setTab("cover")}>
          Cover Request
        </TabButton>
      </div>

      {tab === "workwear" ? (
        <div className="space-y-3">
          {/* Workwear pane switcher */}
          <div className="flex gap-2 border-b border-gray-200 pb-0">
            <PaneTab active={pane === "request"} onClick={() => { setPane("request"); setError(""); setSuccess(""); }}>
              New Request
            </PaneTab>
            <PaneTab active={pane === "history"} onClick={() => setPane("history")}>
              History
            </PaneTab>
          </div>

          {error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
              {error}
            </div>
          ) : null}
          {success ? (
            <div className="rounded-xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-3 py-2 text-xs font-bold text-[#166534]">
              {success}
            </div>
          ) : null}

          {pane === "request" ? (
            <form className="space-y-3" onSubmit={handleSubmit}>
              <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                <p className="text-[11px] font-black uppercase tracking-[0.12em] text-gray-400">
                  Item Details
                </p>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-black text-gray-700">
                      Item Type
                    </span>
                    <select
                      className="h-10 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 text-xs font-bold text-gray-900 outline-none focus:border-[#6B1E2E]"
                      value={form.item_type}
                      onChange={(e) => setForm((f) => ({ ...f, item_type: e.target.value }))}
                    >
                      {itemTypes.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-black text-gray-700">
                      Size
                    </span>
                    <select
                      className="h-10 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 text-xs font-bold text-gray-900 outline-none focus:border-[#6B1E2E]"
                      value={form.size ?? ""}
                      onChange={(e) => setForm((f) => ({ ...f, size: e.target.value }))}
                    >
                      {sizes.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="mt-3 block">
                  <span className="mb-1.5 block text-xs font-black text-gray-700">
                    Notes <span className="font-semibold text-gray-400">(optional)</span>
                  </span>
                  <textarea
                    className="min-h-[80px] w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-xs text-gray-900 outline-none focus:border-[#6B1E2E]"
                    placeholder="Reason or any extra details..."
                    value={form.notes ?? ""}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  />
                </label>
              </div>
              <button
                className="w-full min-h-[44px] rounded-xl bg-[#6B1E2E] text-sm font-black text-white disabled:opacity-60"
                disabled={isSubmitting}
                type="submit"
              >
                {isSubmitting ? "Submitting..." : "Submit Request"}
              </button>
            </form>
          ) : (
            /* History pane */
            <div className="space-y-2.5">
              {isLoading ? (
                [0, 1, 2].map((i) => (
                  <div className="h-20 animate-pulse rounded-2xl bg-white" key={i} />
                ))
              ) : requests.length ? (
                requests.map((request) => (
                  <WorkwearRequestCard key={request.id} request={request} />
                ))
              ) : (
                <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center">
                  <Package className="mx-auto text-gray-300" size={28} />
                  <p className="mt-3 text-sm font-black text-gray-500">No requests yet</p>
                  <p className="mt-1 text-xs text-gray-400">
                    Submit a request from the New Request tab.
                  </p>
                  <button
                    className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-gray-200 px-3 text-xs font-black text-gray-700"
                    type="button"
                    onClick={() => setPane("request")}
                  >
                    <Plus size={13} />
                    New Request
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* Cover requests tab */
        <div className="space-y-3">
          <p className="px-0.5 text-xs leading-5 text-gray-500">
            Cover requests sent to you from other staff or branches appear here.
          </p>
          <CoverRequestsPanel mode="staff" />
        </div>
      )}
    </div>
  );
}


function TabButton({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      className={[
        "flex-1 rounded-lg py-2 text-xs font-black transition-all",
        active
          ? "bg-white text-[#6B1E2E] shadow-sm"
          : "text-gray-500",
      ].join(" ")}
      type="button"
      onClick={onClick}
    >
      {children}
    </button>
  );
}


function PaneTab({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      className={[
        "pb-2 text-xs font-black transition-colors border-b-2 -mb-px px-1",
        active
          ? "border-[#6B1E2E] text-[#6B1E2E]"
          : "border-transparent text-gray-400",
      ].join(" ")}
      type="button"
      onClick={onClick}
    >
      {children}
    </button>
  );
}


function WorkwearRequestCard({ request }: { request: WorkwearRequestItem }) {
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-black text-gray-900">{request.item_type}</p>
          <p className="mt-0.5 text-[11px] font-semibold text-gray-500">
            Size: {request.size || "Not Applicable"}
          </p>
        </div>
        <StatusBadge status={request.status} />
      </div>
      {request.notes ? (
        <p className="mt-3 rounded-xl bg-gray-50 px-3 py-2 text-xs leading-5 text-gray-600">
          {request.notes}
        </p>
      ) : null}
      {request.status === "REJECTED" && request.review_note ? (
        <p className="mt-2 text-xs font-semibold text-red-700">
          Reason: {request.review_note}
        </p>
      ) : null}
      <p className="mt-2.5 text-[10px] font-semibold text-gray-400">
        {formatDateTime(request.created_at)}
        {request.reviewed_by_name && request.reviewed_at
          ? ` · Reviewed by ${request.reviewed_by_name}`
          : null}
      </p>
    </article>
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
    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-black ${styles[status]}`}>
      {status.replace("_", " ")}
    </span>
  );
}


function formatDateTime(value?: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}
