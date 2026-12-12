"""Alexa: pairing a device, the skill endpoint, and the Claude brain driving our tools.

Claude is replaced by a scripted fake here, so these tests make no API calls.
"""

import json
import unittest
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api import alexa as alexa_api
from app.core.config import settings
from app.db.session import engine
from app.models.alexa import AlexaConversation, AlexaDevice
from app.models.audit_log import AuditLog
from app.models.inventory import InventoryItem
from app.models.user import User
from app.services.alexa import brain
from app.services.alexa.devices import pair_device
from app.services.alexa.verify import AlexaRequestInvalid, _check_cert_url, verify_alexa_request
from tests.test_stock_ledger import _database_available

SKILL = "amzn1.ask.skill.test"


def alexa_request(kind="IntentRequest", text=None, intent="TalkIntent", device="dev-1", session="s-1", when=None):
    request = {"type": kind, "timestamp": (when or datetime.now(UTC)).isoformat().replace("+00:00", "Z")}
    if kind == "IntentRequest":
        slots = {"utterance": {"name": "utterance", "value": text}} if text is not None else {}
        request["intent"] = {"name": intent, "slots": slots}
    return {
        "version": "1.0",
        "session": {"sessionId": session, "application": {"applicationId": SKILL}},
        "context": {"System": {"application": {"applicationId": SKILL}, "device": {"deviceId": device}}},
        "request": request,
    }


def speech(out: dict) -> str:
    return out["response"]["outputSpeech"]["text"]


class FakeClaude:
    """Plays back scripted turns. Each step is a function(messages) -> (stop_reason, content blocks)."""

    def __init__(self, steps):
        self.steps = list(steps)
        self.calls = []
        self.requests = []
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self.create))

    def create(self, **kwargs):
        self.calls.append(json.loads(json.dumps(kwargs["messages"], default=str)))
        self.requests.append(json.loads(json.dumps(kwargs, default=str)))
        stop, content = self.steps.pop(0)(kwargs["messages"])
        return SimpleNamespace(stop_reason=stop, to_dict=lambda: {"content": content})


def say(text):
    return lambda _m: ("end_turn", [{"type": "text", "text": text}])


def use(name, args_fn, tid="t1"):
    return lambda m: ("tool_use", [{"type": "tool_use", "id": tid, "name": name, "input": args_fn(m)}])


def last_tool_result(messages) -> dict:
    block = messages[-1]["content"][0]
    assert block["type"] == "tool_result", block
    return {"is_error": block["is_error"], "data": json.loads(block["content"]) if not block["is_error"] else block["content"]}


