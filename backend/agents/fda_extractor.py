"""
FDAExtractorAgent — Wraps the FDA processing pipeline as a BaseAgent.
Triggered by PROTOCOL_UPLOADED, extracts FDA 1571/1572 forms from uploaded PDFs,
fills real PDF templates, and publishes FDA_EXTRACTED.
"""

import os
import re
import json
import hashlib
import logging
from typing import Optional, Dict, Any
from datetime import datetime

from backend.agents.base_agent import BaseAgent
from backend.event_bus import AgenticEvent, EventType
from backend.utils.llm_client import llm_generate, llm_generate_json
from backend.utils.pdf_ingest import build_smart_context, extract_full_text_with_markers
from backend.config import OLLAMA_MODEL

logger = logging.getLogger("fda_extractor")

UPLOAD_DIR = os.environ.get("UPLOAD_DIR", "uploads")
FDA_UPLOAD_DIR = os.path.join(UPLOAD_DIR, "fda_documents")
FILLED_DIR = os.path.join(UPLOAD_DIR, "fda_filled")


class FDAExtractorAgent(BaseAgent):
    name = "fda_extractor"
    description = "Extracts FDA 1571/1572 form data from protocol PDFs and fills official AcroForm templates"
    regulatory_output = True
    output_event_type = EventType.FDA_EXTRACTED

    def __init__(self):
        super().__init__()
        self._processor = None

    def _get_processor(self):
        if self._processor is None:
            try:
                from backend.agents.fda_processor import FDAProcessor
                self._processor = FDAProcessor()
                logger.info("FDAProcessor initialized")
            except Exception as e:
                logger.warning(f"FDAProcessor unavailable (NLP deps missing): {e}")
        return self._processor

    async def decide(self, confidence: float, event_type: str,
                     rerun_count: int = 0, past_failure: bool = False) -> dict:
        """FDA extraction uses confidence-based decisions: auto-execute above threshold, recommend human review below."""
        if rerun_count >= 2 or (rerun_count >= 1 and past_failure):
            decision = {
                "action": "escalate",
                "reason": f"FDA extraction rerun #{rerun_count} — escalating to human",
                "required_role": "REGULATORY_AFFAIRS",
                "priority": "high",
                "rerun_count": rerun_count,
            }
            await self._broadcast_sse(
                f"Decision: {decision['action']} (confidence: {confidence:.2f})",
                {"decision": decision},
            )
            return decision
        if confidence >= 0.6:
            decision = {
                "action": "auto_execute",
                "reason": f"FDA extraction confidence {confidence:.2f} — auto-extracting and filling forms",
                "required_role": None,
                "priority": "normal",
            }
        else:
            decision = {
                "action": "recommend",
                "reason": f"Low extraction confidence ({confidence:.2f}) — recommending human review before filling forms",
                "required_role": "CRA",
                "priority": "high",
            }
        await self._broadcast_sse(
            f"Decision: {decision['action']} (confidence: {confidence:.2f})",
            {"decision": decision},
        )
        return decision

    def _get_system_prompt(self) -> str:
        return """You are an FDA regulatory document specialist. Your role is to extract
structured data from clinical trial protocol PDFs to populate FDA Forms 1571
(IND Application) and 1572 (Statement of Investigator).

FDA Form 1571 fields to extract (per official instructions):
- Field 2: Sponsor name (person/company who initiates the clinical investigation)
- Fields 4-5: Sponsor address (street, city, state, zip) and telephone number
- Field 6: Drug name(s), dosage form(s), UNII code if available
- Field 7A: IND number (if previously assigned)
- Field 8A: Proposed indication for use
- Field 9: Phase(s) of clinical investigation (Phase 1/2/3)
- Field 17: Monitor name and title
- Field 18: Safety review officer name and title

FDA Form 1572 fields to extract:
- Field 1: Investigator full legal name and address
- Field 3: Research facility name and address
- Field 4: Clinical laboratory facilities
- Field 5: IRB name and address
- Field 6: Subinvestigator names
- Field 7: Protocol name and code number
- Field 8: Clinical protocol phase information

Extract precise field values only. Do NOT hallucinate or guess. If information is not present, return null."""

    def _extract_pdf_text(self, pdf_path: str) -> str:
        """Read actual text from the uploaded PDF file."""
        if not pdf_path or not os.path.exists(pdf_path):
            return ""
        try:
            import pdfplumber
            text_parts = []
            with pdfplumber.open(pdf_path) as pdf:
                for page in pdf.pages:
                    page_text = page.extract_text() or ""
                    text_parts.append(page_text)
            return "\n".join(text_parts)
        except Exception:
            pass
        try:
            import fitz
            doc = fitz.open(pdf_path)
            text_parts = [page.get_text("text") for page in doc]
            doc.close()
            return "\n".join(text_parts)
        except Exception as e:
            logger.error(f"Failed to extract text from PDF: {e}")
        return ""

    def _build_reasoning_prompt(self, context: dict) -> str:
        obs = context.get("observation", {})
        payload = obs.get("payload", {})

        text = payload.get("protocol_text", "")
        if not text:
            pdf_path = payload.get("pdf_path", "")
            if pdf_path and os.path.exists(pdf_path):
                text = extract_full_text_with_markers(pdf_path)
            if not text:
                text = self._extract_pdf_text(pdf_path)

        feedback = payload.get("_feedback", {})

        if not text:
            logger.warning("No protocol text available for extraction")

        smart_text = build_smart_context(text, max_chars=20000, purpose="fda_forms")

        prompt = f"""Analyze this clinical trial protocol and extract ALL FDA form fields.
Search the ENTIRE document carefully — the protocol title is often on the title page,
sponsor info may be on the cover or in an appendix, investigator/IRB info may be in appendices.

Protocol text:
{smart_text}

Return JSON with these exact keys (use null if truly not found in the document):
{{
  "drug_name": "drug name(s) — just the drug compound names",
  "dosage_form": "tablet/capsule/injection/solution/etc",
  "route_of_administration": "oral/iv/sc/im/topical/etc",
  "indication": "proposed indication / disease being treated",
  "study_phase": "Phase 1 / Phase 2 / Phase 3 / Phase 4",
  "protocol_number": "protocol code or ID number",
  "protocol_title": "FULL official protocol title (often long, on title page)",
  "sponsor_name": "sponsor organization name ONLY (not address)",
  "sponsor_address": "sponsor full street address",
  "sponsor_city": "city",
  "sponsor_state": "state/province",
  "sponsor_zipcode": "zip/postal code",
  "sponsor_country": "country",
  "sponsor_phone": "telephone number",
  "sponsor_fax": "fax number",
  "sponsor_email": "email address",
  "contact_person": "sponsor contact person name and title",
  "investigator_name": "principal investigator full legal name (a PERSON, not a title)",
  "investigator_address": "investigator street address",
  "investigator_city": "city",
  "investigator_state": "state",
  "investigator_zip": "zip code",
  "investigator_country": "country",
  "research_facility": "research facility / study site name",
  "research_facility_address": "research facility address",
  "clinical_lab": "clinical laboratory name",
  "clinical_lab_address": "clinical lab address",
  "irb_name": "IRB or Ethics Committee name",
  "irb_address": "IRB address",
  "irb_city": "IRB city",
  "irb_state": "IRB state",
  "irb_country": "IRB country",
  "subinvestigators": ["list of sub-investigator names"],
  "monitor_name": "clinical monitor name and title",
  "safety_officer": "safety review officer name and title",
  "submission_type": "Initial IND / Protocol Amendment / Annual Report",
  "sample_size": "planned number of subjects"
}}
"""
        if feedback:
            issues = feedback.get("issues", [])
            fix = feedback.get("suggested_fix", "")
            prompt += f"""

FEEDBACK FROM PREVIOUS RUN (address these issues):
Issues: {json.dumps(issues)}
Suggested fix: {fix}
"""
        return prompt

    async def _parse_reasoning(self, raw_response: str, context: dict) -> dict:
        all_keys = (
            "drug_name, dosage_form, route_of_administration, indication, study_phase, "
            "protocol_number, protocol_title, sponsor_name, sponsor_address, sponsor_city, "
            "sponsor_state, sponsor_zipcode, sponsor_country, sponsor_phone, sponsor_fax, "
            "sponsor_email, contact_person, investigator_name, investigator_address, "
            "investigator_city, investigator_state, investigator_zip, investigator_country, "
            "research_facility, research_facility_address, clinical_lab, clinical_lab_address, "
            "irb_name, irb_address, irb_city, irb_state, irb_country, "
            "subinvestigators, monitor_name, safety_officer, submission_type, sample_size"
        )
        try:
            result = await llm_generate_json(
                f"Parse the following FDA extraction into structured JSON with keys: "
                f"{all_keys}. "
                f"Input: {raw_response[:6000]}",
                system_prompt="Return valid JSON only. Use null for missing fields."
            )
            return result if isinstance(result, dict) else {"analysis": raw_response}
        except Exception:
            return {"analysis": raw_response}

    async def _execute(self, reasoning: dict, context: dict) -> dict:
        obs = context.get("observation", {})
        payload = obs.get("payload", {})
        pdf_path = payload.get("pdf_path", "")

        result = {
            "fda_1571": {},
            "fda_1572": {},
            "validation": {},
            "self_validation": {},
            "correction_log": [],
            "filled_pdfs": {},
        }

        processor = self._get_processor()

        if processor and pdf_path and os.path.exists(pdf_path):
            try:
                extraction = processor.process_pdf(pdf_path)
                result["fda_1571"] = extraction.get("fda_1571", {})
                result["fda_1572"] = extraction.get("fda_1572", {})
                result["validation"] = extraction.get("validation", {})
                result["self_validation"] = extraction.get("self_validation", {})
                result["correction_log"] = extraction.get("correction_log", [])
                result["document_hash"] = extraction.get("document_hash", "")

                filled_1571 = [k for k, v in result['fda_1571'].items() if v]
                logger.info(f"FDAProcessor extracted ({len(filled_1571)} fields): {filled_1571}")

                sv = result.get("self_validation", {})
                if sv.get("overall_confidence"):
                    logger.info(f"Self-validation confidence: {sv['overall_confidence']}, "
                                f"flagged: {len(sv.get('flagged_fields', []))}")
                if result["correction_log"]:
                    logger.info(f"Auto-corrected {len(result['correction_log'])} field(s)")
            except Exception as e:
                logger.error(f"FDAProcessor failed: {e}")
                result["fda_1571"] = reasoning.get("structured", {})

        structured = reasoning.get("structured", {})
        fda1571_keys = [
            "drug_name", "dosage_form", "route_of_administration", "indication",
            "study_phase", "protocol_number", "protocol_title", "sponsor_name",
            "sponsor_address", "sponsor_city", "sponsor_state", "sponsor_zipcode",
            "sponsor_country", "sponsor_fax", "contact_person",
            "monitor_name", "safety_officer", "submission_type", "serial_number",
        ]
        fda1572_keys = [
            "investigator_name", "investigator_address", "investigator_city",
            "investigator_state", "investigator_zip", "investigator_country",
            "irb_name", "irb_address", "irb_city", "irb_state", "irb_country",
            "protocol_title", "protocol_number", "study_phase",
            "research_facility", "research_facility_address",
            "clinical_lab", "clinical_lab_address",
        ]
        for key in fda1571_keys:
            if structured.get(key) and not result["fda_1571"].get(key):
                result["fda_1571"][key] = structured[key]
        if structured.get("sponsor_phone") and not result["fda_1571"].get("contact_phone"):
            result["fda_1571"]["contact_phone"] = structured["sponsor_phone"]
        if structured.get("sponsor_email") and not result["fda_1571"].get("contact_email"):
            result["fda_1571"]["contact_email"] = structured["sponsor_email"]
        for key in fda1572_keys:
            if structured.get(key) and not result["fda_1572"].get(key):
                result["fda_1572"][key] = structured[key]
        if structured.get("subinvestigators") and not result["fda_1572"].get("sub_investigators"):
            result["fda_1572"]["sub_investigators"] = structured["subinvestigators"]

        for field in ["study_phase", "drug_name", "indication", "protocol_title"]:
            val = result["fda_1571"].get(field)
            if val:
                result[field] = val

        trial_id = context.get("observation", {}).get("trial_id", "")
        filled = await self._fill_pdf_templates(result, trial_id=trial_id)
        result["filled_pdfs"] = filled

        known_keys = {
            "drug_name",
            "dosage_form",
            "route_of_administration",
            "indication",
            "study_phase",
            "protocol_number",
            "protocol_title",
            "sponsor_name",
            "sponsor_address",
            "sponsor_city",
            "sponsor_state",
            "sponsor_zipcode",
            "sponsor_country",
            "sponsor_phone",
            "sponsor_fax",
            "sponsor_email",
            "contact_person",
            "investigator_name",
            "investigator_address",
            "investigator_city",
            "investigator_state",
            "investigator_zip",
            "investigator_country",
            "research_facility",
            "research_facility_address",
            "clinical_lab",
            "clinical_lab_address",
            "irb_name",
            "irb_address",
            "irb_city",
            "irb_state",
            "irb_country",
            "subinvestigators",
            "monitor_name",
            "safety_officer",
            "submission_type",
            "sample_size",
        }
        for key, value in structured.items():
            if key not in known_keys and key not in result:
                result[key] = value

        return result

    async def _fill_pdf_templates(self, extraction: dict, trial_id: str = "") -> dict:
        """Fill real FDA PDF templates with extracted data."""
        filled = {}
        os.makedirs(FILLED_DIR, exist_ok=True)

        tid_slug = trial_id.replace("TRIAL-", "") if trial_id else ""

        try:
            from backend.utils.pdf_filler import fill_1571, fill_1572

            form_1571 = extraction.get("fda_1571", {})
            if form_1571 and any(form_1571.values()):
                pdf_bytes = fill_1571(form_1571)
                ts = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
                fname = f"FDA_1571_{tid_slug}_{ts}.pdf" if tid_slug else f"FDA_1571_{ts}.pdf"
                path = os.path.join(FILLED_DIR, fname)
                with open(path, "wb") as f:
                    f.write(pdf_bytes)
                filled["1571"] = path
                logger.info(f"Filled FDA 1571 saved: {path}")

            form_1572 = extraction.get("fda_1572", {})
            if form_1572 and any(form_1572.values()):
                if not form_1572.get("study_phase") and form_1571.get("study_phase"):
                    form_1572["study_phase"] = form_1571["study_phase"]
                pdf_bytes = fill_1572(form_1572)
                ts = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
                fname = f"FDA_1572_{tid_slug}_{ts}.pdf" if tid_slug else f"FDA_1572_{ts}.pdf"
                path = os.path.join(FILLED_DIR, fname)
                with open(path, "wb") as f:
                    f.write(pdf_bytes)
                filled["1572"] = path
                logger.info(f"Filled FDA 1572 saved: {path}")

        except ImportError:
            logger.warning("pdf_filler not available — skipping PDF filling")
        except Exception as e:
            logger.error(f"PDF filling failed: {e}")

        return filled
