"""
Gate Router — determines which role should review an approval gate.
Maps agent outputs + event types to the appropriate human reviewer.
"""

import logging

logger = logging.getLogger("gate_router")

ROLE_ROUTING = {
    "patient_matcher": {
        "default": "CRA",
        "high_risk": "MEDICAL_MONITOR",
    },
    "enrollment_agent": {
        "default": "SITE_COORDINATOR",
        "consent": "PRINCIPAL_INVESTIGATOR",
    },
    "safety_monitor": {
        "default": "MEDICAL_MONITOR",
        "sae": "MEDICAL_MONITOR",
        "urgent": "PRINCIPAL_INVESTIGATOR",
    },
    "data_quality_agent": {
        "default": "DATA_MANAGER",
        "critical": "CRA",
    },
    "regulatory_agent": {
        "default": "REGULATORY_AFFAIRS",
        "submission": "REGULATORY_AFFAIRS",
    },
    "dsmb_agent": {
        "default": "DSMB_CHAIR",
    },
    "protocol_designer": {
        "default": "MEDICAL_WRITER",
        "amendment": "PRINCIPAL_INVESTIGATOR",
    },
    "tmf_agent": {
        "default": "CRA",
    },
    "governance_agent": {
        "default": "COMPLIANCE_OFFICER",
    },
}


def route_to_role(
    agent_name: str,
    gate_type: str = "default",
    severity: str = "normal",
) -> str:
    agent_routes = ROLE_ROUTING.get(agent_name, {})

    if severity == "urgent" and "urgent" in agent_routes:
        return agent_routes["urgent"]
    if severity == "high" and "high_risk" in agent_routes:
        return agent_routes["high_risk"]

    role = agent_routes.get(gate_type, agent_routes.get("default", "CRA"))
    logger.info(f"[ROUTE] {agent_name}/{gate_type} -> {role}")
    return role
