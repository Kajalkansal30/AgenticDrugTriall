"""
Orchestrator — The central AI OS supervisor.
Dynamically routes events based on trial state rather than a static map.
Supports parallel agent dispatch, inter-agent feedback loops,
and quality-based re-runs.
"""

import asyncio
import logging
from typing import Optional

from backend.event_bus import EventBus, AgenticEvent, EventType
from backend.agents.base_agent import BaseAgent
from backend.agents.trial_state import TrialStateManager
from backend.agents.feedback import (
    AgentFeedback, FeedbackType, Severity, get_reviewers_for,
)
from backend.agents.protocol_designer import ProtocolDesignerAgent
from backend.agents.site_selector import SiteSelectorAgent
from backend.agents.patient_matcher import PatientMatcherAgent
from backend.agents.enrollment_agent import EnrollmentAgent
from backend.agents.data_quality_agent import DataQualityAgent
from backend.agents.safety_monitor import SafetyMonitorAgent
from backend.agents.dsmb_agent import DSMBAgent
from backend.agents.regulatory_agent import RegulatoryAgent
from backend.agents.tmf_agent import TMFAgent
from backend.agents.postmarket_agent import PostMarketAgent
from backend.agents.analytics_agent import AnalyticsAgent
from backend.agents.governance_agent import GovernanceAgent
from backend.agents.fda_extractor import FDAExtractorAgent

logger = logging.getLogger("orchestrator")

EVENT_AGENT_MAP = {
    EventType.PROTOCOL_UPLOADED: "fda_extractor",
    EventType.PROTOCOL_ANALYZED: "site_selector",
    EventType.FDA_EXTRACTED: "protocol_designer",
    EventType.INSILICO_COMPLETE: "safety_monitor",
    EventType.SITES_RANKED: "patient_matcher",
    EventType.PATIENTS_MATCHED: "patient_matcher",
    EventType.PATIENTS_APPROVED: "enrollment_agent",
    EventType.SCREENING_COMPLETE: "recruitment_agent",
    EventType.SAFETY_SIGNAL: "safety_monitor",
    EventType.DATA_ANOMALY: "data_quality_agent",
    EventType.GATE_RESOLVED: "_handle_gate_resolved",
    EventType.DSMB_INTERIM: "dsmb_agent",
    EventType.REGULATORY_PREPARED: "regulatory_agent",
    EventType.TMF_INDEXED: "tmf_agent",
    EventType.POSTMARKET_SIGNAL: "postmarket_agent",
    EventType.ANALYSIS_COMPLETE: "analytics_agent",
    EventType.GOVERNANCE_CHECK: "governance_agent",
    EventType.AGENT_FEEDBACK: "_handle_feedback",
    EventType.AGENT_RERUN: "_handle_agent_rerun",
}


