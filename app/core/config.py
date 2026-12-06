from decimal import Decimal
from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://chainsleuth:chainsleuth@localhost:5432/chainsleuth"
    redis_url: str = "redis://localhost:6379/0"
    secret_key: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    cors_origins: str = "http://localhost:3000"
    login_rate_limit: str = "5/minute"
    rate_limit_storage_uri: str | None = None

    admin_email: str | None = None
    admin_username: str = "admin"
    admin_password: str | None = None

    mempool_base_url: str = "https://mempool.space/api"
    blockscout_base_url: str = "https://eth.blockscout.com/api/v2"
    coinbase_base_url: str = "https://api.coinbase.com/v2"
    provider_timeout_seconds: float = 10.0
    cache_ttl_seconds: int = 60
    price_cache_ttl_seconds: int = 10

    starting_balance_usd: Decimal = Decimal("10000")
    snapshot_interval_seconds: int = 600
    snapshot_batch_size: int = 50
    order_match_interval_seconds: int = 30

    @field_validator("database_url")
    @classmethod
    def use_psycopg_driver(cls, value: str) -> str:
        for prefix in ("postgres://", "postgresql://"):
            if value.startswith(prefix):
                return "postgresql+psycopg://" + value[len(prefix):]
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def limiter_storage_uri(self) -> str:
        return self.rate_limit_storage_uri or self.redis_url


@lru_cache
def get_settings() -> Settings:
    return Settings()
