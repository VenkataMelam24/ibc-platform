import { Check, Copy, Sparkles, Unlink } from "lucide-react";
import { useEffect, useState } from "react";

import {
  type ConnectedApp,
  type ConnectorInfo,
  disconnectApp,
  getConnectorInfo,
  listConnectedApps,
} from "../../services/claudeConnectorService";

/** Add IBC to claude.ai or Claude Desktop as a custom connector, and see or remove the apps
 * that can act as you. Hidden for roles that cannot have Claude (staff, stakeholders). */
export default function ConnectClaudeCard() {
  const [info, setInfo] = useState<ConnectorInfo | null>(null);
  const [apps, setApps] = useState<ConnectedApp[]>([]);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const connector = await getConnectorInfo();
      setInfo(connector);
      if (connector.available) setApps(await listConnectedApps());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load Claude settings.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (!info?.available && !error) return null;

  async function copyUrl() {
    if (!info) return;
    try {
      await navigator.clipboard.writeText(info.mcp_url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy. Select the address and copy it yourself.");
    }
  }

  async function handleDisconnect(app: ConnectedApp) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await disconnectApp(app.client_id);
      setNotice(`${app.name} is disconnected. It can no longer act as you.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not disconnect.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <Sparkles className="text-[#C0392B]" size={20} aria-hidden />
        <h2 className="text-lg font-black text-gray-900">Connect Claude</h2>
      </div>

      {info && !info.allowed ? (
        <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Claude access is off for your account. A Super Admin can turn it on in Users.
        </p>
      ) : info ? (
        <>
          <p className="mt-1 text-sm text-gray-600">
            Use IBC from claude.ai or Claude Desktop: check stock, fill your branch cart and more, as you.
          </p>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-gray-700">
            <li>In Claude, open <span className="font-semibold">Settings, then Connectors</span>, and choose <span className="font-semibold">Add custom connector</span>.</li>
            <li>Name it <span className="font-semibold">IBC</span> and paste this address:</li>
          </ol>
          <div className="mt-2 flex gap-2">
            <input
              aria-label="IBC connector address"
              className="h-11 min-w-0 flex-1 rounded-xl border border-gray-200 bg-gray-50 px-3 font-mono text-sm text-gray-900"
              readOnly
              value={info.mcp_url}
              onFocus={(event) => event.currentTarget.select()}
            />
            <button
              className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
              type="button"
              onClick={() => void copyUrl()}
            >
              {copied ? <Check size={16} className="text-[#166534]" /> : <Copy size={16} />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-gray-700" start={3}>
            <li>Choose <span className="font-semibold">Connect</span>, sign in to IBC and press <span className="font-semibold">Allow</span>.</li>
          </ol>
        </>
      ) : null}

      {error ? <p className="mt-3 text-sm font-semibold text-red-600" role="alert">{error}</p> : null}
      {notice ? <p className="mt-3 text-sm font-semibold text-[#166534]">{notice}</p> : null}

      {apps.length > 0 ? (
        <>
          <h3 className="mt-4 text-sm font-bold text-gray-700">Connected</h3>
          <ul className="mt-2 divide-y divide-gray-100 rounded-2xl border border-gray-100">
            {apps.map((app) => (
              <li className="flex items-center justify-between gap-3 px-4 py-3" key={app.client_id}>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-gray-900">{app.name}</p>
                  <p className="text-xs text-gray-500">
                    Connected {new Date(app.connected_at).toLocaleDateString()}
                    {app.last_used_at ? ` · last used ${new Date(app.last_used_at).toLocaleString()}` : ""}
                  </p>
                </div>
                <button
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-semibold text-gray-700 transition hover:border-red-300 hover:text-red-700 disabled:opacity-50"
                  disabled={busy}
                  type="button"
                  onClick={() => void handleDisconnect(app)}
                >
                  <Unlink size={14} />
                  Disconnect
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
