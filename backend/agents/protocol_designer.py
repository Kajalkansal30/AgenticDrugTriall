"""
ProtocolDesigner Agent — Analyzes protocols, extracts endpoints/criteria/schedules,
simulates feasibility, and drafts protocol sections.

Uses content-density scoring to select the most information-rich pages from the
full PDF, rather than relying on hardcoded section markers.
"""

import re
import logging

from backend.agents.base_agent import BaseAgent
from backend.event_bus import EventType
from backend.utils.llm_client import llm_generate_json
from backend.utils.pdf_ingest import build_smart_context, extract_full_text_with_markers

logger = logging.getLogger("protocol_designer")


class ProtocolDesignerAgent(BaseAgent):
    name = "protocol_designer"
    description = "Analyzes protocols, extracts criteria, simulates feasibility"
    output_event_type = EventType.PROTOCOL_ANALYZED
    max_llm_tokens = 8192
    temperature = 0.0

    def _get_system_prompt(self) -> str:
        return (
            "You are a clinical trial protocol analyst specializing in US FDA-regulated studies. "
            "You extract structured data from protocols: endpoints, eligibility criteria, study schedule, "
            "drug information, indication, and phase. You assess feasibility and flag potential issues. "
            "Respond with structured JSON analysis. Include a confidence score (0-1) for your extraction accuracy."
        )

    def _build_reasoning_prompt(self, context: dict) -> str:
        payload = context.get("observation", {}).get("payload", {})

        fda_out = payload.get("fda_extractor_output", {})
        fda_1571 = fda_out.get("result", fda_out).get("fda_1571", {}) if fda_out else {}

        protocol_text = payload.get("protocol_text", payload.get("text", ""))
        if not protocol_text:
            pdf_path = payload.get("pdf_path", "")
            if pdf_path:
                import os
                if os.path.exists(pdf_path):
                    protocol_text = extract_full_text_with_markers(pdf_path)

        smart_text = build_smart_context(protocol_text, max_chars=36000, purpose="criteria")

        fda_context = ""
        if fda_1571:
            fda_context = (
                f"\nFDA EXTRACTION (from prior agent):\n"
                f"- Drug: {fda_1571.get('drug_name', 'N/A')}\n"
                f"- Indication: {fda_1571.get('indication', 'N/A')}\n"
                f"- Phase: {fda_1571.get('study_phase', 'N/A')}\n"
                f"- Sponsor: {fda_1571.get('sponsor_name', 'N/A')}\n"
                f"- Protocol #: {fda_1571.get('protocol_number', 'N/A')}\n"
            )
        kb_context = context.get("knowledge_base", "")

        return f"""You are a clinical trial protocol extraction system.
Your ONLY job is to EXTRACT information that is EXPLICITLY written in the
document text below. Do NOT invent, infer, or generate any data not in the text.

{fda_context}
PROTOCOL TEXT (selected high-content pages):
{smart_text}

RELEVANT KNOWLEDGE BASE CONTEXT:
{kb_context[:1000]}

Return JSON with EVERYTHING you can find in the text:
{{
  "protocol_title": "full official title from the document",
  "phase": "as stated in the document",
  "indication": "disease/condition as stated",
  "drug_name": "investigational product name(s) as stated",
  "sponsor": "sponsor organization as stated",
  "sample_size": "planned N as stated",
  "duration": "study duration as stated",
  "primary_endpoints": ["each primary endpoint as stated"],
  "secondary_endpoints": ["each secondary endpoint as stated"],
  "screening_criteria": ["each screening criterion copied VERBATIM"],
  "inclusion_criteria": ["each inclusion criterion copied VERBATIM"],
  "exclusion_criteria": ["each exclusion criterion copied VERBATIM — include ALL lab value ranges, EKG parameters, contraindications"],
  "study_arms": ["treatment arms/groups if described"],
  "dosage_regimen": "dosage details as stated",
  "visit_schedule": "visit/assessment schedule summary",
  "safety_assessments": ["safety monitoring procedures mentioned"],
  "statistical_methods": "statistical approach if described",
  "feasibility_score": 0.0-1.0,
  "feasibility_concerns": ["potential issues you identify"],
  "confidence": 0.0-1.0
}}

CRITICAL RULES:
1. Copy each criterion VERBATIM — do NOT rephrase, summarize, or combine.
2. Each bullet point or numbered item = one separate criterion entry.
3. Include ALL lab ranges verbatim (e.g. "Total WBC 3,800-10,500/mm3").
4. Include ALL numerical thresholds (e.g. "age >18 to <50", "QTc ≤450 msec").
5. Do NOT generate or fabricate criteria that are not in the text.
6. If a section doesn't exist in the text, return an empty list or null.
7. Extract EVERYTHING present — drug interactions, contraindications, EKG limits, pregnancy requirements, etc."""

    async def _parse_reasoning(self, raw_response: str, context: dict) -> dict:
        import json as _json
        logger.info(f"[PROTO] Raw LLM response length: {len(raw_response)} chars")
        raw = raw_response.strip()
        if raw.startswith("```"):
            lines = raw.split("\n")
            raw = "\n".join(lines[1:-1]) if len(lines) > 2 else raw

        parsed = None

        # Strategy 1: direct JSON parse
        try:
            start = raw.find("{")
            end = raw.rfind("}") + 1
            if start >= 0 and end > start:
                parsed = _json.loads(raw[start:end])
                if isinstance(parsed, dict):
                    s = len(parsed.get("screening_criteria", []))
                    i = len(parsed.get("inclusion_criteria", []))
                    e = len(parsed.get("exclusion_criteria", []))
                    logger.info(f"[PROTO] Direct JSON parse: screening={s}, inclusion={i}, exclusion={e}, keys={list(parsed.keys())[:10]}")
                    if s + i + e > 0:
                        return parsed
        except _json.JSONDecodeError as je:
            logger.warning(f"[PROTO] Direct JSON parse failed: {je}")

        # Strategy 2: repair truncated JSON
        try:
            json_match = re.search(r'\{[\s\S]*"(?:screening|inclusion|exclusion)_criteria"\s*:', raw)
            if json_match:
                fragment = raw[json_match.start():]
                for _ in range(5):
                    try:
                        repaired = _json.loads(fragment)
                        if isinstance(repaired, dict):
                            s = len(repaired.get("screening_criteria", []))
                            i = len(repaired.get("inclusion_criteria", []))
                            e = len(repaired.get("exclusion_criteria", []))
                            logger.info(f"[PROTO] Repaired JSON: screening={s}, inclusion={i}, exclusion={e}")
                            if s + i + e > 0:
                                return repaired
                        break
                    except _json.JSONDecodeError:
                        opens = fragment.count("{") - fragment.count("}")
                        arrays = fragment.count("[") - fragment.count("]")
                        closures = "]" * max(0, arrays) + "}" * max(0, opens)
                        last_good = fragment.rstrip(',\n\r\t ')
                        fragment = last_good + closures
        except Exception as ex:
            logger.warning(f"[PROTO] JSON repair failed: {ex}")

        # Strategy 3: if we got a valid dict with protocol data but no criteria keys, accept it anyway
        if parsed and isinstance(parsed, dict) and parsed.get("protocol_title"):
            logger.info(f"[PROTO] Accepting parsed JSON without explicit criteria keys (has protocol_title)")
            return parsed

        # Strategy 4: LLM re-parse (feedback-aware)
        try:
            has_feedback = context.get("_has_feedback", False)
            feedback_note = ""
            if has_feedback:
                feedback_note = (
                    "IMPORTANT: The user provided feedback that may have caused extra fields "
                    "to be added. Preserve ALL fields including non-standard ones.\n"
                )
            logger.info(f"[PROTO] Falling back to LLM re-parse (input len={min(len(raw_response), 14000)}, feedback={has_feedback})")
            result = await llm_generate_json(
                f"Parse this protocol analysis into clean JSON. Keep every criterion "
                f"EXACTLY as extracted — do NOT add, rephrase, or invent criteria.\n"
                f"IMPORTANT: Include ALL screening_criteria, inclusion_criteria, and exclusion_criteria from the response.\n"
                f"{feedback_note}\n{raw_response[:14000]}",
                system_prompt="Return valid JSON only. Preserve all data verbatim. Include screening_criteria, inclusion_criteria, exclusion_criteria.",
                max_tokens=8192,
            )
            s = len(result.get("screening_criteria", []))
            i = len(result.get("inclusion_criteria", []))
            e = len(result.get("exclusion_criteria", []))
            logger.info(f"[PROTO] LLM re-parse: screening={s}, inclusion={i}, exclusion={e}")
            return result
        except Exception as ex:
            logger.error(f"[PROTO] LLM re-parse failed: {ex}")
            return parsed or {"analysis": raw_response[:2000], "parse_error": True}

    def _apply_rules(self, reasoning: dict, context: dict) -> float:
        structured = reasoning.get("structured", {})
        score = 0.5
        if structured.get("protocol_title"):
            score += 0.1
        incl = structured.get("inclusion_criteria", [])
        excl = structured.get("exclusion_criteria", [])
        screening = structured.get("screening_criteria", [])
        if screening:
            score += 0.05 + min(0.10, len(screening) * 0.01)
        if incl:
            score += 0.05 + min(0.10, len(incl) * 0.02)
        if excl:
            score += 0.05 + min(0.10, len(excl) * 0.01)
        if structured.get("phase"):
            score += 0.05
        if structured.get("primary_endpoints"):
            score += 0.05
        return min(1.0, score)

    async def _execute(self, reasoning: dict, context: dict) -> dict:
        import json as _json
        structured = reasoning.get("structured", {})
        screening = structured.get("screening_criteria", [])
        incl = structured.get("inclusion_criteria", [])
        excl = structured.get("exclusion_criteria", [])
        logger.info(
            f"[PROTO] Initial extraction: {len(screening)} screening, {len(incl)} inclusion, "
            f"and {len(excl)} exclusion criteria"
        )

        # --- Verification pass: re-check PDF for missed criteria ---
        try:
            await self._broadcast_sse("Verifying criteria completeness...")
            payload = context.get("observation", {}).get("payload", {})
            protocol_text = payload.get("protocol_text", payload.get("text", ""))
            if not protocol_text:
                pdf_path = payload.get("pdf_path", "")
                if pdf_path:
                    import os
                    if os.path.exists(pdf_path):
                        protocol_text = extract_full_text_with_markers(pdf_path)

            if protocol_text and (len(screening) + len(incl) + len(excl)) > 0:
                existing = _json.dumps({
                    "screening_criteria": screening,
                    "inclusion_criteria": incl,
                    "exclusion_criteria": excl,
                }, indent=1)
                verify_text = build_smart_context(protocol_text, max_chars=36000, purpose="criteria")
                verify_prompt = f"""You are a clinical trial criteria verification system.
Below is a list of criteria ALREADY EXTRACTED from a protocol document, and the ORIGINAL DOCUMENT TEXT.
Your job: find any criteria in the document that were MISSED in the extraction.

ALREADY EXTRACTED:
{existing}

ORIGINAL DOCUMENT TEXT:
{verify_text}

Return JSON with ONLY the missed criteria (not already in the extracted list):
{{
  "missed_screening": ["verbatim criterion 1", ...],
  "missed_inclusion": ["verbatim criterion 1", ...],
  "missed_exclusion": ["verbatim criterion 1", ...]
}}

RULES:
1. Only include criteria that are genuinely MISSING from the already-extracted list.
2. Copy each missed criterion VERBATIM from the document.
3. Include missed lab value ranges, EKG parameters, drug interaction restrictions, contraindications.
4. If nothing is missing, return empty arrays.
5. Do NOT duplicate criteria already extracted."""

                from backend.utils.llm_client import llm_generate
                verify_raw = await llm_generate(
                    verify_prompt,
                    system_prompt="Return valid JSON only with missed_screening, missed_inclusion, missed_exclusion arrays.",
                    max_tokens=4096,
                    temperature=0.0,
                )
                verify_parsed = None
                try:
                    vr = verify_raw.strip()
                    if vr.startswith("```"):
                        vlines = vr.split("\n")
                        vr = "\n".join(vlines[1:-1]) if len(vlines) > 2 else vr
                    vs = vr.find("{")
                    ve = vr.rfind("}") + 1
                    if vs >= 0 and ve > vs:
                        verify_parsed = _json.loads(vr[vs:ve])
                except _json.JSONDecodeError:
                    pass

                if verify_parsed and isinstance(verify_parsed, dict):
                    missed_s = verify_parsed.get("missed_screening", [])
                    missed_i = verify_parsed.get("missed_inclusion", [])
                    missed_e = verify_parsed.get("missed_exclusion", [])
                    added = 0
                    existing_screening_lower = {c.lower().strip() for c in screening}
                    existing_incl_lower = {c.lower().strip() for c in incl}
                    existing_excl_lower = {c.lower().strip() for c in excl}
                    for c in missed_s:
                        if c.strip() and c.lower().strip() not in existing_screening_lower:
                            screening.append(c.strip())
                            added += 1
                    for c in missed_i:
                        if c.strip() and c.lower().strip() not in existing_incl_lower:
                            incl.append(c.strip())
                            added += 1
                    for c in missed_e:
                        if c.strip() and c.lower().strip() not in existing_excl_lower:
                            excl.append(c.strip())
                            added += 1
                    if added > 0:
                        logger.info(f"[PROTO] Verification pass added {added} missed criteria")
                        structured["screening_criteria"] = screening
                        structured["inclusion_criteria"] = incl
                        structured["exclusion_criteria"] = excl
                    else:
                        logger.info("[PROTO] Verification pass: no missed criteria found")
        except Exception as ex:
            logger.warning(f"[PROTO] Verification pass failed (non-fatal): {ex}")

        total = len(screening) + len(incl) + len(excl)
        logger.info(
            f"[PROTO] Final: {len(screening)} screening, {len(incl)} inclusion, "
            f"{len(excl)} exclusion = {total} total criteria"
        )
        result = {
            "protocol_data": structured,
            "status": "protocol_analyzed",
            "criteria_count": total,
        }
        # Merge any extra feedback-driven fields from structured reasoning
        known_keys = {
            "screening_criteria", "inclusion_criteria", "exclusion_criteria",
            "protocol_title", "phase", "primary_endpoints", "secondary_endpoints",
            "study_design", "sample_size", "duration", "analysis", "confidence",
            "parse_error",
        }
        for key, value in structured.items():
            if key not in known_keys and key not in result:
                result[key] = value
        return result
