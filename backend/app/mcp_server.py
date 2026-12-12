"""IBC MCP server: lets Claude (desktop, Code, the API) and the Alexa voice agent use the app.

Mounted on the FastAPI app at /mcp (Streamable HTTP). Every request must carry
`Authorization: Bearer <MCP token>`; the token belongs to one user, and every tool runs
as that user through the existing services, so roles and branch assignments are enforced
exactly as in the app. There is deliberately no tool that submits a cart or places an
order: a person does that in the app.
"""

from __future__ import annotations

import contextvars
import math
from datetime import date, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from fastapi import HTTPException
from mcp.server.auth.routes import build_resource_metadata_url, create_auth_routes, create_protected_resource_routes
from mcp.server.fastmcp import FastMCP
from pydantic import AnyHttpUrl
from mcp.server.fastmcp.exceptions import ToolError
from mcp.server.transport_security import TransportSecuritySettings
from sqlalchemy import or_, select
from starlette.responses import JSONResponse
from starlette.routing import Route
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.audit_log import AuditLog
from app.models.branch import Branch
from app.models.inventory import BranchReplenishmentCartItem, InventoryItem
from app.models.user import User
from app.schemas.inventory import AddItemToBranchCartRequest, UpdateCartItemRequest
from app.services.app_settings_service import is_warehouse_enabled
from app.services.inventory_service import (
    add_item_to_branch_procurement_cart,
    get_branch_stock_levels,
    get_current_replenishment_cart,
    update_replenishment_cart_item,
)
from app.models.stock_ledger import StockMovementSource
from app.schemas.stock import (
    ConfirmDeliveryLine,
    ConfirmDeliveryRequest,
    PackOrderLine,
    PackOrderRequest,
    ReceiveOrderLine,
    ReceiveOrderRequest,
    UsageKind,
)
from app.services import stock_transfer_service as transfers
from app.services.stock_delivery_service import confirm_delivery as confirm_delivery_service
from app.services.stock_delivery_service import list_pending_deliveries as list_pending_deliveries_service
from app.services.mcp_oauth_service import (
    REGISTRATION_OPTIONS,
    REVOCATION_OPTIONS,
    SCOPE,
    IbcOAuthProvider,
    resource_url,
)
from app.services.mcp_token_service import ALEXA, CLAUDE, resolve_mcp_token
from app.services.stock_ledger_service import StockLocation, get_stock_balance
from app.services.stock_recon_service import list_recon_items, submit_count as submit_count_service
from app.services.stock_opening_service import (
    list_opening_items as list_opening_items_service,
    register_opening_stock as register_opening_stock_service,
)
from app.services.stock_usage_service import (
    ADMIN_ROLES,
    assigned_branch_ids,
    list_balances,
    record_usage as record_usage_service,
    undo_last_usage as undo_last_usage_service,
)
from app.services.roster_service import get_roster_week
from app.services.store_status_service import (
    get_current_store_status,
    get_user_assigned_branches,
)


_current_user_id: contextvars.ContextVar[UUID | None] = contextvars.ContextVar(
    "mcp_current_user_id", default=None
)

mcp = FastMCP(
    name="IBC Operations",
    instructions=(
        "Tools for the IBC (Indian Biryani Company) restaurant operations app. "
        "You act as the signed-in user, with their role and branches. "
        "To add stock to a branch order: find the item with search_inventory_items, then call "
        "add_item_to_branch_cart. Quantities in the cart are packs; pass `quantity` in the item's "
        "unit (e.g. kg) and it is rounded up to whole packs. Nobody can submit a cart through "
        "these tools: tell the user to review and submit it in the IBC app. "
        "When the app is in quantity stock mode, record what staff take out with record_usage "
        "(or record_waste for thrown-away stock): find the item first, and before recording, "
        "repeat the item and amount back to the user and get a yes. If they say it was wrong, "
        "use undo_last_usage. For a vendor delivery, call list_pending_deliveries, read the lines "
        "out (item and amount), ask if everything arrived, and call confirm_delivery with only the "
        "lines that differ (what actually arrived). A head office order arriving at a branch works the "
        "same way with list_incoming_orders and receive_order. For a recon (staff are free and want "
        "to count stock), call get_recon_items, ask about one item at a time (\"How much rice is "
        "there?\"), repeat the number back, and call submit_count for each; tell them the difference. "
        "Keep answers short; they may be "
        "read aloud by Alexa."
    ),
    stateless_http=True,
    json_response=True,
    streamable_http_path="/",
    transport_security=TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=settings.MCP_ALLOWED_HOSTS,
    ),
)


# ---------------------------------------------------------------------------
# helpers


