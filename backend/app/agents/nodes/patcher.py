"""Patcher agent (FR-5). STUB."""

from app.agents.state import AgentState


async def patcher_node(state: AgentState) -> dict:
    """Generate minimal unified diffs for user-ACCEPTED findings only.

    Runs only when state['mode'] == 'patch' (explicit confirmation, FR-4.3).
    TODO(Phase 2): reasoning-tier model; branch name `calibrate/opt-<run-id>-<slug>`.
    """
    return {"patches": []}
