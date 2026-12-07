from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import BadRequest, NotFound, ProviderError
from app.core.utils import utcnow
from app.modules.alerts import service as alerts_service
from app.modules.alerts.models import NotificationKind
from app.modules.trading.models import (
    Asset,
    Order,
    OrderStatus,
    OrderType,
    Position,
    Side,
    Trade,
    TradingAccount,
)
from app.modules.trading.schemas import (
    BookLevelOut,
    BookOut,
    CandleOut,
    LeaderboardEntry,
    OrderCreate,
    PortfolioOut,
    PositionOut,
    TickerOut,
)
from app.modules.users.models import User
from app.providers import registry

USD_QUANT = Decimal("0.00000001")


def get_prices() -> dict[Asset, Decimal]:
    provider = registry.get_price_provider()
    return {asset: provider.get_price(asset.value) for asset in Asset}


def get_account(db: Session, user_id: int, lock: bool = False) -> TradingAccount:
    stmt = select(TradingAccount).where(TradingAccount.user_id == user_id)
    if lock:
        stmt = stmt.with_for_update()
    account = db.scalars(stmt).first()
    if account is None:
        account = TradingAccount(user_id=user_id, usd_balance=get_settings().starting_balance_usd)
        db.add(account)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            account = db.scalars(stmt).one()
    return account


def get_position(db: Session, user_id: int, asset: Asset, lock: bool = False) -> Position:
    stmt = select(Position).where(Position.user_id == user_id, Position.asset == asset)
    if lock:
        stmt = stmt.with_for_update()
    position = db.scalars(stmt).first()
    if position is None:
        position = Position(user_id=user_id, asset=asset, amount=Decimal(0))
        db.add(position)
        db.flush()
    return position


def apply_fill(db: Session, order: Order, price: Decimal) -> None:
    account = get_account(db, order.user_id, lock=True)
    position = get_position(db, order.user_id, order.asset, lock=True)
    notional = (order.quantity * price).quantize(USD_QUANT)
    if order.side is Side.BUY:
        if account.usd_balance < notional:
            raise BadRequest("Insufficient USD balance")
        account.usd_balance -= notional
        position.amount += order.quantity
    else:
        if position.amount < order.quantity:
            raise BadRequest(f"Insufficient {order.asset.value} balance")
        position.amount -= order.quantity
        account.usd_balance += notional
    order.status = OrderStatus.FILLED
    order.fill_price = price
    order.filled_at = utcnow()
    db.add(
        Trade(
            order=order,
            user_id=order.user_id,
            asset=order.asset,
            side=order.side,
            quantity=order.quantity,
            price=price,
        )
    )


def place_order(db: Session, user: User, data: OrderCreate) -> Order:
    order = Order(
        user_id=user.id,
        asset=data.asset,
        side=data.side,
        order_type=data.order_type,
        quantity=data.quantity,
        limit_price=data.limit_price,
        status=OrderStatus.OPEN,
    )
    db.add(order)
    if data.order_type is OrderType.MARKET:
        price = registry.get_price_provider().get_price(data.asset.value)
        try:
            apply_fill(db, order, price)
        except BadRequest:
            db.rollback()
            raise
    else:
        get_account(db, user.id)
    db.commit()
    return order


def list_orders(
    db: Session, user_id: int, status: OrderStatus | None, limit: int, offset: int
) -> list[Order]:
    stmt = select(Order).where(Order.user_id == user_id)
    if status is not None:
        stmt = stmt.where(Order.status == status)
    stmt = stmt.order_by(Order.id.desc()).limit(limit).offset(offset)
    return list(db.scalars(stmt))


def cancel_order(db: Session, user_id: int, order_id: int) -> Order:
    order = db.get(Order, order_id)
    if order is None or order.user_id != user_id:
        raise NotFound("Order not found")
    if order.status is not OrderStatus.OPEN:
        raise BadRequest("Only open orders can be cancelled")
    order.status = OrderStatus.CANCELLED
    db.commit()
    return order


