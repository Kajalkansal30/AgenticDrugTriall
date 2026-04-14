"""
Safety Monitoring Node — wraps SafetyMonitorAgent for LangGraph.
"""

from backend.graph.state import TrialState
from backend.agents.safety_monitor import SafetyMonitorAgent
from backend.event_bus import AgenticEvent


async def safety_node(state: TrialState) -> TrialState:
    agent = SafetyMonitorAgent()
    event = AgenticEvent(
        event_type="safety.check",
        source_agent="graph",
        trial_id=state.get("trial_id"),
        payload={"safety_data": {"labs": [], "vitals": [], "adverse_events": []}},
    )
    result = await agent.run(event)
    agent_data = result.get("result", {})

    chain = list(state.get("agent_chain", []))
    chain.append("safety_monitor")
    scores = dict(state.get("confidence_scores", {}))
    scores["safety_monitor"] = result.get("confidence", 0)

    return {
        **state,
        "safety_signals": agent_data.get("signals", []),
        "safety_status": agent_data.get("safety_status", "clear"),
        "current_agent": "safety_monitor",
        "agent_chain": chain,
        "confidence_scores": scores,
    }
