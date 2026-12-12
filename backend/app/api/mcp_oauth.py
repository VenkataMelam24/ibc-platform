"""Web-app side of the Claude connector sign-in: the consent page and the connected-apps list.

The OAuth endpoints themselves (/authorize, /token, /register, /revoke, metadata) come from the
MCP SDK and are added in app/main.py; see app/services/mcp_oauth_service.py for the flow.
"""

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models.audit_log import AuditLog
from app.models.user import User
from app.services import mcp_oauth_service as oauth
from app.services.mcp_token_service import claude_role_allowed, mcp_allowed

router = APIRouter(prefix="/api/oauth", tags=["claude-connector"])


class ConsentInfo(BaseModel):
    client_name: str
    redirect_host: str
    user_email: str
    user_name: str
    allowed: bool
    expires_at: datetime


class ConsentDecision(BaseModel):
    approve: bool


class ConsentResult(BaseModel):
    redirect_url: str


class ConnectedApp(BaseModel):
    client_id: str
    name: str
    connected_at: datetime
    last_used_at: datetime | None


class ConnectorInfo(BaseModel):
    mcp_url: str
    available: bool  # the role can have Claude at all (not staff or stakeholders)
    allowed: bool  # Claude access is on for this user


def _audit(db: Session, user: User, action: str, details: dict) -> None:
    db.add(
        AuditLog(
            actor_user_id=user.id,
            action=action,
            entity_type="mcp_oauth",
            entity_id=None,
            metadata_json={"source": "app", **details},
        )
    )
    db.commit()


@router.get("/connector", response_model=ConnectorInfo)
def connector_info(current_user: User = Depends(get_current_user)) -> ConnectorInfo:
    return ConnectorInfo(
        mcp_url=oauth.resource_url(),
        available=claude_role_allowed(current_user),
        allowed=mcp_allowed(current_user),
    )


@router.get("/consent/{authorization_id}", response_model=ConsentInfo)
def get_consent(
    authorization_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ConsentInfo:
    try:
        return ConsentInfo(**oauth.describe_authorization(db, current_user, authorization_id))
    except oauth.ConsentError as exc:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail=str(exc)) from None


@router.post("/consent/{authorization_id}", response_model=ConsentResult)
def decide_consent(
    authorization_id: UUID,
    payload: ConsentDecision,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ConsentResult:
    try:
        info = oauth.describe_authorization(db, current_user, authorization_id)
        url = oauth.decide_authorization(db, current_user, authorization_id, payload.approve)
    except oauth.ConsentError as exc:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail=str(exc)) from None
    granted = payload.approve and info["allowed"]
    _audit(
        db,
        current_user,
        "mcp.oauth.allow" if granted else "mcp.oauth.deny",
        {"client": info["client_name"], "redirect_host": info["redirect_host"]},
    )
    return ConsentResult(redirect_url=url)


@router.get("/connections", response_model=list[ConnectedApp])
def list_connections(
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
) -> list[ConnectedApp]:
    return [ConnectedApp(**entry) for entry in oauth.list_connections(db, current_user)]


@router.delete("/connections/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
def disconnect(
    client_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
) -> None:
    if oauth.disconnect(db, current_user, client_id) == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="That app is not connected.")
    _audit(db, current_user, "mcp.oauth.disconnect", {"client_id": client_id})
