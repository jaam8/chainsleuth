from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.modules.alerts.models import NotificationKind
from app.modules.wallets.schemas import WalletOut


class WatchCreate(BaseModel):
    wallet_id: int
    asset: str | None = None
    threshold: Decimal = Field(gt=0)


class WatchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    asset: str
    threshold: Decimal
    created_at: datetime
    wallet: WalletOut


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    kind: NotificationKind
    message: str
    wallet_id: int | None
    is_read: bool
    created_at: datetime
