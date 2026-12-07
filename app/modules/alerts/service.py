from decimal import Decimal

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.assets import resolve_coin
from app.core.errors import Conflict, NotFound
from app.modules.alerts.models import Notification, NotificationKind, Watch
from app.modules.alerts.schemas import WatchCreate
from app.modules.wallets.models import Wallet


def create_watch(db: Session, user_id: int, data: WatchCreate) -> Watch:
    wallet = db.get(Wallet, data.wallet_id)
    if wallet is None:
        raise NotFound("Wallet not found")
    coin = resolve_coin(wallet.chain, data.asset)
    watch = Watch(user_id=user_id, wallet_id=wallet.id, asset=coin.symbol, threshold=data.threshold)
    db.add(watch)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise Conflict(f"You already watch {coin.symbol} on this wallet") from exc
    return watch


def list_watches(db: Session, user_id: int) -> list[Watch]:
    stmt = select(Watch).where(Watch.user_id == user_id).order_by(Watch.id)
    return list(db.scalars(stmt).unique())


def delete_watch(db: Session, user_id: int, watch_id: int) -> None:
    watch = db.get(Watch, watch_id)
    if watch is None or watch.user_id != user_id:
        raise NotFound("Watch not found")
    db.delete(watch)
    db.commit()


def notify(
    db: Session,
    user_id: int,
    kind: NotificationKind,
    message: str,
    wallet_id: int | None = None,
) -> Notification:
    notification = Notification(user_id=user_id, kind=kind, message=message, wallet_id=wallet_id)
    db.add(notification)
    db.commit()
    return notification


def evaluate_watches(db: Session, wallet: Wallet, previous: dict[str, Decimal]) -> int:
    current = {row["asset"]: row["balance"] for row in wallet.balances}
    stmt = select(Watch).where(Watch.wallet_id == wallet.id)
    created = 0
    for watch in db.scalars(stmt).unique():
        delta = current.get(watch.asset, Decimal(0)) - previous.get(watch.asset, Decimal(0))
        if delta == 0 or abs(delta) < watch.threshold:
            continue
        direction = "increased" if delta > 0 else "decreased"
        message = (
            f"{watch.asset} on {wallet.chain.value.upper()} wallet {wallet.address} {direction} "
            f"by {abs(delta).normalize():f} to {current[watch.asset].normalize():f}"
        )
        notify(db, watch.user_id, NotificationKind.WALLET_MOVEMENT, message, wallet.id)
        created += 1
    return created


def list_notifications(
    db: Session, user_id: int, unread_only: bool, limit: int, offset: int
) -> list[Notification]:
    stmt = select(Notification).where(Notification.user_id == user_id)
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    stmt = stmt.order_by(Notification.created_at.desc(), Notification.id.desc())
    return list(db.scalars(stmt.limit(limit).offset(offset)))


def mark_read(db: Session, user_id: int, notification_id: int) -> Notification:
    notification = db.get(Notification, notification_id)
    if notification is None or notification.user_id != user_id:
        raise NotFound("Notification not found")
    notification.is_read = True
    db.commit()
    return notification


def mark_all_read(db: Session, user_id: int) -> int:
    result = db.execute(
        update(Notification)
        .where(Notification.user_id == user_id, Notification.is_read.is_(False))
        .values(is_read=True)
    )
    db.commit()
    return result.rowcount
