import {
  ChefHat,
  ClipboardCheck,
  FileText,
  Package,
  RotateCcw,
  Send,
  Settings,
  ShieldCheck,
  Store,
  Users,
  type LucideIcon,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import {
  createBranchAudit,
  getBranchAudit,
  listBranchAudits,
} from "../../services/branchAuditService";
import { getOperationsManagerBranches } from "../../services/operationsManagerService";
import type {
  AuditResult,
  BranchAuditDetail,
  BranchAuditFilters,
  BranchAuditListResponse,
  BranchAuditRead,
  BranchAuditScoreLabel,
  BranchAuditStatus,
} from "../../types/branchAudit";
import type { OperationsManagerBranch } from "../../types/operationsManager";


type AuditStatus = "PASS" | "FAIL" | "NEEDS_ATTENTION";
type AuditTab = "new" | "history";

type AuditItem = {
  id: string;
  label: string;
};

type AuditSection = {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  items: AuditItem[];
};

type AuditSelections = Record<string, AuditStatus | undefined>;
type SectionNotes = Record<string, string>;


const auditSections: AuditSection[] = [
  {
    description: "Review staff readiness, presentation, and shift discipline.",
    icon: Users,
    id: "staff",
    items: [
      { id: "staff_uniform", label: "Correct uniform being worn" },
      { id: "staff_adequate", label: "Adequate staff on duty" },
      { id: "staff_punctual", label: "Staff punctual and on roster" },
      { id: "staff_behaviour", label: "Staff behaviour professional" },
    ],
    title: "Staff",
  },
  {
    description: "Check kitchen hygiene, food handling, and product safety.",
    icon: ChefHat,
    id: "kitchen_food",
    items: [
      { id: "kitchen_hygiene", label: "Hygiene standards met" },
      { id: "food_storage", label: "Food stored correctly" },
      { id: "temperature_checks", label: "Temperature checks completed" },
      { id: "expired_stock", label: "No expired stock in use" },
    ],
    title: "Kitchen & Food",
  },
  {
    description: "Inspect stock control, wastage discipline, and storage process.",
    icon: Package,
    id: "inventory",
    items: [
      { id: "stock_match", label: "Stock levels match system records" },
      { id: "wastage", label: "No visible wastage issues" },
      { id: "ordering", label: "Ordering process being followed" },
      { id: "storage_clean", label: "Storage area clean and organised" },
    ],
    title: "Inventory",
  },
  {
    description: "Assess customer-facing cleanliness, presentation, and ambience.",
    icon: Store,
    id: "customer_area",
    items: [
      { id: "area_clean", label: "Area clean and presentable" },
      { id: "tables_set", label: "Tables set correctly" },
      { id: "ambience", label: "Ambience maintained" },
      { id: "materials", label: "Customer-facing materials in place" },
    ],
    title: "Customer Area",
  },
  {
    description: "Verify daily operating procedures, cash control, and systems.",
    icon: Settings,
    id: "operations",
    items: [
      { id: "opening_procedures", label: "Opening procedures followed" },
      { id: "till_balanced", label: "Till balanced and correct" },
      { id: "sales_reporting", label: "Daily sales reporting process followed" },
      { id: "pos_systems", label: "Delivery tablets / POS systems operational" },
    ],
    title: "Operations",
  },
];

const totalItems = auditSections.reduce(
  (total, section) => total + section.items.length,
  0,
);


export default function AuditPage() {
  const [searchParams] = useSearchParams();
  const branchIdFromUrl = searchParams.get("branchId");
  const [activeTab, setActiveTab] = useState<AuditTab>("new");
  const [branches, setBranches] = useState<OperationsManagerBranch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [selections, setSelections] = useState<AuditSelections>({});
  const [sectionNotes, setSectionNotes] = useState<SectionNotes>({});
  const [overallNotes, setOverallNotes] = useState("");
  const [success, setSuccess] = useState("");
  const [warning, setWarning] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [history, setHistory] = useState<BranchAuditListResponse | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [expandedAuditId, setExpandedAuditId] = useState("");
  const [expandedAudit, setExpandedAudit] = useState<BranchAuditDetail | null>(null);
  const [historyFilters, setHistoryFilters] = useState<BranchAuditFilters>({
    limit: 50,
  });

  async function loadBranches() {
    setIsLoading(true);
    setError("");
    setWarning("");
    try {
      const assignedBranches = await getOperationsManagerBranches();
      setBranches(assignedBranches);

      if (branchIdFromUrl) {
        const matchedBranch = assignedBranches.find(
          (branch) => branch.branch_id === branchIdFromUrl,
        );
        if (matchedBranch) {
          setSelectedBranchId(matchedBranch.branch_id);
        } else {
          setSelectedBranchId("");
          setWarning("This branch is not assigned to you or could not be found.");
        }
      } else {
        setSelectedBranchId(assignedBranches[0]?.branch_id ?? "");
      }
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load assigned branches.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadBranches();
  }, [branchIdFromUrl]);

  useEffect(() => {
    if (!isLoading && branches.length > 0) {
      loadAuditHistory();
    }
  }, [isLoading, branches.length]);

  const selectedBranch = branches.find(
    (branch) => branch.branch_id === selectedBranchId,
  );
  const score = useMemo(() => calculateScore(selections), [selections]);
  const hasAnySelection =
    score.passed + score.failed + score.needsAttention > 0;

  function updateSelection(itemId: string, status: AuditStatus) {
    setSuccess("");
    setSelections((current) => ({
      ...current,
      [itemId]: status,
    }));
  }

  function resetAudit() {
    setSelections({});
    setSectionNotes({});
    setOverallNotes("");
    setSuccess("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedBranchId || !hasAnySelection) {
      return;
    }

    setIsSubmitting(true);
    setError("");
    setSuccess("");
    try {
      const now = new Date();
      const savedAudit = await createBranchAudit({
        answers: auditSections.flatMap((section) =>
          section.items.map((item) => ({
            item_key: item.id,
            item_label: item.label,
            result: (selections[item.id] ?? "NOT_CHECKED") as AuditResult,
            section_key: section.id.toUpperCase(),
            section_title: section.title,
          })),
        ),
        audit_date: localDate(now),
        audit_time: localTime(now),
        branch_id: selectedBranchId,
        overall_notes: overallNotes || null,
        section_notes: auditSections.map((section) => ({
          note: sectionNotes[section.id] || null,
          section_key: section.id.toUpperCase(),
          section_title: section.title,
        })),
      });
      setSuccess(
        `Audit submitted successfully. Official score: ${Number(savedAudit.score_percentage).toFixed(0)}% (${formatScoreLabel(savedAudit.score_label)}).`,
      );
      setSelections({});
      setSectionNotes({});
      setOverallNotes("");
      setActiveTab("history");
      await loadAuditHistory();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to submit audit.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function loadAuditHistory(nextFilters = historyFilters) {
    setIsHistoryLoading(true);
    setHistoryError("");
    try {
      setHistory(await listBranchAudits(nextFilters));
    } catch (caughtError) {
      setHistoryError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load audit history.",
      );
    } finally {
      setIsHistoryLoading(false);
    }
  }

  function updateHistoryFilters(nextFilters: BranchAuditFilters) {
    setHistoryFilters(nextFilters);
    loadAuditHistory(nextFilters);
  }

  async function toggleAuditDetail(auditId: string) {
    if (expandedAuditId === auditId) {
      setExpandedAuditId("");
      setExpandedAudit(null);
      return;
    }
    setExpandedAuditId(auditId);
    setExpandedAudit(null);
    setExpandedAudit(await getBranchAudit(auditId));
  }

  if (isLoading) {
    return (
      <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-6 text-[#F5ECD7]/55">
        Loading assigned branches…
      </section>
    );
  }

  if (error && branches.length === 0) {
    return (
      <section className="rounded-2xl border border-[#C0392B]/35 bg-[#1A1010] p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-[#F5ECD7]">
              Unable to load audit page
            </h1>
            <p className="mt-2 text-sm text-[#F5ECD7]/55">{error}</p>
          </div>
          <button
            className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white hover:bg-[#A93226]"
            type="button"
            onClick={loadBranches}
          >
            Retry
          </button>
        </div>
      </section>
    );
  }

  if (branches.length === 0) {
    return (
      <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-8 text-center">
        <ClipboardCheck className="mx-auto text-[#E8B96A]" size={34} />
        <h1 className="mt-4 text-xl font-bold text-[#F5ECD7]">
          No branches assigned yet.
        </h1>
        <p className="mt-2 text-sm text-[#F5ECD7]/55">
          Please contact IBC Admin.
        </p>
      </section>
    );
  }

  return (
    <form className="space-y-6" onSubmit={handleSubmit}>
      <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-5 shadow-lg shadow-black/10 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#E8B96A]/20 bg-[#E8B96A]/10 px-3 py-1 text-xs font-bold text-[#E8B96A]">
              <ShieldCheck size={14} />
              Branch visit checklist
            </div>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#F5ECD7]">
              New Branch Audit
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#F5ECD7]/55">
              Complete an operational checklist during a branch visit.
            </p>
          </div>
          <div className="rounded-2xl border border-white/[0.07] bg-[#221515] p-4 text-sm text-[#F5ECD7]/55">
            {new Intl.DateTimeFormat("en-GB", {
              dateStyle: "full",
              timeStyle: "short",
              timeZone: "Europe/Berlin",
            }).format(new Date())}
          </div>
        </div>
      </section>

      {success ? (
        <div className="rounded-2xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-4 py-3 text-sm font-bold text-[#27AE60]">
          {success}
        </div>
      ) : null}

      {warning ? (
        <div className="rounded-2xl border border-[#F39C12]/25 bg-[#F39C12]/10 px-4 py-3 text-sm font-bold text-[#F39C12]">
          {warning}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-2xl border border-[#C0392B]/25 bg-[#C0392B]/10 px-4 py-3 text-sm font-bold text-[#C0392B]">
          {error}
        </div>
      ) : null}

      <nav className="flex gap-3 overflow-x-auto border-b border-white/[0.07]">
        <button
          className={tabClass(activeTab === "new")}
          type="button"
          onClick={() => setActiveTab("new")}
        >
          New Audit
        </button>
        <button
          className={tabClass(activeTab === "history")}
          type="button"
          onClick={() => setActiveTab("history")}
        >
          Audit History
        </button>
      </nav>

      {activeTab === "history" ? (
        <AuditHistory
          branches={branches}
          expandedAudit={expandedAudit}
          expandedAuditId={expandedAuditId}
          filters={historyFilters}
          history={history}
          isLoading={isHistoryLoading}
          loadError={historyError}
          onApplyFilters={updateHistoryFilters}
          onRetry={() => loadAuditHistory()}
          onToggleDetail={toggleAuditDetail}
        />
      ) : null}

      {activeTab === "new" ? (
      <section className="grid gap-6 xl:grid-cols-[1fr_360px] xl:items-start">
        <div className="space-y-6">
          <BranchSelector
            branches={branches}
            selectedBranchId={selectedBranchId}
            selectedBranchName={selectedBranch?.branch_name}
            onSelect={setSelectedBranchId}
          />

          {auditSections.map((section) => (
            <AuditSectionCard
              key={section.id}
              notes={sectionNotes[section.id] ?? ""}
              section={section}
              selections={selections}
              onNotesChange={(value) =>
                setSectionNotes((current) => ({
                  ...current,
                  [section.id]: value,
                }))
              }
              onSelect={updateSelection}
            />
          ))}

          <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-5 sm:p-6">
            <h2 className="text-xl font-extrabold text-[#F5ECD7]">
              Overall Notes
            </h2>
            <textarea
              className="mt-4 min-h-36 w-full rounded-2xl border border-white/[0.07] bg-[#221515] px-4 py-3 text-sm text-[#F5ECD7] outline-none placeholder:text-[#F5ECD7]/35 focus:border-[#E8B96A]/45 focus:ring-2 focus:ring-[#E8B96A]/15"
              placeholder="Additional observations, issues found, corrective actions suggested..."
              value={overallNotes}
              onChange={(event) => setOverallNotes(event.target.value)}
            />
          </section>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-6">
          <ScoreSummary score={score} />
          <div className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-4">
            <button
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-extrabold text-white hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-45"
              disabled={!selectedBranchId || !hasAnySelection || isSubmitting}
              type="submit"
            >
              <Send size={17} />
              {isSubmitting ? "Submitting..." : "Submit Audit"}
            </button>
            <button
              className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#E8B96A]/35 px-4 text-sm font-extrabold text-[#E8B96A] hover:bg-[#E8B96A]/10"
              type="button"
              onClick={resetAudit}
            >
              <RotateCcw size={17} />
              Reset
            </button>
          </div>
        </aside>
      </section>
      ) : null}
    </form>
  );
}


function BranchSelector({
  branches,
  onSelect,
  selectedBranchId,
  selectedBranchName,
}: {
  branches: OperationsManagerBranch[];
  onSelect: (branchId: string) => void;
  selectedBranchId: string;
  selectedBranchName?: string;
}) {
  return (
    <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-5 sm:p-6">
      <label className="block">
        <span className="mb-2 block text-sm font-extrabold text-[#F5ECD7]">
          Branch being audited
        </span>
        <select
          className="h-12 w-full rounded-xl border border-white/[0.07] bg-[#221515] px-4 text-sm font-bold text-[#F5ECD7] outline-none focus:border-[#E8B96A]/45 focus:ring-2 focus:ring-[#E8B96A]/15"
          value={selectedBranchId}
          onChange={(event) => onSelect(event.target.value)}
        >
          <option value="">Select assigned branch</option>
          {branches.map((branch) => (
            <option key={branch.branch_id} value={branch.branch_id}>
              {branch.branch_name} · {branch.branch_code}
            </option>
          ))}
        </select>
      </label>
      {selectedBranchName ? (
        <p className="mt-3 text-sm text-[#F5ECD7]/55">
          Audit branch:{" "}
          <span className="font-bold text-[#E8B96A]">{selectedBranchName}</span>
        </p>
      ) : null}
    </section>
  );
}


function AuditHistory({
  branches,
  expandedAudit,
  expandedAuditId,
  filters,
  history,
  isLoading,
  loadError,
  onApplyFilters,
  onRetry,
  onToggleDetail,
}: {
  branches: OperationsManagerBranch[];
  expandedAudit: BranchAuditDetail | null;
  expandedAuditId: string;
  filters: BranchAuditFilters;
  history: BranchAuditListResponse | null;
  isLoading: boolean;
  loadError: string;
  onApplyFilters: (filters: BranchAuditFilters) => void;
  onRetry: () => void;
  onToggleDetail: (auditId: string) => void;
}) {
  const [draftFilters, setDraftFilters] = useState<BranchAuditFilters>(filters);

  useEffect(() => {
    setDraftFilters(filters);
  }, [filters]);

  function updateFilter(key: keyof BranchAuditFilters, value: string) {
    setDraftFilters((current) => ({
      ...current,
      [key]: value || undefined,
      offset: 0,
    }));
  }

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-5 sm:p-6">
        <div className="grid gap-3 md:grid-cols-5">
          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-[#F5ECD7]/45">
              Branch
            </span>
            <select
              className="h-11 w-full rounded-xl border border-white/[0.07] bg-[#221515] px-3 text-sm font-bold text-[#F5ECD7] outline-none focus:border-[#E8B96A]/45"
              value={draftFilters.branch_id ?? ""}
              onChange={(event) => updateFilter("branch_id", event.target.value)}
            >
              <option value="">All assigned branches</option>
              {branches.map((branch) => (
                <option key={branch.branch_id} value={branch.branch_id}>
                  {branch.branch_name} · {branch.branch_code}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-[#F5ECD7]/45">
              Status
            </span>
            <select
              className="h-11 w-full rounded-xl border border-white/[0.07] bg-[#221515] px-3 text-sm font-bold text-[#F5ECD7] outline-none focus:border-[#E8B96A]/45"
              value={draftFilters.status ?? ""}
              onChange={(event) => updateFilter("status", event.target.value)}
            >
              <option value="">All</option>
              {(["SUBMITTED", "REVIEWED", "ACTION_REQUIRED", "RESOLVED"] as BranchAuditStatus[]).map(
                (status) => (
                  <option key={status} value={status}>
                    {formatStatus(status)}
                  </option>
                ),
              )}
            </select>
          </label>
          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-[#F5ECD7]/45">
              Score
            </span>
            <select
              className="h-11 w-full rounded-xl border border-white/[0.07] bg-[#221515] px-3 text-sm font-bold text-[#F5ECD7] outline-none focus:border-[#E8B96A]/45"
              value={draftFilters.score_label ?? ""}
              onChange={(event) => updateFilter("score_label", event.target.value)}
            >
              <option value="">All</option>
              {(["EXCELLENT", "GOOD", "NEEDS_IMPROVEMENT", "CRITICAL_ATTENTION"] as BranchAuditScoreLabel[]).map(
                (scoreLabel) => (
                  <option key={scoreLabel} value={scoreLabel}>
                    {formatScoreLabel(scoreLabel)}
                  </option>
                ),
              )}
            </select>
          </label>
          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-[#F5ECD7]/45">
              From
            </span>
            <input
              className="h-11 w-full rounded-xl border border-white/[0.07] bg-[#221515] px-3 text-sm font-bold text-[#F5ECD7] outline-none focus:border-[#E8B96A]/45"
              type="date"
              value={draftFilters.date_from ?? ""}
              onChange={(event) => updateFilter("date_from", event.target.value)}
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-[#F5ECD7]/45">
              To
            </span>
            <input
              className="h-11 w-full rounded-xl border border-white/[0.07] bg-[#221515] px-3 text-sm font-bold text-[#F5ECD7] outline-none focus:border-[#E8B96A]/45"
              type="date"
              value={draftFilters.date_to ?? ""}
              onChange={(event) => updateFilter("date_to", event.target.value)}
            />
          </label>
        </div>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:justify-end">
          <button
            className="rounded-xl border border-[#E8B96A]/35 px-4 py-2 text-sm font-extrabold text-[#E8B96A] hover:bg-[#E8B96A]/10"
            type="button"
            onClick={() => onApplyFilters({ limit: 50 })}
          >
            Clear filters
          </button>
          <button
            className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-extrabold text-white hover:bg-[#A93226]"
            type="button"
            onClick={() => onApplyFilters({ ...draftFilters, limit: 50 })}
          >
            Apply filters
          </button>
        </div>
      </div>

      {isLoading ? (
        <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-6 text-[#F5ECD7]/55">
          Loading audit history...
        </section>
      ) : null}

      {loadError ? (
        <section className="rounded-2xl border border-[#C0392B]/35 bg-[#1A1010] p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-bold text-[#C0392B]">{loadError}</p>
            <button
              className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white hover:bg-[#A93226]"
              type="button"
              onClick={onRetry}
            >
              Retry
            </button>
          </div>
        </section>
      ) : null}

      {!isLoading && !loadError && history?.items.length === 0 ? (
        <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-8 text-center">
          <FileText className="mx-auto text-[#E8B96A]" size={34} />
          <h2 className="mt-4 text-xl font-extrabold text-[#F5ECD7]">
            No audit reports submitted yet.
          </h2>
          <p className="mt-2 text-sm text-[#F5ECD7]/55">
            Completed branch audits will appear here.
          </p>
        </section>
      ) : null}

      <div className="space-y-4">
        {history?.items.map((audit) => (
          <AuditHistoryCard
            audit={audit}
            detail={expandedAuditId === audit.id ? expandedAudit : null}
            isExpanded={expandedAuditId === audit.id}
            key={audit.id}
            onToggle={() => onToggleDetail(audit.id)}
          />
        ))}
      </div>
    </section>
  );
}


function AuditHistoryCard({
  audit,
  detail,
  isExpanded,
  onToggle,
}: {
  audit: BranchAuditRead;
  detail: BranchAuditDetail | null;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const groupedAnswers = useMemo(() => groupAnswersBySection(detail), [detail]);
  return (
    <article className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-5 shadow-lg shadow-black/10 sm:p-6">
      <button
        className="w-full text-left"
        type="button"
        onClick={onToggle}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-[#E8B96A]">
              {audit.branch_name} · {audit.branch_code}
            </p>
            <h2 className="mt-2 text-xl font-extrabold text-[#F5ECD7]">
              {formatDate(audit.audit_date)} at {formatClock(audit.audit_time)}
            </h2>
            <p className="mt-1 text-sm text-[#F5ECD7]/55">
              Submitted by {audit.submitted_by_name}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 lg:justify-end">
            <AuditPill label={`${Number(audit.score_percentage).toFixed(0)}%`} tone="gold" />
            <AuditPill label={formatScoreLabel(audit.score_label)} tone={scoreTone(audit.score_label)} />
            <AuditPill label={formatStatus(audit.status)} tone="muted" />
          </div>
        </div>
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
          <AuditCount label="Passed" value={audit.passed_items} tone="text-[#27AE60]" />
          <AuditCount label="Failed" value={audit.failed_items} tone="text-[#C0392B]" />
          <AuditCount label="Attention" value={audit.needs_attention_items} tone="text-[#F39C12]" />
          <AuditCount label="Not checked" value={audit.not_checked_items} tone="text-[#F5ECD7]/45" />
        </div>
        {audit.overall_notes ? (
          <p className="mt-4 line-clamp-2 text-sm text-[#F5ECD7]/60">
            {audit.overall_notes}
          </p>
        ) : null}
      </button>

      {isExpanded ? (
        <div className="mt-5 border-t border-white/[0.07] pt-5">
          {!detail ? (
            <p className="text-sm text-[#F5ECD7]/55">Loading audit details...</p>
          ) : (
            <div className="space-y-4">
              {Object.entries(groupedAnswers).map(([sectionTitle, answers]) => {
                const sectionNote = detail.section_notes.find(
                  (note) => note.section_title === sectionTitle,
                );
                return (
                  <section
                    className="rounded-2xl border border-white/[0.07] bg-[#221515] p-4"
                    key={sectionTitle}
                  >
                    <h3 className="font-extrabold text-[#F5ECD7]">{sectionTitle}</h3>
                    <div className="mt-3 space-y-2">
                      {answers.map((answer) => (
                        <div
                          className="flex flex-col gap-2 rounded-xl bg-[#1A1010] p-3 sm:flex-row sm:items-center sm:justify-between"
                          key={answer.id}
                        >
                          <span className="text-sm text-[#F5ECD7]/75">
                            {answer.item_label}
                          </span>
                          <AuditPill
                            label={formatResult(answer.result)}
                            tone={resultTone(answer.result)}
                          />
                        </div>
                      ))}
                    </div>
                    {sectionNote?.note ? (
                      <p className="mt-3 rounded-xl bg-[#1A1010] p-3 text-sm text-[#F5ECD7]/60">
                        {sectionNote.note}
                      </p>
                    ) : null}
                  </section>
                );
              })}
              {detail.overall_notes ? (
                <section className="rounded-2xl border border-white/[0.07] bg-[#221515] p-4">
                  <h3 className="font-extrabold text-[#F5ECD7]">Overall Notes</h3>
                  <p className="mt-2 text-sm text-[#F5ECD7]/60">
                    {detail.overall_notes}
                  </p>
                </section>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </article>
  );
}


function AuditSectionCard({
  notes,
  onNotesChange,
  onSelect,
  section,
  selections,
}: {
  notes: string;
  onNotesChange: (value: string) => void;
  onSelect: (itemId: string, status: AuditStatus) => void;
  section: AuditSection;
  selections: AuditSelections;
}) {
  return (
    <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-5 shadow-lg shadow-black/10 sm:p-6">
      <div className="flex gap-4">
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#221515] text-[#E8B96A]">
          <section.icon size={20} />
        </span>
        <div>
          <h2 className="text-xl font-extrabold text-[#F5ECD7]">
            {section.title}
          </h2>
          <p className="mt-1 text-sm leading-6 text-[#F5ECD7]/55">
            {section.description}
          </p>
        </div>
      </div>

      <div className="mt-5 space-y-4">
        {section.items.map((item) => (
          <div
            className="rounded-2xl border border-white/[0.07] bg-[#221515] p-4"
            key={item.id}
          >
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <p className="font-bold text-[#F5ECD7]">{item.label}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <StatusButton
                  label="Pass"
                  selected={selections[item.id] === "PASS"}
                  status="PASS"
                  onClick={() => onSelect(item.id, "PASS")}
                />
                <StatusButton
                  label="Fail"
                  selected={selections[item.id] === "FAIL"}
                  status="FAIL"
                  onClick={() => onSelect(item.id, "FAIL")}
                />
                <StatusButton
                  label="Needs Attention"
                  selected={selections[item.id] === "NEEDS_ATTENTION"}
                  status="NEEDS_ATTENTION"
                  onClick={() => onSelect(item.id, "NEEDS_ATTENTION")}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      <textarea
        className="mt-5 min-h-24 w-full rounded-2xl border border-white/[0.07] bg-[#221515] px-4 py-3 text-sm text-[#F5ECD7] outline-none placeholder:text-[#F5ECD7]/35 focus:border-[#E8B96A]/45 focus:ring-2 focus:ring-[#E8B96A]/15"
        placeholder="Section notes..."
        value={notes}
        onChange={(event) => onNotesChange(event.target.value)}
      />
    </section>
  );
}


function StatusButton({
  label,
  onClick,
  selected,
  status,
}: {
  label: string;
  onClick: () => void;
  selected: boolean;
  status: AuditStatus;
}) {
  const selectedClass = {
    FAIL: "border-[#C0392B]/35 bg-[#C0392B]/15 text-[#C0392B]",
    NEEDS_ATTENTION: "border-[#F39C12]/35 bg-[#F39C12]/15 text-[#F39C12]",
    PASS: "border-[#27AE60]/35 bg-[#27AE60]/15 text-[#27AE60]",
  }[status];

  return (
    <button
      className={[
        "rounded-full border px-3 py-2 text-xs font-extrabold",
        selected
          ? selectedClass
          : "border-white/[0.07] bg-[#1A1010] text-[#F5ECD7]/45 hover:text-[#F5ECD7]",
      ].join(" ")}
      type="button"
      onClick={onClick}
    >
      {label}
    </button>
  );
}


function ScoreSummary({ score }: { score: ReturnType<typeof calculateScore> }) {
  return (
    <section className="rounded-2xl border border-[#E8B96A]/20 bg-[#1A1010] p-5 shadow-lg shadow-black/10">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#E8B96A]/10 text-[#E8B96A]">
          <ClipboardCheck size={20} />
        </span>
        <div>
          <p className="text-sm font-bold uppercase tracking-wide text-[#F5ECD7]/45">
            Audit Score
          </p>
          <p className="mt-1 text-3xl font-extrabold text-[#F5ECD7]">
            {score.passed} / {totalItems}
          </p>
        </div>
      </div>
      <div className="mt-5 rounded-2xl border border-white/[0.07] bg-[#221515] p-4">
        <p className="text-4xl font-extrabold text-[#E8B96A]">
          {score.percentage}%
        </p>
        <p className="mt-2 text-sm font-bold text-[#F5ECD7]">{score.label}</p>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
        <ScoreCount label="Passed" value={score.passed} tone="text-[#27AE60]" />
        <ScoreCount label="Failed" value={score.failed} tone="text-[#C0392B]" />
        <ScoreCount
          label="Attention"
          value={score.needsAttention}
          tone="text-[#F39C12]"
        />
        <ScoreCount
          label="Not Checked"
          value={score.notChecked}
          tone="text-[#F5ECD7]/45"
        />
      </div>
    </section>
  );
}


function ScoreCount({
  label,
  tone,
  value,
}: {
  label: string;
  tone: string;
  value: number;
}) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#221515] p-3">
      <p className={`text-xl font-extrabold ${tone}`}>{value}</p>
      <p className="mt-1 text-xs font-bold text-[#F5ECD7]/45">{label}</p>
    </div>
  );
}


function AuditCount({
  label,
  tone,
  value,
}: {
  label: string;
  tone: string;
  value: number;
}) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#221515] p-3">
      <p className={`text-xl font-extrabold ${tone}`}>{value}</p>
      <p className="mt-1 text-xs font-bold text-[#F5ECD7]/45">{label}</p>
    </div>
  );
}


function AuditPill({
  label,
  tone,
}: {
  label: string;
  tone: "green" | "red" | "amber" | "gold" | "muted";
}) {
  const styles = {
    amber: "border-[#F39C12]/25 bg-[#F39C12]/10 text-[#F39C12]",
    gold: "border-[#E8B96A]/25 bg-[#E8B96A]/10 text-[#E8B96A]",
    green: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#27AE60]",
    muted: "border-white/[0.07] bg-[#221515] text-[#F5ECD7]/60",
    red: "border-[#C0392B]/25 bg-[#C0392B]/10 text-[#C0392B]",
  };

  return (
    <span
      className={`inline-flex rounded-full border px-3 py-1 text-xs font-extrabold ${styles[tone]}`}
    >
      {label}
    </span>
  );
}


function tabClass(isActive: boolean) {
  return [
    "whitespace-nowrap border-b-2 px-1 pb-3 text-sm font-extrabold",
    isActive
      ? "border-[#E8B96A] text-[#E8B96A]"
      : "border-transparent text-[#F5ECD7]/55 hover:text-white",
  ].join(" ");
}


function localDate(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}


function localTime(value: Date) {
  const hours = String(value.getHours()).padStart(2, "0");
  const minutes = String(value.getMinutes()).padStart(2, "0");
  const seconds = String(value.getSeconds()).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}


function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
  }).format(new Date(`${value}T00:00:00`));
}


function formatClock(value: string) {
  return value.slice(0, 5);
}


function formatStatus(value: BranchAuditStatus) {
  return value
    .split("_")
    .map((part) => part[0] + part.slice(1).toLowerCase())
    .join(" ");
}


function formatScoreLabel(value: BranchAuditScoreLabel) {
  const labels = {
    CRITICAL_ATTENTION: "Critical Attention",
    EXCELLENT: "Excellent",
    GOOD: "Good",
    NEEDS_IMPROVEMENT: "Needs Improvement",
  };
  return labels[value];
}


function formatResult(value: AuditResult) {
  const labels = {
    FAIL: "Fail",
    NEEDS_ATTENTION: "Needs Attention",
    NOT_CHECKED: "Not Checked",
    PASS: "Pass",
  };
  return labels[value];
}


function scoreTone(
  scoreLabel: BranchAuditScoreLabel,
): "green" | "red" | "amber" | "gold" | "muted" {
  if (scoreLabel === "EXCELLENT") return "green";
  if (scoreLabel === "GOOD") return "gold";
  if (scoreLabel === "NEEDS_IMPROVEMENT") return "amber";
  return "red";
}


function resultTone(
  result: AuditResult,
): "green" | "red" | "amber" | "gold" | "muted" {
  if (result === "PASS") return "green";
  if (result === "FAIL") return "red";
  if (result === "NEEDS_ATTENTION") return "amber";
  return "muted";
}


function groupAnswersBySection(detail: BranchAuditDetail | null) {
  return (detail?.answers ?? []).reduce<Record<string, BranchAuditDetail["answers"]>>(
    (grouped, answer) => {
      grouped[answer.section_title] = grouped[answer.section_title] ?? [];
      grouped[answer.section_title].push(answer);
      return grouped;
    },
    {},
  );
}


function calculateScore(selections: AuditSelections) {
  const selectedValues = Object.values(selections);
  const passed = selectedValues.filter((value) => value === "PASS").length;
  const failed = selectedValues.filter((value) => value === "FAIL").length;
  const needsAttention = selectedValues.filter(
    (value) => value === "NEEDS_ATTENTION",
  ).length;
  const notChecked = totalItems - passed - failed - needsAttention;
  const percentage = Math.round((passed / totalItems) * 100);

  let label = "Critical Attention";
  if (percentage >= 90) {
    label = "Excellent";
  } else if (percentage >= 75) {
    label = "Good";
  } else if (percentage >= 60) {
    label = "Needs Improvement";
  }

  return { failed, label, needsAttention, notChecked, passed, percentage };
}
