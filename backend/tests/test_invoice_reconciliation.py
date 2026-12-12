import unittest
from decimal import Decimal
from uuid import uuid4

from app.models.inventory import (
    WarehouseVendorInvoice,
    WarehouseVendorInvoiceLine,
    WarehouseVendorPurchaseOrderItem,
)
from app.services.inventory_service import (
    _invoice_validation_summary,
    _recalculate_invoice_line_status,
    _remove_replaced_missing_invoice_line,
)


class InvoiceReconciliationTests(unittest.TestCase):
    def test_zero_quantity_po_line_is_a_quantity_mismatch(self) -> None:
        po_item = WarehouseVendorPurchaseOrderItem(
            id=uuid4(),
            quantity=4,
            received_quantity=0,
            unit_price=Decimal("12.50"),
        )
        line = WarehouseVendorInvoiceLine(
            purchase_order_item=po_item,
            invoice_product_name="Missing from invoice",
            quantity=Decimal("0"),
            unit_price=Decimal("12.50"),
            line_total=Decimal("0"),
            currency="EUR",
        )

        _recalculate_invoice_line_status(line)

        self.assertEqual(line.mismatch_reasons, ["QUANTITY_MISMATCH"])
        self.assertEqual(line.match_status, "QUANTITY_MISMATCH")

    def test_mapping_ocr_line_removes_synthetic_missing_line(self) -> None:
        po_item_id = uuid4()
        mapped_line = WarehouseVendorInvoiceLine(
            invoice_product_name="Basmathi Rice 20kg",
            currency="EUR",
        )
        missing_line = WarehouseVendorInvoiceLine(
            purchase_order_item_id=po_item_id,
            invoice_product_name="Missing from invoice",
            currency="EUR",
        )
        invoice = WarehouseVendorInvoice(lines=[mapped_line, missing_line])

        _remove_replaced_missing_invoice_line(invoice, mapped_line, po_item_id)

        self.assertEqual(list(invoice.lines), [mapped_line])

    def test_vat_rates_are_informational_and_stated_amounts_are_summed(self) -> None:
        invoice = WarehouseVendorInvoice(
            subtotal=Decimal("360.00"),
            tax_total=Decimal("30.00"),
            grand_total=Decimal("425.00"),
            tax_breakdown=[
                {"rate": "7.000", "tax_amount": "30.00"},
                {"rate": "9.000", "tax_amount": "35.00"},
            ],
            lines=[
                WarehouseVendorInvoiceLine(line_total=Decimal("260.00"), match_status="MATCHED", currency="EUR"),
                WarehouseVendorInvoiceLine(line_total=Decimal("40.00"), match_status="MATCHED", currency="EUR"),
                WarehouseVendorInvoiceLine(line_total=Decimal("60.00"), match_status="MATCHED", currency="EUR"),
            ],
        )

        summary = _invoice_validation_summary(invoice)

        self.assertEqual(summary["stated_tax_total"], "65.00")
        self.assertEqual(summary["total_mismatches"], 0)
        self.assertEqual(summary["total_issue_details"], [])

    def test_gross_check_explains_net_plus_stated_vat_difference(self) -> None:
        invoice = WarehouseVendorInvoice(
            subtotal=Decimal("360.00"),
            grand_total=Decimal("420.00"),
            tax_breakdown=[
                {"rate": "7.000", "tax_amount": "30.00"},
                {"rate": "9.000", "tax_amount": "35.00"},
            ],
            lines=[
                WarehouseVendorInvoiceLine(line_total=Decimal("360.00"), match_status="MATCHED", currency="EUR"),
            ],
        )

        summary = _invoice_validation_summary(invoice)

        self.assertEqual(summary["total_mismatches"], 1)
        self.assertEqual(summary["calculated_grand_total"], "425.00")
        self.assertEqual(summary["total_issue_details"][0]["type"], "GROSS_TOTAL_MISMATCH")


if __name__ == "__main__":
    unittest.main()