def list_trades(db: Session, user_id: int, limit: int, offset: int) -> list[Trade]:
    stmt = (
        select(Trade)
        .where(Trade.user_id == user_id)
        .order_by(Trade.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(stmt))


def average_costs(db: Session, user_id: int) -> dict[Asset, Decimal]:
    held: dict[Asset, Decimal] = {}
    cost: dict[Asset, Decimal] = {}
    trades = db.scalars(select(Trade).where(Trade.user_id == user_id).order_by(Trade.id))
    for trade in trades:
        asset = trade.asset
        held.setdefault(asset, Decimal(0))
        cost.setdefault(asset, Decimal(0))
        if trade.side is Side.BUY:
            held[asset] += trade.quantity
            cost[asset] += trade.quantity * trade.price
        elif held[asset] > 0:
            average = cost[asset] / held[asset]
            sold = min(trade.quantity, held[asset])
            held[asset] -= sold
            cost[asset] -= sold * average
    return {asset: cost[asset] / held[asset] for asset in held if held[asset] > 0}


def get_portfolio(db: Session, user_id: int) -> PortfolioOut:
    prices = get_prices()
    account = get_account(db, user_id)
    db.commit()
    positions = db.scalars(select(Position).where(Position.user_id == user_id)).all()
    averages = average_costs(db, user_id)
    items = []
    equity = account.usd_balance
    for position in sorted(positions, key=lambda p: p.asset.value):
        price = prices[position.asset]
        value = (position.amount * price).quantize(USD_QUANT)
        equity += value
        average = averages.get(position.asset)
        pnl = Decimal(0)
        pnl_pct = None
        if average is not None and position.amount > 0:
            pnl = ((price - average) * position.amount).quantize(USD_QUANT)
            pnl_pct = ((price - average) / average * 100).quantize(Decimal("0.01"))
        items.append(
            PositionOut(
                asset=position.asset,
                amount=position.amount,
                price=price,
                value_usd=value,
                avg_price=average.quantize(USD_QUANT) if average is not None else None,
                pnl_usd=pnl,
                pnl_pct=pnl_pct,
            )
        )
    start = get_settings().starting_balance_usd
    total_pnl = (equity - start).quantize(USD_QUANT)
    return PortfolioOut(
        usd_balance=account.usd_balance,
        positions=items,
        equity_usd=equity,
        starting_balance_usd=start,
        pnl_usd=total_pnl,
        pnl_pct=((equity - start) / start * 100).quantize(Decimal("0.01")),
    )


def leaderboard(db: Session, limit: int) -> list[LeaderboardEntry]:
    prices = get_prices()
    rows = db.execute(
        select(User.id, User.username, TradingAccount.usd_balance).join(
            TradingAccount, TradingAccount.user_id == User.id
        )
    ).all()
    holdings: dict[int, Decimal] = {}
    for position in db.scalars(select(Position)):
        holdings[position.user_id] = holdings.get(position.user_id, Decimal(0)) + (
            position.amount * prices[position.asset]
        )
    ranked = sorted(
        ((username, usd + holdings.get(user_id, Decimal(0))) for user_id, username, usd in rows),
        key=lambda item: item[1],
        reverse=True,
    )[:limit]
    start = get_settings().starting_balance_usd
    return [
        LeaderboardEntry(
            rank=i,
            username=name,
            equity_usd=equity.quantize(USD_QUANT),
            return_pct=((equity - start) / start * 100).quantize(Decimal("0.01")),
        )
        for i, (name, equity) in enumerate(ranked, start=1)
    ]


def match_limit_orders(db: Session) -> int:
    open_orders = list(
        db.scalars(
            select(Order)
            .where(Order.status == OrderStatus.OPEN, Order.order_type == OrderType.LIMIT)
            .order_by(Order.id)
        )
    )
    if not open_orders:
        return 0
    prices = get_prices()
    filled = 0
    for order in open_orders:
        price = prices[order.asset]
        triggered = (order.side is Side.BUY and price <= order.limit_price) or (
            order.side is Side.SELL and price >= order.limit_price
        )
        if not triggered:
            continue
        try:
            apply_fill(db, order, price)
            db.commit()
        except BadRequest as exc:
            db.rollback()
            order = db.get(Order, order.id)
            order.status = OrderStatus.REJECTED
            db.commit()
            alerts_service.notify(
                db,
                order.user_id,
                NotificationKind.ORDER_REJECTED,
                f"Order #{order.id} rejected: {exc.detail}",
            )
            continue
        notify_filled(db, order)
        filled += 1
    return filled


def notify_filled(db: Session, order: Order) -> None:
    alerts_service.notify(
        db,
        order.user_id,
        NotificationKind.ORDER_FILLED,
        f"Order #{order.id} filled: {order.side.value} {order.quantity.normalize():f} "
        f"{order.asset.value} at {order.fill_price.normalize():f} USD",
    )


def get_ticker(asset: Asset) -> TickerOut:
    stats = registry.get_price_provider().get_stats(asset.value)
    change = (
        (stats.last - stats.open_24h) / stats.open_24h * 100 if stats.open_24h else Decimal(0)
    )
    return TickerOut(
        asset=asset,
        price=stats.last,
        open_24h=stats.open_24h,
        high_24h=stats.high_24h,
        low_24h=stats.low_24h,
        volume_24h=stats.volume_24h,
        change_pct=change.quantize(Decimal("0.01")),
    )


def get_tickers() -> list[TickerOut]:
    return [get_ticker(asset) for asset in Asset]


def get_candles(asset: Asset, granularity: int, limit: int) -> list[CandleOut]:
    candles = registry.get_price_provider().get_candles(asset.value, granularity, limit)
    return [
        CandleOut(
            time=c.time, open=c.open, high=c.high, low=c.low, close=c.close, volume=c.volume
        )
        for c in candles
    ]


def get_book(asset: Asset, depth: int) -> BookOut:
    book = registry.get_price_provider().get_book(asset.value, depth)
    bids = [BookLevelOut(price=p, size=q) for p, q in book.bids]
    asks = [BookLevelOut(price=p, size=q) for p, q in book.asks]
    spread = asks[0].price - bids[0].price if bids and asks else Decimal(0)
    return BookOut(bids=bids, asks=asks, spread=spread)


SPOT_SYMBOLS = ("BTC", "ETH", "BNB", "LINK", "CAKE")


def get_spot_prices() -> dict[str, Decimal]:
    provider = registry.get_price_provider()
    prices: dict[str, Decimal] = {}
    for symbol in SPOT_SYMBOLS:
        try:
            prices[symbol] = provider.get_price(symbol)
        except ProviderError:
            continue
    return prices
