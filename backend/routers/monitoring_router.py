"""
Monitoring Router — Read-only endpoints for enrollment and monitoring data.
"""

from fastapi import APIRouter
from backend.agents.trial_state import TrialStateManager, PHASE_PIPELINES
from backend.db_models import ApprovalGate, ClinicalTrial, SessionLocal

router = APIRouter(prefix="/api/monitoring", tags=["Monitoring"])


@router.get("/enrollment/{trial_id}")
async def get_enrollment_metrics(trial_id: str):
    """Get enrollment metrics for a trial from agent state."""
    state = await TrialStateManager.get_state(trial_id)
    outputs = state.get("agent_outputs", {})
    enrollment = outputs.get("enrollment_agent", {})
    patient_matcher = outputs.get("patient_matcher", {})
    return {
        "trial_id": trial_id,
        "enrollment": enrollment,
        "screening": patient_matcher,
        "pipeline_status": state.get("status", "unknown"),
        "completed_agents": state.get("completed_agents", []),
        "running_agents": state.get("running_agents", []),
    }


@router.get("/overview")
async def monitoring_overview():
    """Get overview of all trial monitoring data."""
    states = await TrialStateManager.get_all_trial_states()
    db = SessionLocal()
    try:
        trials = db.query(ClinicalTrial).all()
        trial_map = {t.trial_id: t for t in trials}

        all_gates = db.query(ApprovalGate).all()
        gates_by_trial = {}
        for g in all_gates:
            numeric_id = g.trial_id
            if numeric_id not in gates_by_trial:
                gates_by_trial[numeric_id] = {"approved": 0, "rejected": 0, "pending": 0, "total": 0}
            gates_by_trial[numeric_id][g.status] = gates_by_trial[numeric_id].get(g.status, 0) + 1
            gates_by_trial[numeric_id]["total"] += 1

        overview = []
        for state in states:
            tid = state.get("trial_id", "")
            trial = trial_map.get(tid)
            if not trial:
                trial_map_by_id = {str(t.id): t for t in trials}
                trial = trial_map_by_id.get(tid)
            phase = state.get("phase", "PHASE_I")
            pipeline = PHASE_PIPELINES.get(phase, PHASE_PIPELINES["PHASE_I"])
            total_agents = len(set(a for step in pipeline for a in step))
            numeric_id = trial.id if trial else None
            gate_stats = gates_by_trial.get(numeric_id, {})
            rerun_counts = state.get("rerun_counts", {})
            overview.append({
                "trial_id": tid,
                "trial_name": trial.protocol_title if trial else tid,
                "phase": phase,
                "status": state.get("status", "unknown"),
                "created_by": trial.created_by if trial else None,
                "completed_agents": len(state.get("completed_agents", [])),
                "total_agents_in_pipeline": total_agents,
                "running_agents": state.get("running_agents", []),
                "failed_agents": list(state.get("failed_agents", {}).keys()),
                "pending_gates": gate_stats.get("pending", 0),
                "approved_gates": gate_stats.get("approved", 0),
                "rejected_gates": gate_stats.get("rejected", 0),
                "total_gates": gate_stats.get("total", 0),
                "feedback_count": len(state.get("feedback_log", [])),
                "rerun_counts": rerun_counts,
                "total_reruns": sum(rerun_counts.values()) if rerun_counts else 0,
            })
        return {"trials": overview, "count": len(overview)}
    finally:
        db.close()
