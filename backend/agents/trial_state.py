"""
TrialStateManager — Tracks per-trial progress and dynamically determines
which agents should run next based on completed steps, pending gates,
and the trial phase. Stored in Redis for hot access with DB fallback
so completed trial data survives Redis restarts and TTL expiry.
"""

import json
import logging
from typing import Optional

import redis.asyncio as aioredis
from backend.config import REDIS_URL

logger = logging.getLogger("trial_state")

TRIAL_STATE_PREFIX = "agentictrial:state:"

PHASE_PIPELINES = {
    "PHASE_I": [
        ["fda_extractor"],
        ["protocol_designer"],
        ["insilico_agent", "site_selector"],
        ["patient_matcher"],
        ["safety_monitor"],
        ["enrollment_agent"],
        ["recruitment_agent"],
        ["data_quality_agent"],
        ["regulatory_agent"],
        ["analytics_agent"],
    ],
    "PHASE_II": [
        ["fda_extractor"],
        ["protocol_designer"],
        ["insilico_agent", "site_selector"],
        ["patient_matcher"],
        ["safety_monitor"],
        ["enrollment_agent"],
        ["recruitment_agent"],
        ["data_quality_agent"],
        ["dsmb_agent"],
        ["regulatory_agent"],
        ["tmf_agent"],
        ["analytics_agent"],
    ],
    "PHASE_III": [
        ["fda_extractor"],
        ["protocol_designer"],
        ["insilico_agent", "site_selector"],
        ["patient_matcher"],
        ["safety_monitor"],
        ["enrollment_agent"],
        ["recruitment_agent"],
        ["data_quality_agent"],
        ["dsmb_agent"],
        ["regulatory_agent"],
        ["tmf_agent"],
        ["postmarket_agent"],
        ["analytics_agent"],
    ],
    "PHASE_IV": [
        ["fda_extractor"],
        ["protocol_designer"],
        ["insilico_agent"],
        ["postmarket_agent"],
        ["safety_monitor"],
        ["recruitment_agent"],
        ["analytics_agent"],
    ],
}

DEFAULT_PIPELINE = PHASE_PIPELINES["PHASE_I"]

MAX_RERUNS = 2

_DEFAULT_STATE_KEYS = {
    "completed_agents": [],
    "running_agents": [],
    "pending_gates": [],
    "failed_agents": {},
    "rerun_counts": {},
    "agent_outputs": {},
    "feedback_log": [],
}


def _load_state_from_db(trial_id: str) -> Optional[dict]:
    """Load persisted pipeline_state from PostgreSQL (synchronous)."""
    try:
        from backend.db_models import ClinicalTrial, SessionLocal
        db = SessionLocal()
        try:
            trial = db.query(ClinicalTrial).filter(ClinicalTrial.trial_id == trial_id).first()
            if trial and trial.pipeline_state and isinstance(trial.pipeline_state, dict):
                state = trial.pipeline_state
                state["trial_id"] = trial_id
                logger.info(f"[STATE] Restored trial {trial_id} from DB "
                            f"({len(state.get('completed_agents', []))} agents completed)")
                return state
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"[STATE] DB fallback failed for {trial_id}: {e}")
    return None


def _persist_state_to_db(trial_id: str, state: dict):
    """Persist pipeline_state to PostgreSQL with retry."""
    max_retries = 2
    for attempt in range(max_retries + 1):
        try:
            from backend.db_models import ClinicalTrial, SessionLocal
            from sqlalchemy.orm.attributes import flag_modified
            db = SessionLocal()
            try:
                trial = db.query(ClinicalTrial).filter(ClinicalTrial.trial_id == trial_id).first()
                if trial:
                    trial.pipeline_state = state
                    flag_modified(trial, "pipeline_state")
                    db.commit()
                    return
            finally:
                db.close()
        except Exception as e:
            if attempt < max_retries:
                logger.warning(f"[STATE] DB persist retry {attempt + 1}/{max_retries} for {trial_id}: {e}")
            else:
                logger.error(f"[STATE] DB persist FAILED after {max_retries + 1} attempts for {trial_id}: {e}")


