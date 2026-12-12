from uuid import UUID

from pydantic import BaseModel, Field

from app.models.user import UserRole, UserStatus


class StaffProfileRead(BaseModel):
    id: UUID
    full_name: str
    email: str
    phone: str | None = None
    profile_image_url: str | None = None
    address: str | None = None
    role: UserRole
    status: UserStatus
    branch_id: UUID | None = None
    branch_name: str | None = None
    branch_code: str | None = None
    employment_type: str | None = None
    trained_area: str | None = None
    bank_name: str | None = None
    account_holder_name: str | None = None
    account_number: str | None = None
    sort_code: str | None = None
    iban: str | None = None


class StaffProfileUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=1)
    phone: str | None = None
    address: str | None = None


class StaffBankDetailsUpdateRequest(BaseModel):
    bank_name: str | None = None
    account_holder_name: str | None = None
    account_number: str | None = None
    sort_code: str | None = None
    iban: str | None = None
