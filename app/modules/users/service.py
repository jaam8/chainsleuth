import logging

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import Conflict, NotFound
from app.core.security import hash_password
from app.modules.users.models import Role, User
from app.modules.users.schemas import UserCreate, UserUpdate

logger = logging.getLogger(__name__)


def get_by_login(db: Session, login: str) -> User | None:
    login = login.strip().lower()
    stmt = select(User).where(or_(User.email == login, User.username == login))
    return db.scalars(stmt).first()


def create_user(db: Session, data: UserCreate, role: Role = Role.USER) -> User:
    email = data.email.lower()
    username = data.username.lower()
    exists = db.scalars(
        select(User).where(or_(User.email == email, User.username == username))
    ).first()
    if exists is not None:
        raise Conflict("User with this email or username already exists")
    user = User(
        email=email,
        username=username,
        password_hash=hash_password(data.password),
        role=role,
    )
    db.add(user)
    db.commit()
    return user


def list_users(db: Session, limit: int, offset: int) -> list[User]:
    stmt = select(User).order_by(User.id).limit(limit).offset(offset)
    return list(db.scalars(stmt))


def update_user(db: Session, user_id: int, data: UserUpdate) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise NotFound("User not found")
    if data.role is not None:
        user.role = data.role
    if data.is_active is not None:
        user.is_active = data.is_active
    db.commit()
    return user


def ensure_admin(db: Session) -> None:
    settings = get_settings()
    if not settings.admin_email or not settings.admin_password:
        return
    email = settings.admin_email.lower()
    if get_by_login(db, email) is not None:
        return
    db.add(
        User(
            email=email,
            username=settings.admin_username.lower(),
            password_hash=hash_password(settings.admin_password),
            role=Role.ADMIN,
        )
    )
    db.commit()
    logger.info("admin user created")
