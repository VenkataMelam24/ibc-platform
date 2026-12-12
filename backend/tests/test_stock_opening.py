"""Opening stock: a new branch registers the stock it already has, once per item.

Runs against the local Postgres inside a rolled-back transaction with its own branch, users and
items, so it does not depend on local test data.
"""

import unittest
import uuid
from decimal import Decimal
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.db.session import engine
from app.models.branch import Branch
from app.models.inventory import InventoryItem
from app.models.stock_ledger import StockCount, StockMovement, StockMovementType
from app.models.user import User, UserRole, UserStatus
from app.models.user_branch_assignment import UserBranchAssignment
from app.schemas.stock import OpeningStockLine
from app.services import stock_opening_service as opening
from app.services.stock_ledger_service import StockLocation, get_stock_balance, record_stock_movement
from tests.test_stock_ledger import _database_available


@unittest.skipUnless(_database_available(), "local Postgres not available")
class OpeningStockTests(unittest.TestCase):
    def setUp(self) -> None:
        self.connection = engine.connect()
        self.transaction = self.connection.begin()
        self.db = Session(bind=self.connection, join_transaction_mode="create_savepoint")
        tag = uuid.uuid4().hex[:6]
        self.branch = Branch(name=f"Test Branch {tag}", code=f"T{tag}", city="Berlin", country="Germany", timezone="Europe/Berlin")
        self.db.add(self.branch)
        self.db.flush()
        self.manager = self._user(UserRole.BRANCH_MANAGER, tag)
        self.staff = self._user(UserRole.STAFF, tag)
        self.rice = self._item(f"Rice {tag}", "KG", "10")
        self.tins = self._item(f"Tomato tins {tag}", "TINS", "6")
        self.here = StockLocation.branch(self.branch.id)
        self.quantity_mode = patch("app.services.stock_opening_service.ensure_quantity_mode", lambda db: None)
        self.quantity_mode.start()

    def tearDown(self) -> None:
        self.quantity_mode.stop()
        self.db.close()
        self.transaction.rollback()
        self.connection.close()

    def _user(self, role, tag):
        user = User(full_name=f"{role.value} {tag}", email=f"{role.value.lower()}-{tag}@example.com", role=role, status=UserStatus.ACTIVE, is_active=True)
        self.db.add(user)
        self.db.flush()
        self.db.add(UserBranchAssignment(user_id=user.id, branch_id=self.branch.id, is_primary=True))
        self.db.flush()
        return user

    def _item(self, name, unit, pack):
        item = InventoryItem(item_name=name, pack_description=f"{pack} {unit} pack", pack_size=Decimal(pack), unit=unit, price_per_unit=Decimal("0"), barcode=uuid.uuid4().hex[:20])
        self.db.add(item)
        self.db.flush()
        return item

    def status(self, item):
        result = opening.list_opening_items(self.db, self.manager, self.here)
        return next(i for i in result.items if i.item_id == item.id)

    def test_new_items_start_unregistered_and_register_once(self) -> None:
        self.assertFalse(self.status(self.rice).registered)
        count = opening.register_opening_stock(self.db, self.manager, self.here, self.rice.id, quantity=Decimal("25"))
        self.assertEqual(count.counted_quantity, Decimal("25"))
        self.assertEqual(get_stock_balance(self.db, self.here, self.rice.id), Decimal("25"))
        movement = self.db.get(StockMovement, count.movement_id)
        self.assertEqual(movement.movement_type, StockMovementType.OPENING.value)
        self.assertTrue(self.status(self.rice).registered)
        self.assertFalse(count.alerted)
        # A second registration is refused: from now on a recon count corrects it.
        with self.assertRaises(HTTPException) as ctx:
            opening.register_opening_stock(self.db, self.manager, self.here, self.rice.id, quantity=Decimal("30"))
        self.assertEqual(ctx.exception.status_code, 409)
        self.assertIn("recon count", ctx.exception.detail)

    def test_packs_and_zero(self) -> None:
        opening.register_opening_stock(self.db, self.manager, self.here, self.rice.id, packs=3)
        self.assertEqual(get_stock_balance(self.db, self.here, self.rice.id), Decimal("30"))
        zero = opening.register_opening_stock(self.db, self.manager, self.here, self.tins.id, quantity=Decimal("0"))
        self.assertIsNone(zero.movement_id)  # nothing moved, but it counts as registered
        self.assertTrue(self.status(self.tins).registered)

    def test_counted_units_need_whole_numbers(self) -> None:
        with self.assertRaises(HTTPException):
            opening.register_opening_stock(self.db, self.manager, self.here, self.tins.id, quantity=Decimal("2.5"))

    def test_item_with_history_is_already_registered(self) -> None:
        record_stock_movement(self.db, location=self.here, item_id=self.rice.id, quantity=Decimal("10"), movement_type=StockMovementType.VENDOR_RECEIPT, actor_user=self.manager)
        self.db.flush()
        self.assertTrue(self.status(self.rice).registered)
        with self.assertRaises(HTTPException) as ctx:
            opening.register_opening_stock(self.db, self.manager, self.here, self.rice.id, quantity=Decimal("5"))
        self.assertEqual(ctx.exception.status_code, 409)

    def test_form_registers_all_or_nothing(self) -> None:
        opening.register_opening_stock(self.db, self.manager, self.here, self.rice.id, quantity=Decimal("5"))
        with self.assertRaises(HTTPException):
            opening.register_opening_stock_lines(self.db, self.manager, self.here, [
                OpeningStockLine(item_id=self.tins.id, quantity=Decimal("12")),
                OpeningStockLine(item_id=self.rice.id, quantity=Decimal("7")),  # already registered
            ])
        self.db.rollback()
        self.assertFalse(self.status(self.tins).registered)  # the good line was not saved either
        counts = opening.register_opening_stock_lines(self.db, self.manager, self.here, [OpeningStockLine(item_id=self.tins.id, quantity=Decimal("12"))])
        self.assertEqual(len(counts), 1)
        self.assertEqual(get_stock_balance(self.db, self.here, self.tins.id), Decimal("12"))

    def test_only_managers_and_admins(self) -> None:
        with self.assertRaises(HTTPException) as ctx:
            opening.register_opening_stock(self.db, self.staff, self.here, self.rice.id, quantity=Decimal("5"))
        self.assertEqual(ctx.exception.status_code, 403)
        other = Branch(name="Other", code=f"O{uuid.uuid4().hex[:5]}", city="Berlin", country="Germany", timezone="Europe/Berlin")
        self.db.add(other)
        self.db.flush()
        with self.assertRaises(HTTPException) as ctx:
            opening.register_opening_stock(self.db, self.manager, StockLocation.branch(other.id), self.rice.id, quantity=Decimal("5"))
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertEqual(self.db.query(StockCount).filter(StockCount.branch_id == other.id).count(), 0)


if __name__ == "__main__":
    unittest.main()
