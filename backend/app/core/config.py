from functools import lru_cache
import json
from pathlib import Path
from typing import Annotated

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    APP_NAME: str = "IBC Version 1 API"
    APP_ENV: str = "development"
    APP_TIMEZONE: str = "Europe/Berlin"
    ATTENDANCE_SIGN_IN_EARLY_MINUTES: int = 15
    ATTENDANCE_SIGN_OUT_EARLY_MINUTES: int = 5
    AVAILABILITY_REMINDERS_ENABLED: bool = True
    AVAILABILITY_REMINDER_CHECK_INTERVAL_SECONDS: int = 300
    AVAILABILITY_REMINDER_MORNING_HOUR: int = 9
    AVAILABILITY_REMINDER_MORNING_MINUTE: int = 0
    AVAILABILITY_REMINDER_EVENING_HOUR: int = 18
    AVAILABILITY_REMINDER_EVENING_MINUTE: int = 0
    DATABASE_URL: str = "postgresql+psycopg://postgres:postgres@localhost:5432/ibc_version_1"
    SECRET_KEY: str = "change-this-secret"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    FRONTEND_BASE_URL: str = "http://localhost:5173"
    UPLOADS_DIR: Path = BACKEND_DIR / "uploads"
    # Built React app (frontend/dist). When set, the API also serves the web app from the same
    # host (used on Azure). Left empty locally, where Vite serves the frontend.
    FRONTEND_DIST_DIR: Path | None = None
    OCR_PROVIDER: str = "paddleocr"
    OCR_SPACE_API_KEY: str = ""
    OCR_SPACE_API_URL: str = "https://api.ocr.space/parse/image"
    MINDEE_API_KEY: str = ""
    MINDEE_API_URL: str = "https://api-v2.mindee.net/v2/products/extraction/enqueue"
    MINDEE_MODEL_ID: str = ""
    AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT: str = ""
    AZURE_DOCUMENT_INTELLIGENCE_KEY: str = ""
    AZURE_DOCUMENT_INTELLIGENCE_MODEL: str = "prebuilt-invoice"
    AZURE_DOCUMENT_INTELLIGENCE_API_VERSION: str = "2023-07-31"
    CORS_ORIGINS: Annotated[list[str], NoDecode] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5175",
        "http://192.168.1.3:5173",
        "http://192.168.1.3:5174",
    ]
    CORS_ORIGIN_REGEX: str | None = r"^http://(localhost|127\.0\.0\.1|192\.168\.1\.3):(5173|5174|5175)$"
    # Quantity (voice / Alexa) stock mode is the mode this release ships with.
    QUANTITY_STOCK_MODE_ENABLED: bool = True
    # Warehouse mode and barcode stock come in the next version. While these are False nobody
    # can turn them on (the API refuses); the code stays in place for later.
    # Recon: a count that differs from the expected stock by this much (or more) alerts the manager.
    RECON_ALERT_PERCENT: int = 30
    # An item not counted for this many days is "count due".
    RECON_COUNT_DUE_DAYS: int = 7
    WAREHOUSE_MODE_AVAILABLE: bool = False
    BARCODE_MODE_AVAILABLE: bool = False
    # Alexa skill (POST /alexa/skill). Alexa is the ears and mouth, Claude the brain, our tools the hands.
    ALEXA_SKILL_ID: str = ""  # amzn1.ask.skill...; requests from any other skill are refused
    ALEXA_VERIFY_SIGNATURE: bool = True  # only turn off for local tests, never when public
    ANTHROPIC_API_KEY: str = ""  # set in .env; never in code
    # Email (invites, password reset). Gmail: smtp.gmail.com:587 with an app password. Set the
    # username and password in .env / the host's settings, never in code.
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""  # empty: SMTP_USERNAME
    SMTP_FROM_NAME: str = "IBC - Indian Biryani Company"
    ALEXA_MODEL: str = "claude-opus-5-5"
    ALEXA_EFFORT: str = "low"  # Alexa waits ~8 s for an answer, so keep thinking short
    # Invoice reading: Claude reads the photo or PDF and returns the fields (German or English,
    # any layout). OCR_PROVIDER is the fallback when Claude is not set up or fails.
    INVOICE_EXTRACTION: str = "claude"  # "claude" or "ocr" (OCR_PROVIDER only)
    INVOICE_MODEL: str = "claude-haiku-5-5"
    INVOICE_EFFORT: str = "low"
    # Host header values the MCP endpoint (/mcp) accepts. Add the public host when deployed,
    # e.g. MCP_ALLOWED_HOSTS=ibc-api-xyz.a.run.app
    MCP_ALLOWED_HOSTS: Annotated[list[str], NoDecode] = [
        "127.0.0.1:*",
        "localhost:*",
        "[::1]:*",
    ]
    # Public base URL of this API, used for the OAuth sign-in that claude.ai and Claude Desktop
    # connectors need (issuer, /authorize, /token, and the /mcp resource). Empty: FRONTEND_BASE_URL
    # when the API also serves the web app (Azure), else http://localhost:8000.
    MCP_PUBLIC_URL: str = ""
    # How long an OAuth access token lasts; the client refreshes it with its refresh token.
    MCP_OAUTH_ACCESS_TOKEN_MINUTES: int = 60
    MCP_OAUTH_REFRESH_TOKEN_DAYS: int = 30

    @property
    def mcp_public_base_url(self) -> str:
        if self.MCP_PUBLIC_URL:
            return self.MCP_PUBLIC_URL.rstrip("/")
        if self.FRONTEND_DIST_DIR is not None:
            return self.FRONTEND_BASE_URL.rstrip("/")
        return "http://localhost:8000"

    @field_validator("CORS_ORIGINS", "MCP_ALLOWED_HOSTS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip()
            if stripped.startswith("["):
                try:
                    parsed = json.loads(stripped)
                except json.JSONDecodeError:
                    parsed = None
                if isinstance(parsed, list):
                    return [str(origin).strip() for origin in parsed if str(origin).strip()]
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
