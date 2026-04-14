"""
In-Silico Analysis Router — Read-only endpoints for viewing agent results.
"""

from fastapi import APIRouter
from backend.agents.trial_state import TrialStateManager

router = APIRouter(prefix="/api/insilico", tags=["InSilico"])


@router.get("/results/{trial_id}")
async def get_insilico_results(trial_id: str):
    """Get in-silico analysis results produced by the InSilicoAgent."""
    state = await TrialStateManager.get_state(trial_id)
    outputs = state.get("agent_outputs", {})
    insilico = outputs.get("insilico_agent", {})
    return {
        "trial_id": trial_id,
        "status": "complete" if "insilico_agent" in state.get("completed_agents", []) else "pending",
        "results": insilico,
    }
