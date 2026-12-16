"""Pull request creation for accepted findings and PR listing (FR-4.2, FR-5)."""

import uuid

from arq.connections import ArqRedis
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_redis
from app.core.database import get_db
from app.models import AuditRun, Finding, PullRequest, UserDecision
from app.schemas import ImpactSnapshotRead, PRCreateRequest, PRCreateResponse, PullRequestRead

router = APIRouter(tags=["pull-requests"])


@router.post("/prs", response_model=PRCreateResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_prs(
    body: PRCreateRequest,
    db: AsyncSession = Depends(get_db),
    redis: ArqRedis = Depends(get_redis),
) -> PRCreateResponse:
    """The only endpoint that can lead to GitHub writes; requires explicit `confirm: true`."""
    if not body.confirm:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Explicit confirmation required")
    if await db.get(AuditRun, body.audit_run_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Audit run not found")
    accepted = (
        await db.execute(
            select(func.count())
            .select_from(Finding)
            .where(
                Finding.audit_run_id == body.audit_run_id,
                Finding.user_decision == UserDecision.ACCEPTED.value,
                Finding.pr_id.is_(None),
            )
        )
    ).scalar_one()
    if accepted == 0:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "No new accepted findings to apply (all accepted findings already have PRs)"
        )
    job = await redis.enqueue_job("create_prs", str(body.audit_run_id), body.strategy)
    return PRCreateResponse(job_id=job.job_id if job else "", strategy=body.strategy, finding_count=accepted)


@router.get("/prs", response_model=list[PullRequestRead])
async def list_prs(repo_id: uuid.UUID | None = None, db: AsyncSession = Depends(get_db)) -> list[PullRequest]:
    stmt = select(PullRequest).order_by(PullRequest.created_at.desc())
    if repo_id:
        stmt = stmt.where(PullRequest.repo_id == repo_id)
    return list((await db.execute(stmt)).scalars())


@router.get("/repos/{repo_id}/impact", response_model=list[ImpactSnapshotRead])
async def list_impact(repo_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    """Pre/Post impact snapshots (FR-7.3). Convenience endpoint for the analytics page."""
    from app.models import ImpactSnapshot

    rows = await db.execute(
        select(ImpactSnapshot).where(ImpactSnapshot.repo_id == repo_id).order_by(ImpactSnapshot.created_at)
    )
    return list(rows.scalars())
