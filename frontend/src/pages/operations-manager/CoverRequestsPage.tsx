import { useEffect, useState } from "react";

import CoverRequestsPanel from "../../components/roster/CoverRequestsPanel";
import { getOperationsManagerBranches } from "../../services/operationsManagerService";


export default function OperationsManagerCoverRequestsPage() {
  const [assignedBranchIds, setAssignedBranchIds] = useState<string[]>([]);

  useEffect(() => {
    let isMounted = true;
    async function loadBranches() {
      try {
        const branches = await getOperationsManagerBranches();
        if (isMounted) {
          setAssignedBranchIds(branches.map((branch) => branch.branch_id));
        }
      } catch {
        if (isMounted) setAssignedBranchIds([]);
      }
    }
    void loadBranches();
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div className="space-y-5">
      <header>
        <p className="text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
          Roster
        </p>
        <h1 className="mt-2 text-3xl font-black text-gray-900">Cover Requests</h1>
        <p className="mt-2 text-sm font-semibold text-gray-500">
          View cross-branch roster cover requests for assigned branches.
        </p>
      </header>
      <div className="rounded-2xl border border-[#E8B96A]/35 bg-[#E8B96A]/10 px-4 py-3 text-sm font-bold text-[#8A5A12]">
        Operations Manager is notified for visibility after a cross-branch cover is
        approved. Approval is handled by the requested staff member and their home
        Branch Manager.
      </div>
      <CoverRequestsPanel assignedBranchIds={assignedBranchIds} mode="operations" />
    </div>
  );
}
