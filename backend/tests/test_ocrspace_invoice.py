import unittest

from app.services.inventory_service import (
    InvoiceValidationError,
    _extract_invoice_items_from_markdown_tables,
    _extract_invoice_tax_breakdown_from_markdown_tables,
    _parse_invoice_raw_text,
    _parse_ocrspace_invoice_payload,
)


class OCRSpaceInvoiceTests(unittest.TestCase):
    def test_parses_engine_three_markdown_invoice_table(self) -> None:
        payload = {
            "OCRExitCode": 1,
            "IsErroredOnProcessing": False,
            "ProcessingTimeInMilliseconds": "1250",
            "ParsedResults": [
                {
                    "ParsedText": (
                        "Invoice Number: INV-42\n"
                        "| Item No | Product Name | Qty | Unit Price | Line Total |\n"
                        "| --- | --- | ---: | ---: | ---: |\n"
                        "| 1 | Basmathi rice bag | 13 | €12.50 | €162.50 |\n"
                        "| 2 | Chicken | 4 | €8.00 | €32.00 |\n"
                        "| | Grand Total | | | €194.50 |"
                    )
                }
            ],
        }

        parsed = _parse_ocrspace_invoice_payload(payload)

        self.assertEqual(parsed["source"], "ocrspace_engine_3")
        self.assertEqual(len(parsed["invoice_items"]), 2)
        self.assertEqual(parsed["invoice_items"][0]["name"], "Basmathi rice bag")
        self.assertEqual(parsed["invoice_items"][0]["quantity"], "13.000")
        self.assertEqual(parsed["invoice_items"][0]["line_total"], "162.50")

    def test_derives_unit_price_when_table_only_has_amount(self) -> None:
        items = _extract_invoice_items_from_markdown_tables(
            "| Description | Quantity | Amount |\n"
            "| --- | ---: | ---: |\n"
            "| Garlic | 5 | 15.00 |"
        )

        self.assertEqual(items[0]["unit_price"], "3.00")

    def test_rejects_errored_response(self) -> None:
        with self.assertRaisesRegex(InvoiceValidationError, "quota exceeded"):
            _parse_ocrspace_invoice_payload(
                {
                    "IsErroredOnProcessing": True,
                    "ErrorMessage": ["quota exceeded"],
                }
            )

    def test_parses_multiple_invoice_tax_rates(self) -> None:
        breakdown = _extract_invoice_tax_breakdown_from_markdown_tables(
            "| VAT Rate | Net Amount | Tax Amount | Gross Amount |\n"
            "| --- | ---: | ---: | ---: |\n"
            "| 7% | 100.00 | 7.00 | 107.00 |\n"
            "| 19% | 200.00 | 38.00 | 238.00 |"
        )

        self.assertEqual(
            breakdown,
            [
                {"rate": "7.000", "taxable_amount": "100.00", "tax_amount": "7.00", "gross_amount": "107.00"},
                {"rate": "19.000", "taxable_amount": "200.00", "tax_amount": "38.00", "gross_amount": "238.00"},
            ],
        )

    def test_keeps_vat_rate_separate_from_stated_tax_amount(self) -> None:
        parsed = _parse_invoice_raw_text(
            "| Product | Quantity | Unit Price | Line Total |\n"
            "| --- | ---: | ---: | ---: |\n"
            "| Basmathi reis bag | 13 | €20.00 | €260.00 |\n"
            "| Chicken | 4 | €10.00 | €40.00 |\n"
            "| Garlic | 6 | €10.00 | €60.00 |\n"
            "| | | Net Total | €360.00 |\n"
            "| | | Vat 7 % | 30 |\n"
            "| | | grand total | €390.00 |"
        )

        self.assertEqual(parsed["subtotal"], "360.00")
        self.assertEqual(parsed["tax_total"], "30.00")
        self.assertEqual(parsed["grand_total"], "390.00")
        self.assertEqual(
            parsed["tax_breakdown"],
            [
                {
                    "rate": "7.000",
                    "taxable_amount": "360.00",
                    "tax_amount": "30.00",
                    "gross_amount": "390.00",
                }
            ],
        )

    def test_sums_multiple_stated_vat_amounts_without_recalculating_rates(self) -> None:
        parsed = _parse_invoice_raw_text(
            "| Product | Quantity | Unit Price | Line Total |\n"
            "| Basmathi reis bag | 13 | €20.00 | €260.00 |\n"
            "| Chicken | 4 | €10.00 | €40.00 |\n"
            "| Garlic | 6 | €10.00 | €60.00 |\n"
            "| | | Net Total | €360.00 |\n"
            "| | | Vat 7 % | 30 |\n"
            "| | | 9% | 35 |\n"
            "| | | grand total | €425.00 |"
        )

        self.assertEqual(parsed["subtotal"], "360.00")
        self.assertEqual(parsed["tax_total"], "65.00")
        self.assertEqual(parsed["grand_total"], "425.00")
        self.assertEqual([row["rate"] for row in parsed["tax_breakdown"]], ["7.000", "9.000"])
        self.assertEqual([row["tax_amount"] for row in parsed["tax_breakdown"]], ["30.00", "35.00"])


    def test_german_invoice_with_label_and_value_blocks(self) -> None:
        """OCR prints the labels as one block and their values as the next; German amounts use
        a decimal comma. The invoice number must not be a word from running text ("with")."""
        from app.services.inventory_service import _parse_ocrspace_invoice_payload

        raw = """# kittu Foods GmbH

Rechnungsnr. / Invoice No.
Rechnungsdatum / Date
Lieferdatum / Delivery
Kundennr. / Customer No.
Ihre Bestellung / PO

RE-2026-01207
12.12.2026
12.12.2026
K-10442
BPO-001-20261212204406-6ADFCB

| Pos. | Art.-Nr. | Bezeichnung / Description | Menge / Qty | Einheit | Einzelpreis | MwSt | Gesamt |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | KF-RI-1001 | ABC Basmati Reis 1kg Beutel | 5 | Beutel | 22,50 € | 7 % | 112,50 € |

Nettobetrag / Net amount
zzgl. 7 % MwSt / VAT

112,50 €
7,88 €

Rechnungsbetrag / Total
**120,38 €**

Payable within 14 days net. Please quote the invoice number with your payment.
"""
        parsed = _parse_ocrspace_invoice_payload({"ParsedResults": [{"ParsedText": raw}], "OCRExitCode": 1})
        self.assertEqual(parsed["invoice_number"], "RE-2026-01207")
        self.assertEqual(parsed["invoice_date"], "2026-12-12")
        self.assertEqual(parsed["supplier_name"], "kittu Foods GmbH")
        self.assertEqual(parsed["subtotal"], "112.50")
        self.assertEqual(parsed["tax_total"], "7.88")
        self.assertEqual(parsed["grand_total"], "120.38")
        [item] = parsed["invoice_items"]
        self.assertEqual(item["name"], "ABC Basmati Reis 1kg Beutel")
        self.assertEqual(item["quantity"], "5.000")
        self.assertEqual(item["unit_price"], "22.50")


if __name__ == "__main__":
    unittest.main()
