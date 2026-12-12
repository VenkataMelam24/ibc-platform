import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

import CoverRequestsPanel from "../../components/roster/CoverRequestsPanel";
import { useBranchManager } from "../../layouts/BranchManagerLayout";


export default function CoverRequestsPage() {
  const { assignedBranches } = useBranchManager();
  return (
    <div className="space-y-5">
      <header>
        <Link
          className="mb-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-black text-gray-700 transition hover:border-[#C0392B]/25 hover:text-[#C0392B]"
          to="/branch-manager/requests"
        >
          <ArrowLeft size={16} />
          Back to Requests
        </Link>
        <p className="text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
          Roster
        </p>
        <h1 className="mt-2 text-3xl font-black text-gray-900">Cover Requests</h1>
        <p className="mt-2 text-sm font-semibold text-gray-500">
          Review cross-branch cover approvals and track requests from your branch.
        </p>
      </header>
      <CoverRequestsPanel
        assignedBranchIds={assignedBranches.map((branch) => branch.branch_id)}
        mode="branch-manager"
      />
    </div>
  );
}