@unittest.skipUnless(_database_available(), "local Postgres not available")
class AlexaTests(unittest.TestCase):
    def setUp(self) -> None:
        self.connection = engine.connect()
        self.transaction = self.connection.begin()
        self.db = self._session()
        emails = {"manager": "manager@ibc.com", "staff": "staff02@ibc.com"}
        self.u = {k: self.db.scalar(select(User).where(User.email == e)) for k, e in emails.items()}
        if any(v is None for v in self.u.values()):
            self.skipTest("needs the local test users")
        self.item = self.db.scalar(
            select(InventoryItem).where(InventoryItem.is_active.is_(True), InventoryItem.pack_size > 1).limit(1)
        )
        # Route every SessionLocal() used by the endpoint and the tools into this rolled-back transaction.
        self.patches = [
            patch.object(alexa_api, "SessionLocal", self._session),
            patch("app.mcp_server.SessionLocal", self._session),
            patch.object(settings, "ALEXA_SKILL_ID", SKILL),
            patch.object(settings, "ANTHROPIC_API_KEY", "test-key"),
        ]
        for p in self.patches:
            p.start()

    def _session(self) -> Session:
        return Session(bind=self.connection, join_transaction_mode="create_savepoint")

    def tearDown(self) -> None:
        for p in reversed(self.patches):
            p.stop()
        self.db.close()
        self.transaction.rollback()
        self.connection.close()

    def pair(self, who, device="dev-1") -> None:
        out = alexa_api.handle_alexa(alexa_request("LaunchRequest", device=device))
        self.assertTrue(out["response"]["shouldEndSession"])
        code = self.db.scalar(select(AlexaDevice.pairing_code).where(AlexaDevice.device_id == device))
        self.assertIn(" ".join(code), speech(out))  # read out digit by digit
        pair_device(self.db, self.u[who], code, "Kitchen Echo")

    def talk(self, text, fake, **kw):
        with patch.object(brain, "_client", return_value=fake):
            return alexa_api.handle_alexa(alexa_request(text=text, **kw))

    # --- pairing ---------------------------------------------------------------------------

    def test_unknown_device_gets_a_code_and_can_do_nothing(self) -> None:
        fake = FakeClaude([])
        out = self.talk("how much chicken", fake)
        self.assertIn("not connected", speech(out))
        self.assertEqual(fake.calls, [])  # Claude never called for an unpaired device

    def test_pairing_links_the_device_to_the_user(self) -> None:
        self.pair("manager")
        out = alexa_api.handle_alexa(alexa_request("LaunchRequest"))
        self.assertIn("What do you need", speech(out))
        self.assertFalse(out["response"]["shouldEndSession"])
        self.assertIsNotNone(
            self.db.scalar(select(AuditLog.id).where(AuditLog.action == "alexa.paired"))
        )

    def test_wrong_codes_are_refused_and_limited(self) -> None:
        for _ in range(5):
            with self.assertRaises(HTTPException) as ctx:
                pair_device(self.db, self.u["staff"], "000000", None)
            self.assertEqual(ctx.exception.status_code, 400)
        with self.assertRaises(HTTPException) as ctx:
            pair_device(self.db, self.u["staff"], "123456", None)
        self.assertEqual(ctx.exception.status_code, 429)

    def test_expired_code_does_not_work(self) -> None:
        alexa_api.handle_alexa(alexa_request("LaunchRequest"))
        device = self.db.scalar(select(AlexaDevice).where(AlexaDevice.device_id == "dev-1"))
        device.pairing_expires_at = datetime.now(UTC) - timedelta(seconds=1)
        self.db.flush()
        with self.assertRaises(HTTPException):
            pair_device(self.db, self.u["manager"], device.pairing_code, None)

    # --- the brain and the hands -----------------------------------------------------------

    def test_claude_asks_when_unclear_then_adds_to_cart(self) -> None:
        if self.item is None:
            self.skipTest("needs an active item with pack size > 1")
        self.pair("manager")
        name = self.item.item_name
        first = FakeClaude([say(f"How many kilos of {name}?")])
        out = self.talk(f"add {name}", first)
        self.assertEqual(speech(out), f"How many kilos of {name}?")
        self.assertFalse(out["response"]["shouldEndSession"])

        second = FakeClaude([
            use("search_inventory_items", lambda m: {"query": name}),
            use("add_item_to_branch_cart", lambda m: {"item_id": last_tool_result(m)["data"][0]["item_id"], "quantity": 1}, "t2"),
            say("Added one pack. Please submit it in the app."),
        ])
        out = self.talk("one kilo", second)
        self.assertEqual(speech(out), "Added one pack. Please submit it in the app.")
        # Claude saw the earlier question, so "one kilo" made sense.
        self.assertIn(f"How many kilos of {name}?", json.dumps(second.calls[0]))
        added = last_tool_result(second.calls[2])
        self.assertFalse(added["is_error"])
        self.assertTrue(added["data"]["added"].startswith("1 x"))  # rounded up to one whole pack
        convo = self.db.scalar(select(AlexaConversation).where(AlexaConversation.session_id == "s-1"))
        self.assertGreaterEqual(len(convo.messages), 6)

    def test_staff_cannot_add_to_cart_by_voice(self) -> None:
        if self.item is None:
            self.skipTest("needs an active item with pack size > 1")
        self.pair("staff")
        fake = FakeClaude([
            use("add_item_to_branch_cart", lambda m: {"item_id": str(self.item.id), "packs": 1}),
            say("Only branch managers can add to the cart."),
        ])
        self.talk("add one pack", fake)
        result = last_tool_result(fake.calls[1])
        self.assertTrue(result["is_error"])
        self.assertIn("Only Branch Managers", result["data"])

    def test_yes_and_stop(self) -> None:
        self.pair("manager")
        fake = FakeClaude([say("Done.")])
        with patch.object(brain, "_client", return_value=fake):
            out = alexa_api.handle_alexa(alexa_request(intent="AMAZON.YesIntent"))
        self.assertEqual(speech(out), "Done.")
        users = [m for m in fake.calls[0] if m["role"] == "user"]
        self.assertEqual(users[-1]["content"], "yes")
        out = alexa_api.handle_alexa(alexa_request(intent="AMAZON.StopIntent"))
        self.assertTrue(out["response"]["shouldEndSession"])

    def test_no_api_key_says_so(self) -> None:
        self.pair("manager")
        with patch.object(settings, "ANTHROPIC_API_KEY", ""):
            out = alexa_api.handle_alexa(alexa_request(text="hello"))
        self.assertIn("not set up", speech(out))

    def test_unlinked_device_stops_at_once(self) -> None:
        self.pair("manager")
        device = self.db.scalar(select(AlexaDevice).where(AlexaDevice.device_id == "dev-1"))
        from app.services.alexa.devices import unlink_device

        unlink_device(self.db, self.u["manager"], device.id)
        out = alexa_api.handle_alexa(alexa_request(text="how much rice"))
        self.assertIn("not connected", speech(out))


