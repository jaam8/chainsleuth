import logging
import re

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import Conflict, NotFound
from app.core.security import hash_password
from app.modules.users.models import Role, User
from app.modules.users.schemas import ProfileUpdate, UserCreate, UserUpdate

logger = logging.getLogger(__name__)


def get_by_email(db: Session, email: str) -> User | None:
    return db.scalars(select(User).where(User.email == email.strip().lower())).first()


def username_taken(db: Session, username: str) -> bool:
    return db.scalars(select(User.id).where(User.username == username)).first() is not None


def generate_username(db: Session, email: str) -> str:
    local = email.split("@")[0].lower()
    base = re.sub(r"[^a-z0-9_.-]", "", local)[:40]
    if len(base) < 3:
        base = (base + "user")[:40]
    candidate = base
    suffix = 1
    while username_taken(db, candidate):
        suffix += 1
        candidate = f"{base}{suffix}"
    return candidate


def create_user(db: Session, data: UserCreate, role: Role = Role.USER, username: str | None = None) -> User:
    email = data.email.lower()
    if get_by_email(db, email) is not None:
        raise Conflict("User with this email already exists")
    user = User(
        email=email,
        username=username or generate_username(db, email),
        password_hash=hash_password(data.password),
        role=role,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise Conflict("User with this email already exists") from exc
    return user


def update_profile(db: Session, user: User, data: ProfileUpdate) -> User:
    username = data.username.lower()
    if username != user.username and username_taken(db, username):
        raise Conflict("This name is already taken")
    user.username = username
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
    if get_by_email(db, email) is not None:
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
