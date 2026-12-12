import uuid
from datetime import date
from decimal import Decimal

from datetime import UTC, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Index, Integer, JSON, Numeric, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.mixins import TimestampMixin


class InventoryItem(TimestampMixin, Base):
    __tablename__ = "inventory_items"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    item_name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    pack_description: Mapped[str] = mapped_column(String(255), nullable=False)
    pack_size: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    unit: Mapped[str] = mapped_column(String(30), nullable=False)
    price_per_unit: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    currency: Mapped[str] = mapped_column(
        String(3),
        default="EUR",
        server_default="EUR",
        nullable=False,
    )
    barcode: Mapped[str] = mapped_column(
        String(32),
        unique=True,
        index=True,
        nullable=False,
    )
    barcode_type: Mapped[str] = mapped_column(
        String(30),
        default="CODE128",
        server_default="CODE128",
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
        nullable=False,
        index=True,
    )
    is_branch_visible: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
        nullable=False,
        index=True,
    )
    is_warehouse_only: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default="false",
        nullable=False,
        index=True,
    )
    last_sequence_number: Mapped[int] = mapped_column(
        Integer,
        default=0,
        server_default="0",
        nullable=False,
    )
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    updated_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    created_by = relationship("User", foreign_keys=[created_by_id])
    updated_by = relationship("User", foreign_keys=[updated_by_id])
    branch_stock_limits = relationship(
        "BranchStockLimit",
        back_populates="item",
        cascade="all, delete-orphan",
    )
    batches = relationship(
        "InventoryBatch",
        back_populates="item",
        cascade="all, delete-orphan",
    )
    units = relationship(
        "InventoryUnit",
        back_populates="item",
        cascade="all, delete-orphan",
    )
    order_items = relationship("InventoryOrderItem", back_populates="item")
    vendor_prices = relationship(
        "InventoryVendorProductPrice",
        back_populates="item",
        cascade="all, delete-orphan",
    )


class WarehouseProduct(TimestampMixin, Base):
    __tablename__ = "warehouse_products"
    __table_args__ = (
        Index("ix_warehouse_products_product_name", "product_name"),
        Index("ix_warehouse_products_display_name", "display_name"),
        Index("ix_warehouse_products_product_code", "product_code", unique=True),
        Index("ix_warehouse_products_is_active", "is_active"),
        Index("ix_warehouse_products_create_in_branch_inventory", "create_in_branch_inventory"),
        Index("ix_warehouse_products_branch_inventory_item_id", "branch_inventory_item_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    product_name: Mapped[str] = mapped_column(String(255), nullable=False)
    display_name: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    product_code: Mapped[str | None] = mapped_column(String(32), unique=True, nullable=True)
    pack_type: Mapped[str] = mapped_column(String(50), nullable=False)
    quantity_per_pack: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    quantity_unit: Mapped[str] = mapped_column(String(30), nullable=False)
    category: Mapped[str | None] = mapped_column(String(100), nullable=True)
    image_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    min_stock: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    reorder_point: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    max_stock: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
        nullable=False,
    )
    create_in_branch_inventory: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default="false",
        nullable=False,
    )
    branch_inventory_item_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    updated_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    created_by = relationship("User", foreign_keys=[created_by_id])
    updated_by = relationship("User", foreign_keys=[updated_by_id])
    branch_inventory_item = relationship("InventoryItem", foreign_keys=[branch_inventory_item_id])
    aliases = relationship(
        "WarehouseProductAlias",
        back_populates="product",
        cascade="all, delete-orphan",
    )
    vendor_prices = relationship(
        "InventoryVendorProductPrice",
        back_populates="warehouse_product",
        cascade="all, delete-orphan",
    )
    vendor_purchase_order_items = relationship(
        "WarehouseVendorPurchaseOrderItem",
        back_populates="warehouse_product",
    )
    procurement_cart_items = relationship(
        "WarehouseProcurementCartItem",
        back_populates="warehouse_product",
        cascade="all, delete-orphan",
    )
    price_history = relationship(
        "InventoryVendorPriceHistory",
        back_populates="warehouse_product",
        cascade="all, delete-orphan",
    )


class WarehouseProductAlias(TimestampMixin, Base):
    __tablename__ = "warehouse_product_aliases"
    __table_args__ = (
        UniqueConstraint(
            "product_id",
            "alias_name",
            name="uq_warehouse_product_alias_product_alias",
        ),
        Index("ix_warehouse_product_aliases_product_id", "product_id"),
        Index("ix_warehouse_product_aliases_alias_name", "alias_name"),
        Index("ix_warehouse_product_aliases_is_active", "is_active"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_products.id", ondelete="CASCADE"),
        nullable=False,
    )
    alias_name: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
        nullable=False,
    )
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    updated_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    product = relationship("WarehouseProduct", back_populates="aliases")
    created_by = relationship("User", foreign_keys=[created_by_id])
    updated_by = relationship("User", foreign_keys=[updated_by_id])


