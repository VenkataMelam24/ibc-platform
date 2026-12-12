import { AlertCircle, CheckCircle2, Clock, LogIn, Send, XCircle } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, useLocation, useParams } from "react-router-dom";

import {
  requestQRManualAttendance,
  scanAttendanceQR,
} from "../services/staffAttendanceService";
import { useAuth } from "../services/AuthContext";
import type { AttendanceQRScanResponse } from "../types/staffAttendance";
import { formatBerlinDateTime } from "../utils/dateTime";


export default function AttendanceScanPage() {
  const { token = "" } = useParams();
  const location = useLocation();
  const { isAuthenticated, isLoading, user } = useAuth();
  const [scanResult, setScanResult] = useState<AttendanceQRScanResponse | null>(null);
  const [confirmationResult, setConfirmationResult] =
    useState<AttendanceQRScanResponse | null>(null);
  const [error, setError] = useState("");
  const [manualNote, setManualNote] = useState("");
  const [manualMessage, setManualMessage] = useState("");
  const [manualError, setManualError] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [isRequestingManual, setIsRequestingManual] = useState(false);

  useEffect(() => {
    if (isLoading || !isAuthenticated || !token) return;
    if (user?.role !== "STAFF" && user?.role !== "BRANCH_MANAGER") return;

    let isMounted = true;
    async function runScan() {
      setIsScanning(true);
      setError("");
      setManualMessage("");
      setManualError("");
      try {
        const response = await processScan(token);
        if (isMounted) {
          if (response.confirmation_required) {
            setConfirmationResult(response);
          } else {
            setScanResult(response);
          }
        }
      } catch (caughtError) {
        if (isMounted) {
          setError(
            caughtError instanceof Error
              ? caughtError.message
              : "Unable to process attendance scan.",
          );
        }
      } finally {
        if (isMounted) {
          setIsScanning(false);
        }
      }
    }

    void runScan();
    return () => {
      isMounted = false;
    };
  }, [isAuthenticated, isLoading, token, user?.role]);

  async function processScan(
    qrToken: string,
    confirmation?: { confirm_early_sign_in?: boolean; confirm_early_sign_out?: boolean },
  ) {
    return scanAttendanceQR({
      token: qrToken,
      action: "auto",
      client_time: new Date().toISOString(),
      ...confirmation,
    });
  }

  async function confirmEarlyScan() {
    if (!token || !confirmationResult?.confirmation_type) return;
    setIsScanning(true);
    setError("");
    try {
      const response = await processScan(token, {
        confirm_early_sign_in: confirmationResult.confirmation_type === "early_sign_in",
        confirm_early_sign_out: confirmationResult.confirmation_type === "early_sign_out",
      });
      setConfirmationResult(null);
      setScanResult(response);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to confirm attendance scan.",
      );
    } finally {
      setIsScanning(false);
    }
  }

  async function handleManualRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = manualNote.trim();
    if (!note) {
      setManualError("Please enter a reason for manual approval.");
      return;
    }
    setIsRequestingManual(true);
    setManualError("");
    setManualMessage("");
    try {
      const response = await requestQRManualAttendance({
        token,
        note,
        requested_at: new Date().toISOString(),
      });
      setManualMessage(response.message);
      setManualNote("");
    } catch (caughtError) {
      setManualError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to request manual approval.",
      );
    } finally {
      setIsRequestingManual(false);
    }
  }

  if (isLoading) {
    return <ScanShell title="Attendance Scan" subtitle="Loading session..." />;
  }

  if (!isAuthenticated) {
    return (
      <ScanShell
        icon={<LogIn className="text-[#C0392B]" size={38} />}
        title="Please log in to continue attendance scan"
        subtitle="After logging in, return to this QR scan to sign in or out."
      >
        <Link
          className="mt-6 inline-flex h-11 items-center justify-center rounded-xl bg-[#C0392B] px-5 text-sm font-black text-white"
          to={`/login?next=${encodeURIComponent(location.pathname)}`}
        >
          Login
        </Link>
      </ScanShell>
    );
  }

  if (user?.role !== "STAFF" && user?.role !== "BRANCH_MANAGER") {
    return (
      <ScanShell
        icon={<XCircle className="text-[#C0392B]" size={38} />}
        title="Attendance scan unavailable"
        subtitle="Only scheduled staff and Branch Managers can use branch QR attendance."
      />
    );
  }

  return (
    <ScanShell
      icon={statusIcon(scanResult?.status, Boolean(error))}
      title={scanResult?.message ?? (isScanning ? "Processing attendance scan..." : "Attendance Scan")}
      subtitle={scanResult?.branch_name ?? "IBC branch attendance"}
    >
      {isScanning ? (
        <div className="mt-6 rounded-2xl bg-gray-50 px-4 py-3 text-sm font-bold text-gray-500">
          Checking your published roster shift...
        </div>
      ) : null}

      {error ? (
        <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}

      {scanResult ? (
        <div className="mt-6 space-y-3 text-left">
          {scanResult.scheduled_branch_name ? (
            <InfoRow label="Scheduled branch" value={scanResult.scheduled_branch_name} />
          ) : null}
          {scanResult.role_name ? (
            <InfoRow label="Shift" value={`${scanResult.role_name} · ${scanResult.scheduled_start ?? "-"}-${scanResult.scheduled_end ?? "-"}`} />
          ) : null}
          {scanResult.sign_in_time ? (
            <InfoRow label="Signed in" value={formatDateTime(scanResult.sign_in_time)} />
          ) : null}
          {scanResult.sign_out_time ? (
            <InfoRow label="Signed out" value={formatDateTime(scanResult.sign_out_time)} />
          ) : null}
          {scanResult.worked_minutes !== null && scanResult.worked_minutes !== undefined ? (
            <InfoRow label="Worked" value={formatDuration(scanResult.worked_minutes)} />
          ) : null}
          {scanResult.early_sign_in ? (
            <InfoRow label="Early sign-in" value="Confirmed" />
          ) : null}
          {scanResult.early_sign_out ? (
            <InfoRow label="Early sign-out" value="Confirmed" />
          ) : null}
        </div>
      ) : null}

      {scanResult?.manual_request_allowed && !manualMessage ? (
        <form className="mt-6 space-y-4 text-left" onSubmit={handleManualRequest}>
          <label className="block">
            <span className="mb-2 block text-sm font-bold text-gray-700">
              Request manual approval
            </span>
            <textarea
              className="min-h-28 w-full rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 outline-none focus:border-[#C0392B] focus:ring-2 focus:ring-[#C0392B]/10"
              placeholder="Explain why you need manual attendance approval"
              value={manualNote}
              onChange={(event) => setManualNote(event.target.value)}
            />
          </label>
          {manualError ? (
            <p className="text-sm font-bold text-red-700">{manualError}</p>
          ) : null}
          <button
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#C0392B]/20 bg-[#C0392B] px-4 text-sm font-black text-white disabled:opacity-60"
            disabled={isRequestingManual}
            type="submit"
          >
            <Send size={16} />
            {isRequestingManual ? "Sending..." : "Request manual approval"}
          </button>
        </form>
      ) : null}

      {manualMessage ? (
        <div className="mt-6 rounded-2xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-4 py-3 text-sm font-bold text-[#166534]">
          {manualMessage}
        </div>
      ) : null}

      {confirmationResult ? (
        <div className="mt-6 rounded-2xl border border-[#F39C12]/25 bg-[#F39C12]/10 px-4 py-4 text-left">
          <p className="text-sm font-black text-[#8A5A12]">
            {confirmationResult.confirmation_type === "early_sign_out"
              ? "Early sign-out"
              : "You came early"}
          </p>
          <p className="mt-2 text-sm font-semibold leading-6 text-[#8A5A12]/80">
            {confirmationResult.message}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              className="min-h-11 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white disabled:opacity-60"
              disabled={isScanning}
              type="button"
              onClick={() => void confirmEarlyScan()}
            >
              {isScanning
                ? "Confirming..."
                : confirmationResult.confirmation_type === "early_sign_out"
                  ? "Yes, sign me out early"
                  : "Yes, sign me in early"}
            </button>
            <button
              className="min-h-11 rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700"
              disabled={isScanning}
              type="button"
              onClick={() => setConfirmationResult(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {!isScanning ? (
        <Link
          className="mt-6 inline-flex h-11 items-center justify-center rounded-xl border border-gray-200 bg-white px-5 text-sm font-black text-gray-700"
          to={user?.role === "BRANCH_MANAGER" ? "/branch-manager/my-attendance" : "/staff"}
        >
          Back to dashboard
        </Link>
      ) : null}
    </ScanShell>
  );
}


function ScanShell({
  children,
  icon,
  subtitle,
  title,
}: {
  children?: ReactNode;
  icon?: ReactNode;
  subtitle: string;
  title: string;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8F9FA] px-4 py-10 text-[#111827]">
      <section className="w-full max-w-[520px] rounded-[28px] border border-gray-200 bg-white p-8 text-center shadow-[0_20px_70px_rgba(17,24,39,0.10)]">
        <p className="text-4xl font-black text-[#E8B96A]">IBC</p>
        <div className="mt-6 flex justify-center">
          {icon ?? <Clock className="text-[#2980B9]" size={38} />}
        </div>
        <h1 className="mt-5 text-2xl font-black tracking-tight text-gray-900">
          {title}
        </h1>
        <p className="mt-2 text-sm font-semibold text-gray-500">{subtitle}</p>
        {children}
      </section>
    </main>
  );
}


function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3">
      <p className="text-xs font-black uppercase tracking-[0.12em] text-gray-400">
        {label}
      </p>
      <p className="mt-1 text-sm font-bold text-gray-900">{value}</p>
    </div>
  );
}


function statusIcon(status?: string, isError = false) {
  if (isError || status === "invalid_qr" || status === "not_scheduled" || status === "wrong_branch") {
    return <AlertCircle className="text-[#F39C12]" size={38} />;
  }
  if (status === "signed_in" || status === "signed_out") {
    return <CheckCircle2 className="text-[#27AE60]" size={38} />;
  }
  if (status === "already_completed") {
    return <CheckCircle2 className="text-[#2980B9]" size={38} />;
  }
  return <Clock className="text-[#2980B9]" size={38} />;
}


function formatDateTime(value: string) {
  return formatBerlinDateTime(value);
}


function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (hours <= 0) return `${remainingMinutes}m`;
  return `${hours}h ${String(remainingMinutes).padStart(2, "0")}m`;
}
