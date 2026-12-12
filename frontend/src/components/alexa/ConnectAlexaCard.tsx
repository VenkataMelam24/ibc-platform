import { Mic, Unlink } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import {
  type AlexaDevice,
  listMyAlexaDevices,
  pairAlexaDevice,
  unlinkAlexaDevice,
} from "../../services/alexaService";

/** Pair an Alexa (e.g. the kitchen Echo) with this user: Alexa reads out a code, you type it here. */
export default function ConnectAlexaCard() {
  const [devices, setDevices] = useState<AlexaDevice[]>([]);
  const [code, setCode] = useState("");
  const [name, setName] = useState("Kitchen Alexa");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setDevices(await listMyAlexaDevices());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load Alexa devices.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handlePair(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const device = await pairAlexaDevice(code, name);
      setNotice(`${device.name ?? "Alexa"} is connected. Say "Alexa, open i. b. c. kitchen".`);
      setCode("");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not connect Alexa.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlink(device: AlexaDevice) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await unlinkAlexaDevice(device.id);
      setNotice(`${device.name ?? "Alexa"} is disconnected.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not disconnect Alexa.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <Mic className="text-[#C0392B]" size={20} />
        <h2 className="text-lg font-black text-gray-900">Connect Alexa</h2>
      </div>
      <p className="mt-1 text-sm text-gray-600">
        Say <span className="font-semibold">"Alexa, open i. b. c. kitchen"</span>. Alexa reads out a
        6-digit code. Enter it here and that Alexa works as you.
      </p>

      <form className="mt-4 grid gap-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end" onSubmit={handlePair}>
        <label className="text-sm font-semibold text-gray-700">
          Code
          <input
            autoComplete="one-time-code"
            className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-lg font-black tracking-[0.3em] focus:border-[#C0392B] focus:outline-none"
            inputMode="numeric"
            maxLength={6}
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
        </label>
        <label className="text-sm font-semibold text-gray-700">
          Name
          <input
            className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 focus:border-[#C0392B] focus:outline-none"
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button
          className="h-11 rounded-xl bg-[#C0392B] px-4 text-sm font-bold text-white transition hover:bg-[#A93226] disabled:cursor-not-allowed disabled:opacity-50"
          disabled={busy || code.length !== 6}
          type="submit"
        >
          Connect
        </button>
      </form>

      {error ? <p className="mt-3 text-sm font-semibold text-red-600" role="alert">{error}</p> : null}
      {notice ? <p className="mt-3 text-sm font-semibold text-[#166534]">{notice}</p> : null}

      {devices.length > 0 ? (
        <ul className="mt-4 divide-y divide-gray-100 rounded-2xl border border-gray-100">
          {devices.map((device) => (
            <li className="flex items-center justify-between gap-3 px-4 py-3" key={device.id}>
              <div className="min-w-0">
                <p className="truncate font-semibold text-gray-900">{device.name ?? "Alexa"}</p>
                <p className="text-xs text-gray-500">
                  {device.last_used_at
                    ? `Last used ${new Date(device.last_used_at).toLocaleString()}`
                    : "Not used yet"}
                </p>
              </div>
              <button
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-semibold text-gray-700 transition hover:border-red-300 hover:text-red-700 disabled:opacity-50"
                disabled={busy}
                type="button"
                onClick={() => void handleUnlink(device)}
              >
                <Unlink size={14} />
                Disconnect
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