class InventoryVendor(TimestampMixin, Base):
    __tablename__ = "inventory_vendors"
    __table_args__ = (
        Index("ix_inventory_vendors_vendor_name", "vendor_name"),
        Index("ix_inventory_vendors_is_active", "is_active"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    vendor_name: Mapped[str] = mapped_column(String(255), nullable=False)
    contact_person: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    tax_number: Mapped[str | None] = mapped_column(String(100), nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    updated_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    created_by = relationship("User", foreign_keys=[created_by_id])
    updated_by = relationship("User", foreign_keys=[updated_by_id])
    product_prices = relationship(
        "InventoryVendorProductPrice",
        back_populates="vendor",
        cascade="all, delete-orphan",
    )
    vendor_purchase_orders = relationship(
        "WarehouseVendorPurchaseOrder",
        back_populates="vendor",
    )
    procurement_cart_items = relationship(
        "WarehouseProcurementCartItem",
        back_populates="vendor",
        cascade="all, delete-orphan",
    )


class InventoryVendorProductPrice(TimestampMixin, Base):
    __tablename__ = "inventory_vendor_product_prices"
    __table_args__ = (
        UniqueConstraint(
            "vendor_id",
            "item_id",
            name="uq_inventory_vendor_product_prices_vendor_item",
        ),
        UniqueConstraint(
            "vendor_id",
            "warehouse_product_id",
            name="uq_inventory_vendor_product_prices_vendor_warehouse_product",
        ),
        Index("ix_inventory_vendor_product_prices_vendor_id", "vendor_id"),
        Index("ix_inventory_vendor_product_prices_item_id", "item_id"),
        Index("ix_inventory_vendor_product_prices_warehouse_product_id", "warehouse_product_id"),
        Index("ix_inventory_vendor_product_prices_is_active", "is_active"),
        Index("ix_inventory_vendor_product_prices_updated_at", "updated_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    vendor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_vendors.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=True,
    )
    warehouse_product_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_products.id", ondelete="CASCADE"),
        nullable=True,
    )
    unit_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    currency: Mapped[str] = mapped_column(
        String(3),
        default="EUR",
        server_default="EUR",
        nullable=False,
    )
    min_order_quantity: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    lead_time_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    effective_from: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    updated_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    vendor = relationship("InventoryVendor", back_populates="product_prices")
    item = relationship("InventoryItem", back_populates="vendor_prices")
    warehouse_product = relationship("WarehouseProduct", back_populates="vendor_prices")
    created_by = relationship("User", foreign_keys=[created_by_id])
    updated_by = relationship("User", foreign_keys=[updated_by_id])
    price_history = relationship(
        "InventoryVendorPriceHistory",
        back_populates="vendor_price",
        cascade="all, delete-orphan",
    )
    procurement_cart_items = relationship(
        "WarehouseProcurementCartItem",
        back_populates="vendor_price",
        cascade="all, delete-orphan",
    )
    vendor_purchase_order_items = relationship(
        "WarehouseVendorPurchaseOrderItem",
        back_populates="vendor_price",
    )


class InventoryVendorPriceHistory(Base):
    __tablename__ = "inventory_vendor_price_history"
    __table_args__ = (
        Index("ix_inventory_vendor_price_history_vendor_price_id", "vendor_price_id"),
        Index("ix_inventory_vendor_price_history_warehouse_product_id", "warehouse_product_id"),
        Index("ix_inventory_vendor_price_history_vendor_id", "vendor_id"),
        Index("ix_inventory_vendor_price_history_changed_at", "changed_at"),
        Index("ix_inventory_vendor_price_history_source", "source"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    vendor_price_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_vendor_product_prices.id", ondelete="SET NULL"),
        nullable=True,
    )
    warehouse_product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_products.id", ondelete="CASCADE"),
        nullable=False,
    )
    vendor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_vendors.id", ondelete="CASCADE"),
        nullable=False,
    )
    old_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    new_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    source: Mapped[str] = mapped_column(String(40), nullable=False)
    changed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    vendor_price = relationship("InventoryVendorProductPrice", back_populates="price_history")
    warehouse_product = relationship("WarehouseProduct", back_populates="price_history")
    vendor = relationship("InventoryVendor")
    changed_by = relationship("User", foreign_keys=[changed_by_id])


class WarehouseProcurementCart(TimestampMixin, Base):
    __tablename__ = "warehouse_procurement_carts"
    __table_args__ = (
        Index("ix_warehouse_procurement_carts_user_id", "user_id"),
        Index("ix_warehouse_procurement_carts_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(30),
        default="ACTIVE",
        server_default="ACTIVE",
        nullable=False,
    )

    user = relationship("User")
    items = relationship(
        "WarehouseProcurementCartItem",
        back_populates="cart",
        cascade="all, delete-orphan",
    )


class WarehouseProcurementCartItem(TimestampMixin, Base):
    __tablename__ = "warehouse_procurement_cart_items"
    __table_args__ = (
        UniqueConstraint(
            "cart_id",
            "warehouse_product_id",
            "vendor_id",
            name="uq_warehouse_procurement_cart_item_product_vendor",
        ),
        Index("ix_warehouse_procurement_cart_items_cart_id", "cart_id"),
        Index("ix_warehouse_procurement_cart_items_warehouse_product_id", "warehouse_product_id"),
        Index("ix_warehouse_procurement_cart_items_vendor_id", "vendor_id"),
        Index("ix_warehouse_procurement_cart_items_vendor_price_id", "vendor_price_id"),
        Index("ix_warehouse_procurement_cart_items_source", "source"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    cart_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_procurement_carts.id", ondelete="CASCADE"),
        nullable=False,
    )
    warehouse_product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_products.id", ondelete="CASCADE"),
        nullable=False,
    )
    vendor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_vendors.id", ondelete="CASCADE"),
        nullable=False,
    )
    vendor_price_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_vendor_product_prices.id", ondelete="CASCADE"),
        nullable=False,
    )
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    currency: Mapped[str] = mapped_column(
        String(3),
        default="EUR",
        server_default="EUR",
        nullable=False,
    )
    line_total: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    source: Mapped[str] = mapped_column(
        String(50),
        default="manual",
        server_default="manual",
        nullable=False,
    )
    generated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    cart = relationship("WarehouseProcurementCart", back_populates="items")
    warehouse_product = relationship("WarehouseProduct", back_populates="procurement_cart_items")
    vendor = relationship("InventoryVendor", back_populates="procurement_cart_items")
    vendor_price = relationship("InventoryVendorProductPrice", back_populates="procurement_cart_items")


class WarehouseVendorPurchaseOrder(TimestampMixin, Base):
    __tablename__ = "warehouse_vendor_purchase_orders"
    __table_args__ = (
        Index("ix_warehouse_vendor_purchase_orders_po_number", "po_number"),
        Index("ix_warehouse_vendor_purchase_orders_vendor_id", "vendor_id"),
        Index("ix_warehouse_vendor_purchase_orders_status", "status"),
        Index("ix_warehouse_vendor_purchase_orders_created_at", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    po_number: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    vendor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_vendors.id", ondelete="RESTRICT"),
        nullable=False,
    )
    created_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(30),
        default="SENT",
        server_default="SENT",
        nullable=False,
    )
    currency: Mapped[str] = mapped_column(
        String(3),
        default="EUR",
        server_default="EUR",
        nullable=False,
    )
    total_value: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=Decimal("0"),
        server_default="0",
        nullable=False,
    )
    total_quantity: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    item_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    branch_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    # When the PO was last emailed to the vendor (with the PDF), and to which address.
    vendor_emailed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    vendor_emailed_to: Mapped[str | None] = mapped_column(String(255), nullable=True)

    vendor = relationship("InventoryVendor", back_populates="vendor_purchase_orders")
    branch = relationship("Branch", foreign_keys=[branch_id])
    created_by = relationship("User", foreign_keys=[created_by_id])
    items = relationship(
        "WarehouseVendorPurchaseOrderItem",
        back_populates="purchase_order",
        cascade="all, delete-orphan",
    )
    receiving_sessions = relationship(
        "WarehouseVendorReceivingSession",
        back_populates="purchase_order",
    )
    invoices = relationship(
        "WarehouseVendorInvoice",
        back_populates="purchase_order",
        cascade="all, delete-orphan",
    )


