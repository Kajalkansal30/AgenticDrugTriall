"""
Confidence Scorer — calibrates confidence from LLM output + rule checks.
Combines multiple signals into a unified confidence score.
"""

import re
import logging
from typing import Optional

logger = logging.getLogger("confidence_scorer")


def extract_llm_confidence(llm_response: str) -> float:
    patterns = [
        r"confidence[:\s]+(\d+(?:\.\d+)?)\s*%",
        r"confidence[:\s]+(\d+(?:\.\d+)?)",
        r"(\d+(?:\.\d+)?)\s*%\s*confiden",
        r"\"confidence\"[:\s]+(\d+(?:\.\d+)?)",
    ]
    for pattern in patterns:
        match = re.search(pattern, llm_response, re.IGNORECASE)
        if match:
            val = float(match.group(1))
            return val / 100.0 if val > 1.0 else val
    return 0.7  # default moderate confidence if LLM doesn't state one


def score_criteria_match(met: int, total: int, exclusions: int = 0) -> float:
    if total == 0:
        return 0.0
    base = met / total
    penalty = exclusions * 0.15
    return max(0.0, min(1.0, base - penalty))


def combine_scores(
    llm_confidence: float,
    rule_score: Optional[float] = None,
    historical_accuracy: Optional[float] = None,
    weights: Optional[dict] = None,
) -> float:
    w = weights or {"llm": 0.5, "rules": 0.3, "history": 0.2}
    total_weight = 0.0
    weighted_sum = 0.0

    weighted_sum += llm_confidence * w["llm"]
    total_weight += w["llm"]

    if rule_score is not None:
        weighted_sum += rule_score * w["rules"]
        total_weight += w["rules"]

    if historical_accuracy is not None:
        weighted_sum += historical_accuracy * w["history"]
        total_weight += w["history"]

    return round(weighted_sum / total_weight, 3) if total_weight > 0 else 0.5
