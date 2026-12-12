from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.branch import Branch
from app.models.user import User, UserRole, UserStatus
from app.schemas.dashboard import SuperAdminDashboardSummary


def get_super_admin_summary(db: Session) -> SuperAdminDashboardSummary:
    total_branches = db.scalar(select(func.count()).select_from(Branch)) or 0
    active_branches = (
        db.scalar(
            select(func.count())
            .select_from(Branch)
            .where(Branch.is_active.is_(True)),
        )
        or 0
    )
    inactive_branches = (
        db.scalar(
            select(func.count())
            .select_from(Branch)
            .where(Branch.is_active.is_(False)),
        )
        or 0
    )
    total_users = db.scalar(select(func.count()).select_from(User)) or 0
    active_users = (
        db.scalar(
            select(func.count())
            .select_from(User)
            .where(User.status == UserStatus.ACTIVE, User.is_active.is_(True)),
        )
        or 0
    )
    invited_users = (
        db.scalar(
            select(func.count())
            .select_from(User)
            .where(User.status == UserStatus.INVITED),
        )
        or 0
    )
    active_staff = (
        db.scalar(
            select(func.count())
            .select_from(User)
            .where(
                User.role == UserRole.STAFF,
                User.status == UserStatus.ACTIVE,
                User.is_active.is_(True),
            ),
        )
        or 0
    )

    return SuperAdminDashboardSummary(
        total_branches=total_branches,
        active_branches=active_branches,
        inactive_branches=inactive_branches,
        total_users=total_users,
        active_users=active_users,
        invited_users=invited_users,
        active_staff=active_staff,
        todays_sales=0,
        open_incidents=0,
    )
