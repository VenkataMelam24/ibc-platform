"""OAuth 2.1 sign-in for /mcp, so claude.ai and Claude Desktop can add IBC as a custom connector.

The MCP SDK provides the OAuth endpoints (/authorize, /token, /register, /revoke and the
metadata); this module is the storage behind them (`IbcOAuthProvider`) plus the consent step.

Flow:
1. The client registers itself at /register (no access is granted by that).
2. /authorize stores the request and sends the browser to the web app's consent page
   (/oauth/consent?request=<id>), where the user signs in to IBC if needed.
3. The user presses Allow: `approve_authorization` checks that Claude access is on for them,
   creates a one-time code and returns the client's redirect URL with it.
4. The client trades the code (with its PKCE verifier) at /token for an access token and a
   refresh token. The access token is an ordinary IBC Claude token (`mcp_access_tokens`, kind
   CLAUDE), so /mcp, roles, branches, audit logging and the Claude access switch all work
   exactly as for tokens made with scripts/create_mcp_token.py.
"""

from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlparse
from uuid import UUID

import anyio
from mcp.server.auth.provider import (
    AccessToken,
    AuthorizationCode,
    AuthorizationParams,
    AuthorizeError,
    RefreshToken,
    RegistrationError,
    TokenError,
    construct_redirect_uri,
)
from mcp.server.auth.settings import ClientRegistrationOptions, RevocationOptions
from mcp.shared.auth import OAuthClientInformationFull, OAuthToken
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.mcp_access_token import McpAccessToken
from app.models.mcp_oauth import McpOAuthAuthorization, McpOAuthClient
from app.models.user import User, UserStatus
from app.services.mcp_token_service import CLAUDE, TOKEN_PREFIX, mcp_allowed, resolve_mcp_token

SCOPE = "ibc"
REFRESH_PREFIX = "ibc_mcp_rt_"
AUTHORIZATION_TTL = timedelta(minutes=10)  # sign in and press Allow within this time
CODE_TTL = timedelta(minutes=5)  # the client trades the code right away

REGISTRATION_OPTIONS = ClientRegistrationOptions(enabled=True, valid_scopes=[SCOPE], default_scopes=[SCOPE])
REVOCATION_OPTIONS = RevocationOptions(enabled=True)


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _now() -> datetime:
    return datetime.now(UTC)


def resource_url() -> str:
    return f"{settings.mcp_public_base_url}/mcp"


def consent_url(authorization_id: UUID) -> str:
    return f"{settings.FRONTEND_BASE_URL.rstrip('/')}/oauth/consent?request={authorization_id}"


class ConsentError(Exception):
    """The consent request is unknown, expired or already decided."""


# ---------------------------------------------------------------------------
# storage (sync, run in a worker thread by the provider)


def _get_client(db: Session, client_id: str) -> OAuthClientInformationFull | None:
    row = db.get(McpOAuthClient, client_id)
    return OAuthClientInformationFull.model_validate(row.client_info) if row else None


def _register_client(db: Session, client_info: OAuthClientInformationFull) -> None:
    if not client_info.client_id:
        raise RegistrationError("invalid_client_metadata", "client_id missing")
    for uri in client_info.redirect_uris or []:
        if uri.scheme not in ("https", "http") or (uri.scheme == "http" and uri.host not in ("localhost", "127.0.0.1")):
            raise RegistrationError("invalid_redirect_uri", "Redirect URIs must use https (or http on localhost).")
    db.add(
        McpOAuthClient(
            client_id=client_info.client_id,
            client_name=(client_info.client_name or "")[:200] or None,
            client_info=client_info.model_dump(mode="json", exclude_none=True),
        )
    )
    db.commit()