def _user(db) -> User:
    user_id = _current_user_id.get()
    user = db.get(User, user_id) if user_id else None
    if user is None:
        raise ToolError("Not signed in.")
    return user


def _call(fn, *args, **kwargs):
    """Run a service function and turn its HTTP errors into tool errors Claude can read."""
    try:
        return fn(*args, **kwargs)
    except HTTPException as exc:
        raise ToolError(str(exc.detail)) from None


def _my_branches(db, user: User) -> list:
    """Branches the user works at. get_user_assigned_branches leaves out STAFF, but staff
    talk to Alexa too, so for them read their branch assignments directly."""
    role = user.role.value if hasattr(user.role, "value") else str(user.role)
    if role != "STAFF":
        return get_user_assigned_branches(db, user)
    ids = assigned_branch_ids(db, user)
    if not ids:
        return []
    return list(db.scalars(select(Branch).where(Branch.id.in_(ids)).order_by(Branch.name)))


def _resolve_branch(db, user: User, branch_id: str | None) -> UUID:
    branches = _my_branches(db, user)
    if branch_id:
        try:
            wanted = UUID(branch_id)
        except ValueError:
            raise ToolError("branch_id is not a valid id; use list_my_branches.") from None
        if not any(b.id == wanted for b in branches):
            raise ToolError("You are not assigned to that branch.")
        return wanted
    if len(branches) == 1:
        return branches[0].id
    if not branches:
        raise ToolError("You are not assigned to any branch.")
    raise ToolError("You have several branches; pass branch_id (see list_my_branches).")


def _audit(db, user: User, action: str, entity_id: Any, details: dict[str, Any]) -> None:
    db.add(
        AuditLog(
            actor_user_id=user.id,
            action=action,
            entity_type="branch_replenishment_cart",
            entity_id=str(entity_id),
            metadata_json={"source": "mcp", **details},
        )
    )
    db.commit()


def _num(value: Decimal | float | int | None) -> float | None:
    return None if value is None else float(value)


def _cart_summary(cart) -> dict[str, Any] | None:
    if cart is None:
        return None
    return {
        "cart_id": str(cart.id),
        "branch_name": cart.branch_name,
        "status": cart.status,
        "items": [
            {
                "cart_item_id": str(i.id),
                "item_name": i.item_name,
                "packs": i.manager_units,
                "pack_size": _num(i.pack_size),
                "unit": i.unit,
                "total_quantity": _num(Decimal(i.manager_units) * i.pack_size),
                "reason": i.trigger_type,
                "note": i.item_note,
            }
            for i in cart.items
            if not i.is_removed
        ],
    }


# ---------------------------------------------------------------------------
# read tools


@mcp.tool()
def list_my_branches() -> dict[str, Any]:
    """Who I am, my role, and the branches I can act on (with their ids)."""
    with SessionLocal() as db:
        user = _user(db)
        return {
            "user": user.full_name,
            "role": user.role.value if hasattr(user.role, "value") else str(user.role),
            "warehouse_mode": is_warehouse_enabled(db),
            "branches": [
                {"branch_id": str(b.id), "name": b.name, "code": b.code}
                for b in _my_branches(db, user)
            ],
        }


@mcp.tool()
def search_inventory_items(query: str, limit: int = 8) -> list[dict[str, Any]]:
    """Find active inventory items by name, e.g. "onion". Returns item_id, pack size and unit."""
    words = [w for w in query.lower().split() if w]
    if not words:
        raise ToolError("Give a search word.")
    with SessionLocal() as db:
        _user(db)
        stmt = select(InventoryItem).where(InventoryItem.is_active.is_(True))
        for word in words:
            stmt = stmt.where(
                or_(
                    InventoryItem.item_name.ilike(f"%{word}%"),
                    InventoryItem.pack_description.ilike(f"%{word}%"),
                )
            )
        items = db.scalars(stmt.order_by(InventoryItem.item_name).limit(max(1, min(limit, 25))))
        return [
            {
                "item_id": str(it.id),
                "item_name": it.item_name,
                "pack_description": it.pack_description,
                "pack_size": _num(it.pack_size),
                "unit": it.unit,
            }
            for it in items
        ]


@mcp.tool()
def view_branch_cart(branch_id: str | None = None) -> dict[str, Any]:
    """Show the branch's current order cart (items, packs, quantities). branch_id is optional
    when you have one branch."""
    with SessionLocal() as db:
        user = _user(db)
        bid = _resolve_branch(db, user, branch_id)
        result = _call(get_current_replenishment_cart, db, user, bid)
        return {"message": result.message, "cart": _cart_summary(result.cart)}


