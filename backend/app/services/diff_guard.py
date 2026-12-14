"""Deterministic code-loss circuit breaker (SRS 4.2, FR-5.2).

STUB: line-count check is real; top-level definition detection is a Phase 2 TODO
(use tree-sitter via app.services.static.treesitter).
"""

from __future__ import annotations

from dataclasses import dataclass, field

from app.core.config import get_settings


@dataclass(slots=True)
class DiffGuardResult:
    ok: bool
    reasons: list[str] = field(default_factory=list)
    loss_ratio: float = 0.0


def line_loss_ratio(before: str, after: str) -> float:
    before_n = len(before.splitlines())
    after_n = len(after.splitlines())
    if before_n == 0:
        return 0.0
    return max(0.0, (before_n - after_n) / before_n)


def check_code_loss(
    before: str,
    after: str,
    *,
    max_loss_ratio: float | None = None,
    allow_definition_removal: bool = False,
) -> DiffGuardResult:
    """Reject patches dropping >20% of lines or top-level defs without instruction."""
    limit = get_settings().max_code_loss_ratio if max_loss_ratio is None else max_loss_ratio
    ratio = line_loss_ratio(before, after)
    reasons: list[str] = []
    if ratio > limit:
        reasons.append(f"line count dropped {ratio:.0%} (limit {limit:.0%})")
    # TODO(Phase 2): compare top-level function/class definitions via tree-sitter.
    _ = allow_definition_removal
    return DiffGuardResult(ok=not reasons, reasons=reasons, loss_ratio=ratio)
