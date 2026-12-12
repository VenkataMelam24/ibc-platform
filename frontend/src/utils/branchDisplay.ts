type BranchCodeSource = {
  branch_code?: string | null;
  branchCode?: string | null;
  code?: string | null;
};


export function getBranchCode(branch?: BranchCodeSource | null) {
  return (
    branch?.branch_code?.trim() ||
    branch?.branchCode?.trim() ||
    branch?.code?.trim() ||
    "Code unavailable"
  );
}
