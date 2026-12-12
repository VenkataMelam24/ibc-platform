from datetime import date, time
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.user import UserRole, UserStatus


class BranchOpeningHourBase(BaseModel):
    day_of_week: int = Field(ge=1, le=7)
    is_closed: bool = False
    opening_time: time | None = None
    closing_time: time | None = None


class BranchOpeningHourCreate(BranchOpeningHourBase):
    pass


class BranchOpeningHourUpdate(BranchOpeningHourBase):
    pass


class BranchOpeningHourRead(BranchOpeningHourBase):
    id: UUID

    model_config = ConfigDict(from_attributes=True)


class BranchBase(BaseModel):
    name: str
    code: str
    address: str | None = None
    city: str = "Berlin"
    country: str = "Germany"
    timezone: str = "Europe/Berlin"
    phone: str | None = None
    email: EmailStr | None = None
    google_maps_url: str | None = None
    opening_date: date | None = None
    monthly_rent: Decimal | None = None
    monthly_fixed_cost_estimate: Decimal | None = None
    branch_type: str = "IBC_OPERATED"
    internal_notes: str | None = None


class BranchCreate(BranchBase):
    opening_hours: list[BranchOpeningHourCreate] | None = None


class BranchUpdate(BaseModel):
    name: str | None = None
    code: str | None = None
    address: str | None = None
    city: str | None = None
    country: str | None = None
    timezone: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    google_maps_url: str | None = None
    opening_date: date | None = None
    monthly_rent: Decimal | None = None
    monthly_fixed_cost_estimate: Decimal | None = None
    branch_type: str | None = None
    internal_notes: str | None = None
    opening_hours: list[BranchOpeningHourUpdate] | None = None


class BranchListItem(BaseModel):
    id: UUID
    name: str
    code: str
    city: str
    timezone: str
    is_active: bool

    model_config = ConfigDict(from_attributes=True)


class BranchAssignedUserRead(BaseModel):
    id: UUID
    full_name: str
    email: EmailStr
    phone: str | None = None
    status: UserStatus
    role: UserRole
    ownership_percentage: Decimal | None = None


class BranchDetailRead(BranchListItem):
    address: str | None = None
    country: str
    phone: str | None = None
    email: EmailStr | None = None
    google_maps_url: str | None = None
    opening_date: date | None = None
    monthly_rent: Decimal | None = None
    monthly_fixed_cost_estimate: Decimal | None = None
    branch_type: str
    internal_notes: str | None = None
    opening_hours: list[BranchOpeningHourRead]
    assigned_users: dict[str, list[BranchAssignedUserRead]]
    branch_managers: list[BranchAssignedUserRead]
    operations_managers: list[BranchAssignedUserRead]
    stakeholders: list[BranchAssignedUserRead]
    staff: list[BranchAssignedUserRead]
    staff_count: int


class BranchStatusUpdate(BaseModel):
    is_active: bool
