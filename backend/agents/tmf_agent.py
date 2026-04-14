"""
TMFAgent — Auto-indexes Trial Master File documents, detects missing docs,
and generates audit-ready TMF packages.
"""

from backend.agents.base_agent import BaseAgent
from backend.event_bus import EventType


class TMFAgent(BaseAgent):
    name = "tmf_agent"
    description = "Trial Master File auto-indexing and completeness tracking"
    output_event_type = EventType.TMF_INDEXED

    def _get_system_prompt(self) -> str:
        return (
            "You are a Trial Master File (eTMF) specialist. You classify and index documents "
            "according to the DIA TMF Reference Model. You identify missing essential documents, "
            "flag version conflicts, and ensure inspection readiness per ICH-GCP E6(R2) Section 8."
        )

    def _build_reasoning_prompt(self, context: dict) -> str:
        payload = context.get("observation", {}).get("payload", {})

        fda_out = payload.get("fda_extractor_output", {})
        fda_1571 = fda_out.get("result", fda_out).get("fda_1571", {}) if fda_out else {}
        filled_pdfs = fda_out.get("result", fda_out).get("filled_pdfs", {}) if fda_out else {}
        proto_out = payload.get("protocol_designer_output", {})
        reg_out = payload.get("regulatory_agent_output", {})

        docs_summary = ""
        if fda_1571:
            docs_summary = (
                f"\nTRIAL: {fda_1571.get('drug_name', 'N/A')} | "
                f"{fda_1571.get('study_phase', 'N/A')} | "
                f"Protocol: {fda_1571.get('protocol_number', 'N/A')}\n"
            )
        if filled_pdfs:
            docs_summary += f"FDA Forms generated: {list(filled_pdfs.keys())}\n"
        if proto_out:
            docs_summary += "Protocol analysis: completed\n"
        if reg_out:
            reg_result = reg_out.get("result", reg_out) if reg_out else {}
            docs_summary += f"Regulatory package: {reg_result.get('compliance_status', 'completed')}\n"

        safety_out = payload.get("safety_monitor_output", {})
        if safety_out:
            docs_summary += "Safety monitoring report: completed\n"
        dsmb_out = payload.get("dsmb_agent_output", {})
        if dsmb_out:
            docs_summary += "DSMB interim report: completed\n"
        enroll_out = payload.get("enrollment_agent_output", {})
        if enroll_out:
            docs_summary += "Enrollment records: completed\n"
        pm_out = payload.get("patient_matcher_output", {})
        if pm_out:
            pm_result = pm_out.get("result", pm_out) if pm_out else {}
            screened = pm_result.get("screened_patients", [])
            docs_summary += f"Patient screening log: {len(screened)} patients screened\n"

        completed_agents = [k.replace("_output", "") for k in payload.keys() if k.endswith("_output")]
        docs_summary += f"\nCompleted pipeline agents: {completed_agents}\n"

        return f"""Index and classify these trial documents for the TMF.
{docs_summary}
DOCUMENTS:
{str(payload.get('documents', {}))[:2000]}

Return JSON:
{{
  "indexed_documents": [
    {{
      "document_name": "...",
      "tmf_zone": "01-09",
      "tmf_artifact": "...",
      "classification": "essential|non-essential",
      "version": "...",
      "status": "filed|pending_review|missing"
    }}
  ],
  "missing_essential_docs": ["..."],
  "completeness_score": 0.0-1.0,
  "confidence": 0.0-1.0
}}"""

    async def _execute(self, reasoning: dict, context: dict) -> dict:
        structured = reasoning.get("structured", {})
        indexed = structured.get("indexed_documents", [])
        missing = structured.get("missing_essential_docs", [])
        payload = context.get("observation", {}).get("payload", {})

        if not indexed:
            completed_agents = [k.replace("_output", "") for k in payload.keys() if k.endswith("_output")]

            fda_out = payload.get("fda_extractor_output", {})
            fda_result = fda_out.get("result", fda_out) if fda_out else {}
            filled_pdfs = fda_result.get("filled_pdfs", {})
            fda_1571 = fda_result.get("fda_1571", {})

            zone_map = {
                "fda_extractor": ("01", "Regulatory", [
                    ("FDA Form 1571", "01.01.01", "IND Application"),
                    ("FDA Form 1572", "01.01.02", "Investigator Statement"),
                ]),
                "protocol_designer": ("02", "Central Trial Documents", [
                    ("Clinical Protocol", "02.01.01", "Protocol"),
                    ("Eligibility Criteria", "02.01.02", "Inclusion/Exclusion"),
                ]),
                "patient_matcher": ("03", "Site Management", [
                    ("Patient Screening Log", "03.02.01", "Screening Log"),
                ]),
                "safety_monitor": ("04", "Safety Reporting", [
                    ("Safety Monitoring Report", "04.01.01", "AE Summary"),
                    ("SAE Line Listing", "04.01.02", "SAE Report"),
                ]),
                "enrollment_agent": ("05", "Informed Consent", [
                    ("eConsent Package", "05.01.01", "ICF Template"),
                    ("Enrollment Register", "05.02.01", "Enrollment Log"),
                ]),
                "dsmb_agent": ("06", "DSMB", [
                    ("DSMB Interim Analysis", "06.01.01", "Interim Report"),
                    ("DSMB Charter", "06.01.02", "Charter"),
                ]),
                "regulatory_agent": ("07", "Regulatory Submissions", [
                    ("IND Submission Package", "07.01.01", "IND Package"),
                    ("Regulatory Checklist", "07.01.02", "Compliance Matrix"),
                ]),
                "analytics_agent": ("08", "Statistics", [
                    ("TLF Package", "08.01.01", "Tables/Listings/Figures"),
                    ("Statistical Analysis Plan", "08.01.02", "SAP"),
                ]),
                "recruitment_agent": ("09", "Recruitment", [
                    ("Recruitment Strategy", "09.01.01", "Recruitment Plan"),
                ]),
                "data_quality_agent": ("03", "Data Management", [
                    ("Data Quality Report", "03.03.01", "DQ Report"),
                    ("Query Log", "03.03.02", "Data Queries"),
                ]),
                "insilico_agent": ("02", "Pre-clinical", [
                    ("In Silico Analysis Report", "02.02.01", "Drug Analysis"),
                ]),
                "site_selector": ("03", "Site Management", [
                    ("Site Feasibility Report", "03.01.01", "Site Rankings"),
                ]),
            }

            all_known_docs = []
            for agent_name, (zone, zone_name, docs) in zone_map.items():
                for doc_name, artifact_id, artifact_name in docs:
                    is_filed = agent_name in completed_agents
                    all_known_docs.append({
                        "document_name": doc_name,
                        "tmf_zone": f"Zone {zone} - {zone_name}",
                        "tmf_artifact": artifact_id,
                        "classification": "essential",
                        "version": "1.0" if is_filed else "N/A",
                        "status": "filed" if is_filed else "missing",
                    })

            always_missing = [
                {"document_name": "Investigator's Brochure", "tmf_zone": "Zone 01 - Regulatory", "tmf_artifact": "01.02.01",
                 "classification": "essential", "version": "N/A", "status": "missing"},
                {"document_name": "IRB/IEC Approval Letter", "tmf_zone": "Zone 01 - Regulatory", "tmf_artifact": "01.03.01",
                 "classification": "essential", "version": "N/A", "status": "missing"},
                {"document_name": "Investigator CV", "tmf_zone": "Zone 03 - Site Management", "tmf_artifact": "03.01.02",
                 "classification": "essential", "version": "N/A", "status": "missing"},
                {"document_name": "Lab Certification", "tmf_zone": "Zone 03 - Site Management", "tmf_artifact": "03.01.03",
                 "classification": "essential", "version": "N/A", "status": "missing"},
                {"document_name": "Insurance/Indemnity Certificate", "tmf_zone": "Zone 01 - Regulatory", "tmf_artifact": "01.04.01",
                 "classification": "essential", "version": "N/A", "status": "missing"},
            ]

            indexed = all_known_docs + always_missing

            filed_count = sum(1 for d in indexed if d["status"] == "filed")
            total_count = len(indexed)
            completeness = filed_count / total_count if total_count > 0 else 0
            missing = [d["document_name"] for d in indexed if d["status"] == "missing"]
        else:
            filed_count = sum(1 for d in indexed if d.get("status") == "filed")
            total_count = len(indexed)
            completeness = structured.get("completeness_score", filed_count / total_count if total_count > 0 else 0)
            if not missing:
                missing = [d.get("document_name", "Unknown") for d in indexed if d.get("status") == "missing"]

        return {
            "indexed": indexed,
            "missing": missing,
            "completeness": completeness,
            "filed_count": filed_count,
            "total_documents": total_count,
            "status": "tmf_indexed",
        }
