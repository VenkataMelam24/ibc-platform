import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class McpAccessToken(Base):
    """A long-lived token that lets an MCP client (Claude, the Alexa agent) act as one user.

    Only a SHA-256 hash of the token is stored; the token itself is shown once when created.
    """

    __tablename__ = "mcp_access_tokens"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    # CLAUDE: full tools at /mcp (managers/admins a super admin allowed).
    # ALEXA: voice tools only at /alexa/mcp (every active user).
    kind: Mapped[str] = mapped_column(String(20), nullable=False, default="CLAUDE", server_default="CLAUDE")
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    token_prefix: Mapped[str] = mapped_column(String(16), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Tokens from the OAuth sign-in (claude.ai, Claude Desktop) expire and come with a refresh
    # token; tokens made with scripts/create_mcp_token.py have none of these.
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    oauth_client_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("mcp_oauth_clients.client_id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    refresh_token_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True, index=True)
    refresh_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    scopes: Mapped[str | None] = mapped_column(String(200), nullable=True)
    resource: Mapped[str | None] = mapped_column(Text, nullable=True)

    user = relationship("User")
