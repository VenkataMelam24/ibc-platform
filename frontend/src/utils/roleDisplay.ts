import type { UserRole } from "../types/auth";


const roleDisplayNames: Record<UserRole, string> = {
  SUPER_ADMIN: "Super User",
  IBC_ADMIN: "Admin",
  OPERATIONS_MANAGER: "Operations Manager",
  BRANCH_MANAGER: "Branch Manager",
  STAFF: "Staff",
  STAKEHOLDER: "Stakeholder",
};


export function getRoleDisplayName(role?: string | null) {
  if (!role) return "";
  if (role in roleDisplayNames) {
    return roleDisplayNames[role as UserRole];
  }
  return role
    .split("_")
    .map((part) => part[0] + part.slice(1).toLowerCase())
    .join(" ");
}


export function getAdminDashboardTitle(role?: string | null) {
  if (role === "SUPER_ADMIN") return "Super User Dashboard";
  if (role === "IBC_ADMIN") return "Admin Dashboard";
  return "Dashboard";
}