@mcp.tool()
def get_stock_levels(branch_id: str | None = None, only_low: bool = True) -> dict[str, Any]:
    """Branch stock levels. By default only items that are not GOOD (suggested, low, critical,
    out of stock, unknown)."""
    with SessionLocal() as db:
        user = _user(db)
        bid = _resolve_branch(db, user, branch_id)
        result = _call(get_branch_stock_levels, db, user, bid)
        levels = [
            {
                "item_id": str(lvl.item_id),
                "item_name": lvl.item_name,
                "status": lvl.status,
                "current_quantity": _num(lvl.current_quantity),
                "min_stock": _num(lvl.min_stock),
                "unit": lvl.unit,
            }
            for lvl in result.levels
            if not only_low or lvl.status != "GOOD"
        ]
        return {
            "branch_name": result.branch_name,
            "summary": result.summary.model_dump(),
            "items": levels,
        }


@mcp.tool()
def get_store_status(branch_id: str | None = None) -> list[dict[str, Any]]:
    """Whether my branches are open, closed or not opened today, and who did it."""
    with SessionLocal() as db:
        user = _user(db)
        branches = (
            [_resolve_branch(db, user, branch_id)]
            if branch_id
            else [b.id for b in get_user_assigned_branches(db, user)]
        )
        out = []
        for bid in branches:
            s = _call(get_current_store_status, db, bid)
            out.append(
                {
                    "branch_name": s.branch_name,
                    "status": s.current_status,
                    "opened_today_at": s.opened_today_at.isoformat() if s.opened_today_at else None,
                    "closed_today_at": s.closed_today_at.isoformat() if s.closed_today_at else None,
                    "last_action_by": s.last_action_by,
                }
            )
        return out


@mcp.tool()
def get_roster(branch_id: str | None = None, day: str | None = None) -> dict[str, Any]:
    """Roster (shifts) for the week containing `day` (YYYY-MM-DD, default today)."""
    try:
        target = date.fromisoformat(day) if day else date.today()
    except ValueError:
        raise ToolError("day must be YYYY-MM-DD.") from None
    week_start = target - timedelta(days=target.weekday())
    with SessionLocal() as db:
        user = _user(db)
        bid = _resolve_branch(db, user, branch_id)
        week = _call(get_roster_week, db, bid, week_start, user)
        return {
            "week_start": week.week_start.isoformat(),
            "status": week.status,
            "shifts": [
                {
                    "day": e.day_of_week,
                    "staff": e.staff_name,
                    "role": e.role_name,
                    "start": e.shift_start.strftime("%H:%M"),
                    "end": e.shift_end.strftime("%H:%M"),
                }
                for e in week.entries
            ],
        }


# ---------------------------------------------------------------------------
# cart write tools (branch managers only, enforced by the services)


@mcp.tool()
def add_item_to_branch_cart(
    item_id: str,
    quantity: float | None = None,
    packs: int | None = None,
    branch_id: str | None = None,
) -> dict[str, Any]:
    """Add an item to the branch order cart. Give `quantity` in the item's unit (e.g. 5 for
    5 kg; rounded up to whole packs) or `packs`. If the item is already in the cart, the packs
    are added on top. This does not submit the order."""
    if (quantity is None) == (packs is None):
        raise ToolError("Give either quantity or packs.")
    with SessionLocal() as db:
        user = _user(db)
        bid = _resolve_branch(db, user, branch_id)
        try:
            item = db.get(InventoryItem, UUID(item_id))
        except ValueError:
            item = None
        if item is None or not item.is_active:
            raise ToolError("Item not found; use search_inventory_items.")
        if packs is None:
            if quantity is None or quantity <= 0:
                raise ToolError("quantity must be more than 0.")
            packs = max(1, math.ceil(Decimal(str(quantity)) / item.pack_size))
        if packs < 1:
            raise ToolError("packs must be at least 1.")
        result = _call(
            add_item_to_branch_procurement_cart,
            db,
            user,
            bid,
            AddItemToBranchCartRequest(item_id=item.id, quantity=packs),
        )
        _audit(
            db,
            user,
            "mcp.cart.add_item",
            result.cart.id,
            {"item_id": str(item.id), "item_name": item.item_name, "packs": packs},
        )
        return {
            "added": f"{packs} x {item.pack_description} of {item.item_name}",
            "added_quantity": _num(Decimal(packs) * item.pack_size),
            "unit": item.unit,
            "cart": _cart_summary(result.cart),
        }


