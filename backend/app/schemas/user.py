from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.user import UserRole, UserStatus


class UserBase(BaseModel):
    full_name: str
    email: EmailStr
    phone: str | None = None


class UserCreate(UserBase):
    password: str
    role: UserRole


class SuperAdminCreate(UserBase):
    password: str
    role: UserRole = UserRole.SUPER_ADMIN


class UserRead(UserBase):
    id: UUID
    role: UserRole
    status: UserStatus
    is_active: bool
    profile_image_url: str | None = None
    # Claude / Alexa (MCP): on for super admins always, for others when a super admin allows it.
    mcp_access: bool = False

    model_config = ConfigDict(from_attributes=True)


class UserBranchAssignmentInput(BaseModel):
    branch_id: UUID
    ownership_percentage: Decimal | None = Field(default=None, ge=0, le=100)
    is_primary: bool = False


class UserAssignedBranchRead(BaseModel):
    branch_id: UUID
    branch_name: str
    branch_code: str
    ownership_percentage: Decimal | None = None
    is_primary: bool


class UserListItem(UserRead):
    assigned_branches: list[UserAssignedBranchRead] = Field(default_factory=list)


class UserDetailRead(UserListItem):
    invited_by_user_id: UUID | None = None
    invite_expires_at: datetime | None = None
    invite_accepted_at: datetime | None = None
    last_login_at: datetime | None = None


class UserCreateInvite(UserBase):
    role: UserRole
    branch_assignments: list[UserBranchAssignmentInput] = Field(default_factory=list)


class UserUpdate(BaseModel):
    full_name: str | None = None
    phone: str | None = None
    role: UserRole | None = None
    branch_assignments: list[UserBranchAssignmentInput] | None = None


class UserStatusUpdate(BaseModel):
    status: UserStatus


class UserMcpAccessUpdate(BaseModel):
    enabled: bool


class UserInviteResponse(BaseModel):
    user: UserDetailRead
    # Only when the email could not be sent, so the admin can pass them on; once emailed, the
    # link and code go to the new user only.
    invite_link: str | None = None
    otp: str | None = None
    invite_expires_at: datetime
    email_sent: bool = False  # the invite was emailed to the user


class UserInviteVerifyRequest(BaseModel):
    email: EmailStr | None = None
    token: str | None = None
    otp: str


class UserInviteVerifyResponse(BaseModel):
    password_setup_allowed: bool
    email: EmailStr
    full_name: str


class UserSetPasswordRequest(UserInviteVerifyRequest):
    password: str = Field(min_length=8)
    confirm_password: str = Field(min_length=8)


class MyProfileBranchRead(BaseModel):
    branch_id: UUID
    branch_name: str
    branch_code: str
    is_primary: bool = False


class MyProfileRead(BaseModel):
    id: UUID
    full_name: str
    email: EmailStr
    phone: str | None = None
    role: UserRole
    status: UserStatus
    is_active: bool
    profile_image_url: str | None = None
    address: str | None = None
    employment_type: str | None = None
    trained_area: str | None = None
    trained_areas: list[str] = Field(default_factory=list)
    branch_id: UUID | None = None
    branch_name: str | None = None
    branch_code: str | None = None
    assigned_branches: list[MyProfileBranchRead] = Field(default_factory=list)
    last_login_at: datetime | None = None
    joined_at: datetime | None = None


class MyProfileUpdate(BaseModel):
    full_name: str | None = None
    phone: str | None = None
    address: str | None = None


class UserRoleAssignmentRequest(BaseModel):
    role: UserRole
    branch_ids: list[UUID] = Field(default_factory=list)
    primary_branch_id: UUID | None = None
    effective_from: date | None = None
    reason: str | None = None
