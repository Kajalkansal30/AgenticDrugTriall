"""
SafetyMonitor Agent — CONTINUOUS LOOP agent.
Polls lab results, vitals, AE reports every 60s for safety signals.
Triangulates ePRO signals, wearable vitals, and reported AEs.

Uses UMLS EntityLinker to standardize adverse event terms with CUI codes
for consistent signal detection and MedDRA-compatible coding.
"""

import asyncio
import logging

from backend.agents.base_agent import BaseAgent
from backend.agents.feedback import AgentFeedback, FeedbackType, Severity
from backend.event_bus import AgenticEvent, EventType
from backend.config import SAFETY_MONITOR_INTERVAL
from backend.utils.bio_nlp import (
    extract_bio_entities,
    entities_to_prompt_section,
    _serialize,
    DISEASE_TUIS,
    CHEMICAL_TUIS,
    FINDING_TUIS,
)

logger = logging.getLogger("safety_monitor")


class SafetyMonitorAgent(BaseAgent):
    name = "safety_monitor"
    description = "Continuously monitors for safety signals, SAE triage"
    affects_patients = True
    continuous_monitor = True
    output_event_type = EventType.SAFETY_SIGNAL

    def _get_system_prompt(self) -> str:
        return (
            "You are a clinical trial safety officer specializing in pharmacovigilance. "
            "You monitor lab results, vitals, adverse event reports, and ePRO data for safety signals. "
            "You triage events by severity (Grade 1-5 CTCAE), determine SAE classification, "
            "and recommend immediate actions. Patient safety is the highest priority. "
            "ALWAYS escalate any suspected SAE. Include CTCAE grading and MedDRA coding."
        )

    def _build_reasoning_prompt(self, context: dict) -> str:
        payload = context.get("observation", {}).get("payload", {})
        safety_data = payload.get("safety_data", {})
        labs = safety_data.get("labs", [])
        vitals = safety_data.get("vitals", [])
        aes = safety_data.get("adverse_events", [])

        fda_out = payload.get("fda_extractor_output", {})
        fda_1571 = fda_out.get("result", fda_out).get("fda_1571", {}) if fda_out else {}
        insilico_out = payload.get("insilico_agent_output", {})
        insilico_result = insilico_out.get("result", insilico_out) if insilico_out else {}

        trial_context = ""
        if fda_1571:
            trial_context = (
                f"\nTRIAL CONTEXT:\n"
                f"- Drug: {fda_1571.get('drug_name', 'N/A')}\n"
                f"- Indication: {fda_1571.get('indication', 'N/A')}\n"
                f"- Phase: {fda_1571.get('study_phase', 'N/A')}\n"
            )
        if insilico_result:
            tox = insilico_result.get("toxicity_profile", {})
            ddi = insilico_result.get("ddi_analysis", {})
            if tox:
                trial_context += f"- Toxicity risk: {tox.get('overall_risk', 'unknown')}\n"
            if ddi:
                trial_context += f"- DDI risk: {ddi.get('risk_level', 'unknown')}\n"

        # --- UMLS NER on AE narratives for standardized term coding ---
        umls_ae_section = ""
        try:
            ae_texts = []
            for ae in aes[:10]:
                parts = [ae.get("narrative", ""), ae.get("description", ""), ae.get("term", "")]
                ae_texts.append(" ".join(p for p in parts if p))
            ae_combined = ". ".join(ae_texts)
            if ae_combined.strip():
                safety_tuis = DISEASE_TUIS | CHEMICAL_TUIS | FINDING_TUIS
                ae_entities = extract_bio_entities(ae_combined, max_chars=3000, tui_filter=safety_tuis)
                self._umls_ae_entities = ae_entities
                if ae_entities:
                    umls_ae_section = entities_to_prompt_section(
                        ae_entities, "AE MEDICAL TERMS (UMLS-standardized)"
                    )
                    logger.info(f"[SAFETY] UMLS NER: {len(ae_entities)} medical terms from AE narratives")
            else:
                self._umls_ae_entities = []
        except Exception as e:
            logger.warning(f"[SAFETY] UMLS NER on AEs failed: {e}")
            self._umls_ae_entities = []

        return f"""Review these safety data for signals requiring action.
{trial_context}
LAB RESULTS:
{str(labs[:10])[:800]}

VITAL SIGNS:
{str(vitals[:10])[:800]}

ADVERSE EVENTS:
{str(aes[:10])[:800]}
{umls_ae_section}

Use the UMLS-standardized terms above (if available) for accurate CTCAE grading
and MedDRA coding. Match adverse events to their canonical UMLS concepts.

Analyze and return JSON:
{{
  "signals": [
    {{
      "patient_id": "...",
      "signal_type": "lab_abnormal|vital_abnormal|ae_reported|trend_worsening",
      "severity": "grade_1|grade_2|grade_3|grade_4|grade_5",
      "is_sae": true/false,
      "is_susar": true/false,
      "data_points": ["..."],
      "ctcae_term": "...",
      "meddra_code": "...",
      "recommended_action": "...",
      "urgency": "immediate|urgent|routine",
      "confidence": 0.0-1.0
    }}
  ],
  "overall_safety_status": "clear|monitoring|alert|critical",
  "recommendation": "...",
  "confidence": 0.0-1.0
}}"""

    def _apply_rules(self, reasoning: dict, context: dict) -> float:
        structured = reasoning.get("structured", {})
        signals = structured.get("signals", [])
        if not signals:
            return 0.95
        has_sae = any(s.get("is_sae") for s in signals)
        if has_sae:
            return 0.99  # high confidence we need to escalate
        return 0.7

    async def _execute(self, reasoning: dict, context: dict) -> dict:
        structured = reasoning.get("structured", {})
        umls_ae = _serialize(getattr(self, "_umls_ae_entities", []))
        payload = context.get("observation", {}).get("payload", {})
        safety_data = payload.get("safety_data", {})
        aes = safety_data.get("adverse_events", [])
        labs = safety_data.get("labs", [])
        vitals = safety_data.get("vitals", [])
        sae_count = sum(1 for ae in aes if ae.get("is_sae"))
        susar_count = sum(1 for ae in aes if ae.get("is_susar"))

        grade_dist = {}
        for ae in aes:
            g = ae.get("ctcae_grade", 0)
            grade_dist[f"grade_{g}"] = grade_dist.get(f"grade_{g}", 0) + 1

        patient_ids = set()
        for ae in aes:
            patient_ids.add(ae.get("patient_id"))
        for lab in labs:
            patient_ids.add(lab.get("patient_id"))

        return {
            "signals": structured.get("signals", []),
            "safety_signals": structured.get("signals", []),
            "safety_status": structured.get("overall_safety_status", "clear"),
            "umls_ae_entities": umls_ae,
            "total_aes": len(aes),
            "ae_count": len(aes),
            "sae_count": sae_count,
            "serious_aes": sae_count,
            "susar_count": susar_count,
            "adverse_events": aes,
            "grade_distribution": grade_dist,
            "patients_monitored": len(patient_ids),
            "labs_reviewed": len(labs),
            "vitals_reviewed": len(vitals),
            "recommendations": structured.get("recommendations", structured.get("actions", [])),
            "status": "safety_monitored",
        }

    async def review_output(self, agent_name: str, output: dict, context: dict):
        """Review patient_matcher and enrollment_agent outputs for safety concerns."""
        if agent_name == "patient_matcher":
            result = output.get("result", {})
            patients = result.get("screened_patients", [])
            concerns = []
            for p in patients:
                if p.get("hard_exclusions", 0) > 0 and p.get("eligibility_status") != "INELIGIBLE":
                    concerns.append(
                        f"Patient {p.get('patient_id')} has {p['hard_exclusions']} hard exclusions but was not marked INELIGIBLE"
                    )
            if concerns:
                return AgentFeedback(
                    from_agent=self.name,
                    to_agent=agent_name,
                    trial_id=context.get("trial_id", ""),
                    feedback_type=FeedbackType.SAFETY_CONCERN,
                    issues=concerns,
                    suggested_fix="Re-evaluate patients with hard exclusions — they must be marked INELIGIBLE",
                    severity=Severity.HIGH,
                )
        return None

    async def run_continuous(self):
        """Background loop polling safety data every SAFETY_MONITOR_INTERVAL seconds."""
        logger.info(f"[SAFETY] Starting continuous monitoring (every {SAFETY_MONITOR_INTERVAL}s)")
        while True:
            try:
                from backend.agents.trial_state import TrialStateManager
                from backend.gates.approval_queue import get_pending_gates
                active_states = await TrialStateManager.get_all_trial_states()
                active_trials = [s for s in active_states if isinstance(s, dict) and s.get("status") == "running" and s.get("completed_agents")]
                if not active_trials:
                    await asyncio.sleep(SAFETY_MONITOR_INTERVAL)
                    continue

                existing = [g for g in get_pending_gates() if g.get("agent_name") == self.name]
                if existing:
                    await asyncio.sleep(SAFETY_MONITOR_INTERVAL)
                    continue

                safety_payload = {"labs": [], "vitals": [], "adverse_events": []}
                trial_id = None
                for ts in active_trials:
                    sd = ts.get("safety_data")
                    if sd and (sd.get("labs") or sd.get("adverse_events")):
                        safety_payload = sd
                        trial_id = ts.get("trial_id")
                        break

                event = AgenticEvent(
                    event_type="safety.poll",
                    source_agent=self.name,
                    trial_id=trial_id,
                    payload={"scan_type": "periodic", "safety_data": safety_payload, "active_trials": len(active_trials)},
                )
                await self._broadcast_sse("Scanning for safety signals...")
                await self.run(event)
            except asyncio.CancelledError:
                logger.info("[SAFETY] Continuous loop cancelled")
                break
            except Exception as e:
                logger.error(f"[SAFETY] Loop error: {e}")

            await asyncio.sleep(SAFETY_MONITOR_INTERVAL)