class WarehouseVendorPurchaseOrderItem(TimestampMixin, Base):
    __tablename__ = "warehouse_vendor_purchase_order_items"
    __table_args__ = (
        Index("ix_warehouse_vendor_purchase_order_items_purchase_order_id", "purchase_order_id"),
        Index("ix_warehouse_vendor_purchase_order_items_warehouse_product_id", "warehouse_product_id"),
        Index("ix_warehouse_vendor_purchase_order_items_vendor_price_id", "vendor_price_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    purchase_order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_vendor_purchase_orders.id", ondelete="CASCADE"),
        nullable=False,
    )
    warehouse_product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_products.id", ondelete="RESTRICT"),
        nullable=False,
    )
    vendor_price_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_vendor_product_prices.id", ondelete="SET NULL"),
        nullable=True,
    )
    product_name_snapshot: Mapped[str] = mapped_column(String(255), nullable=False)
    display_name_snapshot: Mapped[str | None] = mapped_column(String(255), nullable=True)
    pack_type_snapshot: Mapped[str] = mapped_column(String(50), nullable=False)
    quantity_per_pack_snapshot: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    quantity_unit_snapshot: Mapped[str] = mapped_column(String(30), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    currency: Mapped[str] = mapped_column(
        String(3),
        default="EUR",
        server_default="EUR",
        nullable=False,
    )
    line_total: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    received_quantity: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    purchase_order = relationship("WarehouseVendorPurchaseOrder", back_populates="items")
    warehouse_product = relationship("WarehouseProduct", back_populates="vendor_purchase_order_items")
    vendor_price = relationship("InventoryVendorProductPrice", back_populates="vendor_purchase_order_items")
    receiving_lines = relationship(
        "WarehouseVendorReceivingLine",
        back_populates="purchase_order_item",
    )
    invoice_lines = relationship(
        "WarehouseVendorInvoiceLine",
        back_populates="purchase_order_item",
    )


class WarehouseVendorInvoice(TimestampMixin, Base):
    __tablename__ = "warehouse_vendor_invoices"
    __table_args__ = (
        Index("ix_warehouse_vendor_invoices_purchase_order_id", "purchase_order_id"),
        Index("ix_warehouse_vendor_invoices_vendor_id", "vendor_id"),
        Index("ix_warehouse_vendor_invoices_status", "status"),
        Index("ix_warehouse_vendor_invoices_created_at", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    purchase_order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_vendor_purchase_orders.id", ondelete="CASCADE"),
        nullable=False,
    )
    vendor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_vendors.id", ondelete="RESTRICT"),
        nullable=False,
    )
    uploaded_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    mime_type: Mapped[str | None] = mapped_column(String(120), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="UPLOADED", server_default="UPLOADED", nullable=False)
    invoice_number: Mapped[str | None] = mapped_column(String(120), nullable=True)
    invoice_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    supplier_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    subtotal: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    tax_total: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    grand_total: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    tax_breakdown: Mapped[list | None] = mapped_column(JSON, nullable=True)
    currency: Mapped[str] = mapped_column(String(3), default="EUR", server_default="EUR", nullable=False)
    raw_ocr_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    validation_summary: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    validated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    validated_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    purchase_order = relationship("WarehouseVendorPurchaseOrder", back_populates="invoices")
    vendor = relationship("InventoryVendor")
    uploaded_by = relationship("User", foreign_keys=[uploaded_by_id])
    validated_by = relationship("User", foreign_keys=[validated_by_id])
    lines = relationship(
        "WarehouseVendorInvoiceLine",
        back_populates="invoice",
        cascade="all, delete-orphan",
    )


class WarehouseVendorInvoiceLine(TimestampMixin, Base):
    __tablename__ = "warehouse_vendor_invoice_lines"
    __table_args__ = (
        Index("ix_warehouse_vendor_invoice_lines_invoice_id", "invoice_id"),
        Index("ix_warehouse_vendor_invoice_lines_purchase_order_item_id", "purchase_order_item_id"),
        Index("ix_warehouse_vendor_invoice_lines_warehouse_product_id", "warehouse_product_id"),
        Index("ix_warehouse_vendor_invoice_lines_match_status", "match_status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    invoice_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_vendor_invoices.id", ondelete="CASCADE"),
        nullable=False,
    )
    purchase_order_item_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_vendor_purchase_order_items.id", ondelete="SET NULL"),
        nullable=True,
    )
    warehouse_product_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_products.id", ondelete="SET NULL"),
        nullable=True,
    )
    invoice_product_name: Mapped[str] = mapped_column(String(255), nullable=False)
    matched_product_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    quantity: Mapped[Decimal | None] = mapped_column(Numeric(12, 3), nullable=True)
    unit_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    line_total: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), default="EUR", server_default="EUR", nullable=False)
    match_status: Mapped[str] = mapped_column(String(30), default="UNMATCHED", server_default="UNMATCHED", nullable=False)
    mismatch_reasons: Mapped[list | None] = mapped_column(JSON, nullable=True)
    manual_resolution: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    invoice = relationship("WarehouseVendorInvoice", back_populates="lines")
    purchase_order_item = relationship("WarehouseVendorPurchaseOrderItem", back_populates="invoice_lines")
    warehouse_product = relationship("WarehouseProduct")


class WarehouseVendorReceivingSession(TimestampMixin, Base):
    """Tracks one physical delivery receipt event against a Vendor PO."""

    __tablename__ = "warehouse_vendor_receiving_sessions"
    __table_args__ = (
        Index("ix_warehouse_vendor_receiving_sessions_purchase_order_id", "purchase_order_id"),
        Index("ix_warehouse_vendor_receiving_sessions_vendor_id", "vendor_id"),
        Index("ix_warehouse_vendor_receiving_sessions_invoice_id", "invoice_id"),
        Index("ix_warehouse_vendor_receiving_sessions_status", "status"),
        Index("ix_warehouse_vendor_receiving_sessions_received_at", "received_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    purchase_order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_vendor_purchase_orders.id", ondelete="CASCADE"),
        nullable=False,
    )
    vendor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_vendors.id", ondelete="RESTRICT"),
        nullable=False,
    )
    invoice_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_vendor_invoices.id", ondelete="SET NULL"),
        nullable=True,
    )
    received_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    # PENDING_LABELS → LABELS_PRINTED (→ COMPLETED alias)
    status: Mapped[str] = mapped_column(
        String(30),
        default="PENDING_LABELS",
        server_default="PENDING_LABELS",
        nullable=False,
    )
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Quantity stock mode: status QUANTITY_CONFIRMED, confirmed by received_by at received_at.
    confirmed_via: Mapped[str | None] = mapped_column(String(20), nullable=True)
    device_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    spoken_text: Mapped[str | None] = mapped_column(Text, nullable=True)

    purchase_order = relationship("WarehouseVendorPurchaseOrder", back_populates="receiving_sessions")
    vendor = relationship("InventoryVendor")
    invoice = relationship("WarehouseVendorInvoice")
    received_by = relationship("User", foreign_keys=[received_by_id])
    lines = relationship(
        "WarehouseVendorReceivingLine",
        back_populates="receiving_session",
        cascade="all, delete-orphan",
    )


class WarehouseVendorReceivingLine(TimestampMixin, Base):
    """One line in a receiving session — one PO item, quantity received, linked batch."""

    __tablename__ = "warehouse_vendor_receiving_lines"
    __table_args__ = (
        Index("ix_warehouse_vendor_receiving_lines_session_id", "receiving_session_id"),
        Index("ix_warehouse_vendor_receiving_lines_po_item_id", "purchase_order_item_id"),
        Index("ix_warehouse_vendor_receiving_lines_warehouse_product_id", "warehouse_product_id"),
        Index("ix_warehouse_vendor_receiving_lines_batch_id", "batch_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    receiving_session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_vendor_receiving_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    purchase_order_item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_vendor_purchase_order_items.id", ondelete="RESTRICT"),
        nullable=False,
    )
    warehouse_product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_products.id", ondelete="RESTRICT"),
        nullable=False,
    )
    quantity_received: Mapped[int] = mapped_column(Integer, nullable=False)
    expiry_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    # FK to the InventoryBatch generated for this line
    batch_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_batches.id", ondelete="SET NULL"),
        nullable=True,
    )
    rejected_quantity: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    rejection_reason: Mapped[str | None] = mapped_column(String(80), nullable=True)
    rejection_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Quantity stock mode: exact amounts in the inventory item's unit.
    expected_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 3), nullable=True)
    received_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 3), nullable=True)

    receiving_session = relationship("WarehouseVendorReceivingSession", back_populates="lines")
    purchase_order_item = relationship("WarehouseVendorPurchaseOrderItem", back_populates="receiving_lines")
    warehouse_product = relationship("WarehouseProduct")
    batch = relationship("InventoryBatch")


