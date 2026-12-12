from pydantic import BaseModel


class SuperAdminDashboardSummary(BaseModel):
    total_branches: int
    active_branches: int
    inactive_branches: int
    total_users: int
    active_users: int
    invited_users: int
    active_staff: int = 0
    todays_sales: float = 0
    open_incidents: int = 0
