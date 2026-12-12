import StakeholderLayout from "../../layouts/StakeholderLayout";
import BranchAuditReportsView from "../shared/BranchAuditReportsView";


export default function StakeholderAuditReportsPage() {
  return (
    <StakeholderLayout
      subtitle="Read-only audit reports for your assigned branch."
      title="Audit Reports"
    >
      <BranchAuditReportsView
        basePath="/stakeholder/audits"
        subtitle="Read-only audit reports for your assigned branch."
        title="Audit Reports"
      />
    </StakeholderLayout>
  );
}
