export type OperationsHistoryStatus = "GOOD" | "WARNING" | "PROBLEM" | "NO_DATA";

export type OperationsHistoryBranch = {
  id: string;
  name: string;
  code?: string | null;
};

export type OperationsHistoryCalendarDay = {
  date: string;
  status: OperationsHistoryStatus;
  store_opened: boolean;
  open_time?: string | null;
  close_time?: string | null;
  total_sales?: number | null;
  staff_scheduled: number;
  staff_attended: number;
  incidents_count: number;
  has_note: boolean;
};

export type OperationsHistoryCalendarResponse = {
  branch: OperationsHistoryBranch;
  year: number;
  month: number;
  days: OperationsHistoryCalendarDay[];
};

export type OperationsHistoryStoreSummary = {
  opened: boolean;
  open_time?: string | null;
  close_time?: string | null;
  opened_by?: string | null;
  closed_by?: string | null;
  total_hours?: number | null;
};

export type OperationsHistoryAttendanceSummary = {
  scheduled: number;
  attended: number;
  on_time: number;
  late: number;
  absent: number;
  unscheduled_attended: number;
};

export type OperationsHistoryAttendanceRow = {
  staff_id: string;
  name: string;
  profile_image_url?: string | null;
  role: string;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  sign_in_time?: string | null;
  sign_out_time?: string | null;
  hours_worked?: number | null;
  status: "ON_TIME" | "LATE" | "ABSENT" | "NO_SHOW" | "UNSCHEDULED" | string;
};

export type OperationsHistorySalesSummary = {
  total_sales?: number | null;
  online_sales?: number | null;
  dine_in_sales?: number | null;
  previous_week_same_day_sales?: number | null;
  change_percentage?: number | null;
  connected: boolean;
};

export type OperationsHistoryInventoryOrderRow = {
  id: string;
  order_number: string;
  status: string;
  submitted_at?: string | null;
  submitted_by?: string | null;
  total_po_value?: number | null;
  items_count: number;
};

export type OperationsHistoryInventoryDeliveryRow = {
  id: string;
  order_id: string;
  order_number: string;
  status: string;
  completed_at?: string | null;
  completed_by?: string | null;
  units_received?: number | null;
};

export type OperationsHistoryIncidentRow = {
  id: string;
  title: string;
  severity?: string | null;
  status?: string | null;
  reported_at?: string | null;
};

export type OperationsHistoryRosterVsActualRow = {
  staff_name: string;
  was_scheduled: boolean;
  actually_attended: boolean;
};

export type OperationsHistoryNote = {
  id: string;
  branch_id: string;
  date: string;
  note: string;
  updated_at: string;
  updated_by?: string | null;
};

export type OperationsHistoryDayResponse = {
  branch: OperationsHistoryBranch;
  date: string;
  status: OperationsHistoryStatus;
  store: OperationsHistoryStoreSummary;
  attendance_summary: OperationsHistoryAttendanceSummary;
  attendance: OperationsHistoryAttendanceRow[];
  sales: OperationsHistorySalesSummary;
  inventory_orders: OperationsHistoryInventoryOrderRow[];
  inventory_deliveries: OperationsHistoryInventoryDeliveryRow[];
  incidents: OperationsHistoryIncidentRow[];
  roster_vs_actual: OperationsHistoryRosterVsActualRow[];
  note?: OperationsHistoryNote | null;
};

export type OperationsHistoryNoteUpsert = {
  date: string;
  note: string;
};
