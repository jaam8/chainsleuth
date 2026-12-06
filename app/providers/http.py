import httpx

from app.core.errors import ProviderError


def get_json(client: httpx.Client, path: str, name: str, allow_not_found: bool = False):
    try:
        response = client.get(path)
    except httpx.HTTPError as exc:
        raise ProviderError(f"{name} is unreachable") from exc
    if response.status_code == 404 and allow_not_found:
        return None
    if response.status_code == 429:
        raise ProviderError(f"{name} rate limit exceeded")
    if response.status_code >= 400:
        raise ProviderError(f"{name} responded with status {response.status_code}")
    try:
        return response.json()
    except ValueError as exc:
        raise ProviderError(f"{name} returned invalid data") from exc
