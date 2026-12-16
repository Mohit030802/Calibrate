"""Installation access token minting + caching (1-hour TTL, per installation)."""

import time

import httpx

from app.core.config import get_settings
from app.core.security import create_github_app_jwt

_REFRESH_MARGIN_SECONDS = 120
_cache: dict[int, tuple[str, float]] = {}  # installation_id -> (token, expires_epoch)


async def get_installation_token(
    installation_id: int, *, client: httpx.AsyncClient | None = None, force_refresh: bool = False
) -> str:
    """Return a valid installation token, minting a new one when near expiry or forced."""
    cached = None if force_refresh else _cache.get(installation_id)
    if cached and cached[1] - time.time() > _REFRESH_MARGIN_SECONDS:
        return cached[0]

    settings = get_settings()
    url = f"{settings.github_api_url}/app/installations/{installation_id}/access_tokens"
    headers = {
        "Authorization": f"Bearer {create_github_app_jwt()}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    owns_client = client is None
    client = client or httpx.AsyncClient(timeout=15)
    try:
        resp = await client.post(url, headers=headers)
        resp.raise_for_status()
        data = resp.json()
    finally:
        if owns_client:
            await client.aclose()

    # TODO(Phase 1): parse `expires_at` precisely; GitHub tokens live 1 hour.
    _cache[installation_id] = (data["token"], time.time() + 3600)
    return data["token"]