class Orchestrator:
    def __init__(self):
        self.agents: dict[str, BaseAgent] = {
            "fda_extractor": FDAExtractorAgent(),
            "protocol_designer": ProtocolDesignerAgent(),
            "site_selector": SiteSelectorAgent(),
            "patient_matcher": PatientMatcherAgent(),
            "enrollment_agent": EnrollmentAgent(),
            "data_quality_agent": DataQualityAgent(),
            "safety_monitor": SafetyMonitorAgent(),
            "dsmb_agent": DSMBAgent(),
            "regulatory_agent": RegulatoryAgent(),
            "tmf_agent": TMFAgent(),
            "postmarket_agent": PostMarketAgent(),
            "analytics_agent": AnalyticsAgent(),
            "governance_agent": GovernanceAgent(),
        }
        self._sse_callbacks: list = []
        self._running = False
        self._continuous_tasks: list[asyncio.Task] = []

    def register_agent(self, name: str, agent: BaseAgent):
        self.agents[name] = agent
        for cb in self._sse_callbacks:
            agent.register_sse_callback(cb)

    def register_sse_callback(self, callback):
        self._sse_callbacks.append(callback)
        for agent in self.agents.values():
            agent.register_sse_callback(callback)

    async def _broadcast_sse(self, message: str, data: Optional[dict] = None):
        for cb in self._sse_callbacks:
            try:
                await cb({
                    "agent": "orchestrator",
                    "message": message,
                    "data": data or {},
                })
            except Exception:
                pass

    # ── Dynamic routing ──

    async def handle_event(self, event: AgenticEvent) -> Optional[dict]:
        if event.event_type in (EventType.GATE_PENDING, EventType.TRIAL_COMPLETE):
            return None

        logger.info(f"[ORCH] handle_event: type={event.event_type}, trial_id={event.trial_id}, source={event.source_agent}")
        agent_key = EVENT_AGENT_MAP.get(event.event_type)

        if agent_key == "_handle_gate_resolved":
            return await self._handle_gate_resolved(event)
        if agent_key == "_handle_feedback":
            return await self._handle_feedback(event)
        if agent_key == "_handle_agent_rerun":
            return await self._handle_agent_rerun(event)

        trial_id = event.trial_id
        if trial_id and not trial_id.startswith("TRIAL-"):
            logger.debug(f"[ORCH] Skipping event with non-standard trial_id: {trial_id}")
            return None

        if trial_id:
            state = await TrialStateManager.get_state(trial_id)
            if state.get("status") == "complete":
                logger.info(f"[ORCH] Pipeline already complete for {trial_id}, skipping {event.event_type}")
                return None

            next_agents = await TrialStateManager.get_next_agents(trial_id)
            if next_agents:
                logger.info(f"[ORCH] Dispatching for {trial_id}: {next_agents}")
                return await self._dispatch_agents(next_agents, event)
            else:
                logger.info(f"[ORCH] No next agents for {trial_id}, skipping {event.event_type}")
                return None

        if agent_key and agent_key in self.agents:
            return await self._dispatch_single(agent_key, event)

        logger.info(f"[ORCH] No agent for event: {event.event_type}")
        return None

    async def _dispatch_agents(self, agent_names: list[str], event: AgenticEvent) -> dict:
        if len(agent_names) == 1:
            return await self._dispatch_single(agent_names[0], event)

        await self._broadcast_sse(
            f"Dispatching {len(agent_names)} agents in parallel: {agent_names}",
            {"agents": agent_names, "trial_id": event.trial_id},
        )

        tasks = []
        dispatched_names = []
        for name in agent_names:
            agent = self.agents.get(name)
            if agent:
                tasks.append(self._run_agent_with_tracking(name, agent, event))
                dispatched_names.append(name)

        results = await asyncio.gather(*tasks, return_exceptions=True)
        combined = {}
        for name, result in zip(dispatched_names, results):
            if isinstance(result, Exception):
                logger.error(f"[ORCH] Agent {name} failed: {result}")
                if event.trial_id:
                    await TrialStateManager.mark_agent_failed(event.trial_id, name, str(result))
                combined[name] = {"error": str(result)}
            else:
                combined[name] = result

        if event.trial_id:
            for name, result in combined.items():
                if not isinstance(result, dict) or "error" in result:
                    continue
                try:
                    await self._run_reviewers(name, result, event)
                except Exception as rev_err:
                    logger.warning(f"[ORCH] Reviewer for {name} failed: {rev_err}")
            await self._advance_pipeline(event.trial_id, event)

        return combined

    async def _dispatch_single(self, agent_key: str, event: AgenticEvent) -> Optional[dict]:
        agent = self.agents.get(agent_key)
        if not agent:
            logger.error(f"[ORCH] Agent not found: {agent_key}")
            return None

        await self._broadcast_sse(
            f"Routing {event.event_type} -> {agent_key}",
            {"event_type": event.event_type, "target_agent": agent_key},
        )

        try:
            result = await self._run_agent_with_tracking(agent_key, agent, event)
        except Exception as e:
            logger.error(f"[ORCH] Agent {agent_key} failed in dispatch_single: {e}")
            if event.trial_id:
                await self._advance_pipeline(event.trial_id, event)
            return {"error": str(e)}

        if event.trial_id:
            try:
                await self._run_reviewers(agent_key, result, event)
            except Exception as rev_err:
                logger.warning(f"[ORCH] Reviewer for {agent_key} failed: {rev_err}")
            await self._advance_pipeline(event.trial_id, event)

        return result

    async def _run_agent_with_tracking(
        self, name: str, agent: BaseAgent, event: AgenticEvent
    ) -> dict:
        logger.info(f"[ORCH] _run_agent_with_tracking: agent={name}, trial_id={event.trial_id}")
        if event.trial_id:
            await TrialStateManager.mark_agent_running(event.trial_id, name)

        try:
            result = await agent.run(event)
        except Exception as e:
            if event.trial_id:
                await TrialStateManager.mark_agent_failed(event.trial_id, name, str(e))
            raise

        if event.trial_id:
            logger.info(f"[ORCH] mark_agent_complete: trial_id={event.trial_id}, agent={name}")
            await TrialStateManager.mark_agent_complete(event.trial_id, name, result)

            if name == "fda_extractor":
                await self._auto_detect_phase(event.trial_id, result)
            elif name == "protocol_designer":
                await self._persist_criteria(event.trial_id, result)

        return result

    async def _auto_detect_phase(self, trial_id: str, fda_result: dict):
        """After fda_extractor completes, detect phase from output and reconfigure pipeline."""
        act_result = fda_result.get("result", {})
        exec_data = act_result.get("result", act_result)

        study_phase = (
            exec_data.get("study_phase")
            or exec_data.get("fda_1571", {}).get("study_phase")
            or ""
        )
        logger.info(f"[ORCH] Phase detection for {trial_id}: study_phase='{study_phase}'")

        if not study_phase:
            logger.info(f"[ORCH] No study_phase found in fda_extractor output for {trial_id}")
            return

        import re
        clean_phase = re.sub(r'\(cid:\d+\)', '', study_phase).strip()
        clean_phase = re.sub(r'\s+', ' ', clean_phase)

        phase_map = {
            "phase 1": "PHASE_I", "phase i": "PHASE_I", "1": "PHASE_I",
            "phase 2": "PHASE_II", "phase ii": "PHASE_II", "2": "PHASE_II",
            "phase 3": "PHASE_III", "phase iii": "PHASE_III", "3": "PHASE_III",
            "phase 4": "PHASE_IV", "phase iv": "PHASE_IV", "4": "PHASE_IV",
            "phase 1/phase 2": "PHASE_II", "phase 1/2": "PHASE_II",
            "phase 2/phase 3": "PHASE_III", "phase 2/3": "PHASE_III",
        }

        detected = phase_map.get(clean_phase.lower().strip())
        if not detected:
            phase_match = re.search(r'phase\s*([1-4]|i{1,3}|iv)', clean_phase, re.IGNORECASE)
            if phase_match:
                raw = phase_match.group(1).upper()
                roman = {"I": "PHASE_I", "II": "PHASE_II", "III": "PHASE_III", "IV": "PHASE_IV"}
                detected = roman.get(raw) or phase_map.get(raw.lower()) or f"PHASE_{raw}"
                if detected not in ("PHASE_I", "PHASE_II", "PHASE_III", "PHASE_IV"):
                    detected = phase_map.get(f"phase {raw.lower()}")
        if detected:
            await TrialStateManager.update_phase(trial_id, detected)
            logger.info(f"[ORCH] Phase detected for {trial_id}: {study_phase} -> {detected}")
            await self._broadcast_sse(
                f"Phase auto-detected from PDF: {study_phase} → {detected}",
                {"trial_id": trial_id, "detected_phase": detected, "raw": study_phase},
            )

            drug = exec_data.get("drug_name") or exec_data.get("fda_1571", {}).get("drug_name")
            indication = exec_data.get("indication") or exec_data.get("fda_1571", {}).get("indication")
            title = exec_data.get("protocol_title") or exec_data.get("fda_1571", {}).get("protocol_title")

            fda_1571_data = exec_data.get("fda_1571", {})
            fda_1572_data = exec_data.get("fda_1572", {})

            from backend.db_models import ClinicalTrial, SessionLocal
            db = SessionLocal()
            try:
                trial = db.query(ClinicalTrial).filter(
                    ClinicalTrial.trial_id == trial_id
                ).first()
                if trial:
                    trial.phase = detected
                    if drug:
                        trial.drug_name = drug
                    if indication:
                        trial.indication = indication
                    if title:
                        trial.protocol_title = title
                    if fda_1571_data:
                        trial.fda_1571 = fda_1571_data
                    if fda_1572_data:
                        trial.fda_1572 = fda_1572_data
                    db.commit()
                    logger.info(f"[ORCH] Updated DB for {trial_id}: phase={detected}, drug={drug}, indication={indication}, fda_1571={bool(fda_1571_data)}, fda_1572={bool(fda_1572_data)}")
            except Exception as e:
                logger.warning(f"[ORCH] Failed to update trial DB record: {e}")
                db.rollback()
            finally:
                db.close()
        else:
            logger.warning(f"[ORCH] Could not map study_phase '{study_phase}' to a known phase")

    async def _persist_criteria(self, trial_id: str, proto_result: dict):
        """Save protocol_designer criteria (screening, inclusion, exclusion) to PostgreSQL."""
        act_result = proto_result.get("result", {})
        exec_data = act_result.get("result", act_result)
        proto_data = exec_data.get("protocol_data", exec_data)

        criteria = {
            "screening_criteria": proto_data.get("screening_criteria", []),
            "inclusion_criteria": proto_data.get("inclusion_criteria", []),
            "exclusion_criteria": proto_data.get("exclusion_criteria", []),
        }

        total = sum(len(v) for v in criteria.values())
        if total == 0:
            logger.warning(f"[ORCH] No criteria found in protocol_designer output for {trial_id}")
            return

        from backend.db_models import ClinicalTrial, SessionLocal
        db = SessionLocal()
        try:
            trial = db.query(ClinicalTrial).filter(ClinicalTrial.trial_id == trial_id).first()
            if trial:
                trial.criteria = criteria
                db.commit()
                logger.info(
                    f"[ORCH] Persisted criteria to DB for {trial_id}: "
                    f"screening={len(criteria['screening_criteria'])}, "
                    f"inclusion={len(criteria['inclusion_criteria'])}, "
                    f"exclusion={len(criteria['exclusion_criteria'])}"
                )
        except Exception as e:
            logger.warning(f"[ORCH] Failed to persist criteria: {e}")
            db.rollback()
        finally:
            db.close()

    # ── Feedback loops ──

    async def _run_reviewers(self, agent_name: str, output: dict, event: AgenticEvent):
        reviewer_names = get_reviewers_for(agent_name)
        for reviewer_name in reviewer_names:
            reviewer = self.agents.get(reviewer_name)
            if not reviewer:
                continue
            if reviewer_name not in (await TrialStateManager.get_state(event.trial_id)).get("completed_agents", []):
                continue

            try:
                feedback = await reviewer.review_output(
                    agent_name, output,
                    {"trial_id": event.trial_id, "event_type": event.event_type},
                )
            except Exception as e:
                logger.error(f"[ORCH] Reviewer {reviewer_name} error: {e}")
                continue

            if feedback and isinstance(feedback, AgentFeedback):
                await TrialStateManager.add_feedback(event.trial_id, feedback.to_dict())
                await self._broadcast_sse(
                    f"Feedback from {reviewer_name} -> {agent_name}: {feedback.feedback_type.value}",
                    feedback.to_dict(),
                )

                if feedback.requires_rerun():
                    await self._request_rerun(agent_name, feedback, event)

    async def _request_rerun(self, agent_name: str, feedback: AgentFeedback, original_event: AgenticEvent):
        trial_id = original_event.trial_id
        if not trial_id:
            return

        can_rerun = await TrialStateManager.record_rerun(trial_id, agent_name)
        if not can_rerun:
            await self._broadcast_sse(
                f"Max re-runs reached for {agent_name}, proceeding with current output",
                {"agent": agent_name, "trial_id": trial_id},
            )
            return

        await self._broadcast_sse(
            f"Re-running {agent_name} with feedback from {feedback.from_agent}",
            {"agent": agent_name, "feedback": feedback.to_dict()},
        )

        rerun_event = AgenticEvent(
            event_type=EventType.AGENT_RERUN,
            source_agent="orchestrator",
            trial_id=trial_id,
            payload={
                **original_event.payload,
                "_feedback": feedback.to_dict(),
                "_rerun": True,
            },
        )

        agent = self.agents.get(agent_name)
        if agent:
            result = await self._run_agent_with_tracking(agent_name, agent, rerun_event)
            return result

    async def _handle_feedback(self, event: AgenticEvent) -> Optional[dict]:
        payload = event.payload
        target_agent = payload.get("to_agent")
        if not target_agent or not event.trial_id:
            return None

        fb = AgentFeedback(
            from_agent=payload.get("from_agent", "unknown"),
            to_agent=target_agent,
            trial_id=event.trial_id,
            feedback_type=FeedbackType(payload.get("feedback_type", "quality_low")),
            issues=payload.get("issues", []),
            suggested_fix=payload.get("suggested_fix", ""),
            severity=Severity(payload.get("severity", "medium")),
        )

        await TrialStateManager.add_feedback(event.trial_id, fb.to_dict())
        if fb.requires_rerun():
            await self._request_rerun(target_agent, fb, event)
        return {"status": "feedback_processed", "feedback": fb.to_dict()}

    async def _handle_agent_rerun(self, event: AgenticEvent) -> Optional[dict]:
        """Handle user-triggered rerun of a specific agent with feedback."""
        payload = event.payload
        agent_name = payload.get("agent_name")
        trial_id = event.trial_id
        feedback = payload.get("_feedback", {})

        if not agent_name or not trial_id:
            logger.warning(f"[ORCH] agent.rerun missing agent_name or trial_id")
            return None

        agent = self.agents.get(agent_name)
        if not agent:
            logger.warning(f"[ORCH] agent.rerun: unknown agent {agent_name}")
            return None

        logger.info(f"[ORCH] Handling agent rerun: {agent_name} for {trial_id} "
                     f"(feedback: {feedback.get('message', '')[:80]})")

        state = await TrialStateManager.get_state(trial_id)
        completed = state.get("completed_agents", [])
        if agent_name in completed:
            completed.remove(agent_name)
            state["completed_agents"] = completed
            await TrialStateManager.save_state(trial_id, state)
            logger.info(f"[ORCH] Removed {agent_name} from completed for rerun")

        # Clear any pending gates for this agent (they were rejected)
        pending = state.get("pending_gates", [])
        gate_id_from_payload = payload.get("gate_id")
        if gate_id_from_payload:
            await TrialStateManager.resolve_gate(trial_id, gate_id_from_payload)
            logger.info(f"[ORCH] Cleared rejected gate #{gate_id_from_payload} for rerun")
        else:
            for pg in pending:
                if pg.get("agent") == agent_name:
                    await TrialStateManager.resolve_gate(trial_id, pg["gate_id"])
                    logger.info(f"[ORCH] Cleared pending gate #{pg['gate_id']} for {agent_name} rerun")

        # Rebuild the accumulated context from all previous agents' outputs
        accumulated = dict(payload)
        for prev_agent, output in state.get("agent_outputs", {}).items():
            if prev_agent == agent_name:
                continue
            result_data = output.get("result", output)
            if isinstance(result_data, dict):
                accumulated[f"{prev_agent}_output"] = result_data

        for state_key in ("patients", "safety_data", "data_entries", "interim_data",
                          "ctgov_sites", "pdf_path", "protocol_text"):
            if state_key not in accumulated and state_key in state:
                accumulated[state_key] = state[state_key]

        logger.info(f"[ORCH] Rerun context for {agent_name}: "
                     f"{len(accumulated)} payload keys, "
                     f"prev_agents={[k for k in accumulated if k.endswith('_output')]}")

        if feedback:
            import time as _time
            await TrialStateManager.add_feedback(trial_id, {
                "agent": agent_name,
                "type": "user_feedback",
                "message": feedback.get("message", "")[:500],
                "resolved_by": feedback.get("resolved_by", "user"),
                "timestamp": _time.time(),
            })

        await TrialStateManager.mark_agent_running(trial_id, agent_name)

        allowed = await TrialStateManager.record_rerun(trial_id, agent_name)
        if not allowed:
            logger.warning(f"[ORCH] Max reruns exceeded for {agent_name} on {trial_id}")
            await TrialStateManager.mark_agent_complete(trial_id, agent_name, {
                "status": "max_reruns_exceeded",
                "message": f"Agent {agent_name} has exceeded the maximum number of reruns",
            })
            await self._broadcast_sse(
                f"Agent {agent_name} has reached maximum rerun limit — escalating to human review",
                {"agent": agent_name, "trial_id": trial_id, "max_reruns": True},
            )
            return {"status": "max_reruns_exceeded", "agent": agent_name}

        try:
            rerun_event = AgenticEvent(
                event_type=EventType.AGENT_RERUN,
                source_agent="user_feedback",
                trial_id=trial_id,
                payload={
                    **accumulated,
                    "_rerun": True,
                    "_feedback": feedback,
                },
            )
            result = await agent.run(rerun_event)
            await TrialStateManager.mark_agent_complete(trial_id, agent_name, result)
            logger.info(f"[ORCH] Agent rerun complete: {agent_name} for {trial_id}")

            await self._advance_pipeline(trial_id, event)
            return {"status": "rerun_complete", "agent": agent_name, "result": result}
        except Exception as e:
            logger.error(f"[ORCH] Agent rerun failed: {agent_name} for {trial_id}: {e}")
            await TrialStateManager.mark_agent_failed(trial_id, agent_name, str(e))
            return {"status": "rerun_failed", "agent": agent_name, "error": str(e)}

    # ── Post-pipeline review & recovery ──

    async def _post_pipeline_review_sweep(self, trial_id: str, event: AgenticEvent):
        """After all agents complete, run reviewers that couldn't run inline."""
        state = await TrialStateManager.get_state(trial_id)
        completed = state.get("completed_agents", [])
        agent_outputs = state.get("agent_outputs", {})
        rerun_triggered = False

        await self._broadcast_sse(
            f"Running post-pipeline review sweep for {trial_id}",
            {"trial_id": trial_id, "phase": "post_pipeline_review"},
        )

        for agent_name in list(completed):
            reviewer_names = get_reviewers_for(agent_name)
            for rev_name in reviewer_names:
                if rev_name not in completed:
                    continue
                reviewer = self.agents.get(rev_name)
                if not reviewer:
                    continue

                try:
                    feedback = await reviewer.review_output(
                        agent_name, agent_outputs.get(agent_name, {}),
                        {"trial_id": trial_id, "event_type": "post_pipeline_review"},
                    )
                except Exception as e:
                    logger.error(f"[ORCH] Post-pipeline reviewer {rev_name} error: {e}")
                    continue

                if feedback and isinstance(feedback, AgentFeedback):
                    await TrialStateManager.add_feedback(trial_id, feedback.to_dict())
                    await self._broadcast_sse(
                        f"Post-pipeline feedback: {rev_name} → {agent_name}: {feedback.feedback_type.value}",
                        feedback.to_dict(),
                    )
                    if feedback.requires_rerun():
                        rerun_triggered = True
                        await self._request_rerun(agent_name, feedback, event)

        if rerun_triggered:
            logger.info(f"[ORCH] Post-pipeline re-runs triggered for {trial_id}")
        return rerun_triggered

    @staticmethod
    def _estimate_quality(output: dict) -> int:
        """Estimate output quality by counting non-empty data fields."""
        return _estimate_output_quality(output)

    async def _recover_deferred_agents(self, trial_id: str, event: AgenticEvent):
        """Re-run deferred agents with enriched context from all completed agents."""
        state = await TrialStateManager.get_state(trial_id)
        agent_outputs = state.get("agent_outputs", {})

        def _is_deferred(out: dict) -> bool:
            if out.get("action") == "defer":
                return True
            if out.get("decision", {}).get("action") == "defer":
                return True
            result = out.get("result", {})
            if isinstance(result, dict) and result.get("action") == "defer":
                return True
            return False

        deferred = [
            name for name, out in agent_outputs.items()
            if _is_deferred(out)
            and state.get("rerun_counts", {}).get(name, 0) == 0
        ]

        if not deferred:
            return

        logger.info(f"[ORCH] Deferred recovery: found {len(deferred)} deferred agents: {deferred}")
        await self._broadcast_sse(
            f"Recovering {len(deferred)} deferred agent(s) with enriched context: {deferred}",
            {"trial_id": trial_id, "deferred_agents": deferred},
        )

        enriched_payload = {}
        for name, out in agent_outputs.items():
            if not _is_deferred(out):
                result_data = out.get("result", out)
                if isinstance(result_data, dict):
                    enriched_payload[f"{name}_output"] = result_data
        enriched_payload["_recovery_attempt"] = True

        for state_key in ("patients", "safety_data", "data_entries", "interim_data", "ctgov_sites"):
            if state_key in state:
                enriched_payload[state_key] = state[state_key]

        for agent_name in deferred:
            agent = self.agents.get(agent_name)
            if not agent:
                continue

            can_rerun = await TrialStateManager.record_rerun(trial_id, agent_name)
            if not can_rerun:
                continue

            previous_output = agent_outputs.get(agent_name, {})

            await self._broadcast_sse(
                f"Re-running deferred agent {agent_name} with enriched context from {len(enriched_payload)} sources",
                {"agent": agent_name, "trial_id": trial_id, "_rerun": True},
            )

            recovery_event = AgenticEvent(
                event_type=EventType.AGENT_RERUN,
                source_agent="orchestrator",
                trial_id=trial_id,
                payload={
                    **enriched_payload,
                    "_feedback": {
                        "from_agent": "orchestrator",
                        "to_agent": agent_name,
                        "feedback_type": "rerun_requested",
                        "issues": ["Previous run deferred due to low confidence"],
                        "suggested_fix": "Additional context from all completed agents is now available",
                        "severity": "medium",
                    },
                },
            )
            new_result = await self._run_agent_with_tracking(agent_name, agent, recovery_event)

            new_inner = (new_result or {}).get("result", {})
            if isinstance(new_inner, dict):
                new_inner = new_inner.get("result", new_inner)
            prev_inner = previous_output.get("result", {})
            if isinstance(prev_inner, dict):
                prev_inner = prev_inner.get("result", prev_inner)

            new_quality = _estimate_output_quality(new_inner)
            prev_quality = _estimate_output_quality(prev_inner)

            if new_quality < prev_quality:
                logger.warning(
                    f"[ORCH] Recovery result for {agent_name} worse than original "
                    f"(new={new_quality}, prev={prev_quality}) — restoring original"
                )
                await TrialStateManager.mark_agent_complete(
                    trial_id, agent_name, previous_output
                )

    # ── Pipeline advancement ──

    async def _advance_pipeline(self, trial_id: str, event: AgenticEvent):
        """After an agent completes, check if the next step can start."""
        logger.info(f"[ORCH] _advance_pipeline: trial_id={trial_id}")
        next_agents = await TrialStateManager.get_next_agents(trial_id)
        if not next_agents:
            state = await TrialStateManager.get_state(trial_id)
            if state.get("status") == "complete":
                rerun_triggered = await self._post_pipeline_review_sweep(trial_id, event)

                await self._recover_deferred_agents(trial_id, event)

                from backend.db_models import ClinicalTrial, SessionLocal
                db = SessionLocal()
                try:
                    trial = db.query(ClinicalTrial).filter(ClinicalTrial.trial_id == trial_id).first()
                    if trial:
                        trial.status = "complete"
                        db.commit()
                        logger.info(f"[ORCH] Trial {trial_id} DB status -> complete")
                except Exception as e:
                    logger.warning(f"[ORCH] Failed to update trial status: {e}")
                    db.rollback()
                finally:
                    db.close()

                await self._broadcast_sse(
                    f"Trial {trial_id} pipeline complete!",
                    {"trial_id": trial_id, "status": "complete"},
                )
                bus = await EventBus.get_instance()
                await bus.publish(AgenticEvent(
                    event_type=EventType.TRIAL_COMPLETE,
                    source_agent="orchestrator",
                    trial_id=trial_id,
                    payload={"status": "complete"},
                ))
            return

        state = await TrialStateManager.get_state(trial_id)
        accumulated = dict(event.payload)
        for agent_name, output in state.get("agent_outputs", {}).items():
            result_data = output.get("result", output)
            if isinstance(result_data, dict):
                accumulated[f"{agent_name}_output"] = result_data

        for state_key in ("patients", "safety_data", "data_entries", "interim_data", "ctgov_sites"):
            if state_key not in accumulated and state_key in state:
                accumulated[state_key] = state[state_key]

        if "patients" not in accumulated and "protocol_designer" in state.get("completed_agents", []):
            try:
                from backend.integrations.data_router import fetch_all_trial_data
                from backend.agents.deid_agent import DeIDAgent

                proto_out = accumulated.get("protocol_designer_output", {})
                proto_result = proto_out.get("result", proto_out) if proto_out else {}
                proto_data = proto_result.get("protocol_data", proto_result)
                criteria = {
                    "screening": proto_data.get("screening_criteria", []),
                    "inclusion": proto_data.get("inclusion_criteria", []),
                    "exclusion": proto_data.get("exclusion_criteria", []),
                }

                fda_out = accumulated.get("fda_extractor_output", {})
                fda_result = fda_out.get("result", fda_out) if fda_out else {}
                fda_1571 = fda_result.get("fda_1571", {})
                drug_name = fda_1571.get("drug_name", "")
                indication = fda_1571.get("indication", "")
                phase = fda_1571.get("study_phase", "")

                await self._broadcast_sse(
                    f"Fetching clinical data from real APIs (OpenFDA, ClinicalTrials.gov)...",
                    {"trial_id": trial_id, "agent": "data_router", "action": "fetching"},
                )

                drug_class_terms = await _get_drug_class_terms_dynamic(drug_name)
                all_data = await fetch_all_trial_data(
                    drug_name=drug_name,
                    indication=indication,
                    phase=phase,
                    criteria=criteria,
                    drug_class_terms=drug_class_terms,
                )

                deid = DeIDAgent()
                deid_input = {
                    "patients": all_data["patients"],
                    "safety_data": all_data["safety_data"],
                    "data_entries": all_data["data_entries"],
                    "interim_data": all_data["interim_data"],
                }
                deid_result = deid.deidentify_all(deid_input)
                accumulated["patients"] = deid_result["patients"]
                accumulated["safety_data"] = deid_result["safety_data"]
                accumulated["data_entries"] = deid_result["data_entries"]
                accumulated["interim_data"] = deid_result["interim_data"]
                accumulated["deid_summary"] = deid_result["deid_summary"]
                accumulated["data_sources"] = all_data.get("data_sources", {})

                if all_data.get("ctgov_sites"):
                    accumulated["ctgov_sites"] = all_data["ctgov_sites"]

                apis_used = all_data.get("data_sources", {}).get("apis_used", [])
                logger.info(f"[ORCH] Data injection complete — sources: {apis_used}, "
                            f"{deid_result['deid_summary']['patients_processed']} patients, "
                            f"{deid_result['deid_summary']['fields_redacted']} PII fields redacted")

                trial_state = await TrialStateManager.get_state(trial_id)
                trial_state["patients"] = deid_result["patients"]
                trial_state["safety_data"] = deid_result["safety_data"]
                trial_state["data_entries"] = deid_result["data_entries"]
                trial_state["interim_data"] = deid_result["interim_data"]
                trial_state["data_sources"] = all_data.get("data_sources", {})
                if all_data.get("ctgov_sites"):
                    trial_state["ctgov_sites"] = all_data["ctgov_sites"]
                await TrialStateManager.save_state(trial_id, trial_state)
                logger.info(f"[ORCH] Persisted {len(deid_result['patients'])} patients, "
                            f"safety_data ({len(deid_result['safety_data'].get('adverse_events', []))} AEs), "
                            f"and data_entries ({len(deid_result['data_entries'])} entries) to trial state")

                await TrialStateManager.mark_agent_complete(
                    trial_id, "deid_agent",
                    {"action": "auto_execute", "confidence": 1.0, "result": deid_result["deid_summary"]},
                )

                source_label = ", ".join(apis_used) if apis_used else "synthetic"
                await self._broadcast_sse(
                    f"Data injection complete [{source_label}]: "
                    f"{deid_result['deid_summary']['patients_processed']} patients, "
                    f"{len(deid_result['safety_data'].get('adverse_events', []))} AEs, "
                    f"{deid_result['deid_summary']['fields_redacted']} PII fields redacted",
                    {
                        "trial_id": trial_id,
                        "agent": "deid_agent",
                        "action": "auto_execute",
                        "confidence": 1.0,
                        "deid_summary": deid_result["deid_summary"],
                        "data_sources": all_data.get("data_sources", {}),
                    },
                )

                for rerun_name, rerun_data in [
                    ("safety_monitor", deid_result["safety_data"]),
                    ("data_quality_agent", deid_result["data_entries"]),
                ]:
                    try:
                        rerun_agent = self.agents.get(rerun_name)
                        if rerun_agent:
                            rerun_accumulated = dict(accumulated)
                            if rerun_name == "data_quality_agent":
                                rerun_accumulated["data_entries"] = rerun_data
                                rerun_accumulated["entries"] = rerun_data
                            rerun_event = AgenticEvent(
                                event_type=EventType.AGENT_RERUN,
                                source_agent="orchestrator",
                                trial_id=trial_id,
                                payload=rerun_accumulated,
                            )
                            result = await rerun_agent.run(rerun_event)
                            await TrialStateManager.mark_agent_complete(trial_id, rerun_name, result)
                            logger.info(f"[ORCH] Re-dispatched {rerun_name} with real data")
                    except Exception as re_err:
                        logger.warning(f"[ORCH] Re-dispatch {rerun_name} failed: {re_err}")

            except Exception as e:
                logger.warning(f"[ORCH] Failed to fetch/inject trial data: {e}")
                import traceback
                traceback.print_exc()

        continuation = AgenticEvent(
            event_type=event.event_type,
            source_agent="orchestrator",
            trial_id=trial_id,
            payload=accumulated,
        )
        await self._dispatch_agents(next_agents, continuation)

    # ── Gate handling ──

    async def _handle_gate_resolved(self, event: AgenticEvent) -> Optional[dict]:
        payload = event.payload
        gate_type = payload.get("gate_type", "")
        approved = payload.get("approved", False)
        gate_id = payload.get("gate_id")

        if event.trial_id and gate_id:
            await TrialStateManager.resolve_gate(event.trial_id, gate_id)

        if not approved:
            logger.info(f"[ORCH] Gate rejected: {gate_type} — pipeline halted at this stage")
            return {"status": "gate_rejected", "gate_type": gate_type}

        next_event_map = {
            EventType.PATIENTS_MATCHED: EventType.PATIENTS_APPROVED,
            EventType.ENROLLMENT_INITIATED: "enrollment.confirmed",
            EventType.REGULATORY_PREPARED: "regulatory.approved",
            EventType.FDA_EXTRACTED: "fda.approved",
        }

        next_type = next_event_map.get(gate_type)
        if next_type:
            bus = await EventBus.get_instance()
            continuation = AgenticEvent(
                event_type=next_type,
                source_agent="orchestrator",
                trial_id=event.trial_id,
                payload=payload.get("original_evidence", {}),
            )
            await bus.publish(continuation)
            return {"status": "pipeline_resumed", "next_event": next_type}

        if event.trial_id:
            await self._advance_pipeline(event.trial_id, event)
            return {"status": "pipeline_advanced"}

        return {"status": "gate_resolved_no_continuation"}

    # ── Lifecycle ──

    async def start(self):
        self._running = True
        bus = await EventBus.get_instance()
        logger.info("[ORCH] Starting orchestrator event consumer")

        consumer_task = asyncio.create_task(
            bus.consume("orchestrator_main", self.handle_event)
        )

        dq_agent: DataQualityAgent = self.agents["data_quality_agent"]
        sm_agent: SafetyMonitorAgent = self.agents["safety_monitor"]
        self._continuous_tasks = [
            asyncio.create_task(dq_agent.run_continuous()),
            asyncio.create_task(sm_agent.run_continuous()),
            consumer_task,
        ]

        logger.info("[ORCH] All agent loops started")

    async def stop(self):
        self._running = False
        for task in self._continuous_tasks:
            task.cancel()
        logger.info("[ORCH] Orchestrator stopped")

    def get_agent_statuses(self) -> list[dict]:
        return [
            {
                "name": name,
                "description": agent.description,
                "safety_level": agent.safety_level,
                "output_event": agent.output_event_type,
            }
            for name, agent in self.agents.items()
        ]

    async def trigger_agent(self, agent_name: str, payload: dict, trial_id: Optional[str] = None) -> dict:
        agent = self.agents.get(agent_name)
        if not agent:
            return {"error": f"Agent '{agent_name}' not found"}
        event = AgenticEvent(
            event_type=f"manual.{agent_name}",
            source_agent="user",
            trial_id=trial_id,
            payload=payload,
        )
        return await agent.run(event)


