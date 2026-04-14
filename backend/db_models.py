from sqlalchemy import (
    create_engine, Column, Integer, String, Float, Boolean, DateTime, Text, JSON,
    ForeignKey, Enum as SAEnum, Index
)
from sqlalchemy.orm import declarative_base, sessionmaker, relationship
from datetime import datetime
import enum

from backend.config import DATABASE_URL

engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_size=5, max_overflow=10)
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


class TrialPhase(str, enum.Enum):
    PHASE_I = "PHASE_I"
    PHASE_II = "PHASE_II"
    PHASE_III = "PHASE_III"
    PHASE_IV = "PHASE_IV"


class AgentAction(str, enum.Enum):
    AUTO_EXECUTE = "auto_execute"
    RECOMMEND = "recommend"
    ESCALATE = "escalate"
    DEFER = "defer"


class GateStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    EXPIRED = "expired"


class ClinicalTrial(Base):
    __tablename__ = "agentic_trials"

    id = Column(Integer, primary_key=True, autoincrement=True)
    trial_id = Column(String(100), unique=True, nullable=False)
    protocol_title = Column(Text)
    phase = Column(String(20))
    indication = Column(String(500))
    drug_name = Column(String(500))
    status = Column(String(50), default="created")
    protocol_data = Column(JSON)
    criteria = Column(JSON)
    fda_1571 = Column(JSON, nullable=True)
    fda_1572 = Column(JSON, nullable=True)
    pipeline_state = Column(JSON, nullable=True)
    created_by = Column(String(100), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    decisions = relationship("AgentDecisionLog", back_populates="trial")
    gates = relationship("ApprovalGate", back_populates="trial")
    events = relationship("EventLog", back_populates="trial")


class AgentDecisionLog(Base):
    __tablename__ = "agent_decision_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    trial_id = Column(Integer, ForeignKey("agentic_trials.id"))
    agent_name = Column(String(100), nullable=False)
    event_type = Column(String(100))
    input_summary = Column(Text)
    reasoning = Column(Text)
    confidence = Column(Float)
    action = Column(String(50))
    output_data = Column(JSON)
    model_version = Column(String(100))
    prompt_hash = Column(String(64))
    duration_ms = Column(Integer)
    created_at = Column(DateTime, default=datetime.utcnow)

    trial = relationship("ClinicalTrial", back_populates="decisions")

    __table_args__ = (
        Index("idx_decision_agent", "agent_name"),
        Index("idx_decision_trial", "trial_id"),
        Index("idx_decision_time", "created_at"),
    )


class ApprovalGate(Base):
    __tablename__ = "approval_gates"

    id = Column(Integer, primary_key=True, autoincrement=True)
    trial_id = Column(Integer, ForeignKey("agentic_trials.id"))
    agent_name = Column(String(100), nullable=False)
    gate_type = Column(String(100))
    status = Column(String(20), default="pending")
    required_role = Column(String(50))
    evidence = Column(JSON)
    reasoning = Column(Text)
    confidence = Column(Float)
    resolved_by = Column(String(100))
    resolution_note = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)
    resolved_at = Column(DateTime)

    trial = relationship("ClinicalTrial", back_populates="gates")

    __table_args__ = (
        Index("idx_gate_status", "status"),
        Index("idx_gate_trial", "trial_id"),
    )


class EventLog(Base):
    __tablename__ = "event_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    event_id = Column(String(100), unique=True)
    event_type = Column(String(100), nullable=False)
    source_agent = Column(String(100))
    trial_id = Column(Integer, ForeignKey("agentic_trials.id"), nullable=True)
    payload = Column(JSON)
    confidence = Column(Float)
    created_at = Column(DateTime, default=datetime.utcnow)

    trial = relationship("ClinicalTrial", back_populates="events")

    __table_args__ = (
        Index("idx_event_type", "event_type"),
        Index("idx_event_time", "created_at"),
    )


class AuditEntry(Base):
    __tablename__ = "agentic_audit_trail"

    id = Column(Integer, primary_key=True, autoincrement=True)
    timestamp = Column(DateTime, default=datetime.utcnow)
    agent = Column(String(100))
    action = Column(String(200))
    target_type = Column(String(100))
    target_id = Column(String(100))
    status = Column(String(50))
    details = Column(JSON)
    input_hash = Column(String(64))
    output_hash = Column(String(64))
    entry_hash = Column(String(64))
    previous_hash = Column(String(64))

    __table_args__ = (
        Index("idx_audit_agent", "agent"),
        Index("idx_audit_time", "timestamp"),
    )
