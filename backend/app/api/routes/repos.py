"""Repository onboarding and audit triggering (FR-1, FR-2)."""

import uuid

from arq.connections import ArqRedis
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_org, get_redis
from app.core.database import get_db
from app.models import AuditRun, ConnectedRepo, Organization, RunStatus, RunType
from app.schemas import AuditTriggerRequest, AuditTriggerResponse, RepoConnectRequest, RepoRead

router = APIRouter(prefix="/repos", tags=["repos"])


@router.post("", response_model=RepoRead, status_code=status.HTTP_201_CREATED)
async def connect_repo(
    body: RepoConnectRequest,
    db: AsyncSession = Depends(get_db),
    org: Organization = Depends(get_current_org),
) -> ConnectedRepo:
    existing = (
        await db.execute(select(ConnectedRepo).where(ConnectedRepo.github_repo_id == body.github_repo_id))
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "Repository already connected")
    repo = ConnectedRepo(
        org_id=org.id,
        github_repo_id=body.github_repo_id,
        installation_id=body.installation_id,
        full_name=body.full_name,
        default_branch=body.default_branch,
        scan_paths=body.scan_paths.model_dump(),
    )
    db.add(repo)
    await db.flush()
    return repo


@router.get("", response_model=list[RepoRead])
async def list_repos(
    db: AsyncSession = Depends(get_db), org: Organization = Depends(get_current_org)
) -> list[ConnectedRepo]:
    rows = await db.execute(select(ConnectedRepo).where(ConnectedRepo.org_id == org.id))
    return list(rows.scalars())


@router.get("/{repo_id}", response_model=RepoRead)
async def get_repo(repo_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> ConnectedRepo:
    repo = await db.get(ConnectedRepo, repo_id)
    if repo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Repository not found")
    return repo


@router.post(
    "/{repo_id}/audits", response_model=AuditTriggerResponse, status_code=status.HTTP_202_ACCEPTED
)
async def trigger_audit(
    repo_id: uuid.UUID,
    body: AuditTriggerRequest,
    db: AsyncSession = Depends(get_db),
    redis: ArqRedis = Depends(get_redis),
) -> AuditTriggerResponse:
    """Queue a read-only audit. Creates no branches/commits (FR-4.3)."""
    repo = await db.get(ConnectedRepo, repo_id)
    if repo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Repository not found")
    branch = body.branch or repo.default_branch
    run = AuditRun(
        repo_id=repo.id,
        run_type=RunType.PRE_MERGE.value,
        commit_sha="0" * 40,  # TODO(Phase 1): resolve branch HEAD SHA via MCP
        status=RunStatus.QUEUED.value,
    )
    db.add(run)
    await db.flush()
    await db.commit()  # ensure the worker can see the row
    await redis.enqueue_job("run_audit", str(run.id), str(repo.id), branch)
    return AuditTriggerResponse(audit_run_id=run.id, status=run.status)
