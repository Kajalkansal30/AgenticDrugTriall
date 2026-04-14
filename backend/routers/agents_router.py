from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional

router = APIRouter(prefix="/api/agents", tags=["Agents"])

_orchestrator = None


def set_orchestrator(orch):
    global _orchestrator
    _orchestrator = orch


class AgentTrigger(BaseModel):
    agent_name: str
    payload: dict = {}
    trial_id: Optional[str] = None


@router.get("/status")
async def get_agent_statuses():
    if not _orchestrator:
        return {"agents": [], "error": "Orchestrator not initialized"}
    return {"agents": _orchestrator.get_agent_statuses()}


@router.post("/trigger")
async def trigger_agent(trigger: AgentTrigger):
    if not _orchestrator:
        raise HTTPException(status_code=503, detail="Orchestrator not initialized")
    result = await _orchestrator.trigger_agent(trigger.agent_name, trigger.payload, trigger.trial_id)
    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


@router.get("/pipelines")
async def get_phase_pipelines():
    from backend.agents.trial_state import PHASE_PIPELINES
    return {"pipelines": PHASE_PIPELINES}


@router.get("/catalog")
async def get_agent_catalog():
    if not _orchestrator:
        return {"agents": []}
    agents = [
        {
            **status,
            "type": "continuous" if status["name"] in ("data_quality_agent", "safety_monitor") else "event_driven",
        }
        for status in _orchestrator.get_agent_statuses()
    ]
    agents.insert(1, {
        "name": "deid_agent",
        "description": "HIPAA Safe Harbor de-identification — pseudonymizes patient IDs, generalizes ages, redacts PII before data enters the pipeline",
        "safety_level": "high",
        "output_event": "deid.complete",
        "type": "implicit",
    })
    return {"agents": agents}
