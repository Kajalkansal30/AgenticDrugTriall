"""
Approval Queue — Human-in-the-loop gate system.
Agents pause here, notify the appropriate role, wait for sign-off, then resume.
"""

import logging
from datetime import datetime
from typing import Optional

from sqlalchemy.orm import Session

from backend.db_models import ApprovalGate, ClinicalTrial, SessionLocal
from backend.compliance.audit_logger import log_audit

logger = logging.getLogger("approval_queue")


async def create_gate(
    trial_id: int,
    agent_name: str,
    gate_type: str,
    required_role: str,
    evidence: dict,
    reasoning: str,
    confidence: float,
    event_bus=None,
    string_trial_id: Optional[str] = None,
) -> int:
    db: Session = SessionLocal()
    try:
        gate = ApprovalGate(
            trial_id=trial_id,
            agent_name=agent_name,
            gate_type=gate_type,
            status="pending",
            required_role=required_role,
            evidence=evidence,
            reasoning=reasoning,
            confidence=confidence,
        )
        db.add(gate)
        db.commit()
        db.refresh(gate)
        logger.info(f"[GATE] Created gate #{gate.id}: {agent_name} -> {required_role} ({gate_type}) trial={string_trial_id or trial_id}")
        log_audit(
            agent=agent_name,
            action="gate_created",
            target_type="approval_gate",
            target_id=str(gate.id),
            status="success",
            details={
                "gate_type": gate_type,
                "required_role": required_role,
                "confidence": confidence,
                "trial_id": string_trial_id or str(trial_id),
            },
        )

        publish_trial_id = string_trial_id or str(trial_id)

        # Register the pending gate in Redis so get_next_agents blocks on it
        try:
            from backend.agents.trial_state import TrialStateManager
            if publish_trial_id:
                import asyncio
                await TrialStateManager.add_pending_gate(publish_trial_id, gate.id, agent_name)
        except Exception as gate_state_err:
            logger.warning(f"[GATE] Failed to register pending gate in trial state: {gate_state_err}")

        if event_bus:
            from backend.event_bus import AgenticEvent, EventType
            await event_bus.publish(AgenticEvent(
                event_type=EventType.GATE_PENDING,
                source_agent=agent_name,
                trial_id=publish_trial_id,
                payload={
                    "gate_id": gate.id,
                    "gate_type": gate_type,
                    "required_role": required_role,
                    "reasoning": reasoning,
                    "confidence": confidence,
                },
                confidence=confidence,
            ))

        return gate.id
    except Exception as e:
        db.rollback()
        logger.error(f"Create gate error: {e}")
        return -1
    finally:
        db.close()


async def resolve_gate(
    gate_id: int,
    approved: bool,
    resolved_by: str,
    note: str = "",
    event_bus=None,
) -> dict:
    db: Session = SessionLocal()
    try:
        gate = db.query(ApprovalGate).filter(ApprovalGate.id == gate_id).first()
        if not gate:
            return {"error": "Gate not found"}
        if gate.status != "pending":
            return {"error": f"Gate already resolved: {gate.status}"}

        gate.status = "approved" if approved else "rejected"
        gate.resolved_by = resolved_by
        gate.resolution_note = note
        gate.resolved_at = datetime.utcnow()
        db.commit()

        logger.info(f"[GATE] Resolved #{gate_id}: {'approved' if approved else 'rejected'} by {resolved_by}")

        trial = db.query(ClinicalTrial).filter(ClinicalTrial.id == gate.trial_id).first()
        string_trial_id_for_audit = trial.trial_id if trial else str(gate.trial_id)
        log_audit(
            agent=resolved_by,
            action="gate_approved" if approved else "gate_rejected",
            target_type="approval_gate",
            target_id=str(gate_id),
            status="success",
            details={
                "agent_name": gate.agent_name,
                "gate_type": gate.gate_type,
                "confidence": gate.confidence,
                "trial_id": string_trial_id_for_audit,
                "note": note[:500] if note else "",
            },
        )

        from backend.event_bus import AgenticEvent, EventType

        if event_bus and approved:
            resolved_string_tid = trial.trial_id if trial else str(gate.trial_id)
            await event_bus.publish(AgenticEvent(
                event_type=EventType.GATE_RESOLVED,
                source_agent=gate.agent_name,
                trial_id=resolved_string_tid,
                payload={
                    "gate_id": gate_id,
                    "gate_type": gate.gate_type,
                    "approved": approved,
                    "resolved_by": resolved_by,
                    "original_evidence": gate.evidence,
                },
            ))

        if event_bus and not approved and note:
            trial = db.query(ClinicalTrial).filter(ClinicalTrial.id == gate.trial_id).first()
            string_trial_id = trial.trial_id if trial else str(gate.trial_id)
            logger.info(f"[GATE] Rejection triggers rerun of {gate.agent_name} with feedback: {note[:100]}")
            await event_bus.publish(AgenticEvent(
                event_type=EventType.AGENT_RERUN,
                source_agent="user_feedback",
                trial_id=string_trial_id,
                payload={
                    "gate_id": gate_id,
                    "agent_name": gate.agent_name,
                    "_rerun": True,
                    "_feedback": {
                        "from_agent": "user",
                        "target_agent": gate.agent_name,
                        "message": note,
                        "severity": "high",
                        "feedback_type": "user_correction",
                        "resolved_by": resolved_by,
                    },
                },
            ))

        return {"gate_id": gate_id, "status": gate.status, "resolved_by": resolved_by}
    except Exception as e:
        db.rollback()
        logger.error(f"Resolve gate error: {e}")
        return {"error": str(e)}
    finally:
        db.close()


def get_pending_gates(trial_id: Optional[int] = None, role: Optional[str] = None) -> list[dict]:
    db: Session = SessionLocal()
    try:
        valid_trial_ids = {t.id for t in db.query(ClinicalTrial.id).all()}
        q = db.query(ApprovalGate, ClinicalTrial.trial_id.label("string_trial_id")).outerjoin(
            ClinicalTrial, ApprovalGate.trial_id == ClinicalTrial.id
        ).filter(ApprovalGate.status == "pending", ApprovalGate.trial_id.in_(valid_trial_ids))
        if trial_id:
            q = q.filter(ApprovalGate.trial_id == trial_id)
        if role:
            q = q.filter(ApprovalGate.required_role == role)
        rows = q.order_by(ApprovalGate.created_at.desc()).all()
        return [
            {
                "id": g.id,
                "trial_id": string_tid or f"trial-{g.trial_id}",
                "numeric_trial_id": g.trial_id,
                "agent_name": g.agent_name,
                "gate_type": g.gate_type,
                "required_role": g.required_role,
                "evidence": g.evidence,
                "reasoning": g.reasoning,
                "confidence": g.confidence,
                "created_at": g.created_at.isoformat() if g.created_at else None,
            }
            for g, string_tid in rows
        ]
    finally:
        db.close()
