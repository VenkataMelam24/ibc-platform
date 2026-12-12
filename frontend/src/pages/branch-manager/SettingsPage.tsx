import { ChevronRight, QrCode, Settings } from "lucide-react";
import { Link } from "react-router-dom";


export default function BranchManagerSettingsPage() {
  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
          Branch Manager
        </p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-gray-900">
          Settings
        </h1>
        <p className="mt-2 text-sm text-gray-500">
          Manage branch tools and attendance settings.
        </p>
      </header>

      <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-gray-100 text-gray-700">
            <Settings size={20} />
          </span>
          <div>
            <h2 className="text-lg font-black text-gray-900">Attendance</h2>
            <p className="text-sm font-semibold text-gray-500">
              Branch QR code management and attendance controls.
            </p>
          </div>
        </div>

        <Link
          className="flex items-center justify-between rounded-2xl border border-gray-200 bg-[#F8F9FA] p-4 transition hover:border-[#C0392B]/25 hover:bg-white"
          to="/branch-manager/settings/qr-attendance"
        >
          <span className="flex min-w-0 items-center gap-4">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#2980B9]/10 text-[#2980B9]">
              <QrCode size={21} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-black text-gray-900">
                QR Attendance
              </span>
              <span className="mt-1 block text-sm font-semibold text-gray-500">
                Manage and print the branch QR code for attendance sign-in/out.
              </span>
            </span>
          </span>
          <ChevronRight className="shrink-0 text-gray-400" size={18} />
        </Link>
      </section>
    </div>
  );
}
