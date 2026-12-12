"""Quantity stock mode step 3: confirming vendor deliveries (app, MCP), notifications, guards.

Runs against the local Postgres inside a rolled-back transaction, like test_stock_usage.py.
Each test builds its own vendor PO + validated invoice from an existing linked PO line.

Run from the backend folder:  .venv/bin/python -m unittest tests.test_stock_delivery -v
"""

import contextlib
import unittest
import uuid
from datetime import date
from decimal import Decimal
from unittest.mock import patch

from fastapi import HTTPException
from mcp.server.fastmcp.exceptions import ToolError
from sqlalchemy import select
from sqlalchemy.orm import Session

import app.mcp_server as mcp_server
from app.db.session import engine
from app.models.inventory import (
    WarehouseVendorInvoice,
    WarehouseVendorInvoiceLine,
    WarehouseVendorPurchaseOrder,
    WarehouseVendorPurchaseOrderItem,
    WarehouseVendorReceivingSession,
)
from app.models.notification import Notification, NotificationRecipient
from app.models.stock_ledger import StockCount, StockBalance, StockMovement
from app.models.user import User
from app.schemas.app_settings import StockMode
from app.schemas.inventory import ReceiveVendorPOLineRequest, ReceiveVendorPORequest
from app.schemas.stock import ConfirmDeliveryLine, ConfirmDeliveryRequest
from app.services import app_settings_service, inventory_service
from app.services.stock_delivery_service import confirm_delivery, list_pending_deliveries
from app.services.stock_ledger_service import StockLocation, get_stock_balance
from app.services.stock_usage_service import assigned_branch_ids
from tests.test_stock_ledger import _database_available
from tests.test_stock_usage import EMAILS


