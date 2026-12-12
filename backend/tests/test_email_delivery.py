"""Invite and password reset codes go by email; they are never shown publicly in production,
and a code is cancelled after too many wrong tries. No real email is sent here."""

import unittest
import uuid
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import engine
from app.models.user import User, UserRole, UserStatus
from app.schemas.user import UserCreateInvite
from app.services import auth_service, email_service, user_service
from tests.test_stock_ledger import _database_available


class CodesOnScreenTests(unittest.TestCase):
    def test_only_development_without_email_shows_codes(self) -> None:
        cases = [
            ("development", "", "", True),
            ("development", "a@b.com", "pw", False),
            ("production", "", "", False),
            ("Production", "a@b.com", "pw", False),
        ]
        for env, username, password, expected in cases:
            with patch.multiple(settings, APP_ENV=env, SMTP_USERNAME=username, SMTP_PASSWORD=password):
                self.assertEqual(email_service.codes_on_screen(), expected, (env, username))

    def test_send_email_without_settings_does_nothing(self) -> None:
        with patch.multiple(settings, SMTP_USERNAME="", SMTP_PASSWORD=""), patch("smtplib.SMTP") as smtp:
            self.assertFalse(email_service.send_email("x@example.com", "s", "t"))
            smtp.assert_not_called()

    def test_send_email_failure_returns_false(self) -> None:
        with patch.multiple(settings, SMTP_USERNAME="a@b.com", SMTP_PASSWORD="pw"), patch(
            "smtplib.SMTP", side_effect=OSError("network down")
        ):
            self.assertFalse(email_service.send_email("x@example.com", "s", "t"))

    def test_templates_escape_names(self) -> None:
        with patch.object(email_service, "send_email", return_value=True) as send:
            email_service.send_invite_email(
                to="x@example.com", full_name="<b>Eve</b>", role_label="Staff", invited_by="Admin",
                link="https://app/accept-invite?token=t&x=1", otp="123456", hours=24,
            )
        _, _, text, html = send.call_args.args
        self.assertIn("123456", text)
        self.assertIn("&lt;b&gt;Eve&lt;/b&gt;", html)
        self.assertNotIn("<b>Eve</b>", html)


    def test_purchase_order_email_has_pdf_copy_and_reply_to(self) -> None:
        sent = []

        class FakeSMTP:
            def __init__(self, *a, **k): pass
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def starttls(self, **k): pass
            def login(self, *a): pass
            def send_message(self, msg): sent.append(msg)

        with patch.multiple(settings, SMTP_USERNAME="ibc@example.com", SMTP_PASSWORD="pw"), patch("smtplib.SMTP", FakeSMTP):
            ok = email_service.send_purchase_order_email(
                to="vendor@example.com", vendor_name="Spice Co", po_number="BPO-1", branch_name="Charlottenburg",
                branch_address="Main St 1", manager_name="Riaz", manager_email="riaz@ibc.com", manager_phone=None,
                lines=[("Basmati", "10 KG Bag", 2)], pdf=b"%PDF-1.4 test",
            )
        self.assertTrue(ok)
        msg = sent[0]
        self.assertEqual(msg["To"], "vendor@example.com")
        self.assertEqual(msg["Cc"], "riaz@ibc.com")
        self.assertEqual(msg["Reply-To"], "riaz@ibc.com")
        self.assertEqual(msg["Subject"], "Purchase Order BPO-1 from IBC Charlottenburg")
        body = next(part.get_content() for part in msg.walk() if part.get_content_type() == "text/plain")
        self.assertNotIn("EUR", body)  # no prices: they are only our estimate
        self.assertNotIn("Total", body)
        [attachment] = list(msg.iter_attachments())
        self.assertEqual(attachment.get_filename(), "BPO-1.pdf")
        self.assertEqual(attachment.get_content_type(), "application/pdf")
        self.assertEqual(attachment.get_payload(decode=True), b"%PDF-1.4 test")


