import {
  CalendarDays,
  ChevronRight,
  Clock,
  LogIn,
  ScanLine,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import {
  getMyAttendanceStatus,
  getMyPerformanceSummary,
  getMySigninStatus,
  requestQRManualAttendance,
  requestManualSignin,
  scanAttendanceQR,
} from "../../services/staffAttendanceService";
import QRCodeScanner from "../../components/attendance/QRCodeScanner";
import { getMyAvailability, getStaffBranches } from "../../services/staffAvailabilityService";
import { getStaffProfile } from "../../services/staffMeService";
import { getMyPublishedRoster } from "../../services/rosterService";
import type {
  AttendanceQRScanResponse,
  MyAttendanceStatusResponse,
  StaffPerformanceSummary,
  StaffSigninStatus,
} from "../../types/staffAttendance";
import type { StaffAvailabilityWeekRead, StaffBranch } from "../../types/staffAvailability";
import type { StaffProfile } from "../../types/staffMe";
import type { StaffRosterEntry, StaffRosterWeek } from "../../types/roster";
import {
  currentWeekStartIso,
  formatWeekRange,
  isAvailabilitySubmitted,
  nextRosterWeekStartIso,
} from "./staffUtils";
import { extractAttendanceQrToken } from "../../utils/attendanceQr";
import { formatBerlinDateTime, formatBerlinTime, getBerlinToday } from "../../utils/dateTime";


type AttendanceActionMode = "sign_in" | "sign_out";


export default function StaffHomePage() {
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [branches, setBranches] = useState<StaffBranch[]>([]);
  const [availability, setAvailability] = useState<StaffAvailabilityWeekRead | null>(null);
  const [roster, setRoster] = useState<StaffRosterWeek | null>(null);
  const [signinStatus, setSigninStatus] = useState<StaffSigninStatus | null>(null);
  const [attendanceStatus, setAttendanceStatus] =
    useState<MyAttendanceStatusResponse | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [performance, setPerformance] = useState<StaffPerformanceSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isManualSigninOpen, setIsManualSigninOpen] = useState(false);
  const [manualSigninNote, setManualSigninNote] = useState("");
  const [isRequestingSignin, setIsRequestingSignin] = useState(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
  const [isAttendanceActionOpen, setIsAttendanceActionOpen] = useState(false);
  const [attendanceActionMode, setAttendanceActionMode] =
    useState<AttendanceActionMode>("sign_in");
  const [isProcessingQrScan, setIsProcessingQrScan] = useState(false);
  const [qrScannerError, setQrScannerError] = useState("");
  const [qrScanResult, setQrScanResult] = useState<AttendanceQRScanResponse | null>(null);
  const [qrConfirmationResult, setQrConfirmationResult] =
    useState<AttendanceQRScanResponse | null>(null);
  const [lastScannedToken, setLastScannedToken] = useState("");
  const [qrManualNote, setQrManualNote] = useState("");
  const [qrManualMessage, setQrManualMessage] = useState("");
  const [qrManualError, setQrManualError] = useState("");
  const [isRequestingQrManual, setIsRequestingQrManual] = useState(false);
  const availabilityWeekStartDate = useMemo(() => nextRosterWeekStartIso(), []);
  const rosterWeekStartDate = useMemo(() => currentWeekStartIso(), []);

  const primaryBranch = useMemo(() => {
    if (profile?.branch_id) {
      return {
        id: profile.branch_id,
        name: profile.branch_name ?? "Assigned branch",
      };
    }
    const branch = branches[0];
    return branch ? { id: branch.id, name: branch.name } : null;
  }, [branches, profile]);

  useEffect(() => {
    let isMounted = true;

    async function loadHome() {
      setIsLoading(true);
      setError("");
      try {
        const [profileResponse, branchResponse] = await Promise.all([
          getStaffProfile(),
          getStaffBranches(),
        ]);
        if (!isMounted) return;
        setProfile(profileResponse);
        setBranches(branchResponse);
        const [signinResponse, attendanceResponse, rosterResponse, perfResponse] = await Promise.all([
          getMySigninStatus(),
          getMyAttendanceStatus(),
          getMyPublishedRoster(rosterWeekStartDate),
          getMyPerformanceSummary().catch(() => null),
        ]);
        if (!isMounted) return;
        setSigninStatus(signinResponse);
        setAttendanceStatus(attendanceResponse);
        setRoster(rosterResponse);
        setPerformance(perfResponse);
        const branchId = profileResponse.branch_id ?? branchResponse[0]?.id;
        if (branchId) {
          setAvailability(await getMyAvailability(branchId, availabilityWeekStartDate));
        }
      } catch (caughtError) {
        if (!isMounted) return;
        setError(staffHomeErrorMessage(caughtError));
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void loadHome();
    return () => {
      isMounted = false;
    };
  }, [availabilityWeekStartDate, rosterWeekStartDate]);

  async function refreshSigninStatus() {
    const [signinResponse, attendanceResponse] = await Promise.all([
      getMySigninStatus(),
      getMyAttendanceStatus(),
    ]);
    setSigninStatus(signinResponse);
    setAttendanceStatus(attendanceResponse);
  }

  async function handleManualSigninSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setIsRequestingSignin(true);
    try {
      await requestManualSignin({
        branch_id: primaryBranch?.id ?? null,
        note: manualSigninNote.trim() || null,
      });
      setManualSigninNote("");
      setIsManualSigninOpen(false);
      setSuccess("Manual sign-in request sent.");
      await refreshSigninStatus();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to send manual sign-in request.",
      );
    } finally {
      setIsRequestingSignin(false);
    }
  }

  async function handleQrScan(decodedText: string) {
    const token = extractAttendanceQrToken(decodedText);
    if (!token) {
      setQrScannerError("This QR code is not an IBC attendance QR.");
      return;
    }
    setLastScannedToken(token);
    await processQrScan(token);
  }

  async function processQrScan(
    token: string,
    confirmation?: { confirm_early_sign_in?: boolean; confirm_early_sign_out?: boolean },
  ) {
    setQrScannerError("");
    setQrManualMessage("");
    setQrManualError("");
    setQrScanResult(null);
    setQrConfirmationResult(null);
    setIsProcessingQrScan(true);
    try {
      const response = await scanAttendanceQR({
        token,
        action: attendanceActionMode,
        client_time: new Date().toISOString(),
        ...confirmation,
      });
      setIsQrScannerOpen(false);
      if (response.confirmation_required) {
        setQrConfirmationResult(response);
      } else {
        setQrScanResult(response);
        await refreshSigninStatus();
      }
    } catch (caughtError) {
      setQrScannerError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to process attendance scan.",
      );
    } finally {
      setIsProcessingQrScan(false);
    }
  }

  async function confirmEarlyQrScan() {
    if (!lastScannedToken || !qrConfirmationResult?.confirmation_type) return;
    await processQrScan(lastScannedToken, {
      confirm_early_sign_in: qrConfirmationResult.confirmation_type === "early_sign_in",
      confirm_early_sign_out: qrConfirmationResult.confirmation_type === "early_sign_out",
    });
  }

  async function handleQrManualRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = qrManualNote.trim();
    if (!note) {
      setQrManualError("Please enter a reason for manual approval.");
      return;
    }
    if (!lastScannedToken) {
      setQrManualError("Please scan the branch QR again before requesting manual approval.");
      return;
    }
    setIsRequestingQrManual(true);
    setQrManualError("");
    setQrManualMessage("");
    try {
      const response = await requestQRManualAttendance({
        token: lastScannedToken,
        note,
        requested_at: new Date().toISOString(),
      });
      setQrManualMessage(response.message);
      setQrManualNote("");
      await refreshSigninStatus();
    } catch (caughtError) {
      setQrManualError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to request manual approval.",
      );
    } finally {
      setIsRequestingQrManual(false);
    }
  }

  const hasSubmitted = isAvailabilitySubmitted(availability?.days);
  const todaysRosterEntries = (roster?.entries ?? []).filter(
    (entry) => entry.date === currentIsoDate(),
  );
  const isAttendanceCompleted = isCompletedAttendance(attendanceStatus);

  if (isLoading) {
    return <StaffHomeSkeleton />;
  }

  return (
    <div className="space-y-3">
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

      {/* Branch context pill */}
      <div className="flex items-center gap-2 px-0.5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 py-1 text-[11px] font-semibold text-gray-500 shadow-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-[#6B1E2E]" />
          {primaryBranch?.name ?? "No branch assigned"}
        </span>
      </div>

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-[#6B1E2E]">
            <CalendarDays size={17} />
          </span>
          <div className="min-w-0 flex-1">
            {isAttendanceCompleted && attendanceStatus ? (
              <CompletedShiftSummary status={attendanceStatus} />
            ) : (
              <>
                <h2 className="text-sm font-black text-gray-900">Today&apos;s Shift</h2>
                <TodayShiftSummary
                  entries={todaysRosterEntries}
                  rosterStatus={roster?.status}
                />
                <SigninStatusBlock
                  branchName={primaryBranch?.name}
                  hasShiftToday={todaysRosterEntries.length > 0}
                  attendanceStatus={attendanceStatus}
                  status={signinStatus}
                  onOpenAttendanceAction={(mode) => {
                    setAttendanceActionMode(mode);
                    setQrScannerError("");
                    setQrScanResult(null);
                    setQrConfirmationResult(null);
                    setIsAttendanceActionOpen(true);
                  }}
                  onRequestManualSignin={() => setIsManualSigninOpen(true)}
                />
              </>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-gray-200 px-3 text-xs font-black text-gray-700"
                to="/staff/roster"
              >
                View Roster
                <ChevronRight size={13} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {isQrScannerOpen ? (
        <QRCodeScanner
          onClose={() => setIsQrScannerOpen(false)}
          onScanError={setQrScannerError}
          onScanSuccess={(decodedText) => void handleQrScan(decodedText)}
        />
      ) : null}

      {isAttendanceActionOpen ? (
        <AttendanceActionModal
          mode={attendanceActionMode}
          onClose={() => setIsAttendanceActionOpen(false)}
          onManual={() => {
            setIsAttendanceActionOpen(false);
            if (attendanceActionMode === "sign_out") {
              setQrScannerError("Manual sign-out requests are available after scanning the branch QR if sign-out cannot be completed.");
            } else {
              setIsManualSigninOpen(true);
            }
          }}
          onScan={() => {
            setIsAttendanceActionOpen(false);
            setQrScannerError("");
            setQrScanResult(null);
            setQrConfirmationResult(null);
            setIsQrScannerOpen(true);
          }}
        />
      ) : null}

      {qrConfirmationResult ? (
        <EarlyConfirmationModal
          result={qrConfirmationResult}
          isSubmitting={isProcessingQrScan}
          onCancel={() => setQrConfirmationResult(null)}
          onConfirm={() => void confirmEarlyQrScan()}
        />
      ) : null}

      {qrScannerError && !isQrScannerOpen ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {qrScannerError}
        </div>
      ) : null}

      {isProcessingQrScan ? (
        <div className="rounded-2xl border border-[#2980B9]/20 bg-[#2980B9]/10 px-4 py-3 text-sm font-bold text-[#1F5F8B]">
          Processing attendance scan...
        </div>
      ) : null}

      {qrScanResult ? (
        <QRScanResultPanel
          manualError={qrManualError}
          manualMessage={qrManualMessage}
          manualNote={qrManualNote}
          result={qrScanResult}
          isRequestingManual={isRequestingQrManual}
          onManualNoteChange={setQrManualNote}
          onManualRequest={handleQrManualRequest}
          onOpenScanner={() => {
            setAttendanceActionMode("sign_out");
            setQrScannerError("");
            setQrScanResult(null);
            setIsQrScannerOpen(true);
          }}
        />
      ) : null}

      <section
        className={[
          "rounded-2xl border bg-white p-4 shadow-sm",
          hasSubmitted ? "border-[#27AE60]/30" : "border-[#F39C12]/35",
        ].join(" ")}
      >
        <div className="flex items-start gap-3">
          <span
            className={[
              "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
              hasSubmitted
                ? "bg-[#27AE60]/10 text-[#27AE60]"
                : "bg-[#F39C12]/10 text-[#F39C12]",
            ].join(" ")}
          >
            <Clock size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-black text-gray-900">
              {hasSubmitted ? "Availability submitted" : "Submit next week's availability"}
            </h2>
            <p className="mt-1 text-xs leading-5 text-gray-500">
              {hasSubmitted
                ? `Submitted for ${formatWeekRange(availabilityWeekStartDate)}.`
                : `Due: ${formatWeekRange(availabilityWeekStartDate)}.`}
            </p>
            <Link
              className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#C0392B] px-3 text-xs font-black text-white"
              to="/staff/availability"
            >
              {hasSubmitted ? "View" : "Submit Now"}
              <ChevronRight size={13} />
            </Link>
          </div>
        </div>
      </section>

      {performance ? (
        <AttendanceCard performance={performance} />
      ) : null}

{isManualSigninOpen ? (
        <ManualSigninModal
          isSubmitting={isRequestingSignin}
          note={manualSigninNote}
          onCancel={() => setIsManualSigninOpen(false)}
          onNoteChange={setManualSigninNote}
          onSubmit={handleManualSigninSubmit}
        />
      ) : null}
    </div>
  );
}


function SigninStatusBlock({
  attendanceStatus,
  branchName,
  hasShiftToday,
  onOpenAttendanceAction,
  onRequestManualSignin,
  status,
}: {
  attendanceStatus: MyAttendanceStatusResponse | null;
  branchName?: string;
  hasShiftToday: boolean;
  onOpenAttendanceAction: (mode: AttendanceActionMode) => void;
  onRequestManualSignin: () => void;
  status: StaffSigninStatus | null;
}) {
  if (attendanceStatus && isCompletedAttendance(attendanceStatus)) {
    return <CompletedShiftSummary status={attendanceStatus} />;
  }
  const canOpenScanner = Boolean(attendanceStatus?.can_scan_qr ?? hasShiftToday);
  if (status?.signed_in) {
    return (
      <div className="mt-3 rounded-xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-3 py-2.5">
        <p className="text-xs font-black text-[#166534]">
          Signed in at {formatTime(status.sign_in_time)}
        </p>
        <p className="mt-0.5 text-[11px] font-semibold text-[#166534]/75">
          Scan branch QR to sign out.
        </p>
        <button
          className="mt-2.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#C0392B] px-3 text-xs font-black text-white"
          type="button"
          onClick={() => onOpenAttendanceAction("sign_out")}
        >
          <ScanLine size={14} />
          Sign Out
        </button>
      </div>
    );
  }
  if (status?.pending_manual_request) {
    return (
      <div className="mt-3 rounded-xl border border-[#F39C12]/25 bg-[#F39C12]/10 px-3 py-2.5">
        <p className="text-xs font-black text-[#9A5B00]">
          Manual sign-in requested · Awaiting approval
        </p>
        <p className="mt-0.5 text-[11px] font-semibold text-[#9A5B00]/75">
          {status.branch_name ?? branchName ?? "Assigned branch"}
        </p>
      </div>
    );
  }
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {canOpenScanner ? (
        <button
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#C0392B] px-3 text-xs font-black text-white"
          disabled={!branchName}
          type="button"
          onClick={() => onOpenAttendanceAction("sign_in")}
        >
          <ScanLine size={14} />
          Sign In
        </button>
      ) : null}
      <button
        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-xs font-black text-gray-700"
        disabled={!branchName}
        type="button"
        onClick={onRequestManualSignin}
      >
        <LogIn size={14} />
        Manual Sign In
      </button>
    </div>
  );
}


