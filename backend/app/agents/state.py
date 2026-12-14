"""LangGraph state definitions shared by all nodes."""

from __future__ import annotations

from typing import Literal, TypedDict


class DiscoveredComponent(TypedDict):
    kind: Literal["llm_call", "prompt_template", "rag_pipeline", "tool_schema", "vector_db"]
    framework: str
    file_path: str
    line_start: int
    line_end: int


class StaticIssue(TypedDict):
    rule: str  # e.g. "missing_timeout", "exposed_secret", "prompt_token_bound"
    file_path: str
    line: int
    detail: str


class FindingDraft(TypedDict):
    category: str
    severity: str
    file_path: str
    line_start: int
    line_end: int
    title: str
    root_cause: str
    potential_failure: str
    diff_patch: str
    predicted_impact: dict


class PatchResult(TypedDict):
    finding_id: str
    diff_patch: str
    applied: bool
    lint_ok: bool
    guard_ok: bool
    notes: str


class AgentState(TypedDict, total=False):
    # --- identity / inputs ---
    trace_id: str
    audit_run_id: str
    repo_full_name: str
    installation_id: int
    branch: str
    commit_sha: str
    scan_paths: dict  # {"include": [...], "exclude": [...]}
    mode: Literal["audit", "patch"]  # "patch" only after explicit user confirmation (FR-4.3)
    accepted_finding_ids: list[str]

    # --- stage outputs ---
    workspace_path: str
    components: list[DiscoveredComponent]
    static_issues: list[StaticIssue]
    blocked_reason: str | None  # set when pre-flight must halt (exposed secrets)
    findings: list[FindingDraft]
    patches: list[PatchResult]
    metrics: dict
    errors: list[str]

    # --- budgets (SRS 4.3) ---
    token_budget_remaining: int


class PRIterationState(TypedDict, total=False):
    """State for the review-feedback loop (FR-6)."""

    trace_id: str
    pull_request_id: str
    installation_id: int
    repo_full_name: str
    branch_name: str
    review_comments: list[dict]
    iteration_count: int
    diff_history: list[str]  # hashes, for oscillation detection
    halted: bool
    halt_reason: str | None
