export type NotificationSeverity = "INFO" | "WARNING" | "CRITICAL" | "SUCCESS";

export type NotificationItem = {
  id: string;
  branch_id: string | null;
  branch_name?: string | null;
  type: string;
  title: string;
  message: string;
  severity: NotificationSeverity;
  target_url?: string | null;
  metadata?: Record<string, unknown> | null;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
};

export type NotificationListResponse = {
  unread_count: number;
  items: NotificationItem[];
  limit: number;
  offset: number;
  total?: number | null;
};
