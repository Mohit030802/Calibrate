"""Semantic Auditor agent (FR-3, FR-7.1) powered by Google Gemini.

Runs after Discovery and Static Guard:
  1. Redacts all code via `core.security.redact_secrets` before any LLM call (SRS 4.1).
  2. Enforces per-file context budgets (SRS 4.3).
  3. Produces structured findings across the 5 SRS domains with unified diffs & impact.
  4. Merges deterministic static issues and computes a 0-100 Pipeline Health Score.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from app.agents.nodes.discovery import iter_repo_files
from app.agents.state import AgentState, FindingDraft
from app.core.config import get_settings
from app.core.security import redact_secrets
from app.models.base import FindingCategory, Severity

logger = logging.getLogger("calibrate.auditor")

_MAX_AUDIT_FILES = 8
_MAX_CHARS_PER_FILE = 12_000

_SEVERITY_PENALTY = {
    Severity.CRITICAL.value: 20,
    Severity.HIGH.value: 12,
    Severity.MEDIUM.value: 6,
    Severity.LOW.value: 2,
}


class _ImpactPayload(BaseModel):
    quality: str = Field(description="Short qualitative impact, e.g. 'Higher JSON adherence'")
    latency_ms: float | None = Field(default=None, description="Estimated latency delta in ms (negative = faster)")
    cost_per_1k: float | None = Field(default=None, description="Estimated cost delta per 1k calls in USD (negative = cheaper)")


class _FindingItem(BaseModel):
    category: Literal[
        "PROMPT_ENGINEERING",
        "CONTEXT_TOKEN_OPTIMIZATION",
        "RAG_RETRIEVAL_INTEGRITY",
        "AGENTIC_ROUTING_TOOL_SCHEMAS",
        "AI_SECURITY_COST_GOVERNANCE",
    ]
    severity: Literal["CRITICAL", "HIGH", "MEDIUM", "LOW"]
    file_path: str
    line_start: int = Field(ge=1)
    line_end: int = Field(ge=1)
    title: str = Field(max_length=160)
    root_cause: str
    potential_failure: str
    diff_patch: str = Field(description="Minimal valid unified diff (`--- a/...`, `+++ b/...`, `@@ ... @@`) fixing the issue")
    predicted_impact: _ImpactPayload


class _AuditLLMResponse(BaseModel):
    findings: list[_FindingItem] = Field(default_factory=list)


_SYSTEM_PROMPT = """\
You are Calibrate's Principal AI Systems Auditor.
Inspect the provided repository source files for real, high-signal LLM, RAG, prompt engineering,
agentic routing/tool-schema, and AI security/cost antipatterns.

Rules:
- Only report genuine issues grounded in the exact code and line numbers shown. Do NOT invent files or lines.
- Return at most 8 highest-impact findings.
- Every finding MUST include a minimal, syntactically valid unified diff (`diff_patch`) that fixes only the issue.
- Never drop unrelated functions or >20% of a file in a diff.
- Categories allowed:
  PROMPT_ENGINEERING, CONTEXT_TOKEN_OPTIMIZATION, RAG_RETRIEVAL_INTEGRITY,
  AGENTIC_ROUTING_TOOL_SCHEMAS, AI_SECURITY_COST_GOVERNANCE.
