"""arq background jobs. Run with: `arq app.workers.arq_worker.WorkerSettings`."""

from __future__ import annotations

import logging
import uuid
from typing import Any

from arq.connections import RedisSettings

from sqlalchemy import select

from app.agents.graph import compile_graph
from app.core.config import get_settings
from app.core.database import dispose_engine, get_session_factory
from app.models import AuditRun, ConnectedRepo, Finding, PRStatus, PullRequest, RunStatus, UserDecision
from app.services.github_auth import get_installation_token
from app.services.github_mcp import GitHubMCPClient
from app.services.pr_publisher import commit_push_and_open_pr, make_branch_name
from app.services.sandbox import LocalEphemeralSandboxRunner, ephemeral_workspace

logger = logging.getLogger("calibrate.worker")


async def startup(ctx: dict[str, Any]) -> None:
    logging.basicConfig(
        level=get_settings().log_level,
        format="%(asctime)s %(levelname)-7s [%(name)s] %(message)s",
    )
    ctx["graph"] = compile_graph()
    ctx["mcp"] = GitHubMCPClient()
    ctx["sandbox"] = LocalEphemeralSandboxRunner()


async def shutdown(ctx: dict[str, Any]) -> None:
    await dispose_engine()


async def run_audit(ctx: dict[str, Any], audit_run_id: str, repo_id: str, branch: str) -> dict:
    """Clone into an ephemeral workspace, run the audit graph, persist findings & score."""
    run_uuid = uuid.UUID(audit_run_id)
    repo_uuid = uuid.UUID(repo_id)
    session_factory = get_session_factory()

    async with session_factory() as db:
        run = await db.get(AuditRun, run_uuid)
        repo = await db.get(ConnectedRepo, repo_uuid)
        if run is None or repo is None:
            logger.warning("audit=%s or repo=%s missing in DB; skipping", audit_run_id, repo_id)
            return {"audit_run_id": audit_run_id, "status": "missing"}
        run.status = RunStatus.RUNNING.value
        await db.commit()
        repo_full_name = repo.full_name
        installation_id = repo.installation_id
        scan_paths = dict(repo.scan_paths or {})

    try:
        token = await get_installation_token(installation_id)
        async with ephemeral_workspace(ctx["sandbox"], repo_full_name, branch, token) as ws:
            state = {
                "trace_id": str(uuid.uuid4()),
                "audit_run_id": audit_run_id,
                "repo_full_name": repo_full_name,
                "installation_id": installation_id,
                "branch": branch,
                "commit_sha": ws.commit_sha,
                "scan_paths": scan_paths,
                "workspace_path": str(ws.path),
                "mode": "audit",
            }
            result = await ctx["graph"].ainvoke(state)
            commit_sha = ws.commit_sha

        findings_drafts = result.get("findings") or []
        metrics = dict(result.get("metrics") or {})
        blocked_reason = result.get("blocked_reason")

        async with session_factory() as db:
            run = await db.get(AuditRun, run_uuid)
            if run is not None:
                run.commit_sha = commit_sha
                if blocked_reason:
                    run.status = RunStatus.BLOCKED.value
                    run.health_score = 0
                    run.metrics = {**metrics, "blocked_reason": blocked_reason}
                else:
                    run.status = RunStatus.COMPLETED.value
                    run.health_score = metrics.get("health_score", 100)
                    run.metrics = metrics
                    for f in findings_drafts:
                        db.add(
                            Finding(
                                audit_run_id=run_uuid,
                                category=f["category"],
                                severity=f["severity"],
                                file_path=f["file_path"],
                                line_start=f["line_start"],
                                line_end=f["line_end"],
                                title=f["title"][:255],
                                root_cause=f["root_cause"],
                                potential_failure=f["potential_failure"],
                                diff_patch=f.get("diff_patch", ""),
                                predicted_impact=f.get("predicted_impact") or {},
                                user_decision=UserDecision.PENDING.value,
                            )
                        )
                await db.commit()

        logger.info(
            "audit %s (%s) finished status=%s score=%s findings=%d",
            audit_run_id,
            repo_full_name,
            "BLOCKED" if blocked_reason else "COMPLETED",
            metrics.get("health_score"),
            len(findings_drafts),
        )
        return {
            "audit_run_id": audit_run_id,
            "status": "BLOCKED" if blocked_reason else "COMPLETED",
            "findings": len(findings_drafts),
            "health_score": metrics.get("health_score"),
        }
    except Exception as exc:
        logger.exception("audit %s failed: %s", audit_run_id, exc)
        async with session_factory() as db:
            run = await db.get(AuditRun, run_uuid)
            if run is not None:
                run.status = RunStatus.FAILED.value
                run.metrics = {**(run.metrics or {}), "error": f"{type(exc).__name__}: {exc}"}
                await db.commit()
        raise


