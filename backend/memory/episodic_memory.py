"""
Episodic Memory — PostgreSQL-backed store of past agent decisions and outcomes.
Agents learn from prior experience by retrieving similar past episodes.
"""

import logging
from datetime import datetime
from typing import Optional

from sqlalchemy.orm import Session

from backend.db_models import AgentDecisionLog, SessionLocal

logger = logging.getLogger("episodic_memory")


def store_episode(
    agent_name: str,
    event_type: str,
    input_summary: str,
    reasoning: str,
    confidence: float,
    action: str,
    output_data: dict,
    trial_id: Optional[int] = None,
    model_version: str = "",
    prompt_hash: str = "",
    duration_ms: int = 0,
):
    db: Session = SessionLocal()
    try:
        log = AgentDecisionLog(
            trial_id=trial_id,
            agent_name=agent_name,
            event_type=event_type,
            input_summary=input_summary,
            reasoning=reasoning,
            confidence=confidence,
            action=action,
            output_data=output_data,
            model_version=model_version,
            prompt_hash=prompt_hash,
            duration_ms=duration_ms,
        )
        db.add(log)
        db.commit()
        db.refresh(log)
        logger.info(f"[EPISODIC] Stored episode for {agent_name}: {event_type} -> {action}")
        return log.id
    except Exception as e:
        db.rollback()
        logger.error(f"Episodic memory store error: {e}")
        return None
    finally:
        db.close()


def recall_similar(
    agent_name: str,
    event_type: Optional[str] = None,
    limit: int = 5,
) -> list[dict]:
    db: Session = SessionLocal()
    try:
        q = db.query(AgentDecisionLog).filter(AgentDecisionLog.agent_name == agent_name)
        if event_type and event_type != "agent.rerun":
            q = q.filter(AgentDecisionLog.event_type == event_type)
        episodes = q.order_by(AgentDecisionLog.created_at.desc()).limit(limit).all()
        if not episodes and event_type:
            episodes = (
                db.query(AgentDecisionLog)
                .filter(AgentDecisionLog.agent_name == agent_name)
                .order_by(AgentDecisionLog.created_at.desc())
                .limit(limit)
                .all()
            )
        return [
            {
                "id": ep.id,
                "event_type": ep.event_type,
                "input_summary": ep.input_summary,
                "reasoning": ep.reasoning,
                "confidence": ep.confidence,
                "action": ep.action,
                "output_data": ep.output_data,
                "created_at": ep.created_at.isoformat() if ep.created_at else None,
            }
            for ep in episodes
        ]
    finally:
        db.close()


def get_agent_stats(agent_name: str) -> dict:
    db: Session = SessionLocal()
    try:
        total = db.query(AgentDecisionLog).filter(AgentDecisionLog.agent_name == agent_name).count()
        from sqlalchemy import func
        avg_conf = (
            db.query(func.avg(AgentDecisionLog.confidence))
            .filter(AgentDecisionLog.agent_name == agent_name)
            .scalar()
        )
        return {
            "agent": agent_name,
            "total_decisions": total,
            "avg_confidence": round(float(avg_conf), 3) if avg_conf else 0.0,
        }
    finally:
        db.close()
