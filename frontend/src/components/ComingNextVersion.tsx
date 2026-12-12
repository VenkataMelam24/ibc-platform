import { Lock } from "lucide-react";
import { Link } from "react-router-dom";

/** Shown in place of pages that belong to warehouse mode or barcode stock (next version). */
export default function ComingNextVersion({
  title = "Coming in the next version",
  message = "Warehouse mode and barcode scanning are switched off in this release. Stock is tracked by quantity with voice (Alexa) and the Stock Log.",
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-[#E8B96A]/50 bg-white p-8 text-center shadow-sm">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E8B96A]/15">
        <Lock className="h-5 w-5 text-[#A9741E]" />
      </div>
      <p className="mt-4 text-xs font-extrabold uppercase tracking-[0.16em] text-[#A9741E]">Next version</p>
      <h2 className="mt-1 text-xl font-extrabold text-gray-950">{title}</h2>
      <p className="mt-2 text-sm font-semibold text-gray-600">{message}</p>
      <Link className="btn btn-primary mt-5 inline-flex" to="/super-admin">
        Back to dashboard
      </Link>
    </div>
  );
}