class AlexaVerifyTests(unittest.TestCase):
    def test_wrong_skill_and_old_requests_are_refused(self) -> None:
        with patch.object(settings, "ALEXA_SKILL_ID", SKILL), patch.object(settings, "ALEXA_VERIFY_SIGNATURE", False):
            verify_alexa_request({}, b"", alexa_request())  # fresh, right skill: fine
            other = alexa_request()
            other["context"]["System"]["application"]["applicationId"] = "amzn1.ask.skill.other"
            with self.assertRaises(AlexaRequestInvalid):
                verify_alexa_request({}, b"", other)
            with self.assertRaises(AlexaRequestInvalid):
                verify_alexa_request({}, b"", alexa_request(when=datetime.now(UTC) - timedelta(minutes=5)))

    def test_no_skill_id_configured_refuses_everything(self) -> None:
        with patch.object(settings, "ALEXA_SKILL_ID", ""):
            with self.assertRaises(AlexaRequestInvalid):
                verify_alexa_request({}, b"", alexa_request())

    def test_signature_headers_are_required(self) -> None:
        with patch.object(settings, "ALEXA_SKILL_ID", SKILL), patch.object(settings, "ALEXA_VERIFY_SIGNATURE", True):
            with self.assertRaises(AlexaRequestInvalid):
                verify_alexa_request({}, b"{}", alexa_request())

    def test_certificate_url_rules(self) -> None:
        _check_cert_url("https://s3.amazonaws.com/echo.api/echo-api-cert.pem")
        _check_cert_url("https://s3.amazonaws.com:443/echo.api/../echo.api/echo-api-cert.pem")
        for bad in (
            "http://s3.amazonaws.com/echo.api/echo-api-cert.pem",
            "https://notamazon.com/echo.api/echo-api-cert.pem",
            "https://s3.amazonaws.com/EcHo.aPi/echo-api-cert.pem",
            "https://s3.amazonaws.com/invalid.path/echo-api-cert.pem",
            "https://s3.amazonaws.com:563/echo.api/echo-api-cert.pem",
            "https://s3.amazonaws.com/echo.api/../evil/cert.pem",
        ):
            with self.assertRaises(AlexaRequestInvalid, msg=bad):
                _check_cert_url(bad)


class AlexaBrainHistoryTests(unittest.TestCase):
    def test_history_stays_append_only_across_turns(self) -> None:
        """Claude's thinking blocks are bound to the system prompt and earlier messages: a later turn
        must resend them unchanged (a changed system prompt made the second question fail with 400)."""
        from datetime import datetime as real_datetime

        user = SimpleNamespace(full_name="Test Manager", role=SimpleNamespace(value="BRANCH_MANAGER"))
        fake = FakeClaude([say("One branch."), say("Five users.")])
        with patch.object(brain, "datetime") as clock:
            clock.now.return_value = real_datetime(2026, 12, 12, 17, 16)
            _, history = brain.run_turn(user, [], "how many branches", client=fake)
            clock.now.return_value = real_datetime(2026, 12, 12, 17, 17)
            _, history = brain.run_turn(user, history, "how many users", client=fake)
        first, second = fake.requests
        self.assertEqual(first["system"], second["system"])
        self.assertNotIn("Now:", first["system"])
        # The second request starts with exactly what the first sent plus Claude's answer.
        self.assertEqual(second["messages"][: len(first["messages"]) + 1], [*first["messages"], {"role": "assistant", "content": [{"type": "text", "text": "One branch."}]}])
        self.assertEqual([m["role"] for m in second["messages"]], ["user", "system", "assistant", "user", "system"])
        self.assertIn("17:17", second["messages"][-1]["content"])
        self.assertEqual(second["thinking"]["block_binding"]["prefix_mismatch_behavior"], "drop_block")
        self.assertIn("thinking-binding-controls-2026-08-01", second["betas"])

    def test_unanswered_time_message_is_not_left_before_a_user_turn(self) -> None:
        history = [{"role": "user", "content": "hi"}, {"role": "system", "content": "Now: x."}]
        brain._add_user_text(history, "again")
        self.assertEqual([m["role"] for m in history], ["user"])
        self.assertEqual(history[0]["content"], [{"type": "text", "text": "hi"}, {"type": "text", "text": "again"}])
