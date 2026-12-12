import { Check, ShieldCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";

import { useAuth } from "../services/AuthContext";
import { type ConsentInfo, decideConsent, getConsent } from "../services/claudeConnectorService";

/** Claude (claude.ai / Claude Desktop) asks to use IBC as the signed-in user. */
export default function OAuthConsentPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, isLoading, logout, user } = useAuth();
  const requestId = searchParams.get("request") ?? "";
  const [info, setInfo] = useState<ConsentInfo | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !requestId) return;
    getConsent(requestId)
      .then(setInfo)
      .catch((caught) => setError(caught instanceof Error ? caught.message : "This sign-in link does not work."));
  }, [isAuthenticated, requestId, user?.id]);

  if (isLoading) {
    return <Shell><p className="text-sm text-gray-500">Loading...</p></Shell>;
  }
  if (!isAuthenticated) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }

  async function decide(approve: boolean) {
    setBusy(true);
    setError("");
    try {
      const { redirect_url } = await decideConsent(requestId, approve);
      window.location.assign(redirect_url);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not finish signing in.");
      setBusy(false);
    }
  }

  function switchAccount() {
    logout();
    navigate(`/login?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`, { replace: true });
  }

  if (!requestId || (error && !info)) {
    return (
      <Shell>
        <h1 className="text-xl font-black text-gray-900">This link does not work</h1>
        <p className="mt-2 text-sm text-gray-600">
          {error || "The sign-in link is incomplete."} Go back to Claude and connect IBC again.
        </p>
      </Shell>
    );
  }

  if (!info) {
    return <Shell><p className="text-sm text-gray-500">Loading...</p></Shell>;
  }

  return (
    <Shell>
      <div className="flex items-center gap-2">
        <ShieldCheck className="text-[#6B1E2E]" size={22} aria-hidden />
        <h1 className="text-xl font-black text-gray-900">{info.client_name} wants to use IBC as you</h1>
      </div>
      <p className="mt-2 text-sm text-gray-600">
        After you allow it, you go back to <span className="font-semibold text-gray-900">{info.redirect_host}</span>.
      </p>

      <div className="mt-5 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm">
        <p className="text-gray-500">Signed in as</p>
        <p className="font-semibold text-gray-900">{info.user_name}</p>
        <p className="text-gray-600">{info.user_email}</p>
        <button
          className="mt-1 text-sm font-bold text-[#C0392B] transition hover:text-[#A93226]"
          type="button"
          onClick={switchAccount}
        >
          Not you? Use another account
        </button>
      </div>

      {info.allowed ? (
        <>
          <h2 className="mt-5 text-sm font-bold text-gray-700">It will be able to</h2>
          <ul className="mt-2 space-y-1.5 text-sm text-gray-700">
            <Item ok>See stock, the roster and store status for your branches</Item>
            <Item ok>Add, change and remove items in your branch order cart</Item>
            <Item ok>Record stock used, wasted, delivered and counted</Item>
            <Item>Not submit an order or pay: that always happens in the IBC app</Item>
          </ul>
          <p className="mt-3 text-xs text-gray-500">
            It only sees what your role and branches allow. Every change is in the audit log.
            Disconnect it any time under Profile.
          </p>
        </>
      ) : (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="alert">
          Claude access is off for your account. Ask a Super Admin to turn it on in Users, then
          connect again from Claude.
        </div>
      )}

      {error ? (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">
          {error}
        </p>
      ) : null}

      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button
          className="h-11 rounded-xl border border-gray-200 px-4 text-sm font-bold text-gray-700 transition hover:bg-gray-50 disabled:opacity-60"
          disabled={busy}
          type="button"
          onClick={() => void decide(false)}
        >
          {info.allowed ? "Cancel" : "Back to Claude"}
        </button>
        {info.allowed ? (
          <button
            className="h-11 rounded-xl bg-[#C0392B] px-5 text-sm font-extrabold text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={busy}
            type="button"
            onClick={() => void decide(true)}
          >
            {busy ? "Connecting..." : "Allow"}
          </button>
        ) : null}
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8F4EC] px-4 py-10">
      <div className="w-full max-w-[460px]">
        <div className="mb-6 text-center">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#6B1E2E]">
            <span className="text-xl font-black tracking-tight text-[#E8A820]">IBC</span>
          </div>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">{children}</div>
      </div>
    </main>
  );
}

function Item({ ok = false, children }: { ok?: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? (
        <Check className="mt-0.5 shrink-0 text-[#166534]" size={16} aria-label="Can" />
      ) : (
        <X className="mt-0.5 shrink-0 text-red-600" size={16} aria-label="Cannot" />
      )}
      <span>{children}</span>
    </li>
  );
}
