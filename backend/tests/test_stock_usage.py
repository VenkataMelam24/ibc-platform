"""Quantity stock mode step 2: usage, waste, undo, reading, and the MCP voice tools.

Runs against the local Postgres inside a rolled-back transaction (see test_stock_ledger.py).
Uses the local test users: manager@ibc.com and staff02@ibc.com (Hektorstraße),
staff06@ibc.com (Branch 2), operations@ibc.com and admin@ibc.com. Skipped if missing.

Run from the backend folder:  .venv/bin/python -m unittest tests.test_stock_usage -v
"""

import contextlib
import unittest
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from unittest.mock import patch

from fastapi import HTTPException
from mcp.server.fastmcp.exceptions import ToolError
from sqlalchemy import select
from sqlalchemy.orm import Session

import app.mcp_server as mcp_server
from app.db.session import engine
from app.models.inventory import InventoryItem
from app.models.stock_ledger import StockCount, StockBalance, StockMovement, StockMovementType as T
from app.models.user import User
from app.schemas.app_settings import StockMode
from app.schemas.stock import UsageKind
from app.services import app_settings_service
from app.services.stock_ledger_service import StockLocation, get_stock_balance, record_stock_movement
from app.services.stock_usage_service import (
    assigned_branch_ids,
    list_balances,
    list_movements,
    record_usage,
    undo_last_usage,
    undo_movement,
)
from tests.test_stock_ledger import _database_available


EMAILS = {
    "manager": "manager@ibc.com",
    "staff": "staff02@ibc.com",
    "other_staff": "staff06@ibc.com",
    "ops": "operations@ibc.com",
    "admin": "admin@ibc.com",
}


