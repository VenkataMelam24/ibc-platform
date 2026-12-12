"""Claude (MCP) access: super admins by default, managers/admins when a super admin turns it on.
Alexa: every active user, voice tools only, on its own endpoint."""

import unittest

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import engine
from app.models.audit_log import AuditLog
from app.models.mcp_access_token import McpAccessToken
from app.models.user import User, UserRole
from app.schemas.user import UserMcpAccessUpdate
from app.services.mcp_token_service import ALEXA, CLAUDE, McpAccessDisabled, create_mcp_token, resolve_mcp_token
from app.services.user_service import set_user_mcp_access
from tests.test_stock_ledger import _database_available


@unittest.skipUnless(_database_available(), "local Postgres not available")
class McpAccessTests(unittest.TestCase):
    def setUp(self) -> None:
        self.connection = engine.connect()
        self.transaction = self.connection.begin()
        self.db = Session(bind=self.connection, join_transaction_mode="create_savepoint")
        emails = {
            "admin": "admin@ibc.com",
            "manager": "manager@ibc.com",
            "staff": "staff02@ibc.com",
        }
        self.u = {k: self.db.scalar(select(User).where(User.email == e)) for k, e in emails.items()}
        self.u["ibc_admin"] = self.db.scalar(
            select(User).where(User.role == UserRole.IBC_ADMIN, User.is_active.is_(True)).order_by(User.id)
        )
        if self.u["admin"] is None or self.u["manager"] is None:
            self.skipTest("needs the local test users")
        self.u["manager"].mcp_enabled = False
        self.db.flush()

    def tearDown(self) -> None:
        self.db.close()
        self.transaction.rollback()
        self.connection.close()

    def toggle(self, enabled: bool, who="admin", target="manager"):
        return set_user_mcp_access(self.db, self.u[target].id, UserMcpAccessUpdate(enabled=enabled), self.u[who])

    def test_super_admin_has_access_by_default(self) -> None:
        token = create_mcp_token(self.db, self.u["admin"], "test")
        self.assertEqual(resolve_mcp_token(self.db, token).id, self.u["admin"].id)

    def test_others_are_off_by_default(self) -> None:
        with self.assertRaises(McpAccessDisabled):
            create_mcp_token(self.db, self.u["manager"], "test")

    def test_super_admin_turns_it_on_and_off(self) -> None:
        detail = self.toggle(True)
        self.assertTrue(detail.mcp_access)
        token = create_mcp_token(self.db, self.u["manager"], "test")
        self.assertIsNotNone(resolve_mcp_token(self.db, token))

        detail = self.toggle(False)
        self.assertFalse(detail.mcp_access)
        # Turning it off stops existing tokens at once, and they stay dead if it is turned on again.
        self.assertIsNone(resolve_mcp_token(self.db, token))
        self.toggle(True)
        self.assertIsNone(resolve_mcp_token(self.db, token))
        live = self.db.scalars(
            select(McpAccessToken).where(
                McpAccessToken.user_id == self.u["manager"].id,
                McpAccessToken.revoked_at.is_(None),
                McpAccessToken.kind == CLAUDE,
            )
        ).all()
        self.assertEqual(live, [])

        actions = self.db.scalars(
            select(AuditLog.action).where(AuditLog.entity_id == str(self.u["manager"].id)).order_by(AuditLog.created_at)
        ).all()
        self.assertIn("user.mcp_disabled", actions)

    def test_only_super_admin_can_change_it(self) -> None:
        if self.u["ibc_admin"] is None:
            self.skipTest("needs the IBC admin user")
        with self.assertRaises(HTTPException) as ctx:
            self.toggle(True, who="ibc_admin")
        self.assertEqual(ctx.exception.status_code, 403)
        with self.assertRaises(HTTPException) as ctx:
            self.toggle(False, target="admin")
        self.assertEqual(ctx.exception.status_code, 400)

    def test_staff_cannot_get_claude(self) -> None:
        if self.u["staff"] is None:
            self.skipTest("needs staff02")
        with self.assertRaises(HTTPException) as ctx:
            self.toggle(True, target="staff")
        self.assertEqual(ctx.exception.status_code, 400)
        with self.assertRaises(McpAccessDisabled):
            create_mcp_token(self.db, self.u["staff"], "test")

    def test_everyone_gets_alexa_by_default(self) -> None:
        if self.u["staff"] is None:
            self.skipTest("needs staff02")
        token = create_mcp_token(self.db, self.u["staff"], "kitchen", kind=ALEXA)
        self.assertEqual(resolve_mcp_token(self.db, token, ALEXA).id, self.u["staff"].id)
        # An Alexa token does not open the Claude endpoint.
        self.assertIsNone(resolve_mcp_token(self.db, token, CLAUDE))

    def test_turning_claude_off_keeps_alexa(self) -> None:
        self.toggle(True)
        claude = create_mcp_token(self.db, self.u["manager"], "desk")
        alexa = create_mcp_token(self.db, self.u["manager"], "kitchen", kind=ALEXA)
        self.assertIsNone(resolve_mcp_token(self.db, claude, ALEXA))  # and the other way round
        self.toggle(False)
        self.assertIsNone(resolve_mcp_token(self.db, claude, CLAUDE))
        self.assertIsNotNone(resolve_mcp_token(self.db, alexa, ALEXA))

    def test_alexa_endpoint_has_voice_tools_only(self) -> None:
        import asyncio

        from app.mcp_server import alexa_mcp

        names = {tool.name for tool in asyncio.run(alexa_mcp.list_tools())}
        self.assertIn("record_usage", names)
        self.assertIn("submit_count", names)
        self.assertIn("add_item_to_branch_cart", names)  # Branch Managers only, checked by the service
        for not_for_voice in ("pack_order",):
            self.assertNotIn(not_for_voice, names)
        self.assertFalse(any("submit_cart" in n or "submit_order" in n or "pay" in n for n in names))
