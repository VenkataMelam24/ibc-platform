"""Closing a vendor PO whose rest is not coming (app/services/vendor_po_close_service.py)."""

import unittest

from sqlalchemy import select

from app.models.audit_log import AuditLog
from app.models.user import User
from app.schemas.stock import ConfirmDeliveryLine, ConfirmDeliveryRequest
from app.services.stock_delivery_service import confirm_delivery, list_pending_deliveries
from app.services.vendor_po_close_service import close_purchase_order
from tests import test_stock_delivery as delivery_tests


class VendorPOCloseTests(delivery_tests.StockDeliveryTests):
    def short_delivery(self):
        po, po_item, invoice = self.make_delivery(packs=3)
        request = ConfirmDeliveryRequest(
            lines=[ConfirmDeliveryLine(purchase_order_item_id=po_item.id, received_quantity=self.item.pack_size)]
        )
        confirm_delivery(self.db, self.u["staff"], invoice.id, request)
        self.db.refresh(po)
        self.assertEqual(po.status, "PARTIALLY_RECEIVED")
        return po

    def test_manager_closes_a_partly_received_order(self) -> None:
        po = self.short_delivery()
        stock = self.stock()
        result = close_purchase_order(self.db, self.u["manager"], po.id, "vendor has no more rice")
        self.assertEqual(result.status, "CLOSED")
        self.db.refresh(po)
        self.assertEqual(po.status, "CLOSED")
        self.assertIsNotNone(po.closed_at)
        self.assertIn("vendor has no more rice", po.notes)
        self.assertEqual(self.stock(), stock)  # closing never changes stock
        audit = self.db.scalar(
            select(AuditLog).where(AuditLog.action == "VENDOR_PO_CLOSED", AuditLog.entity_id == str(po.id))
        )
        self.assertEqual(audit.actor_user_id, self.u["manager"].id)
        self.assertStatus(409, close_purchase_order, self.db, self.u["manager"], po.id, "again")

    def test_nothing_received_means_cancelled(self) -> None:
        po, _po_item, invoice = self.make_delivery(packs=2)
        invoice.status = "UPLOADED"  # not a pending delivery any more
        self.db.flush()
        result = close_purchase_order(self.db, self.u["admin"], po.id, "ordered by mistake")
        self.assertEqual(result.status, "CANCELLED")

    def test_who_can_close(self) -> None:
        po = self.short_delivery()
        self.assertStatus(403, close_purchase_order, self.db, self.u["staff"], po.id, "not coming")
        self.assertStatus(403, close_purchase_order, self.db, self.u["ops"], po.id, "not coming")
        other_manager = self.db.scalar(select(User).where(User.email == "branchmanager02@ibc.com"))
        if other_manager is not None:
            self.assertStatus(403, close_purchase_order, self.db, other_manager, po.id, "not coming")
        self.assertStatus(400, close_purchase_order, self.db, self.u["manager"], po.id, "  ")

    def test_pending_delivery_blocks_closing(self) -> None:
        po, _po_item, invoice = self.make_delivery(packs=2)
        self.assertIn(invoice.id, {d.invoice_id for d in list_pending_deliveries(self.db, self.u["staff"]).items})
        self.assertStatus(409, close_purchase_order, self.db, self.u["manager"], po.id, "not coming")


# Reuse the delivery fixtures, but do not run the delivery tests a second time.
for _name in dir(delivery_tests.StockDeliveryTests):
    if _name.startswith("test_") and _name not in VendorPOCloseTests.__dict__:
        setattr(VendorPOCloseTests, _name, None)


if __name__ == "__main__":
    unittest.main()
