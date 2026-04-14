"""
Site Selection Node — wraps SiteSelectorAgent for LangGraph.
"""

from backend.graph.state import TrialState
from backend.agents.site_selector import SiteSelectorAgent
from backend.event_bus import AgenticEvent, EventType


async def site_node(state: TrialState) -> TrialState:
    agent = SiteSelectorAgent()
    event = AgenticEvent(
        event_type=EventType.PROTOCOL_ANALYZED,
        source_agent="graph",
        trial_id=state.get("trial_id"),
        payload={"protocol_data": state.get("protocol_data", {})},
    )
    result = await agent.run(event)

    agent_data = result.get("result", {})
    sites = agent_data.get("sites", agent_data.get("result", {}).get("sites", []))

    chain = list(state.get("agent_chain", []))
    chain.append("site_selector")

    scores = dict(state.get("confidence_scores", {}))
    scores["site_selector"] = result.get("confidence", 0)

    return {
        **state,
        "ranked_sites": sites,
        "current_agent": "site_selector",
        "agent_chain": chain,
        "confidence_scores": scores,
    }
