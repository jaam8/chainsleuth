from fastapi import APIRouter, Query

from app.core.celery_app import safe_delay
from app.core.deps import CurrentUser, DbSession
from app.modules.trading import service
from app.modules.trading.models import OrderStatus, OrderType
from app.modules.trading.schemas import (
    LeaderboardEntry,
    OrderCreate,
    OrderOut,
    PortfolioOut,
    PricesOut,
    TradeOut,
)
from app.tasks.trading import notify_order_filled

router = APIRouter(prefix="/trading", tags=["trading"])


@router.get("/prices", response_model=PricesOut)
def prices(_: CurrentUser):
    return PricesOut(prices=service.get_prices())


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
