from fastapi import APIRouter
from typing import Optional
from sqlalchemy import func

from backend.db_models import AuditEntry, AgentDecisionLog, ClinicalTrial, SessionLocal
from backend.compliance.audit_logger import verify_chain

router = APIRouter(prefix="/api/audit", tags=["Audit"])

AGENT_OUTPUT_EVENTS = {
    "fda_extractor": "fda.extracted",
    "protocol_designer": "protocol.analyzed",
    "insilico_agent": "insilico.completed",
    "site_selector": "sites.selected",
    "patient_matcher": "patients.matched",
    "safety_monitor": "safety.reviewed",
    "enrollment_agent": "enrollment.initiated",
    "recruitment_agent": "recruitment.planned",
    "data_quality_agent": "data_quality.checked",
    "dsmb_agent": "dsmb.interim",
    "regulatory_agent": "regulatory.prepared",
    "tmf_agent": "tmf.compiled",
    "analytics_agent": "analytics.reported",
    "postmarket_agent": "postmarket.reviewed",
    "governance_agent": "governance.checked",
    "deid_agent": "deid.completed",
}


@router.get("/logs")
async def get_audit_logs(agent: Optional[str] = None, limit: int = 100):
    db = SessionLocal()
    try:
        q = db.query(AuditEntry)
        if agent:
            q = q.filter(AuditEntry.agent == agent)
        entries = q.order_by(AuditEntry.timestamp.desc()).limit(limit).all()
        return {
            "logs": [
                {
                    "id": e.id,
                    "timestamp": e.timestamp.isoformat() if e.timestamp else None,
                    "agent": e.agent,
                    "action": e.action,
                    "target_type": e.target_type,
                    "target_id": e.target_id,
                    "status": e.status,
                    "details": e.details,
                    "entry_hash": e.entry_hash,
                }
                for e in entries
            ]
        }
    finally:
        db.close()


@router.get("/decisions")
async def get_agent_decisions(agent_name: Optional[str] = None, limit: int = 100):
    db = SessionLocal()
    try:
        q = db.query(AgentDecisionLog, ClinicalTrial.trial_id.label("string_trial_id")).outerjoin(
            ClinicalTrial, AgentDecisionLog.trial_id == ClinicalTrial.id
        )
        if agent_name:
            q = q.filter(AgentDecisionLog.agent_name == agent_name)
        rows = q.order_by(AgentDecisionLog.created_at.desc()).limit(limit).all()

        # Build a lookup from AuditEntry for decisions missing trial_id
        audit_lookup = {}
        missing_ids = [d.id for d, tid in rows if not tid]
        if missing_ids:
            audit_entries = db.query(AuditEntry).filter(
                AuditEntry.target_id.isnot(None),
                AuditEntry.target_id != '',
            ).order_by(AuditEntry.timestamp.desc()).limit(200).all()
            for ae in audit_entries:
                key = (ae.agent, ae.action)
                if key not in audit_lookup:
                    audit_lookup[key] = ae.target_id

        decisions = []
        for d, string_tid in rows:
            trial_display = string_tid
            if not trial_display:
                fallback = audit_lookup.get((d.agent_name, d.action))
                trial_display = fallback or f"trial-{d.trial_id}"

            resolved_event = d.event_type
            if resolved_event == "protocol.uploaded" or not resolved_event:
                resolved_event = AGENT_OUTPUT_EVENTS.get(d.agent_name, resolved_event or "")

            decisions.append({
                "id": d.id,
                "trial_id": trial_display,
                "agent_name": d.agent_name,
                "event_type": resolved_event,
                "confidence": d.confidence,
                "action": d.action,
                "reasoning": d.reasoning if d.reasoning else None,
                "output_data": d.output_data if hasattr(d, 'output_data') else None,
                "duration_ms": d.duration_ms,
                "created_at": d.created_at.isoformat() if d.created_at else None,
            })
        return {"decisions": decisions}
    finally:
        db.close()


@router.get("/verify-integrity")
async def verify_integrity(limit: int = 500):
    return verify_chain(limit)
