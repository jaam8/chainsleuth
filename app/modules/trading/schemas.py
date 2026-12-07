from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.modules.trading.models import Asset, OrderStatus, OrderType, Side


class OrderCreate(BaseModel):
    asset: Asset
    side: Side
    order_type: OrderType = OrderType.MARKET
    quantity: Decimal = Field(gt=0, max_digits=28, decimal_places=18)
    limit_price: Decimal | None = Field(default=None, gt=0, max_digits=20, decimal_places=8)

    @model_validator(mode="after")
    def check_limit_price(self):
        if self.order_type is OrderType.LIMIT and self.limit_price is None:
            raise ValueError("limit_price is required for limit orders")
        if self.order_type is OrderType.MARKET and self.limit_price is not None:
            raise ValueError("limit_price is not allowed for market orders")
        return self


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    asset: Asset
    side: Side
    order_type: OrderType
    quantity: Decimal
    limit_price: Decimal | None
    status: OrderStatus
    fill_price: Decimal | None
    created_at: datetime
    filled_at: datetime | None


class TradeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    order_id: int
    asset: Asset
    side: Side
    quantity: Decimal
    price: Decimal
    created_at: datetime


class PositionOut(BaseModel):
    asset: Asset
    amount: Decimal
    price: Decimal
    value_usd: Decimal
    avg_price: Decimal | None
    pnl_usd: Decimal
    pnl_pct: Decimal | None


class PortfolioOut(BaseModel):
    usd_balance: Decimal
    positions: list[PositionOut]
    equity_usd: Decimal
    starting_balance_usd: Decimal
    pnl_usd: Decimal
    pnl_pct: Decimal


class LeaderboardEntry(BaseModel):
    rank: int
    username: str
    equity_usd: Decimal
    return_pct: Decimal


class PricesOut(BaseModel):
    prices: dict[Asset, Decimal]


class CandleOut(BaseModel):
    time: int
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
    volume: Decimal


class TickerOut(BaseModel):
    asset: Asset
    price: Decimal
    open_24h: Decimal
    high_24h: Decimal
    low_24h: Decimal
    volume_24h: Decimal
    change_pct: Decimal


class BookLevelOut(BaseModel):
    price: Decimal
    size: Decimal


class BookOut(BaseModel):
    bids: list[BookLevelOut]
    asks: list[BookLevelOut]
    spread: Decimal