async def create_prs(ctx: dict[str, Any], audit_run_id: str, strategy: str) -> dict:
    """Patch accepted findings and open PR(s) on calibrate/opt-* branches (FR-5)."""
    run_uuid = uuid.UUID(audit_run_id)
    session_factory = get_session_factory()

    async with session_factory() as db:
        run = await db.get(AuditRun, run_uuid)
        if run is None:
            return {"audit_run_id": audit_run_id, "status": "missing"}
        repo = await db.get(ConnectedRepo, run.repo_id)
        if repo is None:
            return {"audit_run_id": audit_run_id, "status": "repo_missing"}
        accepted = list(
            (
                await db.execute(
                    select(Finding).where(
                        Finding.audit_run_id == run_uuid,
                        Finding.user_decision == UserDecision.ACCEPTED.value,
                        Finding.pr_id.is_(None),
                    )
                )
            ).scalars()
        )
        repo_id = repo.id
        repo_full_name = repo.full_name
        installation_id = repo.installation_id
        default_branch = repo.default_branch

    if not accepted:
        logger.info("create_prs audit=%s: no unlinked accepted findings", audit_run_id)
        return {"audit_run_id": audit_run_id, "strategy": strategy, "prs_created": 0}

    groups: list[tuple[str, list[Finding]]]
    if strategy == "PER_FINDING":
        groups = [
            (make_branch_name(audit_run_id, f"{idx + 1}-{f.title}"), [f])
            for idx, f in enumerate(accepted)
        ]
    else:
        groups = [(make_branch_name(audit_run_id, "batch"), accepted)]

    token = await get_installation_token(installation_id)
    created_prs: list[dict] = []

    async with ephemeral_workspace(ctx["sandbox"], repo_full_name, default_branch, token) as ws:
        for branch_name, group in groups:
            try:
                published = await commit_push_and_open_pr(
                    ws,
                    ctx["sandbox"],
                    repo_full_name=repo_full_name,
                    base_branch=default_branch,
                    branch_name=branch_name,
                    findings=group,
                    token=token,
                )
            except Exception as exc:  # noqa: BLE001
                logger.exception("Failed creating PR for branch %s: %s", branch_name, exc)
                continue

            if published is None:
                continue

            async with session_factory() as db:
                pr_row = PullRequest(
                    repo_id=repo_id,
                    branch_name=published.branch_name,
                    pr_number=published.pr_number,
                    status=PRStatus.OPEN.value,
                    iteration_count=0,
                    last_commit_sha=published.commit_sha,
                )
                db.add(pr_row)
                await db.flush()
                for fid in published.applied_finding_ids:
                    f_row = await db.get(Finding, fid)
                    if f_row is not None:
                        f_row.pr_id = pr_row.id
                await db.commit()

            created_prs.append(
                {
                    "pr_number": published.pr_number,
                    "branch": published.branch_name,
                    "url": published.html_url,
                }
            )

    logger.info("create_prs audit=%s strategy=%s created=%d", audit_run_id, strategy, len(created_prs))
    return {"audit_run_id": audit_run_id, "strategy": strategy, "prs_created": len(created_prs), "prs": created_prs}


async def iterate_pr(ctx: dict[str, Any], event: str, payload: dict) -> dict:
    """Handle review comments on calibrate/opt-* branches (FR-6). TODO(Phase 3)."""
    return {"event": event, "status": "not_implemented"}


async def post_merge_rescan(ctx: dict[str, Any], payload: dict) -> dict:
    """Re-scan target branch HEAD after a merge (FR-7.2). TODO(Phase 3)."""
    return {"status": "not_implemented"}


class WorkerSettings:
    functions = [run_audit, create_prs, iterate_pr, post_merge_rescan]
    on_startup = startup
    on_shutdown = shutdown
    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
    max_jobs = 10
    job_timeout = 600
