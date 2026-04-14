"""
RecruitmentAgent — Generates patient-facing summaries and outreach materials
after patients are approved. Triggered by PATIENTS_APPROVED.
"""

import logging
from typing import Optional

from backend.agents.base_agent import BaseAgent
from backend.event_bus import EventType
from backend.utils.llm_client import llm_generate, llm_generate_json

logger = logging.getLogger("recruitment_agent")


class RecruitmentAgent(BaseAgent):
    name = "recruitment_agent"
    description = "Generates patient-friendly summaries and outreach materials for approved patients"
    output_event_type = EventType.RECRUITMENT_READY

    def _get_system_prompt(self) -> str:
        return """You are a clinical trial recruitment specialist. Generate clear,
empathetic, patient-friendly materials that explain clinical trials in accessible
language. Follow FDA guidelines for participant communication. Avoid medical jargon
where possible. Emphasize informed consent and voluntary participation."""

    def _build_reasoning_prompt(self, context: dict) -> str:
        payload = context.get("observation", {}).get("payload", {})

        fda_out = payload.get("fda_extractor_output", {})
        fda_1571 = fda_out.get("result", fda_out).get("fda_1571", {}) if fda_out else {}
        proto_out = payload.get("protocol_designer_output", {})
        proto_result = proto_out.get("result", proto_out) if proto_out else {}
        pm_out = payload.get("patient_matcher_output", {})
        pm_result = pm_out.get("result", pm_out) if pm_out else {}

        trial_info = {
            "trial_id": payload.get("trial_id", ""),
            "protocol_title": proto_result.get("protocol_title") or fda_1571.get("protocol_title") or payload.get("protocol_title", ""),
            "indication": fda_1571.get("indication") or proto_result.get("indication") or payload.get("indication", ""),
            "phase": fda_1571.get("study_phase") or proto_result.get("phase") or payload.get("phase", ""),
            "drug_name": fda_1571.get("drug_name") or payload.get("drug_name", ""),
        }
        approved_patients = payload.get("approved_patients", [])
        if not approved_patients and pm_result:
            approved_patients = pm_result.get("screened_patients", pm_result.get("matched_patients", []))
        patient_count = len(approved_patients) if isinstance(approved_patients, list) else 0

        return f"""Generate recruitment materials for this clinical trial.

TRIAL INFORMATION:
- Title: {trial_info['protocol_title']}
- Indication: {trial_info['indication']}
- Phase: {trial_info['phase']}
- Drug: {trial_info['drug_name']}

APPROVED PATIENTS: {patient_count} patients matched and approved

Generate JSON with:
{{
  "patient_summary": {{
    "title": "Plain-language trial title",
    "what_is_study": "1-2 paragraph explanation of the study",
    "who_can_participate": "Eligibility in plain language",
    "what_to_expect": "Timeline and procedures",
    "risks_benefits": "Key risks and potential benefits",
    "contact_info": "How to express interest"
  }},
  "outreach_template": {{
    "email_subject": "...",
    "email_body": "Personalized email template with {{patient_name}} placeholder",
    "sms_message": "Short SMS version"
  }},
  "equity_considerations": ["diversity and inclusion notes"],
  "confidence": 0.0-1.0
}}"""

    async def _parse_reasoning(self, raw_response: str, context: dict) -> dict:
        schema_prompt = "Return valid JSON with patient_summary, outreach_template, equity_considerations."
        return await self._flexible_json_parse(raw_response, context, schema_prompt)

    async def _execute(self, reasoning: dict, context: dict) -> dict:
        structured = reasoning.get("structured", {})
        result = {
            "patient_summary": structured.get("patient_summary", {}),
            "outreach_template": structured.get("outreach_template", {}),
            "equity_considerations": structured.get("equity_considerations", []),
            "status": "recruitment_ready",
        }
        # Merge any extra feedback-driven fields into the result
        known_keys = {"patient_summary", "outreach_template", "equity_considerations", "confidence", "analysis"}
        for key, value in structured.items():
            if key not in known_keys and key not in result:
                result[key] = value
        return result