- Severities allowed: CRITICAL, HIGH, MEDIUM, LOW.
"""


def _compute_health_score(findings: list[FindingDraft]) -> int:
    penalty = sum(_SEVERITY_PENALTY.get(f["severity"], 4) for f in findings)
    return max(10, min(100, 100 - penalty))


def _number_lines(source: str) -> str:
    return "\n".join(f"{i:4d} | {line}" for i, line in enumerate(source.splitlines(), start=1))


def _select_files(root: Path, state: AgentState) -> list[str]:
    ai_files: list[str] = list((state.get("metrics") or {}).get("ai_files") or [])
    if ai_files:
        return ai_files[:_MAX_AUDIT_FILES]
    # Fallback: if no direct SDK imports were found (e.g. raw HTTP calls to LLM APIs),
    # inspect up to 5 repo code files so the auditor can still evaluate them.
    all_files = iter_repo_files(root, state.get("scan_paths"))
    return [p.relative_to(root).as_posix() for p in all_files[:5]]


def _static_to_findings(state: AgentState) -> list[FindingDraft]:
    out: list[FindingDraft] = []
    for issue in state.get("static_issues") or []:
        if issue["rule"] == "missing_resilience":
            out.append(
                FindingDraft(
                    category=FindingCategory.AI_SECURITY_COST_GOVERNANCE.value,
                    severity=Severity.MEDIUM.value,
                    file_path=issue["file_path"],
                    line_start=issue["line"],
                    line_end=issue["line"],
                    title="LLM call missing explicit timeout / retry guardrails",
                    root_cause=issue["detail"],
                    potential_failure="Hanging provider requests can exhaust worker threads or fail transiently without backoff.",
                    diff_patch="",
                    predicted_impact={"quality": "Higher reliability under provider latency spikes", "latency_ms": 0.0},
                )
            )
        elif issue["rule"] == "prompt_token_bound":
            out.append(
                FindingDraft(
                    category=FindingCategory.CONTEXT_TOKEN_OPTIMIZATION.value,
                    severity=Severity.MEDIUM.value,
                    file_path=issue["file_path"],
                    line_start=issue["line"],
                    line_end=issue["line"],
                    title="Oversized inline prompt literal detected",
                    root_cause=issue["detail"],
                    potential_failure="High per-request token cost and increased risk of context window truncation.",
                    diff_patch="",
                    predicted_impact={"quality": "Cleaner prompt maintenance", "cost_per_1k": -0.5},
                )
            )
    return out


async def auditor_node(state: AgentState) -> dict:
    """Run Gemini semantic audit over discovered AI files and merge deterministic findings."""
    ws_str = state.get("workspace_path")
    metrics = dict(state.get("metrics") or {})
    findings: list[FindingDraft] = []

    if not ws_str or not Path(ws_str).exists():
        metrics["antipattern_count"] = 0
        metrics["health_score"] = 100
        return {"findings": [], "metrics": metrics}

    root = Path(ws_str)
    target_files = _select_files(root, state)
    settings = get_settings()
    api_key = settings.google_api_key.get_secret_value()

    if target_files and api_key:
        sections: list[str] = []
        for rel in target_files:
            path = root / rel
            if not path.is_file():
                continue
            raw = path.read_text(encoding="utf-8", errors="replace")[:_MAX_CHARS_PER_FILE]
            safe = redact_secrets(raw)
            sections.append(f"### FILE: {rel}\n```\n{_number_lines(safe)}\n```")

        static_summary = "\n".join(
            f"- [{i['rule']}] {i['file_path']}:{i['line']} — {i['detail']}"
            for i in (state.get("static_issues") or [])[:20]
        )
        user_prompt = (
            f"Repository: {state.get('repo_full_name', 'unknown')}\n"
            f"Detected frameworks: {', '.join(metrics.get('frameworks') or ['unknown'])}\n"
            f"Deterministic pre-flight issues:\n{static_summary or 'None'}\n\n"
            f"Source files to audit:\n\n" + "\n\n".join(sections)
        )

        try:
            from langchain_google_genai import ChatGoogleGenerativeAI

            llm = ChatGoogleGenerativeAI(
                model=settings.gemini_fast_model,
                google_api_key=api_key,
                timeout=90,
                max_retries=2,
            )
            structured = llm.with_structured_output(_AuditLLMResponse)
            resp: _AuditLLMResponse = await structured.ainvoke(
                [("system", _SYSTEM_PROMPT), ("human", user_prompt)]
            )
            for item in resp.findings:
                findings.append(
                    FindingDraft(
                        category=item.category,
                        severity=item.severity,
                        file_path=item.file_path,
                        line_start=item.line_start,
                        line_end=max(item.line_start, item.line_end),
                        title=item.title,
                        root_cause=item.root_cause,
                        potential_failure=item.potential_failure,
                        diff_patch=item.diff_patch,
                        predicted_impact=item.predicted_impact.model_dump(exclude_none=True),
                    )
                )
            logger.info("Gemini auditor returned %d findings for %s", len(findings), state.get("repo_full_name"))
        except Exception as exc:  # noqa: BLE001
            logger.exception("Gemini audit failed; falling back to deterministic findings: %s", exc)
            metrics["auditor_warning"] = f"LLM audit unavailable ({type(exc).__name__}); showing static checks only"
    elif not api_key:
        logger.warning("GOOGLE_API_KEY not set; skipping semantic audit and using static findings only")
        metrics["auditor_warning"] = "GOOGLE_API_KEY not configured; showing deterministic static checks only"

    # Merge static issues not already covered by an LLM finding on the same file+line
    covered = {(f["file_path"], f["line_start"]) for f in findings}
    for sf in _static_to_findings(state):
        if (sf["file_path"], sf["line_start"]) not in covered:
            findings.append(sf)

    health_score = _compute_health_score(findings)
    metrics.update(
        {
            "antipattern_count": len(findings),
            "health_score": health_score,
            "audited_files": target_files,
        }
    )
    return {"findings": findings, "metrics": metrics}
