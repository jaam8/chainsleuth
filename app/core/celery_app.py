import logging

from celery import Celery

from app.core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

celery_app = Celery(
    "chainsleuth",
    broker=settings.redis_url,
    include=["app.tasks.wallets", "app.tasks.trading"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    task_ignore_result=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    broker_connection_retry_on_startup=True,
    beat_schedule={
        "snapshot-wallets": {
            "task": "wallets.snapshot_wallets",
            "schedule": settings.snapshot_interval_seconds,
        },
        "match-limit-orders": {
            "task": "trading.match_limit_orders",
            "schedule": settings.order_match_interval_seconds,
        },
    },
)


def safe_delay(task, *args) -> bool:
    try:
        task.delay(*args)
        return True
    except Exception:
        logger.exception("failed to enqueue task %s", getattr(task, "name", task))
        return False
