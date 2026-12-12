"""A Branch Manager's product setup (warehouse mode off) sets that branch's stock limits, which
Live Inventory reads. They used to stay on the product only, so Live Inventory said "Not set"."""

import unittest
import uuid
from decimal import Decimal
from unittest.mock import patch

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import engine
from app.models.branch import Branch
from app.models.inventory import BranchStockLimit
from app.models.user import User, UserRole, UserStatus
from app.models.user_branch_assignment import UserBranchAssignment
from app.schemas.inventory import WarehouseSetupProductCreate, WarehouseSetupProductUpdate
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


if __name__ == "__main__":
    unittest.main()
