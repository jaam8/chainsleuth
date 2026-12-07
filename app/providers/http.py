import time

import httpx

from app.core.errors import ProviderError

ATTEMPTS = 2
CONNECT_TIMEOUT = 4.0


def timeout(seconds: float) -> httpx.Timeout:
    return httpx.Timeout(seconds, connect=min(CONNECT_TIMEOUT, seconds))
RETRY_DELAY = 0.7


def get_json(client: httpx.Client, path: str, name: str, allow_not_found: bool = False):
    last: ProviderError | None = None
    for attempt in range(ATTEMPTS):
        try:
            response = client.get(path)
        except httpx.HTTPError as exc:
            last = ProviderError(f"{name} is unreachable")
            last.__cause__ = exc
            if isinstance(exc, (httpx.ConnectTimeout, httpx.ConnectError)):
                break
        else:
            if response.status_code == 404 and allow_not_found:
                return None
            if response.status_code == 429 or response.status_code >= 500:
                last = ProviderError(
                    f"{name} rate limit exceeded" if response.status_code == 429 else f"{name} responded with status {response.status_code}"
                )
            elif response.status_code >= 400:
                raise ProviderError(f"{name} responded with status {response.status_code}")
            else:
                try:
                    return response.json()
                except ValueError as exc:
                    raise ProviderError(f"{name} returned invalid data") from exc
        if attempt < ATTEMPTS - 1:
            time.sleep(RETRY_DELAY * (attempt + 1))
    assert last is not None
    raise last
