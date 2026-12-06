import logging

from sqlalchemy import select

from app.core.celery_app import celery_app
from app.core.database import SessionLocal
from app.core.errors import ProviderError
from app.core.config import get_settings
from app.modules.alerts import service as alerts_service
from app.modules.wallets import service as wallets_service
from app.modules.wallets.models import Wallet

logger = logging.getLogger(__name__)


def sync_and_alert(db, wallet: Wallet) -> None:
    previous_balance, was_synced = wallets_service.sync(db, wallet)
    if was_synced:
        alerts_service.evaluate_watches(db, wallet, previous_balance)


@celery_app.task(
    name="wallets.sync_wallet",
    autoretry_for=(ProviderError,),
    retry_backoff=True,
    retry_kwargs={"max_retries": 3},
)
def sync_wallet(wallet_id: int) -> None:
    with SessionLocal() as db:
        wallet = db.get(Wallet, wallet_id)
        if wallet is None:
            return
        sync_and_alert(db, wallet)


@celery_app.task(name="wallets.snapshot_wallets")
def snapshot_wallets() -> int:
    synced = 0
    with SessionLocal() as db:
        stmt = (
            select(Wallet)
            .order_by(Wallet.last_synced_at.asc().nulls_first())
            .limit(get_settings().snapshot_batch_size)
        )
        for wallet in list(db.scalars(stmt).unique()):
            try:
                sync_and_alert(db, wallet)
                synced += 1
            except ProviderError:
                db.rollback()
                logger.warning("snapshot failed for wallet %s", wallet.id)
    return synced
