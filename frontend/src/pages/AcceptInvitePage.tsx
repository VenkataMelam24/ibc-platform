import { FormEvent, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import {
  setInvitePassword,
  verifyInvite,
} from "../services/userService";
import PasswordInput from "../components/PasswordInput";
import type { InviteVerifyResponse } from "../types/user";


export default function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const inviteToken = useMemo(() => searchParams.get("token"), [searchParams]);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [verifiedInvite, setVerifiedInvite] = useState<InviteVerifyResponse | null>(
    null,
  );
  const [error, setError] = useState("");
  const [isComplete, setIsComplete] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsLoading(true);
    try {
      setVerifiedInvite(
        await verifyInvite({
          email: email.trim() || null,
          token: inviteToken,
          otp: otp.trim(),
        }),
      );
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to verify invite.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsLoading(true);
    try {
      await setInvitePassword({
        email: verifiedInvite?.email ?? (email.trim() || null),
        token: inviteToken,
        otp: otp.trim(),
        password,
        confirm_password: confirmPassword,
      });
      setIsComplete(true);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to set password.",
      );
    } finally {
      setIsLoading(false);
    }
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

        {isComplete ? (
          <div className="text-center">
            <h1 className="text-2xl font-semibold">Password set successfully</h1>
            <p className="mt-3 text-sm leading-6 text-neutral-300">
              Your IBC account is active. You can now sign in with your email and
              password.
            </p>
            <Link
              className="mt-6 inline-flex h-11 items-center justify-center rounded-md bg-amber-300 px-4 text-sm font-semibold text-neutral-950 hover:bg-amber-200"
              to="/login"
            >
              Go to Login
            </Link>
          </div>
        ) : verifiedInvite ? (
          <form className="space-y-5" onSubmit={handleSetPassword}>
            <div>
              <h1 className="text-xl font-semibold">Set your password</h1>
              <p className="mt-2 text-sm text-neutral-300">
                Invite verified for {verifiedInvite.full_name}.
              </p>
            </div>

            <PasswordInput
              autoComplete="new-password"
              label="New Password"
              minLength={8}
              name="new-password"
              required
              value={password}
              onChange={setPassword}
            />
            <PasswordInput
              autoComplete="new-password"
              label="Confirm Password"
              minLength={8}
              name="confirm-password"
              required
              value={confirmPassword}
              onChange={setConfirmPassword}
            />

            <ErrorMessage error={error} />
            <button
              className="h-12 w-full rounded-md bg-amber-300 px-4 text-base font-semibold text-neutral-950 transition hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isLoading}
              type="submit"
            >
              {isLoading ? "Saving..." : "Set Password"}
            </button>
          </form>
        ) : (
          <form className="space-y-5" onSubmit={handleVerify}>
            <div>
              <h1 className="text-xl font-semibold">Accept invite</h1>
              <p className="mt-2 text-sm text-neutral-300">
                Enter your email and OTP to verify your account invitation.
              </p>
            </div>

            <InviteInput
              label="Email"
              type="email"
              value={email}
              onChange={setEmail}
            />
            <InviteInput label="OTP" value={otp} onChange={setOtp} />
            <ErrorMessage error={error} />
            <button
              className="h-12 w-full rounded-md bg-amber-300 px-4 text-base font-semibold text-neutral-950 transition hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isLoading}
              type="submit"
            >
              {isLoading ? "Verifying..." : "Verify Invite"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}


function InviteInput({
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


function ErrorMessage({ error }: { error: string }) {
  return (
    <div className="min-h-6 text-sm text-red-300" role="alert">
      {error}
    </div>
  );
}
