from sqlalchemy.orm import Session

from app.core.errors import Forbidden, Unauthorized
from app.core.security import create_access_token, verify_password
from app.modules.auth.schemas import Token
from app.modules.users import service as users_service


def authenticate(db: Session, login: str, password: str) -> Token:
    user = users_service.get_by_login(db, login)
    if user is None or not verify_password(password, user.password_hash):
        raise Unauthorized("Incorrect login or password")
    if not user.is_active:
        raise Forbidden("User is deactivated")
    return Token(access_token=create_access_token(user.id, user.role.value))
