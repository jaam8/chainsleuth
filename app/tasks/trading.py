from app.core.celery_app import celery_app
from app.core.database import SessionLocal
from app.core.errors import ProviderError
from app.modules.trading import service
from app.modules.trading.models import Order


@celery_app.task(name="trading.notify_order_filled")
def notify_order_filled(order_id: int) -> None:
    with SessionLocal() as db:
        order = db.get(Order, order_id)
        if order is None or order.fill_price is None:
            return
        service.notify_filled(db, order)


@celery_app.task(name="trading.match_limit_orders")
def match_limit_orders() -> int:
    with SessionLocal() as db:
        try:
            return service.match_limit_orders(db)
        except ProviderError:
            return 0
