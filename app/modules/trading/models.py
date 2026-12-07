from datetime import datetime
from decimal import Decimal
from enum import IntEnum, StrEnum

from sqlalchemy import DateTime, ForeignKey, Numeric, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, enum_column
from app.core.utils import utcnow
from app.modules.wallets.models import CRYPTO_AMOUNT

USD_AMOUNT = Numeric(20, 8)


class Asset(StrEnum):
    BTC = "BTC"
    ETH = "ETH"


class Granularity(IntEnum):
    MINUTE = 60
    FIVE_MINUTES = 300
    FIFTEEN_MINUTES = 900
    HOUR = 3600
    SIX_HOURS = 21600
    DAY = 86400


class Side(StrEnum):
    BUY = "buy"
    SELL = "sell"


class OrderType(StrEnum):
    MARKET = "market"
    LIMIT = "limit"


class OrderStatus(StrEnum):
    OPEN = "open"
    FILLED = "filled"
    CANCELLED = "cancelled"
    REJECTED = "rejected"


class TradingAccount(Base):
    __tablename__ = "trading_accounts"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True
    )
    usd_balance: Mapped[Decimal] = mapped_column(USD_AMOUNT)


class Position(Base):
    __tablename__ = "positions"
    __table_args__ = (UniqueConstraint("user_id", "asset"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    asset: Mapped[Asset] = mapped_column(enum_column(Asset))
    amount: Mapped[Decimal] = mapped_column(CRYPTO_AMOUNT, default=Decimal(0))


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    asset: Mapped[Asset] = mapped_column(enum_column(Asset))
    side: Mapped[Side] = mapped_column(enum_column(Side))
    order_type: Mapped[OrderType] = mapped_column(enum_column(OrderType))
    quantity: Mapped[Decimal] = mapped_column(CRYPTO_AMOUNT)
    limit_price: Mapped[Decimal | None] = mapped_column(USD_AMOUNT)
    status: Mapped[OrderStatus] = mapped_column(
        enum_column(OrderStatus), default=OrderStatus.OPEN, index=True
    )
    fill_price: Mapped[Decimal | None] = mapped_column(USD_AMOUNT)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    filled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    trades: Mapped[list["Trade"]] = relationship(back_populates="order", lazy="selectin")


class Trade(Base):
    __tablename__ = "trades"

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    asset: Mapped[Asset] = mapped_column(enum_column(Asset))
    side: Mapped[Side] = mapped_column(enum_column(Side))
    quantity: Mapped[Decimal] = mapped_column(CRYPTO_AMOUNT)
    price: Mapped[Decimal] = mapped_column(USD_AMOUNT)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)

    order: Mapped[Order] = relationship(back_populates="trades")
