import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock

from app.services.app_settings_service import (
    _VENDOR_PO_TERMINAL_STATUSES,
    get_app_settings,
    update_warehouse_enabled,
)


class AppSettingsServiceTests(unittest.TestCase):
    def test_missing_setting_follows_warehouse_availability(self) -> None:
        # A fresh database has no rows: warehouse is on only when the feature is available.
        from unittest.mock import patch

        from app.core.config import settings as app_config

        db = MagicMock()
        db.execute.return_value.scalars.return_value.all.return_value = []

        with patch.object(app_config, "WAREHOUSE_MODE_AVAILABLE", False):
            self.assertFalse(get_app_settings(db).warehouse_enabled)
        with patch.object(app_config, "WAREHOUSE_MODE_AVAILABLE", True):
            self.assertTrue(get_app_settings(db).warehouse_enabled)

    def test_partially_received_purchase_order_is_not_terminal(self) -> None:
        self.assertNotIn("PARTIALLY_RECEIVED", _VENDOR_PO_TERMINAL_STATUSES)

    def test_same_state_update_is_idempotent(self) -> None:
        db = MagicMock()
        db.execute.return_value.scalars.return_value.all.return_value = [
            SimpleNamespace(key="warehouse_enabled", value="true")
        ]
        actor = SimpleNamespace(email="admin@example.com")

        settings = update_warehouse_enabled(db, actor, True)

        self.assertTrue(settings.warehouse_enabled)
        db.commit.assert_not_called()
        self.assertEqual(db.execute.call_count, 1)


class NextVersionLockTests(unittest.TestCase):
    """Warehouse mode and barcode stock are locked until the next version."""

    def _patch(self, **payload):
        from fastapi import HTTPException

        from app.api.app_settings import patch_app_settings
        from app.schemas.app_settings import AppSettingsUpdate

        db = MagicMock()
        db.execute.return_value.scalars.return_value.all.return_value = [
            SimpleNamespace(key="warehouse_enabled", value="false"),
            SimpleNamespace(key="stock_mode", value="QUANTITY"),
        ]
        try:
            patch_app_settings(AppSettingsUpdate(**payload), db=db, current_user=SimpleNamespace(email="a@b"))
        except HTTPException as exc:
            return exc
        return None

    def test_turning_warehouse_on_is_refused(self) -> None:
        exc = self._patch(warehouse_enabled=True)
        self.assertEqual(exc.status_code, 409)
        self.assertIn("next version", exc.detail)

    def test_switching_to_barcode_is_refused(self) -> None:
        exc = self._patch(stock_mode="BARCODE")
        self.assertEqual(exc.status_code, 409)
        self.assertIn("next version", exc.detail)

    def test_settings_say_both_are_locked(self) -> None:
        db = MagicMock()
        db.execute.return_value.scalars.return_value.all.return_value = []
        settings = get_app_settings(db)
        self.assertFalse(settings.warehouse_available)
        self.assertFalse(settings.barcode_available)


if __name__ == "__main__":
    unittest.main()
