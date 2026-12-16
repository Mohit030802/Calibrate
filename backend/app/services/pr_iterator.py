"""Phase 3 PR Review Feedback Loop (FR-6): conversational revision on calibrate/opt-* PRs."""

from __future__ import annotations

import logging
from dataclasses import dataclass

import httpx
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.security import redact_secrets
from app.services.diff_guard import check_code_loss
from app.services.github_mcp import validate_tool_call
from app.services.pr_publisher import _git
from app.services.sandbox import Workspace

logger = logging.getLogger("calibrate.pr_iterator")

_GH_HEADERS = {
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
}


@dataclass(slots=True)
class ParsedReviewEvent:
    repo_full_name: str
    pr_number: int
    comment_body: str
    sender_login: str
    sender_is_bot: bool
    file_path: str | None = None


class _RevisionResult(BaseModel):
    updated_content: str = Field(description="Complete updated file content addressing the reviewer's comment")
    reply: str = Field(description="Concise 1-3 sentence explanation of the adjustment to post back on the PR")


def parse_review_webhook(event: str, payload: dict) -> ParsedReviewEvent | None:
    """Extract PR number, repo, and reviewer feedback from GitHub webhook payloads."""
    repo = (payload.get("repository") or {}).get("full_name")
    sender = payload.get("sender") or {}
    sender_login = sender.get("login", "")
    is_bot = sender.get("type") == "Bot" or sender_login.endswith("[bot]")

    if event == "issue_comment":
        issue = payload.get("issue") or {}
        if "pull_request" not in issue or payload.get("action") != "created":
            return None
        body = (payload.get("comment") or {}).get("body", "").strip()
        if not repo or not body:
            return None
        return ParsedReviewEvent(repo, int(issue["number"]), body, sender_login, is_bot)

    if event == "pull_request_review_comment":
        if payload.get("action") != "created":
            return None
        pr = payload.get("pull_request") or {}
        comment = payload.get("comment") or {}
        body = comment.get("body", "").strip()
        if not repo or not pr.get("number") or not body:
            return None
        return ParsedReviewEvent(
            repo, int(pr["number"]), body, sender_login, is_bot, file_path=comment.get("path")
        )

    if event == "pull_request_review":
        if payload.get("action") != "submitted":
            return None
        pr = payload.get("pull_request") or {}
        review = payload.get("review") or {}
        body = (review.get("body") or "").strip()
        if not repo or not pr.get("number") or not body:
            return None
        return ParsedReviewEvent(repo, int(pr["number"]), body, sender_login, is_bot)

    return None


async def post_pr_comment(repo_full_name: str, pr_number: int, body: str, token: str) -> None:
    settings = get_settings()
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(
            f"{settings.github_api_url}/repos/{repo_full_name}/issues/{pr_number}/comments",
            headers={**_GH_HEADERS, "Authorization": f"Bearer {token}"},
            json={"body": body},
        )
        resp.raise_for_status()


async def apply_review_feedback(
    ws: Workspace,
    sandbox,
    *,
    branch_name: str,
    target_file: str,
    reviewer_comment: str,
    token: str,
) -> tuple[str | None, str]:
    """Generate a revised file from reviewer feedback, guard, lint, commit & push.

    Returns (new_commit_sha_or_None, reply_message).
    """
    settings = get_settings()
    # Mandatory guardrail: only calibrate/opt-* branches may ever be pushed
    validate_tool_call("push_files", {"branch": branch_name}, settings.branch_prefix)

    target_path = (ws.path / target_file).resolve()
    if not str(target_path).startswith(str(ws.path.resolve())) or not target_path.is_file():
        return None, f"Could not locate `{target_file}` on branch `{branch_name}`."

    before = target_path.read_text(encoding="utf-8", errors="replace")
    api_key = settings.google_api_key.get_secret_value()
    if not api_key:
        return None, "Cannot process review feedback because `GOOGLE_API_KEY` is not configured."

    from langchain_google_genai import ChatGoogleGenerativeAI

    prompt = (
        f"You are Calibrate responding to a developer's pull request review comment on `{target_file}`.\n"
        f"Reviewer comment:\n\"\"\"\n{reviewer_comment}\n\"\"\"\n\n"
        "STRICT RULES:\n"
        "- Apply ONLY what the reviewer asked for.\n"
        "- Return the COMPLETE updated file content.\n"
        "- Never remove >20% of the file or drop unrelated functions.\n\n"
        f"Current file content:\n```\n{redact_secrets(before)}\n```"
    )

    revision: _RevisionResult | None = None
    for model_name in (settings.gemini_reasoning_model, settings.gemini_fast_model):
        try:
            llm = ChatGoogleGenerativeAI(model=model_name, google_api_key=api_key, timeout=90, max_retries=1)
            revision = await llm.with_structured_output(_RevisionResult).ainvoke(prompt)
            if revision and revision.updated_content.strip():
                break
        except Exception as exc:  # noqa: BLE001
            logger.warning("Review revision failed with %s: %s", model_name, exc)

    if revision is None or revision.updated_content == before:
        return None, "I reviewed your comment but could not generate a safe code change automatically."

    guard = check_code_loss(before, revision.updated_content)
    if not guard.ok:
        return None, f"Proposed revision tripped Calibrate's safety circuit breaker ({'; '.join(guard.reasons)}). No commit was pushed."

    target_path.write_text(revision.updated_content, encoding="utf-8")
    lint_results = await sandbox.run_linters(ws, [target_file])
    failed = [r for r in lint_results if not r.ok]
    if failed:
        logger.warning("Linter warnings after review revision on %s: %s", branch_name, failed[0].output[:250])

    rc, _, err = await _git(ws, "add", target_file)
    if rc != 0:
        raise RuntimeError(f"git add failed: {err}")

    rc, _, err = await _git(ws, "commit", "-m", f"chore(calibrate): address PR review on {target_file}")
    if rc != 0:
        raise RuntimeError(f"git commit failed: {err}")

    _, sha_out, _ = await _git(ws, "rev-parse", "HEAD")
    new_sha = sha_out.strip()

    rc, _, err = await _git(ws, "push", "origin", branch_name, token=token)
    if rc != 0:
        raise RuntimeError(f"git push failed: {err}")

    return new_sha, revision.reply
