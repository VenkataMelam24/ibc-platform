import { ChevronRight, FileText } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { getBranchAudit, listBranchAudits } from "../../services/branchAuditService";
import type {
  AuditResult,
  BranchAuditDetail,
  BranchAuditRead,
  BranchAuditScoreLabel,
  BranchAuditStatus,
} from "../../types/branchAudit";


type BranchAuditReportsViewProps = {
  basePath: string;
  subtitle: string;
  title: string;
};


export default function BranchAuditReportsView({
  basePath,
  subtitle,
  title,
}: BranchAuditReportsViewProps) {
  const { auditId } = useParams();
  const navigate = useNavigate();
  const [audits, setAudits] = useState<BranchAuditRead[]>([]);
  const [detail, setDetail] = useState<BranchAuditDetail | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadAudits() {
      setIsLoading(true);
      setError("");
      try {
        const response = await listBranchAudits({ limit: 100 });
        if (!isMounted) return;
        setAudits(response.items);
      } catch (caughtError) {
        if (!isMounted) return;
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load audit reports.",
        );
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void loadAudits();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadDetail() {
      if (!auditId) {
        setDetail(null);
        return;
      }
      setIsDetailLoading(true);
      setError("");
      try {
        const response = await getBranchAudit(auditId);
        if (!isMounted) return;
        setDetail(response);
      } catch (caughtError) {
        if (!isMounted) return;
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load audit report.",
        );
      } finally {
        if (isMounted) {
          setIsDetailLoading(false);
        }
      }
    }

    void loadDetail();
    return () => {
      isMounted = false;
    };
  }, [auditId]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
            AUDITS
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-gray-900">
            {title}
          </h1>
          <p className="mt-2 text-sm font-semibold text-gray-500">{subtitle}</p>
        </div>
        {auditId ? (
          <button
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 transition hover:bg-gray-50"
            type="button"
            onClick={() => navigate(basePath)}
          >
            Back to all reports
          </button>
        ) : null}
      </header>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}

      {auditId ? (
        <AuditDetailPanel detail={detail} isLoading={isDetailLoading} />
      ) : (
        <AuditList
          audits={audits}
          isLoading={isLoading}
          onOpen={(id) => navigate(`${basePath}/${id}`)}
        />
      )}
    </div>
  );
}


function AuditList({
  audits,
  isLoading,
  onOpen,
}: {
  audits: BranchAuditRead[];
  isLoading: boolean;
  onOpen: (id: string) => void;
}) {
  if (isLoading) {
    return (
      <div className="space-y-4">
        {[0, 1, 2].map((item) => (
          <div className="h-36 animate-pulse rounded-2xl bg-white" key={item} />
        ))}
      </div>
    );
  }

  if (audits.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center">
        <FileText className="mx-auto text-[#E8B96A]" size={34} />
        <h2 className="mt-4 text-xl font-black text-gray-900">
          No audit reports found.
        </h2>
        <p className="mt-2 text-sm font-semibold text-gray-500">
          Submitted branch audit reports will appear here.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {audits.map((audit) => (
        <button
          className="w-full rounded-2xl border border-gray-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
          key={audit.id}
          type="button"
          onClick={() => onOpen(audit.id)}
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-[#E8B96A]">
                {audit.branch_name} · {audit.branch_code}
              </p>
              <h2 className="mt-2 text-xl font-black text-gray-900">
                {formatDate(audit.audit_date)} at {formatClock(audit.audit_time)}
              </h2>
              <p className="mt-1 text-sm font-semibold text-gray-500">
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
            <AuditCount label="Not checked" value={audit.not_checked_items} tone="text-gray-400" />
          </div>
          <div className="mt-4 flex items-center justify-end gap-2 text-sm font-black text-[#C0392B]">
            View report
            <ChevronRight size={16} />
          </div>
        </button>
      ))}
    </div>
  );
}


function AuditDetailPanel({
  detail,
  isLoading,
}: {
  detail: BranchAuditDetail | null;
  isLoading: boolean;
}) {
  const groupedAnswers = useMemo(() => groupAnswersBySection(detail), [detail]);

  if (isLoading) {
    return <div className="h-80 animate-pulse rounded-2xl bg-white" />;
  }

  if (!detail) {
    return (
      <section className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center">
        <p className="font-bold text-gray-500">Audit report unavailable.</p>
      </section>
    );
  }

  return (
    <article className="space-y-5">
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-[#E8B96A]">
              {detail.branch_name} · {detail.branch_code}
            </p>
            <h2 className="mt-2 text-2xl font-black text-gray-900">
              {formatDate(detail.audit_date)} at {formatClock(detail.audit_time)}
            </h2>
            <p className="mt-1 text-sm font-semibold text-gray-500">
              Submitted by {detail.submitted_by_name}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 lg:justify-end">
            <AuditPill label={`${Number(detail.score_percentage).toFixed(0)}%`} tone="gold" />
            <AuditPill label={formatScoreLabel(detail.score_label)} tone={scoreTone(detail.score_label)} />
            <AuditPill label={formatStatus(detail.status)} tone="muted" />
          </div>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-4">
          <AuditCount label="Passed" value={detail.passed_items} tone="text-[#27AE60]" />
          <AuditCount label="Failed" value={detail.failed_items} tone="text-[#C0392B]" />
          <AuditCount label="Attention" value={detail.needs_attention_items} tone="text-[#F39C12]" />
          <AuditCount label="Not checked" value={detail.not_checked_items} tone="text-gray-400" />
        </div>
      </section>

      {Object.entries(groupedAnswers).map(([sectionTitle, answers]) => {
        const sectionNote = detail.section_notes.find(
          (note) => note.section_title === sectionTitle,
        );
        return (
          <section
            className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"
            key={sectionTitle}
          >
            <h3 className="text-lg font-black text-gray-900">{sectionTitle}</h3>
            <div className="mt-4 space-y-2">
              {answers.map((answer) => (
                <div
                  className="flex flex-col gap-2 rounded-xl bg-gray-50 p-3 sm:flex-row sm:items-center sm:justify-between"
                  key={answer.id}
                >
                  <span className="text-sm font-semibold text-gray-700">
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
              <p className="mt-4 rounded-xl bg-gray-50 p-3 text-sm font-semibold text-gray-600">
                {sectionNote.note}
              </p>
            ) : null}
          </section>
        );
      })}

      {detail.overall_notes ? (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <h3 className="text-lg font-black text-gray-900">Overall Notes</h3>
          <p className="mt-3 text-sm font-semibold leading-6 text-gray-600">
            {detail.overall_notes}
          </p>
        </section>
      ) : null}
    </article>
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
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
      <p className={`text-xl font-black ${tone}`}>{value}</p>
      <p className="mt-1 text-xs font-bold text-gray-500">{label}</p>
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
    amber: "border-[#F39C12]/25 bg-[#F39C12]/10 text-[#B9770E]",
    gold: "border-[#E8B96A]/35 bg-[#E8B96A]/15 text-[#8A5A12]",
    green: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#1F7A43]",
    muted: "border-gray-200 bg-gray-100 text-gray-600",
    red: "border-[#C0392B]/25 bg-[#C0392B]/10 text-[#C0392B]",
  };

  return (
    <span
      className={`inline-flex rounded-full border px-3 py-1 text-xs font-black ${styles[tone]}`}
    >
      {label}
    </span>
  );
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
