import hashlib
import secrets
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.mcp_access_token import McpAccessToken
from app.models.user import User, UserRole, UserStatus


TOKEN_PREFIX = "ibc_mcp_"

CLAUDE = "CLAUDE"  # full tools at /mcp
ALEXA = "ALEXA"  # voice tools only at /alexa/mcp
TOKEN_KINDS = (CLAUDE, ALEXA)

# Claude can only be turned on for these roles (super admins always have it). Staff use Alexa.
CLAUDE_ROLES = {UserRole.IBC_ADMIN, UserRole.OPERATIONS_MANAGER, UserRole.BRANCH_MANAGER}


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class McpAccessDisabled(Exception):
    """The user may not use Claude (MCP): a super admin has not turned it on."""


def claude_role_allowed(user: User) -> bool:
    return user.role == UserRole.SUPER_ADMIN or user.role in CLAUDE_ROLES


def mcp_allowed(user: User) -> bool:
    """Claude: super admins always; managers/admins only after a super admin turned it on."""
    return user.role == UserRole.SUPER_ADMIN or (bool(user.mcp_enabled) and user.role in CLAUDE_ROLES)


def _kind_allowed(user: User, kind: str) -> bool:
    if kind == ALEXA:
        return True  # every active user may use Alexa (voice tools only)
    return mcp_allowed(user)


def create_mcp_token(db: Session, user: User, name: str, kind: str = CLAUDE) -> str:
    """Create a token for `user` and return it. It is not stored and cannot be shown again."""
    if kind not in TOKEN_KINDS:
        raise ValueError(f"Unknown token kind {kind!r}")
    if not _kind_allowed(user, kind):
        raise McpAccessDisabled(f"Claude access is off for {user.email}. A super admin must turn it on first.")
    token = TOKEN_PREFIX + secrets.token_urlsafe(32)
    db.add(
        McpAccessToken(
            user_id=user.id,
            name=name,
            token_hash=_hash(token),
            token_prefix=token[: len(TOKEN_PREFIX) + 4],
            kind=kind,
        )
    )
    db.commit()
    return token


def resolve_mcp_token(db: Session, token: str, kind: str = CLAUDE) -> User | None:
    """Return the active user a token of this kind belongs to, or None (unknown, revoked, wrong
    kind, or Claude access turned off)."""
    if not token.startswith(TOKEN_PREFIX):
        return None
    row = db.scalar(
        select(McpAccessToken).where(
            McpAccessToken.token_hash == _hash(token),
            McpAccessToken.revoked_at.is_(None),
            McpAccessToken.kind == kind,
        )
    )
    if row is None:
        return None
    if row.expires_at is not None and row.expires_at <= datetime.now(UTC):
        return None
    user = db.get(User, row.user_id)
    if user is None or not user.is_active or user.status != UserStatus.ACTIVE or not _kind_allowed(user, kind):
        return None
    row.last_used_at = datetime.now(UTC)
    db.commit()
    return user


def revoke_mcp_tokens(db: Session, user: User, name: str | None = None) -> int:
    query = select(McpAccessToken).where(
        McpAccessToken.user_id == user.id,
        McpAccessToken.revoked_at.is_(None),
    )
    if name is not None:
        query = query.where(McpAccessToken.name == name)
    rows = list(db.scalars(query))
    now = datetime.now(UTC)
    for row in rows:
        row.revoked_at = now
    db.commit()
    return len(rows)
