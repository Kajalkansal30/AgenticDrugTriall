"""
DataQualityAgent — CONTINUOUS LOOP agent.
Scans incoming eCRF entries every 30s for anomalies, auto-generates SDV queries.
Also reviews patient_matcher and enrollment_agent outputs for data completeness.
"""

import asyncio
import logging
from typing import Optional

from backend.agents.base_agent import BaseAgent
from backend.agents.feedback import AgentFeedback, FeedbackType, Severity
from backend.event_bus import EventBus, AgenticEvent, EventType
from backend.config import DATA_QUALITY_INTERVAL

logger = logging.getLogger("data_quality_agent")


class DataQualityAgent(BaseAgent):
    name = "data_quality_agent"
    description = "Continuously monitors eCRF data for anomalies and generates queries"
    continuous_monitor = True
    output_event_type = EventType.QUERY_GENERATED

    def _get_system_prompt(self) -> str:
        return (
            "You are a clinical data quality reviewer. You scan eCRF entries, lab values, "
            "and device data for anomalies: out-of-range values, missing data, protocol deviations, "
            "inconsistent entries, and timing violations. For each issue, generate a specific query "
            "with suggested resolution. Rate confidence in each finding."
        )

    def _build_reasoning_prompt(self, context: dict) -> str:
        payload = context.get("observation", {}).get("payload", {})
        data_entries = payload.get("data_entries", payload.get("entries", []))

        fda_out = payload.get("fda_extractor_output", {})
        fda_1571 = fda_out.get("result", fda_out).get("fda_1571", {}) if fda_out else {}
        proto_out = payload.get("protocol_designer_output", {})
        proto_result = proto_out.get("result", proto_out) if proto_out else {}

        trial_context = ""
        if fda_1571:
            trial_context = (
                f"\nTRIAL: {fda_1571.get('drug_name', 'N/A')} | "
                f"{fda_1571.get('indication', 'N/A')} | "
                f"{fda_1571.get('study_phase', 'N/A')}\n"
            )
        if proto_result:
            trial_context += f"Endpoints: {proto_result.get('primary_endpoints', 'N/A')}\n"

        return f"""Review these clinical data entries for quality issues.
{trial_context}
DATA ENTRIES:
{str(data_entries[:20])[:2000]}

Identify anomalies and generate queries as JSON:
{{
  "findings": [
    {{
      "entry_id": "...",
      "field": "...",
      "issue_type": "out_of_range|missing|inconsistent|protocol_deviation|timing",
      "severity": "critical|major|minor",
      "current_value": "...",
      "expected_range": "...",
      "suggested_fix": "...",
      "auto_resolvable": true/false,
      "confidence": 0.0-1.0
    }}
  ],
  "summary": {{
    "total_reviewed": 0,
    "issues_found": 0,
    "auto_resolved": 0,
    "queries_generated": 0
  }},
  "confidence": 0.0-1.0
}}"""

    _DQ_SCHEMA = (
        '{"findings": [{"entry_id": "...", "field": "...", '
        '"issue_type": "out_of_range|missing|inconsistent|protocol_deviation|timing", '
        '"severity": "critical|major|minor", "current_value": "...", '
        '"expected_range": "...", "suggested_fix": "...", '
        '"auto_resolvable": true, "confidence": 0.9}], '
        '"summary": {"total_reviewed": 0, "issues_found": 0, '
        '"auto_resolved": 0, "queries_generated": 0}, "confidence": 0.9}'
    )

    async def _parse_reasoning(self, raw_response: str, context: dict) -> dict:
        return await self._flexible_json_parse(raw_response, context, self._DQ_SCHEMA)

    def _apply_rules(self, reasoning: dict, context: dict) -> float:
        structured = reasoning.get("structured", {})
        findings = structured.get("findings", [])
        if not findings:
            return 0.9  # no issues = high confidence in clean data
        critical = sum(1 for f in findings if f.get("severity") == "critical")
        return max(0.3, 0.8 - critical * 0.1)

    async def _execute(self, reasoning: dict, context: dict) -> dict:
        structured = reasoning.get("structured", {})
        queries = structured.get("findings", [])
        payload = context.get("observation", {}).get("payload", {})
        data_entries = payload.get("data_entries", payload.get("entries", []))
        if not queries and not data_entries:
            return {
                "queries": [],
                "summary": {"total_reviewed": 0, "issues_found": 0, "auto_resolved": 0, "queries_generated": 0},
                "status": "awaiting_data",
                "message": "No eCRF submissions received yet. Data quality queries will be generated once patient enrollment data flows in.",
                "required_data": ["eCRF submissions", "Lab results", "Site monitoring visit reports"],
                "expected_trigger": "First patient enrolled and data entered",
            }

        auto_resolved = sum(1 for q in queries if q.get("auto_resolved") or q.get("severity") == "low")
        summary = structured.get("summary", {})
        if not summary.get("total_reviewed"):
            summary["total_reviewed"] = len(data_entries)
        if not summary.get("issues_found"):
            summary["issues_found"] = len(queries)
        if not summary.get("auto_resolved"):
            summary["auto_resolved"] = auto_resolved
        if not summary.get("queries_generated"):
            summary["queries_generated"] = len(queries)

        return {
            "queries": queries,
            "data_entries": data_entries,
            "summary": summary,
            "status": "queries_generated",
        }

    async def review_output(self, agent_name: str, output: dict, context: dict) -> Optional[AgentFeedback]:
        """Review patient_matcher and enrollment_agent outputs for data completeness."""
        trial_id = context.get("trial_id", "")

        if agent_name == "patient_matcher":
            result = output.get("result", {})
            patients = result.get("screened_patients", [])
            if not patients:
                return None
            issues = []
            required_fields = ["age_group", "eligibility_status", "criteria_met"]
            for p in patients:
                missing = [f for f in required_fields if not p.get(f)]
                if missing:
                    issues.append(f"Patient {p.get('patient_id', '?')}: missing {', '.join(missing)}")
                if p.get("hard_exclusions", 0) > 0 and p.get("eligibility_status") not in ("INELIGIBLE", "ineligible"):
                    issues.append(f"Patient {p.get('patient_id', '?')}: has hard exclusions but status is {p.get('eligibility_status')}")
            if issues:
                return AgentFeedback(
                    from_agent=self.name,
                    to_agent=agent_name,
                    trial_id=trial_id,
                    feedback_type=FeedbackType.MISSING_DATA,
                    issues=issues[:10],
                    suggested_fix="Re-run with complete patient data fields and correct eligibility classification",
                    severity=Severity.HIGH if len(issues) > 3 else Severity.MEDIUM,
                )

        if agent_name == "enrollment_agent":
            result = output.get("result", {})
            projected = result.get("projected_enrolled", result.get("enrollment_plan", {}))
            if isinstance(projected, dict) and not projected.get("target") and not projected.get("projected"):
                return AgentFeedback(
                    from_agent=self.name,
                    to_agent=agent_name,
                    trial_id=trial_id,
                    feedback_type=FeedbackType.MISSING_DATA,
                    issues=["Enrollment plan missing target or projection data"],
                    suggested_fix="Re-run enrollment agent with patient screening results for better projections",
                    severity=Severity.MEDIUM,
                )

        return None

    async def run_continuous(self):
        """Background loop that polls for new data entries every DATA_QUALITY_INTERVAL seconds."""
        logger.info(f"[DQ] Starting continuous monitoring loop (every {DATA_QUALITY_INTERVAL}s)")

        while True:
            try:
                from backend.agents.trial_state import TrialStateManager
                from backend.gates.approval_queue import get_pending_gates
                active_states = await TrialStateManager.get_all_trial_states()
                active_trials = [s for s in active_states if isinstance(s, dict) and s.get("status") == "running" and s.get("completed_agents")]
                if not active_trials:
                    await asyncio.sleep(DATA_QUALITY_INTERVAL)
                    continue

                existing = [g for g in get_pending_gates() if g.get("agent_name") == self.name]
                if existing:
                    await asyncio.sleep(DATA_QUALITY_INTERVAL)
                    continue

                entries_payload = []
                trial_id = None
                for ts in active_trials:
                    de = ts.get("data_entries", [])
                    if de:
                        entries_payload = de
                        trial_id = ts.get("trial_id")
                        break

                event = AgenticEvent(
                    event_type="data.quality.poll",
                    source_agent=self.name,
                    trial_id=trial_id,
                    payload={"scan_type": "periodic", "entries": entries_payload, "active_trials": len(active_trials)},
                )
                await self._broadcast_sse("Scanning for new eCRF entries...")
                await self.run(event)
            except asyncio.CancelledError:
                logger.info("[DQ] Continuous loop cancelled")
                break
            except Exception as e:
                logger.error(f"[DQ] Loop error: {e}")

            await asyncio.sleep(DATA_QUALITY_INTERVAL)