def _set_cart_item(cart_item_id: str, packs: int, remove: bool) -> dict[str, Any]:
    with SessionLocal() as db:
        user = _user(db)
        try:
            row = db.get(BranchReplenishmentCartItem, UUID(cart_item_id))
        except ValueError:
            row = None
        if row is None:
            raise ToolError("Cart item not found; use view_branch_cart.")
        cart = _call(
            update_replenishment_cart_item,
            db,
            user,
            row.id,
            UpdateCartItemRequest(
                manager_units=0 if remove else packs,
                item_note=row.item_note,
                is_removed=remove,
            ),
        )
        _audit(
            db,
            user,
            "mcp.cart.remove_item" if remove else "mcp.cart.update_item",
            cart.id,
            {"cart_item_id": cart_item_id, "packs": 0 if remove else packs},
        )
        return {"cart": _cart_summary(cart)}


@mcp.tool()
def update_branch_cart_item(cart_item_id: str, packs: int) -> dict[str, Any]:
    """Set how many packs of a cart line to order (cart_item_id from view_branch_cart)."""
    if packs < 1:
        raise ToolError("packs must be at least 1; use remove_branch_cart_item to remove.")
    return _set_cart_item(cart_item_id, packs, remove=False)


@mcp.tool()
def remove_branch_cart_item(cart_item_id: str) -> dict[str, Any]:
    """Remove a line from the branch order cart (cart_item_id from view_branch_cart)."""
    return _set_cart_item(cart_item_id, 0, remove=True)


# ---------------------------------------------------------------------------
# quantity stock mode: usage, waste, undo


def _stock_location(db, user: User, location: str | None, branch_id: str | None) -> StockLocation:
    if (location or "").lower() == "warehouse":
        if user.role not in ADMIN_ROLES:
            raise ToolError("Only admins can use warehouse stock.")
        return StockLocation.warehouse()
    mine = assigned_branch_ids(db, user)
    if branch_id:
        try:
            wanted = UUID(branch_id)
        except ValueError:
            raise ToolError("branch_id is not a valid id; use list_my_branches.") from None
        if wanted not in mine and user.role not in ADMIN_ROLES:
            raise ToolError("You are not assigned to that branch.")
        return StockLocation.branch(wanted)
    if len(mine) == 1:
        return StockLocation.branch(next(iter(mine)))
    raise ToolError(
        "Say which branch (branch_id from list_my_branches) or location='warehouse'."
        if mine or user.role in ADMIN_ROLES
        else "You are not assigned to any branch."
    )


def _fmt(value: Decimal) -> str:
    return format(value.normalize(), "f")


@mcp.tool()
def get_stock(
    query: str | None = None, branch_id: str | None = None, location: str | None = None
) -> dict[str, Any]:
    """Current stock (quantity stock mode) at my branch, or location='warehouse' for admins.
    Optional `query` filters by item name, e.g. "onion"."""
    with SessionLocal() as db:
        user = _user(db)
        where = _stock_location(db, user, location, branch_id)
        result = _call(list_balances, db, user, where, search=query)
        rows = result.items if query else [r for r in result.items if r.quantity != 0]
        return {
            "stock_mode": result.stock_mode,
            "items": [
                {
                    "item_id": str(r.item_id),
                    "item_name": r.item_name,
                    "quantity": _num(r.quantity),
                    "unit": r.unit,
                    "pack_size": _num(r.pack_size),
                }
                for r in rows[:25]
            ],
        }


def _take_out(
    kind: UsageKind,
    item_id: str,
    quantity: float | None,
    packs: int | None,
    note: str | None,
    spoken_text: str | None,
    branch_id: str | None,
    location: str | None,
) -> dict[str, Any]:
    with SessionLocal() as db:
        user = _user(db)
        where = _stock_location(db, user, location, branch_id)
        try:
            item_uuid = UUID(item_id)
        except ValueError:
            raise ToolError("Item not found; use search_inventory_items.") from None
        movement = _call(
            record_usage_service,
            db,
            user,
            where,
            item_uuid,
            kind=kind,
            quantity=quantity,
            packs=packs,
            note=note,
            source=StockMovementSource.CLAUDE,
            spoken_text=spoken_text,
        )
        item = db.get(InventoryItem, item_uuid)
        left = get_stock_balance(db, where, item_uuid)
        verb = "used" if kind == UsageKind.USED else "wasted"
        return {
            "recorded": f"{_fmt(-movement.quantity)} {item.unit} {item.item_name} {verb}",
            "left": f"{_fmt(left)} {item.unit}",
            "movement_id": str(movement.id),
            "warning": "Stock is below zero: a recount is needed." if left < 0 else None,
        }


