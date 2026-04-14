from fastapi import APIRouter, HTTPException, UploadFile, File
from pydantic import BaseModel
from typing import Optional
from datetime import datetime

from sqlalchemy.orm import Session

from backend.db_models import ClinicalTrial, SessionLocal
from backend.event_bus import EventBus, AgenticEvent, EventType
from backend.agents.trial_state import TrialStateManager

router = APIRouter(prefix="/api/trials", tags=["Trials"])


class TrialCreate(BaseModel):
    trial_id: str
    protocol_title: Optional[str] = None
    phase: Optional[str] = "PHASE_I"
    indication: Optional[str] = None
    drug_name: Optional[str] = None
    protocol_text: Optional[str] = None


@router.get("/")
async def list_trials(created_by: Optional[str] = None):
    db: Session = SessionLocal()
    try:
        query = db.query(ClinicalTrial)
        if created_by:
            query = query.filter(ClinicalTrial.created_by == created_by)
        trials = query.order_by(ClinicalTrial.created_at.desc()).all()
        result = []
        for t in trials:
            state = await TrialStateManager.get_state(t.trial_id)
            result.append({
                "id": t.id,
                "trial_id": t.trial_id,
                "protocol_title": t.protocol_title,
                "phase": state.get("phase") or t.phase,
                "indication": t.indication,
                "drug_name": t.drug_name,
                "status": t.status,
                "created_by": t.created_by,
                "created_at": t.created_at.isoformat() if t.created_at else None,
                "pipeline_status": state.get("status", "unknown"),
                "pipeline_phase": state.get("phase", t.phase or "PHASE_I"),
                "completed_agents": state.get("completed_agents", []),
                "running_agents": state.get("running_agents", []),
            })
        return {"trials": result}
    finally:
        db.close()


@router.post("/")
async def create_trial(data: TrialCreate):
    db: Session = SessionLocal()
    try:
        trial = ClinicalTrial(
            trial_id=data.trial_id,
            protocol_title=data.protocol_title,
            phase=data.phase,
            indication=data.indication,
            drug_name=data.drug_name,
            status="created",
        )
        db.add(trial)
        db.commit()
        db.refresh(trial)

        await TrialStateManager.init_trial(trial.trial_id, data.phase or "PHASE_I")

        if data.protocol_text:
            bus = await EventBus.get_instance()
            await bus.publish(AgenticEvent(
                event_type=EventType.PROTOCOL_UPLOADED,
                source_agent="user",
                trial_id=trial.trial_id,
                payload={
                    "protocol_text": data.protocol_text,
                    "trial_id": trial.trial_id,
                    "phase": data.phase,
                    "drug_name": data.drug_name,
                    "indication": data.indication,
                },
            ))

        return {"id": trial.id, "trial_id": trial.trial_id, "status": "created"}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        db.close()


@router.post("/{trial_id}/run-pipeline")
async def run_pipeline(trial_id: str, protocol_text: str = "", phase: str = "PHASE_I"):
    try:
        from backend.graph.trial_graph import run_trial_pipeline
        result = await run_trial_pipeline(trial_id, protocol_text, phase)
        return {
            "trial_id": trial_id,
            "status": result.get("status", "complete"),
            "agent_chain": result.get("agent_chain", []),
            "confidence_scores": result.get("confidence_scores", {}),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/state/{trial_id}")
async def get_trial_pipeline_state(trial_id: str):
    """Get the full pipeline state for a trial from the TrialStateManager."""
    state = await TrialStateManager.get_state(trial_id)
    return state


@router.delete("/cleanup-stale")
async def cleanup_stale_trials(keep_latest: int = 4):
    """Delete stale trials keeping only the latest N with completed pipelines.
    Also cleans orphaned FDA form files not associated with kept trials."""
    import os, re

    db: Session = SessionLocal()
    try:
        all_trials = db.query(ClinicalTrial).order_by(ClinicalTrial.created_at.desc()).all()

        keep_trial_ids = set()
        for t in all_trials:
            if len(keep_trial_ids) >= keep_latest:
                break
            state = await TrialStateManager.get_state(t.trial_id)
            if len(state.get("completed_agents", [])) > 0:
                keep_trial_ids.add(t.trial_id)

        deleted_trials = []
        for t in all_trials:
            if t.trial_id in keep_trial_ids:
                continue
            deleted_trials.append(t.trial_id)
            db.delete(t)

        db.commit()

        keep_slugs = {tid.replace("TRIAL-", "") for tid in keep_trial_ids}

        fda_filled_dir = os.path.join(os.environ.get("UPLOAD_DIR", "uploads"), "fda_filled")
        deleted_files = []
        if os.path.isdir(fda_filled_dir):
            for fname in os.listdir(fda_filled_dir):
                if not fname.endswith(".pdf"):
                    continue
                belongs = any(slug in fname for slug in keep_slugs)
                if not belongs:
                    os.remove(os.path.join(fda_filled_dir, fname))
                    deleted_files.append(fname)

        return {
            "deleted_trials": deleted_trials,
            "trials_deleted": len(deleted_trials),
            "trials_kept": len(keep_trial_ids),
            "kept_trial_ids": list(keep_trial_ids),
            "orphan_files_deleted": len(deleted_files),
            "deleted_files": deleted_files,
        }
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        db.close()


@router.get("/{trial_id}")
async def get_trial(trial_id: str):
    db: Session = SessionLocal()
    try:
        trial = db.query(ClinicalTrial).filter(ClinicalTrial.trial_id == trial_id).first()
        if not trial:
            if trial_id.isdigit():
                trial = db.query(ClinicalTrial).filter(ClinicalTrial.id == int(trial_id)).first()
        if not trial:
            raise HTTPException(status_code=404, detail="Trial not found")

        state = await TrialStateManager.get_state(trial.trial_id)

        return {
            "id": trial.id,
            "trial_id": trial.trial_id,
            "protocol_title": trial.protocol_title,
            "phase": trial.phase,
            "indication": trial.indication,
            "drug_name": trial.drug_name,
            "status": trial.status,
            "protocol_data": trial.protocol_data,
            "criteria": trial.criteria,
            "fda_1571": trial.fda_1571,
            "fda_1572": trial.fda_1572,
            "created_by": getattr(trial, "created_by", None),
            "created_at": trial.created_at.isoformat() if trial.created_at else None,
            "pipeline_state": state,
        }
    finally:
        db.close()
