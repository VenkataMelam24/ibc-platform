import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useAuth } from "../services/AuthContext";


export default function PlaceholderRoleDashboard({
  title,
}: {
  title: string;
}) {
  const navigate = useNavigate();
  const { logout, user } = useAuth();
  const [hasLoggedOut, setHasLoggedOut] = useState(false);

  function handleLogout() {
    logout();
    setHasLoggedOut(true);
    navigate("/login", { replace: true });
  }

  return (
    <main className="light-platform flex min-h-screen items-center justify-center bg-gray-50 px-4 py-10 text-gray-900">
      <section className="w-full max-w-lg rounded-lg border border-gray-200 bg-white p-6 text-center shadow-2xl shadow-gray-900/10 sm:p-8">
        <div className="mb-8">
          <p className="text-5xl font-semibold tracking-normal text-amber-300">IBC</p>
          <p className="mt-3 text-lg font-medium text-neutral-100">
            Indian Biryani Company
          </p>
          <p className="mt-1 text-sm uppercase tracking-[0.28em] text-amber-100/70">
            Berlin
          </p>
        </div>

        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-3 text-sm leading-6 text-neutral-300">
          This dashboard is coming soon.
        </p>

        <div className="mt-6 rounded-md border border-neutral-800 bg-neutral-950 px-4 py-4 text-left">
          <p className="text-sm font-semibold text-neutral-100">
            {user?.full_name ?? "Signed-in user"}
          </p>
          <p className="mt-1 break-words text-sm text-neutral-400">
            {user?.email ?? "No email available"}
          </p>
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <button
            className="h-11 rounded-md bg-amber-300 px-4 text-sm font-semibold text-neutral-950 transition hover:bg-amber-200"
            type="button"
            onClick={handleLogout}
          >
            Logout
          </button>
          {hasLoggedOut ? (
            <Link
              className="inline-flex h-11 items-center justify-center rounded-md border border-neutral-700 px-4 text-sm font-semibold text-neutral-200 transition hover:bg-neutral-800"
              to="/login"
            >
              Go to Login
            </Link>
          ) : null}
        </div>
      </section>
    </main>
  );
}