class InventoryBatch(TimestampMixin, Base):
    __tablename__ = "inventory_batches"
    __table_args__ = (
        Index("ix_inventory_batches_item_id", "item_id"),
        Index("ix_inventory_batches_received_date", "received_date"),
        Index("ix_inventory_batches_expiry_date", "expiry_date"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    batch_number: Mapped[str] = mapped_column(
        String(50),
        unique=True,
        index=True,
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    quantity_received: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_barcode_start: Mapped[str] = mapped_column(String(64), nullable=False)
    unit_barcode_end: Mapped[str] = mapped_column(String(64), nullable=False)
    sequence_start: Mapped[int] = mapped_column(Integer, nullable=False)
    sequence_end: Mapped[int] = mapped_column(Integer, nullable=False)
    received_date: Mapped[date] = mapped_column(Date, nullable=False)
    expiry_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    received_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    labels_printed: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default="false",
        nullable=False,
    )
    labels_printed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    item = relationship("InventoryItem", back_populates="batches")
    received_by = relationship("User", foreign_keys=[received_by_id])
    units = relationship(
        "InventoryUnit",
        back_populates="batch",
        cascade="all, delete-orphan",
    )


class InventoryUnit(TimestampMixin, Base):
    __tablename__ = "inventory_units"
    __table_args__ = (
        UniqueConstraint(
            "item_id",
            "sequence_number",
            name="uq_inventory_units_item_id_sequence_number",
        ),
        Index("ix_inventory_units_product_barcode", "product_barcode"),
        Index("ix_inventory_units_item_id", "item_id"),
        Index("ix_inventory_units_batch_id", "batch_id"),
        Index("ix_inventory_units_status", "status"),
        Index("ix_inventory_units_current_location", "current_location"),
        Index("ix_inventory_units_branch_id", "branch_id"),
        Index("ix_inventory_units_expiry_date", "expiry_date"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    unit_barcode: Mapped[str] = mapped_column(
        String(64),
        unique=True,
        index=True,
        nullable=False,
    )
    product_barcode: Mapped[str] = mapped_column(String(32), nullable=False)
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    sequence_number: Mapped[int] = mapped_column(Integer, nullable=False)
    batch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_batches.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(30), nullable=False)
    current_location: Mapped[str] = mapped_column(String(30), nullable=False)
    branch_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="SET NULL"),
        nullable=True,
    )
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    received_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    expiry_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    consumed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    retired_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    retired_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    item = relationship("InventoryItem", back_populates="units")
    batch = relationship("InventoryBatch", back_populates="units")
    branch = relationship("Branch")
    received_by = relationship("User", foreign_keys=[received_by_id])
    consumed_by = relationship("User", foreign_keys=[consumed_by_id])
    packed_units = relationship("InventoryPackedUnit", back_populates="inventory_unit")


class BranchStockLimit(TimestampMixin, Base):
    __tablename__ = "branch_stock_limits"
    __table_args__ = (
        UniqueConstraint(
            "item_id",
            "branch_id",
            name="uq_branch_stock_limits_item_id_branch_id",
        ),
        Index("ix_branch_stock_limits_item_id", "item_id"),
        Index("ix_branch_stock_limits_branch_id", "branch_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    min_stock: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    reorder_point: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    max_stock: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
        nullable=False,
    )
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    updated_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    item = relationship("InventoryItem", back_populates="branch_stock_limits")
    branch = relationship("Branch")
    created_by = relationship("User", foreign_keys=[created_by_id])
    updated_by = relationship("User", foreign_keys=[updated_by_id])


class BranchInventoryItemOnboarding(Base):
    __tablename__ = "branch_inventory_item_onboarding"
    __table_args__ = (
        Index("ix_branch_inventory_item_onboarding_branch_id", "branch_id"),
        Index("ix_branch_inventory_item_onboarding_item_id", "item_id"),
        Index("ix_branch_inventory_item_onboarding_status", "status"),
        Index("ix_branch_inventory_item_onboarding_created_at", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    stock_limit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branch_stock_limits.id", ondelete="SET NULL"),
        nullable=True,
    )
    status: Mapped[str] = mapped_column(String(30), nullable=False)
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    resolved_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolution_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    branch = relationship("Branch")
    item = relationship("InventoryItem")
    stock_limit = relationship("BranchStockLimit")
    created_by = relationship("User", foreign_keys=[created_by_id])
    resolved_by = relationship("User", foreign_keys=[resolved_by_id])
    scan_sessions = relationship("StockScanSession", back_populates="onboarding")


class StockScanSession(TimestampMixin, Base):
    __tablename__ = "stock_scan_sessions"
    __table_args__ = (
        Index("ix_stock_scan_sessions_branch_id", "branch_id"),
        Index("ix_stock_scan_sessions_status", "status"),
        Index("ix_stock_scan_sessions_scan_type", "scan_type"),
        Index("ix_stock_scan_sessions_started_at", "started_at"),
        Index("ix_stock_scan_sessions_expected_item_id", "expected_item_id"),
        Index("ix_stock_scan_sessions_onboarding_id", "onboarding_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    scan_type: Mapped[str] = mapped_column(String(30), nullable=False)
    status: Mapped[str] = mapped_column(
        String(30),
        default="IN_PROGRESS",
        server_default="IN_PROGRESS",
        nullable=False,
    )
    started_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    business_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    expected_item_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="SET NULL"),
        nullable=True,
    )
    onboarding_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branch_inventory_item_onboarding.id", ondelete="SET NULL"),
        nullable=True,
    )
    completed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancelled_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    total_items_scanned: Mapped[int] = mapped_column(
        Integer,
        default=0,
        server_default="0",
        nullable=False,
    )
    total_items_expected: Mapped[int] = mapped_column(
        Integer,
        default=0,
        server_default="0",
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    branch = relationship("Branch")
    expected_item = relationship("InventoryItem", foreign_keys=[expected_item_id])
    onboarding = relationship("BranchInventoryItemOnboarding", back_populates="scan_sessions")
    started_by = relationship("User", foreign_keys=[started_by_id])
    completed_by = relationship("User", foreign_keys=[completed_by_id])
    cancelled_by = relationship("User", foreign_keys=[cancelled_by_id])
    scans = relationship(
        "StockScan",
        back_populates="scan_session",
        cascade="all, delete-orphan",
    )
    unit_scans = relationship(
        "StockScanUnit",
        back_populates="scan_session",
        cascade="all, delete-orphan",
    )


class StockScan(TimestampMixin, Base):
    __tablename__ = "stock_scans"
    __table_args__ = (
        UniqueConstraint(
            "scan_session_id",
            "item_id",
            name="uq_stock_scans_scan_session_id_item_id",
        ),
        Index("ix_stock_scans_scan_session_id", "scan_session_id"),
        Index("ix_stock_scans_branch_id", "branch_id"),
        Index("ix_stock_scans_item_id", "item_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    scan_session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("stock_scan_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    barcode: Mapped[str] = mapped_column(String(32), nullable=False)
    quantity_scanned: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        default=Decimal("1"),
        server_default="1",
        nullable=False,
    )
    scan_type: Mapped[str] = mapped_column(String(30), nullable=False)
    scanned_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    scanned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    scan_session = relationship("StockScanSession", back_populates="scans")
    branch = relationship("Branch")
    item = relationship("InventoryItem")
    scanned_by = relationship("User", foreign_keys=[scanned_by_id])


class StockScanUnit(TimestampMixin, Base):
    __tablename__ = "stock_scan_units"
    __table_args__ = (
        UniqueConstraint(
            "scan_session_id",
            "inventory_unit_id",
            name="uq_stock_scan_units_scan_session_id_inventory_unit_id",
        ),
        UniqueConstraint(
            "scan_session_id",
            "unit_barcode",
            name="uq_stock_scan_units_scan_session_id_unit_barcode",
        ),
        Index("ix_stock_scan_units_scan_session_id", "scan_session_id"),
        Index("ix_stock_scan_units_branch_id", "branch_id"),
        Index("ix_stock_scan_units_item_id", "item_id"),
        Index("ix_stock_scan_units_inventory_unit_id", "inventory_unit_id"),
        Index("ix_stock_scan_units_unit_barcode", "unit_barcode"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    scan_session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("stock_scan_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    inventory_unit_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_units.id", ondelete="CASCADE"),
        nullable=False,
    )
    unit_barcode: Mapped[str] = mapped_column(String(64), nullable=False)
    scan_type: Mapped[str] = mapped_column(String(30), nullable=False)
    scanned_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    scanned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    scan_session = relationship("StockScanSession", back_populates="unit_scans")
    branch = relationship("Branch")
    item = relationship("InventoryItem")
    inventory_unit = relationship("InventoryUnit")
    scanned_by = relationship("User", foreign_keys=[scanned_by_id])


class WarehouseStockCountSession(TimestampMixin, Base):
    __tablename__ = "warehouse_stock_count_sessions"
    __table_args__ = (
        Index("ix_warehouse_stock_count_sessions_branch_id", "branch_id"),
        Index("ix_warehouse_stock_count_sessions_status", "status"),
        Index("ix_warehouse_stock_count_sessions_started_by_id", "started_by_id"),
        Index("ix_warehouse_stock_count_sessions_started_at", "started_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    branch_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="SET NULL"),
        nullable=True,
    )
    status: Mapped[str] = mapped_column(
        String(30),
        default="IN_PROGRESS",
        server_default="IN_PROGRESS",
        nullable=False,
    )
    started_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    total_items_expected: Mapped[int] = mapped_column(
        Integer,
        default=0,
        server_default="0",
        nullable=False,
    )

    branch = relationship("Branch")
    started_by = relationship("User", foreign_keys=[started_by_id])
    scans = relationship(
        "WarehouseStockCountScan",
        back_populates="session",
        cascade="all, delete-orphan",
    )


class WarehouseStockCountScan(TimestampMixin, Base):
    __tablename__ = "warehouse_stock_count_scans"
    __table_args__ = (
        Index("ix_warehouse_stock_count_scans_session_id", "session_id"),
        Index("ix_warehouse_stock_count_scans_barcode", "barcode"),
        Index("ix_warehouse_stock_count_scans_stock_unit_id", "stock_unit_id"),
        Index("ix_warehouse_stock_count_scans_warehouse_product_id", "warehouse_product_id"),
        Index("ix_warehouse_stock_count_scans_scan_status", "scan_status"),
        Index("ix_warehouse_stock_count_scans_scanned_at", "scanned_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_stock_count_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    barcode: Mapped[str] = mapped_column(String(64), nullable=False)
    stock_unit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_units.id", ondelete="SET NULL"),
        nullable=True,
    )
    warehouse_product_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warehouse_products.id", ondelete="SET NULL"),
        nullable=True,
    )
    scanned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    scanned_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    scan_status: Mapped[str] = mapped_column(String(30), nullable=False)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)

    session = relationship("WarehouseStockCountSession", back_populates="scans")
    stock_unit = relationship("InventoryUnit")
    warehouse_product = relationship("WarehouseProduct")
    scanned_by = relationship("User", foreign_keys=[scanned_by_id])


class BranchStockLevel(Base):
    __tablename__ = "branch_stock_levels"
    __table_args__ = (
        UniqueConstraint(
            "branch_id",
            "item_id",
            name="uq_branch_stock_levels_branch_id_item_id",
        ),
        Index("ix_branch_stock_levels_branch_id", "branch_id"),
        Index("ix_branch_stock_levels_item_id", "item_id"),
        Index("ix_branch_stock_levels_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    current_quantity: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        default=Decimal("0"),
        server_default="0",
        nullable=False,
    )
    last_scan_type: Mapped[str | None] = mapped_column(String(30), nullable=True)
    last_scanned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_scanned_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    last_scan_session_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("stock_scan_sessions.id", ondelete="SET NULL"),
        nullable=True,
    )
    status: Mapped[str] = mapped_column(
        String(30),
        default="UNKNOWN",
        server_default="UNKNOWN",
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )

    branch = relationship("Branch")
    item = relationship("InventoryItem")
    last_scanned_by = relationship("User", foreign_keys=[last_scanned_by_id])
    last_scan_session = relationship("StockScanSession", foreign_keys=[last_scan_session_id])


class BranchReplenishmentCart(TimestampMixin, Base):
    __tablename__ = "branch_replenishment_carts"
    __table_args__ = (
        Index("ix_branch_replenishment_carts_branch_id", "branch_id"),
        Index("ix_branch_replenishment_carts_status", "status"),
        Index("ix_branch_replenishment_carts_generated_at", "generated_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(30), nullable=False)
    generated_from_scan_session_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("stock_scan_sessions.id", ondelete="SET NULL"),
        nullable=True,
    )
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    reviewed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cleared_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    cleared_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    branch = relationship("Branch")
    generated_from_scan_session = relationship("StockScanSession")
    reviewed_by = relationship("User", foreign_keys=[reviewed_by_id])
    cleared_by = relationship("User", foreign_keys=[cleared_by_id])
    items = relationship(
        "BranchReplenishmentCartItem",
        back_populates="cart",
        cascade="all, delete-orphan",
    )
    orders = relationship("InventoryOrder", back_populates="source_cart")


class BranchReplenishmentCartItem(TimestampMixin, Base):
    __tablename__ = "branch_replenishment_cart_items"
    __table_args__ = (
        UniqueConstraint(
            "cart_id",
            "item_id",
            "selected_vendor_price_id",
            name="uq_branch_cart_item_product_vendor",
        ),
        Index("ix_branch_replenishment_cart_items_cart_id", "cart_id"),
        Index("ix_branch_replenishment_cart_items_branch_id", "branch_id"),
        Index("ix_branch_replenishment_cart_items_item_id", "item_id"),
        Index("ix_branch_replenishment_cart_items_trigger_type", "trigger_type"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    cart_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branch_replenishment_carts.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    selected_vendor_price_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_vendor_product_prices.id", ondelete="SET NULL"),
        nullable=True,
    )
    trigger_type: Mapped[str] = mapped_column(String(30), nullable=False)
    stock_status: Mapped[str | None] = mapped_column(String(30), nullable=True)
    current_quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    waiting_for_arrival_units: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    waiting_for_arrival_quantity: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        default=Decimal("0"),
        server_default="0",
        nullable=False,
    )
    effective_quantity: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        default=Decimal("0"),
        server_default="0",
        nullable=False,
    )
    waiting_order_refs: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    min_stock: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    reorder_point: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    max_stock: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    pack_size: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    unit: Mapped[str] = mapped_column(String(30), nullable=False)
    suggested_units: Mapped[int] = mapped_column(Integer, nullable=False)
    manager_units: Mapped[int] = mapped_column(Integer, nullable=False)
    covered_quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    item_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_removed: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default="false",
        nullable=False,
    )
    removed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    cart = relationship("BranchReplenishmentCart", back_populates="items")
    branch = relationship("Branch")
    item = relationship("InventoryItem")
    selected_vendor_price = relationship("InventoryVendorProductPrice")
    removed_by = relationship("User", foreign_keys=[removed_by_id])


class InventoryOrder(TimestampMixin, Base):
    __tablename__ = "inventory_orders"
    __table_args__ = (
        Index("ix_inventory_orders_order_number", "order_number"),
        Index("ix_inventory_orders_branch_id", "branch_id"),
        Index("ix_inventory_orders_status", "status"),
        Index("ix_inventory_orders_submitted_at", "submitted_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    order_number: Mapped[str] = mapped_column(
        String(50),
        unique=True,
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    source_cart_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branch_replenishment_carts.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(30),
        default="SUBMITTED",
        server_default="SUBMITTED",
        nullable=False,
    )
    submitted_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    total_po_value: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=Decimal("0"),
        server_default="0",
        nullable=False,
    )
    currency: Mapped[str] = mapped_column(
        String(3),
        default="EUR",
        server_default="EUR",
        nullable=False,
    )
    packed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    packed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    master_barcode: Mapped[str | None] = mapped_column(String(120), nullable=True, unique=True, index=True)
    packing_shortage_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    dispatched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    dispatched_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    dispatch_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_dispatches.id", ondelete="SET NULL"),
        nullable=True,
    )
    expected_delivery_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    delivery_person_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    dispatch_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    received_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    discrepancy_case_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_receiving_discrepancy_cases.id", ondelete="SET NULL"),
        nullable=True,
    )
    receiving_missing_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    cancellation_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancelled_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    branch = relationship("Branch")
    source_cart = relationship("BranchReplenishmentCart", back_populates="orders")
    submitted_by = relationship("User", foreign_keys=[submitted_by_id])
    packed_by = relationship("User", foreign_keys=[packed_by_id])
    dispatched_by = relationship("User", foreign_keys=[dispatched_by_id])
    received_by = relationship("User", foreign_keys=[received_by_id])
    cancelled_by = relationship("User", foreign_keys=[cancelled_by_id])
    dispatch = relationship("InventoryDispatch", foreign_keys=[dispatch_id], post_update=True)
    discrepancy_case = relationship(
        "InventoryReceivingDiscrepancyCase",
        foreign_keys=[discrepancy_case_id],
        post_update=True,
    )
    items = relationship(
        "InventoryOrderItem",
        back_populates="order",
        cascade="all, delete-orphan",
    )
    packing_sessions = relationship(
        "InventoryPackingSession",
        back_populates="order",
        cascade="all, delete-orphan",
    )


class InventoryOrderItem(TimestampMixin, Base):
    __tablename__ = "inventory_order_items"
    __table_args__ = (
        UniqueConstraint(
            "order_id",
            "item_id",
            name="uq_inventory_order_items_order_id_item_id",
        ),
        Index("ix_inventory_order_items_order_id", "order_id"),
        Index("ix_inventory_order_items_branch_id", "branch_id"),
        Index("ix_inventory_order_items_item_id", "item_id"),
        Index("ix_inventory_order_items_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_orders.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    source_cart_item_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branch_replenishment_cart_items.id", ondelete="SET NULL"),
        nullable=True,
    )
    item_name_snapshot: Mapped[str] = mapped_column(String(255), nullable=False)
    pack_description_snapshot: Mapped[str | None] = mapped_column(String(255), nullable=True)
    pack_size: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    unit: Mapped[str] = mapped_column(String(30), nullable=False)
    requested_units: Mapped[int] = mapped_column(Integer, nullable=False)
    requested_quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    unit_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    line_total: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=Decimal("0"),
        server_default="0",
        nullable=False,
    )
    currency: Mapped[str] = mapped_column(
        String(3),
        default="EUR",
        server_default="EUR",
        nullable=False,
    )
    current_branch_quantity: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    reorder_point: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    max_stock: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    trigger_type: Mapped[str | None] = mapped_column(String(30), nullable=True)
    item_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(30),
        default="SUBMITTED",
        server_default="SUBMITTED",
        nullable=False,
    )
    packed_units: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    packed_quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0"), server_default="0", nullable=False)
    shortage_units: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    shortage_quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0"), server_default="0", nullable=False)
    # Quantity stock mode: what the branch confirmed it received, in the item unit.
    received_quantity: Mapped[Decimal | None] = mapped_column(Numeric(12, 3), nullable=True)
    packing_status: Mapped[str] = mapped_column(
        String(30),
        default="SUBMITTED",
        server_default="SUBMITTED",
        nullable=False,
    )

    order = relationship("InventoryOrder", back_populates="items")
    branch = relationship("Branch")
    item = relationship("InventoryItem", back_populates="order_items")
    source_cart_item = relationship("BranchReplenishmentCartItem")
    packed_unit_rows = relationship("InventoryPackedUnit", back_populates="order_item")


