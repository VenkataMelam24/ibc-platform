import StockLogView from "../../components/stock/StockLogView";
import { useBranchManager } from "../../layouts/BranchManagerLayout";

export default function StockLogPage() {
  const { isLoadingBranches, selectedBranch, selectedBranchId, stockMode } = useBranchManager();
  return (
    <StockLogView
      branchId={selectedBranchId}
      isReady={!isLoadingBranches}
      locationName={selectedBranch?.branch_name}
      locationType="BRANCH"
      stockMode={stockMode}
    />
  );
}
