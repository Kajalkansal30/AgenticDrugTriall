"""
DSMBAgent — Generates interim analysis summaries, futility/efficacy alerts,
and adaptive trial recommendations for the Data Safety Monitoring Board.
"""

from backend.agents.base_agent import BaseAgent
from backend.event_bus import EventType


class DSMBAgent(BaseAgent):
    name = "dsmb_agent"
    description = "Interim analysis summaries and DSMB support"
    affects_patients = True
    regulatory_output = True
    output_event_type = EventType.DSMB_INTERIM

    def _get_system_prompt(self) -> str:
        return (
            "You are a biostatistician supporting a Data Safety Monitoring Board (DSMB). "
            "You prepare interim analysis summaries following the Statistical Analysis Plan (SAP). "
            "You assess futility, efficacy stopping boundaries, and safety trends. "
            "Your outputs are confidential and go only to DSMB members. Never reveal interim "
            "treatment-arm results to investigators or sponsors."
        )

    def _build_reasoning_prompt(self, context: dict) -> str:
        payload = context.get("observation", {}).get("payload", {})

        fda_out = payload.get("fda_extractor_output", {})
        fda_1571 = fda_out.get("result", fda_out).get("fda_1571", {}) if fda_out else {}
        safety_out = payload.get("safety_monitor_output", {})
        safety_result = safety_out.get("result", safety_out) if safety_out else {}
        pm_out = payload.get("patient_matcher_output", {})
        pm_result = pm_out.get("result", pm_out) if pm_out else {}

        trial_summary = ""
        if fda_1571:
            trial_summary = (
                f"\nTRIAL:\n- Drug: {fda_1571.get('drug_name', 'N/A')}"
                f"\n- Indication: {fda_1571.get('indication', 'N/A')}"
                f"\n- Phase: {fda_1571.get('study_phase', 'N/A')}\n"
            )
        if safety_result:
            signals = safety_result.get("signals", safety_result.get("safety_signals", []))
            trial_summary += f"- Safety signals detected: {len(signals) if isinstance(signals, list) else 'N/A'}\n"
        if pm_result:
            patients = pm_result.get("screened_patients", pm_result.get("matched_patients", []))
            trial_summary += f"- Patients screened: {len(patients) if isinstance(patients, list) else 'N/A'}\n"

        interim_data = payload.get("interim_data", {})
        safety_data = payload.get("safety_data", {})
        if not interim_data and safety_data:
            trial_summary += f"\nSAFETY DATA AVAILABLE:\n"
            aes = safety_data.get("adverse_events", [])
            trial_summary += f"- AEs: {len(aes)}, SAEs: {sum(1 for a in aes if a.get('is_sae'))}\n"
            trial_summary += f"- Labs: {len(safety_data.get('labs', []))}, Vitals: {len(safety_data.get('vitals', []))}\n"

        return f"""Prepare DSMB interim analysis summary.
{trial_summary}
INTERIM DATA:
{str(interim_data)[:2000]}

SAFETY DATA:
{str(safety_data.get('adverse_events', []))[:1000] if safety_data else 'None'}

Return JSON:
{{
  "interim_summary": {{
    "enrollment_status": "...",
    "primary_endpoint_trend": "...",
    "safety_summary": "...",
    "futility_assessment": "continue|consider_stopping|stop",
    "efficacy_signal": "none|emerging|strong",
    "recommended_actions": ["..."]
  }},
  "statistical_notes": "...",
  "confidence": 0.0-1.0
}}"""

    async def _execute(self, reasoning: dict, context: dict) -> dict:
        structured = reasoning.get("structured", {})
        interim = structured.get("interim_summary", {})
        payload = context.get("observation", {}).get("payload", {})
        interim_data = payload.get("interim_data", {})
        safety_data = payload.get("safety_data", {})

        if not interim or not interim.get("enrollment_status"):
            if interim_data:
                enr = interim_data.get("enrollment", {})
                saf = interim_data.get("safety_summary", {})
                eff = interim_data.get("efficacy_signals", {})
                arms = interim_data.get("arms", [])
                aes = safety_data.get("adverse_events", []) if safety_data else []
                sae_count = saf.get("serious_aes", sum(1 for a in aes if a.get("is_sae")))

                has_sae_concern = sae_count > 2
                futility = "continue"
                if has_sae_concern:
                    futility = "consider_stopping"

                # Build generic primary endpoint trend from available efficacy data
                endpoint_trend = eff.get("primary_endpoint_trend", "")
                if not endpoint_trend:
                    trend_parts = []
                    for k, v in eff.items():
                        if k not in ("primary_endpoint_trend",) and v is not None:
                            label = k.replace("_", " ").title()
                            trend_parts.append(f"{label}: {v}")
                    endpoint_trend = ", ".join(trend_parts) if trend_parts else "Insufficient data for endpoint trend assessment"

                # Determine efficacy signal generically
                efficacy_signal = "none"
                if eff:
                    non_meta_values = [v for k, v in eff.items() if k != "primary_endpoint_trend" and v is not None]
                    if any(non_meta_values):
                        efficacy_signal = "emerging"

                interim = {
                    "enrollment_status": f"{enr.get('enrolled', 0)}/{enr.get('target', 'N/A')} enrolled "
                                         f"({enr.get('enrollment_rate', 'N/A')}), "
                                         f"{enr.get('screen_failures', 0)} screen failures",
                    "primary_endpoint_trend": endpoint_trend,
                    "safety_summary": f"{saf.get('total_aes', len(aes))} AEs total, "
                                      f"{sae_count} SAEs, "
                                      f"{saf.get('susars', 0)} SUSARs, "
                                      f"{saf.get('deaths', 0)} deaths, "
                                      f"{saf.get('treatment_discontinuations', 0)} discontinuations",
                    "futility_assessment": futility,
                    "efficacy_signal": efficacy_signal,
                    "recommended_actions": [
                        "Continue enrollment per protocol",
                        f"Monitor SAE rate closely ({sae_count} SAEs reported)",
                        "Schedule next interim analysis at 50% enrollment milestone",
                    ],
                    "treatment_arms": [
                        {k: a.get(k) for k in a if a.get(k) is not None}
                        for a in arms
                    ] if arms else [],
                }
            elif safety_data and not interim_data:
                # Safety data available but no interim analysis data -- build safety-only summary
                aes = safety_data.get("adverse_events", [])
                sae_count = sum(1 for a in aes if a.get("is_sae"))
                interim = {
                    "enrollment_status": "Enrollment data not yet available",
                    "primary_endpoint_trend": "Awaiting interim efficacy data",
                    "safety_summary": f"{len(aes)} AEs total, {sae_count} SAEs reported",
                    "futility_assessment": "consider_stopping" if sae_count > 2 else "continue",
                    "efficacy_signal": "none",
                    "recommended_actions": [
                        "Continue safety monitoring",
                        f"Review {sae_count} SAE(s) for causality assessment" if sae_count > 0 else "No SAEs reported — continue per protocol",
                        "Await enrollment milestone for full interim analysis",
                    ],
                }
            else:
                return {
                    "interim_summary": {},
                    "status": "awaiting_data",
                    "message": "No interim analysis data available yet. DSMB summaries require enrolled patients and ongoing safety/efficacy data collection.",
                    "required_data": ["Enrolled patient outcomes", "Safety event data", "Interim efficacy signals"],
                    "expected_trigger": "First interim analysis milestone reached",
                }

        return {
            "interim_summary": interim,
            "statistical_notes": structured.get("statistical_notes", "Interim analysis based on available enrollment and safety data. "
                                                "Next planned analysis at 50% enrollment milestone."),
            "status": "dsmb_interim_prepared",
        }
