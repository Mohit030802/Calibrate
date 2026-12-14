"""Reviewer/Iterator agent for the PR feedback loop (FR-6). STUB."""

import hashlib

from app.agents.state import PRIterationState
from app.core.config import get_settings


def detect_oscillation(diff_history: list[str], new_diff: str) -> bool:
    """True if `new_diff` reproduces any previously produced diff (A -> B -> A)."""
    digest = hashlib.sha256(new_diff.encode()).hexdigest()
    return digest in diff_history


async def pr_iterator_node(state: PRIterationState) -> dict:
    """Parse review comments, regenerate patch, lint, push, reply.

    Enforces the revision ceiling (FR-6.3). TODO(Phase 3): implement conversational patching.
    """
    if state.get("iteration_count", 0) >= get_settings().max_revision_rounds:
        return {"halted": True, "halt_reason": "max revision rounds reached"}
    return {"iteration_count": state.get("iteration_count", 0) + 1}
