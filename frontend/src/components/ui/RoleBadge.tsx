import type { UserRole } from "../../types/auth";
import { getRoleDisplayName } from "../../utils/roleDisplay";


const roleStyles: Record<UserRole, string> = {
  SUPER_ADMIN: "bg-[#C0392B] text-[color:#F5ECD7] ring-[#7F1D1D]/30",
  IBC_ADMIN: "bg-[#C0392B] text-[#E8B96A] ring-[#E8B96A]/30",
  BRANCH_MANAGER: "bg-blue-50 text-blue-700 ring-blue-200",
  OPERATIONS_MANAGER: "bg-purple-50 text-purple-700 ring-purple-200",
  STAKEHOLDER: "bg-amber-50 text-amber-700 ring-amber-200",
  STAFF: "bg-gray-100 text-gray-700 ring-gray-200",
};


export default function RoleBadge({ role }: { role: UserRole }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${roleStyles[role]}`}
    >
      {getRoleDisplayName(role)}
    </span>
  );
}
