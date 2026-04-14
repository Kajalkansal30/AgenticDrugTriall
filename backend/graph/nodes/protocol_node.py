"""
Protocol Analysis Node — wraps ProtocolDesignerAgent for LangGraph.
"""

from backend.graph.state import TrialState
from backend.agents.protocol_designer import ProtocolDesignerAgent
from backend.event_bus import AgenticEvent, EventType


async def protocol_node(state: TrialState) -> TrialState:
    agent = ProtocolDesignerAgent()
    event = AgenticEvent(
        event_type=EventType.PROTOCOL_UPLOADED,
        source_agent="graph",
        trial_id=state.get("trial_id"),
        payload={"protocol_text": state.get("protocol_text", ""), "text": state.get("protocol_text", "")},
    )
    result = await agent.run(event)

    agent_data = result.get("result", {})
    protocol_data = agent_data.get("protocol_data", agent_data.get("result", {}))

    chain = list(state.get("agent_chain", []))
    chain.append("protocol_designer")

    scores = dict(state.get("confidence_scores", {}))
    scores["protocol_designer"] = result.get("confidence", 0)

    return {
        **state,
        "protocol_data": protocol_data,
        "criteria": {
            "inclusion": protocol_data.get("inclusion_criteria", []),
            "exclusion": protocol_data.get("exclusion_criteria", []),
        },
        "current_agent": "protocol_designer",
        "agent_chain": chain,
        "confidence_scores": scores,
        "status": "protocol_analyzed",
    }
