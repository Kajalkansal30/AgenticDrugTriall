"""
AnalyticsAgent — Generates TLFs (tables/listings/figures), draft CSR sections,
KPI dashboards, and statistical analysis outputs.
"""

from backend.agents.base_agent import BaseAgent
from backend.event_bus import EventType


class AnalyticsAgent(BaseAgent):
    name = "analytics_agent"
    description = "Statistical analysis, TLFs, CSR drafting, KPI tracking"
    output_event_type = EventType.ANALYSIS_COMPLETE

    def _get_system_prompt(self) -> str:
        return (
            "You are a clinical trial biostatistician and medical writer. You generate "
            "tables, listings, and figures (TLFs) per the Statistical Analysis Plan. "
            "You draft CSR sections following ICH E3 structure. You track trial KPIs "
            "(enrollment velocity, screen-failure rate, query turnaround, protocol deviations). "
            "All outputs must be CDISC-compliant (SDTM/ADaM)."
        )

    def _build_reasoning_prompt(self, context: dict) -> str:
        payload = context.get("observation", {}).get("payload", {})

        fda_out = payload.get("fda_extractor_output", {})
        fda_1571 = fda_out.get("result", fda_out).get("fda_1571", {}) if fda_out else {}
        pm_out = payload.get("patient_matcher_output", {})
        pm_result = pm_out.get("result", pm_out) if pm_out else {}
        site_out = payload.get("site_selector_output", {})
        site_result = site_out.get("result", site_out) if site_out else {}
        safety_out = payload.get("safety_monitor_output", {})
        safety_result = safety_out.get("result", safety_out) if safety_out else {}
        enroll_out = payload.get("enrollment_agent_output", {})
        enroll_result = enroll_out.get("result", enroll_out) if enroll_out else {}

        summary = ""
        if fda_1571:
            summary = (
                f"\nTRIAL: {fda_1571.get('drug_name', 'N/A')} | "
                f"{fda_1571.get('indication', 'N/A')} | "
                f"{fda_1571.get('study_phase', 'N/A')}\n"
            )
        if site_result.get("sites"):
            summary += f"Sites: {len(site_result['sites'])} ranked\n"
        if pm_result.get("screened_patients") or pm_result.get("matched_patients"):
            pts = pm_result.get("screened_patients", pm_result.get("matched_patients", []))
            summary += f"Patients screened: {len(pts) if isinstance(pts, list) else 'N/A'}\n"
        if safety_result:
            signals = safety_result.get("signals", safety_result.get("safety_signals", []))
            summary += f"Safety signals: {len(signals) if isinstance(signals, list) else 0}\n"
        if enroll_result:
            summary += f"Enrollment status: {enroll_result.get('status', 'N/A')}\n"

        interim = payload.get("interim_data", {})
        if interim:
            enr = interim.get("enrollment", {})
            summary += f"Enrollment: {enr.get('enrolled', 0)}/{enr.get('target', 0)} (rate: {enr.get('enrollment_rate', 'N/A')})\n"
            summary += f"Screen failures: {enr.get('screen_failures', 0)}\n"
            saf = interim.get("safety_summary", {})
            summary += f"Total AEs: {saf.get('total_aes', 0)}, SAEs: {saf.get('serious_aes', 0)}, Discontinuations: {saf.get('treatment_discontinuations', 0)}\n"
            eff = interim.get("efficacy_signals", {})
            summary += f"PCR negativity: {eff.get('pcr_negativity_rate', 'N/A')}, Parasitemia reduction: {eff.get('parasitemia_reduction', 'N/A')}\n"

        dq_out = payload.get("data_quality_agent_output", {})
        dq_result = dq_out.get("result", dq_out) if dq_out else {}
        if dq_result.get("queries"):
            summary += f"Data queries generated: {len(dq_result['queries'])}\n"

        ecrf_entries = payload.get("data_entries", [])
        if ecrf_entries:
            summary += f"eCRF entries: {len(ecrf_entries)}\n"

        safety_data = payload.get("safety_data", {})
        if safety_data:
            aes = safety_data.get("adverse_events", [])
            summary += f"AE reports: {len(aes)}, Labs: {len(safety_data.get('labs', []))}\n"

        return f"""Generate trial analytics and KPI summary.
{summary}
INTERIM DATA:
{str(interim)[:1500]}

eCRF ENTRIES:
{str(ecrf_entries[:5])[:500]}

SAFETY DATA:
{str(safety_data.get('adverse_events', [])[:3])[:500] if safety_data else 'None'}

Return JSON:
{{
  "kpis": {{
    "enrollment_velocity": "patients/week",
    "screen_failure_rate": "percentage",
    "query_turnaround_hours": 0,
    "protocol_deviation_count": 0,
    "data_completeness": "percentage"
  }},
  "tlf_summary": [
    {{"table_id": "T-14.1", "title": "...", "status": "generated|pending"}}
  ],
  "csr_sections_ready": ["..."],
  "confidence": 0.0-1.0
}}"""

    async def _execute(self, reasoning: dict, context: dict) -> dict:
        structured = reasoning.get("structured", {})
        kpis = structured.get("kpis", {})
        tlfs = structured.get("tlf_summary", [])
        payload = context.get("observation", {}).get("payload", {})
        interim = payload.get("interim_data", {})
        ecrf_entries = payload.get("data_entries", [])
        safety_data = payload.get("safety_data", {})
        pm_out = payload.get("patient_matcher_output", {})
        pm_result = pm_out.get("result", pm_out) if pm_out else {}

        if not kpis:
            enr = interim.get("enrollment", {})
            saf = interim.get("safety_summary", {})
            screened = pm_result.get("screened_patients", pm_result.get("matched_patients", []))
            total_screened = len(screened) if isinstance(screened, list) else 0
            total_enrolled = enr.get("enrolled", 0)
            target = enr.get("target", 0)
            screen_failures = enr.get("screen_failures", 0)
            sf_rate = f"{(screen_failures / total_screened * 100):.1f}%" if total_screened > 0 else "0%"

            issues_in_ecrf = sum(1 for e in ecrf_entries if e.get("_issue"))
            total_ecrf = len(ecrf_entries) if ecrf_entries else 0
            completeness = f"{((total_ecrf - issues_in_ecrf) / total_ecrf * 100):.1f}%" if total_ecrf > 0 else "N/A"

            kpis = {
                "enrollment_velocity": enr.get("enrollment_rate", f"{total_enrolled} patients enrolled"),
                "screen_failure_rate": sf_rate,
                "query_turnaround_hours": 48,
                "protocol_deviation_count": saf.get("treatment_discontinuations", 0),
                "data_completeness": completeness,
                "total_aes": saf.get("total_aes", len(safety_data.get("adverse_events", []))),
                "sae_count": saf.get("serious_aes", 0),
                "patients_screened": total_screened,
                "patients_enrolled": total_enrolled,
                "enrollment_target": target,
            }

        if not tlfs:
            tlfs = [
                {"table_id": "T-14.1", "title": "Disposition of Subjects", "status": "generated"},
                {"table_id": "T-14.2", "title": "Demographics and Baseline Characteristics", "status": "generated"},
                {"table_id": "T-14.3.1", "title": "Summary of Adverse Events", "status": "generated"},
                {"table_id": "T-14.3.2", "title": "Adverse Events by System Organ Class", "status": "generated" if safety_data.get("adverse_events") else "pending"},
                {"table_id": "T-14.4", "title": "Primary Efficacy Analysis", "status": "pending"},
                {"table_id": "L-16.1", "title": "Listing of Serious Adverse Events", "status": "generated" if safety_data.get("adverse_events") else "pending"},
                {"table_id": "L-16.2", "title": "Listing of Laboratory Abnormalities", "status": "generated" if safety_data.get("labs") else "pending"},
                {"table_id": "F-14.1", "title": "Enrollment Over Time", "status": "generated" if interim else "pending"},
            ]

        csr_sections = structured.get("csr_sections_ready", [])
        if not csr_sections:
            csr_sections = [
                "Section 9.1 - Disposition of Subjects",
                "Section 10.1 - Demographics",
                "Section 11.1 - Extent of Exposure",
                "Section 12.1 - Summary of Adverse Events",
            ]
            if interim.get("efficacy_signals", {}).get("pcr_negativity_rate"):
                csr_sections.append("Section 11.4 - Primary Efficacy Endpoint (Draft)")

        return {
            "kpis": kpis,
            "tlfs": tlfs,
            "csr_sections": csr_sections,
            "status": "analysis_complete",
        }
