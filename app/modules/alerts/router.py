from fastapi import APIRouter, Query

from app.core.deps import CurrentUser, DbSession
from app.modules.alerts import service
from app.modules.alerts.schemas import NotificationOut, WatchCreate, WatchOut

router = APIRouter(tags=["alerts"])


@router.post("/watches", response_model=WatchOut, status_code=201)
def create_watch(data: WatchCreate, db: DbSession, user: CurrentUser):
    return service.create_watch(db, user.id, data)


@router.get("/watches", response_model=list[WatchOut])
def list_watches(db: DbSession, user: CurrentUser):
    return service.list_watches(db, user.id)


@router.delete("/watches/{watch_id}", status_code=204)
def delete_watch(watch_id: int, db: DbSession, user: CurrentUser):
    service.delete_watch(db, user.id, watch_id)


@router.get("/notifications", response_model=list[NotificationOut])
def list_notifications(
    db: DbSession,
    user: CurrentUser,
    unread_only: bool = False,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    return service.list_notifications(db, user.id, unread_only, limit, offset)


@router.post("/notifications/read-all")
def read_all(db: DbSession, user: CurrentUser):
    return {"updated": service.mark_all_read(db, user.id)}


@router.post("/notifications/{notification_id}/read", response_model=NotificationOut)
def read_notification(notification_id: int, db: DbSession, user: CurrentUser):
    return service.mark_read(db, user.id, notification_id)
