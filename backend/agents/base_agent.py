"""
Base Agent — Abstract class that every agent inherits.
Implements the full agentic lifecycle:
  observe -> retrieve_context -> reason -> score_confidence -> decide -> act -> audit -> emit
"""

import time
import hashlib
import json
import logging
import os
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from typing import Optional, Any

from backend.event_bus import EventBus, AgenticEvent
from backend.memory import working_memory, episodic_memory
from backend.memory.knowledge_base import get_relevant_context
from backend.decision.policy_engine import decide_action
from backend.decision.confidence_scorer import extract_llm_confidence, combine_scores
from backend.gates.approval_queue import create_gate
from backend.gates.gate_router import route_to_role
from backend.compliance.audit_logger import log_audit
from backend.utils.llm_client import llm_generate, llm_generate_json
from backend.config import OLLAMA_MODEL
from backend.agents.feedback import AgentFeedback
from backend.agents.trial_state import TrialStateManager
from backend.db_models import SessionLocal, ClinicalTrial

logger = logging.getLogger("base_agent")

_AGENT_LOG_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "logs")
os.makedirs(_AGENT_LOG_DIR, exist_ok=True)

_agent_run_logger = logging.getLogger("agent_runs")
_agent_run_logger.setLevel(logging.INFO)
_agent_run_logger.propagate = False
_arf = RotatingFileHandler(
    os.path.join(_AGENT_LOG_DIR, "agent_runs.log"),
    maxBytes=20 * 1024 * 1024,
    backupCount=10,
    encoding="utf-8",
)
_arf.setFormatter(logging.Formatter("%(message)s"))
_agent_run_logger.addHandler(_arf)


def _log_agent_run(entry: dict):
    """Append a structured JSON line to the agent_runs log file."""
    try:
        _agent_run_logger.info(json.dumps(entry, default=str))
    except Exception:
        pass