@mcp.tool()
def record_usage(
    item_id: str,
    quantity: float | None = None,
    packs: int | None = None,
    note: str | None = None,
    spoken_text: str | None = None,
    branch_id: str | None = None,
    location: str | None = None,
) -> dict[str, Any]:
    """Take stock out because it is being used (quantity stock mode). Give `quantity` in the
    item's unit (e.g. 2 for 2 kg) or `packs`. Confirm item and amount with the user first.
    Pass what the user said as `spoken_text`. An amount above the stock on hand is refused
    (stock never goes below zero): ask the user to say the amount again; if the shelf really has
    more, offer a count with submit_count first."""
    return _take_out(UsageKind.USED, item_id, quantity, packs, note, spoken_text, branch_id, location)


@mcp.tool()
def record_waste(
    item_id: str,
    quantity: float | None = None,
    packs: int | None = None,
    reason: str | None = None,
    spoken_text: str | None = None,
    branch_id: str | None = None,
    location: str | None = None,
) -> dict[str, Any]:
    """Take stock out because it was thrown away or spoiled (quantity stock mode). Same
    amounts as record_usage; put why in `reason`. Confirm with the user first."""
    return _take_out(UsageKind.WASTE, item_id, quantity, packs, reason, spoken_text, branch_id, location)


@mcp.tool()
def undo_last_usage(branch_id: str | None = None, location: str | None = None) -> dict[str, Any]:
    """Undo my latest usage or waste entry here from the last 15 minutes."""
    with SessionLocal() as db:
        user = _user(db)
        where = _stock_location(db, user, location, branch_id)
        original, _undo = _call(undo_last_usage_service, db, user, where, source=StockMovementSource.CLAUDE)
        item = db.get(InventoryItem, original.item_id)
        left = get_stock_balance(db, where, original.item_id)
        return {
            "undone": f"{_fmt(-original.quantity)} {item.unit} {item.item_name} ({original.movement_type.lower()})",
            "left": f"{_fmt(left)} {item.unit}",
        }


# ---------------------------------------------------------------------------
# quantity stock mode: vendor deliveries


def _optional_location(db, user: User, location: str | None, branch_id: str | None) -> StockLocation | None:
    if not location and not branch_id:
        return None
    return _stock_location(db, user, location, branch_id)


@mcp.tool()
def list_pending_deliveries(branch_id: str | None = None, location: str | None = None) -> dict[str, Any]:
    """Vendor deliveries (validated invoices) waiting to be confirmed, oldest first, at my
    branches or the warehouse (admins). Each has the expected lines in the item's unit."""
    with SessionLocal() as db:
        user = _user(db)
        where = _optional_location(db, user, location, branch_id)
        result = _call(list_pending_deliveries_service, db, user, where)
        if result.stock_mode != "QUANTITY":
            return {"stock_mode": result.stock_mode, "deliveries": [], "note": "Deliveries are received with barcodes in the app."}
        return {
            "stock_mode": result.stock_mode,
            "deliveries": [
                {
                    "delivery_id": str(d.invoice_id),
                    "vendor": d.vendor_name,
                    "invoice_number": d.invoice_number,
                    "po_number": d.po_number,
                    "where": d.branch_name or "Warehouse",
                    "lines": [
                        {
                            "line_id": str(line.purchase_order_item_id),
                            "item": line.item_name,
                            "expected": f"{_fmt(line.expected_amount)} {line.unit}",
                            "expected_quantity": _num(line.expected_amount),
                            "unit": line.unit,
                        }
                        for line in d.lines
                    ],
                    "problem": (
                        f"Not linked to inventory: {', '.join(d.unlinked_products)}. Fix it in the app first."
                        if d.unlinked_products
                        else None
                    ),
                }
                for d in result.items[:10]
            ],
        }


@mcp.tool()
def confirm_delivery(
    delivery_id: str,
    changes: list[dict[str, Any]] | None = None,
    spoken_text: str | None = None,
) -> dict[str, Any]:
    """Confirm a vendor delivery and add it to stock. Only call after the user said yes to the
    lines you read out. Everything arrived: leave `changes` empty. Otherwise give one entry per
    line that differs: {"line_id": ..., "received_quantity": 8} (in the item's unit; 0 if
    nothing came), optionally "expiry_date": "2026-12-14". The location's manager is notified
    (unless they confirmed it themselves)."""
    try:
        invoice_id = UUID(delivery_id)
        lines = [
            ConfirmDeliveryLine(
                purchase_order_item_id=UUID(str(change["line_id"])),
                received_quantity=change.get("received_quantity"),
                expiry_date=change.get("expiry_date"),
                note=change.get("note"),
            )
            for change in (changes or [])
        ]
    except (KeyError, ValueError, TypeError) as exc:
        raise ToolError(f"Bad delivery_id or changes: {exc}") from None
    with SessionLocal() as db:
        user = _user(db)
        result = _call(
            confirm_delivery_service,
            db,
            user,
            invoice_id,
            ConfirmDeliveryRequest(lines=lines),
            source=StockMovementSource.CLAUDE,
            spoken_text=spoken_text,
        )
        return {
            "confirmed": f"{result.vendor_name} {result.po_number}",
            "added": [
                f"{line.item_name} {_fmt(line.received_amount)} {line.unit}"
                + (f" ({_fmt(line.short_amount)} {line.unit} short)" if line.short_amount > 0 else "")
                for line in result.lines
            ],
            "purchase_order_status": result.purchase_order_status,
        }