class InventoryPackingSession(TimestampMixin, Base):
    __tablename__ = "inventory_packing_sessions"
    __table_args__ = (
        Index("ix_inventory_packing_sessions_order_id", "order_id"),
        Index("ix_inventory_packing_sessions_branch_id", "branch_id"),
        Index("ix_inventory_packing_sessions_status", "status"),
        Index("ix_inventory_packing_sessions_master_barcode", "master_barcode"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_orders.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(30),
        default="IN_PROGRESS",
        server_default="IN_PROGRESS",
        nullable=False,
    )
    started_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_shortage_close: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false", nullable=False)
    shortage_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    master_barcode: Mapped[str | None] = mapped_column(String(120), nullable=True, unique=True)
    package_number: Mapped[int] = mapped_column(Integer, default=1, server_default="1", nullable=False)

    order = relationship("InventoryOrder", back_populates="packing_sessions")
    branch = relationship("Branch")
    started_by = relationship("User", foreign_keys=[started_by_id])
    completed_by = relationship("User", foreign_keys=[completed_by_id])
    packed_units = relationship(
        "InventoryPackedUnit",
        back_populates="packing_session",
        cascade="all, delete-orphan",
    )


class InventoryPackedUnit(TimestampMixin, Base):
    __tablename__ = "inventory_packed_units"
    __table_args__ = (
        UniqueConstraint(
            "packing_session_id",
            "inventory_unit_id",
            name="uq_inventory_packed_units_session_unit",
        ),
        UniqueConstraint(
            "order_id",
            "inventory_unit_id",
            name="uq_inventory_packed_units_order_unit",
        ),
        Index("ix_inventory_packed_units_packing_session_id", "packing_session_id"),
        Index("ix_inventory_packed_units_order_id", "order_id"),
        Index("ix_inventory_packed_units_order_item_id", "order_item_id"),
        Index("ix_inventory_packed_units_item_id", "item_id"),
        Index("ix_inventory_packed_units_unit_barcode", "unit_barcode"),
        Index("ix_inventory_packed_units_inventory_unit_id", "inventory_unit_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    packing_session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_packing_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_orders.id", ondelete="CASCADE"),
        nullable=False,
    )
    order_item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_order_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    inventory_unit_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_units.id", ondelete="CASCADE"),
        nullable=False,
    )
    unit_barcode: Mapped[str] = mapped_column(String(64), nullable=False)
    scanned_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    scanned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    packing_session = relationship("InventoryPackingSession", back_populates="packed_units")
    order = relationship("InventoryOrder")
    order_item = relationship("InventoryOrderItem", back_populates="packed_unit_rows")
    branch = relationship("Branch")
    item = relationship("InventoryItem")
    inventory_unit = relationship("InventoryUnit", back_populates="packed_units")
    scanned_by = relationship("User", foreign_keys=[scanned_by_id])


