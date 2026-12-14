"""Compiled LangGraph workflow: Discovery -> StaticCheck -> Auditor -> Patcher -> Validator."""

from __future__ import annotations

from langgraph.graph import END, START, StateGraph

from app.agents.nodes import (
    auditor_node,
    discovery_node,
    patcher_node,
    static_analyzer_node,
    validator_node,
)
from app.agents.state import AgentState


def _after_static_check(state: AgentState) -> str:
    # Exposed secrets block scanning entirely (FR-2.2).
    return "halt" if state.get("blocked_reason") else "continue"


def _after_auditor(state: AgentState) -> str:
    # Patching requires explicit user confirmation (FR-4.3): audit-only runs end here.
    return "patch" if state.get("mode") == "patch" else "done"


def build_graph() -> StateGraph:
    g = StateGraph(AgentState)
    g.add_node("discovery", discovery_node)
    g.add_node("static_check", static_analyzer_node)
    g.add_node("auditor", auditor_node)
    g.add_node("patcher", patcher_node)
    g.add_node("validator", validator_node)

    g.add_edge(START, "discovery")
    g.add_edge("discovery", "static_check")
    g.add_conditional_edges("static_check", _after_static_check, {"continue": "auditor", "halt": END})
    g.add_conditional_edges("auditor", _after_auditor, {"patch": "patcher", "done": END})
    g.add_edge("patcher", "validator")
    g.add_edge("validator", END)
    return g


def compile_graph(checkpointer=None):
    """Return the compiled workflow. Pass a checkpointer for resumable runs."""
    return build_graph().compile(checkpointer=checkpointer)
