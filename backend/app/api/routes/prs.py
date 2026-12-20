"""Pull request creation, listing, and In-App PR Review Studio endpoints (FR-4.2, FR-5, FR-6)."""

import asyncio
import logging
import uuid

import httpx
from arq.connections import ArqRedis
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_redis
from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.models import AuditRun, ConnectedRepo, Finding, PRStatus, PullRequest, UserDecision
from app.schemas import ImpactSnapshotRead, PRCreateRequest, PRCreateResponse, PullRequestRead
from app.services.github_auth import get_installation_token

logger = logging.getLogger("calibrate.prs")
router = APIRouter(tags=["pull-requests"])

_GH_HEADERS = {
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
}


class PRFileRead(BaseModel):
    filename: str
    status: str
    additions: int = 0
    deletions: int = 0
    patch: str = ""


class PRCommentRead(BaseModel):
    id: int
    author: str
    is_bot: bool = False
    body: str
    created_at: str
    path: str | None = None


class PRDetailRead(BaseModel):
    pr: PullRequestRead
    repo_full_name: str
    title: str
    body: str
    html_url: str | None
    state: str
    merged: bool = False
    files: list[PRFileRead] = Field(default_factory=list)
    comments: list[PRCommentRead] = Field(default_factory=list)


class PRCommentRequest(BaseModel):
    body: str = Field(min_length=2, max_length=4000)
    file_path: str | None = None
    trigger_revision: bool = True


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


@router.get("/prs/{pr_id}/details", response_model=PRDetailRead)
async def get_pr_details(
    pr_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> PRDetailRead:
    """Fetch live PR files, diffs, and review comments from GitHub for the In-App PR Studio."""
    pr = await db.get(PullRequest, pr_id)
    if pr is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Pull request not found")
    repo = await db.get(ConnectedRepo, pr.repo_id)
    if repo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connected repository not found")

    if not pr.pr_number:
        return PRDetailRead(
            pr=PullRequestRead.model_validate(pr),
            repo_full_name=repo.full_name,
            title=pr.branch_name,
            body="",
            html_url=None,
            state=pr.status,
        )

    token = await get_installation_token(repo.installation_id)
    headers = {**_GH_HEADERS, "Authorization": f"Bearer {token}"}
    base = f"{settings.github_api_url}/repos/{repo.full_name}"

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            pr_r, files_r, issue_c_r, review_c_r = await asyncio.gather(
                client.get(f"{base}/pulls/{pr.pr_number}", headers=headers),
                client.get(f"{base}/pulls/{pr.pr_number}/files", params={"per_page": 30}, headers=headers),
                client.get(f"{base}/issues/{pr.pr_number}/comments", params={"per_page": 50}, headers=headers),
                client.get(f"{base}/pulls/{pr.pr_number}/comments", params={"per_page": 50}, headers=headers),
            )
            pr_r.raise_for_status()
            pr_data = pr_r.json()
            files_data = files_r.json() if files_r.is_success else []
            issue_comments = issue_c_r.json() if issue_c_r.is_success else []
            review_comments = review_c_r.json() if review_c_r.is_success else []
    except Exception as exc:  # noqa: BLE001
        logger.warning("Could not fetch live GitHub PR details for %s#%s: %s", repo.full_name, pr.pr_number, exc)
        return PRDetailRead(
            pr=PullRequestRead.model_validate(pr),
            repo_full_name=repo.full_name,
            title=f"PR #{pr.pr_number}",
            body="",
            html_url=f"https://github.com/{repo.full_name}/pull/{pr.pr_number}",
            state=pr.status,
        )

    # Keep local PR status synced with GitHub
    merged = bool(pr_data.get("merged"))
    gh_state = (pr_data.get("state") or "open").upper()
    synced = PRStatus.MERGED.value if merged else (PRStatus.CLOSED.value if gh_state == "CLOSED" else PRStatus.OPEN.value)
    if pr.status != synced:
        pr.status = synced
        await db.flush()

    comments: list[PRCommentRead] = []
    for c in issue_comments:
        user = c.get("user") or {}
        comments.append(
            PRCommentRead(
                id=c["id"],
                author=user.get("login", "unknown"),
                is_bot=user.get("type") == "Bot" or user.get("login", "").endswith("[bot]"),
                body=c.get("body") or "",
                created_at=c.get("created_at") or "",
            )
        )
    for c in review_comments:
        user = c.get("user") or {}
        comments.append(
            PRCommentRead(
                id=c["id"],
                author=user.get("login", "unknown"),
                is_bot=user.get("type") == "Bot" or user.get("login", "").endswith("[bot]"),
                body=c.get("body") or "",
                created_at=c.get("created_at") or "",
                path=c.get("path"),
            )
        )
    comments.sort(key=lambda x: x.created_at)

    return PRDetailRead(
        pr=PullRequestRead.model_validate(pr),
        repo_full_name=repo.full_name,
        title=pr_data.get("title") or f"PR #{pr.pr_number}",
        body=pr_data.get("body") or "",
        html_url=pr_data.get("html_url"),
        state=synced,
        merged=merged,
        files=[
            PRFileRead(
                filename=f["filename"],
                status=f.get("status", "modified"),
                additions=f.get("additions", 0),
                deletions=f.get("deletions", 0),
                patch=f.get("patch") or "",
            )
            for f in files_data
        ],
        comments=comments,
    )


@router.post("/prs/{pr_id}/comments", status_code=status.HTTP_202_ACCEPTED)
async def request_pr_revision(
    pr_id: uuid.UUID,
    body: PRCommentRequest,
    db: AsyncSession = Depends(get_db),
    redis: ArqRedis = Depends(get_redis),
) -> dict:
    """Trigger an in-app PR revision directly from Calibrate's PR Studio."""
    pr = await db.get(PullRequest, pr_id)
    if pr is None or not pr.pr_number:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Pull request not found")
    if pr.status != PRStatus.OPEN.value:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Pull request is {pr.status}, cannot revise")
    repo = await db.get(ConnectedRepo, pr.repo_id)
    if repo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Repository not found")

    if body.trigger_revision:
        event = "pull_request_review_comment" if body.file_path else "issue_comment"
        synthetic_payload = (
            {
                "action": "created",
                "repository": {"full_name": repo.full_name},
                "sender": {"login": "calibrate-studio", "type": "User"},
                "pull_request": {"number": pr.pr_number},
                "comment": {"body": body.body, "path": body.file_path},
            }
            if body.file_path
            else {
                "action": "created",
                "repository": {"full_name": repo.full_name},
                "sender": {"login": "calibrate-studio", "type": "User"},
                "issue": {"number": pr.pr_number, "pull_request": {}},
                "comment": {"body": body.body},
            }
        )
        await redis.enqueue_job("iterate_pr", event, synthetic_payload)

    return {"status": "queued", "pr_number": pr.pr_number}


@router.get("/repos/{repo_id}/impact", response_model=list[ImpactSnapshotRead])
async def list_impact(repo_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    """Pre/Post impact snapshots (FR-7.3). Convenience endpoint for the analytics page."""
    from app.models import ImpactSnapshot

    rows = await db.execute(
        select(ImpactSnapshot).where(ImpactSnapshot.repo_id == repo_id).order_by(ImpactSnapshot.created_at)
    )
    return list(rows.scalars())
