"""A Branch Manager's product setup (warehouse mode off) sets that branch's stock limits, which
Live Inventory reads. They used to stay on the product only, so Live Inventory said "Not set"."""

import unittest
from datetime import UTC, datetime
import uuid
from decimal import Decimal
from unittest.mock import patch

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import engine
from app.models.branch import Branch
from app.models.inventory import BranchStockLevel, BranchStockLimit, InventoryItem
from app.models.user import User, UserRole, UserStatus
from app.models.user_branch_assignment import UserBranchAssignment
from app.schemas.inventory import UpdateCartItemRequest, WarehouseSetupProductCreate, WarehouseSetupProductUpdate
from app.services import inventory_service
from tests.test_stock_ledger import _database_available


@unittest.skipUnless(_database_available(), "local Postgres not available")
class BranchProductLimitTests(unittest.TestCase):
    def setUp(self) -> None:
        self.connection = engine.connect()
        self.transaction = self.connection.begin()
        self.db = Session(bind=self.connection, join_transaction_mode="create_savepoint")
        tag = uuid.uuid4().hex[:6]
        self.branch = Branch(name=f"Limits {tag}", code=f"L{tag}", city="Berlin", country="Germany", timezone="Europe/Berlin")
        self.db.add(self.branch)
        self.db.flush()
        self.manager = User(full_name="Limit Manager", email=f"limits-{tag}@example.com", role=UserRole.BRANCH_MANAGER, status=UserStatus.ACTIVE, is_active=True)
        self.db.add(self.manager)
        self.db.flush()
        self.db.add(UserBranchAssignment(user_id=self.manager.id, branch_id=self.branch.id, is_primary=True))
        self.db.flush()
        self.tag = tag
        self.warehouse_off = patch.object(inventory_service, "is_warehouse_enabled", return_value=False)
        self.warehouse_off.start()

    def tearDown(self) -> None:
        self.warehouse_off.stop()
        self.db.close()
        self.transaction.rollback()
        self.connection.close()

    def limit(self, item_id):
        return self.db.scalar(select(BranchStockLimit).where(BranchStockLimit.item_id == item_id, BranchStockLimit.branch_id == self.branch.id))

    def test_create_and_update_set_the_branch_limits(self) -> None:
        product = inventory_service.create_warehouse_setup_product(self.db, self.manager, WarehouseSetupProductCreate(
            product_name=f"Rice {self.tag}", pack_type="Bag", quantity_per_pack=Decimal("10"), quantity_unit="KG",
            create_in_branch_inventory=True, min_stock=Decimal("5"), reorder_point=Decimal("10"), max_stock=Decimal("20"),
        ))
        limit = self.limit(product.branch_inventory_item_id)
        self.assertEqual((limit.min_stock, limit.reorder_point, limit.max_stock), (Decimal("5"), Decimal("10"), Decimal("20")))

        inventory_service.update_warehouse_setup_product(self.db, self.manager, product.id, WarehouseSetupProductUpdate(
            min_stock=Decimal("8"), reorder_point=Decimal("12"), max_stock=Decimal("30"),
        ))
        self.db.refresh(limit)
        self.assertEqual((limit.min_stock, limit.reorder_point, limit.max_stock), (Decimal("8"), Decimal("12"), Decimal("30")))


    def test_status_and_cart_use_current_limits_not_a_stored_status(self) -> None:
        """Like "abc" on Azure: stock was registered before the limits existed, so the stored
        status said UNKNOWN; once limits exist, Live Inventory and the cart must see LOW/CRITICAL."""
        item = InventoryItem(item_name=f"abc {self.tag}", pack_description="1 KG Bag", pack_size=Decimal("1"), unit="KG", price_per_unit=Decimal("0"), barcode=uuid.uuid4().hex[:20])
        self.db.add(item)
        self.db.flush()
        self.db.add(BranchStockLevel(branch_id=self.branch.id, item_id=item.id, current_quantity=Decimal("1"), status="UNKNOWN", updated_at=datetime.now(UTC)))
        self.db.add(BranchStockLimit(branch_id=self.branch.id, item_id=item.id, min_stock=Decimal("1"), reorder_point=Decimal("2"), max_stock=Decimal("4")))
        self.db.flush()

        levels = inventory_service.get_branch_stock_levels(self.db, self.manager, self.branch.id)
        row = next(level for level in levels.levels if level.item_id == item.id)
        self.assertEqual(row.status.value, "CRITICAL")  # 1 kg is at the minimum
        self.assertEqual(levels.summary.critical_count, 1)

        result = inventory_service.generate_replenishment_cart_for_branch(self.db, self.manager, self.branch.id)
        self.assertIsNotNone(result.cart)
        line = next(i for i in result.cart.items if i.item_id == item.id)
        self.assertEqual(line.suggested_units, 3)  # up to max 4 kg from 1 kg = 3 bags of 1 kg

        # The manager sets it to 0 packs (removes it), then presses Regenerate: it is still
        # needed, so it comes back (it used to stay removed for good: "No replenishment needed").
        inventory_service.update_replenishment_cart_item(self.db, self.manager, line.id, UpdateCartItemRequest(manager_units=0))
        again = inventory_service.generate_replenishment_cart_for_branch(self.db, self.manager, self.branch.id)
        self.assertIsNotNone(again.cart)
        back = next(i for i in again.cart.items if i.item_id == item.id)
        self.assertFalse(back.is_removed)
        self.assertEqual(back.suggested_units, 3)

    def test_editing_the_product_updates_the_branch_item(self) -> None:
        product = inventory_service.create_warehouse_setup_product(self.db, self.manager, WarehouseSetupProductCreate(
            product_name=f"Oil {self.tag}", pack_type="Tin", quantity_per_pack=Decimal("5"), quantity_unit="L",
            create_in_branch_inventory=True, min_stock=Decimal("5"), reorder_point=Decimal("10"), max_stock=Decimal("20"),
        ))
        inventory_service.update_warehouse_setup_product(self.db, self.manager, product.id, WarehouseSetupProductUpdate(
            product_name=f"Sunflower Oil {self.tag}", quantity_per_pack=Decimal("10"),
        ))
        item = self.db.get(InventoryItem, product.branch_inventory_item_id)
        self.db.refresh(item)
        self.assertEqual(item.item_name, f"Sunflower Oil {self.tag}")
        self.assertEqual(item.pack_size, Decimal("10"))
        self.assertEqual(item.pack_description, "10 L Tin")


if __name__ == "__main__":
    unittest.main()
