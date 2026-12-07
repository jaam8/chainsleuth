from fastapi import APIRouter, Query

from app.core.deps import AdminUser, CurrentUser, DbSession
from app.modules.users import service
from app.modules.users.schemas import ProfileUpdate, UserOut, UserUpdate

router = APIRouter(prefix="/users", tags=["users"])


@router.patch("/me", response_model=UserOut)
def update_profile(data: ProfileUpdate, db: DbSession, user: CurrentUser):
    return service.update_profile(db, user, data)


@router.get("", response_model=list[UserOut])
def list_users(
    db: DbSession,
    _: AdminUser,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    return service.list_users(db, limit, offset)


@router.patch("/{user_id}", response_model=UserOut)
def update_user(user_id: int, data: UserUpdate, db: DbSession, _: AdminUser):
    return service.update_user(db, user_id, data)
