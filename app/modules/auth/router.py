from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi.security import OAuth2PasswordRequestForm

from app.core.config import get_settings
from app.core.deps import CurrentUser, DbSession
from app.core.limiter import limiter
from app.modules.auth import service
from app.modules.auth.schemas import Token
from app.modules.users import service as users_service
from app.modules.users.schemas import UserCreate, UserOut

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=UserOut, status_code=201)
def register(data: UserCreate, db: DbSession):
    return users_service.create_user(db, data)


@router.post("/login", response_model=Token)
@limiter.limit(lambda: get_settings().login_rate_limit)
def login(
    request: Request,
    form: Annotated[OAuth2PasswordRequestForm, Depends()],
    db: DbSession,
):
    return service.authenticate(db, form.username, form.password)


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser):
    return user
