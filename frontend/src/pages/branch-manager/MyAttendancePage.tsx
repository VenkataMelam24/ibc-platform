import {
  CheckCircle2,
  LogIn,
  LogOut,
  QrCode,
  RefreshCw,
  ScanLine,
} from "lucide-react";
import { useEffect, useState } from "react";

import QRCodeScanner from "../../components/attendance/QRCodeScanner";
import { useAuth } from "../../services/AuthContext";
import { getMyAttendanceStatus, scanAttendanceQR } from "../../services/staffAttendanceService";
import type {
  AttendanceQRScanResponse,
  MyAttendanceStatusResponse,
} from "../../types/staffAttendance";
import { extractAttendanceQrToken } from "../../utils/attendanceQr";
import { formatBerlinDate, formatBerlinDateTime, formatBerlinTime } from "../../utils/dateTime";


type AttendanceActionMode = "sign_in" | "sign_out";


export default function MyAttendancePage() {
  const { user } = useAuth();
  const [status, setStatus] = useState<MyAttendanceStatusResponse | null>(null);
  const [error, setError] = useState("");
  const [scannerError, setScannerError] = useState("");
  const [scanResult, setScanResult] = useState<AttendanceQRScanResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessingScan, setIsProcessingScan] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isActionModalOpen, setIsActionModalOpen] = useState(false);
  const [actionMode, setActionMode] = useState<AttendanceActionMode>("sign_in");
  const [lastScannedToken, setLastScannedToken] = useState("");
  const [confirmationResult, setConfirmationResult] =
    useState<AttendanceQRScanResponse | null>(null);

  async function loadStatus() {
    setIsLoading(true);
    setError("");
    try {
      setStatus(await getMyAttendanceStatus());
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load your attendance status.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadStatus();
  }, []);

  const isAttendanceCompleted = isCompletedAttendance(status);
  const nextActionMode: AttendanceActionMode =
    status?.attendance_status === "SIGNED_IN" ? "sign_out" : "sign_in";

  function openAttendanceAction(mode: AttendanceActionMode) {
    setActionMode(mode);
    setIsActionModalOpen(true);
  }

  function showManualRequestMessage(mode: AttendanceActionMode) {
    setScannerError(
      mode === "sign_out"
        ? "Manual sign-out requests are available after scanning the branch QR if sign-out cannot be completed."
        : "Manual approval is available after scanning the branch QR if attendance cannot be completed.",
    );
  }

  async function handleScan(decodedText: string) {
    const token = extractAttendanceQrToken(decodedText);
    if (!token) {
      setScannerError("This QR code is not an IBC attendance QR.");
      return;
    }
    setLastScannedToken(token);
    await processScan(token);
  }

  async function processScan(
    token: string,
    confirmation?: { confirm_early_sign_in?: boolean; confirm_early_sign_out?: boolean },
  ) {
    setIsProcessingScan(true);
    setScannerError("");
    setScanResult(null);
    setConfirmationResult(null);
    try {
      const response = await scanAttendanceQR({
        token,
        action: actionMode,
        client_time: new Date().toISOString(),
        ...confirmation,
      });
      setIsScannerOpen(false);
      if (response.confirmation_required) {
        setConfirmationResult(response);
      } else {
        setScanResult(response);
        await loadStatus();
      }
    } catch (caughtError) {
      setScannerError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to process attendance scan.",
      );
    } finally {
      setIsProcessingScan(false);
    }
  }

  async function confirmEarlyScan() {
    if (!lastScannedToken || !confirmationResult?.confirmation_type) return;
    await processScan(lastScannedToken, {
      confirm_early_sign_in: confirmationResult.confirmation_type === "early_sign_in",
      confirm_early_sign_out: confirmationResult.confirmation_type === "early_sign_out",
    });
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-[22px] font-black tracking-tight text-[#111827]">My Attendance</h1>
        <p className="mt-1 text-[13px] font-semibold text-[#6B7280]">
          {formatTodayDate()}
        </p>
      </header>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}

      <section className="rounded-xl border border-black/[0.08] bg-white p-5 shadow-sm">
        {isLoading ? (
          <div className="h-44 animate-pulse rounded-xl bg-gray-100" />
        ) : status ? (
          <div>
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(360px,440px)] lg:items-start">
              <div className="min-w-0">
                <StatusBadge status={status.attendance_status} />
                <h2 className="mt-3 text-sm font-black text-[#111827]">
                  {status.scheduled_today
                    ? `${status.branch_name ?? "Scheduled branch"} · ${status.shift_role ?? "Scheduled role"}`
                    : "Off today"}
                </h2>
                <p className="mt-1 text-[13px] font-semibold text-[#6B7280]">
                  {formatShift(status)}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-2">
                <CompactInfo label="Signed In" value={formatTimeOnly(status.sign_in_time)} />
                <CompactInfo label="Signed Out" value={formatTimeOnly(status.sign_out_time)} />
                <CompactInfo label="Method" value={formatPrimaryMethod(status)} />
                <CompactInfo label="Status" value={attendanceSummaryLabel(status)} />
              </dl>
            </div>

            <div className="mt-5 border-t border-black/[0.08] pt-4">
              {status.can_scan_qr && !isAttendanceCompleted ? (
                <div className="mb-3 flex items-center gap-2 rounded-lg border border-[#E8B96A]/20 bg-[#E8B96A]/[0.08] px-3.5 py-2.5">
                  <QrCode className="shrink-0 text-[#B9770E]" size={14} />
                  <p className="text-xs font-bold text-[#6B7280]">
                    Scan the branch QR code to{" "}
                    {status.attendance_status === "SIGNED_IN" ? "sign out" : "sign in"}
                  </p>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                {status.can_scan_qr && !isAttendanceCompleted ? (
                  <button
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#C0392B] px-4 text-sm font-black text-white transition hover:bg-[#A93226]"
                    type="button"
                    onClick={() => openAttendanceAction(nextActionMode)}
                  >
                    {nextActionMode === "sign_out" ? <LogOut size={14} /> : <LogIn size={14} />}
                    {status.attendance_status === "SIGNED_IN" ? "Sign Out" : "Sign In"}
                  </button>
                ) : null}
                <button
                  className="inline-flex h-9 items-center gap-2 rounded-lg px-2 text-sm font-black text-[#6B7280] transition hover:bg-[#F8F9FA] hover:text-[#111827]"
                  type="button"
                  onClick={() => void loadStatus()}
                >
                  <RefreshCw size={14} />
                  Refresh
                </button>
                {status.can_scan_qr && !isAttendanceCompleted ? (
                  <button
                    className="ml-auto inline-flex h-9 items-center text-xs font-black text-[#6B7280] transition hover:text-[#C0392B]"
                    type="button"
                    onClick={() => showManualRequestMessage(nextActionMode)}
                  >
                    {nextActionMode === "sign_out"
                      ? "Request Manual Sign Out"
                      : "Request Manual Sign In"}
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </section>

      <section className="space-y-3">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <h2 className="text-[15px] font-black text-[#111827]">Today&apos;s Roster</h2>
          <p className="text-[13px] font-semibold text-[#6B7280]">
            {status?.branch_name ?? "Branch"} · {formatTodayShortDate()}
          </p>
        </div>
        <div className="overflow-hidden rounded-xl border border-black/[0.08] bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[#F8F9FA] text-[11px] font-black uppercase tracking-[0.12em] text-[#6B7280]">
                <tr>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Shift</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {status?.scheduled_today ? (
                  <tr className="h-12 border-t border-black/[0.05]">
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#C0392B]/10 text-xs font-black text-[#C0392B]">
                          {initialsFor(user?.full_name ?? "You")}
                        </span>
                        <span className="text-[13px] font-black text-[#111827]">
                          {user?.full_name ?? "You"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-2">
                      <RolePill role={status.shift_role ?? "Role"} />
                    </td>
                    <td className="px-4 py-2 text-xs font-bold text-[#6B7280]">
                      {formatShift(status)}
                    </td>
                    <td className="px-4 py-2">
                      <RosterAttendancePill status={status.attendance_status} />
                    </td>
                  </tr>
                ) : (
                  <tr className="h-12 border-t border-black/[0.05]">
                    <td className="px-4 py-4 text-sm font-semibold text-[#6B7280]" colSpan={4}>
                      No shift scheduled today.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {isScannerOpen ? (
        <QRCodeScanner
          onClose={() => setIsScannerOpen(false)}
          onScanError={setScannerError}
          onScanSuccess={(decodedText) => void handleScan(decodedText)}
        />
      ) : null}

      {isActionModalOpen && status ? (
        <AttendanceActionModal
          mode={actionMode}
          onClose={() => setIsActionModalOpen(false)}
          onManual={() => {
            setIsActionModalOpen(false);
            showManualRequestMessage(actionMode);
          }}
          onScan={() => {
            setIsActionModalOpen(false);
            setScannerError("");
            setScanResult(null);
            setConfirmationResult(null);
            setIsScannerOpen(true);
          }}
        />
      ) : null}

      {confirmationResult ? (
        <EarlyConfirmationModal
          result={confirmationResult}
          isSubmitting={isProcessingScan}
          onCancel={() => setConfirmationResult(null)}
          onConfirm={() => void confirmEarlyScan()}
        />
      ) : null}

      {scannerError && !isScannerOpen ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {scannerError}
        </div>
      ) : null}

      {isProcessingScan ? (
        <div className="rounded-2xl border border-[#2980B9]/20 bg-[#2980B9]/10 px-4 py-3 text-sm font-bold text-[#1F5F8B]">
          Processing attendance scan...
        </div>
      ) : null}

      {scanResult ? (
        <ScanResultCard result={scanResult} />
      ) : null}
    </div>
  );
}


function StatusBadge({ status }: { status: string }) {
  const tone = attendanceTone(status);
  const label = status === "NOT_SCHEDULED" ? "OFF TODAY" : status.replace(/_/g, " ");
  return (
    <span
      className={[
        "inline-flex rounded-full border px-3 py-1 text-xs font-black uppercase tracking-[0.08em]",
        tone.badgeClass,
      ].join(" ")}
    >
      {label}
    </span>
  );
}


function CompactInfo({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-black/[0.06] bg-[#F8F9FA] px-3 py-2">
      <dt className="text-[10px] font-black uppercase tracking-[0.12em] text-[#6B7280]">
        {label}
      </dt>
      <dd className="mt-1 text-[13px] font-black text-[#111827]">{value || "-"}</dd>
    </div>
  );
}


function RolePill({ role }: { role: string }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-black ${roleTone(role)}`}>
      {role}
    </span>
  );
}


function RosterAttendancePill({ status }: { status: string }) {
  const label = rosterAttendanceLabel(status);
  const tone =
    status === "SIGNED_IN"
      ? "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#166534]"
      : status === "SIGNED_OUT" || status === "COMPLETED"
        ? "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#166534]"
        : status === "NOT_SIGNED_IN"
          ? "border-[#F39C12]/25 bg-[#F39C12]/10 text-[#8A5A12]"
          : "border-gray-200 bg-gray-50 text-gray-600";
  return (
    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-black ${tone}`}>
      {label}
    </span>
  );
}


function CompletedAttendanceSummary({ status }: { status: MyAttendanceStatusResponse }) {
  return (
    <div className="mt-5 rounded-3xl border border-[#27AE60]/25 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#27AE60]/10 text-[#27AE60]">
          <CheckCircle2 size={21} />
        </span>
        <div>
          <span className="inline-flex rounded-full border border-[#27AE60]/25 bg-[#27AE60]/10 px-3 py-1 text-xs font-black uppercase tracking-[0.08em] text-[#166534]">
            Completed
          </span>
          <h3 className="mt-3 text-xl font-black text-gray-900">
            Today&apos;s shift completed
          </h3>
          <p className="mt-1 text-sm font-semibold text-gray-500">
            You have completed your attendance for today.
          </p>
        </div>
      </div>
      <dl className="mt-5 grid gap-3 sm:grid-cols-2">
        <Info label="Branch" value={status.branch_name ?? "-"} />
        <Info label="Role" value={status.shift_role ?? "-"} />
        <Info label="Scheduled" value={formatShift(status)} />
        <Info label="Signed in" value={formatDateTime(status.sign_in_time)} />
        <Info label="Signed out" value={formatDateTime(status.sign_out_time)} />
        <Info label="Worked" value={formatDuration(status.worked_minutes)} />
        <Info label="Sign-in method" value={formatMethod(status.sign_in_method)} />
        <Info label="Sign-out method" value={formatMethod(status.sign_out_method)} />
        {status.early_sign_in ? <Info label="Early sign-in" value="Confirmed" /> : null}
        {status.early_sign_out ? <Info label="Early sign-out" value="Confirmed" /> : null}
      </dl>
    </div>
  );
}


function AttendanceActionModal({
  mode,
  onClose,
  onManual,
  onScan,
}: {
  mode: AttendanceActionMode;
  onClose: () => void;
  onManual: () => void;
  onScan: () => void;
}) {
  const isSignOut = mode === "sign_out";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 px-4 pb-4 sm:items-center sm:pb-0">
      <div className="w-full max-w-md rounded-3xl border border-gray-200 bg-white p-6 shadow-2xl">
        <h2 className="text-xl font-black text-gray-900">
          {isSignOut ? "Sign Out" : "Sign In"}
        </h2>
        <p className="mt-2 text-sm leading-6 text-gray-500">
          QR attendance is required. Scan the branch QR code to{" "}
          {isSignOut ? "sign out" : "sign in"}, or request manual approval for
          an exception.
        </p>
        <div className="mt-6 grid gap-3">
          <button
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white"
            type="button"
            onClick={onScan}
          >
            <ScanLine size={17} />
            Scan Branch QR
          </button>
          <button
            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700"
            type="button"
            onClick={onManual}
          >
            {isSignOut ? "Request Manual Sign-Out" : "Request Manual Approval"}
          </button>
          <button
            className="inline-flex min-h-11 items-center justify-center rounded-xl text-sm font-black text-gray-500"
            type="button"
            onClick={onClose}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}


function EarlyConfirmationModal({
  isSubmitting,
  onCancel,
  onConfirm,
  result,
}: {
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  result: AttendanceQRScanResponse;
}) {
  const isSignOut = result.confirmation_type === "early_sign_out";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 px-4 pb-4 sm:items-center sm:pb-0">
      <div className="w-full max-w-md rounded-3xl border border-gray-200 bg-white p-6 shadow-2xl">
        <h2 className="text-xl font-black text-gray-900">
          {isSignOut ? "Early sign-out" : "You came early"}
        </h2>
        <p className="mt-2 text-sm leading-6 text-gray-500">{result.message}</p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-black text-gray-700"
            disabled={isSubmitting}
            type="button"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="min-h-11 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white disabled:opacity-60"
            disabled={isSubmitting}
            type="button"
            onClick={onConfirm}
          >
            {isSubmitting
              ? "Confirming..."
              : isSignOut
                ? "Yes, sign me out early"
                : "Yes, sign me in early"}
          </button>
        </div>
      </div>
    </div>
  );
}


function ScanResultCard({ result }: { result: AttendanceQRScanResponse }) {
  const isSuccess = result.status === "signed_in" || result.status === "signed_out";
  return (
    <section
      className={[
        "rounded-3xl border bg-white p-5 shadow-sm",
        isSuccess ? "border-[#27AE60]/25" : "border-[#F39C12]/25",
      ].join(" ")}
    >
      <p
        className={[
          "text-sm font-black",
          isSuccess ? "text-[#166534]" : "text-[#8A5A12]",
        ].join(" ")}
      >
        {result.message}
      </p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        <Info label="Branch" value={result.branch_name ?? "-"} />
        {result.scheduled_branch_name ? (
          <Info label="Scheduled branch" value={result.scheduled_branch_name} />
        ) : null}
        <Info label="Shift" value={formatScanShift(result)} />
        <Info label="Signed in" value={formatDateTime(result.sign_in_time)} />
        <Info label="Signed out" value={formatDateTime(result.sign_out_time)} />
      </dl>
    </section>
  );
}


function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3">
      <dt className="text-xs font-black uppercase tracking-[0.12em] text-gray-400">
        {label}
      </dt>
      <dd className="mt-1 font-bold text-gray-900">{value}</dd>
    </div>
  );
}


function attendanceTone(status?: string) {
  if (status === "SIGNED_IN") {
    return {
      badgeClass: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#166534]",
      iconClass: "bg-[#27AE60]/10 text-[#27AE60]",
    };
  }
  if (status === "SIGNED_OUT") {
    return {
      badgeClass: "border-[#27AE60]/25 bg-[#27AE60]/10 text-[#166534]",
      iconClass: "bg-[#27AE60]/10 text-[#27AE60]",
    };
  }
  if (status === "NOT_SIGNED_IN") {
    return {
      badgeClass: "border-[#F39C12]/25 bg-[#F39C12]/10 text-[#8A5A12]",
      iconClass: "bg-[#F39C12]/10 text-[#F39C12]",
    };
  }
  return {
    badgeClass: "border-gray-200 bg-gray-50 text-gray-600",
    iconClass: "bg-gray-100 text-gray-500",
  };
}


function formatShift(status: MyAttendanceStatusResponse) {
  if (!status.shift_start || !status.shift_end) return "-";
  return `${formatTimeValue(status.shift_start)} — ${formatTimeValue(status.shift_end)}`;
}


function formatDateTime(value?: string | null) {
  if (!value) return "-";
  return formatBerlinDateTime(value);
}


function formatTimeOnly(value?: string | null) {
  if (!value) return "—";
  return formatBerlinTime(value);
}


function formatTimeValue(value?: string | null) {
  if (!value) return "—";
  return value.slice(0, 5);
}


function formatScanShift(result: AttendanceQRScanResponse) {
  if (!result.role_name) return "-";
  return `${result.role_name} · ${result.scheduled_start ?? "-"}-${result.scheduled_end ?? "-"}`;
}


function isCompletedAttendance(status: MyAttendanceStatusResponse | null) {
  return (
    status?.attendance_status === "SIGNED_OUT" ||
    status?.attendance_status === "COMPLETED" ||
    Boolean(status?.sign_in_time && status?.sign_out_time)
  );
}


function formatDuration(minutes?: number | null) {
  if (minutes === null || minutes === undefined) return "-";
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (hours <= 0) return `${remainingMinutes}m`;
  return `${hours}h ${String(remainingMinutes).padStart(2, "0")}m`;
}


function formatPrimaryMethod(status: MyAttendanceStatusResponse) {
  return formatMethod(status.sign_out_method ?? status.sign_in_method);
}


function formatMethod(value?: string | null) {
  if (!value) return "-";
  return value
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}


function attendanceSummaryLabel(status: MyAttendanceStatusResponse) {
  if (isCompletedAttendance(status)) return "Completed";
  if (status.attendance_status === "SIGNED_IN") return "Signed In";
  if (status.attendance_status === "NOT_SIGNED_IN") return "Not Yet";
  if (!status.scheduled_today || status.attendance_status === "NOT_SCHEDULED") return "—";
  return status.message || "—";
}


function rosterAttendanceLabel(status: string) {
  if (status === "SIGNED_IN") return "Signed In";
  if (status === "SIGNED_OUT" || status === "COMPLETED") return "Completed";
  if (status === "NOT_SIGNED_IN") return "Not Yet";
  if (status === "NOT_SCHEDULED") return "Off Today";
  return status.replace(/_/g, " ");
}


function roleTone(role: string) {
  const normalized = role.toLowerCase();
  if (normalized.includes("kitchen chef")) return "bg-[#DBEAFE] text-[#1D4ED8]";
  if (normalized.includes("kitchen helper")) return "bg-[#DCFCE7] text-[#15803D]";
  if (normalized.includes("front of house")) return "bg-[#F3E8FF] text-[#7E22CE]";
  if (normalized.includes("runner")) return "bg-[#FEF3C7] text-[#B45309]";
  return "bg-[#F3F4F6] text-[#374151]";
}


function initialsFor(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "U";
}


function formatTodayDate() {
  return formatBerlinDate(new Date());
}


function formatTodayShortDate() {
  return formatBerlinDate(new Date());
}
