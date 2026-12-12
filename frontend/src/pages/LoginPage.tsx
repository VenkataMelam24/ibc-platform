import { Eye, EyeOff } from "lucide-react";
import { FormEvent, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";

import { getDashboardPath } from "../routes/roleRoutes";
import { useAuth } from "../services/AuthContext";

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isAuthenticated, isLoading, login, user } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const nextPath = safeNextPath(searchParams.get("next"));

  if (!isLoading && isAuthenticated && user) {
    return <Navigate to={nextPath ?? getDashboardPath(user.role)} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const loggedInUser = await login(email, password);
      navigate(nextPath ?? getDashboardPath(loggedInUser.role), { replace: true });
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to sign in. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8F4EC] px-4">
      <div className="w-full max-w-[420px]">
        {/* Logo */}
        <div className="mb-8 text-center">
          <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-[#6B1E2E]">
            <span className="text-2xl font-black tracking-tight text-[#E8A820]">IBC</span>
          </div>
          <p className="mt-3 text-sm font-semibold text-gray-500">IBC Internal Operations App</p>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
            <form className="space-y-5" onSubmit={handleSubmit}>
              <label className="block">
                <span className="mb-2 block text-sm font-bold text-gray-700">
                  Email
                </span>
                <input
                  className="h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-base text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#E8B96A] focus:ring-2 focus:ring-[#E8B96A]/25"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  placeholder="you@ibc.com"
                  required
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-bold text-gray-700">
                  Password
                </span>
                <div className="relative">
                  <input
                    autoComplete="current-password"
                    className="h-12 w-full rounded-xl border border-gray-200 bg-white px-4 pr-12 text-base text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#E8B96A] focus:ring-2 focus:ring-[#E8B96A]/25"
                    name="password"
                    required
                    type={isPasswordVisible ? "text" : "password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <button
                    aria-label={
                      isPasswordVisible ? "Hide password" : "Show password"
                    }
                    className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#6B7280] transition hover:bg-gray-100 hover:text-[#C0392B]"
                    type="button"
                    onClick={() => setIsPasswordVisible((current) => !current)}
                  >
                    {isPasswordVisible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>

              <div className="flex justify-end">
                <Link
                  className="text-sm font-bold text-[#C0392B] transition hover:text-[#A93226]"
                  to="/forgot-password"
                >
                  Forgot password?
                </Link>
              </div>

              {error ? (
                <div
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700"
                  role="alert"
                >
                  {error}
                </div>
              ) : null}

              <button
                className="h-12 w-full rounded-xl bg-[#C0392B] px-4 text-base font-extrabold text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Signing in..." : "Login"}
              </button>
            </form>
        </div>
      </div>
    </main>
  );
}


function safeNextPath(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return null;
  }
  return value;
}
