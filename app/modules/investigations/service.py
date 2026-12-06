from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.modules.investigations.models import Investigation
from app.modules.investigations.schemas import InvestigationCreate, InvestigationUpdate
from app.modules.users.models import Role, User
from app.modules.wallets.models import Wallet


def _get_accessible(db: Session, user: User, investigation_id: int) -> Investigation:
    investigation = db.get(Investigation, investigation_id)
    if investigation is None or (
        investigation.owner_id != user.id and user.role is not Role.ADMIN
    ):
        raise NotFound("Investigation not found")
    return investigation


def create(db: Session, user: User, data: InvestigationCreate) -> Investigation:
    investigation = Investigation(owner_id=user.id, **data.model_dump())
    db.add(investigation)
    db.commit()
    return investigation


def list_for_user(db: Session, user: User, limit: int, offset: int) -> list[Investigation]:
    stmt = select(Investigation).order_by(Investigation.id.desc())
    if user.role is not Role.ADMIN:
        stmt = stmt.where(Investigation.owner_id == user.id)
    return list(db.scalars(stmt.limit(limit).offset(offset)))


def get(db: Session, user: User, investigation_id: int) -> Investigation:
    return _get_accessible(db, user, investigation_id)


def update(
    db: Session, user: User, investigation_id: int, data: InvestigationUpdate
) -> Investigation:
    investigation = _get_accessible(db, user, investigation_id)
    for key, value in data.model_dump(exclude_unset=True).items():
        setattr(investigation, key, value)
    db.commit()
    return investigation


def delete(db: Session, user: User, investigation_id: int) -> None:
    investigation = _get_accessible(db, user, investigation_id)
    db.delete(investigation)
    db.commit()


def add_wallet(db: Session, user: User, investigation_id: int, wallet_id: int) -> Investigation:
    investigation = _get_accessible(db, user, investigation_id)
    wallet = db.get(Wallet, wallet_id)
    if wallet is None:
        raise NotFound("Wallet not found")
    if wallet not in investigation.wallets:
        investigation.wallets.append(wallet)
        db.commit()
    return investigation


def remove_wallet(db: Session, user: User, investigation_id: int, wallet_id: int) -> Investigation:
    investigation = _get_accessible(db, user, investigation_id)
    wallet = db.get(Wallet, wallet_id)
    if wallet is not None and wallet in investigation.wallets:
        investigation.wallets.remove(wallet)
        db.commit()
    return investigation
