"""
Trial Graph — Full multi-agent LangGraph DAG.
Supervisor routes, conditional edges to human_review, state checkpointing.
"""

import logging
from langgraph.graph import StateGraph, END

from backend.graph.state import TrialState
from backend.graph.nodes.supervisor import supervisor_route
from backend.graph.nodes.protocol_node import protocol_node
from backend.graph.nodes.site_node import site_node
from backend.graph.nodes.patient_node import patient_node
from backend.graph.nodes.safety_node import safety_node
from backend.graph.nodes.human_review_node import human_review_node

logger = logging.getLogger("trial_graph")


def build_trial_graph() -> StateGraph:
    graph = StateGraph(TrialState)

    graph.add_node("protocol_designer", protocol_node)
    graph.add_node("site_selector", site_node)
    graph.add_node("patient_matcher", patient_node)
    graph.add_node("safety_monitor", safety_node)
    graph.add_node("human_review", human_review_node)

    graph.set_entry_point("protocol_designer")

    graph.add_edge("protocol_designer", "site_selector")
    graph.add_edge("site_selector", "patient_matcher")

    graph.add_conditional_edges(
        "patient_matcher",
        lambda state: "human_review" if state.get("pending_gate") and not state.get("gate_resolved") else "safety_monitor",
        {
            "human_review": "human_review",
            "safety_monitor": "safety_monitor",
        },
    )

    graph.add_edge("human_review", END)
    graph.add_edge("safety_monitor", END)

    return graph


def get_compiled_graph():
    graph = build_trial_graph()
    return graph.compile()


async def run_trial_pipeline(trial_id: str, protocol_text: str, phase: str = "PHASE_II") -> dict:
    compiled = get_compiled_graph()
    initial_state: TrialState = {
        "trial_id": trial_id,
        "phase": phase,
        "status": "started",
        "protocol_text": protocol_text,
        "agent_chain": [],
        "confidence_scores": {},
        "errors": [],
        "messages": [],
    }

    logger.info(f"[GRAPH] Starting trial pipeline for {trial_id}")
    result = await compiled.ainvoke(initial_state)
    logger.info(f"[GRAPH] Pipeline complete. Chain: {result.get('agent_chain', [])}")
    return result
