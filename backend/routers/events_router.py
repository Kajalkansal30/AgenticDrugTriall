from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional

from backend.event_bus import EventBus, AgenticEvent

router = APIRouter(prefix="/api/events", tags=["Events"])


class EventCreate(BaseModel):
    event_type: str
    source_agent: str = "user"
    trial_id: Optional[str] = None
    payload: Optional[dict] = None
    confidence: Optional[float] = None


@router.post("/publish")
async def publish_event(event_data: EventCreate):
    bus = await EventBus.get_instance()
    event = AgenticEvent(
        event_type=event_data.event_type,
        source_agent=event_data.source_agent,
        trial_id=event_data.trial_id,
        payload=event_data.payload or {},
        confidence=event_data.confidence,
    )
    msg_id = await bus.publish(event)
    return {"event_id": event.event_id, "redis_id": msg_id, "status": "published"}


@router.get("/recent")
async def get_recent_events(count: int = 50):
    bus = await EventBus.get_instance()
    events = await bus.get_recent_events(count)
    return {"events": events, "count": len(events)}


@router.get("/trial/{trial_id}")
async def get_trial_events(trial_id: str, count: int = 100):
    bus = await EventBus.get_instance()
    events = await bus.get_trial_events(trial_id, count)
    return {"trial_id": trial_id, "events": events, "count": len(events)}
