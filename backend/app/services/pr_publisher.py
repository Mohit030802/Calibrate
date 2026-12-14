"""Phase 2 Auto-PR Engine (FR-5): patch application, diff-guard, linter check & PR publication.

Every GitHub write is strictly gated by `services.github_mcp.validate_tool_call`:
  - Branch MUST start with `calibrate/opt-`.
  - `merge_pull_request` and branch deletion are permanently blocked.
"""

from __future__ import annotations

import asyncio
import logging
import os
import re
from dataclasses import dataclass
from pathlib import Path

import httpx
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.security import redact_secrets
from app.models import Finding
from app.services.diff_guard import check_code_loss
from app.services.github_mcp import validate_tool_call
from app.services.sandbox import Workspace

logger = logging.getLogger("calibrate.pr_publisher")

_GH_HEADERS = {
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
}


@dataclass(slots=True)
class PublishedPR:
    branch_name: str
    pr_number: int
    html_url: str
    commit_sha: str
    applied_finding_ids: list


class _PatchedFile(BaseModel):
    updated_content: str = Field(description="The complete updated file content with ONLY the requested fix applied")
    explanation: str = Field(description="One-sentence explanation of the change")


def slugify(text: str, max_len: int = 32) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return (slug[:max_len].rstrip("-")) or "fix"


def make_branch_name(audit_run_id: str, label: str) -> str:
    prefix = get_settings().branch_prefix
    short_id = str(audit_run_id).split("-")[0]
    return f"{prefix}{short_id}-{slugify(label)}"


async def _git(ws: Workspace, *args: str, token: str | None = None) -> tuple[int, str, str]:
    env = {
        **os.environ,
        "GIT_TERMINAL_PROMPT": "0",
        "GIT_AUTHOR_NAME": "Calibrate Bot",
        "GIT_AUTHOR_EMAIL": "calibrate[bot]@users.noreply.github.com",
        "GIT_COMMITTER_NAME": "Calibrate Bot",
        "GIT_COMMITTER_EMAIL": "calibrate[bot]@users.noreply.github.com",
    }
    proc = await asyncio.create_subprocess_exec(
        "git",
        *args,
        cwd=ws.path,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        env=env,
    )
    out, err = await asyncio.wait_for(proc.communicate(), timeout=60)
    out_s = out.decode(errors="replace")
    err_s = err.decode(errors="replace")
    if token:
        out_s = out_s.replace(token, "[REDACTED]")
        err_s = err_s.replace(token, "[REDACTED]")
    return proc.returncode or 0, out_s, err_s


async def _generate_patched_file(finding: Finding, original_content: str) -> str | None:
    """Fallback when unified diff is empty or doesn't apply cleanly: ask Gemini for the minimal edit."""
    settings = get_settings()
    api_key = settings.google_api_key.get_secret_value()
    if not api_key:
        return None

    from langchain_google_genai import ChatGoogleGenerativeAI

    prompt = (
        f"Apply ONLY the following optimization to `{finding.file_path}` (around lines {finding.line_start}-{finding.line_end}).\n"
        f"Issue: {finding.title}\n"
        f"Root cause: {finding.root_cause}\n"
        f"Suggested diff (may need line adjustments):\n{finding.diff_patch or 'None'}\n\n"
        "STRICT RULES:\n"
        "- Return the COMPLETE updated file content.\n"
        "- Keep all unrelated functions, classes, imports, and formatting intact.\n"
        "- Never remove more than 20% of the file.\n\n"
        f"Current file content:\n```\n{redact_secrets(original_content)}\n```"
    )

    for model_name in (settings.gemini_fast_model, settings.gemini_reasoning_model):
        try:
            llm = ChatGoogleGenerativeAI(
                model=model_name,
                google_api_key=api_key,
                timeout=90,
                max_retries=1,
            )
            res: _PatchedFile = await llm.with_structured_output(_PatchedFile).ainvoke(prompt)
            if res and res.updated_content.strip():
                return res.updated_content
        except Exception as exc:  # noqa: BLE001
            logger.warning("Patch generation failed with %s: %s", model_name, exc)
    return None


async def apply_finding_safely(ws: Workspace, sandbox, finding: Finding) -> bool:
    """Apply one finding with diff_guard (>20% loss breaker) and rollback on failure (FR-5.2)."""
    target_path = (ws.path / finding.file_path).resolve()
    # Prevent path traversal outside the ephemeral clone
    if not str(target_path).startswith(str(ws.path.resolve())) or not target_path.is_file():
        logger.warning("Skipping finding %s: file %s not found in repo", finding.id, finding.file_path)
        return False

    before = target_path.read_text(encoding="utf-8", errors="replace")
    applied = False

    if finding.diff_patch and finding.diff_patch.strip():
        applied = await sandbox.apply_patch(ws, finding.diff_patch)

    if not applied:
        updated = await _generate_patched_file(finding, before)
        if not updated or updated == before:
            return False
        target_path.write_text(updated, encoding="utf-8")
        applied = True

    after = target_path.read_text(encoding="utf-8", errors="replace")
    guard = check_code_loss(before, after)
    if not guard.ok:
        logger.warning("DiffGuard REJECTED finding %s (%s): %s", finding.id, finding.file_path, guard.reasons)
        target_path.write_text(before, encoding="utf-8")
        return False

    return True


