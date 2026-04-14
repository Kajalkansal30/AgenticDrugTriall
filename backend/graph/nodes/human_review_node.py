"""
Human Review Node — Conditional gate node in LangGraph.
Pauses the pipeline until a human approves or rejects.
"""

import logging
from backend.graph.state import TrialState

logger = logging.getLogger("human_review_node")


async def human_review_node(state: TrialState) -> TrialState:
    gate = state.get("pending_gate", {})
    logger.info(f"[GATE NODE] Pipeline paused — awaiting {gate.get('role', 'reviewer')} approval")

    return {
        **state,
        "status": "awaiting_approval",
        "current_agent": "human_review",
    }
