"""Claude invoice reading: response mapping, fallback signals, and the "not ordered" decision."""

import json
from types import SimpleNamespace

import pytest

from app.services import invoice_claude
from app.services.inventory_service import _normalize_invoice_name, _recalculate_invoice_line_status


class _FakeMessages:
    def __init__(self, payload, stop_reason="end_turn"):
        self.payload = payload
        self.stop_reason = stop_reason
        self.kwargs = None

    def create(self, **kwargs):
        self.kwargs = kwargs
        return SimpleNamespace(
            stop_reason=self.stop_reason,
            content=[SimpleNamespace(type="text", text=json.dumps(self.payload))],
            usage=SimpleNamespace(input_tokens=10, output_tokens=5),
        )


def _patch_client(monkeypatch, messages):
    monkeypatch.setattr(invoice_claude.settings, "ANTHROPIC_API_KEY", "test-key")
    monkeypatch.setattr(invoice_claude.anthropic, "Anthropic", lambda **_: SimpleNamespace(messages=messages))


GERMAN = {
    "invoice_number": "RE-2026-01207",
    "invoice_date": "2026-12-12",
    "supplier_name": "kittu Foods GmbH",
    "currency": "eur",
    "net_total": "112.5",
    "tax_total": "7.88",
    "grand_total": "120.38",
    "tax_lines": [{"rate_percent": "7", "net": "112.50", "tax": "7.88", "gross": "120.38"}],
    "items": [
        {"description": "ABC Basmati Reis 1kg Beutel", "quantity": "5", "unit": "Beutel", "unit_price": "22.50", "line_total": "112.50"},
        {"description": "", "quantity": "1", "unit": "", "unit_price": "", "line_total": ""},
    ],
}


def test_claude_result_maps_to_invoice_fields(monkeypatch):
    messages = _FakeMessages(GERMAN)
    _patch_client(monkeypatch, messages)
    result = invoice_claude.extract_invoice_with_claude("invoice.png", "image/png", b"png", _normalize_invoice_name)

    assert messages.kwargs["model"] == invoice_claude.settings.INVOICE_MODEL
    assert messages.kwargs["output_config"]["format"]["type"] == "json_schema"
    assert result["source"] == "claude"
    assert result["invoice_number"] == "RE-2026-01207"
    assert result["currency"] == "EUR"
    assert (result["net_total"], result["tax_total"], result["grand_total"]) == ("112.50", "7.88", "120.38")
    assert len(result["invoice_items"]) == 1  # the empty row is dropped
    item = result["invoice_items"][0]
    assert (item["quantity"], item["unit_price"], item["line_total"]) == ("5.000", "22.50", "112.50")
    assert item["normalized_name"] == _normalize_invoice_name("ABC Basmati Reis 1kg Beutel")
    assert result["raw_text"] == ""  # the regex parser must not re-read Claude's answer


def test_pdf_is_sent_as_document(monkeypatch):
    messages = _FakeMessages(GERMAN)
    _patch_client(monkeypatch, messages)
    invoice_claude.extract_invoice_with_claude("invoice.pdf", "application/pdf", b"%PDF", _normalize_invoice_name)
    assert messages.kwargs["messages"][0]["content"][0]["type"] == "document"


@pytest.mark.parametrize(
    "payload,stop_reason",
    [({**GERMAN, "items": []}, "end_turn"), (GERMAN, "refusal"), (GERMAN, "max_tokens")],
)
def test_unusable_answers_fall_back(monkeypatch, payload, stop_reason):
    _patch_client(monkeypatch, _FakeMessages(payload, stop_reason))
    with pytest.raises(invoice_claude.InvoiceClaudeUnavailable):
        invoice_claude.extract_invoice_with_claude("invoice.png", "image/png", b"png", _normalize_invoice_name)


def test_missing_key_falls_back(monkeypatch):
    monkeypatch.setattr(invoice_claude.settings, "ANTHROPIC_API_KEY", "")
    with pytest.raises(invoice_claude.InvoiceClaudeUnavailable):
        invoice_claude.extract_invoice_with_claude("invoice.png", "image/png", b"png", _normalize_invoice_name)


def test_not_ordered_line_clears_product_mismatch():
    line = SimpleNamespace(purchase_order_item=None, quantity=None, unit_price=None, line_total=None,
                           manual_resolution={}, mismatch_reasons=[], match_status=None)
    _recalculate_invoice_line_status(line)
    assert line.mismatch_reasons == ["PRODUCT_MISMATCH"]

    line.manual_resolution = {"product_decision": "NOT_ORDERED"}
    _recalculate_invoice_line_status(line)
    assert line.mismatch_reasons == []
    assert line.match_status == "RESOLVED"
