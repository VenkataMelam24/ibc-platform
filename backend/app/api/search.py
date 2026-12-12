import logging
from datetime import date, datetime
from urllib.parse import quote

from fastapi import APIRouter, Depends, Query
from sqlalchemy import String, cast, or_, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, get_db
from app.models.branch import Branch
from app.models.branch_audit import BranchAuditReport
from app.models.inventory import (
    BranchStockLevel,
    InventoryItem,
    InventoryOrder,
    InventoryVendor,
    WarehouseProduct,
    WarehouseProductAlias,
    WarehouseVendorPurchaseOrder,
)
from app.models.user import User, UserRole, UserStatus
from app.models.user_branch_assignment import UserBranchAssignment


router = APIRouter(prefix="/api/search", tags=["search"])
logger = logging.getLogger(__name__)

ADMIN_ROLES = {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}
ASSIGNED_BRANCH_ROLES = {
    UserRole.BRANCH_MANAGER,
    UserRole.OPERATIONS_MANAGER,
    UserRole.STAKEHOLDER,
}
MAX_RESULTS_PER_GROUP = 5
MAX_QUERY_LENGTH = 100


@router.get("")
def global_search(
    q: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    query = _normalize_query(q)
    if len(query) < 2:
        return {"query": query, "groups": []}

    groups = []
    for builder in (
        _search_users,
        _search_branches,
        _search_inventory,
        _search_orders,
        _search_audit_reports,
    ):
        try:
            group = builder(db, current_user, query)
        except Exception:
            logger.debug("Global search category failed", exc_info=True)
            continue
        if group and group["results"]:
            groups.append(group)

    return {"query": query, "groups": groups}


def _search_users(db: Session, current_user: User, query: str) -> dict | None:
    pattern = _ilike_pattern(query)
    role_filter = cast(User.role, String).ilike(pattern, escape="\\")
    text_filter = or_(
        User.full_name.ilike(pattern, escape="\\"),
        User.email.ilike(pattern, escape="\\"),
        role_filter,
    )

    if current_user.role in ADMIN_ROLES:
        rows = db.execute(
            select(User)
            .where(
                User.is_active.is_(True),
                User.status == UserStatus.ACTIVE,
                text_filter,
            )
            .order_by(User.full_name.asc())
            .limit(MAX_RESULTS_PER_GROUP),
        ).scalars()
        results = [
            _result(
                id=f"user:{user.id}",
                title=user.full_name,
                subtitle=f"{_role_label(user.role)} · {user.email}",
                type_="users",
                url=f"/super-admin/users?search={_url_query(user.full_name)}",
                icon="Users",
            )
            for user in rows
        ]
        return _group("users", "Users", results)

    if current_user.role not in {UserRole.BRANCH_MANAGER, UserRole.OPERATIONS_MANAGER}:
        return None

    assigned_branch_ids = _assigned_branch_ids(db, current_user)
    if not assigned_branch_ids:
        return None

    rows = db.execute(
        select(User, Branch)
        .join(UserBranchAssignment, UserBranchAssignment.user_id == User.id)
        .join(Branch, Branch.id == UserBranchAssignment.branch_id)
        .where(
            UserBranchAssignment.branch_id.in_(assigned_branch_ids),
            User.role.in_([UserRole.STAFF, UserRole.BRANCH_MANAGER]),
            User.is_active.is_(True),
            User.status == UserStatus.ACTIVE,
            text_filter,
        )
        .order_by(User.full_name.asc(), Branch.name.asc())
        .limit(MAX_RESULTS_PER_GROUP * 2),
    ).all()

    seen_user_ids = set()
    results = []
    for user, branch in rows:
        if user.id in seen_user_ids:
            continue
        seen_user_ids.add(user.id)
        if current_user.role == UserRole.BRANCH_MANAGER:
            url = f"/branch-manager/staff/all?search={_url_query(user.full_name)}"
        else:
            url = f"/operations-manager/branches?search={_url_query(user.full_name)}"
        results.append(
            _result(
                id=f"staff:{user.id}",
                title=user.full_name,
                subtitle=f"{_role_label(user.role)} · {branch.name} · {user.email}",
                type_="staff",
                url=url,
                icon="Users",
            ),
        )
        if len(results) >= MAX_RESULTS_PER_GROUP:
            break

    return _group("staff", "Staff", results)


def _search_branches(db: Session, current_user: User, query: str) -> dict | None:
    if current_user.role not in ADMIN_ROLES | {UserRole.OPERATIONS_MANAGER}:
        return None

    pattern = _ilike_pattern(query)
    filters = [
        Branch.is_active.is_(True),
        or_(
            Branch.name.ilike(pattern, escape="\\"),
            Branch.code.ilike(pattern, escape="\\"),
            Branch.city.ilike(pattern, escape="\\"),
        ),
    ]
    if current_user.role == UserRole.OPERATIONS_MANAGER:
        assigned_branch_ids = _assigned_branch_ids(db, current_user)
        if not assigned_branch_ids:
            return None
        filters.append(Branch.id.in_(assigned_branch_ids))

    branches = db.execute(
        select(Branch)
        .where(*filters)
        .order_by(Branch.name.asc())
        .limit(MAX_RESULTS_PER_GROUP),
    ).scalars()

    results = []
    for branch in branches:
        if current_user.role == UserRole.OPERATIONS_MANAGER:
            url = f"/operations-manager/branches/{branch.id}"
        else:
            url = f"/super-admin/branches/{branch.id}"
        results.append(
            _result(
                id=f"branch:{branch.id}",
                title=branch.name,
                subtitle=f"{branch.code} · {branch.city}",
                type_="branches",
                url=url,
                icon="GitBranch",
            ),
        )
    return _group("branches", "Branches", results)


def _search_inventory(db: Session, current_user: User, query: str) -> dict | None:
    if current_user.role in ADMIN_ROLES:
        return _search_admin_inventory(db, query)
    if current_user.role in {UserRole.BRANCH_MANAGER, UserRole.OPERATIONS_MANAGER}:
        return _search_branch_inventory(db, current_user, query)
    return None


def _search_admin_inventory(db: Session, query: str) -> dict | None:
    pattern = _ilike_pattern(query)
    results = []

    warehouse_products = db.execute(
        select(WarehouseProduct)
        .where(
            WarehouseProduct.is_active.is_(True),
            or_(
                WarehouseProduct.product_name.ilike(pattern, escape="\\"),
                WarehouseProduct.display_name.ilike(pattern, escape="\\"),
                WarehouseProduct.product_code.ilike(pattern, escape="\\"),
                WarehouseProduct.category.ilike(pattern, escape="\\"),
                WarehouseProduct.id.in_(
                    select(WarehouseProductAlias.product_id).where(
                        WarehouseProductAlias.alias_name.ilike(pattern, escape="\\"),
                    ),
                ),
            ),
        )
        .order_by(WarehouseProduct.display_name.asc())
        .limit(MAX_RESULTS_PER_GROUP),
    ).scalars()
    for product in warehouse_products:
        pack = f"{product.quantity_per_pack:g} {product.quantity_unit} {product.pack_type}"
        results.append(
            _result(
                id=f"warehouse-product:{product.id}",
                title=product.display_name,
                subtitle=f"{product.product_code or 'No code'} · {pack} · Warehouse Product",
                type_="inventory",
                url=f"/super-admin/inventory?search={_url_query(product.display_name)}",
                icon="Package",
            ),
        )

    if len(results) < MAX_RESULTS_PER_GROUP:
        branch_items = db.execute(
            select(InventoryItem)
            .where(
                InventoryItem.is_active.is_(True),
                or_(
                    InventoryItem.item_name.ilike(pattern, escape="\\"),
                    InventoryItem.pack_description.ilike(pattern, escape="\\"),
                    InventoryItem.barcode.ilike(pattern, escape="\\"),
                ),
            )
            .order_by(InventoryItem.item_name.asc())
            .limit(MAX_RESULTS_PER_GROUP - len(results)),
        ).scalars()
        for item in branch_items:
            results.append(
                _result(
                    id=f"inventory-item:{item.id}",
                    title=item.item_name,
                    subtitle=f"{item.barcode} · {item.pack_description} · Branch Inventory",
                    type_="inventory",
                    url=f"/super-admin/inventory?search={_url_query(item.item_name)}",
                    icon="Package",
                ),
            )

    return _group("inventory", "Inventory", results)


def _search_branch_inventory(db: Session, current_user: User, query: str) -> dict | None:
    assigned_branch_ids = _assigned_branch_ids(db, current_user)
    if not assigned_branch_ids:
        return None

    pattern = _ilike_pattern(query)
    rows = db.execute(
        select(BranchStockLevel, InventoryItem, Branch)
        .join(InventoryItem, InventoryItem.id == BranchStockLevel.item_id)
        .join(Branch, Branch.id == BranchStockLevel.branch_id)
        .where(
            BranchStockLevel.branch_id.in_(assigned_branch_ids),
            InventoryItem.is_active.is_(True),
            InventoryItem.is_branch_visible.is_(True),
            InventoryItem.is_warehouse_only.is_(False),
            or_(
                InventoryItem.item_name.ilike(pattern, escape="\\"),
                InventoryItem.pack_description.ilike(pattern, escape="\\"),
                InventoryItem.barcode.ilike(pattern, escape="\\"),
            ),
        )
        .order_by(InventoryItem.item_name.asc(), Branch.name.asc())
        .limit(MAX_RESULTS_PER_GROUP),
    ).all()

    if current_user.role == UserRole.BRANCH_MANAGER:
        base_url = "/branch-manager/inventory"
    else:
        base_url = "/operations-manager/inventory"

    results = [
        _result(
            id=f"branch-inventory:{stock_level.branch_id}:{item.id}",
            title=item.item_name,
            subtitle=f"{item.barcode} · {item.pack_description} · {branch.name}",
            type_="inventory",
            url=f"{base_url}?search={_url_query(item.item_name)}",
            icon="Package",
            metadata={"branch_id": str(stock_level.branch_id)},
        )
        for stock_level, item, branch in rows
    ]
    return _group("inventory", "Inventory", results)


def _search_orders(db: Session, current_user: User, query: str) -> dict | None:
    if current_user.role in ADMIN_ROLES:
        return _search_admin_orders(db, query)
    if current_user.role in {UserRole.BRANCH_MANAGER, UserRole.OPERATIONS_MANAGER}:
        return _search_branch_orders(db, current_user, query)
    return None


def _search_admin_orders(db: Session, query: str) -> dict | None:
    pattern = _ilike_pattern(query)
    results = []

    branch_orders = db.execute(
        select(InventoryOrder)
        .join(Branch, Branch.id == InventoryOrder.branch_id)
        .where(
            or_(
                InventoryOrder.order_number.ilike(pattern, escape="\\"),
                InventoryOrder.status.ilike(pattern, escape="\\"),
                Branch.name.ilike(pattern, escape="\\"),
                Branch.code.ilike(pattern, escape="\\"),
            ),
        )
        .options(joinedload(InventoryOrder.branch))
        .order_by(InventoryOrder.submitted_at.desc())
        .limit(MAX_RESULTS_PER_GROUP),
    ).scalars()
    for order in branch_orders:
        results.append(
            _result(
                id=f"inventory-order:{order.id}",
                title=order.order_number,
                subtitle=f"{order.branch.name if order.branch else 'Branch'} · {order.status} · {_format_date(order.submitted_at)}",
                type_="orders",
                url=f"/super-admin/inventory/orders/{order.id}",
                icon="ShoppingCart",
            ),
        )

    if len(results) < MAX_RESULTS_PER_GROUP:
        warehouse_pos = db.execute(
            select(WarehouseVendorPurchaseOrder)
            .join(InventoryVendor, InventoryVendor.id == WarehouseVendorPurchaseOrder.vendor_id)
            .where(
                or_(
                    WarehouseVendorPurchaseOrder.po_number.ilike(pattern, escape="\\"),
                    WarehouseVendorPurchaseOrder.status.ilike(pattern, escape="\\"),
                    InventoryVendor.vendor_name.ilike(pattern, escape="\\"),
                ),
            )
            .options(joinedload(WarehouseVendorPurchaseOrder.vendor))
            .order_by(WarehouseVendorPurchaseOrder.created_at.desc())
            .limit(MAX_RESULTS_PER_GROUP - len(results)),
        ).scalars()
        for po in warehouse_pos:
            results.append(
                _result(
                    id=f"warehouse-po:{po.id}",
                    title=po.po_number,
                    subtitle=f"{po.vendor.vendor_name if po.vendor else 'Vendor'} · {po.status} · {_format_date(po.created_at)}",
                    type_="orders",
                    url=f"/super-admin/inventory/orders?search={_url_query(po.po_number)}",
                    icon="ShoppingCart",
                ),
            )

    return _group("orders", "Orders", results)


def _search_branch_orders(db: Session, current_user: User, query: str) -> dict | None:
    assigned_branch_ids = _assigned_branch_ids(db, current_user)
    if not assigned_branch_ids:
        return None

    pattern = _ilike_pattern(query)
    orders = db.execute(
        select(InventoryOrder)
        .join(Branch, Branch.id == InventoryOrder.branch_id)
        .where(
            InventoryOrder.branch_id.in_(assigned_branch_ids),
            or_(
                InventoryOrder.order_number.ilike(pattern, escape="\\"),
                InventoryOrder.status.ilike(pattern, escape="\\"),
                Branch.name.ilike(pattern, escape="\\"),
                Branch.code.ilike(pattern, escape="\\"),
            ),
        )
        .options(joinedload(InventoryOrder.branch))
        .order_by(InventoryOrder.submitted_at.desc())
        .limit(MAX_RESULTS_PER_GROUP),
    ).scalars()

    if current_user.role == UserRole.BRANCH_MANAGER:
        list_url = "/branch-manager/orders"
        detail_prefix = "/branch-manager/orders"
    else:
        list_url = "/operations-manager/inventory"
        detail_prefix = None

    results = []
    for order in orders:
        url = (
            f"{detail_prefix}/{order.id}"
            if detail_prefix
            else f"{list_url}?search={_url_query(order.order_number)}"
        )
        results.append(
            _result(
                id=f"inventory-order:{order.id}",
                title=order.order_number,
                subtitle=f"{order.branch.name if order.branch else 'Branch'} · {order.status} · {_format_date(order.submitted_at)}",
                type_="orders",
                url=url,
                icon="ShoppingCart",
            ),
        )
    return _group("orders", "Orders", results)


def _search_audit_reports(db: Session, current_user: User, query: str) -> dict | None:
    if current_user.role not in ADMIN_ROLES | ASSIGNED_BRANCH_ROLES:
        return None

    pattern = _ilike_pattern(query)
    filters = [
        or_(
            Branch.name.ilike(pattern, escape="\\"),
            Branch.code.ilike(pattern, escape="\\"),
            BranchAuditReport.overall_notes.ilike(pattern, escape="\\"),
            BranchAuditReport.review_notes.ilike(pattern, escape="\\"),
            cast(BranchAuditReport.status, String).ilike(pattern, escape="\\"),
            cast(BranchAuditReport.score_label, String).ilike(pattern, escape="\\"),
        ),
    ]
    if current_user.role not in ADMIN_ROLES:
        assigned_branch_ids = _assigned_branch_ids(db, current_user)
        if not assigned_branch_ids:
            return None
        filters.append(BranchAuditReport.branch_id.in_(assigned_branch_ids))

    reports = db.execute(
        select(BranchAuditReport)
        .join(Branch, Branch.id == BranchAuditReport.branch_id)
        .where(*filters)
        .options(joinedload(BranchAuditReport.branch))
        .order_by(BranchAuditReport.audit_date.desc(), BranchAuditReport.audit_time.desc())
        .limit(MAX_RESULTS_PER_GROUP),
    ).scalars()

    results = []
    for report in reports:
        url = _audit_report_url(current_user.role, report.id, query)
        results.append(
            _result(
                id=f"audit-report:{report.id}",
                title=f"Audit Report · {report.branch.name if report.branch else 'Branch'}",
                subtitle=f"{report.score_label.value} · {report.status.value} · {_format_date(report.audit_date)}",
                type_="audits",
                url=url,
                icon="ClipboardCheck",
            ),
        )
    return _group("audits", "Audit Reports", results)


def _audit_report_url(role: UserRole, report_id, query: str) -> str:
    if role in ADMIN_ROLES:
        return f"/super-admin/audits/{report_id}"
    if role == UserRole.BRANCH_MANAGER:
        return f"/branch-manager/audits/{report_id}"
    if role == UserRole.STAKEHOLDER:
        return f"/stakeholder/audits/{report_id}"
    return f"/operations-manager/audit?search={_url_query(query)}"


def _assigned_branch_ids(db: Session, user: User) -> list:
    return list(
        db.scalars(
            select(UserBranchAssignment.branch_id).where(
                UserBranchAssignment.user_id == user.id,
            ),
        ).all(),
    )


def _normalize_query(value: str | None) -> str:
    return (value or "").strip().lower()[:MAX_QUERY_LENGTH]


def _escape_like(value: str) -> str:
    return (
        value.replace("\\", "\\\\")
        .replace("%", "\\%")
        .replace("_", "\\_")
    )


def _ilike_pattern(query: str) -> str:
    return f"%{_escape_like(query)}%"


def _url_query(value: str) -> str:
    return quote(value, safe="")


def _role_label(role: UserRole) -> str:
    return role.value.replace("_", " ").title()


def _format_date(value: date | datetime | None) -> str:
    if value is None:
        return "No date"
    return value.date().isoformat() if isinstance(value, datetime) else value.isoformat()


def _group(type_: str, label: str, results: list[dict]) -> dict:
    return {
        "type": type_,
        "label": label,
        "results": results[:MAX_RESULTS_PER_GROUP],
    }


def _result(
    *,
    id: str,
    title: str,
    subtitle: str,
    type_: str,
    url: str,
    icon: str,
    metadata: dict | None = None,
) -> dict:
    return {
        "id": id,
        "title": title,
        "subtitle": subtitle,
        "type": type_,
        "url": url,
        "icon": icon,
        "metadata": metadata or {},
    }