class TrialStateManager:
    _redis: Optional[aioredis.Redis] = None

    @classmethod
    async def _get_redis(cls) -> aioredis.Redis:
        if cls._redis is None:
            cls._redis = aioredis.from_url(REDIS_URL, decode_responses=True)
        return cls._redis

    @classmethod
    async def get_state(cls, trial_id: str) -> dict:
        r = await cls._get_redis()
        raw = await r.get(f"{TRIAL_STATE_PREFIX}{trial_id}")
        if raw:
            return json.loads(raw)

        # Redis miss — try loading from DB
        db_state = _load_state_from_db(trial_id)
        if db_state:
            # Re-populate Redis so subsequent reads are fast
            await r.set(
                f"{TRIAL_STATE_PREFIX}{trial_id}",
                json.dumps(db_state),
                ex=86400 * 7,
            )
            return db_state

        return {
            "trial_id": trial_id,
            "phase": "PHASE_I",
            "status": "created",
            **{k: type(v)() for k, v in _DEFAULT_STATE_KEYS.items()},
        }

    @classmethod
    async def save_state(cls, trial_id: str, state: dict):
        r = await cls._get_redis()
        state_json = json.dumps(state)
        await r.set(f"{TRIAL_STATE_PREFIX}{trial_id}", state_json, ex=86400 * 7)

        # Persist to DB so data survives Redis restarts/TTL expiry
        _persist_state_to_db(trial_id, state)

    @classmethod
    async def _locked_update(cls, trial_id: str, updater):
        """Read-modify-write with a Redis lock to prevent concurrent race conditions."""
        r = await cls._get_redis()
        lock_key = f"{TRIAL_STATE_PREFIX}{trial_id}:lock"
        for attempt in range(10):
            acquired = await r.set(lock_key, "1", nx=True, ex=5)
            if acquired:
                try:
                    state = await cls.get_state(trial_id)
                    result = updater(state)
                    await cls.save_state(trial_id, state)
                    return result if result is not None else state
                finally:
                    await r.delete(lock_key)
            import asyncio
            await asyncio.sleep(0.1 * (attempt + 1))
        # Fallback: proceed without lock after timeout
        logger.warning(f"[STATE] Lock timeout for {trial_id}, proceeding without lock")
        state = await cls.get_state(trial_id)
        result = updater(state)
        await cls.save_state(trial_id, state)
        return result if result is not None else state

    @classmethod
    async def init_trial(cls, trial_id: str, phase: str = "PHASE_I"):
        state = await cls.get_state(trial_id)
        state["phase"] = phase
        state["status"] = "running"
        await cls.save_state(trial_id, state)
        return state

    @classmethod
    async def mark_agent_running(cls, trial_id: str, agent_name: str):
        def _update(state):
            if agent_name not in state["running_agents"]:
                state["running_agents"].append(agent_name)
        await cls._locked_update(trial_id, _update)

    @classmethod
    async def mark_agent_complete(cls, trial_id: str, agent_name: str, output: Optional[dict] = None):
        def _update(state):
            if agent_name not in state["completed_agents"]:
                state["completed_agents"].append(agent_name)
            if agent_name in state["running_agents"]:
                state["running_agents"].remove(agent_name)
            if output:
                safe_output = {}
                for k, v in output.items():
                    try:
                        json.dumps(v)
                        safe_output[k] = v
                    except (TypeError, ValueError):
                        safe_output[k] = str(v)[:500]
                state["agent_outputs"][agent_name] = safe_output
        await cls._locked_update(trial_id, _update)

    @classmethod
    async def mark_agent_failed(cls, trial_id: str, agent_name: str, error: str):
        def _update(state):
            state["failed_agents"][agent_name] = error
            if agent_name in state["running_agents"]:
                state["running_agents"].remove(agent_name)
        await cls._locked_update(trial_id, _update)

    @classmethod
    async def record_rerun(cls, trial_id: str, agent_name: str) -> bool:
        """Record a rerun. Returns False if max reruns exceeded."""
        result_holder = [True]
        def _update(state):
            count = state["rerun_counts"].get(agent_name, 0)
            if count >= MAX_RERUNS:
                result_holder[0] = False
                return
            state["rerun_counts"][agent_name] = count + 1
            if agent_name in state["completed_agents"]:
                state["completed_agents"].remove(agent_name)
        await cls._locked_update(trial_id, _update)
        return result_holder[0]
        return True

    @classmethod
    async def update_phase(cls, trial_id: str, new_phase: str):
        """Update the pipeline phase after fda_extractor detects it from the PDF."""
        state = await cls.get_state(trial_id)
        old_phase = state.get("phase", "PHASE_I")
        if new_phase in PHASE_PIPELINES and new_phase != old_phase:
            state["phase"] = new_phase
            await cls.save_state(trial_id, state)
            logger.info(f"[STATE] Trial {trial_id} phase updated: {old_phase} -> {new_phase}")
        return state

    @classmethod
    async def add_feedback(cls, trial_id: str, feedback: dict):
        state = await cls.get_state(trial_id)
        state["feedback_log"].append(feedback)
        await cls.save_state(trial_id, state)

    @classmethod
    async def add_pending_gate(cls, trial_id: str, gate_id: int, agent_name: str):
        def _update(state):
            state["pending_gates"].append({"gate_id": gate_id, "agent": agent_name})
        await cls._locked_update(trial_id, _update)

    @classmethod
    async def resolve_gate(cls, trial_id: str, gate_id: int):
        def _update(state):
            state["pending_gates"] = [g for g in state["pending_gates"] if g.get("gate_id") != gate_id]
        await cls._locked_update(trial_id, _update)

    @classmethod
    async def get_next_agents(cls, trial_id: str) -> list[str]:
        state = await cls.get_state(trial_id)
        completed = set(state["completed_agents"])
        running = set(state["running_agents"])
        pending_gate_agents = {g["agent"] for g in state["pending_gates"]}

        pipeline = PHASE_PIPELINES.get(state.get("phase", "PHASE_I"), DEFAULT_PIPELINE)

        for step_group in pipeline:
            all_done = all(a in completed for a in step_group)
            if all_done:
                continue
            next_agents = []
            for agent_name in step_group:
                if agent_name in completed:
                    continue
                if agent_name in running:
                    continue
                if agent_name in pending_gate_agents:
                    continue
                next_agents.append(agent_name)
            return next_agents

        if not running and not pending_gate_agents:
            state["status"] = "complete"
            await cls.save_state(trial_id, state)
        return []

    @classmethod
    async def get_all_trial_states(cls) -> list[dict]:
        """Get all trial states from Redis, plus any DB-only completed trials."""
        r = await cls._get_redis()
        keys = []
        async for key in r.scan_iter(f"{TRIAL_STATE_PREFIX}*"):
            keys.append(key)

        states = []
        redis_trial_ids = set()
        for key in keys:
            raw = await r.get(key)
            if raw:
                state = json.loads(raw)
                states.append(state)
                redis_trial_ids.add(state.get("trial_id", ""))

        # Include completed trials from DB that are not in Redis
        try:
            from backend.db_models import ClinicalTrial, SessionLocal
            db = SessionLocal()
            try:
                db_trials = db.query(ClinicalTrial).filter(
                    ClinicalTrial.pipeline_state.isnot(None)
                ).all()
                for trial in db_trials:
                    if trial.trial_id not in redis_trial_ids and trial.pipeline_state:
                        state = trial.pipeline_state
                        if not isinstance(state, dict):
                            continue
                        state["trial_id"] = trial.trial_id
                        states.append(state)
            finally:
                db.close()
        except Exception as e:
            logger.warning(f"[STATE] DB scan for trial states failed: {e}")

        return states