class InventoryDispatch(TimestampMixin, Base):
    __tablename__ = "inventory_dispatches"
    __table_args__ = (
        Index("ix_inventory_dispatches_order_id", "order_id"),
        Index("ix_inventory_dispatches_branch_id", "branch_id"),
        Index("ix_inventory_dispatches_status", "status"),
        Index("ix_inventory_dispatches_master_barcode", "master_barcode"),
        Index("ix_inventory_dispatches_dispatched_at", "dispatched_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_orders.id", ondelete="CASCADE"),
        nullable=False,
    )
    packing_session_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_packing_sessions.id", ondelete="SET NULL"),
        nullable=True,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    master_barcode: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    status: Mapped[str] = mapped_column(
        String(30),
        default="IN_TRANSIT",
        server_default="IN_TRANSIT",
        nullable=False,
    )
    dispatched_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    dispatched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    delivery_person_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    expected_delivery_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    dispatch_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    received_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    order = relationship("InventoryOrder", foreign_keys=[order_id])
    packing_session = relationship("InventoryPackingSession")
    branch = relationship("Branch")
    dispatched_by = relationship("User", foreign_keys=[dispatched_by_id])
    received_by = relationship("User", foreign_keys=[received_by_id])


class InventoryReceivingSession(TimestampMixin, Base):
    __tablename__ = "inventory_receiving_sessions"
    __table_args__ = (
        Index("ix_inventory_receiving_sessions_order_id", "order_id"),
        Index("ix_inventory_receiving_sessions_dispatch_id", "dispatch_id"),
        Index("ix_inventory_receiving_sessions_branch_id", "branch_id"),
        Index("ix_inventory_receiving_sessions_status", "status"),
        Index("ix_inventory_receiving_sessions_master_barcode", "master_barcode"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_orders.id", ondelete="CASCADE"),
        nullable=False,
    )
    dispatch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_dispatches.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    master_barcode: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(
        String(30),
        default="IN_PROGRESS",
        server_default="IN_PROGRESS",
        nullable=False,
    )
    started_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_discrepancy_close: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default="false",
        nullable=False,
    )
    missing_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Quantity stock mode: confirmed by voice or in the app; no scans.
    confirmed_via: Mapped[str | None] = mapped_column(String(20), nullable=True)
    device_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    spoken_text: Mapped[str | None] = mapped_column(Text, nullable=True)

    order = relationship("InventoryOrder", foreign_keys=[order_id])
    dispatch = relationship("InventoryDispatch", foreign_keys=[dispatch_id])
    branch = relationship("Branch")
    started_by = relationship("User", foreign_keys=[started_by_id])
    completed_by = relationship("User", foreign_keys=[completed_by_id])
    received_units = relationship(
        "InventoryReceivedUnit",
        back_populates="receiving_session",
        cascade="all, delete-orphan",
    )


