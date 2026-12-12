import { FormEvent, useMemo, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";

import PasswordInput from "../components/PasswordInput";
import { getDashboardPath } from "../routes/roleRoutes";
import { useAuth } from "../services/AuthContext";
import {
  forgotPassword,
  resetPassword,
  verifyResetOtp,
} from "../services/authService";
import type { ForgotPasswordResponse } from "../types/auth";


type ResetStep = "request" | "verify" | "reset" | "complete";


export default function ForgotPasswordPage() {
  const { isAuthenticated, isLoading: isAuthLoading, user } = useAuth();
  const [searchParams] = useSearchParams();
  const resetToken = useMemo(() => searchParams.get("token"), [searchParams]);
  // Opened from the reset email: the code is already in their inbox, so start at "enter the code".
  const [step, setStep] = useState<ResetStep>(() => (searchParams.get("token") ? "verify" : "request"));
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [developmentReset, setDevelopmentReset] =
    useState<ForgotPasswordResponse | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isAuthLoading && isAuthenticated && user) {
    return <Navigate to={getDashboardPath(user.role)} replace />;
  }

  async function handleRequestReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setCopied("");
    if (!email.trim()) {
      setError("Email is required.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await forgotPassword(email.trim());
      setDevelopmentReset(response);
      setMessage(response.message);
      setStep("verify");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to request password reset.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleVerifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!email.trim() || !otp.trim()) {
      setError("Email and OTP are required.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await verifyResetOtp(email.trim(), otp.trim());
      setMessage(response.message);
      setStep("reset");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to verify OTP.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Password and confirm password do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await resetPassword(
        email.trim(),
        otp.trim(),
        newPassword,
        confirmPassword,
      );
      setMessage(response.message);
      setStep("complete");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to reset password.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function copyValue(label: string, value: string | null | undefined) {
    if (!value) {
      return;
    }
    await navigator.clipboard.writeText(value);
    setCopied(`${label} copied`);
  }

  return (
    <main className="light-platform flex min-h-screen items-center justify-center bg-gray-50 px-4 py-10 text-gray-900">
      <section className="w-full max-w-md rounded-lg border border-gray-200 bg-white p-6 shadow-2xl shadow-gray-900/10 sm:p-8">
        <div className="mb-8 text-center">
          <p className="text-5xl font-semibold tracking-normal text-amber-300">IBC</p>
          <p className="mt-3 text-lg font-medium text-neutral-100">
            Indian Biryani Company
          </p>
          <p className="mt-1 text-sm uppercase tracking-[0.28em] text-amber-100/70">
            Berlin
          </p>
        </div>

        {step === "complete" ? (
          <div className="text-center">
            <h1 className="text-2xl font-semibold">Password reset complete</h1>
            <p className="mt-3 text-sm leading-6 text-neutral-300">{message}</p>
            <Link
              className="mt-6 inline-flex h-11 items-center justify-center rounded-md bg-amber-300 px-4 text-sm font-semibold text-neutral-950 hover:bg-amber-200"
              to="/login"
            >
              Back to Login
            </Link>
          </div>
        ) : (
          <>
            <div className="mb-6">
              <h1 className="text-xl font-semibold">Forgot password</h1>
              <p className="mt-2 text-sm leading-6 text-neutral-300">
                Request a reset OTP, verify it, then set a new password.
              </p>
              {resetToken ? (
                <p className="mt-2 rounded-md border border-amber-200/15 bg-amber-300/10 px-3 py-2 text-xs text-amber-100">
                  Enter your email and the 6-digit code from the email.
                </p>
              ) : null}
            </div>

            {step === "request" ? (
              <form className="space-y-5" onSubmit={handleRequestReset}>
                <AuthInput
                  label="Email"
                  type="email"
                  value={email}
                  onChange={setEmail}
                />
                <StatusMessages
                  copied={copied}
                  error={error}
                  message={message}
                />
                <button
                  className="h-12 w-full rounded-md bg-amber-300 px-4 text-base font-semibold text-neutral-950 transition hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isSubmitting}
                  type="submit"
                >
                  {isSubmitting ? "Sending..." : "Send OTP"}
                </button>
              </form>
            ) : null}

            {step === "verify" ? (
              <form className="space-y-5" onSubmit={handleVerifyOtp}>
                <AuthInput
                  label="Email"
                  type="email"
                  value={email}
                  onChange={setEmail}
                />
                <AuthInput label="OTP" value={otp} onChange={setOtp} />
                <DevelopmentResetInfo
                  response={developmentReset}
                  copied={copied}
                  onCopy={copyValue}
                />
                <StatusMessages
                  copied={copied}
                  error={error}
                  message={message}
                />
                <button
                  className="h-12 w-full rounded-md bg-amber-300 px-4 text-base font-semibold text-neutral-950 transition hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isSubmitting}
                  type="submit"
                >
                  {isSubmitting ? "Verifying..." : "Verify OTP"}
                </button>
              </form>
            ) : null}

            {step === "reset" ? (
              <form className="space-y-5" onSubmit={handleResetPassword}>
                <PasswordInput
                  autoComplete="new-password"
                  label="New Password"
                  minLength={8}
                  name="new-reset-password"
                  required
                  value={newPassword}
                  onChange={setNewPassword}
                />
                <PasswordInput
                  autoComplete="new-password"
                  label="Confirm Password"
                  minLength={8}
                  name="confirm-reset-password"
                  required
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                />
                <StatusMessages
                  copied={copied}
                  error={error}
                  message={message}
                />
                <button
                  className="h-12 w-full rounded-md bg-amber-300 px-4 text-base font-semibold text-neutral-950 transition hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isSubmitting}
                  type="submit"
                >
                  {isSubmitting ? "Resetting..." : "Reset Password"}
                </button>
              </form>
            ) : null}

            <Link
              className="mt-6 inline-flex w-full justify-center text-sm font-medium text-amber-200 transition hover:text-amber-100"
              to="/login"
            >
              Back to Login
            </Link>
          </>
        )}
      </section>
    </main>
  );
}


function AuthInput({
  label,
  onChange,
  type = "text",
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  type?: string;
  value: string;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-neutral-200">{label}</span>
      <input
        className="h-12 w-full rounded-md border border-neutral-700 bg-neutral-950 px-4 text-base text-white outline-none transition focus:border-amber-300 focus:ring-2 focus:ring-amber-300/20"
        required
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}


function DevelopmentResetInfo({
  copied,
  onCopy,
  response,
}: {
  copied: string;
  onCopy: (label: string, value: string | null | undefined) => void;
  response: ForgotPasswordResponse | null;
}) {
  if (!response?.otp && !response?.reset_link) {
    return null;
  }

  return (
    <div className="space-y-3 rounded-lg border border-amber-200/15 bg-neutral-950 p-4">
      <p className="text-sm font-semibold text-amber-200">Development reset details</p>
      {response.otp ? (
        <CopyRow label="OTP" value={response.otp} onCopy={onCopy} />
      ) : null}
      {response.reset_link ? (
        <CopyRow label="Reset link" value={response.reset_link} onCopy={onCopy} />
      ) : null}
      {copied ? <p className="text-xs text-emerald-300">{copied}</p> : null}
    </div>
  );
}


function CopyRow({
  label,
  onCopy,
  value,
}: {
  label: string;
  onCopy: (label: string, value: string) => void;
  value: string;
}) {
  return (
    <div className="rounded-md bg-neutral-900 p-3">
      <p className="text-xs uppercase tracking-[0.18em] text-neutral-500">{label}</p>
      <p className="mt-1 break-all text-sm text-neutral-100">{value}</p>
      <button
        className="mt-3 h-9 rounded-md border border-amber-200/30 px-3 text-xs font-semibold text-amber-100 transition hover:bg-amber-300/10"
        type="button"
        onClick={() => onCopy(label, value)}
      >
        Copy
      </button>
    </div>
  );
}


function StatusMessages({
  copied,
  error,
  message,
}: {
  copied: string;
  error: string;
  message: string;
}) {
  return (
    <div className="min-h-6 space-y-1 text-sm" role="alert">
      {message ? <p className="text-emerald-300">{message}</p> : null}
      {error ? <p className="text-red-300">{error}</p> : null}
      {copied ? <p className="text-emerald-300">{copied}</p> : null}
    </div>
  );
}