def _estimate_output_quality(output: dict) -> int:
    """Score output quality by counting non-empty data fields."""
    if not output or not isinstance(output, dict):
        return 0
    score = 0
    for v in output.values():
        if isinstance(v, list) and len(v) > 0:
            score += len(v)
        elif isinstance(v, dict) and len(v) > 0:
            score += len(v)
        elif isinstance(v, str) and v and v not in ("", "N/A", "unknown"):
            score += 1
        elif isinstance(v, (int, float)) and v > 0:
            score += 1
    return score


async def _get_drug_class_terms_dynamic(drug_name: str) -> list[str]:
    """Dynamically find related drug class terms via OpenFDA label API.

    Queries OpenFDA for the drug's pharmacological class, then finds
    other marketed drugs in the same class. No hardcoded drug maps.
    """
    if not drug_name or drug_name.lower() in ("unknown", "n/a", ""):
        return []

    try:
        from backend.integrations.openfda.client import fetch_drug_class
        label_info = await fetch_drug_class(drug_name)

        if label_info.get("found") and label_info.get("class_terms"):
            logger.info(
                f"[ORCH] Dynamic drug class lookup for '{drug_name}': "
                f"classes={label_info.get('pharm_classes', [])}, "
                f"related_drugs={label_info['class_terms']}"
            )
            return label_info["class_terms"]

        if label_info.get("found"):
            logger.info(f"[ORCH] Drug label found for '{drug_name}' but no class drugs discovered")
            return []

    except Exception as e:
        logger.warning(f"[ORCH] OpenFDA drug class lookup failed for '{drug_name}': {e}")

    logger.info(f"[ORCH] No OpenFDA class data for '{drug_name}', no fallback terms available")
    return []
