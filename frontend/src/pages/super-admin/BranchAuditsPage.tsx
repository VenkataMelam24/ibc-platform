import SuperAdminLayout from "../../layouts/SuperAdminLayout";
import BranchAuditReportsView from "../shared/BranchAuditReportsView";


export default function SuperAdminBranchAuditsPage() {
  return (
    <SuperAdminLayout
      title="Audit Reports"
      subtitle="All branch audit reports across IBC."
    >
      <BranchAuditReportsView
        basePath="/super-admin/audits"
        subtitle="View submitted branch audit reports and checklist details."
        title="Audit Reports"
      />
    </SuperAdminLayout>
  );
}
