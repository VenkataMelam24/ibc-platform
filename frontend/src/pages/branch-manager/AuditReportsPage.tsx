import BranchAuditReportsView from "../shared/BranchAuditReportsView";


export default function BranchManagerAuditReportsPage() {
  return (
    <BranchAuditReportsView
      basePath="/branch-manager/audits"
      subtitle="View submitted audit reports for your assigned branch."
      title="Audit Reports"
    />
  );
}