function CompletedShiftSummary({ status }: { status: MyAttendanceStatusResponse }) {
  return (
    <div className="mt-3 rounded-xl border border-[#27AE60]/25 bg-[#27AE60]/5 p-3">
      <div className="flex items-center gap-2">
        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#27AE60]/15 text-[#27AE60]">
          <Clock size={14} />
        </span>
        <div>
          <span className="inline-flex rounded-full bg-[#27AE60]/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.06em] text-[#166534]">
            Completed
          </span>
          <p className="text-[11px] font-semibold text-gray-500">Attendance done for today</p>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2">
        <ResultInfo label="Branch" value={status.branch_name ?? "-"} />
        <ResultInfo label="Role" value={status.shift_role ?? "-"} />
        <ResultInfo label="Worked" value={formatDuration(status.worked_minutes)} />
        <ResultInfo label="Scheduled" value={formatStatusShift(status)} />
        <ResultInfo label="In" value={formatDateTime(status.sign_in_time)} />
        <ResultInfo label="Out" value={formatDateTime(status.sign_out_time)} />
      </dl>
    </div>
  );
}


function isCompletedAttendance(status: MyAttendanceStatusResponse | null) {
  return (
    status?.attendance_status === "SIGNED_OUT" ||
    status?.attendance_status === "COMPLETED" ||
    Boolean(status?.sign_in_time && status?.sign_out_time)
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
            {isSignOut ? "Request Manual Sign-Out" : "Request Manual Sign-In"}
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


function QRScanResultPanel({
  isRequestingManual,
  manualError,
  manualMessage,
  manualNote,
  onManualNoteChange,
  onManualRequest,
  onOpenScanner,
  result,
}: {
  isRequestingManual: boolean;
  manualError: string;
  manualMessage: string;
  manualNote: string;
  onManualNoteChange: (value: string) => void;
  onManualRequest: (event: FormEvent<HTMLFormElement>) => void;
  onOpenScanner: () => void;
  result: AttendanceQRScanResponse;
}) {
  const isSuccess = result.status === "signed_in" || result.status === "signed_out";
  return (
    <section
      className={[
        "rounded-[22px] border bg-white p-5 shadow-sm",
        isSuccess ? "border-[#27AE60]/25" : "border-[#F39C12]/30",
      ].join(" ")}
    >
      <div className="flex items-start gap-4">
        <span
          className={[
            "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl",
            isSuccess ? "bg-[#27AE60]/10 text-[#27AE60]" : "bg-[#F39C12]/10 text-[#F39C12]",
          ].join(" ")}
        >
          <ScanLine size={21} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-black text-gray-900">{result.message}</h2>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <ResultInfo label="Branch" value={result.branch_name ?? "-"} />
            {result.scheduled_branch_name ? (
              <ResultInfo label="Scheduled branch" value={result.scheduled_branch_name} />
            ) : null}
            <ResultInfo label="Shift" value={formatScanShift(result)} />
            <ResultInfo label="Signed in" value={formatDateTime(result.sign_in_time)} />
            <ResultInfo label="Signed out" value={formatDateTime(result.sign_out_time)} />
          </dl>

          {result.manual_request_allowed && !manualMessage ? (
            <form className="mt-5 space-y-3" onSubmit={onManualRequest}>
              <label className="block">
                <span className="mb-2 block text-sm font-black text-gray-700">
                  Request manual approval
                </span>
                <textarea
                  className="min-h-24 w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm text-gray-900 outline-none focus:border-[#C0392B]"
                  placeholder="Explain why you need manual attendance approval"
                  value={manualNote}
                  onChange={(event) => onManualNoteChange(event.target.value)}
                />
              </label>
              {manualError ? (
                <p className="text-sm font-bold text-red-700">{manualError}</p>
              ) : null}
              <button
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white disabled:opacity-60"
                disabled={isRequestingManual}
                type="submit"
              >
                {isRequestingManual ? "Sending..." : "Request manual approval"}
              </button>
            </form>
          ) : null}

          {manualMessage ? (
            <div className="mt-4 rounded-2xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-4 py-3 text-sm font-bold text-[#166534]">
              {manualMessage}
            </div>
          ) : null}

          {result.status === "signed_in" ? (
            <button
              className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white"
              type="button"
              onClick={onOpenScanner}
            >
              <ScanLine size={17} />
              Scan again to sign out
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}


function ResultInfo({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-2">
      <p className="text-[10px] font-black uppercase tracking-[0.1em] text-gray-400">{label}</p>
      <p className="mt-0.5 text-xs font-bold text-gray-900">{value}</p>
    </div>
  );
}


function TodayShiftSummary({
  entries,
  rosterStatus,
}: {
  entries: StaffRosterEntry[];
  rosterStatus?: StaffRosterWeek["status"];
}) {
  if (entries.length > 0) {
    return (
      <div className="mt-1.5 space-y-1.5">
        {entries.map((entry) => (
          <div key={entry.id}>
            <p className="text-base font-black text-gray-900">
              {formatShiftTime(entry.shift_start)} – {formatShiftTime(entry.shift_end)}
            </p>
            <p className="text-[11px] leading-5 text-gray-500">
              {entry.role_name} · {entry.branch_name}
            </p>
          </div>
        ))}
      </div>
    );
  }
  if (rosterStatus === "PUBLISHED") {
    return (
      <p className="mt-1 text-xs leading-5 text-gray-500">No shift scheduled today.</p>
    );
  }
  return (
    <p className="mt-1 text-xs leading-5 text-gray-500">Roster not published yet.</p>
  );
}


function ManualSigninModal({
  isSubmitting,
  note,
  onCancel,
  onNoteChange,
  onSubmit,
}: {
  isSubmitting: boolean;
  note: string;
  onCancel: () => void;
  onNoteChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 px-4 pb-4 sm:items-center sm:pb-0">
      <form
        className="w-full max-w-md rounded-3xl border border-gray-200 bg-white p-6 shadow-xl"
        onSubmit={onSubmit}
      >
        <h2 className="text-xl font-black text-gray-900">
          Request Manual Sign In
        </h2>
        <p className="mt-2 text-sm leading-6 text-gray-500">
          Your Branch Manager will be notified and must approve your sign-in
          request.
        </p>
        <label className="mt-5 block">
          <span className="mb-2 block text-sm font-black text-gray-700">
            Note optional
          </span>
          <textarea
            className="min-h-24 w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm text-gray-900 outline-none focus:border-[#E8B96A]"
            value={note}
            onChange={(event) => onNoteChange(event.target.value)}
          />
        </label>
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
            className="min-h-11 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-[color:#FFFFFF] disabled:opacity-60"
            disabled={isSubmitting}
            type="submit"
          >
            {isSubmitting ? "Sending..." : "Send Request"}
          </button>
        </div>
      </form>
    </div>
  );
}



function formatTime(value?: string | null) {
  if (!value) return "—";
  return formatBerlinTime(value);
}


function formatDateTime(value?: string | null) {
  if (!value) return "-";
  return formatBerlinDateTime(value);
}


function formatScanShift(result: AttendanceQRScanResponse) {
  if (!result.role_name) return "-";
  return `${result.role_name} · ${result.scheduled_start ?? "-"}-${result.scheduled_end ?? "-"}`;
}


function formatStatusShift(status: MyAttendanceStatusResponse) {
  if (!status.shift_start || !status.shift_end) return "-";
  return `${status.shift_start} - ${status.shift_end}`;
}


function formatDuration(minutes?: number | null) {
  if (minutes === null || minutes === undefined) return "-";
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (hours <= 0) return `${remainingMinutes}m`;
  return `${hours}h ${String(remainingMinutes).padStart(2, "0")}m`;
}


function formatMethod(value?: string | null) {
  if (!value) return "-";
  return value
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}




function currentIsoDate() {
  return getBerlinToday();
}


function staffHomeErrorMessage(caughtError: unknown) {
  if (caughtError instanceof Error) {
    if (caughtError.message === "Failed to fetch") {
      return "Could not load today's shift or attendance status. Please refresh.";
    }
    return caughtError.message;
  }
  return "Unable to load staff home.";
}


function formatShiftTime(value: string) {
  return value.slice(0, 5);
}


function AttendanceCard({ performance }: { performance: StaffPerformanceSummary }) {
  const pct = performance.attendance_percentage;
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const strokeDash = (pct / 100) * circumference;
  const color = pct >= 90 ? "#27AE60" : pct >= 70 ? "#F39C12" : "#C0392B";
  const fyStart = new Date(performance.period_start);
  const fyLabel = `FY ${fyStart.getFullYear()}/${String(fyStart.getFullYear() + 1).slice(2)}`;

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-black text-gray-900">Performance</h2>
        <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-black text-gray-500">
          {fyLabel}
        </span>
      </div>

      <div className="mt-4 flex items-center gap-5">
        {/* Arc */}
        <div className="relative shrink-0">
          <svg height={88} viewBox="0 0 88 88" width={88}>
            <circle cx="44" cy="44" r={radius} fill="none" stroke="#F3F4F6" strokeWidth="8" />
            <circle
              cx="44" cy="44" r={radius}
              fill="none" stroke={color} strokeWidth="8"
              strokeDasharray={`${strokeDash} ${circumference}`}
              strokeLinecap="round"
              transform="rotate(-90 44 44)"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xl font-black" style={{ color }}>{pct.toFixed(0)}%</span>
            <span className="text-[10px] font-semibold text-gray-400">Attendance</span>
          </div>
        </div>
        {/* Stats */}
        <div className="flex-1 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-gray-500">Shifts attended</span>
            <span className="text-sm font-black text-gray-900">{performance.shifts_attended} / {performance.shifts_scheduled}</span>
          </div>
          <div className="h-px bg-gray-100" />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-gray-500">Scheduled hours</span>
            <span className="text-sm font-black text-gray-900">{performance.scheduled_hours}h</span>
          </div>
          <div className="h-px bg-gray-100" />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-gray-500">Completed hours</span>
            <span className="text-sm font-black text-gray-900">{performance.completed_hours}h</span>
          </div>
        </div>
      </div>

      {/* Late arrivals */}
      <div className="mt-4 flex items-center gap-3 rounded-2xl bg-gray-50 px-4 py-3">
        <span className={[
          "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
          performance.late_arrivals === 0
            ? "bg-[#27AE60]/10 text-[#27AE60]"
            : performance.late_arrivals <= 3
              ? "bg-[#F39C12]/10 text-[#B9770E]"
              : "bg-[#C0392B]/10 text-[#C0392B]",
        ].join(" ")}>
          <Clock size={16} />
        </span>
        <div>
          <p className="text-sm font-black text-gray-900">
            {performance.late_arrivals === 0
              ? "No late arrivals"
              : `${performance.late_arrivals} late arrival${performance.late_arrivals === 1 ? "" : "s"}`}
          </p>
          <p className="text-[11px] text-gray-400">More than 10 min after shift start</p>
        </div>
      </div>

      <p className="mt-3 text-center text-[10px] text-gray-400">
        Period: {new Date(performance.period_start).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} –{" "}
        {new Date(performance.period_end).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
      </p>
    </section>
  );
}


function StaffHomeSkeleton() {
  return (
    <div className="space-y-3">
      <div className="h-6 w-40 animate-pulse rounded-full bg-gray-200" />
      {[28, 24, 20].map((h, i) => (
        <div className={`h-${h} animate-pulse rounded-2xl bg-white`} key={i} />
      ))}
    </div>
  );
}
