from fastapi import APIRouter, Query, Response

from app.core.celery_app import safe_delay
from app.core.chains import Chain
from app.core.deps import AdminUser, CurrentUser, DbSession
from app.modules.wallets import service
from app.modules.wallets.schemas import (
    SnapshotOut,
    TransferOut,
    WalletCreate,
    WalletOut,
    WalletUpdate,
)
from app.tasks.wallets import sync_wallet

router = APIRouter(prefix="/wallets", tags=["wallets"])


@router.post("", response_model=WalletOut, status_code=201)
def add_wallet(data: WalletCreate, response: Response, db: DbSession, _: CurrentUser):
    wallet, created = service.create_or_get(db, data)
    if not created:
        response.status_code = 200
    if created or wallet.last_synced_at is None:
        safe_delay(sync_wallet, wallet.id)
        db.refresh(wallet)
    return wallet


@router.get("", response_model=list[WalletOut])
def list_wallets(
    db: DbSession,
    _: CurrentUser,
    chain: Chain | None = None,
    entity_id: int | None = None,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    return service.list_wallets(db, chain, entity_id, limit, offset)


@router.get("/top", response_model=list[WalletOut])
def top_holders(
    db: DbSession,
    _: CurrentUser,
    chain: Chain | None = None,
    limit: int = Query(10, ge=1, le=100),
):
    return service.top_holders(db, chain, limit)


@router.get("/{wallet_id}", response_model=WalletOut)
def get_wallet(wallet_id: int, db: DbSession, _: CurrentUser):
    return service.get_wallet(db, wallet_id)


@router.patch("/{wallet_id}", response_model=WalletOut)
def update_wallet(wallet_id: int, data: WalletUpdate, db: DbSession, _: AdminUser):
    return service.update_wallet(db, wallet_id, data)


@router.post("/{wallet_id}/sync", status_code=202)
def request_sync(wallet_id: int, db: DbSession, _: CurrentUser):
    wallet = service.get_wallet(db, wallet_id)
    queued = safe_delay(sync_wallet, wallet.id)
    return {"queued": queued}


@router.get("/{wallet_id}/transactions", response_model=list[TransferOut])
def wallet_transactions(
    wallet_id: int,
    db: DbSession,
    _: CurrentUser,
    limit: int = Query(25, ge=1, le=200),
    asset: str | None = None,
    days: int | None = Query(None, ge=1, le=365),
):
    wallet = service.get_wallet(db, wallet_id)
    return service.fetch_transfers(wallet, limit, asset, days)


@router.get("/{wallet_id}/snapshots", response_model=list[SnapshotOut])
def wallet_snapshots(
    wallet_id: int,
    db: DbSession,
    _: CurrentUser,
    limit: int = Query(50, ge=1, le=500),
    asset: str | None = None,
):
    return service.list_snapshots(db, wallet_id, limit, asset)