@unittest.skipUnless(_database_available(), "local Postgres not available")
class EmailDeliveryDbTests(unittest.TestCase):
    def setUp(self) -> None:
        self.connection = engine.connect()
        self.transaction = self.connection.begin()
        self.db = Session(bind=self.connection, join_transaction_mode="create_savepoint")
        self.admin = User(
            full_name="Mail Admin", email=f"mail-admin-{uuid.uuid4().hex[:8]}@ibc.com",
            role=UserRole.SUPER_ADMIN, status=UserStatus.ACTIVE, is_active=True,
        )
        self.user = User(
            full_name="Mail User", email=f"mail-user-{uuid.uuid4().hex[:8]}@ibc.com",
            role=UserRole.BRANCH_MANAGER, status=UserStatus.ACTIVE, is_active=True,
        )
        self.db.add_all([self.admin, self.user])
        self.db.flush()

    def tearDown(self) -> None:
        self.db.close()
        self.transaction.rollback()
        self.connection.close()

    def test_production_with_email_never_returns_the_code(self) -> None:
        with patch.multiple(settings, APP_ENV="production", SMTP_USERNAME="a@b.com", SMTP_PASSWORD="pw"), patch.object(
            auth_service, "send_password_reset_email"
        ) as send:
            response = auth_service.request_password_reset(self.db, self.user.email)
        self.assertIsNone(response.otp)
        self.assertIsNone(response.reset_link)
        self.assertIsNone(response.reset_token)
        send.assert_called_once()
        self.assertEqual(send.call_args.kwargs["otp"], self.user.reset_password_otp)

    def test_production_without_email_returns_nothing_either(self) -> None:
        with patch.multiple(settings, APP_ENV="production", SMTP_USERNAME="", SMTP_PASSWORD=""):
            response = auth_service.request_password_reset(self.db, self.user.email)
        self.assertIsNone(response.otp)

    def test_unknown_email_gives_the_same_answer(self) -> None:
        with patch.multiple(settings, APP_ENV="production", SMTP_USERNAME="a@b.com", SMTP_PASSWORD="pw"), patch.object(
            auth_service, "send_password_reset_email"
        ) as send:
            known = auth_service.request_password_reset(self.db, self.user.email)
            unknown = auth_service.request_password_reset(self.db, "nobody@ibc.com")
        self.assertEqual(known.model_dump(), unknown.model_dump())
        send.assert_called_once()

    def test_five_wrong_reset_codes_cancel_it(self) -> None:
        with patch.multiple(settings, APP_ENV="production", SMTP_USERNAME="a@b.com", SMTP_PASSWORD="pw"), patch.object(
            auth_service, "send_password_reset_email"
        ):
            auth_service.request_password_reset(self.db, self.user.email)
        right = self.user.reset_password_otp
        wrong = "000000" if right != "000000" else "111111"
        for _ in range(4):
            with self.assertRaises(HTTPException):
                auth_service.verify_password_reset_otp(self.db, self.user.email, wrong)
        # Still works after four wrong tries...
        auth_service.verify_password_reset_otp(self.db, self.user.email, right)
        with self.assertRaises(HTTPException):
            auth_service.verify_password_reset_otp(self.db, self.user.email, wrong)
        # ...but the fifth wrong one cancels it, so even the right code fails now.
        self.assertIsNone(self.user.reset_password_otp)
        with self.assertRaises(HTTPException):
            auth_service.verify_password_reset_otp(self.db, self.user.email, right)

    def test_invite_is_emailed_and_not_shown_to_the_admin(self) -> None:
        payload = UserCreateInvite(
            full_name="New Ops", email=f"new-ops-{uuid.uuid4().hex[:8]}@ibc.com",
            role=UserRole.OPERATIONS_MANAGER, branch_assignments=[],
        )
        with patch.object(user_service, "send_invite_email", return_value=True) as send:
            response = user_service.invite_user(self.db, payload, self.admin)
        self.assertTrue(response.email_sent)
        # Once emailed, the link and code go to the new user only.
        self.assertIsNone(response.otp)
        self.assertIsNone(response.invite_link)
        kwargs = send.call_args.kwargs
        self.assertEqual(kwargs["to"], payload.email)
        self.assertEqual(kwargs["role_label"], "Operations Manager")
        self.assertIn("/accept-invite?token=", kwargs["link"])
        # The emailed code is the real one.
        user_service.verify_invite_otp(self.db, email=payload.email, otp=kwargs["otp"], token=None)

        # When the email fails, the admin gets the details to pass on.
        with patch.object(user_service, "send_invite_email", return_value=False) as send:
            again = user_service.resend_invite(self.db, response.user.id, self.admin)
        self.assertFalse(again.email_sent)
        self.assertEqual(again.otp, send.call_args.kwargs["otp"])
        self.assertIsNotNone(again.invite_link)

    def test_five_wrong_invite_codes_cancel_it(self) -> None:
        payload = UserCreateInvite(
            full_name="New Ops", email=f"new-ops-{uuid.uuid4().hex[:8]}@ibc.com",
            role=UserRole.OPERATIONS_MANAGER, branch_assignments=[],
        )
        with patch.object(user_service, "send_invite_email", return_value=True) as send:
            user_service.invite_user(self.db, payload, self.admin)
        right = send.call_args.kwargs["otp"]
        wrong = "000000" if right != "000000" else "111111"
        for _ in range(5):
            with self.assertRaises(HTTPException):
                user_service.verify_invite_otp(self.db, email=payload.email, otp=wrong, token=None)
        invited = self.db.scalar(select(User).where(User.email == payload.email))
        self.assertIsNone(invited.invite_otp)
        with self.assertRaises(HTTPException):
            user_service.verify_invite_otp(self.db, email=payload.email, otp=right, token=None)


if __name__ == "__main__":
    unittest.main()