class InventoryReceivedUnit(Base):
    __tablename__ = "inventory_received_units"
    __table_args__ = (
        UniqueConstraint(
            "receiving_session_id",
            "inventory_unit_id",
            name="uq_inventory_received_units_session_unit",
        ),
        UniqueConstraint(
            "order_id",
            "inventory_unit_id",
            name="uq_inventory_received_units_order_unit",
        ),
        Index("ix_inventory_received_units_receiving_session_id", "receiving_session_id"),
        Index("ix_inventory_received_units_order_id", "order_id"),
        Index("ix_inventory_received_units_dispatch_id", "dispatch_id"),
        Index("ix_inventory_received_units_branch_id", "branch_id"),
        Index("ix_inventory_received_units_item_id", "item_id"),
        Index("ix_inventory_received_units_unit_barcode", "unit_barcode"),
        Index("ix_inventory_received_units_inventory_unit_id", "inventory_unit_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    receiving_session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_receiving_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_orders.id", ondelete="CASCADE"),
        nullable=False,
    )
    dispatch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_dispatches.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    inventory_unit_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_units.id", ondelete="CASCADE"),
        nullable=False,
    )
    unit_barcode: Mapped[str] = mapped_column(String(64), nullable=False)
    received_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )

    receiving_session = relationship("InventoryReceivingSession", back_populates="received_units")
    order = relationship("InventoryOrder")
    dispatch = relationship("InventoryDispatch")
    branch = relationship("Branch")
    item = relationship("InventoryItem")
    inventory_unit = relationship("InventoryUnit")
    received_by = relationship("User", foreign_keys=[received_by_id])


class InventoryReceivingDiscrepancyCase(TimestampMixin, Base):
    __tablename__ = "inventory_receiving_discrepancy_cases"
    __table_args__ = (
        Index("ix_inventory_receiving_discrepancy_cases_case_number", "case_number"),
        Index("ix_inventory_receiving_discrepancy_cases_order_id", "order_id"),
        Index("ix_inventory_receiving_discrepancy_cases_branch_id", "branch_id"),
        Index("ix_inventory_receiving_discrepancy_cases_status", "status"),
        Index("ix_inventory_receiving_discrepancy_cases_created_at", "created_at"),
        Index("ix_inv_recv_disc_branch_scan_requested_at", "branch_scan_requested_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    case_number: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_orders.id", ondelete="CASCADE"),
        nullable=False,
    )
    dispatch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_dispatches.id", ondelete="CASCADE"),
        nullable=False,
    )
    receiving_session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_receiving_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(30),
        default="OPEN",
        server_default="OPEN",
        nullable=False,
    )
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    expected_units: Mapped[int] = mapped_column(Integer, nullable=False)
    received_units: Mapped[int] = mapped_column(Integer, nullable=False)
    missing_units: Mapped[int] = mapped_column(Integer, nullable=False)
    created_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    resolved_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolution_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Quantity stock mode: [{item_id, item_name, unit, expected, received, missing}] and the settlement.
    quantity_lines: Mapped[list | None] = mapped_column(JSON, nullable=True)
    resolution_type: Mapped[str | None] = mapped_column(String(30), nullable=True)
    branch_scan_requested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    branch_scan_requested_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    branch_scan_reason_type: Mapped[str | None] = mapped_column(String(40), nullable=True)
    branch_scan_reason_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    order = relationship("InventoryOrder", foreign_keys=[order_id])
    dispatch = relationship("InventoryDispatch")
    receiving_session = relationship("InventoryReceivingSession")
    branch = relationship("Branch")
    created_by = relationship("User", foreign_keys=[created_by_id])
    resolved_by = relationship("User", foreign_keys=[resolved_by_id])
    branch_scan_requested_by = relationship("User", foreign_keys=[branch_scan_requested_by_id])
    missing_unit_rows = relationship(
        "InventoryReceivingMissingUnit",
        back_populates="discrepancy_case",
        cascade="all, delete-orphan",
    )


class InventoryReceivingMissingUnit(Base):
    __tablename__ = "inventory_receiving_missing_units"
    __table_args__ = (
        UniqueConstraint(
            "discrepancy_case_id",
            "inventory_unit_id",
            name="uq_inventory_receiving_missing_units_case_unit",
        ),
        UniqueConstraint(
            "order_id",
            "inventory_unit_id",
            name="uq_inventory_receiving_missing_units_order_unit",
        ),
        Index("ix_inventory_receiving_missing_units_case_id", "discrepancy_case_id"),
        Index("ix_inventory_receiving_missing_units_order_id", "order_id"),
        Index("ix_inventory_receiving_missing_units_branch_id", "branch_id"),
        Index("ix_inventory_receiving_missing_units_item_id", "item_id"),
        Index("ix_inventory_receiving_missing_units_unit_barcode", "unit_barcode"),
        Index("ix_inventory_receiving_missing_units_inventory_unit_id", "inventory_unit_id"),
        Index("ix_inventory_receiving_missing_units_status", "status"),
        Index("ix_inventory_receiving_missing_units_restored_at", "restored_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    discrepancy_case_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_receiving_discrepancy_cases.id", ondelete="CASCADE"),
        nullable=False,
    )
    receiving_session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_receiving_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_orders.id", ondelete="CASCADE"),
        nullable=False,
    )
    dispatch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_dispatches.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    inventory_unit_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_units.id", ondelete="CASCADE"),
        nullable=False,
    )
    unit_barcode: Mapped[str] = mapped_column(String(64), nullable=False)
    item_name_snapshot: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="MISSING", server_default="MISSING", nullable=False)
    marked_missing_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    restored_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    restored_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )

    discrepancy_case = relationship("InventoryReceivingDiscrepancyCase", back_populates="missing_unit_rows")
    receiving_session = relationship("InventoryReceivingSession")
    order = relationship("InventoryOrder")
    dispatch = relationship("InventoryDispatch")
    branch = relationship("Branch")
    item = relationship("InventoryItem")
    inventory_unit = relationship("InventoryUnit")
    restored_by = relationship("User", foreign_keys=[restored_by_id])