def _start_authorization(db: Session, client: OAuthClientInformationFull, params: AuthorizationParams) -> str:
    # Housekeeping: sign-in attempts older than a day are of no use to anyone.
    db.execute(delete(McpOAuthAuthorization).where(McpOAuthAuthorization.created_at < _now() - timedelta(days=1)))
    row = McpOAuthAuthorization(
        client_id=client.client_id,
        redirect_uri=str(params.redirect_uri),
        redirect_uri_provided_explicitly=params.redirect_uri_provided_explicitly,
        code_challenge=params.code_challenge,
        scopes=params.scopes or [SCOPE],
        state=params.state,
        resource=params.resource,
        expires_at=_now() + AUTHORIZATION_TTL,
    )
    db.add(row)
    db.commit()
    return consent_url(row.id)


def _load_code(db: Session, client: OAuthClientInformationFull, code: str) -> AuthorizationCode | None:
    row = db.scalar(
        select(McpOAuthAuthorization).where(
            McpOAuthAuthorization.code_hash == _hash(code),
            McpOAuthAuthorization.client_id == client.client_id,
            McpOAuthAuthorization.used_at.is_(None),
            McpOAuthAuthorization.user_id.is_not(None),
        )
    )
    if row is None or row.decided_at is None:
        return None
    return AuthorizationCode(
        code=code,
        scopes=list(row.scopes or [SCOPE]),
        expires_at=(row.decided_at + CODE_TTL).timestamp(),
        client_id=row.client_id,
        code_challenge=row.code_challenge,
        redirect_uri=row.redirect_uri,
        redirect_uri_provided_explicitly=row.redirect_uri_provided_explicitly,
        resource=row.resource,
        subject=str(row.user_id),
    )


def _client_name(db: Session, client_id: str) -> str:
    row = db.get(McpOAuthClient, client_id)
    return (row.client_name if row and row.client_name else "Claude")[:100]


def _issue_tokens(
    db: Session, user: User, client_id: str, scopes: list[str], resource: str | None
) -> OAuthToken:
    access = TOKEN_PREFIX + secrets.token_urlsafe(32)
    refresh = REFRESH_PREFIX + secrets.token_urlsafe(32)
    now = _now()
    access_ttl = timedelta(minutes=settings.MCP_OAUTH_ACCESS_TOKEN_MINUTES)
    db.add(
        McpAccessToken(
            user_id=user.id,
            name=_client_name(db, client_id),
            token_hash=_hash(access),
            token_prefix=access[: len(TOKEN_PREFIX) + 4],
            kind=CLAUDE,
            expires_at=now + access_ttl,
            oauth_client_id=client_id,
            refresh_token_hash=_hash(refresh),
            refresh_expires_at=now + timedelta(days=settings.MCP_OAUTH_REFRESH_TOKEN_DAYS),
            scopes=" ".join(scopes),
            resource=resource,
        )
    )
    return OAuthToken(
        access_token=access,
        token_type="Bearer",
        expires_in=int(access_ttl.total_seconds()),
        refresh_token=refresh,
        scope=" ".join(scopes),
    )


def _active_user(db: Session, user_id: UUID | str | None) -> User | None:
    user = db.get(User, UUID(str(user_id))) if user_id else None
    if user is None or not user.is_active or user.status != UserStatus.ACTIVE or not mcp_allowed(user):
        return None
    return user


def _exchange_code(db: Session, client: OAuthClientInformationFull, code: AuthorizationCode) -> OAuthToken:
    row = db.scalar(
        select(McpOAuthAuthorization)
        .where(McpOAuthAuthorization.code_hash == _hash(code.code), McpOAuthAuthorization.used_at.is_(None))
        .with_for_update()
    )
    if row is None or row.client_id != client.client_id:
        raise TokenError("invalid_grant", "authorization code is invalid or was already used")
    row.used_at = _now()
    user = _active_user(db, row.user_id)
    if user is None:
        db.commit()
        raise TokenError("invalid_grant", "Claude access is off for this user")
    token = _issue_tokens(db, user, client.client_id, code.scopes, code.resource)
    db.commit()
    return token


