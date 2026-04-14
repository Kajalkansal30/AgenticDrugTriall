"""
Inter-Agent Feedback System — Enables agents to review each other's output
and request re-runs when quality is insufficient.
"""

import logging
from dataclasses import dataclass, field, asdict
from enum import Enum
from typing import Optional

logger = logging.getLogger("agent_feedback")


class FeedbackType(str, Enum):
    QUALITY_LOW = "quality_low"
    MISSING_DATA = "missing_data"
    CONFLICT = "conflict"
    SAFETY_CONCERN = "safety_concern"
    RERUN_REQUESTED = "rerun_requested"
    COMPLIANCE_ISSUE = "compliance_issue"


class Severity(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


@dataclass
class AgentFeedback:
    from_agent: str
    to_agent: str
    trial_id: str
    feedback_type: FeedbackType
    issues: list[str] = field(default_factory=list)
    suggested_fix: str = ""
    severity: Severity = Severity.MEDIUM
    context: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        d = asdict(self)
        d["feedback_type"] = self.feedback_type.value
        d["severity"] = self.severity.value
        return d

    def requires_rerun(self) -> bool:
        return self.severity in (Severity.HIGH, Severity.CRITICAL)


FEEDBACK_MATRIX: dict[str, list[str]] = {
    "governance_agent": ["protocol_designer", "patient_matcher", "analytics_agent"],
    "safety_monitor": ["patient_matcher", "enrollment_agent", "postmarket_agent", "insilico_agent"],
    "data_quality_agent": ["patient_matcher", "enrollment_agent"],
    "regulatory_agent": ["protocol_designer", "tmf_agent", "fda_extractor"],
}


def get_reviewers_for(agent_name: str) -> list[str]:
    """Return list of agents that should review this agent's output."""
    reviewers = []
    for reviewer, reviewed in FEEDBACK_MATRIX.items():
        if agent_name in reviewed:
            reviewers.append(reviewer)
    return reviewers
