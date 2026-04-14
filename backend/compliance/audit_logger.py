"""
Immutable, tamper-evident audit trail (ALCOA+ compliant).
Every agent decision is recorded with hash chains for integrity.
"""

import hashlib
import json
import logging
import os
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from typing import Optional

from sqlalchemy.orm import Session

from backend.db_models import AuditEntry, SessionLocal

logger = logging.getLogger("audit_logger")

_AUDIT_LOG_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "logs")
os.makedirs(_AUDIT_LOG_DIR, exist_ok=True)

_audit_file_logger = logging.getLogger("audit_file")
_audit_file_logger.setLevel(logging.INFO)
_audit_file_logger.propagate = False
_afh = RotatingFileHandler(
    os.path.join(_AUDIT_LOG_DIR, "audit_trail.log"),
    maxBytes=20 * 1024 * 1024,
    backupCount=10,
    encoding="utf-8",
)
_afh.setFormatter(logging.Formatter("%(message)s"))
_audit_file_logger.addHandler(_afh)

_last_hash = "GENESIS"


def _compute_hash(data: dict, previous_hash: str) -> str:
    payload = json.dumps(data, sort_keys=True, default=str) + previous_hash
    return hashlib.sha256(payload.encode()).hexdigest()


def log_audit(
    agent: str,
    action: str,
    target_type: str = "",
    target_id: str = "",
    status: str = "success",
    details: Optional[dict] = None,
    input_data: Optional[dict] = None,
    output_data: Optional[dict] = None,
):
    global _last_hash

    input_hash = ""
    if input_data:
        input_hash = hashlib.sha256(json.dumps(input_data, sort_keys=True, default=str).encode()).hexdigest()[:16]

    output_hash = ""
    if output_data:
        output_hash = hashlib.sha256(json.dumps(output_data, sort_keys=True, default=str).encode()).hexdigest()[:16]

    entry_data = {
        "agent": agent,
        "action": action,
        "target_type": target_type,
        "target_id": target_id,
        "status": status,
        "timestamp": datetime.utcnow().isoformat(),
    }
    entry_hash = _compute_hash(entry_data, _last_hash)

    db: Session = SessionLocal()
    try:
        entry = AuditEntry(
            agent=agent,
            action=action,
            target_type=target_type,
            target_id=target_id,
            status=status,
            details=details,
            input_hash=input_hash,
            output_hash=output_hash,
            entry_hash=entry_hash,
            previous_hash=_last_hash,
        )
        db.add(entry)
        db.commit()
        _last_hash = entry_hash
        logger.info(f"[AUDIT] {agent}.{action} -> {status} | hash={entry_hash[:12]}")
        _audit_file_logger.info(json.dumps({
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "agent": agent,
            "action": action,
            "target_type": target_type,
            "target_id": target_id,
            "status": status,
            "entry_hash": entry_hash[:12],
            "input_hash": input_hash[:12] if input_hash else "",
            "output_hash": output_hash[:12] if output_hash else "",
            "details_summary": {k: str(v)[:200] for k, v in (details or {}).items()},
        }, default=str))
    except Exception as e:
        db.rollback()
        logger.error(f"Audit log error: {e}")
    finally:
        db.close()


def verify_chain(limit: int = 100) -> dict:
    db: Session = SessionLocal()
    try:
        entries = db.query(AuditEntry).order_by(AuditEntry.id.asc()).limit(limit).all()
        broken = []
        prev = "GENESIS"
        for entry in entries:
            if entry.previous_hash != prev:
                broken.append({"id": entry.id, "expected": prev, "found": entry.previous_hash})
            prev = entry.entry_hash
        return {
            "total_checked": len(entries),
            "integrity_intact": len(broken) == 0,
            "broken_links": broken,
        }
    finally:
        db.close()
