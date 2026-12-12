"""Quantity stock mode: the stock ledger.

`StockMovement` is append-only: every change to stock in quantity mode is one row
(+ in, - out, in the item's unit). `StockBalance` holds the running total per location
and item, and is updated in the same transaction as each movement.
See docs/QUANTITY_STOCK_MODE_DESIGN.md.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class StockLocationType(StrEnum):
    WAREHOUSE = "WAREHOUSE"
    BRANCH = "BRANCH"


class StockMovementType(StrEnum):
    OPENING = "OPENING"
    VENDOR_RECEIPT = "VENDOR_RECEIPT"
    TRANSFER_OUT = "TRANSFER_OUT"
    TRANSFER_IN = "TRANSFER_IN"
    USED = "USED"
    WASTE = "WASTE"
    RECON_ADJUST = "RECON_ADJUST"
    UNDO = "UNDO"


class StockMovementSource(StrEnum):
    APP = "APP"
    ALEXA = "ALEXA"
    CLAUDE = "CLAUDE"
    SYSTEM = "SYSTEM"


_LOCATION_CHECK = (
    "(location_type = 'WAREHOUSE' AND branch_id IS NULL) "
    "OR (location_type = 'BRANCH' AND branch_id IS NOT NULL)"
)


class StockMovement(Base):
    __tablename__ = "stock_movements"
    __table_args__ = (
        CheckConstraint(_LOCATION_CHECK, name="location"),
        CheckConstraint("quantity <> 0", name="quantity_nonzero"),
        Index("ix_stock_movements_location_item", "location_type", "branch_id", "item_id"),
        Index("ix_stock_movements_created_at", "created_at"),
        Index(
            "ux_stock_movements_one_undo",
            "reverses_movement_id",
            unique=True,
            postgresql_where="reverses_movement_id IS NOT NULL",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    location_type: Mapped[str] = mapped_column(String(20), nullable=False)
    branch_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("branches.id", ondelete="RESTRICT"), nullable=True
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("inventory_items.id", ondelete="RESTRICT"), nullable=False
    )
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3), nullable=False)
    movement_type: Mapped[str] = mapped_column(String(30), nullable=False)

    vendor_po_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_vendor_purchase_orders.id", ondelete="SET NULL"),
        nullable=True,
    )
    invoice_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("warehouse_vendor_invoices.id", ondelete="SET NULL"), nullable=True
    )
    inventory_order_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("inventory_orders.id", ondelete="SET NULL"), nullable=True
    )
    reverses_movement_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("stock_movements.id", ondelete="RESTRICT"), nullable=True
    )

    source: Mapped[str] = mapped_column(String(20), nullable=False, default=StockMovementSource.APP.value)
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    device_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    spoken_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    expiry_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    item = relationship("InventoryItem")
    actor_user = relationship("User")


class StockBalance(Base):
    __tablename__ = "stock_balances"
    __table_args__ = (
        CheckConstraint(_LOCATION_CHECK, name="location"),
        # One row per location + item. NULLS NOT DISTINCT so the warehouse (branch_id NULL)
        # also gets exactly one row per item.
        Index(
            "ux_stock_balances_location_item",
            "location_type",
            "branch_id",
            "item_id",
            unique=True,
            postgresql_nulls_not_distinct=True,
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    location_type: Mapped[str] = mapped_column(String(20), nullable=False)
    branch_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("branches.id", ondelete="RESTRICT"), nullable=True
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("inventory_items.id", ondelete="RESTRICT"), nullable=False
    )
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3), nullable=False, default=Decimal("0"))
    last_counted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_counted_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    item = relationship("InventoryItem")


class StockCount(Base):
    """One recon count: what staff counted against what the ledger expected.

    Every count is kept (also when nothing was off), so the recon differences report shows
    them all. A non-zero difference is also booked as a RECON_ADJUST movement (`movement_id`).
    """

    __tablename__ = "stock_counts"
    __table_args__ = (
        CheckConstraint(_LOCATION_CHECK, name="location"),
        Index("ix_stock_counts_location_created", "location_type", "branch_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    location_type: Mapped[str] = mapped_column(String(20), nullable=False)
    branch_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("branches.id", ondelete="RESTRICT"), nullable=True
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("inventory_items.id", ondelete="RESTRICT"), nullable=False
    )
    expected_quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3), nullable=False)
    counted_quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3), nullable=False)
    difference: Mapped[Decimal] = mapped_column(Numeric(12, 3), nullable=False)
    # |difference| / expected x 100; null when nothing was expected (no percentage possible).
    difference_percent: Mapped[Decimal | None] = mapped_column(Numeric(8, 2), nullable=True)
    alerted: Mapped[bool] = mapped_column(nullable=False, default=False)
    movement_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("stock_movements.id", ondelete="RESTRICT"), nullable=True
    )
    source: Mapped[str] = mapped_column(String(20), nullable=False, default=StockMovementSource.APP.value)
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    device_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    spoken_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    item = relationship("InventoryItem")
    actor = relationship("User")
