"""Recon: counting stock when staff are free (app/services/stock_recon_service.py)."""

import unittest
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import select

import app.mcp_server as mcp_server
from app.models.notification import Notification, NotificationRecipient
from app.models.stock_ledger import StockBalance, StockCount, StockMovement
from app.services.stock_ledger_service import StockLocation
from app.services.stock_recon_service import list_counts, list_recon_items, submit_count
from tests import test_stock_usage as usage_tests


class StockReconTests(usage_tests.StockUsageTests):
    """Stock starts at 20 at staff02's branch (see StockUsageTests.setUp)."""

    def count(self, who="staff", **kwargs):
        kwargs.setdefault("counted_quantity", Decimal("20"))
        return submit_count(self.db, self.u[who], self.here, self.item.id, **kwargs)

    def alert_recipients(self, count):
        n = self.db.scalar(select(Notification).where(Notification.dedupe_key == f"RECON_DIFFERENCE:{count.id}"))
        if n is None:
            return None
        return set(self.db.scalars(select(NotificationRecipient.recipient_user_id).where(NotificationRecipient.notification_id == n.id)))

    def test_matching_count_is_kept_without_a_movement(self) -> None:
        count = self.count()
        self.assertEqual((count.difference, count.movement_id, count.alerted), (0, None, False))
        self.assertEqual(self.stock(), Decimal("20"))
        balance = self.db.scalar(select(StockBalance).where(StockBalance.item_id == self.item.id, StockBalance.branch_id == self.branch_id))
        self.assertIsNotNone(balance.last_counted_at)
        self.assertEqual(balance.last_counted_by_id, self.u["staff"].id)

    def test_small_difference_corrects_stock_without_alert(self) -> None:
        count = self.count(counted_quantity=Decimal("17"))  # 15% less
        self.assertEqual((count.difference, count.difference_percent, count.alerted), (Decimal("-3"), Decimal("15"), False))
        self.assertEqual(self.stock(), Decimal("17"))
        movement = self.db.get(StockMovement, count.movement_id)
        self.assertEqual((movement.movement_type, movement.quantity), ("RECON_ADJUST", Decimal("-3")))
        self.assertIsNone(self.alert_recipients(count))

    def test_thirty_percent_alerts_the_manager_not_the_counter(self) -> None:
        count = self.count(counted_quantity=Decimal("14"))  # exactly 30% less
        self.assertTrue(count.alerted)
        recipients = self.alert_recipients(count)
        self.assertIn(self.u["manager"].id, recipients)
        self.assertNotIn(self.u["staff"].id, recipients)
        self.assertEqual(self.stock(), Decimal("14"))

    def test_more_than_expected_also_alerts(self) -> None:
        count = self.count(counted_quantity=Decimal("30"))  # 50% more
        self.assertTrue(count.alerted)
        self.assertEqual(self.stock(), Decimal("30"))

    def test_nothing_expected_has_no_percentage(self) -> None:
        self.count(counted_quantity=Decimal("0"))
        count = self.count(counted_quantity=Decimal("8"))
        self.assertEqual((count.expected_quantity, count.difference_percent, count.alerted), (0, None, False))
        self.assertEqual(self.stock(), Decimal("8"))

    def test_packs_and_rules(self) -> None:
        count = self.count(counted_quantity=None, counted_packs=2)
        self.assertEqual(count.counted_quantity, 2 * self.item.pack_size)
        self.assertStatus(400, self.count, counted_quantity=Decimal("1"), counted_packs=1)
        self.assertStatus(400, self.count, counted_quantity=Decimal("-1"))
        self.assertStatus(403, self.count, who="other_staff")
        self.assertStatus(403, self.count, who="ops")
        self.assertStatus(403, submit_count, self.db, self.u["staff"], StockLocation.warehouse(), self.item.id, counted_quantity=Decimal("1"))

    def test_suggestions_put_never_counted_and_used_items_first(self) -> None:
        result = list_recon_items(self.db, self.u["staff"], self.here, count=10)
        self.assertLessEqual(len(result.items), 10)
        self.assertEqual(result.alert_percent, 30)
        self.count()  # counted just now: should drop below items never counted
        after = list_recon_items(self.db, self.u["staff"], self.here, count=50)
        ids = [item.item_id for item in after.items]
        counted = next(item for item in after.items if item.item_id == self.item.id)
        self.assertFalse(counted.count_due)
        if len(ids) > 1:
            self.assertEqual(ids[-1], self.item.id)
        self.assertEqual(after.count_due_total, result.count_due_total - 1)

    def test_undone_usage_does_not_count_as_used(self) -> None:
        from app.services.stock_usage_service import undo_movement

        kept = self.use(quantity=Decimal("2"))
        undone = self.use(quantity=Decimal("5"))
        undo_movement(self.db, self.u["staff"], undone.id)
        self.assertIsNotNone(kept)
        items = list_recon_items(self.db, self.u["staff"], self.here, count=10).items
        mine = next((item for item in items if item.item_id == self.item.id), None)
        if mine is not None:
            self.assertEqual(mine.used_since_count, Decimal("2"))

    def test_report_lists_counts_newest_first(self) -> None:
        first = self.count(counted_quantity=Decimal("20"))
        # Both counts share one test transaction (same now()); make the first clearly older.
        self.db.get(StockCount, first.id).created_at -= timedelta(minutes=1)
        self.db.flush()
        self.count(counted_quantity=Decimal("12"))
        report = list_counts(self.db, self.u["manager"], self.here)
        self.assertEqual([c.counted_quantity for c in report.items[:2]], [Decimal("12"), Decimal("20")])
        only = list_counts(self.db, self.u["ops"], self.here, only_differences=True)
        self.assertTrue(all(c.difference != 0 for c in only.items))
        self.assertStatus(403, list_counts, self.db, self.u["other_staff"], self.here)

    def test_mcp_recon(self) -> None:
        items = self.call_tool("staff", mcp_server.get_recon_items, count=3)
        self.assertLessEqual(len(items["items"]), 3)
        out = self.call_tool("staff", mcp_server.submit_count, item_id=str(self.item.id), counted_quantity=12, spoken_text="12 kg rice")
        self.assertTrue(out["big_difference"])
        self.assertIn("less", out["result"])
        saved = self.db.scalar(select(StockCount).order_by(StockCount.created_at.desc()))
        self.assertEqual((saved.source, saved.spoken_text), ("CLAUDE", "12 kg rice"))


# Reuse the usage fixtures, but do not run the usage tests a second time.
for _name in dir(usage_tests.StockUsageTests):
    if _name.startswith("test_") and _name not in StockReconTests.__dict__:
        setattr(StockReconTests, _name, None)


if __name__ == "__main__":
    unittest.main()
