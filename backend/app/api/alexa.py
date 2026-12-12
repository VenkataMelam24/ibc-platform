"""Alexa: the skill endpoint Amazon calls (/alexa/skill) and the app endpoints to pair a device."""

import json
import logging
from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.db.session import SessionLocal
from app.models.alexa import AlexaConversation, AlexaDevice
from app.models.user import User
from app.services.alexa import brain
from app.services.alexa.devices import (
    device_user,
    get_or_create_device,
    list_my_devices,
    pair_device,
    pairing_code_for,
    unlink_device,
)
from app.services.alexa.verify import AlexaRequestInvalid, verify_alexa_request

log = logging.getLogger(__name__)

skill_router = APIRouter(tags=["alexa"])
router = APIRouter(prefix="/api/alexa", tags=["alexa"])

HELP = (
    "Tell me what you need, like: we took two kilos of chicken, how much rice is there, "
    "start recon, or add onions to the cart."
)


def _say(text: str, end: bool = False, reprompt: str | None = "Anything else?") -> dict:
    response: dict = {"outputSpeech": {"type": "PlainText", "text": text}, "shouldEndSession": end}
    if not end and reprompt:
        response["reprompt"] = {"outputSpeech": {"type": "PlainText", "text": reprompt}}
    return {"version": "1.0", "response": response}


def _spoken_code(code: str) -> str:
    return " ".join(code)


def handle_alexa(payload: dict) -> dict:
    request = payload.get("request", {})
    kind = request.get("type", "")
    if kind == "SessionEndedRequest":
        return {"version": "1.0", "response": {}}
    device_id = payload.get("context", {}).get("System", {}).get("device", {}).get("deviceId")
    session_id = payload.get("session", {}).get("sessionId") or ""
    if not device_id:
        return _say("Sorry, I can't tell which Alexa this is.", end=True)

    with SessionLocal() as db:
        device = get_or_create_device(db, device_id)
        user = device_user(db, device)
        if user is None:
            code = pairing_code_for(db, device)
            db.commit()
            spoken = _spoken_code(code)
            return _say(
                "This Alexa is not connected to IBC yet. In the IBC app, open your profile, "
                f"choose Connect Alexa, and enter this code: {spoken}. Again: {spoken}.",
                end=True,
            )
        device.last_used_at = datetime.now(UTC)

        if kind == "LaunchRequest":
            db.commit()
            first = (user.full_name or "").split(" ")[0]
            return _say(f"Hi {first}. What do you need?", reprompt=HELP)

        if kind != "IntentRequest":
            db.commit()
            return _say("Sorry, I didn't get that.", end=True)

        intent = request.get("intent", {})
        name = intent.get("name", "")
        if name in ("AMAZON.StopIntent", "AMAZON.CancelIntent", "AMAZON.NavigateHomeIntent"):
            db.commit()
            return _say("Okay. Bye.", end=True)
        if name == "AMAZON.HelpIntent":
            db.commit()
            return _say(HELP, reprompt=HELP)
        if name == "AMAZON.FallbackIntent":
            db.commit()
            return _say("Sorry, I didn't catch that. Please say it again.")
        heard = {"AMAZON.YesIntent": "yes", "AMAZON.NoIntent": "no"}.get(name)
        if heard is None:
            heard = (intent.get("slots", {}).get("utterance", {}) or {}).get("value") or ""
        if not heard.strip():
            db.commit()
            return _say("Sorry, I didn't catch that. Please say it again.")

        convo = db.scalar(select(AlexaConversation).where(AlexaConversation.session_id == session_id))
        if convo is None or convo.user_id != user.id:
            if convo is not None:
                db.delete(convo)
                db.flush()
            convo = AlexaConversation(session_id=session_id, device_id=device.id, user_id=user.id, messages=[])
            db.add(convo)
        db.commit()

        try:
            speech, messages = brain.run_turn(user, convo.messages or [], heard)
        except brain.BrainUnavailable:
            return _say("The voice brain is not set up yet. Please ask your admin.", end=True)
        convo.messages = messages
        db.commit()
        return _say(speech)


@skill_router.post("/alexa/skill")
async def alexa_skill(request: Request) -> JSONResponse:
    body = await request.body()
    try:
        payload = json.loads(body)
        verify_alexa_request({k.lower(): v for k, v in request.headers.items()}, body, payload)
    except (ValueError, AlexaRequestInvalid) as exc:
        log.warning("Refused Alexa request: %s", exc)
        return JSONResponse({"detail": "Not a valid Alexa request."}, status_code=400)
    return JSONResponse(await run_in_threadpool(handle_alexa, payload))


class PairRequest(BaseModel):
    code: str = Field(min_length=1, max_length=20)
    name: str | None = Field(default=None, max_length=100)


class AlexaDeviceRead(BaseModel):
    id: UUID
    name: str | None
    linked_at: datetime | None
    last_used_at: datetime | None


def _read(device: AlexaDevice) -> AlexaDeviceRead:
    return AlexaDeviceRead(id=device.id, name=device.name, linked_at=device.linked_at, last_used_at=device.last_used_at)


@router.post("/pair", response_model=AlexaDeviceRead)
def pair(payload: PairRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return _read(pair_device(db, user, payload.code, payload.name))


@router.get("/devices", response_model=list[AlexaDeviceRead])
def my_devices(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return [_read(d) for d in list_my_devices(db, user)]


@router.delete("/devices/{device_pk}", status_code=204)
def unlink(device_pk: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> None:
    unlink_device(db, user, device_pk)
