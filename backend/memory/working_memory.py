"""
Working Memory — Redis-backed current task context per agent.
Provides fast read/write of ephemeral state during agent execution.
"""

import json
import logging
from typing import Optional, Any

import redis.asyncio as aioredis

from backend.config import REDIS_URL

logger = logging.getLogger("working_memory")

_redis: Optional[aioredis.Redis] = None

PREFIX = "wm:"
TTL = 3600  # 1 hour


async def _get_redis() -> aioredis.Redis:
    global _redis
    if _redis is None:
        _redis = aioredis.from_url(REDIS_URL, decode_responses=True)
    return _redis


async def store(agent_name: str, key: str, value: Any, ttl: int = TTL):
    r = await _get_redis()
    full_key = f"{PREFIX}{agent_name}:{key}"
    await r.set(full_key, json.dumps(value, default=str), ex=ttl)


async def retrieve(agent_name: str, key: str) -> Optional[Any]:
    r = await _get_redis()
    full_key = f"{PREFIX}{agent_name}:{key}"
    raw = await r.get(full_key)
    if raw:
        return json.loads(raw)
    return None


async def store_context(agent_name: str, trial_id: str, context: dict, ttl: int = TTL):
    await store(agent_name, f"ctx:{trial_id}", context, ttl)


async def get_context(agent_name: str, trial_id: str) -> Optional[dict]:
    return await retrieve(agent_name, f"ctx:{trial_id}")


async def clear(agent_name: str, key: str):
    r = await _get_redis()
    await r.delete(f"{PREFIX}{agent_name}:{key}")


async def get_all_keys(agent_name: str) -> list[str]:
    r = await _get_redis()
    keys = []
    async for key in r.scan_iter(f"{PREFIX}{agent_name}:*"):
        keys.append(key.replace(f"{PREFIX}{agent_name}:", ""))
    return keys
