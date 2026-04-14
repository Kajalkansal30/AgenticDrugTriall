"""
Conflict Resolver — handles disagreements between agents.
Uses weighted voting + priority rules + escalation to human.
"""

import logging
from typing import Optional

logger = logging.getLogger("conflict_resolver")

AGENT_PRIORITY = {
    "safety_monitor": 10,
    "dsmb_agent": 9,
    "governance_agent": 8,
    "data_quality_agent": 7,
    "regulatory_agent": 6,
    "patient_matcher": 5,
    "protocol_designer": 5,
    "site_selector": 4,
    "enrollment_agent": 4,
    "tmf_agent": 3,
    "analytics_agent": 3,
    "postmarket_agent": 3,
}


def resolve_conflict(
    opinions: list[dict],
    escalation_threshold: float = 0.15,
) -> dict:
    """
    opinions: list of {agent_name, decision, confidence, reasoning}
    Returns: {resolved_decision, method, details}
    """
    if not opinions:
        return {"resolved_decision": "defer", "method": "no_opinions", "details": {}}

    if len(opinions) == 1:
        return {
            "resolved_decision": opinions[0]["decision"],
            "method": "single_agent",
            "details": opinions[0],
        }

    weighted_votes: dict[str, float] = {}
    for op in opinions:
        priority = AGENT_PRIORITY.get(op["agent_name"], 1)
        weight = op["confidence"] * priority
        decision = op["decision"]
        weighted_votes[decision] = weighted_votes.get(decision, 0) + weight

    sorted_votes = sorted(weighted_votes.items(), key=lambda x: x[1], reverse=True)
    top_decision, top_score = sorted_votes[0]

    if len(sorted_votes) > 1:
        runner_up_score = sorted_votes[1][1]
        margin = (top_score - runner_up_score) / max(top_score, 0.001)
        if margin < escalation_threshold:
            return {
                "resolved_decision": "escalate",
                "method": "narrow_margin",
                "details": {
                    "votes": weighted_votes,
                    "margin": round(margin, 3),
                    "opinions": opinions,
                },
            }

    return {
        "resolved_decision": top_decision,
        "method": "weighted_vote",
        "details": {
            "votes": weighted_votes,
            "winning_score": round(top_score, 3),
        },
    }
