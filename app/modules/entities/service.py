from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import Conflict, NotFound
from app.modules.entities.models import Entity
from app.modules.entities.schemas import EntityCreate, EntityOut, EntityUpdate
from app.modules.wallets.models import Wallet


def _to_out(entity: Entity, wallets_count: int) -> EntityOut:
    return EntityOut(
        id=entity.id,
        name=entity.name,
        category=entity.category,
        description=entity.description,
        wallets_count=wallets_count,
    )


def _count(db: Session, entity_id: int) -> int:
    return db.scalar(select(func.count()).select_from(Wallet).where(Wallet.entity_id == entity_id)) or 0


def list_entities(db: Session, limit: int, offset: int) -> list[EntityOut]:
    counts = (
        select(Wallet.entity_id, func.count().label("cnt"))
        .where(Wallet.entity_id.is_not(None))
        .group_by(Wallet.entity_id)
        .subquery()
    )
    stmt = (
        select(Entity, func.coalesce(counts.c.cnt, 0))
        .outerjoin(counts, counts.c.entity_id == Entity.id)
        .order_by(Entity.name)
        .limit(limit)
        .offset(offset)
    )
    return [_to_out(entity, cnt) for entity, cnt in db.execute(stmt)]


def get_entity(db: Session, entity_id: int) -> Entity:
    entity = db.get(Entity, entity_id)
    if entity is None:
        raise NotFound("Entity not found")
    return entity


def get_entity_out(db: Session, entity_id: int) -> EntityOut:
    entity = get_entity(db, entity_id)
    return _to_out(entity, _count(db, entity.id))


def create_entity(db: Session, data: EntityCreate) -> EntityOut:
    entity = Entity(**data.model_dump())
    db.add(entity)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise Conflict("Entity with this name already exists") from exc
    return _to_out(entity, 0)


def update_entity(db: Session, entity_id: int, data: EntityUpdate) -> EntityOut:
    entity = get_entity(db, entity_id)
    for key, value in data.model_dump(exclude_unset=True).items():
        setattr(entity, key, value)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise Conflict("Entity with this name already exists") from exc
    return _to_out(entity, _count(db, entity.id))


def delete_entity(db: Session, entity_id: int) -> None:
    entity = get_entity(db, entity_id)
    db.execute(Wallet.__table__.update().where(Wallet.entity_id == entity.id).values(entity_id=None))
    db.delete(entity)
    db.commit()
