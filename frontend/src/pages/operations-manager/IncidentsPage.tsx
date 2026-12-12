import { AlertTriangle } from "lucide-react";
import { useEffect, useState } from "react";

import NotConnectedCard from "../../components/ui/NotConnectedCard";
import { getOperationsManagerBranches } from "../../services/operationsManagerService";
import type { OperationsManagerBranch } from "../../types/operationsManager";


export default function IncidentsPage() {
  const [branches, setBranches] = useState<OperationsManagerBranch[]>([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  async function loadBranches() {
    setIsLoading(true);
    setError("");
    try {
      setBranches(await getOperationsManagerBranches());
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load assigned branches.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadBranches();
  }, []);

  if (isLoading) {
    return (
      <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-6 text-[#F5ECD7]/55">
        Loading assigned branches…
      </section>
    );
  }

  if (error) {
    return (
      <section className="rounded-2xl border border-[#C0392B]/35 bg-[#1A1010] p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-[#F5ECD7]">
              Unable to load incidents page
            </h1>
            <p className="mt-2 text-sm text-[#F5ECD7]/55">{error}</p>
          </div>
          <button
            className="rounded-xl bg-[#C0392B] px-4 py-2 text-sm font-bold text-white hover:bg-[#A93226]"
            type="button"
            onClick={loadBranches}
          >
            Retry
          </button>
        </div>
      </section>
    );
  }

  if (branches.length === 0) {
    return (
      <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-8 text-center">
        <AlertTriangle className="mx-auto text-[#E8B96A]" size={34} />
        <h1 className="mt-4 text-xl font-bold text-[#F5ECD7]">
          No branches assigned yet.
        </h1>
        <p className="mt-2 text-sm text-[#F5ECD7]/55">
          Please contact IBC Admin.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-white/[0.07] bg-[#1A1010] p-5 shadow-lg shadow-black/10 sm:p-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#E8B96A]/25 bg-[#E8B96A]/10 px-3 py-1 text-xs font-bold text-[#E8B96A]">
          <AlertTriangle size={14} />
          Live module not connected
        </div>
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#F5ECD7]">
          Incidents
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[#F5ECD7]/55">
          Monitor operational issues across your assigned branches.
        </p>
      </section>

      <NotConnectedCard
        icon={AlertTriangle}
        title="Incident reporting is not connected yet."
        description="Once the incident module is built, live incidents from your assigned branches will appear here."
      />
    </div>
  );
}
