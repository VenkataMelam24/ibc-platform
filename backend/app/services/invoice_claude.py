"""Read a vendor invoice (photo or PDF) with Claude and return the same fields the OCR parsers
return, so matching against the PO, alias handling and the resolve step stay unchanged.

Claude reads the page the way a person does: German or English labels, decimal commas, labels
and values in separate columns, tilted phone photos. The response is constrained to a JSON
schema, and Claude is told to leave a field empty rather than guess a number that is not
printed. Any failure raises InvoiceClaudeUnavailable and the caller falls back to OCR.
"""

from __future__ import annotations

import base64
import json
import logging
from decimal import Decimal, InvalidOperation

import anthropic

from app.core.config import settings

log = logging.getLogger(__name__)

TIMEOUT_SECONDS = 60.0


class InvoiceClaudeUnavailable(Exception):
    pass


_MONEY = {"type": "string", "description": "Amount as printed, converted to a plain number with a dot, e.g. 1234.56. Empty string if not printed."}

SCHEMA = {
    "type": "object",
    "properties": {
        "invoice_number": {"type": "string", "description": "The invoice number (Rechnungsnummer). Empty if not printed."},
        "invoice_date": {"type": "string", "description": "Invoice date as YYYY-MM-DD. Empty if not printed."},
        "supplier_name": {"type": "string", "description": "The company that issued the invoice."},
        "currency": {"type": "string", "description": "ISO currency code, e.g. EUR."},
        "net_total": _MONEY,
        "tax_total": _MONEY,
        "grand_total": _MONEY,
        "tax_lines": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "rate_percent": {"type": "string", "description": "VAT rate as a number, e.g. 7 or 19."},
                    "net": _MONEY,
                    "tax": _MONEY,
                    "gross": _MONEY,
                },
                "required": ["rate_percent", "net", "tax", "gross"],
                "additionalProperties": False,
            },
        },
        "items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "description": {"type": "string", "description": "Product name exactly as printed (one line), without batch or best-before notes."},
                    "quantity": {"type": "string", "description": "Quantity as a number with a dot."},
                    "unit": {"type": "string", "description": "Unit as printed (e.g. Beutel, kg, Stk). Empty if none."},
                    "unit_price": _MONEY,
                    "line_total": _MONEY,
                },
                "required": ["description", "quantity", "unit", "unit_price", "line_total"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["invoice_number", "invoice_date", "supplier_name", "currency", "net_total", "tax_total", "grand_total", "tax_lines", "items"],
    "additionalProperties": False,
}

PROMPT = (
    "This is a vendor invoice for a restaurant (often German, sometimes English). Read it and fill "
    "the fields. Copy what is printed: do not calculate, correct or guess. Amounts use a dot as the "
    "decimal separator (22,50 becomes 22.50; 1.234,56 becomes 1234.56). If a field is not printed, "
    "leave it empty. List only product lines in items: not delivery notes, deposit totals or "
    "subtotal rows. Leave out text that is only a batch number or best-before date."
)


def _clean_money(value: str) -> str:
    text = (value or "").strip()
    if not text:
        return ""
    try:
        return str(Decimal(text).quantize(Decimal("0.01")))
    except InvalidOperation:
        return ""


def _clean_quantity(value: str) -> str:
    text = (value or "").strip()
    try:
        return str(Decimal(text).quantize(Decimal("0.001"))) if text else ""
    except InvalidOperation:
        return ""


def extract_invoice_with_claude(filename: str, content_type: str | None, content: bytes, normalize_name) -> dict:
    if not settings.ANTHROPIC_API_KEY:
        raise InvoiceClaudeUnavailable("ANTHROPIC_API_KEY is not set")
    media_type = (content_type or "").lower() or ("application/pdf" if filename.lower().endswith(".pdf") else "image/jpeg")
    data = base64.standard_b64encode(content).decode("ascii")
    if media_type == "application/pdf":
        source_block = {"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": data}}
    elif media_type in {"image/jpeg", "image/png", "image/webp", "image/gif"}:
        source_block = {"type": "image", "source": {"type": "base64", "media_type": media_type, "data": data}}
    else:
        raise InvoiceClaudeUnavailable(f"Unsupported invoice file type {media_type}")

    client = anthropic.Anthropic(api_key=settings.ANTHROPIC_API_KEY, timeout=TIMEOUT_SECONDS, max_retries=1)
    try:
        response = client.messages.create(
            model=settings.INVOICE_MODEL,
            max_tokens=8000,
            output_config={
                "effort": settings.INVOICE_EFFORT,
                "format": {"type": "json_schema", "schema": SCHEMA},
            },
            messages=[{"role": "user", "content": [source_block, {"type": "text", "text": PROMPT}]}],
        )
    except anthropic.APIError as exc:
        log.warning("Claude invoice reading failed: %s", exc)
        raise InvoiceClaudeUnavailable(str(exc)) from exc

    if response.stop_reason in {"refusal", "max_tokens"}:
        raise InvoiceClaudeUnavailable(f"Claude stopped: {response.stop_reason}")
    text = next((block.text for block in response.content if block.type == "text"), "")
    try:
        result = json.loads(text)
    except json.JSONDecodeError as exc:
        raise InvoiceClaudeUnavailable("Claude returned no readable JSON") from exc

    items = []
    for row in result.get("items") or []:
        name = (row.get("description") or "").strip()
        quantity = _clean_quantity(row.get("quantity"))
        if not name or not quantity:
            continue
        items.append(
            {
                "name": name,
                "normalized_name": normalize_name(name),
                "quantity": quantity,
                "unit": (row.get("unit") or "").strip(),
                "unit_price": _clean_money(row.get("unit_price")),
                "line_total": _clean_money(row.get("line_total")),
            }
        )
    if not items:
        raise InvoiceClaudeUnavailable("Claude found no product lines")

    tax_breakdown = [
        {
            "rate": _clean_quantity(line.get("rate_percent")) or None,
            "taxable_amount": _clean_money(line.get("net")) or None,
            "tax_amount": _clean_money(line.get("tax")) or None,
            "gross_amount": _clean_money(line.get("gross")) or None,
        }
        for line in result.get("tax_lines") or []
    ]
    net = _clean_money(result.get("net_total"))
    supplier = (result.get("supplier_name") or "").strip()
    usage = getattr(response, "usage", None)
    log.info(
        "Claude read invoice %s: %s lines, model=%s, tokens in=%s out=%s",
        filename, len(items), settings.INVOICE_MODEL,
        getattr(usage, "input_tokens", None), getattr(usage, "output_tokens", None),
    )
    return {
        "source": "claude",
        "model": settings.INVOICE_MODEL,
        "invoice_number": (result.get("invoice_number") or "").strip() or None,
        "invoice_date": (result.get("invoice_date") or "").strip() or None,
        "vendor_name": supplier or None,
        "supplier_name": supplier or None,
        "currency": ((result.get("currency") or "EUR").strip().upper() or "EUR")[:3],
        "net_total": net,
        "subtotal": net,
        "tax_total": _clean_money(result.get("tax_total")),
        "grand_total": _clean_money(result.get("grand_total")),
        "tax_breakdown": [row for row in tax_breakdown if any(v for k, v in row.items() if k != "rate")],
        "invoice_items": items,
        "line_items": [
            {"description": i["name"], "quantity": i["quantity"], "unit_price": i["unit_price"], "line_total": i["line_total"]}
            for i in items
        ],
        # No raw OCR text: the summary and read paths re-parse raw_text with the regex parser,
        # which must not overwrite fields Claude already read. Keep Claude's answer for audits.
        "raw_text": "",
        "claude_result": result,
    }