class InventoryConsumedUnit(Base):
    __tablename__ = "inventory_consumed_units"
    __table_args__ = (
        UniqueConstraint("inventory_unit_id", name="uq_inventory_consumed_units_inventory_unit_id"),
        Index("ix_inventory_consumed_units_branch_id", "branch_id"),
        Index("ix_inventory_consumed_units_item_id", "item_id"),
        Index("ix_inventory_consumed_units_inventory_unit_id", "inventory_unit_id"),
        Index("ix_inventory_consumed_units_unit_barcode", "unit_barcode"),
        Index("ix_inventory_consumed_units_scan_session_id", "scan_session_id"),
        Index("ix_inventory_consumed_units_consumed_at", "consumed_at"),
        Index("ix_inventory_consumed_units_scan_type", "scan_type"),
        Index("ix_inventory_consumed_units_reversed_at", "reversed_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    inventory_unit_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_units.id", ondelete="CASCADE"),
        nullable=False,
    )
    unit_barcode: Mapped[str] = mapped_column(String(64), nullable=False)
    scan_session_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("stock_scan_sessions.id", ondelete="SET NULL"),
        nullable=True,
    )
    scan_type: Mapped[str] = mapped_column(String(30), nullable=False)
    consumed_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    consumed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    reversed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reversed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reversal_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    branch = relationship("Branch")
    item = relationship("InventoryItem")
    inventory_unit = relationship("InventoryUnit")
    scan_session = relationship("StockScanSession")
    consumed_by = relationship("User", foreign_keys=[consumed_by_id])
    reversed_by = relationship("User", foreign_keys=[reversed_by_id])
    reversal = relationship(
        "InventoryConsumptionReversal",
        back_populates="consumed_unit",
        uselist=False,
    )


class InventoryConsumptionReversal(Base):
    __tablename__ = "inventory_consumption_reversals"
    __table_args__ = (
        UniqueConstraint(
            "consumed_unit_id",
            name="uq_inventory_consumption_reversals_consumed_unit_id",
        ),
        Index("ix_inventory_consumption_reversals_consumed_unit_id", "consumed_unit_id"),
        Index("ix_inventory_consumption_reversals_inventory_unit_id", "inventory_unit_id"),
        Index("ix_inventory_consumption_reversals_unit_barcode", "unit_barcode"),
        Index("ix_inventory_consumption_reversals_from_branch_id", "from_branch_id"),
        Index("ix_inventory_consumption_reversals_restored_branch_id", "restored_branch_id"),
        Index("ix_inventory_consumption_reversals_reversed_at", "reversed_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    consumed_unit_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_consumed_units.id", ondelete="CASCADE"),
        nullable=False,
    )
    inventory_unit_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_units.id", ondelete="CASCADE"),
        nullable=False,
    )
    unit_barcode: Mapped[str] = mapped_column(String(64), nullable=False)
    from_branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    restored_branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    reversed_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    reversed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    consumed_unit = relationship("InventoryConsumedUnit", back_populates="reversal")
    inventory_unit = relationship("InventoryUnit")
    from_branch = relationship("Branch", foreign_keys=[from_branch_id])
    restored_branch = relationship("Branch", foreign_keys=[restored_branch_id])
    reversed_by = relationship("User", foreign_keys=[reversed_by_id])


class InventoryScanVariance(TimestampMixin, Base):
    __tablename__ = "inventory_scan_variances"
    __table_args__ = (
        Index("ix_inventory_scan_variances_branch_id", "branch_id"),
        Index("ix_inventory_scan_variances_scan_session_id", "scan_session_id"),
        Index("ix_inventory_scan_variances_item_id", "item_id"),
        Index("ix_inventory_scan_variances_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    scan_session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("stock_scan_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    scan_type: Mapped[str] = mapped_column(String(30), nullable=False)
    status: Mapped[str] = mapped_column(
        String(30),
        default="PENDING",
        server_default="PENDING",
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    expected_units: Mapped[int] = mapped_column(Integer, nullable=False)
    scanned_units: Mapped[int] = mapped_column(Integer, nullable=False)
    missing_units: Mapped[int] = mapped_column(Integer, nullable=False)
    expected_quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    scanned_quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    missing_quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    confirmed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    branch = relationship("Branch")
    scan_session = relationship("StockScanSession")
    item = relationship("InventoryItem")
    confirmed_by = relationship("User", foreign_keys=[confirmed_by_id])
    missing_unit_rows = relationship(
        "InventoryScanVarianceMissingUnit",
        back_populates="variance",
        cascade="all, delete-orphan",
    )


class InventoryScanVarianceMissingUnit(Base):
    __tablename__ = "inventory_scan_variance_missing_units"
    __table_args__ = (
        UniqueConstraint(
            "variance_id",
            "inventory_unit_id",
            name="uq_inventory_scan_variance_missing_units_variance_unit",
        ),
        Index("ix_inventory_scan_variance_missing_units_variance_id", "variance_id"),
        Index("ix_inventory_scan_variance_missing_units_branch_id", "branch_id"),
        Index("ix_inventory_scan_variance_missing_units_item_id", "item_id"),
        Index("ix_inventory_scan_variance_missing_units_unit_barcode", "unit_barcode"),
        Index("ix_inventory_scan_variance_missing_units_inventory_unit_id", "inventory_unit_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    variance_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_scan_variances.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    inventory_unit_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_units.id", ondelete="CASCADE"),
        nullable=False,
    )
    unit_barcode: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    variance = relationship("InventoryScanVariance", back_populates="missing_unit_rows")
    branch = relationship("Branch")
    item = relationship("InventoryItem")
    inventory_unit = relationship("InventoryUnit")


class BranchInventoryDailyLedger(TimestampMixin, Base):
    __tablename__ = "branch_inventory_daily_ledgers"
    __table_args__ = (
        UniqueConstraint(
            "branch_id",
            "business_date",
            name="uq_branch_inventory_daily_ledgers_branch_date",
        ),
        Index("ix_branch_inventory_daily_ledgers_branch_id", "branch_id"),
        Index("ix_branch_inventory_daily_ledgers_business_date", "business_date"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    business_date: Mapped[date] = mapped_column(Date, nullable=False)
    opening_scan_session_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("stock_scan_sessions.id", ondelete="SET NULL"),
        nullable=True,
    )
    closing_scan_session_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("stock_scan_sessions.id", ondelete="SET NULL"),
        nullable=True,
    )
    initial_load_scan_session_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("stock_scan_sessions.id", ondelete="SET NULL"),
        nullable=True,
    )
    opening_completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    closing_completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    opening_completed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    closing_completed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    total_opening_units: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    total_added_units: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    total_closing_units: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    total_consumed_units: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)

    branch = relationship("Branch")
    opening_scan_session = relationship("StockScanSession", foreign_keys=[opening_scan_session_id])
    closing_scan_session = relationship("StockScanSession", foreign_keys=[closing_scan_session_id])
    initial_load_scan_session = relationship("StockScanSession", foreign_keys=[initial_load_scan_session_id])
    opening_completed_by = relationship("User", foreign_keys=[opening_completed_by_id])
    closing_completed_by = relationship("User", foreign_keys=[closing_completed_by_id])
    usage_rows = relationship(
        "BranchInventoryDailyUsage",
        back_populates="ledger",
        cascade="all, delete-orphan",
    )


class BranchInventoryDailyUsage(TimestampMixin, Base):
    __tablename__ = "branch_inventory_daily_usage"
    __table_args__ = (
        UniqueConstraint(
            "ledger_id",
            "item_id",
            name="uq_branch_inventory_daily_usage_ledger_item",
        ),
        Index("ix_branch_inventory_daily_usage_branch_id", "branch_id"),
        Index("ix_branch_inventory_daily_usage_business_date", "business_date"),
        Index("ix_branch_inventory_daily_usage_item_id", "item_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    ledger_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branch_inventory_daily_ledgers.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    business_date: Mapped[date] = mapped_column(Date, nullable=False)
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    opening_units: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    added_units: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    closing_units: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    consumed_units: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    pack_size: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    unit: Mapped[str] = mapped_column(String(30), nullable=False)
    opening_quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0"), server_default="0", nullable=False)
    added_quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0"), server_default="0", nullable=False)
    closing_quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0"), server_default="0", nullable=False)
    consumed_quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0"), server_default="0", nullable=False)

    ledger = relationship("BranchInventoryDailyLedger", back_populates="usage_rows")
    branch = relationship("Branch")
    item = relationship("InventoryItem")
