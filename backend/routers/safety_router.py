from fastapi import APIRouter
from pydantic import BaseModel
from typing import Optional

from backend.event_bus import EventBus, AgenticEvent, EventType

router = APIRouter(prefix="/api/safety", tags=["Safety"])


class SafetyEventReport(BaseModel):
    trial_id: str
    patient_id: str
    event_type: str = "ae_reported"
    severity: int = 1
    description: str = ""
    labs: Optional[list] = None
    vitals: Optional[list] = None


@router.post("/report")
async def report_safety_event(report: SafetyEventReport):
    bus = await EventBus.get_instance()
    event = AgenticEvent(
        event_type=EventType.SAFETY_SIGNAL,
        source_agent="user",
        trial_id=report.trial_id,
        payload={
            "patient_id": report.patient_id,
            "safety_data": {
                "adverse_events": [{"type": report.event_type, "severity": report.severity, "description": report.description}],
                "labs": report.labs or [],
                "vitals": report.vitals or [],
            },
        },
    )
    await bus.publish(event)
    return {"status": "safety_event_reported", "event_id": event.event_id}


@router.get("/signals/{trial_id}")
async def get_safety_signals(trial_id: str):
    bus = await EventBus.get_instance()
    events = await bus.get_trial_events(trial_id)
    safety_events = [e for e in events if e.get("event_type") in ("safety.signal", "safety.poll")]
    return {"trial_id": trial_id, "signals": safety_events}
