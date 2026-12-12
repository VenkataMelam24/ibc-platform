import type { UserRole } from "../types/auth";


export const roleDashboardPath: Record<UserRole, string> = {
  SUPER_ADMIN: "/super-admin",
  IBC_ADMIN: "/super-admin",
  OPERATIONS_MANAGER: "/operations-manager",
  BRANCH_MANAGER: "/branch-manager",
  STAKEHOLDER: "/stakeholder",
  STAFF: "/staff",
};


export function getDashboardPath(role: UserRole): string {
  return roleDashboardPath[role];
}