# ---------------------------------------------------------------------------
# quantity stock mode: head office orders (warehouse -> branch)


def _changes(changes: list[dict[str, Any]] | None, key: str, line_cls):
    try:
        return [
            line_cls(**{"order_item_id": UUID(str(change["line_id"])), key: change[key]})
            for change in (changes or [])
        ]
    except (KeyError, ValueError, TypeError) as exc:
        raise ToolError(f"Bad changes: {exc}") from None


def _order_id(order: str) -> UUID:
    try:
        return UUID(order)
    except ValueError:
        raise ToolError("Use the order_id from the list.") from None


def _order_out(o, amount_field: str) -> dict[str, Any]:
    return {
        "order_id": str(o.order_id),
        "order_number": o.order_number,
        "branch": o.branch_name,
        "status": o.status,
        "lines": [
            {
                "line_id": str(line.order_item_id),
                "item": line.item_name,
                amount_field: f"{_fmt(getattr(line, amount_field + '_quantity'))} {line.unit}",
                **({"warehouse_stock": f"{_fmt(line.warehouse_stock)} {line.unit}"} if line.warehouse_stock is not None else {}),
            }
            for line in o.lines
        ],
    }


@mcp.tool()
def list_incoming_orders(branch_id: str | None = None) -> dict[str, Any]:
    """Head office orders on the way to my branch (quantity stock mode), with what was sent."""
    with SessionLocal() as db:
        user = _user(db)
        where = _optional_location(db, user, None, branch_id)
        result = _call(transfers.list_incoming_orders, db, user, where)
        return {"stock_mode": result.stock_mode, "orders": [_order_out(o, "packed") for o in result.items[:10]]}


@mcp.tool()
def receive_order(
    order_id: str, changes: list[dict[str, Any]] | None = None, spoken_text: str | None = None
) -> dict[str, Any]:
    """Confirm a head office order arrived at the branch. Only after the user said yes to the lines
    you read out. All arrived: leave `changes` empty. Otherwise one entry per line that differs:
    {"line_id": ..., "received_quantity": 8} in the item's unit. A shortfall opens a case for head office."""
    lines = _changes(changes, "received_quantity", ReceiveOrderLine)
    with SessionLocal() as db:
        user = _user(db)
        result = _call(
            transfers.receive_order,
            db,
            user,
            _order_id(order_id),
            ReceiveOrderRequest(lines=lines),
            source=StockMovementSource.CLAUDE,
            spoken_text=spoken_text,
        )
        return {
            "received": result.order.order_number,
            "status": result.order.status,
            "shortage": (
                [f"{line.item_name} {_fmt(line.missing)} {line.unit} missing" for line in result.shortage.lines]
                if result.shortage
                else None
            ),
        }


@mcp.tool()
def list_orders_to_pack() -> dict[str, Any]:
    """Admins: branch orders the warehouse still has to pack or dispatch, with warehouse stock."""
    with SessionLocal() as db:
        user = _user(db)
        result = _call(transfers.list_warehouse_orders, db, user)
        return {"stock_mode": result.stock_mode, "orders": [_order_out(o, "requested") for o in result.items[:10]]}


@mcp.tool()
def pack_order(order_id: str, changes: list[dict[str, Any]] | None = None, shortage_reason: str | None = None) -> dict[str, Any]:
    """Admins: mark a branch order packed. Packed as requested: leave `changes` empty. Otherwise
    {"line_id": ..., "packed_quantity": 8} per line that differs, plus a `shortage_reason`.
    Dispatch happens in the app."""
    lines = _changes(changes, "packed_quantity", PackOrderLine)
    with SessionLocal() as db:
        user = _user(db)
        result = _call(
            transfers.pack_order, db, user, _order_id(order_id), PackOrderRequest(lines=lines, shortage_reason=shortage_reason)
        )
        return {"packed": result.order_number, "status": result.status}


# ---------------------------------------------------------------------------
# auth wrapper


