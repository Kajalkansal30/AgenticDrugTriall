"""
Recruitment Router — Read-only endpoints for viewing agent recruitment outputs.
"""

from fastapi import APIRouter
from backend.agents.trial_state import TrialStateManager

router = APIRouter(prefix="/api/recruitment", tags=["Recruitment"])


@router.get("/results/{trial_id}")
async def get_recruitment_results(trial_id: str):
    """Get recruitment materials produced by the RecruitmentAgent."""
    state = await TrialStateManager.get_state(trial_id)
    outputs = state.get("agent_outputs", {})
    recruitment = outputs.get("recruitment_agent", {})
    return {
        "trial_id": trial_id,
        "status": "complete" if "recruitment_agent" in state.get("completed_agents", []) else "pending",
        "results": recruitment,
    }
