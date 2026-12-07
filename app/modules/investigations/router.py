from fastapi import APIRouter, Query

from app.core.deps import CurrentUser, DbSession
from app.modules.investigations import service
from app.modules.investigations.schemas import (
    CaseLinks,
    InvestigationCreate,
    InvestigationOut,
    InvestigationUpdate,
)

router = APIRouter(prefix="/investigations", tags=["investigations"])


@router.post("", response_model=InvestigationOut, status_code=201)
def create_investigation(data: InvestigationCreate, db: DbSession, user: CurrentUser):
    return service.create(db, user, data)


@router.get("", response_model=list[InvestigationOut])
def list_investigations(
    db: DbSession,
    user: CurrentUser,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    return service.list_for_user(db, user, limit, offset)


@router.get("/{investigation_id}", response_model=InvestigationOut)
def get_investigation(investigation_id: int, db: DbSession, user: CurrentUser):
    return service.get(db, user, investigation_id)


@router.patch("/{investigation_id}", response_model=InvestigationOut)
def update_investigation(
    investigation_id: int, data: InvestigationUpdate, db: DbSession, user: CurrentUser
):
    return service.update(db, user, investigation_id, data)


@router.delete("/{investigation_id}", status_code=204)
def delete_investigation(investigation_id: int, db: DbSession, user: CurrentUser):
    service.delete(db, user, investigation_id)


@router.put("/{investigation_id}/wallets/{wallet_id}", response_model=InvestigationOut)
def add_wallet(investigation_id: int, wallet_id: int, db: DbSession, user: CurrentUser):
    return service.add_wallet(db, user, investigation_id, wallet_id)


@router.delete("/{investigation_id}/wallets/{wallet_id}", response_model=InvestigationOut)
def remove_wallet(investigation_id: int, wallet_id: int, db: DbSession, user: CurrentUser):
    return service.remove_wallet(db, user, investigation_id, wallet_id)


@router.get("/{investigation_id}/links", response_model=CaseLinks)
def find_links(
    investigation_id: int,
    db: DbSession,
    user: CurrentUser,
    depth: int = Query(2, ge=1, le=3),
    breadth: int = Query(6, ge=2, le=10),
    asset: str | None = None,
    days: int | None = Query(None, ge=1, le=365),
    max_nodes: int = Query(80, ge=10, le=150),
):
    return service.find_links(db, user, investigation_id, depth, breadth, asset, days, max_nodes)