class McpBearerAuth:
    """ASGI wrapper: resolve the bearer token to a user before the MCP app runs.

    Each endpoint takes one kind of token: /mcp takes Claude tokens, /alexa/mcp Alexa tokens.
    """

    def __init__(self, app: ASGIApp, kind: str = CLAUDE) -> None:
        self.app = app
        self.kind = kind

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = dict(scope.get("headers") or [])
        auth = headers.get(b"authorization", b"").decode()
        token = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
        user_id = None
        if token:
            with SessionLocal() as db:
                user = resolve_mcp_token(db, token, self.kind)
                user_id = user.id if user else None
        if user_id is None:
            what = "IBC Alexa token" if self.kind == ALEXA else "IBC Claude token (Claude access must be on)"
            challenge = 'Bearer error="invalid_token"'
            if self.kind == CLAUDE:
                # Tells claude.ai / Claude Desktop where to start the OAuth sign-in (RFC 9728).
                challenge += f', resource_metadata="{build_resource_metadata_url(AnyHttpUrl(resource_url()))}"'
            response = JSONResponse(
                {"error": "invalid_token", "detail": f"Send Authorization: Bearer <{what}>."},
                status_code=401,
                headers={"WWW-Authenticate": challenge},
            )
            await response(scope, receive, send)
            return
        reset = _current_user_id.set(user_id)
        try:
            await self.app(scope, receive, send)
        finally:
            _current_user_id.reset(reset)


def build_mcp_asgi_app() -> ASGIApp:
    return McpBearerAuth(mcp.streamable_http_app())


def build_oauth_routes() -> list:
    """OAuth endpoints for the Claude connector sign-in, served at the root of the API host."""
    issuer = AnyHttpUrl(settings.mcp_public_base_url)
    resource_routes = create_protected_resource_routes(
        resource_url=AnyHttpUrl(resource_url()),
        authorization_servers=[issuer],
        scopes_supported=[SCOPE],
        resource_name="IBC Operations",
    )
    # Some clients look for the metadata without the /mcp suffix; serve it there as well.
    root_alias = Route(
        "/.well-known/oauth-protected-resource",
        endpoint=resource_routes[0].endpoint,
        methods=["GET", "OPTIONS"],
    )
    return [
        *create_auth_routes(
            IbcOAuthProvider(),
            issuer_url=issuer,
            client_registration_options=REGISTRATION_OPTIONS,
            revocation_options=REVOCATION_OPTIONS,
        ),
        *resource_routes,
        root_alias,
    ]


# ---------------------------------------------------------------------------
# recon: counting stock when staff are free (quantity stock mode)


@mcp.tool()
def get_recon_items(count: int = 5, branch_id: str | None = None, location: str | None = None) -> dict[str, Any]:
    """Items worth counting now (recon), best first: never or long not counted, much used
    since the last count, or near minimum stock. Ask the user about one item at a time."""
    with SessionLocal() as db:
        user = _user(db)
        where = _stock_location(db, user, location, branch_id)
        result = _call(list_recon_items, db, user, where, count=count)
        return {
            "count_due": result.count_due_total,
            "items": [
                {
                    "item_id": str(item.item_id),
                    "item": item.item_name,
                    "unit": item.unit,
                    "pack": f"{_fmt(item.pack_size)} {item.unit}",
                    "why": ", ".join(item.reasons),
                }
                for item in result.items
            ],
        }


@mcp.tool()
def submit_count(
    item_id: str,
    counted_quantity: float | None = None,
    counted_packs: int | None = None,
    spoken_text: str | None = None,
    note: str | None = None,
    branch_id: str | None = None,
    location: str | None = None,
) -> dict[str, Any]:
    """Record a recon count: what is really there, in the item's unit (e.g. 6 for 6 kg) or in
    full packs. Repeat the number back and get a yes first. Stock is corrected to the count; a
    big difference (30% or more) alerts the manager. Pass what the user said as `spoken_text`."""
    with SessionLocal() as db:
        user = _user(db)
        where = _stock_location(db, user, location, branch_id)
        try:
            item_uuid = UUID(item_id)
        except ValueError:
            raise ToolError("Item not found; use get_recon_items or search_inventory_items.") from None
        count = _call(
            submit_count_service,
            db,
            user,
            where,
            item_uuid,
            counted_quantity=counted_quantity,
            counted_packs=counted_packs,
            note=note,
            source=StockMovementSource.CLAUDE,
            spoken_text=spoken_text,
        )
        unit = count.item.unit
        diff = count.difference
        if diff == 0:
            result = "matches the system"
        else:
            result = f"{_fmt(abs(diff))} {unit} {'more' if diff > 0 else 'less'} than the system had; stock corrected"
        return {
            "counted": f"{_fmt(count.counted_quantity)} {unit} {count.item.item_name}",
            "expected": f"{_fmt(count.expected_quantity)} {unit}",
            "result": result,
            # 30% or more off: flagged in the report; the manager is notified (unless they counted).
            "big_difference": count.alerted,
        }