def build_pr_body(findings: list[Finding]) -> str:
    """FR-5.3 structured PR markdown template."""
    lines = [
        "## Executive Summary",
        f"Automated AI pipeline optimization generated by **Calibrate** covering **{len(findings)}** user-approved finding(s).",
        "",
        "## Antipatterns Mitigated",
    ]
    for f in findings:
        lines.append(f"- **[{f.severity}] {f.title}** (`{f.file_path}:{f.line_start}-{f.line_end}`) — {f.category}")

    lines += ["", "## Before / After Diff Explanation"]
    for f in findings:
        lines.append(f"### `{f.file_path}` — {f.title}")
        lines.append(f"- **Root cause:** {f.root_cause}")
        if f.potential_failure:
            lines.append(f"- **Failure mode avoided:** {f.potential_failure}")

    lines += ["", "## Pre / Post Estimated Latency & Cost Delta"]
    for f in findings:
        imp = f.predicted_impact or {}
        parts = [f"{k}: `{v}`" for k, v in imp.items()]
        lines.append(f"- **{f.title}:** {', '.join(parts) if parts else 'Reliability / maintainability improvement'}")

    lines += [
        "",
        "---",
        "_Opened on a `calibrate/opt-*` branch after explicit Human-in-the-Loop confirmation. Calibrate never auto-merges._",
    ]
    return "\n".join(lines)


async def commit_push_and_open_pr(
    ws: Workspace,
    sandbox,
    *,
    repo_full_name: str,
    base_branch: str,
    branch_name: str,
    findings: list[Finding],
    token: str,
) -> PublishedPR | None:
    """Create guarded branch, apply findings, lint, push, and open GitHub PR."""
    prefix = get_settings().branch_prefix
    # Mandatory safety guardrail check BEFORE any branch/push/PR operation (SRS 4.1)
    validate_tool_call("create_branch", {"branch": branch_name}, prefix)
    validate_tool_call("push_files", {"branch": branch_name}, prefix)
    validate_tool_call("create_pull_request", {"head": branch_name}, prefix)

    # Reset working tree to base commit and cut fresh calibrate/opt-* branch
    await _git(ws, "checkout", "-B", branch_name, ws.commit_sha)

    applied_findings: list[Finding] = []
    for f in findings:
        if await apply_finding_safely(ws, sandbox, f):
            applied_findings.append(f)

    if not applied_findings:
        logger.warning("No findings applied cleanly for branch %s; skipping PR", branch_name)
        return None

    changed_files = sorted({f.file_path for f in applied_findings})
    lint_results = await sandbox.run_linters(ws, changed_files)
    failed_lint = [r for r in lint_results if not r.ok]
    if failed_lint:
        logger.warning("Linter warnings on %s: %s", branch_name, failed_lint[0].output[:300])

    rc, _, err = await _git(ws, "add", *changed_files)
    if rc != 0:
        raise RuntimeError(f"git add failed: {err}")

    rc, status_out, _ = await _git(ws, "status", "--porcelain")
    if not status_out.strip():
        logger.info("No effective file diff for branch %s; skipping PR", branch_name)
        return None

    commit_msg = (
        f"chore(calibrate): {applied_findings[0].title}"
        if len(applied_findings) == 1
        else f"chore(calibrate): apply {len(applied_findings)} AI pipeline optimizations"
    )
    rc, _, err = await _git(ws, "commit", "-m", commit_msg)
    if rc != 0:
        raise RuntimeError(f"git commit failed: {err}")

    _, sha_out, _ = await _git(ws, "rev-parse", "HEAD")
    new_sha = sha_out.strip()

    rc, _, err = await _git(ws, "push", "-u", "origin", branch_name, token=token)
    if rc != 0:
        raise RuntimeError(f"git push failed for {branch_name}: {err}")

    pr_title = (
        f"[Calibrate] {applied_findings[0].title}"
        if len(applied_findings) == 1
        else f"[Calibrate] Optimize AI pipeline ({len(applied_findings)} fixes)"
    )
    pr_body = build_pr_body(applied_findings)

    settings = get_settings()
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(
            f"{settings.github_api_url}/repos/{repo_full_name}/pulls",
            headers={**_GH_HEADERS, "Authorization": f"Bearer {token}"},
            json={
                "title": pr_title[:255],
                "head": branch_name,
                "base": base_branch,
                "body": pr_body,
            },
        )
        resp.raise_for_status()
        pr_data = resp.json()

    logger.info("Opened PR #%s (%s) on %s", pr_data["number"], branch_name, repo_full_name)
    return PublishedPR(
        branch_name=branch_name,
        pr_number=pr_data["number"],
        html_url=pr_data["html_url"],
        commit_sha=new_sha,
        applied_finding_ids=[f.id for f in applied_findings],
    )
