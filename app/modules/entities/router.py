from fastapi import APIRouter, Query

from app.core.deps import AdminUser, CurrentUser, DbSession
from app.modules.entities import service
from app.modules.entities.schemas import EntityCreate, EntityOut, EntityUpdate

router = APIRouter(prefix="/entities", tags=["entities"])


@router.get("", response_model=list[EntityOut])
def list_entities(
    db: DbSession,
    _: CurrentUser,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    return service.list_entities(db, limit, offset)


@router.get("/{entity_id}", response_model=EntityOut)
def get_entity(entity_id: int, db: DbSession, _: CurrentUser):
    return service.get_entity_out(db, entity_id)


@router.post("", response_model=EntityOut, status_code=201)
def create_entity(data: EntityCreate, db: DbSession, _: AdminUser):
    return service.create_entity(db, data)


@router.patch("/{entity_id}", response_model=EntityOut)
def update_entity(entity_id: int, data: EntityUpdate, db: DbSession, _: AdminUser):
    return service.update_entity(db, entity_id, data)


@router.delete("/{entity_id}", status_code=204)
def delete_entity(entity_id: int, db: DbSession, _: AdminUser):
    service.delete_entity(db, entity_id)
