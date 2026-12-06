from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.modules.investigations.models import InvestigationStatus
from app.modules.wallets.schemas import WalletOut


class InvestigationCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None


class InvestigationUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    status: InvestigationStatus | None = None


class InvestigationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str | None
    status: InvestigationStatus
    created_at: datetime
    wallets: list[WalletOut]
