from pydantic import BaseModel, EmailStr

from app.schemas.user import UserRead


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserRead


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ForgotPasswordResponse(BaseModel):
    message: str
    reset_token: str | None = None
    otp: str | None = None
    reset_link: str | None = None


class VerifyResetOtpRequest(BaseModel):
    email: EmailStr
    otp: str


class VerifyResetOtpResponse(BaseModel):
    reset_allowed: bool
    message: str


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    otp: str
    new_password: str
    confirm_password: str


class ResetPasswordResponse(BaseModel):
    message: str
