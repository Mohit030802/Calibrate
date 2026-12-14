"""Deterministic pre-flight stage (FR-2.2). Zero LLM calls.

Checks:
  1. Exposed API keys / credentials in scanned code (halts scanning if real secrets found).
  2. Missing explicit timeout / retry parameters on LLM SDK calls (via tree-sitter AST).
  3. Static prompt token-bound estimation (flags oversized inline prompt literals).
"""

from __future__ import annotations

import logging
import re
from pathlib import Path

from app.agents.nodes.discovery import iter_repo_files
from app.agents.state import AgentState, StaticIssue
from app.services.static.treesitter import detect_missing_resilience

logger = logging.getLogger("calibrate.static")

_SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("OpenAI API key", re.compile(r"\bsk-(?:proj-)?[A-Za-z0-9_\-]{24,}\b")),
    ("Anthropic API key", re.compile(r"\bsk-ant-[A-Za-z0-9_\-]{24,}\b")),
    ("Google API key", re.compile(r"\bAIza[0-9A-Za-z_\-]{35}\b")),
    ("GitHub token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36,}\b")),
]
_PLACEHOLDER_HINTS = ("example", "placeholder", "your_", "your-", "dummy", "fake", "test", "xxx", "change-me")

_LARGE_STRING_RE = re.compile(r'("""[\s\S]{8000,}?"""|\'\'\'[\s\S]{8000,}?\'\'\'|`[\s\S]{8000,}?`)')


def _is_likely_placeholder(line: str) -> bool:
    low = line.lower()
    return any(h in low for h in _PLACEHOLDER_HINTS)


async def static_analyzer_node(state: AgentState) -> dict:
    """Run deterministic static checks over the ephemeral clone."""
    ws_str = state.get("workspace_path")
    if not ws_str or not Path(ws_str).exists():
        return {"static_issues": [], "blocked_reason": None}

    root = Path(ws_str)
    files = iter_repo_files(root, state.get("scan_paths"))
    issues: list[StaticIssue] = []
    exposed_files: list[str] = []

    for path in files:
        rel = path.relative_to(root).as_posix()
        try:
            source = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue

        # 1. Secret detection (blocks LLM audit if real secrets are hardcoded in source)
        if not rel.endswith((".example", ".sample", ".md")):
            for lineno, line in enumerate(source.splitlines(), start=1):
                if _is_likely_placeholder(line):
                    continue
                for label, pat in _SECRET_PATTERNS:
                    if pat.search(line):
                        exposed_files.append(f"{rel}:{lineno}")
                        issues.append(
                            StaticIssue(
                                rule="exposed_secret",
                                file_path=rel,
                                line=lineno,
                                detail=f"Possible hardcoded {label} detected; remove and rotate immediately.",
                            )
                        )
                        break

        # 2. Missing timeout / retry parameters on LLM calls
        for hit in detect_missing_resilience(rel, source):
            issues.append(
                StaticIssue(
                    rule="missing_resilience",
                    file_path=hit.file_path,
                    line=hit.line,
                    detail=f"`{hit.call}` is missing explicit {', '.join(hit.missing)} parameter(s).",
                )
            )

        # 3. Static prompt token bound check (>2,000 est. tokens in a single inline literal)
        for m in _LARGE_STRING_RE.finditer(source):
            lineno = source[: m.start()].count("\n") + 1
            est_tokens = len(m.group(0)) // 4
            issues.append(
                StaticIssue(
                    rule="prompt_token_bound",
                    file_path=rel,
                    line=lineno,
                    detail=f"Inline string literal (~{est_tokens} tokens) risks context bloat and high prompt cost.",
                )
            )

    blocked_reason = None
    if exposed_files:
        blocked_reason = (
            f"Hardcoded secret(s) detected in {', '.join(exposed_files[:3])}. "
            "Audit halted before any code was sent to an LLM (FR-2.2)."
        )
        logger.warning("Static pre-flight BLOCKED: %s", blocked_reason)
    else:
        logger.info("Static pre-flight OK issues=%d", len(issues))

    return {"static_issues": issues, "blocked_reason": blocked_reason}
