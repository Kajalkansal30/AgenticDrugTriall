import logging

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional

from backend.gates.approval_queue import get_pending_gates, resolve_gate
from backend.event_bus import EventBus, AgenticEvent, EventType
from backend.db_models import ApprovalGate, ClinicalTrial, SessionLocal

logger = logging.getLogger("gates_router")

router = APIRouter(prefix="/api/gates", tags=["Approval Gates"])


class GateResolution(BaseModel):
    gate_id: int
    approved: bool
    resolved_by: str
    note: str = ""


@router.get("/pending")
async def list_pending_gates(trial_id: Optional[str] = None, role: Optional[str] = None):
    numeric_id = None
    if trial_id:
        if trial_id.isdigit():
            numeric_id = int(trial_id)
        else:
            db = SessionLocal()
            try:
                t = db.query(ClinicalTrial).filter(ClinicalTrial.trial_id == trial_id).first()
                if t:
                    numeric_id = t.id
            finally:
                db.close()
    gates = get_pending_gates(trial_id=numeric_id, role=role)
    return {"gates": gates, "count": len(gates)}


@router.get("/history")
async def list_all_gates(trial_id: Optional[str] = None, status: Optional[str] = None):
    """Return all gates (pending, approved, rejected) for admin visibility."""
    db = SessionLocal()
    try:
        q = db.query(ApprovalGate, ClinicalTrial.trial_id.label("string_trial_id")).outerjoin(
            ClinicalTrial, ApprovalGate.trial_id == ClinicalTrial.id
        )
        if trial_id:
            if trial_id.isdigit():
                q = q.filter(ApprovalGate.trial_id == int(trial_id))
            else:
                t = db.query(ClinicalTrial).filter(ClinicalTrial.trial_id == trial_id).first()
                if t:
                    q = q.filter(ApprovalGate.trial_id == t.id)
        if status:
            q = q.filter(ApprovalGate.status == status)
        rows = q.order_by(ApprovalGate.created_at.desc()).limit(200).all()
        gates = [
            {
                "id": g.id,
                "trial_id": string_tid or f"trial-{g.trial_id}",
                "numeric_trial_id": g.trial_id,
                "agent_name": g.agent_name,
                "gate_type": g.gate_type,
                "status": g.status,
                "required_role": g.required_role,
                "evidence": g.evidence,
                "reasoning": g.reasoning,
                "confidence": g.confidence,
                "resolved_by": g.resolved_by,
                "resolution_note": g.resolution_note,
                "created_at": g.created_at.isoformat() if g.created_at else None,
                "resolved_at": g.resolved_at.isoformat() if g.resolved_at else None,
            }
            for g, string_tid in rows
        ]
        return {"gates": gates, "count": len(gates)}
    finally:
        db.close()


@router.delete("/cleanup-orphaned")
async def cleanup_orphaned_gates():
    """Remove pending gates for trials that no longer exist."""
    db = SessionLocal()
    try:
        valid_ids = {t.id for t in db.query(ClinicalTrial.id).all()}
        orphaned = db.query(ApprovalGate).filter(
            ApprovalGate.status == "pending",
            ~ApprovalGate.trial_id.in_(valid_ids) if valid_ids else True,
        ).all()
        count = len(orphaned)
        for g in orphaned:
            db.delete(g)
        db.commit()
        return {"deleted": count, "remaining_valid_ids": list(valid_ids)}
    finally:
        db.close()


class RerunRequest(BaseModel):
    trial_id: str
    agent_name: str
    note: str
    resolved_by: str = "user"


@router.post("/resolve")
async def resolve_approval_gate(resolution: GateResolution):
    bus = await EventBus.get_instance()
    result = await resolve_gate(
        gate_id=resolution.gate_id,
        approved=resolution.approved,
        resolved_by=resolution.resolved_by,
        note=resolution.note,
        event_bus=bus,
    )
    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


@router.post("/rerun")
async def request_agent_rerun(req: RerunRequest):
    """Directly request an agent rerun with feedback, without needing a pending gate.

    Used when an agent completed without creating a gate (e.g. auto_execute or defer)
    but the user still wants to provide feedback and re-run it.
    """
    if not req.note.strip():
        raise HTTPException(status_code=400, detail="Feedback note is required for rerun")

    bus = await EventBus.get_instance()
    logger.info(f"[GATE] Direct rerun request for {req.agent_name} on {req.trial_id}: {req.note[:100]}")
    await bus.publish(AgenticEvent(
        event_type=EventType.AGENT_RERUN,
        source_agent="user_feedback",
        trial_id=req.trial_id,
        payload={
            "agent_name": req.agent_name,
            "_rerun": True,
            "_feedback": {
                "from_agent": "user",
                "target_agent": req.agent_name,
                "message": req.note,
                "severity": "high",
                "feedback_type": "user_correction",
                "resolved_by": req.resolved_by,
            },
        },
    ))
    return {"status": "rerun_requested", "agent_name": req.agent_name, "trial_id": req.trial_id}