@unittest.skipUnless(_database_available(), "local Postgres not available")
class StockUsageTests(unittest.TestCase):
    def setUp(self) -> None:
        self.connection = engine.connect()
        self.transaction = self.connection.begin()
        self.db = Session(bind=self.connection, join_transaction_mode="create_savepoint")
        self.u = {k: self.db.scalar(select(User).where(User.email == e)) for k, e in EMAILS.items()}
        if any(v is None for v in self.u.values()):
            self.skipTest("needs the local test users")
        branches = assigned_branch_ids(self.db, self.u["staff"])
        other = assigned_branch_ids(self.db, self.u["other_staff"])
        if len(branches) != 1 or not other or branches & other:
            self.skipTest("staff02 and staff06 must be on different single branches")
        self.branch_id = next(iter(branches))
        self.here = StockLocation.branch(self.branch_id)
        self.item = self.db.scalar(
            select(InventoryItem).where(InventoryItem.is_active.is_(True), InventoryItem.pack_size > 1).limit(1)
        )
        if self.item is None:
            self.skipTest("needs an active item with pack size > 1")
        self.db.query(StockCount).delete()  # counts point at movements
        self.db.query(StockMovement).delete()
        self.db.query(StockBalance).delete()
        with patch.object(app_settings_service, "_stock_mode_blockers", return_value=[]):
            app_settings_service.update_stock_mode(self.db, self.u["admin"], StockMode.QUANTITY)
        # Known starting stock: 20 units at the branch.
        start = Decimal("20") - get_stock_balance(self.db, self.here, self.item.id)
        record_stock_movement(
            self.db, location=self.here, item_id=self.item.id, quantity=start,
            movement_type=T.RECON_ADJUST, actor_user=self.u["admin"],
        )

    def tearDown(self) -> None:
        self.db.close()
        self.transaction.rollback()
        self.connection.close()

    def use(self, who="staff", location=None, **kwargs):
        kwargs.setdefault("quantity", Decimal("2"))
        return record_usage(self.db, self.u[who], location or self.here, self.item.id, **kwargs)

    def stock(self) -> Decimal:
        return get_stock_balance(self.db, self.here, self.item.id)

    def assertStatus(self, code, fn, *args, **kwargs):
        with self.assertRaises(HTTPException) as ctx:
            fn(*args, **kwargs)
        self.assertEqual(ctx.exception.status_code, code, ctx.exception.detail)

    # --- recording ----------------------------------------------------------------------

    def test_staff_records_usage_and_waste(self) -> None:
        used = self.use(quantity=Decimal("2.5"), note="lunch")
        self.assertEqual(used.quantity, Decimal("-2.5"))
        self.assertEqual(used.movement_type, "USED")
        self.use(kind=UsageKind.WASTE, quantity=Decimal("1"))
        self.assertEqual(self.stock(), Decimal("16.5"))

    def test_packs_are_converted_with_the_pack_size(self) -> None:
        movement = self.use(quantity=None, packs=2)
        self.assertEqual(movement.quantity, -2 * self.item.pack_size)

    def test_amount_rules(self) -> None:
        self.assertStatus(400, self.use, quantity=Decimal("1"), packs=1)
        self.assertStatus(400, self.use, quantity=Decimal("0"))

    def test_who_can_write_where(self) -> None:
        self.assertStatus(403, self.use, who="other_staff")
        self.assertStatus(403, self.use, who="ops")
        self.assertStatus(403, self.use, who="staff", location=StockLocation.warehouse())
        self.use(who="manager")
        self.use(who="admin")
        warehouse = StockLocation.warehouse()
        start = Decimal("1") - get_stock_balance(self.db, warehouse, self.item.id)
        record_stock_movement(
            self.db, location=warehouse, item_id=self.item.id, quantity=start,
            movement_type=T.RECON_ADJUST, actor_user=self.u["admin"],
        )
        record_usage(self.db, self.u["admin"], warehouse, self.item.id, quantity=Decimal("1"))

    def test_barcode_mode_refuses_writes(self) -> None:
        with patch.object(app_settings_service, "_stock_mode_blockers", return_value=[]):
            app_settings_service.update_stock_mode(self.db, self.u["admin"], StockMode.BARCODE)
        self.assertStatus(409, self.use)

    def test_counted_units_take_whole_numbers(self) -> None:
        # An item measured in tins cannot lose "2.5 tins"; kg items keep decimals.
        self.use(quantity=Decimal("2.5"))
        self.item.unit = "TINS"
        self.db.flush()
        self.assertStatus(400, self.use, quantity=Decimal("2.5"))
        self.use(quantity=Decimal("2"))

    def test_long_notes_and_transcripts_are_clipped(self) -> None:
        # Regression: a 200,000-character transcript made the Stock Log page 1.2 million px wide.
        used = self.use(quantity=Decimal("1"), note="n" * 5000, spoken_text="y" * 200000)
        self.assertLessEqual(len(used.note), 500)
        self.assertLessEqual(len(used.spoken_text), 1000)

    def test_cart_line_added_by_hand_shows_current_stock(self) -> None:
        # Regression: a manually added cart line said "Current 0 kg" while the branch had stock.
        from app.schemas.inventory import AddItemToBranchCartRequest
        from app.services.inventory_service import add_item_to_branch_procurement_cart

        cart = add_item_to_branch_procurement_cart(
            self.db, self.u["manager"], self.branch_id,
            AddItemToBranchCartRequest(item_id=self.item.id, quantity=3),
        ).cart
        line = next(i for i in cart.items if i.item_id == self.item.id and not i.is_removed)
        self.assertEqual(Decimal(str(line.current_quantity)), Decimal("20"))
        self.assertEqual(line.manager_units, 3)
        self.assertEqual(Decimal(str(line.covered_quantity)), 3 * self.item.pack_size)

    def test_more_than_in_stock_is_refused(self) -> None:
        # Stock is 20. A mis-heard "100000" must not be recorded, and stock never goes below zero.
        self.assertStatus(409, self.use, quantity=Decimal("100000"))
        self.assertStatus(409, self.use, quantity=Decimal("20.001"))
        self.assertEqual(self.stock(), Decimal("20"))
        self.use(quantity=Decimal("20"))
        self.assertEqual(self.stock(), Decimal("0"))
        self.assertStatus(409, self.use, quantity=Decimal("0.001"))
        self.assertStatus(409, self.use, kind=UsageKind.WASTE, quantity=Decimal("1"))
        self.assertEqual(self.stock(), Decimal("0"))

    def test_mcp_refuses_far_more_than_in_stock(self) -> None:
        with self.assertRaises(ToolError) as ctx:
            self.call_tool("staff", mcp_server.record_usage, item_id=str(self.item.id), quantity=100000)
        self.assertIn("in stock", str(ctx.exception))

    def test_live_inventory_read_keeps_ledger_stock(self) -> None:
        # Regression: reading branch stock levels recounted barcode units and overwrote the ledger.
        from app.services.inventory_service import get_branch_stock_levels

        self.use(quantity=Decimal("3"))
        levels = get_branch_stock_levels(self.db, self.u["manager"], self.branch_id).levels
        level = next(level for level in levels if level.item_id == self.item.id)
        self.assertEqual(Decimal(str(level.current_quantity)), Decimal("17"))
        self.assertEqual(self.stock(), Decimal("17"))

    # --- undo ---------------------------------------------------------------------------

    def test_staff_can_undo_own_entry_within_15_minutes(self) -> None:
        used = self.use()
        undo_movement(self.db, self.u["staff"], used.id)
        self.assertEqual(self.stock(), Decimal("20"))
        self.assertStatus(409, undo_movement, self.db, self.u["manager"], used.id)

    def test_staff_cannot_undo_late_or_others_entries_but_manager_can(self) -> None:
        mine = self.use()
        mine.created_at = datetime.now(UTC) - timedelta(minutes=16)
        self.db.flush()
        self.assertStatus(403, undo_movement, self.db, self.u["staff"], mine.id)
        managers = self.use(who="manager")
        self.assertStatus(403, undo_movement, self.db, self.u["staff"], managers.id)
        undo_movement(self.db, self.u["manager"], mine.id)
        undo_movement(self.db, self.u["admin"], managers.id)
        self.assertEqual(self.stock(), Decimal("20"))

    def test_only_usage_and_waste_can_be_undone_here(self) -> None:
        recon = self.db.scalar(select(StockMovement).where(StockMovement.movement_type == "RECON_ADJUST"))
        self.assertStatus(400, undo_movement, self.db, self.u["admin"], recon.id)

    def test_undo_last_takes_the_latest_open_entry(self) -> None:
        first = self.use(quantity=Decimal("1"))
        second = self.use(quantity=Decimal("3"))
        original, _ = undo_last_usage(self.db, self.u["staff"], self.here)
        self.assertEqual(original.id, second.id)
        original, _ = undo_last_usage(self.db, self.u["staff"], self.here)
        self.assertEqual(original.id, first.id)
        self.assertStatus(404, undo_last_usage, self.db, self.u["staff"], self.here)

    # --- reading ------------------------------------------------------------------------

    def test_list_movements_and_undo_flags(self) -> None:
        used = self.use()
        page = list_movements(self.db, self.u["staff"], self.here)
        row = next(m for m in page.items if m.id == used.id)
        self.assertTrue(row.can_undo)
        self.assertEqual(row.item_name, self.item.item_name)
        ops_row = next(m for m in list_movements(self.db, self.u["ops"], self.here).items if m.id == used.id)
        self.assertFalse(ops_row.can_undo)
        only_used = list_movements(self.db, self.u["manager"], self.here, movement_types=["USED"])
        self.assertEqual({m.movement_type for m in only_used.items}, {"USED"})
        self.assertStatus(403, list_movements, self.db, self.u["other_staff"], self.here)

    def test_balances_list_every_active_item(self) -> None:
        self.use()
        result = list_balances(self.db, self.u["staff"], self.here)
        self.assertEqual(result.stock_mode, "QUANTITY")
        row = next(r for r in result.items if r.item_id == self.item.id)
        self.assertEqual(row.quantity, Decimal("18"))
        active = self.db.query(InventoryItem).filter(InventoryItem.is_active.is_(True)).count()
        self.assertEqual(len(result.items), active)

    # --- MCP voice tools ----------------------------------------------------------------

    def call_tool(self, who, fn, **kwargs):
        token = mcp_server._current_user_id.set(self.u[who].id)
        try:
            with patch.object(mcp_server, "SessionLocal", lambda: contextlib.nullcontext(self.db)):
                return fn(**kwargs)
        finally:
            mcp_server._current_user_id.reset(token)

    def test_mcp_usage_waste_undo_and_stock(self) -> None:
        out = self.call_tool("staff", mcp_server.record_usage, item_id=str(self.item.id), quantity=2, spoken_text="2 kg onions use chestunam")
        self.assertEqual(out["left"], f"18 {self.item.unit}")
        moved = self.db.get(StockMovement, out["movement_id"])
        self.assertEqual((moved.source, moved.spoken_text), ("CLAUDE", "2 kg onions use chestunam"))
        self.call_tool("staff", mcp_server.record_waste, item_id=str(self.item.id), packs=1, reason="spoiled")
        undone = self.call_tool("staff", mcp_server.undo_last_usage)
        self.assertIn("waste", undone["undone"])
        stock = self.call_tool("staff", mcp_server.get_stock, query=self.item.item_name.split()[0])
        row = next(i for i in stock["items"] if i["item_id"] == str(self.item.id))
        self.assertEqual(row["quantity"], 18.0)

    def test_mcp_refuses_other_branches_and_warehouse_for_staff(self) -> None:
        with self.assertRaises(ToolError):
            self.call_tool("other_staff", mcp_server.record_usage, item_id=str(self.item.id), quantity=1, branch_id=str(self.branch_id))
        with self.assertRaises(ToolError):
            self.call_tool("staff", mcp_server.record_usage, item_id=str(self.item.id), quantity=1, location="warehouse")


if __name__ == "__main__":
    unittest.main()
