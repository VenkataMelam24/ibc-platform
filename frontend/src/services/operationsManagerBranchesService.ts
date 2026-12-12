import { listBranchAudits } from "./branchAuditService";
import { getToken } from "./authService";
import { getOperationsManagerBranches } from "./operationsManagerService";
import type { BranchAuditRead } from "../types/branchAudit";
import type { BranchStockLevelsResponse } from "../types/inventory";
import type {
  OperationsManagerBranchAllStaffResponse,
  OperationsManagerBranchCurrentStaffResponse,
  OperationsManagerBranchOverview,
} from "../types/operationsManagerBranches";


const AUDIT_OVERDUE_DAYS = 7;
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";


async function request<T>(path: string): Promise<T> {
  const token = getToken();
  if (!token) {
    throw new Error("No active session");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    const message =
      errorBody?.detail?.message ??
      errorBody?.detail ??
      errorBody?.message ??
      "Unable to load operations manager branch data";
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}


export async function listOperationsManagerBranchOverviews(): Promise<
  OperationsManagerBranchOverview[]
> {
  const [branches, auditsResponse] = await Promise.all([
    getOperationsManagerBranches(),
    listBranchAudits({ limit: 200 }),
  ]);
  const latestAuditByBranch = latestAuditsByBranch(auditsResponse.items);
  const branchOperationalData = await Promise.all(
    branches.map(async (branch) => {
      let attendanceConnected = false;
      let staffOnDutyNow: number | null = null;
      let staffScheduledToday: number | null = null;

      try {
        const currentStaff = await getOperationsManagerBranchCurrentStaff(branch.branch_id);
        attendanceConnected = currentStaff.attendance_connected;
        staffOnDutyNow = currentStaff.summary.signed_in;
        staffScheduledToday = currentStaff.summary.total_scheduled;
      } catch {
        attendanceConnected = false;
      }

      let inventoryConnected = false;
      let inventoryOutOfStockCount: number | null = null;
      let inventoryBelowMinCount: number | null = null;
      let inventoryReorderNeededCount: number | null = null;
      let inventoryAlertsCount: number | null = null;

      try {
        const stockLevels = await request<BranchStockLevelsResponse>(
          `/api/inventory/stock-levels/${branch.branch_id}`,
        );
        const outOfStockCount = stockLevels.summary.out_of_stock_count;
        const belowMinCount =
          stockLevels.summary.critical_count + stockLevels.summary.low_count;
        const reorderNeededCount = stockLevels.summary.suggested_count;

        inventoryConnected = true;
        inventoryOutOfStockCount = outOfStockCount;
        inventoryBelowMinCount = belowMinCount;
        inventoryReorderNeededCount = reorderNeededCount;
        inventoryAlertsCount =
          outOfStockCount + belowMinCount + reorderNeededCount;
      } catch {
        inventoryConnected = false;
      }

      return {
        attendanceConnected,
        inventoryAlertsCount,
        inventoryBelowMinCount,
        inventoryConnected,
        inventoryOutOfStockCount,
        inventoryReorderNeededCount,
        staffOnDutyNow,
        staffScheduledToday,
      };
    }),
  );
  const operationalDataByBranch = new Map(
    branches.map((branch, index) => [branch.branch_id, branchOperationalData[index]]),
  );

  return branches.map((branch) => {
    const operationalData = operationalDataByBranch.get(branch.branch_id);
    const lastAudit = latestAuditByBranch.get(branch.branch_id) ?? null;
    const daysSinceLastAudit = lastAudit
      ? daysSinceDate(lastAudit.audit_date)
      : null;
    const auditOverdue =
      daysSinceLastAudit === null || daysSinceLastAudit > AUDIT_OVERDUE_DAYS;
    const alertFlags: OperationsManagerBranchOverview["alert_flags"] = [];
    const hasNotOpenedAfterGraceAlert = branch.alerts.some((alert) =>
      alert.toLowerCase().includes("not opened after scheduled opening time"),
    );
    if (hasNotOpenedAfterGraceAlert) {
      alertFlags.push("NOT_OPENED_TODAY");
    }
    if (
      branch.alerts.some((alert) => alert.toLowerCase().includes("opened late"))
    ) {
      alertFlags.push("OPENED_LATE");
    }
    if (auditOverdue) {
      alertFlags.push("AUDIT_OVERDUE");
    }

    return {
      ...branch,
      alert_flags: alertFlags,
      attendance_connected: operationalData?.attendanceConnected ?? false,
      audit_overdue: auditOverdue,
      days_since_last_audit: daysSinceLastAudit,
      display_status: displayStatus(branch, hasNotOpenedAfterGraceAlert),
      incidents_connected: false,
      inventory_alerts_count: operationalData?.inventoryAlertsCount ?? null,
      inventory_below_min_count: operationalData?.inventoryBelowMinCount ?? null,
      inventory_connected: operationalData?.inventoryConnected ?? false,
      inventory_out_of_stock_count:
        operationalData?.inventoryOutOfStockCount ?? null,
      inventory_reorder_needed_count:
        operationalData?.inventoryReorderNeededCount ?? null,
      last_audit: lastAudit,
      last_audit_date: lastAudit?.audit_date ?? null,
      last_audit_label: lastAudit?.score_label ?? null,
      last_audit_score: lastAudit?.score_percentage ?? null,
      open_incidents_count: null,
      sales_connected: false,
      staff_on_duty_now: operationalData?.staffOnDutyNow ?? null,
      staff_scheduled_today: operationalData?.staffScheduledToday ?? null,
      today_sales: null,
    };
  });
}


function displayStatus(
  branch: Awaited<ReturnType<typeof getOperationsManagerBranches>>[number],
  hasNotOpenedAfterGraceAlert: boolean,
): OperationsManagerBranchOverview["display_status"] {
  if (branch.current_status !== "NOT_OPENED_TODAY") {
    return branch.current_status;
  }
  if (hasNotOpenedAfterGraceAlert) {
    return "NOT_OPENED_TODAY";
  }
  if (branch.scheduled_open_time) {
    return "SCHEDULED";
  }
  return "SCHEDULE_NOT_CONNECTED";
}


export async function getOperationsManagerBranchOverview(
  branchId: string,
): Promise<OperationsManagerBranchOverview> {
  const branches = await listOperationsManagerBranchOverviews();
  const branch = branches.find((item) => item.branch_id === branchId);
  if (!branch) {
    throw new Error("Branch not found or not assigned to you.");
  }
  return branch;
}


export async function getOperationsManagerBranchAudits(
  branchId: string,
): Promise<BranchAuditRead[]> {
  const response = await listBranchAudits({ branch_id: branchId, limit: 100 });
  return response.items;
}


export function getOperationsManagerBranchAllStaff(
  branchId: string,
): Promise<OperationsManagerBranchAllStaffResponse> {
  return request<OperationsManagerBranchAllStaffResponse>(
    `/api/operations-manager/branches/${branchId}/staff/all`,
  );
}


export function getOperationsManagerBranchCurrentStaff(
  branchId: string,
): Promise<OperationsManagerBranchCurrentStaffResponse> {
  return request<OperationsManagerBranchCurrentStaffResponse>(
    `/api/operations-manager/branches/${branchId}/staff/current`,
  );
}


function latestAuditsByBranch(audits: BranchAuditRead[]) {
  return audits.reduce<Map<string, BranchAuditRead>>((latest, audit) => {
    const current = latest.get(audit.branch_id);
    if (!current || auditSortTime(audit) > auditSortTime(current)) {
      latest.set(audit.branch_id, audit);
    }
    return latest;
  }, new Map<string, BranchAuditRead>());
}


function auditSortTime(audit: BranchAuditRead) {
  return new Date(`${audit.audit_date}T${audit.audit_time}`).getTime();
}


function daysSinceDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.max(
    0,
    Math.floor((today.getTime() - date.getTime()) / (24 * 60 * 60 * 1000)),
  );
}
