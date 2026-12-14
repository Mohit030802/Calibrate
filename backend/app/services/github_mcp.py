"""GitHub MCP client wrapper with a strict safety guardrail.

Guardrails (SRS 2.2 / 4.1), enforced BEFORE any network call:
  1. Explicit tool allowlist. Anything not listed is denied (default-deny).
  2. `merge_pull_request` and branch/ref deletion are permanently denied.
  3. Every write that targets a branch must target `calibrate/opt-*`.
     This means agents can never push directly to default/protected branches.

The MCP server (github/github-mcp-server, Streamable HTTP) is authenticated per
request with the customer's GitHub App installation token.
"""

from __future__ import annotations

import logging
from collections.abc import Mapping
from typing import Any, Protocol

from app.core.config import get_settings
from app.services.github_auth import get_installation_token

logger = logging.getLogger(__name__)

# Tool names follow the official github-mcp-server naming. Verify against the
# server version you deploy (`tools/list`).
READ_TOOLS: frozenset[str] = frozenset(
    {
        "get_file_contents",
        "list_branches",
        "list_commits",
        "get_commit",
        "search_code",
        "get_pull_request",
        "get_pull_request_files",
        "get_pull_request_comments",
        "get_pull_request_reviews",
        "list_pull_requests",
        "get_issue",
        "get_issue_comments",
        "list_workflow_runs",
        "get_job_logs",
    }
)

# Write tools -> argument name(s) that carry the target branch.
WRITE_TOOLS: dict[str, tuple[str, ...]] = {
    "create_branch": ("branch",),
    "push_files": ("branch",),
    "create_or_update_file": ("branch",),
    "create_pull_request": ("head",),  # head must be a calibrate branch
    "add_issue_comment": (),  # PR conversation comments; no branch target
    "add_pull_request_review_comment": (),
    "reply_to_pull_request_comment": (),
}

ALLOWED_TOOLS: frozenset[str] = READ_TOOLS | frozenset(WRITE_TOOLS)

# Explicit deny-list (defence in depth; also covered by default-deny).
DENIED_TOOLS: frozenset[str] = frozenset(
    {
        "merge_pull_request",
        "delete_branch",
        "delete_ref",
        "delete_file",
        "update_pull_request_branch",
    }
)

# Write tools where the branch is mandatory (missing arg => deny).
_BRANCH_REQUIRED: frozenset[str] = frozenset(
    {"create_branch", "push_files", "create_or_update_file", "create_pull_request"}
)


class GuardrailViolation(Exception):
    """Raised when a tool call violates the MCP safety policy."""


class McpTransport(Protocol):
    """Minimal transport interface so the wrapper is mockable in tests."""

    async def call_tool(
        self, name: str, arguments: Mapping[str, Any], *, headers: Mapping[str, str]
    ) -> Any: ...


def validate_tool_call(name: str, arguments: Mapping[str, Any], branch_prefix: str) -> None:
    """Pure policy check. Raises GuardrailViolation if the call is not permitted."""
    if name in DENIED_TOOLS:
        raise GuardrailViolation(f"Tool '{name}' is permanently blocked")
    if name not in ALLOWED_TOOLS:
        raise GuardrailViolation(f"Tool '{name}' is not in the allowlist")

    for arg in WRITE_TOOLS.get(name, ()):
        value = arguments.get(arg)
        if value is None:
            if name in _BRANCH_REQUIRED:
                raise GuardrailViolation(f"'{name}' requires '{arg}' to target a {branch_prefix}* branch")
            continue
        if not isinstance(value, str) or not value.startswith(branch_prefix):
            raise GuardrailViolation(
                f"'{name}' blocked: branch '{value}' does not start with '{branch_prefix}'"
            )
        # A `head` may be `owner:branch` for forks; reject to stay in-repo.
        if ":" in value or ".." in value:
            raise GuardrailViolation(f"'{name}' blocked: suspicious ref '{value}'")


class StreamableHttpTransport:
    """Real transport using the official `mcp` Python client (Streamable HTTP).

    TODO(Phase 1): reuse sessions across calls and handle reconnects/timeouts.
    """

    def __init__(self, url: str) -> None:
        self._url = url

    async def call_tool(
        self, name: str, arguments: Mapping[str, Any], *, headers: Mapping[str, str]
    ) -> Any:
        from mcp import ClientSession
        from mcp.client.streamable_http import streamablehttp_client

        async with streamablehttp_client(self._url, headers=dict(headers)) as (read, write, _):
            async with ClientSession(read, write) as session:
                await session.initialize()
                return await session.call_tool(name, dict(arguments))


class GitHubMCPClient:
    """Guarded façade over the GitHub MCP server. All agent GitHub I/O goes through here."""

    def __init__(self, transport: McpTransport | None = None, branch_prefix: str | None = None) -> None:
        settings = get_settings()
        self._transport = transport or StreamableHttpTransport(settings.github_mcp_url)
        self._branch_prefix = branch_prefix or settings.branch_prefix

    async def call_tool(self, installation_id: int, name: str, arguments: Mapping[str, Any]) -> Any:
        try:
            validate_tool_call(name, arguments, self._branch_prefix)
        except GuardrailViolation:
            logger.warning("MCP guardrail denied tool=%s installation=%s", name, installation_id)
            raise
        token = await get_installation_token(installation_id)
        headers = {"Authorization": f"Bearer {token}"}  # per-request token injection
        return await self._transport.call_tool(name, arguments, headers=headers)

    # --- Typed convenience helpers (stubs; fleshed out in Phase 2) ---
    async def create_branch(self, installation_id: int, owner: str, repo: str, branch: str, from_branch: str) -> Any:
        return await self.call_tool(
            installation_id,
            "create_branch",
            {"owner": owner, "repo": repo, "branch": branch, "from_branch": from_branch},
        )

    async def open_pull_request(
        self, installation_id: int, owner: str, repo: str, head: str, base: str, title: str, body: str
    ) -> Any:
        return await self.call_tool(
            installation_id,
            "create_pull_request",
            {"owner": owner, "repo": repo, "head": head, "base": base, "title": title, "body": body},
        )
