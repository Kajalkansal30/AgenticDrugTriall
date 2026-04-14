"""
Supervisor Node — Routes the LangGraph DAG based on current state.
Determines which agent runs next in the pipeline.
"""

import logging
from backend.graph.state import TrialState

logger = logging.getLogger("supervisor_node")

PHASE_PIPELINE = {
    "PHASE_I": ["protocol_designer", "site_selector", "patient_matcher", "enrollment", "safety_monitor", "data_quality", "dsmb", "analytics"],
    "PHASE_II": ["protocol_designer", "site_selector", "patient_matcher", "enrollment", "data_quality", "safety_monitor", "dsmb", "regulatory", "analytics"],
    "PHASE_III": ["protocol_designer", "site_selector", "patient_matcher", "enrollment", "data_quality", "safety_monitor", "dsmb", "regulatory", "tmf", "analytics"],
    "PHASE_IV": ["postmarket", "safety_monitor", "analytics", "regulatory"],
}


def supervisor_route(state: TrialState) -> str:
    if state.get("pending_gate") and not state.get("gate_resolved"):
        return "human_review"

    if state.get("errors"):
        return "end"

    chain = state.get("agent_chain", [])
    phase = state.get("phase", "PHASE_II")
    pipeline = PHASE_PIPELINE.get(phase, PHASE_PIPELINE["PHASE_II"])

    if not chain:
        return pipeline[0] if pipeline else "end"

    last = chain[-1]
    try:
        idx = pipeline.index(last)
        if idx + 1 < len(pipeline):
            return pipeline[idx + 1]
    except ValueError:
        pass

    return "end"
