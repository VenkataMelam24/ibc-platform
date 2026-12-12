"""Quantity stock mode step 4: warehouse -> branch orders in amounts.

Pack, dispatch (TRANSFER_OUT), branch receipt (TRANSFER_IN), shortages and how head office
settles them, barcode guards and the MCP tools. Local Postgres, rolled back after each test.

Run from the backend folder:  .venv/bin/python -m unittest tests.test_stock_transfer -v
"""

import contextlib
import unittest
import uuid
from datetime import UTC, datetime
from decimal import Decimal
from unittest.mock import patch

from fastapi import HTTPException
from mcp.server.fastmcp.exceptions import ToolError
from sqlalchemy import select
from sqlalchemy.orm import Session

import app.mcp_server as mcp_server
from app.db.session import engine
from app.models.inventory import (
    BranchReplenishmentCart,
    InventoryItem,
    InventoryOrder,
    InventoryOrderItem,
    InventoryReceivingDiscrepancyCase,
)
from app.models.notification import Notification, NotificationRecipient
from app.models.stock_ledger import StockCount, StockBalance, StockMovement
from app.models.user import User
from app.schemas.app_settings import StockMode
from app.schemas.stock import (
    DispatchOrderRequest,
    PackOrderLine,
    PackOrderRequest,
    ReceiveOrderLine,
    ReceiveOrderRequest,
    ResolveShortageRequest,
)
from app.services import app_settings_service, inventory_service
from app.services import stock_transfer_service as transfers
from app.services.stock_ledger_service import StockLocation, get_stock_balance
from app.services.stock_usage_service import assigned_branch_ids
from tests.test_stock_ledger import _database_available
from tests.test_stock_usage import EMAILS


