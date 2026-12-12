import StakeholderLayout from "../../layouts/StakeholderLayout";
import { useAuth } from "../../services/AuthContext";


export default function StakeholderDashboard() {
  const { user } = useAuth();

  return (
    <StakeholderLayout
      subtitle="Read-only branch visibility and compliance activity."
      title="Stakeholder Dashboard"
    >
      <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-bold uppercase tracking-[0.16em] text-[#C0392B]">
          IBC Stakeholder
        </p>
        <h1 className="mt-3 text-2xl font-extrabold text-gray-950">
          Dashboard coming soon
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-500">
          Stakeholder reporting is being prepared. Audit reports and audit logs are
          available from the navigation above.
        </p>
        <div className="mt-6 rounded-lg border border-gray-200 bg-gray-50 px-4 py-4">
          <p className="text-sm font-bold text-gray-950">
            {user?.full_name ?? "Signed-in user"}
          </p>
          <p className="mt-1 break-words text-sm text-gray-500">
            {user?.email ?? "No email available"}
          </p>
        </div>
      </section>
    </StakeholderLayout>
  );
}
