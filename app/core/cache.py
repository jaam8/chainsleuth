import json
import logging
from typing import Any

import redis

from app.core.config import get_settings

logger = logging.getLogger(__name__)
_client: redis.Redis | None = None


def _redis() -> redis.Redis:
    global _client
    if _client is None:
        _client = redis.Redis.from_url(
            get_settings().redis_url,
            decode_responses=True,
            socket_timeout=1,
            socket_connect_timeout=1,
        )
    return _client


def get_json(key: str) -> Any | None:
    try:
        raw = _redis().get(key)
    except redis.RedisError:
        logger.warning("cache read failed for %s", key)
        return None
    return json.loads(raw) if raw else None


def set_json(key: str, value: Any, ttl: int) -> None:
    try:
        _redis().set(key, json.dumps(value), ex=ttl)
    except redis.RedisError:
        logger.warning("cache write failed for %s", key)


def ping() -> bool:
    return bool(_redis().ping())
