"""
LangGraph shared state definitions for the multi-agent trial workflow.
"""

from typing import Optional, Any
from typing_extensions import TypedDict


class TrialState(TypedDict, total=False):
    trial_id: str
    phase: str
    status: str

    # Protocol data
    protocol_text: str
    protocol_data: dict
    criteria: dict

    # Site selection
    ranked_sites: list[dict]

    # Patient screening
    screened_patients: list[dict]
    approved_patients: list[dict]
    screening_summary: dict

    # Enrollment
    enrollment_packets: list[dict]

    # Safety
    safety_signals: list[dict]
    safety_status: str

    # Data quality
    data_queries: list[dict]

    # Agent tracking
    current_agent: str
    agent_chain: list[str]
    agent_results: dict

    # Gate tracking
    pending_gate: Optional[dict]
    gate_resolved: bool

    # Metadata
    messages: list[dict]
    errors: list[str]
    confidence_scores: dict