def _token_row_by_refresh(db: Session, client_id: str, refresh: str) -> McpAccessToken | None:
    if not refresh.startswith(REFRESH_PREFIX):
        return None
    return db.scalar(
        select(McpAccessToken).where(
            McpAccessToken.refresh_token_hash == _hash(refresh),
            McpAccessToken.oauth_client_id == client_id,
            McpAccessToken.revoked_at.is_(None),
        )
    )


def _load_refresh(db: Session, client: OAuthClientInformationFull, refresh: str) -> RefreshToken | None:
    row = _token_row_by_refresh(db, client.client_id, refresh)
    if row is None:
        return None
    return RefreshToken(
        token=refresh,
        client_id=client.client_id,
        scopes=(row.scopes or SCOPE).split(),
        expires_at=int(row.refresh_expires_at.timestamp()) if row.refresh_expires_at else None,
        resource=row.resource,
        subject=str(row.user_id),
    )


def _exchange_refresh(
    db: Session, client: OAuthClientInformationFull, refresh: RefreshToken, scopes: list[str]
) -> OAuthToken:
    row = _token_row_by_refresh(db, client.client_id, refresh.token)
    if row is None:
        raise TokenError("invalid_grant", "refresh token is invalid")
    row.revoked_at = _now()  # rotate: the old access and refresh token stop working
    user = _active_user(db, row.user_id)
    if user is None:
        db.commit()
        raise TokenError("invalid_grant", "Claude access is off for this user")
    token = _issue_tokens(db, user, client.client_id, scopes or refresh.scopes, refresh.resource)
    db.commit()
    return token


def _load_access(db: Session, token: str) -> AccessToken | None:
    user = resolve_mcp_token(db, token, CLAUDE)
    if user is None:
        return None
    row = db.scalar(select(McpAccessToken).where(McpAccessToken.token_hash == _hash(token)))
    return AccessToken(
        token=token,
        client_id=row.oauth_client_id or "ibc-script",
        scopes=(row.scopes or SCOPE).split(),
        expires_at=int(row.expires_at.timestamp()) if row.expires_at else None,
        resource=row.resource,
        subject=str(user.id),
    )


def _revoke(db: Session, token: AccessToken | RefreshToken) -> None:
    if isinstance(token, RefreshToken):
        row = db.scalar(select(McpAccessToken).where(McpAccessToken.refresh_token_hash == _hash(token.token)))
    else:
        row = db.scalar(select(McpAccessToken).where(McpAccessToken.token_hash == _hash(token.token)))
    if row is not None and row.revoked_at is None:
        row.revoked_at = _now()
        db.commit()


class IbcOAuthProvider:
    """OAuthAuthorizationServerProvider for the MCP SDK's auth routes, backed by our database."""

    @staticmethod
    async def _run(fn, *args):
        def work():
            with SessionLocal() as db:
                return fn(db, *args)

        return await anyio.to_thread.run_sync(work)

    async def get_client(self, client_id: str) -> OAuthClientInformationFull | None:
        return await self._run(_get_client, client_id)

    async def register_client(self, client_info: OAuthClientInformationFull) -> None:
        await self._run(_register_client, client_info)

    async def authorize(self, client: OAuthClientInformationFull, params: AuthorizationParams) -> str:
        if params.resource and params.resource.rstrip("/") != resource_url():
            raise AuthorizeError("invalid_request", "This server only issues tokens for its /mcp endpoint.")
        return await self._run(_start_authorization, client, params)

    async def load_authorization_code(
        self, client: OAuthClientInformationFull, authorization_code: str
    ) -> AuthorizationCode | None:
        return await self._run(_load_code, client, authorization_code)

    async def exchange_authorization_code(
        self, client: OAuthClientInformationFull, authorization_code: AuthorizationCode
    ) -> OAuthToken:
        return await self._run(_exchange_code, client, authorization_code)

    async def load_refresh_token(self, client: OAuthClientInformationFull, refresh_token: str) -> RefreshToken | None:
        return await self._run(_load_refresh, client, refresh_token)

    async def exchange_refresh_token(
        self, client: OAuthClientInformationFull, refresh_token: RefreshToken, scopes: list[str]
    ) -> OAuthToken:
        return await self._run(_exchange_refresh, client, refresh_token, scopes)

    async def load_access_token(self, token: str) -> AccessToken | None:
        return await self._run(_load_access, token)

    async def revoke_token(self, token: AccessToken | RefreshToken) -> None:
        await self._run(_revoke, token)


