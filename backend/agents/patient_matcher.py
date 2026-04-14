"""
PatientMatcher Agent — Screens patients against inclusion/exclusion criteria
using NLP + rules on EHR data. Produces ranked eligibility list.

Uses UMLS EntityLinker to standardize medical terms in eligibility criteria,
enabling more accurate semantic matching against patient conditions.
"""

import logging

from backend.agents.base_agent import BaseAgent
from backend.event_bus import EventType
from backend.decision.confidence_scorer import score_criteria_match
from backend.utils.llm_client import llm_generate, llm_generate_json
from backend.utils.bio_nlp import (
    extract_bio_entities,
    entities_to_prompt_section,
    _serialize,
    DISEASE_TUIS,
    CHEMICAL_TUIS,
    PROCEDURE_TUIS,
    FINDING_TUIS,
)

logger = logging.getLogger("patient_matcher")


class PatientMatcherAgent(BaseAgent):
    name = "patient_matcher"
    description = "Matches EHR patients to trial eligibility criteria with full screening breakdown"
    affects_patients = True
    handles_pii = True
    output_event_type = EventType.PATIENTS_MATCHED
    max_llm_tokens = 4096

    def _get_system_prompt(self) -> str:
        return (
            "You are a clinical trial patient eligibility screener. You evaluate patient records "
            "against inclusion and exclusion criteria. For each patient, determine eligibility status "
            "(ELIGIBLE, POTENTIALLY_ELIGIBLE, INELIGIBLE), provide criterion-by-criterion matching, "
            "flag any concerns, and assign a confidence score. Be thorough and conservative — patient "
            "safety is paramount. Always check for hard exclusions first."
        )

    def _build_reasoning_prompt(self, context: dict) -> str:
        payload = context.get("observation", {}).get("payload", {})
        criteria = payload.get("criteria", {})
        patients = payload.get("patients", [])
        past_episodes = context.get("episodic_memory", [])

        proto_out = payload.get("protocol_designer_output", {})
        proto_result = proto_out.get("result", proto_out) if proto_out else {}
        if not criteria and proto_result:
            proto_data = proto_result.get("protocol_data", {})
            screening = (proto_result.get("screening_criteria")
                         or proto_data.get("screening_criteria", []))
            inclusion = (proto_result.get("inclusion_criteria")
                         or proto_data.get("inclusion_criteria", []))
            exclusion = (proto_result.get("exclusion_criteria")
                         or proto_data.get("exclusion_criteria", []))
            criteria = {
                "screening": screening,
                "inclusion": inclusion,
                "exclusion": exclusion,
            }

        fda_out = payload.get("fda_extractor_output", {})
        fda_1571 = fda_out.get("result", fda_out).get("fda_1571", {}) if fda_out else {}
        site_out = payload.get("site_selector_output", {})
        site_result = site_out.get("result", site_out) if site_out else {}
        sites = site_result.get("sites", [])

        trial_context = ""
        if fda_1571:
            trial_context = (
                f"\nTRIAL CONTEXT:\n"
                f"- Drug: {fda_1571.get('drug_name', 'N/A')}\n"
                f"- Indication: {fda_1571.get('indication', 'N/A')}\n"
                f"- Phase: {fda_1571.get('study_phase', 'N/A')}\n"
            )
        if sites:
            trial_context += f"- Selected Sites: {len(sites)} sites ranked\n"

        past_context = ""
        if past_episodes:
            past_context = f"\nPAST SCREENING EXPERIENCE:\n{past_episodes[0].get('reasoning', '')[:300]}"

        # --- UMLS NER on eligibility criteria for standardized matching ---
        umls_criteria_section = ""
        try:
            screen_text = " ".join(criteria.get("screening", []))
            incl_text = " ".join(criteria.get("inclusion", []))
            excl_text = " ".join(criteria.get("exclusion", []))
            criteria_text = f"Screening: {screen_text} Inclusion: {incl_text} Exclusion: {excl_text}"
            medical_tuis = DISEASE_TUIS | CHEMICAL_TUIS | PROCEDURE_TUIS | FINDING_TUIS
            criteria_entities = extract_bio_entities(criteria_text, max_chars=4000, tui_filter=medical_tuis)
            self._umls_criteria_entities = criteria_entities
            if criteria_entities:
                umls_criteria_section = entities_to_prompt_section(
                    criteria_entities, "CRITERIA MEDICAL TERMS (UMLS-standardized)"
                )
                logger.info(f"[PATIENT_MATCHER] UMLS NER extracted {len(criteria_entities)} medical terms from criteria")
        except Exception as e:
            logger.warning(f"[PATIENT_MATCHER] UMLS NER on criteria failed: {e}")
            self._umls_criteria_entities = []

        import json as _json

        screening_list = criteria.get('screening', [])
        inclusion_list = criteria.get('inclusion', [])
        exclusion_list = criteria.get('exclusion', [])

        SKIP_KEYS = {"patient_id", "id", "name", "first_name", "last_name", "ssn",
                      "address", "phone", "email", "mrn", "dob", "date_of_birth"}

        def _compact_patient(p):
            compact = {"id": p.get("patient_id", p.get("id"))}
            for k, v in p.items():
                if k in SKIP_KEYS or k == "patient_id":
                    continue
                if v is None or v == [] or v == "" or v == "N/A":
                    continue
                compact[k] = v
            return compact

        self._all_patients = patients[:12]
        self._compact_fn = _compact_patient
        self._criteria_summary = criteria
        self._umls_section = umls_criteria_section
        self._trial_context = trial_context
        self._past_context = past_context

        batch = patients[:4]
        compact_batch = [_compact_patient(p) for p in batch]
        patients_json = _json.dumps(compact_batch, separators=(',', ':'), default=str)

        total_criteria = len(screening_list) + len(inclusion_list) + len(exclusion_list)
        self._total_criteria = total_criteria

        return self._build_screening_prompt(
            patients_json, len(compact_batch), total_criteria,
            trial_context, umls_criteria_section, past_context,
        )

    def _build_screening_prompt(self, patients_json, n_patients, total_criteria,
                                trial_context, umls_section, past_context):
        criteria_summary = getattr(self, '_criteria_summary', {})
        screening_list = criteria_summary.get('screening', [])
        inclusion_list = criteria_summary.get('inclusion', [])
        exclusion_list = criteria_summary.get('exclusion', [])

        def _format_criteria_block(label, items, max_items=15):
            if not items:
                return ""
            trimmed = items[:max_items]
            lines = "\n".join(f"  - {c}" for c in trimmed)
            suffix = f"\n  ... and {len(items) - max_items} more" if len(items) > max_items else ""
            return f"\n{label} ({len(items)}):\n{lines}{suffix}"

        criteria_block = ""
        criteria_block += _format_criteria_block("SCREENING CRITERIA", screening_list)
        criteria_block += _format_criteria_block("INCLUSION CRITERIA", inclusion_list)
        criteria_block += _format_criteria_block("EXCLUSION CRITERIA (hard exclusions — any match = INELIGIBLE)", exclusion_list)

        if not criteria_block.strip():
            criteria_block = "\nNO SPECIFIC CRITERIA AVAILABLE — use general clinical trial eligibility principles.\n"

        return f"""Screen ALL {n_patients} patients against the eligibility criteria below.
{trial_context}
PROTOCOL ELIGIBILITY CRITERIA ({total_criteria} total):
{criteria_block}
{umls_section}

PATIENTS:
{patients_json}
{past_context}

CLASSIFICATION RULES:
- ELIGIBLE = all inclusion criteria met AND zero exclusion criteria triggered
- POTENTIALLY_ELIGIBLE = borderline on 1-2 criteria, needs further review
- INELIGIBLE = any hard exclusion triggered

Return JSON for ALL {n_patients} patients. Keep inclusion_details to 3-5 KEY criteria per patient:
{{"screened_patients":[{{"patient_id":"...","eligibility_status":"ELIGIBLE|POTENTIALLY_ELIGIBLE|INELIGIBLE","criteria_met":N,"criteria_total":{total_criteria},"exclusions_triggered":N,"hard_exclusions":N,"inclusion_details":[{{"text":"criterion text","met":true,"evidence":"patient data"}}],"exclusion_details":[{{"text":"exclusion text","met":false,"is_hard":true,"evidence":"patient data"}}],"concerns":["..."],"score":0.85,"reasoning_summary":"2-sentence rationale"}}],"summary":{{"total_screened":{n_patients},"eligible":N,"potentially_eligible":N,"ineligible":N}},"confidence":0.85}}"""

    async def _parse_reasoning(self, raw_response: str, context: dict) -> dict:
        logger.info(f"[PATIENT_MATCHER] Raw LLM response length: {len(raw_response)} chars")
        if len(raw_response) < 50:
            logger.warning(f"[PATIENT_MATCHER] Very short LLM response: {raw_response!r}")

        import json as _json
        import re

        def _repair_truncated_json(text: str) -> dict:
            """Attempt to repair JSON truncated by LLM token limit."""
            json_match = re.search(r'\{[\s\S]*"screened_patients"\s*:\s*\[', text)
            if not json_match:
                return {}
            json_start = json_match.start()
            fragment = text[json_start:]

            for attempt in range(5):
                try:
                    return _json.loads(fragment)
                except _json.JSONDecodeError as e:
                    pos = e.pos if hasattr(e, 'pos') else len(fragment)
                    fragment = fragment[:pos].rstrip()
                    closures = ""
                    opens = fragment.count("{") - fragment.count("}")
                    arrays = fragment.count("[") - fragment.count("]")
                    if arrays > 0:
                        closures += "]" * arrays
                    if opens > 0:
                        closures += "}" * opens
                    last_good = fragment.rstrip(',\n\r\t ')
                    try:
                        repaired = last_good + closures
                        result = _json.loads(repaired)
                        return result
                    except _json.JSONDecodeError:
                        last_bracket = max(fragment.rfind('}'), fragment.rfind(']'))
                        if last_bracket > 0:
                            fragment = fragment[:last_bracket + 1]
                        else:
                            break
            return {}

        # Strategy 1: direct json.loads on whole response
        try:
            cleaned = raw_response.strip()
            if cleaned.startswith("```"):
                lines = cleaned.split("\n")
                cleaned = "\n".join(lines[1:-1]) if len(lines) > 2 else cleaned
            start = cleaned.find("{")
            end = cleaned.rfind("}") + 1
            if start >= 0 and end > start:
                parsed = _json.loads(cleaned[start:end])
                pts = parsed.get("screened_patients", [])
                if pts:
                    logger.info(f"[PATIENT_MATCHER] Direct JSON parse: {len(pts)} patients found")
                    return parsed
        except _json.JSONDecodeError:
            pass

        # Strategy 2: greedy regex
        try:
            json_match = re.search(r'\{[\s\S]*"screened_patients"[\s\S]*\}', raw_response)
            if json_match:
                parsed = _json.loads(json_match.group())
                pts = parsed.get("screened_patients", [])
                if pts:
                    logger.info(f"[PATIENT_MATCHER] Regex JSON parse: {len(pts)} patients found")
                    return parsed
        except _json.JSONDecodeError:
            pass

        # Strategy 3: repair truncated JSON
        repaired = _repair_truncated_json(raw_response)
        pts = repaired.get("screened_patients", [])
        if pts:
            logger.info(f"[PATIENT_MATCHER] Repaired JSON: {len(pts)} patients recovered")
            return repaired

        # Strategy 4: LLM re-parse
        reparse_prompt = (
            f"Extract the screened_patients array from this clinical screening output. "
            f"Return valid JSON with screened_patients and summary:\n{raw_response[:14000]}"
        )
        if context.get("_has_feedback"):
            reparse_prompt += (
                "\n\nPreserve ALL fields including non-standard ones added to address user feedback."
            )
        result = await llm_generate_json(reparse_prompt)
        pts = result.get("screened_patients", [])
        logger.info(f"[PATIENT_MATCHER] LLM JSON parse: {len(pts)} patients found")
        return result

    def _apply_rules(self, reasoning: dict, context: dict) -> float:
        structured = reasoning.get("structured", {})
        patients = structured.get("screened_patients", [])
        if not patients:
            return 0.3
        scores = []
        for p in patients:
            met = p.get("criteria_met", 0)
            total = p.get("criteria_total", 1)
            excl = p.get("hard_exclusions", 0)
            scores.append(score_criteria_match(met, total, excl))
        return sum(scores) / len(scores) if scores else 0.5

    async def _execute(self, reasoning: dict, context: dict) -> dict:
        import json as _json

        structured = reasoning.get("structured", {})
        patients = list(structured.get("screened_patients", []))

        all_source = getattr(self, '_all_patients', [])
        screened_ids = {p.get("patient_id") for p in patients}
        remaining = [p for p in all_source if p.get("patient_id") not in screened_ids]

        batch_size = 4
        for i in range(0, len(remaining), batch_size):
            batch = remaining[i:i + batch_size]
            compact_fn = getattr(self, '_compact_fn', lambda x: x)
            compact_batch = [compact_fn(p) for p in batch]
            batch_json = _json.dumps(compact_batch, separators=(',', ':'), default=str)
            batch_num = i // batch_size + 2

            prompt = self._build_screening_prompt(
                batch_json, len(compact_batch),
                getattr(self, '_total_criteria', 30),
                getattr(self, '_trial_context', ''),
                getattr(self, '_umls_section', ''),
                getattr(self, '_past_context', ''),
            )
            try:
                raw = await llm_generate(prompt, system_prompt=self._get_system_prompt())
                parsed = await self._parse_reasoning(raw, context)
                batch_pts = parsed.get("screened_patients", [])
                if not batch_pts and len(raw) > 500:
                    logger.warning(f"[PATIENT_MATCHER] Batch {batch_num}: 0 patients from {len(raw)} chars, retrying with simpler prompt")
                    retry_prompt = f"""Screen these {len(compact_batch)} patients. Return JSON only.
{batch_json}
Return: {{"screened_patients":[{{"patient_id":"...","eligibility_status":"ELIGIBLE|POTENTIALLY_ELIGIBLE|INELIGIBLE","score":0.85,"reasoning_summary":"..."}}]}}"""
                    raw2 = await llm_generate(retry_prompt, system_prompt=self._get_system_prompt())
                    parsed2 = await self._parse_reasoning(raw2, context)
                    batch_pts = parsed2.get("screened_patients", [])
                    logger.info(f"[PATIENT_MATCHER] Batch {batch_num} retry: {len(batch_pts)} patients")
                patients.extend(batch_pts)
                if not batch_pts:
                    unscreened_ids = [p.get("id", p.get("patient_id", f"unknown_{i}")) for i, p in enumerate(compact_batch)]
                    logger.warning(f"[PATIENT_MATCHER] Batch {batch_num}: unscreened patients: {unscreened_ids}")
                else:
                    logger.info(f"[PATIENT_MATCHER] Batch {batch_num}: screened {len(batch_pts)} patients")
            except Exception as e:
                logger.warning(f"[PATIENT_MATCHER] Batch {batch_num} failed: {e}")

        # Reconciliation: report patients that were sent but never returned
        all_sent_ids = {p.get("id", p.get("patient_id", f"idx_{i}")) for i, p in enumerate(all_source)}
        screened_final_ids = {p.get("patient_id") for p in patients}
        missed_ids = all_sent_ids - screened_final_ids
        if missed_ids:
            logger.warning(
                f"[PATIENT_MATCHER] Reconciliation: {len(missed_ids)} patients not returned by LLM: {list(missed_ids)[:10]}"
            )
            for mid in missed_ids:
                patients.append({
                    "patient_id": mid,
                    "eligibility_status": "UNKNOWN",
                    "score": 0.0,
                    "criteria_met": 0,
                    "criteria_total": getattr(self, '_total_criteria', 30),
                    "hard_exclusions": 0,
                    "reasoning_summary": "Patient was sent but not returned by the screening LLM — manual review required",
                    "parse_failure": True,
                })

        eligibility_breakdown = []
        for p in patients:
            eligibility_breakdown.append({
                "patient_id": p.get("patient_id"),
                "status": p.get("eligibility_status", "UNKNOWN"),
                "score": p.get("score", 0),
                "criteria_met": p.get("criteria_met", 0),
                "criteria_total": p.get("criteria_total", 0),
                "hard_exclusions": p.get("hard_exclusions", 0),
                "exclusions_triggered": p.get("exclusions_triggered", 0),
                "inclusion_details": p.get("inclusion_details", p.get("matching_details", [])),
                "exclusion_details": p.get("exclusion_details", []),
                "concerns": p.get("concerns", []),
                "reasoning_summary": p.get("reasoning_summary", ""),
            })

        eligible = sum(1 for p in patients if p.get("eligibility_status") == "ELIGIBLE")
        partial = sum(1 for p in patients if p.get("eligibility_status") == "POTENTIALLY_ELIGIBLE")
        ineligible = sum(1 for p in patients if p.get("eligibility_status") == "INELIGIBLE")

        summary = {
            "total_screened": len(patients),
            "eligible": eligible,
            "potentially_eligible": partial,
            "ineligible": ineligible,
        }

        logger.info(
            f"[PATIENT_MATCHER] Screening complete: {len(patients)} patients — "
            f"{eligible} eligible, {partial} potentially eligible, {ineligible} ineligible"
        )

        umls_criteria = _serialize(getattr(self, "_umls_criteria_entities", []))

        result = {
            "screened_patients": patients,
            "eligibility_breakdown": eligibility_breakdown,
            "summary": summary,
            "umls_criteria_entities": umls_criteria,
            "status": "patients_matched",
        }
        known_keys = {"screened_patients", "summary", "confidence"}
        for key, value in structured.items():
            if key not in known_keys and key not in result:
                result[key] = value
        return result

    async def review_output(self, agent_name: str, output: dict, context: dict):
        """SafetyMonitor and DataQuality can review our output via this hook."""
        return None
