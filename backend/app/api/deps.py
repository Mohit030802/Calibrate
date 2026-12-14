"""Shared FastAPI dependencies."""

from arq.connections import ArqRedis
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models import Organization


def get_redis(request: Request) -> ArqRedis:
    """Shared Redis client (arq pool; ArqRedis subclasses redis.asyncio.Redis)."""
    redis = request.app.state.redis
    if redis is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Redis is unavailable")
    return redis


async def get_current_org(db: AsyncSession = Depends(get_db)) -> Organization:
    """AUTH STUB: returns a placeholder dev organization.

    TODO(Phase 1): replace with GitHub OAuth session -> user -> organization (FR-1.1).
    """
    org = (await db.execute(select(Organization).where(Organization.github_org_id == 0))).scalar_one_or_none()
    if org is None:
        org = Organization(github_org_id=0, name="dev-org")
        db.add(org)
        await db.flush()
    return org
