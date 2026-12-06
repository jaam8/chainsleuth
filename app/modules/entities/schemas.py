from pydantic import BaseModel, ConfigDict, Field

from app.modules.entities.models import EntityCategory


class EntityCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    category: EntityCategory = EntityCategory.OTHER
    description: str | None = None


class EntityUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    category: EntityCategory | None = None
    description: str | None = None


class EntityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    category: EntityCategory
    description: str | None
    wallets_count: int = 0
