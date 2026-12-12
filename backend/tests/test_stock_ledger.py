"""Stock ledger (quantity stock mode, step 1) against the real local Postgres.

Each test runs inside a transaction that is rolled back at the end, so the database is left
exactly as it was (service `commit()` calls only release a savepoint). The tests use an
existing branch, item and user from the local database and are skipped if there are none.

Run from the backend folder:  .venv/bin/python -m unittest tests.test_stock_ledger -v
"""

import unittest
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.db.session import engine
from app.models.branch import Branch
from app.models.inventory import BranchStockLevel, InventoryItem
from app.models.stock_ledger import (
    StockCount,
    StockBalance,
    StockLocationType,
    StockMovement,
    StockMovementType as T,
)
from app.models.user import User, UserRole
from app.schemas.app_settings import AppSettingsUpdate, StockMode
from app.services import app_settings_service
from app.services.stock_ledger_service import (
    StockLocation,
    apply_opening_balances,
    barcode_stock_snapshot,
    get_stock_balance,
    rebuild_stock_balances,
    record_stock_movement,
    undo_stock_movement,
)


def _database_available() -> bool:
    try:
        with engine.connect():
            return True
    except OperationalError:
        return False


@unittest.skipUnless(_database_available(), "local Postgres not available")
class StockLedgerTests(unittest.TestCase):
    def setUp(self) -> None:
        self.connection = engine.connect()
        self.transaction = self.connection.begin()
        self.db = Session(bind=self.connection, join_transaction_mode="create_savepoint")
        self.branch = self.db.scalar(select(Branch).limit(1))
        items = self.db.scalars(select(InventoryItem).order_by(InventoryItem.item_name).limit(2)).all()
        self.user = self.db.scalar(select(User).where(User.role == UserRole.SUPER_ADMIN).limit(1))
        if self.branch is None or len(items) < 2 or self.user is None:
            self.skipTest("needs a branch, two inventory items and a super admin")
        self.item, self.item2 = items
        self.here = StockLocation.branch(self.branch.id)
        # Start every test from a clean ledger inside the rolled-back transaction.
        self.db.query(StockCount).delete()  # counts point at movements
        self.db.query(StockMovement).delete()
        self.db.query(StockBalance).delete()
        # These tests start in barcode mode, whatever mode the database is in.
        app_settings_service._upsert_setting(
            self.db, app_settings_service.STOCK_MODE_KEY, StockMode.BARCODE.value, self.user.email
        )
        self.db.flush()

    def tearDown(self) -> None:
        self.db.close()
        self.transaction.rollback()
        self.connection.close()

    def move(self, quantity, kind, location=None, item=None):
        return record_stock_movement(
            self.db,
            location=location or self.here,
            item_id=(item or self.item).id,
            quantity=quantity,
            movement_type=kind,
            actor_user=self.user,
        )

    def balance(self, location=None, item=None) -> Decimal:
        return get_stock_balance(self.db, location or self.here, (item or self.item).id)

    # --- balance math -------------------------------------------------------------------

    def test_movements_add_up_with_decimals(self) -> None:
        self.move(10, T.VENDOR_RECEIPT)
        self.move("-2.5", T.USED)
        self.move("-0.25", T.WASTE)
        self.assertEqual(self.balance(), Decimal("7.250"))

    def test_branch_stock_level_follows_the_balance(self) -> None:
        self.move(8, T.VENDOR_RECEIPT)
        self.move(-3, T.USED)
        level = self.db.scalar(
            select(BranchStockLevel).where(
                BranchStockLevel.branch_id == self.branch.id,
                BranchStockLevel.item_id == self.item.id,
            )
        )
        self.assertEqual(level.current_quantity, Decimal("5"))
        self.assertIsNotNone(level.status)

    def test_stock_can_go_negative_and_recon_fixes_it(self) -> None:
        self.move(-2, T.USED)
        self.assertEqual(self.balance(), Decimal("-2"))
        self.move(5, T.RECON_ADJUST)
        self.assertEqual(self.balance(), Decimal("3"))

    def test_locations_and_items_are_kept_apart(self) -> None:
        warehouse = StockLocation.warehouse()
        self.move(4, T.VENDOR_RECEIPT, location=warehouse)
        self.move(6, T.VENDOR_RECEIPT, location=warehouse)
        self.move(1, T.VENDOR_RECEIPT)
        self.move(9, T.VENDOR_RECEIPT, item=self.item2)
        self.assertEqual(self.balance(warehouse), Decimal("10"))
        self.assertEqual(self.balance(), Decimal("1"))
        self.assertEqual(self.balance(item=self.item2), Decimal("9"))
        warehouse_rows = self.db.scalar(
            select(func.count()).select_from(StockBalance).where(
                StockBalance.location_type == StockLocationType.WAREHOUSE.value,
                StockBalance.item_id == self.item.id,
            )
        )
        self.assertEqual(warehouse_rows, 1, "warehouse (branch_id NULL) must have one row per item")

    # --- validation ---------------------------------------------------------------------

    def test_wrong_signs_and_zero_are_refused(self) -> None:
        for quantity, kind in [(2, T.USED), (2, T.WASTE), (-2, T.VENDOR_RECEIPT), (-1, T.TRANSFER_IN), (3, T.TRANSFER_OUT), (0, T.RECON_ADJUST)]:
            with self.subTest(kind=kind, quantity=quantity), self.assertRaises(HTTPException) as ctx:
                self.move(quantity, kind)
            self.assertEqual(ctx.exception.status_code, 400)

    def test_bad_locations_are_refused(self) -> None:
        with self.assertRaises(ValueError):
            self.move(1, T.VENDOR_RECEIPT, location=StockLocation(StockLocationType.WAREHOUSE, self.branch.id))
        with self.assertRaises(ValueError):
            self.move(1, T.VENDOR_RECEIPT, location=StockLocation(StockLocationType.BRANCH, None))

    # --- undo ---------------------------------------------------------------------------

    def test_undo_reverses_once(self) -> None:
        self.move(10, T.VENDOR_RECEIPT)
        used = self.move(-2, T.USED)
        undo = undo_stock_movement(self.db, used.id, actor_user=self.user)
        self.assertEqual(undo.quantity, Decimal("2"))
        self.assertEqual(undo.reverses_movement_id, used.id)
        self.assertEqual(self.balance(), Decimal("10"))
        with self.assertRaises(HTTPException) as again:
            undo_stock_movement(self.db, used.id, actor_user=self.user)
        self.assertEqual(again.exception.status_code, 409)

    def test_undo_and_opening_cannot_be_undone(self) -> None:
        opening = self.move(5, T.OPENING)
        used = self.move(-1, T.USED)
        undo = undo_stock_movement(self.db, used.id, actor_user=self.user)
        for movement in (opening, undo):
            with self.subTest(kind=movement.movement_type), self.assertRaises(HTTPException) as ctx:
                undo_stock_movement(self.db, movement.id, actor_user=self.user)
            self.assertEqual(ctx.exception.status_code, 400)

    # --- rebuild ------------------------------------------------------------------------

    def test_rebuild_finds_and_repairs_a_wrong_balance(self) -> None:
        self.move(7, T.VENDOR_RECEIPT)
        self.move(-2, T.USED)
        self.assertEqual(rebuild_stock_balances(self.db), 0)
        row = self.db.scalar(select(StockBalance).where(StockBalance.item_id == self.item.id))
        row.quantity = Decimal("99")
        self.db.flush()
        self.assertEqual(rebuild_stock_balances(self.db), 1)
        self.assertEqual(self.balance(), Decimal("5"))

    # --- opening balances and the mode switch -------------------------------------------

    def test_opening_balances_match_barcode_stock_and_are_idempotent(self) -> None:
        self.move(3, T.VENDOR_RECEIPT, item=self.item2)  # a leftover balance with no barcode stock
        apply_opening_balances(self.db, self.user)
        snapshot = barcode_stock_snapshot(self.db)
        for location, items in snapshot.items():
            for item_id, quantity in items.items():
                self.assertEqual(get_stock_balance(self.db, location, item_id), quantity.quantize(Decimal("0.001")))
        expected_item2 = snapshot.get(self.here, {}).get(self.item2.id, Decimal("0"))
        self.assertEqual(self.balance(item=self.item2), expected_item2)
        self.assertEqual(apply_opening_balances(self.db, self.user), 0, "second run must change nothing")

    def test_switching_modes(self) -> None:
        with patch.object(app_settings_service, "_stock_mode_blockers", return_value=[]):
            result = app_settings_service.update_stock_mode(self.db, self.user, StockMode.QUANTITY)
            self.assertEqual(result.stock_mode, StockMode.QUANTITY)
            self.assertTrue(app_settings_service.is_quantity_stock_mode(self.db))
            result = app_settings_service.update_stock_mode(self.db, self.user, StockMode.BARCODE)
            self.assertEqual(result.stock_mode, StockMode.BARCODE)

    def test_switch_is_refused_while_something_is_in_flight(self) -> None:
        with patch.object(app_settings_service, "_stock_mode_blockers", return_value=["1 order in transit"]):
            with self.assertRaises(HTTPException) as ctx:
                app_settings_service.update_stock_mode(self.db, self.user, StockMode.QUANTITY)
        self.assertEqual(ctx.exception.status_code, 409)
        self.assertEqual(app_settings_service.get_stock_mode(self.db), StockMode.BARCODE)
        self.assertEqual(self.db.scalar(select(func.count()).select_from(StockMovement)), 0)

    def test_api_keeps_quantity_mode_closed_when_flag_is_off(self) -> None:
        from app.api.app_settings import patch_app_settings
        from app.core.config import settings

        with patch.object(settings, "QUANTITY_STOCK_MODE_ENABLED", False), self.assertRaises(HTTPException) as ctx:
            patch_app_settings(AppSettingsUpdate(stock_mode=StockMode.QUANTITY), self.db, self.user)
        self.assertEqual(ctx.exception.status_code, 409)
        self.assertEqual(app_settings_service.get_stock_mode(self.db), StockMode.BARCODE)


