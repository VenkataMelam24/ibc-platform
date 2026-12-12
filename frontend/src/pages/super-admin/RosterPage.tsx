import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import { SharedRosterPage } from "../operations-manager/RosterPage";


export default function SuperAdminRosterPage() {
  return (
    <SuperAdminLayout
      contentClassName="min-h-[calc(100vh-73px)] bg-gray-50 px-4 py-5 sm:px-6 lg:px-8 lg:py-8"
      subtitle="Manage and review staff schedules across branches."
      title="Roster"
    >
      <style>
        {"@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap');"}
      </style>
      <div style={{ fontFamily: "'DM Sans', Inter, ui-sans-serif, system-ui, sans-serif" }}>
        <SharedRosterPage />
      </div>
    </SuperAdminLayout>
  );
}
