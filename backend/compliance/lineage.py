"""
Data lineage tracking — records provenance of every data transformation.
"""

import logging
from datetime import datetime
from typing import Optional

logger = logging.getLogger("lineage")

_lineage_store: list[dict] = []


def record_lineage(
    source: str,
    target: str,
    transformation: str,
    agent: str,
    trial_id: Optional[str] = None,
    metadata: Optional[dict] = None,
):
    entry = {
        "source": source,
        "target": target,
        "transformation": transformation,
        "agent": agent,
        "trial_id": trial_id,
        "metadata": metadata or {},
        "timestamp": datetime.utcnow().isoformat(),
    }
    _lineage_store.append(entry)
    logger.info(f"[LINEAGE] {source} -> {target} via {transformation} by {agent}")
    return entry


def get_lineage(trial_id: Optional[str] = None, limit: int = 100) -> list[dict]:
    if trial_id:
        return [e for e in _lineage_store if e.get("trial_id") == trial_id][-limit:]
    return _lineage_store[-limit:]