@unittest.skipUnless(_database_available(), "local Postgres not available")
class StockTransferTests(unittest.TestCase):
    def setUp(self) -> None:
        self.connection = engine.connect()
        self.transaction = self.connection.begin()
        self.db = Session(bind=self.connection, join_transaction_mode="create_savepoint")
        self.u = {k: self.db.scalar(select(User).where(User.email == e)) for k, e in EMAILS.items()}
        if any(v is None for v in self.u.values()):
            self.skipTest("needs the local test users")
        branches = assigned_branch_ids(self.db, self.u["staff"])
        if len(branches) != 1:
            self.skipTest("staff02 must be on one branch")
        self.branch_id = next(iter(branches))
        items = self.db.scalars(
            select(InventoryItem).where(InventoryItem.is_active.is_(True), InventoryItem.pack_size > 0).limit(2)
        ).all()
        if len(items) < 2:
            self.skipTest("needs two active inventory items")
        self.a, self.b = items
        self.db.query(StockCount).delete()  # counts point at movements
        self.db.query(StockMovement).delete()
        self.db.query(StockBalance).delete()
        self._set_mode(StockMode.QUANTITY)

    def tearDown(self) -> None:
        self.db.close()
        self.transaction.rollback()
        self.connection.close()

    # --- fixtures -----------------------------------------------------------------------

    def _set_mode(self, mode: StockMode) -> None:
        with patch.object(app_settings_service, "_stock_mode_blockers", return_value=[]):
            app_settings_service.update_stock_mode(self.db, self.u["admin"], mode)

    def make_order(self, packs_a=3, packs_b=2) -> InventoryOrder:
        now = datetime.now(UTC)
        cart = BranchReplenishmentCart(branch_id=self.branch_id, status="SUBMITTED", generated_at=now)
        self.db.add(cart)
        self.db.flush()
        order = InventoryOrder(
            order_number=f"TEST-{uuid.uuid4().hex[:10]}",
            branch_id=self.branch_id,
            source_cart_id=cart.id,
            status="SUBMITTED",
            submitted_by_id=self.u["manager"].id,
            submitted_at=now,
        )
        self.db.add(order)
        self.db.flush()
        for item, packs in ((self.a, packs_a), (self.b, packs_b)):
            self.db.add(
                InventoryOrderItem(
                    order_id=order.id,
                    branch_id=self.branch_id,
                    item_id=item.id,
                    item_name_snapshot=item.item_name,
                    pack_size=item.pack_size,
                    unit=item.unit,
                    requested_units=packs,
                    requested_quantity=Decimal(packs) * item.pack_size,
                )
            )
        self.db.flush()
        self.db.expire_all()
        self.start = {
            (where, item.id): get_stock_balance(self.db, where, item.id)
            for where in (StockLocation.warehouse(), StockLocation.branch(self.branch_id))
            for item in (self.a, self.b)
        }
        return order

    def delta(self, where, item) -> Decimal:
        return get_stock_balance(self.db, where, item.id) - self.start[(where, item.id)]

    def line(self, order, item) -> InventoryOrderItem:
        return next(oi for oi in self.db.get(InventoryOrder, order.id).items if oi.item_id == item.id)

    def assertStatus(self, code, fn, *args, **kwargs):
        with self.assertRaises(HTTPException) as ctx:
            fn(*args, **kwargs)
        self.assertEqual(ctx.exception.status_code, code, ctx.exception.detail)

    def ship(self, order, pack=None):
        transfers.pack_order(self.db, self.u["admin"], order.id, pack or PackOrderRequest())
        transfers.dispatch_order(self.db, self.u["admin"], order.id, DispatchOrderRequest(delivery_person_name="Ravi"))

    # --- warehouse ----------------------------------------------------------------------

    def test_pack_dispatch_receive_in_full(self) -> None:
        order = self.make_order()
        listed = {o.order_id for o in transfers.list_warehouse_orders(self.db, self.u["admin"]).items}
        self.assertIn(order.id, listed)
        self.ship(order)
        wh, br = StockLocation.warehouse(), StockLocation.branch(self.branch_id)
        sent_a = 3 * self.a.pack_size
        self.assertEqual(self.delta(wh, self.a), -sent_a)
        incoming = transfers.list_incoming_orders(self.db, self.u["staff"], br)
        self.assertIn(order.id, {o.order_id for o in incoming.items})
        result = transfers.receive_order(self.db, self.u["staff"], order.id, ReceiveOrderRequest())
        self.assertIsNone(result.shortage)
        self.assertEqual(result.order.status, "RECEIVED")
        self.assertEqual(self.delta(br, self.a), sent_a)
        self.assertEqual(self.delta(br, self.b), 2 * self.b.pack_size)
        note = self.db.scalar(select(Notification).where(Notification.dedupe_key == f"TRANSFER_RECEIVED:{order.id}"))
        recipients = set(self.db.scalars(select(NotificationRecipient.recipient_user_id).where(NotificationRecipient.notification_id == note.id)))
        self.assertIn(self.u["manager"].id, recipients)
        self.assertIn(self.u["admin"].id, recipients)
        self.assertStatus(409, transfers.receive_order, self.db, self.u["staff"], order.id, ReceiveOrderRequest())

    def test_packing_short_needs_a_reason(self) -> None:
        order = self.make_order()
        a_line = self.line(order, self.a)
        less = PackOrderRequest(lines=[PackOrderLine(order_item_id=a_line.id, packed_quantity=self.a.pack_size)])
        self.assertStatus(400, transfers.pack_order, self.db, self.u["admin"], order.id, less)
        less.shortage_reason = "only one pack left"
        packed = transfers.pack_order(self.db, self.u["admin"], order.id, less)
        self.assertEqual(packed.status, "PARTIALLY_PACKED")
        self.db.expire_all()
        a_line = self.line(order, self.a)
        self.assertEqual((a_line.packed_units, a_line.shortage_units, a_line.packing_status), (1, 2, "SHORTAGE"))
        transfers.dispatch_order(self.db, self.u["admin"], order.id, DispatchOrderRequest())
        self.assertEqual(self.delta(StockLocation.warehouse(), self.a), -self.a.pack_size)
        self.assertStatus(409, transfers.pack_order, self.db, self.u["admin"], order.id, PackOrderRequest())

    def test_only_admins_pack_and_dispatch(self) -> None:
        order = self.make_order()
        self.assertStatus(403, transfers.pack_order, self.db, self.u["manager"], order.id, PackOrderRequest())
        self.assertStatus(403, transfers.list_warehouse_orders, self.db, self.u["staff"])
        transfers.pack_order(self.db, self.u["admin"], order.id, PackOrderRequest())
        self.assertStatus(403, transfers.dispatch_order, self.db, self.u["ops"], order.id, DispatchOrderRequest())
        self.assertStatus(409, transfers.receive_order, self.db, self.u["staff"], order.id, ReceiveOrderRequest())

    # --- branch receipt and shortages ---------------------------------------------------

    def test_short_receipt_opens_case_and_settling_it(self) -> None:
        order = self.make_order()
        self.ship(order)
        a_line = self.line(order, self.a)
        arrived = 2 * self.a.pack_size
        result = transfers.receive_order(
            self.db, self.u["staff"], order.id,
            ReceiveOrderRequest(lines=[ReceiveOrderLine(order_item_id=a_line.id, received_quantity=arrived)], notes="crate missing"),
        )
        self.assertEqual(result.order.status, "RECEIVED_WITH_DISCREPANCY")
        self.assertEqual(result.shortage.lines[0].missing, self.a.pack_size)
        br = StockLocation.branch(self.branch_id)
        self.assertEqual(self.delta(br, self.a), arrived)
        case = self.db.get(InventoryReceivingDiscrepancyCase, result.shortage.case_id)
        self.assertEqual((case.expected_units, case.received_units, case.missing_units), (5, 4, 1))
        self.assertIn(case.id, {s.case_id for s in transfers.list_open_shortages(self.db, self.u["admin"]).items})
        # Head office: it was found at the branch.
        settled = transfers.resolve_shortage(self.db, self.u["admin"], case.id, ResolveShortageRequest(resolution="FOUND_AT_BRANCH"))
        self.assertEqual((settled.status, settled.resolution_type), ("RESOLVED", "FOUND_AT_BRANCH"))
        self.assertEqual(self.delta(br, self.a), 3 * self.a.pack_size)
        self.assertStatus(409, transfers.resolve_shortage, self.db, self.u["admin"], case.id, ResolveShortageRequest(resolution="TRANSIT_LOSS", note="x"))

    def test_settling_as_loss_or_back_at_warehouse(self) -> None:
        for resolution, where in (("TRANSIT_LOSS", None), ("BACK_AT_WAREHOUSE", StockLocation.warehouse())):
            order = self.make_order(packs_a=1, packs_b=1)
            self.ship(order)
            b_line = self.line(order, self.b)
            result = transfers.receive_order(
                self.db, self.u["manager"], order.id,
                ReceiveOrderRequest(lines=[ReceiveOrderLine(order_item_id=b_line.id, received_quantity=0)]),
            )
            if resolution == "TRANSIT_LOSS":
                self.assertStatus(422, transfers.resolve_shortage, self.db, self.u["admin"], result.shortage.case_id, ResolveShortageRequest(resolution=resolution))
            before = self.delta(StockLocation.warehouse(), self.b)
            transfers.resolve_shortage(self.db, self.u["admin"], result.shortage.case_id, ResolveShortageRequest(resolution=resolution, note="checked"))
            change = self.delta(StockLocation.warehouse(), self.b) - before
            self.assertEqual(change, self.b.pack_size if where else 0)
        self.assertStatus(403, transfers.list_open_shortages, self.db, self.u["manager"])

    def test_other_branch_staff_cannot_receive(self) -> None:
        order = self.make_order()
        self.ship(order)
        self.assertStatus(403, transfers.receive_order, self.db, self.u["other_staff"], order.id, ReceiveOrderRequest())
        self.assertNotIn(order.id, {o.order_id for o in transfers.list_incoming_orders(self.db, self.u["other_staff"]).items})

    # --- guards -------------------------------------------------------------------------

    def test_barcode_flow_blocked_in_quantity_mode_and_back(self) -> None:
        order = self.make_order()
        self.assertStatus(409, inventory_service.start_inventory_packing_session, self.db, self.u["admin"], order.id)
        self._set_mode(StockMode.BARCODE)
        self.assertStatus(409, transfers.pack_order, self.db, self.u["admin"], order.id, PackOrderRequest())
        self.assertEqual(transfers.list_warehouse_orders(self.db, self.u["admin"]).items, [])

    # --- MCP ----------------------------------------------------------------------------

    def call_tool(self, who, fn, **kwargs):
        token = mcp_server._current_user_id.set(self.u[who].id)
        try:
            with patch.object(mcp_server, "SessionLocal", lambda: contextlib.nullcontext(self.db)):
                return fn(**kwargs)
        finally:
            mcp_server._current_user_id.reset(token)

    def test_mcp_pack_and_receive(self) -> None:
        order = self.make_order()
        to_pack = self.call_tool("admin", mcp_server.list_orders_to_pack)
        self.assertIn(str(order.id), {o["order_id"] for o in to_pack["orders"]})
        self.call_tool("admin", mcp_server.pack_order, order_id=str(order.id))
        transfers.dispatch_order(self.db, self.u["admin"], order.id, DispatchOrderRequest())
        incoming = self.call_tool("staff", mcp_server.list_incoming_orders)
        listed = next(o for o in incoming["orders"] if o["order_id"] == str(order.id))
        a_line = next(line for line in listed["lines"] if line["item"] == self.a.item_name)
        out = self.call_tool(
            "staff", mcp_server.receive_order, order_id=str(order.id),
            changes=[{"line_id": a_line["line_id"], "received_quantity": 0}], spoken_text="onions raledu",
        )
        self.assertEqual(out["status"], "RECEIVED_WITH_DISCREPANCY")
        self.assertTrue(out["shortage"])
        with self.assertRaises(ToolError):
            self.call_tool("staff", mcp_server.pack_order, order_id=str(order.id))
        with self.assertRaises(ToolError):
            self.call_tool("staff", mcp_server.receive_order, order_id="nope")


if __name__ == "__main__":
    unittest.main()
