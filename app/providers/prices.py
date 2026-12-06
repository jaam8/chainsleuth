from decimal import Decimal

import httpx

from app.core.errors import ProviderError
from app.providers.http import get_json

NAME = "coinbase"


class CoinbasePriceProvider:
    def __init__(self, base_url: str, timeout: float):
        self._client = httpx.Client(base_url=base_url, timeout=timeout)

    def get_price(self, asset: str) -> Decimal:
        data = get_json(self._client, f"/prices/{asset}-USD/spot", NAME)
        try:
            return Decimal(data["data"]["amount"])
        except (KeyError, TypeError, ArithmeticError) as exc:
            raise ProviderError(f"{NAME} returned invalid price") from exc
