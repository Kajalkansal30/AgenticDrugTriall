"""
SSE (Server-Sent Events) router for real-time agent activity streaming.
"""

import asyncio
import json
import logging
from typing import Optional

from fastapi import APIRouter
from sse_starlette.sse import EventSourceResponse

router = APIRouter(prefix="/api/stream", tags=["Streaming"])

logger = logging.getLogger("stream_router")

_sse_queues: list[asyncio.Queue] = []


async def broadcast_sse(data: dict):
    message = json.dumps(data, default=str)
    dead = []
    for i, q in enumerate(_sse_queues):
        try:
            q.put_nowait(message)
        except asyncio.QueueFull:
            dead.append(i)
    for i in reversed(dead):
        _sse_queues.pop(i)


async def _event_generator(queue: asyncio.Queue, trial_id: Optional[str] = None):
    try:
        yield {"event": "connected", "data": json.dumps({"status": "connected"})}
        while True:
            try:
                message = await asyncio.wait_for(queue.get(), timeout=30)
                if trial_id:
                    data = json.loads(message)
                    event_trial = data.get("data", {}).get("trial_id") or data.get("trial_id")
                    if event_trial and str(event_trial) != str(trial_id):
                        continue
                yield {"event": "agent_activity", "data": message}
            except asyncio.TimeoutError:
                yield {"event": "heartbeat", "data": json.dumps({"type": "ping"})}
    except asyncio.CancelledError:
        pass


@router.get("/agents")
async def stream_all_agents():
    queue = asyncio.Queue(maxsize=100)
    _sse_queues.append(queue)
    return EventSourceResponse(_event_generator(queue))


@router.get("/trial/{trial_id}")
async def stream_trial(trial_id: str):
    queue = asyncio.Queue(maxsize=100)
    _sse_queues.append(queue)
    return EventSourceResponse(_event_generator(queue, trial_id=trial_id))
