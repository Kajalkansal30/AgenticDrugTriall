"""
Event Bus — Redis Streams pub/sub system.
The nervous system that makes everything agentic.
Every agent publishes events, the orchestrator consumes and routes them.
"""

import json
import uuid
import asyncio
import logging
from datetime import datetime
from typing import Optional, Callable, Any

import redis.asyncio as aioredis

from backend.config import REDIS_URL, STREAM_KEY, CONSUMER_GROUP

logger = logging.getLogger("event_bus")


class EventType:
    PROTOCOL_UPLOADED = "protocol.uploaded"
    PROTOCOL_ANALYZED = "protocol.analyzed"
    FDA_EXTRACTED = "fda.extracted"
    INSILICO_COMPLETE = "insilico.complete"
    SITES_RANKED = "sites.ranked"
    PATIENTS_MATCHED = "patients.matched"
    PATIENTS_APPROVED = "patients.approved"
    SCREENING_COMPLETE = "screening.complete"
    ENROLLMENT_INITIATED = "enrollment.initiated"
    RECRUITMENT_READY = "recruitment.ready"
    SAFETY_SIGNAL = "safety.signal"
    DATA_ANOMALY = "data.anomaly"
    QUERY_GENERATED = "query.generated"
    PHASE_TRANSITION = "phase.transition"
    AGENT_DECISION = "agent.decision"
    AGENT_FEEDBACK = "agent.feedback"
    AGENT_RERUN = "agent.rerun"
    GATE_PENDING = "gate.pending"
    GATE_RESOLVED = "gate.resolved"
    TMF_INDEXED = "tmf.indexed"
    REGULATORY_PREPARED = "regulatory.prepared"
    ANALYSIS_COMPLETE = "analysis.complete"
    GOVERNANCE_CHECK = "governance.check"
    DSMB_INTERIM = "dsmb.interim"
    POSTMARKET_SIGNAL = "postmarket.signal"
    TRIAL_COMPLETE = "trial.complete"


class AgenticEvent:
    def __init__(
        self,
        event_type: str,
        source_agent: str,
        trial_id: Optional[str] = None,
        payload: Optional[dict] = None,
        confidence: Optional[float] = None,
        event_id: Optional[str] = None,
    ):
        self.event_id = event_id or str(uuid.uuid4())
        self.event_type = event_type
        self.source_agent = source_agent
        self.trial_id = trial_id
        self.payload = payload or {}
        self.confidence = confidence
        self.timestamp = datetime.utcnow().isoformat()

    def to_dict(self) -> dict:
        return {
            "event_id": self.event_id,
            "event_type": self.event_type,
            "source_agent": self.source_agent,
            "trial_id": self.trial_id or "",
            "payload": json.dumps(self.payload),
            "confidence": str(self.confidence) if self.confidence is not None else "",
            "timestamp": self.timestamp,
        }

    @classmethod
    def from_stream(cls, data: dict) -> "AgenticEvent":
        payload = data.get("payload", "{}")
        if isinstance(payload, str):
            try:
                payload = json.loads(payload)
            except json.JSONDecodeError:
                payload = {}
        conf = data.get("confidence", "")
        return cls(
            event_type=data.get("event_type", ""),
            source_agent=data.get("source_agent", ""),
            trial_id=data.get("trial_id", "") or None,
            payload=payload,
            confidence=float(conf) if conf else None,
            event_id=data.get("event_id", ""),
        )


class EventBus:
    _instance: Optional["EventBus"] = None
    _redis: Optional[aioredis.Redis] = None
    _subscribers: list[Callable] = []

    @classmethod
    async def get_instance(cls) -> "EventBus":
        if cls._instance is None:
            cls._instance = cls()
            cls._redis = aioredis.from_url(REDIS_URL, decode_responses=True)
            try:
                await cls._redis.xgroup_create(STREAM_KEY, CONSUMER_GROUP, id="0", mkstream=True)
            except Exception:
                pass  # group already exists
        return cls._instance

    @classmethod
    async def close(cls):
        if cls._redis:
            await cls._redis.close()
            cls._redis = None
            cls._instance = None

    async def publish(self, event: AgenticEvent) -> str:
        msg_id = await self._redis.xadd(STREAM_KEY, event.to_dict())
        await self._redis.publish(f"agentictrial:sse:{event.event_type}", json.dumps(event.to_dict()))
        logger.info(f"[EVENT] {event.event_type} from {event.source_agent} | id={event.event_id}")
        for sub in self._subscribers:
            try:
                await sub(event)
            except Exception as e:
                logger.error(f"Subscriber error: {e}")
        return msg_id

    async def _ack_stale_pending(self, consumer_name: str):
        """Acknowledge any pending events from previous container sessions to prevent re-processing."""
        try:
            pending = await self._redis.xpending_range(
                STREAM_KEY, CONSUMER_GROUP, min="-", max="+", count=500
            )
            if pending:
                msg_ids = [p["message_id"] for p in pending]
                await self._redis.xack(STREAM_KEY, CONSUMER_GROUP, *msg_ids)
                logger.info(f"[EVENT] Acknowledged {len(msg_ids)} stale pending event(s) from previous session")
        except Exception as e:
            logger.warning(f"[EVENT] Could not clear pending events: {e}")

    async def consume(
        self,
        consumer_name: str,
        handler: Callable[[AgenticEvent], Any],
        batch_size: int = 10,
        block_ms: int = 5000,
    ):
        await self._ack_stale_pending(consumer_name)

        while True:
            try:
                messages = await self._redis.xreadgroup(
                    CONSUMER_GROUP, consumer_name, {STREAM_KEY: ">"}, count=batch_size, block=block_ms
                )
                for stream, entries in messages:
                    for msg_id, data in entries:
                        event = AgenticEvent.from_stream(data)
                        try:
                            await handler(event)
                        except Exception as e:
                            logger.error(f"Handler error for {event.event_type}: {e}")
                        finally:
                            await self._redis.xack(STREAM_KEY, CONSUMER_GROUP, msg_id)
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"Consumer loop error: {e}")
                await asyncio.sleep(2)

    def subscribe(self, callback: Callable[[AgenticEvent], Any]):
        self._subscribers.append(callback)

    async def get_recent_events(self, count: int = 50) -> list[dict]:
        entries = await self._redis.xrevrange(STREAM_KEY, count=count)
        results = []
        for msg_id, data in entries:
            evt = AgenticEvent.from_stream(data)
            d = evt.to_dict()
            d["redis_id"] = msg_id
            results.append(d)
        return results

    async def get_trial_events(self, trial_id: str, count: int = 100) -> list[dict]:
        all_events = await self.get_recent_events(count * 3)
        return [e for e in all_events if e.get("trial_id") == trial_id][:count]
