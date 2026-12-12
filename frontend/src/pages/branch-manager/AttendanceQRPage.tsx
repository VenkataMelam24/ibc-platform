import { Download, Printer, QrCode, RefreshCw } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";

import { useBranchManager } from "../../layouts/BranchManagerLayout";
import {
  getBranchAttendanceQR,
  regenerateBranchAttendanceQR,
} from "../../services/staffAttendanceService";
import type { BranchAttendanceQR } from "../../types/staffAttendance";


export default function AttendanceQRPage() {
  const { selectedBranch, selectedBranchId } = useBranchManager();
  const [qr, setQr] = useState<BranchAttendanceQR | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const qrRef = useRef<SVGSVGElement | null>(null);

  async function loadQR() {
    if (!selectedBranchId) return;
    setIsLoading(true);
    setError("");
    try {
      setQr(await getBranchAttendanceQR(selectedBranchId));
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load branch attendance QR.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadQR();
  }, [selectedBranchId]);

  async function handleRegenerate() {
    if (!selectedBranchId) return;
    if (
      !window.confirm(
        "Regenerate this branch attendance QR? The old QR code will stop working.",
      )
    ) {
      return;
    }
    setIsRegenerating(true);
    setError("");
    setMessage("");
    try {
      setQr(await regenerateBranchAttendanceQR(selectedBranchId));
      setMessage("Attendance QR regenerated. Print and replace the old branch QR.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to regenerate attendance QR.",
      );
    } finally {
      setIsRegenerating(false);
    }
  }

  function handleDownload() {
    if (!qrRef.current || !qr) return;
    const svg = qrRef.current.outerHTML;
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${qr.branch_name.replace(/\s+/g, "-").toLowerCase()}-attendance-qr.svg`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function handlePrint() {
    if (!qrRef.current || !qr) return;
    const printWindow = window.open("", "_blank", "width=720,height=900");
    if (!printWindow) return;
    printWindow.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>${qr.branch_name} Attendance QR</title>
          <style>
            body { margin: 0; font-family: Arial, sans-serif; color: #111827; }
            .sheet { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 32px; }
            .card { width: 420px; border: 1px solid rgba(0,0,0,0.14); border-radius: 22px; padding: 32px; text-align: center; }
            .brand { font-size: 42px; font-weight: 900; color: #C0392B; margin: 0; }
            .branch { font-size: 22px; font-weight: 800; margin: 10px 0 4px; }
            .hint { color: #6B7280; font-size: 14px; margin: 0 0 24px; }
            svg { width: 280px; height: 280px; }
            .footer { margin-top: 24px; font-size: 13px; color: #374151; font-weight: 700; }
          </style>
        </head>
        <body>
          <main class="sheet">
            <section class="card">
              <p class="brand">IBC</p>
              <p class="branch">${qr.branch_name}</p>
              <p class="hint">Scan to sign in/out</p>
              ${qrRef.current.outerHTML}
              <p class="footer">Scheduled staff and Branch Managers only</p>
            </section>
          </main>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    window.setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 250);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
            Attendance
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-gray-900">
            QR Attendance
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            Staff scheduled for this branch can scan this QR to sign in/out.
          </p>
        </div>
        <button
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-sm font-black text-[#C0392B] transition hover:bg-red-50 disabled:opacity-60"
          disabled={!selectedBranchId || isRegenerating}
          type="button"
          onClick={handleRegenerate}
        >
          <RefreshCw size={16} />
          {isRegenerating ? "Regenerating..." : "Regenerate QR"}
        </button>
      </header>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}
      {message ? (
        <div className="rounded-2xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-4 py-3 text-sm font-bold text-[#166534]">
          {message}
        </div>
      ) : null}

      <section className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
        {isLoading ? (
          <div className="h-96 animate-pulse rounded-3xl bg-gray-100" />
        ) : qr ? (
          <div className="grid gap-8 lg:grid-cols-[420px_1fr]">
            <div className="rounded-3xl border border-gray-200 bg-[#F8F9FA] p-8 text-center">
              <p className="text-5xl font-black text-[#C0392B]">IBC</p>
              <h2 className="mt-4 text-2xl font-black text-gray-900">
                {qr.branch_name}
              </h2>
              <p className="mt-1 text-sm font-semibold text-gray-500">
                Scan to sign in/out
              </p>
              <div className="mt-6 inline-flex rounded-3xl border border-gray-200 bg-white p-5">
                <QRCodeSVG ref={qrRef} value={qr.scan_url} size={260} level="M" />
              </div>
              <p className="mt-5 break-all text-xs font-semibold text-gray-500">
                {qr.scan_url}
              </p>
            </div>

            <div className="flex flex-col justify-center">
              <QrCode className="text-[#C0392B]" size={34} />
              <h3 className="mt-4 text-xl font-black text-gray-900">
                Branch attendance QR
              </h3>
              <p className="mt-3 max-w-xl text-sm leading-6 text-gray-600">
                Print this QR and place it at the branch. Only users scheduled in the
                published roster for this branch today can sign in/out.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white transition hover:bg-[#A93226]"
                  type="button"
                  onClick={handlePrint}
                >
                  <Printer size={16} />
                  Print QR
                </button>
                <button
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-black text-gray-700 transition hover:bg-gray-50"
                  type="button"
                  onClick={handleDownload}
                >
                  <Download size={16} />
                  Download SVG
                </button>
              </div>
              <dl className="mt-8 grid gap-3 text-sm sm:grid-cols-2">
                <Info label="Branch" value={selectedBranch?.branch_name ?? qr.branch_name} />
                <Info label="Enabled" value={qr.enabled ? "Yes" : "No"} />
                <Info label="Generated" value={formatDate(qr.generated_at)} />
                <Info label="Rotated" value={formatDate(qr.rotated_at)} />
              </dl>
            </div>
          </div>
        ) : (
          <div className="rounded-3xl border border-dashed border-gray-300 p-8 text-center text-sm font-bold text-gray-500">
            Select a branch to load its attendance QR.
          </div>
        )}
      </section>
    </div>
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


function formatDate(value?: string | null) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(new Date(value));
}