# ---------------------------------------------------------------------------
# consent page API (called by the signed-in web app)


def _pending(db: Session, authorization_id: UUID) -> McpOAuthAuthorization:
    row = db.get(McpOAuthAuthorization, authorization_id)
    if row is None or row.decided_at is not None or row.expires_at <= _now():
        raise ConsentError("This sign-in link has expired. Start again from Claude.")
    return row


def describe_authorization(db: Session, user: User, authorization_id: UUID) -> dict[str, Any]:
    row = _pending(db, authorization_id)
    client = db.get(McpOAuthClient, row.client_id)
    return {
        "client_name": client.client_name if client and client.client_name else "An app",
        "redirect_host": urlparse(row.redirect_uri).netloc,
        "user_email": user.email,
        "user_name": user.full_name,
        "allowed": mcp_allowed(user),
        "expires_at": row.expires_at,
    }


def decide_authorization(db: Session, user: User, authorization_id: UUID, approve: bool) -> str:
    """Record the user's answer and return the URL to send the browser to (the client's
    redirect URI with a code, or with error=access_denied)."""
    row = _pending(db, authorization_id)
    row.decided_at = _now()
    if not approve or not mcp_allowed(user):
        db.commit()
        description = "The user denied access." if not approve else "Claude access is off for this user."
        return construct_redirect_uri(
            row.redirect_uri, error="access_denied", error_description=description, state=row.state
        )
    code = secrets.token_urlsafe(32)
    row.user_id = user.id
    row.code_hash = _hash(code)
    db.commit()
    return construct_redirect_uri(row.redirect_uri, code=code, state=row.state)


# ---------------------------------------------------------------------------
# connected apps (Profile page)


def list_connections(db: Session, user: User) -> list[dict[str, Any]]:
    """Apps the user signed in to with OAuth that can still act as them (one entry per app)."""
    now = _now()
    rows = db.scalars(
        select(McpAccessToken)
        .where(
            McpAccessToken.user_id == user.id,
            McpAccessToken.oauth_client_id.is_not(None),
            McpAccessToken.revoked_at.is_(None),
            McpAccessToken.refresh_expires_at > now,
        )
        .order_by(McpAccessToken.created_at.desc())
    )
    apps: dict[str, dict[str, Any]] = {}
    for row in rows:
        entry = apps.setdefault(
            row.oauth_client_id,
            {"client_id": row.oauth_client_id, "name": row.name, "connected_at": row.created_at, "last_used_at": None},
        )
        entry["connected_at"] = min(entry["connected_at"], row.created_at)
        if row.last_used_at and (entry["last_used_at"] is None or row.last_used_at > entry["last_used_at"]):
            entry["last_used_at"] = row.last_used_at
    return list(apps.values())


def disconnect(db: Session, user: User, client_id: str) -> int:
    rows = list(
        db.scalars(
            select(McpAccessToken).where(
                McpAccessToken.user_id == user.id,
                McpAccessToken.oauth_client_id == client_id,
                McpAccessToken.revoked_at.is_(None),
            )
        )
    )
    now = _now()
    for row in rows:
        row.revoked_at = now
    db.commit()
    return len(rows)


__all__ = [
    "ConsentError",
    "IbcOAuthProvider",
    "REGISTRATION_OPTIONS",
    "REVOCATION_OPTIONS",
    "SCOPE",
    "decide_authorization",
    "describe_authorization",
    "disconnect",
    "list_connections",
    "resource_url",
]
