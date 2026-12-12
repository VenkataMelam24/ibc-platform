type Status =
  | "ACTIVE"
  | "INACTIVE"
  | "INVITED"
  | "OPEN"
  | "CLOSED"
  | "NOT_OPENED_TODAY"
  | "COMPLETE"
  | "PARTIAL"
  | "MISSING";


const statusStyles: Record<Status, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  INACTIVE: "bg-gray-100 text-gray-600 ring-gray-200",
  INVITED: "bg-amber-50 text-amber-700 ring-amber-200",
  OPEN: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  CLOSED: "bg-gray-100 text-gray-700 ring-gray-200",
  NOT_OPENED_TODAY: "bg-red-50 text-red-700 ring-red-200",
  COMPLETE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  PARTIAL: "bg-amber-50 text-amber-700 ring-amber-200",
  MISSING: "bg-red-50 text-red-700 ring-red-200",
};


const statusLabels: Record<Status, string> = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
  INVITED: "Invited",
  OPEN: "Open",
  CLOSED: "Closed",
  NOT_OPENED_TODAY: "Not opened",
  COMPLETE: "Complete",
  PARTIAL: "Partial",
  MISSING: "Missing",
};


export default function StatusBadge({ status }: { status: Status }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${statusStyles[status]}`}
    >
      {statusLabels[status]}
    </span>
  );
}
