"""GitHub App onboarding helpers (FR-1.1): discover installations and their repositories.

Read-only calls against the GitHub REST API. No writes happen here.
"""

import logging

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.core.security import create_github_app_jwt
from app.models import ConnectedRepo
from app.services.github_auth import get_installation_token

logger = logging.getLogger("calibrate.github")
router = APIRouter(prefix="/github", tags=["github"])

_HEADERS = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}


class InstallUrl(BaseModel):
    url: str | None
    configured: bool


class InstallationInfo(BaseModel):
    id: int
    account: str
    account_type: str
    avatar_url: str | None = None
    html_url: str | None = None


class RepoOption(BaseModel):
    id: int
    full_name: str
    default_branch: str
    private: bool
    description: str | None = None
    language: str | None = None
    connected: bool = False


def _require_app(settings: Settings) -> None:
    if not settings.github_app_id:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "GitHub App is not configured (set GITHUB_APP_ID and the private key in .env)",
        )


@router.get("/install-url", response_model=InstallUrl)
async def install_url(settings: Settings = Depends(get_settings)) -> InstallUrl:
    if not settings.github_app_slug:
        return InstallUrl(url=None, configured=False)
    return InstallUrl(
        url=f"https://github.com/apps/{settings.github_app_slug}/installations/new", configured=True
    )


@router.get("/installations", response_model=list[InstallationInfo])
async def list_installations(settings: Settings = Depends(get_settings)) -> list[InstallationInfo]:
    _require_app(settings)
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(
                f"{settings.github_api_url}/app/installations",
                headers={**_HEADERS, "Authorization": f"Bearer {create_github_app_jwt()}"},
            )
            resp.raise_for_status()
    except httpx.HTTPStatusError as exc:
        logger.error("Listing installations failed: HTTP %s %s", exc.response.status_code, exc.response.text[:300])
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            f"GitHub API rejected app authentication (HTTP {exc.response.status_code}) — check GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY",
        ) from exc
    except Exception as exc:  # noqa: BLE001
        logger.error("Listing installations failed: %s: %s", type(exc).__name__, exc)
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            f"Could not list GitHub App installations ({type(exc).__name__})",
        ) from exc
    return [
        InstallationInfo(
            id=i["id"],
            account=i["account"]["login"],
            account_type=i["account"]["type"],
            avatar_url=i["account"].get("avatar_url"),
            html_url=i.get("html_url"),
        )
        for i in resp.json()
    ]


@router.get("/installations/{installation_id}/repositories", response_model=list[RepoOption])
async def list_installation_repos(
    installation_id: int,
    refresh: bool = False,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[RepoOption]:
    _require_app(settings)
    try:
        token = await get_installation_token(installation_id, force_refresh=refresh)
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(
                f"{settings.github_api_url}/installation/repositories",
                params={"per_page": 100},
                headers={**_HEADERS, "Authorization": f"Bearer {token}"},
            )
            resp.raise_for_status()
    except Exception as exc:  # noqa: BLE001
        logger.error("Listing repos failed installation=%s: %s: %s", installation_id, type(exc).__name__, exc)
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Could not list repositories") from exc

    connected = set((await db.execute(select(ConnectedRepo.github_repo_id))).scalars())
    return [
        RepoOption(
            id=r["id"],
            full_name=r["full_name"],
            default_branch=r.get("default_branch") or "main",
            private=r["private"],
            description=r.get("description"),
            language=r.get("language"),
            connected=r["id"] in connected,
        )
        for r in resp.json().get("repositories", [])
    ]