# ---------------------------------------------------------------------------
# opening stock: a new branch registers what it already has (first-time setup)


@mcp.tool()
def get_opening_stock_items(count: int = 10, branch_id: str | None = None, location: str | None = None) -> dict[str, Any]:
    """First-time setup: items whose current stock is not registered yet (a new branch already
    has stock before IBC). Ask how much there is of one item at a time, then call
    register_opening_stock. Branch Managers and admins only."""
    with SessionLocal() as db:
        user = _user(db)
        where = _stock_location(db, user, location, branch_id)
        result = _call(list_opening_items_service, db, user, where)
        todo = [item for item in result.items if not item.registered]
        return {
            "registered": result.registered,
            "total": result.total,
            "still_to_register": len(todo),
            "items": [
                {
                    "item_id": str(item.item_id),
                    "item": item.item_name,
                    "unit": item.unit,
                    "pack": f"{_fmt(item.pack_size)} {item.unit}",
                }
                for item in todo[: max(1, min(count, 25))]
            ],
        }


@mcp.tool()
def register_opening_stock(
    item_id: str,
    quantity: float | None = None,
    packs: int | None = None,
    spoken_text: str | None = None,
    branch_id: str | None = None,
    location: str | None = None,
) -> dict[str, Any]:
    """Register how much of an item is on the shelf now, as its starting stock (first-time setup
    only; once an item has stock records, use submit_count instead). Give the amount in the item's
    unit (e.g. 25 for 25 kg) or in full packs; 0 means none. Repeat it back and get a yes first.
    Pass what the user said as `spoken_text`."""
    with SessionLocal() as db:
        user = _user(db)
        where = _stock_location(db, user, location, branch_id)
        try:
            item_uuid = UUID(item_id)
        except ValueError:
            raise ToolError("Item not found; use get_opening_stock_items or search_inventory_items.") from None
        count = _call(
            register_opening_stock_service,
            db,
            user,
            where,
            item_uuid,
            quantity=quantity,
            packs=packs,
            source=StockMovementSource.CLAUDE,
            spoken_text=spoken_text,
        )
        return {"registered": f"{_fmt(count.counted_quantity)} {count.item.unit} {count.item.item_name}"}


# ---------------------------------------------------------------------------
# Alexa: a separate endpoint (/alexa/mcp) with the voice tools only. Every active user may use
# it (staff included); Claude (/mcp, all tools) is only for admins/managers a super admin allowed.

ALEXA_TOOLS = (
    list_my_branches,
    search_inventory_items,
    get_stock,
    record_usage,
    record_waste,
    undo_last_usage,
    get_recon_items,
    submit_count,
    get_opening_stock_items,
    register_opening_stock,
    list_pending_deliveries,
    confirm_delivery,
    list_incoming_orders,
    receive_order,
    get_store_status,
    get_roster,
    # Branch order cart: the services allow Branch Managers only (staff get a clear refusal).
    # There is no submit tool: a manager reviews and submits the cart in the IBC app.
    view_branch_cart,
    add_item_to_branch_cart,
    update_branch_cart_item,
    remove_branch_cart_item,
)

alexa_mcp = FastMCP(
    name="IBC Alexa",
    instructions=(
        "Voice tools for the IBC kitchen. You act as the signed-in user, with their role and branch. "
        "Answers are read aloud: keep them to one or two short sentences. "
        "Before recording usage, waste, a count or a delivery, repeat the item and amount and get a yes. "
        "If something was wrong, use undo_last_usage. For a recon, call get_recon_items and ask one item "
        "at a time. To register the stock a new branch already has (first-time setup), call "
        "get_opening_stock_items and ask about one item at a time, then register_opening_stock. "
        "To add to the branch order cart (Branch Managers only): find the item with "
        "search_inventory_items; if the amount is missing, ask how much; if several items match, "
        "ask which one; say the packs it rounds up to (e.g. '5 kg is one 10 kg pack') and get a yes "
        "before add_item_to_branch_cart. If the item is already in the cart, ask whether to add more "
        "or change the amount. Nobody can submit an order or pay by voice: tell them to review and "
        "submit the cart in the IBC app."
    ),
    stateless_http=True,
    json_response=True,
    streamable_http_path="/",
    transport_security=TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=settings.MCP_ALLOWED_HOSTS,
    ),
)
for _tool in ALEXA_TOOLS:
    alexa_mcp.tool()(_tool)


def build_alexa_asgi_app() -> ASGIApp:
    return McpBearerAuth(alexa_mcp.streamable_http_app(), kind=ALEXA)