@unittest.skipUnless(_database_available(), "local Postgres not available")
class StockDeliveryTests(unittest.TestCase):
    def setUp(self) -> None:
        self.connection = engine.connect()
        self.transaction = self.connection.begin()
        self.db = Session(bind=self.connection, join_transaction_mode="create_savepoint")
        self.u = {k: self.db.scalar(select(User).where(User.email == e)) for k, e in EMAILS.items()}
        if any(v is None for v in self.u.values()):
            self.skipTest("needs the local test users")
        branches = assigned_branch_ids(self.db, self.u["staff"])
        if len(branches) != 1 or self.u["manager"] is None:
            self.skipTest("staff02 must be on one branch")
        self.branch_id = next(iter(branches))
        if self.branch_id not in assigned_branch_ids(self.db, self.u["manager"]):
            self.skipTest("manager@ibc.com must manage staff02's branch")
        self.template = self._linked_po_item()
        if self.template is None:
            self.skipTest("needs a vendor PO line linked to an inventory item")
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

    def _linked_po_item(self):
        for po_item in self.db.scalars(select(WarehouseVendorPurchaseOrderItem).limit(50)):
            item, _ = inventory_service._resolve_vendor_po_receiving_inventory_item(self.db, self.u["admin"], po_item)
            if item is not None and item.is_active and item.pack_size > 0:
                self.item = item
                return po_item
        return None

    def make_delivery(self, *, branch_id="branch", packs=3, invoice_packs=None):
        t = self.template
        po = WarehouseVendorPurchaseOrder(
            po_number=f"TEST-{uuid.uuid4().hex[:10]}",
            vendor_id=t.purchase_order.vendor_id,
            created_by_id=self.u["admin"].id,
            status="SENT",
            branch_id=self.branch_id if branch_id == "branch" else branch_id,
        )
        self.db.add(po)
        self.db.flush()
        po_item = WarehouseVendorPurchaseOrderItem(
            purchase_order_id=po.id,
            warehouse_product_id=t.warehouse_product_id,
            vendor_price_id=t.vendor_price_id,
            product_name_snapshot=t.product_name_snapshot,
            display_name_snapshot=t.display_name_snapshot,
            pack_type_snapshot=t.pack_type_snapshot,
            quantity_per_pack_snapshot=t.quantity_per_pack_snapshot,
            quantity_unit_snapshot=t.quantity_unit_snapshot,
            quantity=packs,
            unit_price=Decimal("1.00"),
            line_total=Decimal(packs),
        )
        self.db.add(po_item)
        self.db.flush()
        invoice = WarehouseVendorInvoice(
            purchase_order_id=po.id,
            vendor_id=po.vendor_id,
            uploaded_by_id=self.u["admin"].id,
            file_name="test.jpg",
            status="VALIDATED",
            invoice_number="INV-TEST",
            validation_summary={"product_mismatches": 0, "quantity_mismatches": 0, "price_mismatches": 0},
        )
        self.db.add(invoice)
        self.db.flush()
        self.db.add(
            WarehouseVendorInvoiceLine(
                invoice_id=invoice.id,
                purchase_order_item_id=po_item.id,
                warehouse_product_id=po_item.warehouse_product_id,
                invoice_product_name=po_item.product_name_snapshot,
                quantity=Decimal(invoice_packs if invoice_packs is not None else packs),
                unit_price=Decimal("1.00"),
                match_status="MATCHED",
            )
        )
        self.db.flush()
        self.db.expire_all()
        self.start = {
            where: get_stock_balance(self.db, where, self.item.id)
            for where in (self.here(), StockLocation.warehouse())
        }
        return po, po_item, invoice

    def here(self) -> StockLocation:
        return StockLocation.branch(self.branch_id)

    def stock(self, location=None) -> Decimal:
        """Stock added since the delivery was made (the switch adds opening stock)."""
        location = location or self.here()
        return get_stock_balance(self.db, location, self.item.id) - self.start.get(location, Decimal(0))

    def assertStatus(self, code, fn, *args, **kwargs):
        with self.assertRaises(HTTPException) as ctx:
            fn(*args, **kwargs)
        self.assertEqual(ctx.exception.status_code, code, ctx.exception.detail)

    def notifications_for(self, session_id):
        n = self.db.scalar(select(Notification).where(Notification.dedupe_key == f"DELIVERY_CONFIRMED:{session_id}"))
        if n is None:
            return None, set()
        ids = set(self.db.scalars(select(NotificationRecipient.recipient_user_id).where(NotificationRecipient.notification_id == n.id)))
        return n, ids

    # --- listing ------------------------------------------------------------------------

    def test_pending_list_by_location_and_mode(self) -> None:
        _po, po_item, invoice = self.make_delivery(packs=3)
        result = list_pending_deliveries(self.db, self.u["staff"], self.here())
        delivery = next(d for d in result.items if d.invoice_id == invoice.id)
        line = delivery.lines[0]
        self.assertEqual(line.purchase_order_item_id, po_item.id)
        self.assertEqual(line.expected_amount, 3 * self.item.pack_size)
        other = list_pending_deliveries(self.db, self.u["other_staff"])
        self.assertNotIn(invoice.id, {d.invoice_id for d in other.items})
        self._set_mode(StockMode.BARCODE)
        self.assertEqual(list_pending_deliveries(self.db, self.u["staff"]).items, [])

    def test_unvalidated_invoice_is_not_pending(self) -> None:
        _po, _po_item, invoice = self.make_delivery()
        invoice.status = "MISMATCH_FOUND"
        self.db.flush()
        ids = {d.invoice_id for d in list_pending_deliveries(self.db, self.u["staff"]).items}
        self.assertNotIn(invoice.id, ids)
        self.assertStatus(409, confirm_delivery, self.db, self.u["staff"], invoice.id, ConfirmDeliveryRequest())

    # --- confirming ---------------------------------------------------------------------

    def test_staff_confirms_everything_and_manager_is_told(self) -> None:
        po, po_item, invoice = self.make_delivery(packs=3)
        result = confirm_delivery(self.db, self.u["staff"], invoice.id, ConfirmDeliveryRequest())
        expected = 3 * self.item.pack_size
        self.assertEqual(self.stock(), expected)
        self.assertEqual(result.purchase_order_status, "RECEIVED")
        self.db.expire_all()
        self.assertEqual(self.db.get(WarehouseVendorPurchaseOrderItem, po_item.id).received_quantity, 3)
        session = self.db.get(WarehouseVendorReceivingSession, result.receiving_session_id)
        self.assertEqual((session.status, session.confirmed_via, session.received_by_id), ("QUANTITY_CONFIRMED", "APP", self.u["staff"].id))
        movement = self.db.scalar(select(StockMovement).where(StockMovement.invoice_id == invoice.id))
        self.assertEqual((movement.movement_type, movement.vendor_po_id), ("VENDOR_RECEIPT", po.id))
        note, recipients = self.notifications_for(session.id)
        self.assertEqual(note.severity, "INFO")
        self.assertIn(self.u["manager"].id, recipients)
        self.assertNotIn(self.u["staff"].id, recipients)
        # Confirmed deliveries leave the list and cannot be confirmed twice.
        self.assertNotIn(invoice.id, {d.invoice_id for d in list_pending_deliveries(self.db, self.u["staff"]).items})
        self.assertStatus(409, confirm_delivery, self.db, self.u["manager"], invoice.id, ConfirmDeliveryRequest())

    def test_short_delivery_with_expiry(self) -> None:
        po, po_item, invoice = self.make_delivery(packs=3)
        expected = 3 * self.item.pack_size
        arrived = expected - self.item.pack_size
        request = ConfirmDeliveryRequest(
            lines=[ConfirmDeliveryLine(purchase_order_item_id=po_item.id, received_quantity=arrived, expiry_date=date(2026, 12, 14))]
        )
        result = confirm_delivery(self.db, self.u["staff"], invoice.id, request)
        self.assertEqual(result.lines[0].short_amount, self.item.pack_size)
        self.assertEqual(result.purchase_order_status, "PARTIALLY_RECEIVED")
        self.assertEqual(self.stock(), arrived)
        movement = self.db.scalar(select(StockMovement).where(StockMovement.invoice_id == invoice.id))
        self.assertEqual(movement.expiry_date, date(2026, 12, 14))
        session = self.db.get(WarehouseVendorReceivingSession, result.receiving_session_id)
        line = session.lines[0]
        self.assertEqual((line.quantity_received, line.rejected_quantity, line.rejection_reason), (2, 1, "SHORT_DELIVERED"))
        self.assertEqual((line.expected_amount, line.received_amount), (expected, arrived))
        note, _ = self.notifications_for(session.id)
        self.assertEqual(note.severity, "WARNING")
        self.assertIn("short", note.message)

    def test_nothing_arrived_for_a_line(self) -> None:
        _po, po_item, invoice = self.make_delivery(packs=2)
        request = ConfirmDeliveryRequest(lines=[ConfirmDeliveryLine(purchase_order_item_id=po_item.id, received_quantity=0)])
        result = confirm_delivery(self.db, self.u["staff"], invoice.id, request)
        self.assertEqual(result.lines[0].received_amount, 0)
        self.assertEqual(self.stock(), 0)
        self.assertIsNone(self.db.scalar(select(StockMovement).where(StockMovement.invoice_id == invoice.id)))

    def test_guards(self) -> None:
        _po, _po_item, invoice = self.make_delivery()
        self.assertStatus(403, confirm_delivery, self.db, self.u["other_staff"], invoice.id, ConfirmDeliveryRequest())
        self.assertStatus(403, confirm_delivery, self.db, self.u["ops"], invoice.id, ConfirmDeliveryRequest())
        bad = ConfirmDeliveryRequest(lines=[ConfirmDeliveryLine(purchase_order_item_id=uuid.uuid4(), received_quantity=1)])
        self.assertStatus(422, confirm_delivery, self.db, self.u["staff"], invoice.id, bad)
        self.assertStatus(404, confirm_delivery, self.db, self.u["staff"], uuid.uuid4(), ConfirmDeliveryRequest())
        self._set_mode(StockMode.BARCODE)
        self.assertStatus(409, confirm_delivery, self.db, self.u["staff"], invoice.id, ConfirmDeliveryRequest())

    def test_warehouse_delivery_is_for_admins(self) -> None:
        _po, _po_item, invoice = self.make_delivery(branch_id=None, packs=2)
        self.assertStatus(403, confirm_delivery, self.db, self.u["manager"], invoice.id, ConfirmDeliveryRequest())
        self.assertNotIn(invoice.id, {d.invoice_id for d in list_pending_deliveries(self.db, self.u["manager"]).items})
        result = confirm_delivery(self.db, self.u["admin"], invoice.id, ConfirmDeliveryRequest())
        self.assertEqual(self.stock(StockLocation.warehouse()), 2 * self.item.pack_size)
        _note, recipients = self.notifications_for(result.receiving_session_id)
        self.assertNotIn(self.u["admin"].id, recipients)

    def test_barcode_receiving_is_blocked_in_quantity_mode(self) -> None:
        po, po_item, invoice = self.make_delivery()
        payload = ReceiveVendorPORequest(
            invoice_id=invoice.id,
            lines=[ReceiveVendorPOLineRequest(purchase_order_item_id=po_item.id, quantity_received=1)],
        )
        self.assertStatus(409, inventory_service.receive_branch_vendor_po, self.db, self.u["manager"], self.branch_id, po.id, payload)
        self.assertStatus(409, inventory_service.receive_vendor_po, self.db, self.u["admin"], po.id, payload)

    # --- MCP ----------------------------------------------------------------------------

    def call_tool(self, who, fn, **kwargs):
        token = mcp_server._current_user_id.set(self.u[who].id)
        try:
            with patch.object(mcp_server, "SessionLocal", lambda: contextlib.nullcontext(self.db)):
                return fn(**kwargs)
        finally:
            mcp_server._current_user_id.reset(token)

    def test_mcp_list_and_confirm_with_a_change(self) -> None:
        _po, po_item, invoice = self.make_delivery(packs=3)
        listed = self.call_tool("staff", mcp_server.list_pending_deliveries)
        delivery = next(d for d in listed["deliveries"] if d["delivery_id"] == str(invoice.id))
        self.assertEqual(delivery["lines"][0]["line_id"], str(po_item.id))
        arrived = float(2 * self.item.pack_size)
        out = self.call_tool(
            "staff",
            mcp_server.confirm_delivery,
            delivery_id=str(invoice.id),
            changes=[{"line_id": str(po_item.id), "received_quantity": arrived}],
            spoken_text="onion two packs matrame",
        )
        self.assertIn("short", out["added"][0])
        session = self.db.scalar(select(WarehouseVendorReceivingSession).where(WarehouseVendorReceivingSession.invoice_id == invoice.id))
        self.assertEqual((session.confirmed_via, session.spoken_text), ("CLAUDE", "onion two packs matrame"))
        with self.assertRaises(ToolError):
            self.call_tool("staff", mcp_server.confirm_delivery, delivery_id=str(invoice.id))
        with self.assertRaises(ToolError):
            self.call_tool("staff", mcp_server.confirm_delivery, delivery_id="nope")


if __name__ == "__main__":
    unittest.main()