class AppSettingsReadTests(unittest.TestCase):
    def test_unknown_or_missing_stock_mode_falls_back_to_release_default(self) -> None:
        # Barcode ships in the next version: while it is unavailable the default is quantity.
        from unittest.mock import MagicMock, patch

        from app.core.config import settings as app_config

        db = MagicMock()
        db.execute.return_value.scalars.return_value.all.return_value = [
            SimpleNamespace(key="stock_mode", value="nonsense"),
            SimpleNamespace(key="warehouse_enabled", value="False"),
        ]
        with patch.object(app_config, "BARCODE_MODE_AVAILABLE", False), patch.object(
            app_config, "QUANTITY_STOCK_MODE_ENABLED", True
        ):
            settings = app_settings_service.get_app_settings(db)
            self.assertEqual(settings.stock_mode, StockMode.QUANTITY)
            self.assertFalse(settings.warehouse_enabled)
        with patch.object(app_config, "BARCODE_MODE_AVAILABLE", True):
            self.assertEqual(app_settings_service.get_app_settings(db).stock_mode, StockMode.BARCODE)
        db.execute.return_value.scalars.return_value.all.return_value = []
        with patch.object(app_config, "BARCODE_MODE_AVAILABLE", False), patch.object(
            app_config, "QUANTITY_STOCK_MODE_ENABLED", True
        ):
            self.assertEqual(app_settings_service.get_app_settings(db).stock_mode, StockMode.QUANTITY)


if __name__ == "__main__":
    unittest.main()
