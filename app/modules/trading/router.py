from decimal import Decimal

from fastapi import APIRouter, Query

from app.core.celery_app import safe_delay
from app.core.deps import CurrentUser, DbSession
from app.modules.trading import service
from app.modules.trading.models import Asset, Granularity, OrderStatus, OrderType
from app.modules.trading.schemas import (
    BookOut,
    CandleOut,
    LeaderboardEntry,
    OrderCreate,
    OrderOut,
    PortfolioOut,
    PricesOut,
    TickerOut,
    TradeOut,
)
from app.tasks.trading import notify_order_filled

router = APIRouter(prefix="/trading", tags=["trading"])


@router.get("/prices", response_model=PricesOut)
def prices(_: CurrentUser):
    return PricesOut(prices=service.get_prices())


@router.get("/spot", response_model=dict[str, Decimal])
def spot(_: CurrentUser):
    return service.get_spot_prices()


@router.get("/tickers", response_model=list[TickerOut])
def tickers(_: CurrentUser):
    return service.get_tickers()


@router.get("/market/{asset}/ticker", response_model=TickerOut)
def ticker(asset: Asset, _: CurrentUser):
    return service.get_ticker(asset)


@router.get("/market/{asset}/candles", response_model=list[CandleOut])
def candles(
    asset: Asset,
    _: CurrentUser,
    granularity: Granularity = Granularity.HOUR,
    limit: int = Query(200, ge=10, le=300),
):
    return service.get_candles(asset, int(granularity), limit)


@router.get("/market/{asset}/book", response_model=BookOut)
def book(asset: Asset, _: CurrentUser, depth: int = Query(12, ge=1, le=50)):
    return service.get_book(asset, depth)


@router.get("/portfolio", response_model=PortfolioOut)
def portfolio(db: DbSession, user: CurrentUser):
    return service.get_portfolio(db, user.id)


@router.post("/orders", response_model=OrderOut, status_code=201)
def place_order(data: OrderCreate, db: DbSession, user: CurrentUser):
    order = service.place_order(db, user, data)
    if data.order_type is OrderType.MARKET:
        safe_delay(notify_order_filled, order.id)
    return order


@router.get("/orders", response_model=list[OrderOut])
def list_orders(
    db: DbSession,
    user: CurrentUser,
    status: OrderStatus | None = None,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    return service.list_orders(db, user.id, status, limit, offset)


@router.delete("/orders/{order_id}", response_model=OrderOut)
def cancel_order(order_id: int, db: DbSession, user: CurrentUser):
    return service.cancel_order(db, user.id, order_id)


@router.get("/trades", response_model=list[TradeOut])
def list_trades(
    db: DbSession,
    user: CurrentUser,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    return service.list_trades(db, user.id, limit, offset)


@router.get("/leaderboard", response_model=list[LeaderboardEntry])
def leaderboard(db: DbSession, _: CurrentUser, limit: int = Query(10, ge=1, le=100)):
    return service.leaderboard(db, limit)
