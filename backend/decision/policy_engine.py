"""
Decision Policy Engine — maps (safety_level x confidence) to actions.
Actions: auto_execute, recommend, escalate, defer

Decision matrix (no hardcoded event lists):

                    confidence >= 0.95    confidence >= 0.75    confidence < 0.75
safety = low        auto_execute          auto_execute          recommend
safety = medium     auto_execute          recommend             recommend
safety = high       recommend             recommend             escalate
safety = critical   escalate              escalate              escalate

Layered overrides (applied before the matrix):
  - rerun >= 2 or (rerun >= 1 + past failure) --> always escalate
  - hard exclusion --> always auto_execute
"""

import logging
from typing import Optional

from backend.config import CONFIDENCE_AUTO_EXECUTE, CONFIDENCE_RECOMMEND, CONFIDENCE_DEFER

logger = logging.getLogger("policy_engine")

ROLE_MAP = {
    "patients.matched": "CRA",
    "enrollment.initiated": "SITE_COORDINATOR",
    "safety.signal": "MEDICAL_MONITOR",
    "regulatory.prepared": "REGULATORY_AFFAIRS",
    "dsmb.interim": "DSMB_CHAIR",
    "protocol.analyzed": "MEDICAL_WRITER",
    "data.anomaly": "MEDICAL_MONITOR",
    "governance.checked": "COMPLIANCE_OFFICER",
    "postmarket.reviewed": "MEDICAL_MONITOR",
}


def _matrix_action(safety_level: str, confidence: float) -> str:
    """Pure safety_level x confidence decision matrix."""
    if safety_level == "critical":
        return "escalate"
    if safety_level == "high":
        if confidence >= CONFIDENCE_AUTO_EXECUTE:
            return "recommend"
        if confidence >= CONFIDENCE_RECOMMEND:
            return "recommend"
        return "escalate"
    if safety_level == "medium":
        if confidence >= CONFIDENCE_AUTO_EXECUTE:
            return "auto_execute"
        return "recommend"
    # low
    if confidence >= CONFIDENCE_RECOMMEND:
        return "auto_execute"
    return "recommend"


def decide_action(
    confidence: float,
    event_type: str,
    safety_level: str = "medium",
    has_hard_exclusion: bool = False,
    rerun_count: int = 0,
    past_failure: bool = False,
) -> dict:
    if rerun_count > 0:
        logger.info(
            f"[POLICY] Rerun #{rerun_count} for {event_type}, "
            f"confidence={confidence:.2f}, safety={safety_level}, past_failure={past_failure}"
        )

    if has_hard_exclusion:
        return {
            "action": "auto_execute",
            "reason": "Hard exclusion criterion triggered — auto-reject",
            "required_role": None,
            "priority": "normal",
            "rerun_count": rerun_count,
        }

    if rerun_count >= 2 or (rerun_count >= 1 and past_failure):
        return {
            "action": "escalate",
            "reason": (
                f"Agent has been rerun {rerun_count} time(s) "
                f"{'with prior failure' if past_failure else ''} — "
                f"escalating to human (confidence: {confidence:.2f})"
            ),
            "required_role": ROLE_MAP.get(event_type, "CRA"),
            "priority": "high",
            "rerun_count": rerun_count,
        }

    action = _matrix_action(safety_level, confidence)

    if action == "auto_execute":
        return {
            "action": "auto_execute",
            "reason": f"Confidence {confidence:.2f} with safety={safety_level} — auto-executing",
            "required_role": None,
            "priority": "normal",
            "rerun_count": rerun_count,
        }

    if action == "escalate":
        priority = "urgent" if safety_level == "critical" else "high"
        return {
            "action": "escalate",
            "reason": f"Safety={safety_level}, confidence={confidence:.2f} — requires immediate human review",
            "required_role": ROLE_MAP.get(event_type, "MEDICAL_MONITOR"),
            "priority": priority,
            "rerun_count": rerun_count,
        }

    if confidence < CONFIDENCE_DEFER:
        return {
            "action": "defer",
            "reason": f"Very low confidence ({confidence:.2f}) — agent cannot determine action",
            "required_role": None,
            "priority": "low",
            "rerun_count": rerun_count,
        }

    return {
        "action": "recommend",
        "reason": f"Safety={safety_level}, confidence={confidence:.2f} — recommend to human",
        "required_role": ROLE_MAP.get(event_type, "CRA"),
        "priority": "high" if confidence < CONFIDENCE_RECOMMEND else "normal",
        "rerun_count": rerun_count,
    }