class BaseAgent(ABC):
    name: str = "base_agent"
    description: str = "Abstract base agent"
    output_event_type: str = "agent.decision"
    max_llm_tokens: int = 2048
    temperature: float = 0.0

    # Agent trait flags — set truthfully on each subclass.
    # safety_level is computed from these (no hardcoded strings).
    affects_patients: bool = False
    regulatory_output: bool = False
    handles_pii: bool = False
    continuous_monitor: bool = False

    @property
    def safety_level(self) -> str:
        flags = sum([self.affects_patients, self.regulatory_output,
                     self.handles_pii, self.continuous_monitor])
        if self.continuous_monitor and self.affects_patients:
            return "critical"
        if flags >= 2:
            return "high"
        if flags == 1:
            return "medium"
        return "low"

    def __init__(self):
        self._event_bus: Optional[EventBus] = None
        self._sse_callbacks: list = []

    async def get_event_bus(self) -> EventBus:
        if self._event_bus is None:
            self._event_bus = await EventBus.get_instance()
        return self._event_bus

    def register_sse_callback(self, callback):
        self._sse_callbacks.append(callback)

    async def _broadcast_sse(self, message: str, data: Optional[dict] = None):
        event_data = {
            "agent": self.name,
            "message": message,
            "data": data or {},
            "timestamp": time.time(),
        }
        for cb in self._sse_callbacks:
            try:
                await cb(event_data)
            except Exception:
                pass

    # ── 1. OBSERVE ──
    async def observe(self, event: AgenticEvent) -> dict:
        await self._broadcast_sse(f"Observing event: {event.event_type}")
        return {
            "event_type": event.event_type,
            "source_agent": event.source_agent,
            "trial_id": event.trial_id,
            "payload": event.payload,
            "confidence": event.confidence,
        }

    # ── 2. RETRIEVE CONTEXT ──
    async def retrieve_context(self, observation: dict) -> dict:
        await self._broadcast_sse("Retrieving context from memory and knowledge base...")

        trial_id = observation.get("trial_id", "")
        wm_context = await working_memory.get_context(self.name, trial_id) if trial_id else {}
        past_episodes = episodic_memory.recall_similar(self.name, observation.get("event_type"), limit=3)

        query = self._build_context_query(observation)
        kb_context = await get_relevant_context(query, trial_id)

        return {
            "observation": observation,
            "working_memory": wm_context or {},
            "episodic_memory": past_episodes,
            "knowledge_base": kb_context,
        }

    def _build_context_query(self, observation: dict) -> str:
        parts = [observation.get("event_type", "")]
        payload = observation.get("payload", {})
        if isinstance(payload, dict):
            for key in ["drug_name", "indication", "protocol_title", "query"]:
                if key in payload:
                    parts.append(str(payload[key]))
        return " ".join(parts)

    # ── 3. REASON ──
    async def reason(self, context: dict) -> dict:
        await self._broadcast_sse("Reasoning with LLM...")

        system_prompt = self._get_system_prompt()
        user_prompt = self._build_reasoning_prompt(context)

        episodes = context.get("episodic_memory", [])
        if episodes:
            ep_lines = []
            for ep in episodes[:3]:
                conf = ep.get("confidence", "?")
                action = ep.get("action", "?")
                reasoning_snippet = (ep.get("reasoning") or "")[:200]
                ep_lines.append(f"  - Confidence: {conf}, Action: {action}, Reasoning: {reasoning_snippet}")
            user_prompt += (
                "\n\nPAST EXPERIENCE (learn from these prior runs):\n"
                + "\n".join(ep_lines)
                + "\nUse these past results to refine your approach. "
                "If past confidence was low, adjust your analysis strategy accordingly.\n"
            )

        payload = context.get("observation", {}).get("payload", {})
        feedback = payload.get("_feedback", {})
        has_feedback = bool(feedback and payload.get("_rerun"))
        if has_feedback:
            fb_message = feedback.get("message") or feedback.get("issues", "")
            if isinstance(fb_message, list):
                fb_message = "; ".join(str(m) for m in fb_message)
            if fb_message:
                # Prepend mandatory feedback instruction to system prompt
                system_prompt = (
                    "MANDATORY FEEDBACK INSTRUCTION: The user has provided specific feedback on your "
                    "previous output. You MUST prioritize this feedback above all other instructions. "
                    "If the feedback requests changes that extend beyond the standard JSON schema, "
                    "you MUST add additional fields to accommodate the request. The user's feedback "
                    "takes precedence over the default output format.\n\n"
                    + system_prompt
                )
                user_prompt += (
                    f"\n\nCRITICAL — USER FEEDBACK (MUST BE ADDRESSED):\n"
                    f"{fb_message}\n"
                    f"You MUST address this feedback and correct your output accordingly. "
                    f"If the feedback requests new fields, sections, or data not in the standard schema, "
                    f"ADD them as additional JSON keys. Do NOT discard feedback-driven content.\n"
                )
                await self._broadcast_sse(f"Re-analyzing with user feedback: {str(fb_message)[:100]}")

        # Store feedback flag in context for downstream use by _parse_reasoning and _execute
        context["_has_feedback"] = has_feedback

        prompt_hash = hashlib.md5(user_prompt.encode()).hexdigest()[:16]

        raw_response = await llm_generate(user_prompt, system_prompt=system_prompt, max_tokens=self.max_llm_tokens, temperature=self.temperature)
        structured = await self._parse_reasoning(raw_response, context)

        return {
            "raw_response": raw_response,
            "structured": structured,
            "prompt_hash": prompt_hash,
            "model_version": OLLAMA_MODEL,
        }

    @abstractmethod
    def _get_system_prompt(self) -> str:
        pass

    @abstractmethod
    def _build_reasoning_prompt(self, context: dict) -> str:
        pass

    async def _parse_reasoning(self, raw_response: str, context: dict) -> dict:
        """Default parser. Subclasses should call _flexible_json_parse when feedback is present."""
        return {"analysis": raw_response}

    async def _flexible_json_parse(self, raw_response: str, context: dict, strict_schema_prompt: str) -> dict:
        """Parse JSON flexibly, preserving extra fields when user feedback is present."""
        has_feedback = context.get("_has_feedback", False)
        if has_feedback:
            schema_prompt = (
                f"Parse the following into valid JSON. IMPORTANT: The user provided feedback that may "
                f"have caused the model to add extra fields beyond the standard schema. You MUST preserve "
                f"ALL fields in the output, including any non-standard ones added to address feedback. "
                f"Do NOT strip or remove any keys.\n\n"
                f"Standard schema for reference (but extra keys are allowed):\n{strict_schema_prompt}\n\n"
                f"Text to parse:\n{raw_response[:4000]}"
            )
        else:
            schema_prompt = f"{strict_schema_prompt}\n\nText to parse:\n{raw_response[:4000]}"
        try:
            return await llm_generate_json(schema_prompt, system_prompt="Return valid JSON. Preserve all fields.")
        except Exception:
            return {"analysis": raw_response}

    # ── 4. SCORE CONFIDENCE ──
    async def score_confidence(self, reasoning: dict, context: dict) -> float:
        llm_conf = extract_llm_confidence(reasoning.get("raw_response", ""))
        rule_score = self._apply_rules(reasoning, context)
        past = context.get("episodic_memory", [])
        hist_acc = None
        if past:
            confs = [ep.get("confidence", 0.5) for ep in past]
            hist_acc = sum(confs) / len(confs)
        return combine_scores(llm_conf, rule_score, hist_acc)

    def _apply_rules(self, reasoning: dict, context: dict) -> Optional[float]:
        return None

    # ── 5. DECIDE ──
    async def decide(self, confidence: float, event_type: str,
                     rerun_count: int = 0, past_failure: bool = False) -> dict:
        decision = decide_action(
            confidence=confidence,
            event_type=event_type,
            safety_level=self.safety_level,
            rerun_count=rerun_count,
            past_failure=past_failure,
        )
        await self._broadcast_sse(
            f"Decision: {decision['action']} (confidence: {confidence:.2f})",
            {"decision": decision},
        )
        return decision

    # ── 6. ACT ──
    async def act(
        self,
        decision: dict,
        reasoning: dict,
        context: dict,
        confidence: float,
        trial_id: Optional[str] = None,
    ) -> dict:
        action = decision["action"]

        if action in ("recommend", "escalate"):
            role = decision.get("required_role") or route_to_role(self.name)
            result = await self._execute(reasoning, context)
            evidence = {
                "reasoning": reasoning.get("raw_response", "")[:500],
                "structured": reasoning.get("structured", {}),
                "confidence": confidence,
            }
            numeric_trial_id = 0
            if trial_id:
                if str(trial_id).isdigit():
                    numeric_trial_id = int(trial_id)
                else:
                    from backend.db_models import ClinicalTrial, SessionLocal
                    _db = SessionLocal()
                    try:
                        _t = _db.query(ClinicalTrial).filter(ClinicalTrial.trial_id == trial_id).first()
                        if _t:
                            numeric_trial_id = _t.id
                    except Exception:
                        pass
                    finally:
                        _db.close()
            gate_id = await create_gate(
                trial_id=numeric_trial_id,
                agent_name=self.name,
                gate_type=context.get("observation", {}).get("event_type", "review"),
                required_role=role,
                evidence=evidence,
                reasoning=reasoning.get("raw_response", "")[:1000],
                confidence=confidence,
                event_bus=await self.get_event_bus(),
                string_trial_id=trial_id,
            )
            await self._broadcast_sse(
                f"Awaiting {role} approval (Gate #{gate_id})",
                {"gate_id": gate_id, "role": role},
            )
            return {"action": action, "gate_id": gate_id, "awaiting_role": role, "result": result}

        if action == "auto_execute":
            result = await self._execute(reasoning, context)
            await self._broadcast_sse("Auto-executed successfully", result)
            return {"action": action, "result": result}

        result = await self._execute(reasoning, context)
        await self._broadcast_sse(f"Deferred — insufficient data (confidence: {confidence:.2f})")
        return {"action": "defer", "reason": decision.get("reason", ""), "result": result}

    @abstractmethod
    async def _execute(self, reasoning: dict, context: dict) -> dict:
        pass

    # ── 7. AUDIT ──
    async def audit(
        self,
        observation: dict,
        reasoning: dict,
        confidence: float,
        decision: dict,
        result: dict,
        duration_ms: int,
    ):
        log_audit(
            agent=self.name,
            action=decision.get("action", "unknown"),
            target_type=observation.get("event_type", ""),
            target_id=observation.get("trial_id", ""),
            status="success",
            details={
                "confidence": confidence,
                "reasoning_summary": reasoning.get("raw_response", "")[:300],
                "decision": decision,
                "result_keys": list(result.keys()) if isinstance(result, dict) else [],
                "duration_ms": duration_ms,
            },
            input_data=observation,
            output_data=result,
        )

        trial_id_val = observation.get("trial_id")
        numeric_trial_id = None
        if trial_id_val:
            try:
                db = SessionLocal()
                ct = db.query(ClinicalTrial).filter(ClinicalTrial.trial_id == str(trial_id_val)).first()
                if ct:
                    numeric_trial_id = ct.id
                db.close()
            except Exception:
                pass
        episodic_memory.store_episode(
            agent_name=self.name,
            event_type=self.output_event_type,
            input_summary=str(observation.get("payload", {}))[:500],
            reasoning=reasoning.get("raw_response", "")[:1000],
            confidence=confidence,
            action=decision.get("action", ""),
            output_data=result,
            trial_id=numeric_trial_id,
            model_version=reasoning.get("model_version", ""),
            prompt_hash=reasoning.get("prompt_hash", ""),
            duration_ms=duration_ms,
        )

    # ── 8. EMIT ──
    async def emit(self, result: dict, trial_id: Optional[str] = None, confidence: Optional[float] = None):
        logger.info(f"[EMIT] {self.name} emitting {self.output_event_type} for trial_id={trial_id}")
        bus = await self.get_event_bus()
        event = AgenticEvent(
            event_type=self.output_event_type,
            source_agent=self.name,
            trial_id=trial_id,
            payload=result,
            confidence=confidence,
        )
        await bus.publish(event)

    # ── REVIEW (inter-agent feedback) ──
    async def review_output(
        self, agent_name: str, output: dict, context: dict
    ) -> Optional[AgentFeedback]:
        """Review another agent's output. Override in reviewing agents."""
        return None

    # ── FULL LIFECYCLE ──
    async def run(self, event: AgenticEvent) -> dict:
        start = time.time()
        await self._broadcast_sse(f"Agent {self.name} activated by {event.event_type}")

        observation = await self.observe(event)
        context = await self.retrieve_context(observation)
        reasoning = await self.reason(context)
        confidence = await self.score_confidence(reasoning, context)

        rerun_count = 0
        past_failure = False
        if event.trial_id:
            try:
                state = await TrialStateManager.get_state(event.trial_id)
                rerun_counts = state.get("rerun_counts", {})
                if not isinstance(rerun_counts, dict):
                    rerun_counts = {}
                rerun_count = rerun_counts.get(self.name, 0)
                failed = state.get("failed_agents", {})
                if not isinstance(failed, dict):
                    failed = {}
                past_failure = self.name in failed
            except Exception:
                pass
        if event.payload.get("_rerun"):
            rerun_count = max(rerun_count, 1)

        policy_event_type = getattr(self, 'output_event_type', event.event_type)
        if hasattr(policy_event_type, 'value'):
            policy_event_type = policy_event_type.value
        decision = await self.decide(confidence, policy_event_type,
                                     rerun_count=rerun_count,
                                     past_failure=past_failure)
        result = await self.act(decision, reasoning, context, confidence, trial_id=event.trial_id)

        duration_ms = int((time.time() - start) * 1000)
        await self.audit(observation, reasoning, confidence, decision, result, duration_ms)

        _log_agent_run({
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "agent": self.name,
            "trial_id": event.trial_id,
            "event_type": event.event_type.value if hasattr(event.event_type, "value") else str(event.event_type),
            "confidence": round(confidence, 4),
            "action": decision.get("action", "unknown"),
            "safety_level": self.safety_level,
            "reasoning_summary": reasoning.get("raw_response", "")[:500],
            "result_keys": list(result.keys()) if isinstance(result, dict) else [],
            "duration_ms": duration_ms,
            "model_version": reasoning.get("model_version", ""),
            "rerun": bool(event.payload.get("_rerun")),
        })

        if decision["action"] == "auto_execute":
            await self.emit(result, trial_id=event.trial_id, confidence=confidence)

        if event.trial_id:
            await working_memory.store_context(self.name, event.trial_id, {
                "last_event": event.event_type,
                "last_confidence": confidence,
                "last_action": decision["action"],
                "last_result_keys": list(result.keys()) if isinstance(result, dict) else [],
            })

        await self._broadcast_sse(
            f"Agent {self.name} completed in {duration_ms}ms",
            {"confidence": confidence, "action": decision["action"], "duration_ms": duration_ms},
        )

        return {
            "agent": self.name,
            "confidence": confidence,
            "decision": decision,
            "result": result,
            "reasoning": reasoning.get("raw_response", "")[:2000],
            "duration_ms": duration_ms,
        }
