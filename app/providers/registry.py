from decimal import Decimal
from functools import lru_cache

from app.core import cache
from app.core.chains import Chain
from app.core.config import get_settings
from app.providers.base import AddressInfo, ChainProvider, PriceProvider, Transfer
from app.providers.bitcoin import MempoolProvider
from app.providers.ethereum import BlockscoutProvider
from app.providers.prices import CoinbasePriceProvider


class CachedChainProvider:
    def __init__(self, inner: ChainProvider, ttl: int):
        self._inner = inner
        self._ttl = ttl
        self.chain = inner.chain

    def get_address_info(self, address: str) -> AddressInfo:
        key = f"chain:{self.chain}:info:{address}"
        cached = cache.get_json(key)
        if cached is not None:
            return AddressInfo.from_dict(cached)
        info = self._inner.get_address_info(address)
        cache.set_json(key, info.to_dict(), self._ttl)
        return info

    def get_transfers(self, address: str, limit: int) -> list[Transfer]:
        key = f"chain:{self.chain}:transfers:{address}:{limit}"
        cached = cache.get_json(key)
        if cached is not None:
            return [Transfer.from_dict(item) for item in cached]
        transfers = self._inner.get_transfers(address, limit)
        cache.set_json(key, [t.to_dict() for t in transfers], self._ttl)
        return transfers


class CachedPriceProvider:
    def __init__(self, inner: PriceProvider, ttl: int):
        self._inner = inner
        self._ttl = ttl

    def get_price(self, asset: str) -> Decimal:
        key = f"price:{asset}"
        cached = cache.get_json(key)
        if cached is not None:
            return Decimal(cached)
        price = self._inner.get_price(asset)
        cache.set_json(key, str(price), self._ttl)
        return price


@lru_cache
def get_chain_provider(chain: Chain) -> ChainProvider:
    settings = get_settings()
    if chain is Chain.BTC:
        inner = MempoolProvider(settings.mempool_base_url, settings.provider_timeout_seconds)
    else:
        inner = BlockscoutProvider(settings.blockscout_base_url, settings.provider_timeout_seconds)
    return CachedChainProvider(inner, settings.cache_ttl_seconds)


@lru_cache
def get_price_provider() -> PriceProvider:
    settings = get_settings()
    inner = CoinbasePriceProvider(settings.coinbase_base_url, settings.provider_timeout_seconds)
    return CachedPriceProvider(inner, settings.price_cache_ttl_seconds)
