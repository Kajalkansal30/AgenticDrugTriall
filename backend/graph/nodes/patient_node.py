"""
Patient Screening Node — wraps PatientMatcherAgent for LangGraph.
May route to human_review if confidence is below auto-execute threshold.
"""

from backend.graph.state import TrialState
from backend.agents.patient_matcher import PatientMatcherAgent
from backend.event_bus import AgenticEvent, EventType


async def patient_node(state: TrialState) -> TrialState:
    agent = PatientMatcherAgent()
    event = AgenticEvent(
        event_type=EventType.SITES_RANKED,
        source_agent="graph",
        trial_id=state.get("trial_id"),
        payload={
            "criteria": state.get("criteria", {}),
            "patients": state.get("screened_patients", []),
            "sites": state.get("ranked_sites", []),
        },
    )
    result = await agent.run(event)
    agent_data = result.get("result", {})
    decision = result.get("decision", {})

    chain = list(state.get("agent_chain", []))
    chain.append("patient_matcher")
    scores = dict(state.get("confidence_scores", {}))
    scores["patient_matcher"] = result.get("confidence", 0)

    update = {
        **state,
        "screened_patients": agent_data.get("screened_patients", []),
        "screening_summary": agent_data.get("summary", {}),
        "current_agent": "patient_matcher",
        "agent_chain": chain,
        "confidence_scores": scores,
    }

    if decision.get("action") in ("recommend", "escalate"):
        update["pending_gate"] = {
            "agent": "patient_matcher",
            "gate_id": agent_data.get("gate_id"),
            "role": agent_data.get("awaiting_role", "CRA"),
        }
        update["gate_resolved"] = False

    return update
