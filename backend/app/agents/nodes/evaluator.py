"""Validator + Impact Evaluator nodes. STUBS."""

from app.agents.state import AgentState


async def validator_node(state: AgentState) -> dict:
    """Deterministic verification: git apply, ruff/eslint, diff_guard (SRS 4.2).

    TODO(Phase 2): use services.sandbox + services.diff_guard; reject on failure.
    """
    return {"patches": state.get("patches", [])}


async def impact_evaluator_node(state: AgentState) -> dict:
    """Compare baseline vs. post-merge metrics (FR-7). TODO(Phase 3)."""
    return {"metrics": state.get("metrics", {})}
