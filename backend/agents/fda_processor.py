"""
FDA Form Processor — Extraction pipeline with self-validation and auto-correction.
Pipeline: PDF → Tables → Regex → NER → LLM Extract → CID Cleanup → Self-Validate → Auto-Correct → Address Parse
"""

import os
import re
import hashlib
import json
import logging
from typing import Dict, Optional, List, Any
from datetime import datetime

logger = logging.getLogger("fda_processor")


def _clean_cid_artifacts(value):
    """Strip (cid:NNN) PDF encoding artifacts and normalize whitespace."""
    if not value or not isinstance(value, str):
        return value
    cleaned = re.sub(r'\(cid:\d+\)', '', value)
    cleaned = re.sub(r'\s+', ' ', cleaned).strip()
    return cleaned if cleaned else None


class FDAProcessor:
    def __init__(self):
        self._nlp = None
        self._nlp_general = None
        self._llm = None
        self._last_full_text = ""
        self._init_models()

    def _init_models(self):
        try:
            import spacy
            try:
                self._nlp = spacy.load("en_core_sci_lg")
                logger.info("Loaded en_core_sci_lg")
            except Exception:
                try:
                    self._nlp = spacy.load("en_core_web_sm")
                    logger.warning("Fallback to en_core_web_sm")
                except Exception:
                    logger.warning("No spacy models available")
            try:
                self._nlp_general = spacy.load("en_core_web_sm")
            except Exception:
                self._nlp_general = self._nlp
        except Exception as e:
            logger.error(f"Spacy not installed: {e}")

        try:
            from backend.utils.llm_client import LLMClient
            self._llm = LLMClient()
        except Exception:
            try:
                from langchain_ollama import OllamaLLM
                from backend.config import OLLAMA_URL, OLLAMA_MODEL
                self._llm = OllamaLLM(base_url=OLLAMA_URL, model=OLLAMA_MODEL, temperature=0)
            except Exception as e:
                logger.error(f"LLM not available: {e}")

    def _parse_llm_json(self, response: str) -> Optional[Dict]:
        if not response:
            return None
        try:
            clean = response.replace('```json', '').replace('```', '').strip()
            start = clean.find('{')
            if start == -1:
                return None
            brace_count = 0
            end = -1
            for i in range(start, len(clean)):
                if clean[i] == '{':
                    brace_count += 1
                elif clean[i] == '}':
                    brace_count -= 1
                    if brace_count == 0:
                        end = i
                        break
            if end != -1:
                json_str = clean[start:end + 1]
                json_str = "".join(ch for ch in json_str if ord(ch) >= 32 or ch in ['\n', '\r', '\t'])
                json_str = re.sub(r'//.*', '', json_str)
                return json.loads(json_str)
        except Exception as e:
            logger.warning(f"JSON parse failed: {e}")
        return None

    @staticmethod
    def _is_real_value(val: str) -> bool:
        """Check if a value is genuine data vs. placeholder/garbage."""
        if not val:
            return False
        v = val.strip()
        if len(v) <= 2:
            return False
        lower = v.lower()
        if re.match(r'^(not |please |refer |see |based on |address provided|provided by|no )', lower):
            return False
        if lower in ('null', 'none', 'n/a', 'na', 'unknown', 'redacted', 'under', 'signature'):
            return False
        if any(tok in lower for tok in [
            'redacted', 'not available', 'not applicable', 'not provided',
            'refer to appendix', 'separate document', 'provided by principal',
            'provided by investigator', 'statistical methods', 'continuous data',
            'of the center', 'of the centre', 'at each trial', 'at each site',
            'at each study', 'to be determined', 'to be confirmed', 'will be provided',
            'responsible for', 'listed above', 'described in',
        ]):
            return False
        if re.match(r'^\(.*\)', v):
            return False
        if '...' in v or re.match(r'^[\s.\d]+$', v):
            return False
        if re.match(r'^[a-z]+$', v) and len(v) <= 8:
            return False
        return True

    def _clean_all_fields(self, form_dict: Dict) -> Dict:
        """Clean cid artifacts from all string values and nullify garbage."""
        cleaned = {}
        for k, v in form_dict.items():
            if isinstance(v, str):
                v = _clean_cid_artifacts(v)
                if v and not self._is_real_value(v):
                    v = None
            elif isinstance(v, list):
                v = [_clean_cid_artifacts(item) if isinstance(item, str) else item for item in v]
            cleaned[k] = v
        return cleaned

    def _build_llm_context(self, full_text: str, max_chars: int = 16000) -> str:
        """Build smart LLM context using shared density-based page scoring."""
        from backend.utils.pdf_ingest import build_smart_context
        return build_smart_context(full_text, max_chars=max_chars, purpose="fda_forms")

    def _validate_candidate(self, text: str, expected_type: str) -> bool:
        """Validate a candidate value using NER when available."""
        if not text or len(text) < 3:
            return False
        text_lower = text.lower().strip()

        garbage = ['null', 'none', 'n/a', 'unknown', 'redacted', 'signature', 'under', 'date', 'title']
        if text_lower in garbage:
            return False

        nlp = self._nlp_general or self._nlp
        if not nlp:
            return True

        if expected_type == 'ORG':
            org_indicators = ['inc', 'ltd', 'corp', 'llc', 'pharmaceuticals', 'company',
                              'therapeutics', 'pharma', 'dndi', 'foundation', 'university',
                              'institute', 'hospital']
            if any(x in text_lower for x in org_indicators):
                return True
            try:
                doc = nlp(text)
                return any(ent.label_ in ('ORG', 'ORGANIZATION') for ent in doc.ents)
            except Exception:
                return True

        elif expected_type == 'PERSON':
            words = text.split()
            if len(words) < 2:
                return False
            non_names = ['principal', 'investigator', 'study', 'director', 'medical', 'monitor',
                         'at', 'each', 'trial', 'site']
            if all(w.lower() in non_names for w in words):
                return False
            institution_words = [
                'hospital', 'university', 'institute', 'center', 'centre', 'clinic',
                'foundation', 'department', 'laboratory', 'school', 'college',
                'plataforma', 'centro', 'research', 'faculty', 'division',
            ]
            if any(iw in text_lower for iw in institution_words):
                return False
            if len(words) > 6:
                return False
            try:
                doc = nlp(text)
                if any(ent.label_ == 'PERSON' for ent in doc.ents):
                    return True
            except Exception:
                pass
            if len(words) >= 2 and words[0][0].isupper() and words[-1][0].isupper():
                return True
            return False

        return True

    def _parse_address_components(self, form_dict: Dict, addr_key: str,
                                   city_key: str, state_key: str,
                                   zip_key: str, country_key: str):
        """Parse a composite address string into structured city/state/zip/country."""
        addr = form_dict.get(addr_key)
        if not addr or not isinstance(addr, str):
            return

        all_filled = all(
            form_dict.get(k) and self._is_real_value(str(form_dict[k]))
            for k in [city_key, state_key, zip_key, country_key]
        )
        if all_filled:
            return

        # Strip phone/fax/email lines that leaked into address
        addr_clean = re.sub(r'(?i)(phone|tel|fax|email)[:\s]*\S+.*', '', addr).strip()
        if addr_clean:
            form_dict[addr_key] = addr_clean

        is_us = bool(re.search(r'\b\d{5}(?:-\d{4})?\b|united\s+states|\busa?\b', addr, re.IGNORECASE))
        if is_us:
            try:
                import usaddress
                tagged, _ = usaddress.tag(addr)
                if tagged.get('PlaceName') and not form_dict.get(city_key):
                    form_dict[city_key] = tagged['PlaceName']
                if tagged.get('StateName') and not form_dict.get(state_key):
                    form_dict[state_key] = tagged['StateName']
                if tagged.get('ZipCode') and not form_dict.get(zip_key):
                    form_dict[zip_key] = tagged['ZipCode']
            except Exception:
                pass

        if not form_dict.get(zip_key):
            zip_match = re.search(r'(?:,\s*|[A-Za-z]\s+)(\d{4,6}(?:-\d{3,4})?)\b', addr)
            if zip_match:
                form_dict[zip_key] = zip_match.group(1)

        if not form_dict.get(country_key):
            country_match = re.search(
                r'(?i)\b(United States|USA|US|United Kingdom|UK|Switzerland|Germany|France|'
                r'Canada|Australia|India|China|Japan|Brazil|Spain|Italy|Bolivia|'
                r'Argentina|Mexico|Netherlands|Belgium|Sweden|Norway|Denmark|Austria|'
                r'South Korea|Singapore|Israel|South Africa|Colombia|Peru|Chile)\b',
                addr
            )
            if country_match:
                form_dict[country_key] = country_match.group(1)

        if not form_dict.get(city_key):
            caps_city = re.search(r'\b([A-Z]{3,})\b', addr)
            if caps_city and caps_city.group(1) not in ('USA', 'UK', 'PO', 'BOX', 'NA', 'IND', 'INC'):
                form_dict[city_key] = caps_city.group(1).title()
            else:
                parts = [p.strip() for p in addr.split(',')]
                if len(parts) >= 3:
                    candidate = parts[-2].strip() if form_dict.get(country_key) else parts[-1].strip()
                    candidate = re.sub(r'\d{4,}', '', candidate).strip()
                    if candidate and len(candidate) > 2 and not re.match(r'^\d+$', candidate):
                        form_dict[city_key] = candidate

    def self_validate(self, extracted: Dict[str, Any], source_text: str) -> Dict[str, Any]:
        """LLM auditor: compare each extracted field against source text."""
        form_1571 = extracted.get('fda_1571', {})
        form_1572 = extracted.get('fda_1572', {})

        fields_to_check = {}
        for k, v in form_1571.items():
            if v and isinstance(v, str) and v.strip():
                fields_to_check[f"1571.{k}"] = str(v)
        for k, v in form_1572.items():
            if v and isinstance(v, str) and v.strip():
                fields_to_check[f"1572.{k}"] = str(v)

        if not fields_to_check:
            return {"overall_confidence": 0, "field_scores": {}, "flagged_fields": []}

        if not self._llm:
            return {
                "overall_confidence": 0.5,
                "field_scores": {k: {"verdict": "unverifiable", "score": 0.3} for k in fields_to_check},
                "flagged_fields": []
            }

        smart_context = self._build_llm_context(source_text, max_chars=10000)

        prompt = f"""You are a clinical trial data auditor. Verify each extracted field against the source text.

SOURCE TEXT:
{smart_context}

EXTRACTED FIELDS:
{json.dumps(fields_to_check, indent=2)}

For EACH field, respond with:
- "correct" if the value accurately matches the source text
- "suspect" if the value is partially correct or slightly off
- "wrong" if the value is fabricated, a sentence fragment, or contradicts the source
- "unverifiable" if the source text doesn't contain enough info to verify

Return ONLY valid JSON:
{{
  "fields": {{
    "<field_key>": {{"verdict": "correct|suspect|wrong|unverifiable", "reason": "brief explanation"}},
    ...
  }}
}}"""

        verdict_to_score = {"correct": 1.0, "suspect": 0.5, "wrong": 0.0, "unverifiable": 0.3}

        try:
            logger.info("Running self-validation on extracted fields...")
            response = self._llm.invoke(prompt)
            if hasattr(response, 'strip'):
                response = response.strip()
            else:
                response = str(response).strip()
            result = self._parse_llm_json(response)

            if not result or "fields" not in result:
                logger.warning("Self-validation returned unparseable result, assuming pass")
                return {
                    "overall_confidence": 0.7,
                    "field_scores": {k: {"verdict": "unverifiable", "score": 0.3} for k in fields_to_check},
                    "flagged_fields": []
                }

            field_scores = {}
            flagged = []
            scores = []
            for key, info in result["fields"].items():
                verdict = info.get("verdict", "unverifiable") if isinstance(info, dict) else "unverifiable"
                reason = info.get("reason", "") if isinstance(info, dict) else ""
                score = verdict_to_score.get(verdict, 0.3)
                field_scores[key] = {"verdict": verdict, "score": score, "reason": reason}
                scores.append(score)
                if verdict in ("wrong", "suspect"):
                    flagged.append(key)

            overall = round(sum(scores) / len(scores), 2) if scores else 0
            logger.info(f"Self-validation complete: confidence={overall}, flagged={len(flagged)} fields")

            return {
                "overall_confidence": overall,
                "field_scores": field_scores,
                "flagged_fields": flagged
            }

        except Exception as e:
            logger.error(f"Self-validation failed: {e}")
            return {
                "overall_confidence": 0.5,
                "field_scores": {},
                "flagged_fields": [],
                "error": str(e)
            }

    def _auto_correct(self, form_1571: Dict, form_1572: Dict,
                      wrong_fields: List[str], source_text: str,
                      validation: Dict) -> List[Dict]:
        """Re-extract fields flagged as 'wrong' by self-validation."""
        if not wrong_fields or not self._llm:
            return []

        field_context = []
        field_snippets = []
        for fkey in wrong_fields:
            parts = fkey.split('.', 1)
            if len(parts) != 2:
                continue
            form_type, field = parts
            score = validation.get('field_scores', {}).get(fkey, {})
            reason = score.get('reason', '')
            old_val = (form_1571 if form_type == '1571' else form_1572).get(field, '')
            field_context.append(f"- {field} (form {form_type}): was '{old_val}' — WRONG because: {reason}")

            keywords = field.replace('_', ' ').split()
            for kw in keywords:
                if len(kw) < 3:
                    continue
                for m in re.finditer(re.escape(kw), source_text, re.IGNORECASE):
                    start = max(0, m.start() - 200)
                    end = min(len(source_text), m.end() + 200)
                    snippet = source_text[start:end].strip()
                    if snippet and len(snippet) > 20:
                        field_snippets.append(f"[{field}] ...{snippet}...")
                        break

        if not field_context:
            return []

        fields_json = ', '.join(
            f'"{fk.split(".", 1)[1]}": "corrected value or null"'
            for fk in wrong_fields if '.' in fk
        )

        smart_context = self._build_llm_context(source_text, max_chars=14000)

        snippet_block = ""
        if field_snippets:
            snippet_block = "\n\nFIELD-SPECIFIC CONTEXT (text near each field's keywords):\n" + chr(10).join(field_snippets[:15])

        prompt = f"""You are a Clinical Trial Protocol extractor performing an AUTOMATIC CORRECTION pass.

The following fields were flagged as WRONG by a validation audit. Re-extract them from the source text.

SOURCE TEXT:
{smart_context}{snippet_block}

FIELDS TO CORRECT:
{chr(10).join(field_context)}

RULES:
- Extract the correct value from the source text
- Return null if the information genuinely does not exist in the source text
- Do NOT hallucinate or guess
- For investigator_name: must be a real person's full name, not a title or phrase
- For sponsor_name: must be the organization name only, not their address or phone
- For dosage_form: look for tablet, capsule, injection, solution, suspension, etc.
- For route_of_administration: look for oral, intravenous, intramuscular, subcutaneous, topical, etc.
- For drug_name: look for the investigational product / compound name, not the study title

Return ONLY valid JSON:
{{
  {fields_json}
}}"""

        try:
            logger.info(f"Auto-correcting {len(wrong_fields)} field(s)...")
            response = self._llm.invoke(prompt)
            if hasattr(response, 'strip'):
                response = response.strip()
            else:
                response = str(response).strip()
            corrections = self._parse_llm_json(response)
            if not corrections:
                logger.warning("Auto-correction LLM returned unparseable result")
                return []

            log = []
            for fkey in wrong_fields:
                parts = fkey.split('.', 1)
                if len(parts) != 2:
                    continue
                form_type, field = parts
                form_dict = form_1571 if form_type == '1571' else form_1572
                old_val = form_dict.get(field)
                new_val = corrections.get(field)

                if new_val and str(new_val).lower() not in ('null', 'none', 'n/a', ''):
                    new_val = _clean_cid_artifacts(str(new_val))
                    if new_val and self._is_real_value(new_val):
                        # Protect well-formed values from being overwritten with garbage
                        if field == 'study_phase' and old_val and re.match(r'Phase\s+\d', str(old_val)):
                            logger.info(f"  Keeping well-formed {field}: '{old_val}'")
                            continue
                        if field == 'protocol_number' and old_val and len(str(old_val)) >= 5:
                            logger.info(f"  Keeping well-formed {field}: '{old_val}'")
                            continue
                        form_dict[field] = new_val
                        log.append({
                            "field": field, "form_type": form_type,
                            "old_value": old_val, "new_value": new_val,
                            "source": "auto_correction",
                            "timestamp": datetime.utcnow().isoformat()
                        })
                        logger.info(f"  Corrected {field}: '{old_val}' -> '{new_val}'")
                    else:
                        form_dict[field] = None
                        logger.info(f"  Cleared {field}: correction was also garbage")
                else:
                    form_dict[field] = None
                    logger.info(f"  Cleared {field}: not in source")

            logger.info(f"Auto-correction complete: {len(log)} field(s) fixed")
            return log

        except Exception as e:
            logger.error(f"Auto-correction failed: {e}")
            return []

    # ---- Core pipeline ----

    def process_pdf(self, pdf_path: str, log_callback=None) -> Dict[str, Any]:
        if log_callback:
            log_callback(f"Processing PDF: {pdf_path}")

        full_text, structured_data = self._extract_text_with_tables(pdf_path)
        self._last_full_text = full_text
        doc_hash = self._compute_hash(pdf_path)

        result = self.process_text(full_text, structured_data, log_callback)
        result['document_hash'] = doc_hash
        return result

    def process_text(self, full_text: str, structured_data: Dict = None, log_callback=None) -> Dict[str, Any]:
        if structured_data is None:
            structured_data = {}

        # Step 1: Regex + table extraction
        form_1571 = self._extract_1571_basic(full_text, structured_data)
        form_1572 = self._extract_1572_basic(full_text, structured_data)

        # Step 2: LLM extraction with smart context
        if self._llm:
            try:
                if log_callback:
                    log_callback("Running AI extraction...")
                context = self._build_llm_context(full_text)
                consolidated = self._llm_extract(context, form_1571, form_1572)
                if consolidated:
                    for key, val in consolidated.get("fda_1571", {}).items():
                        if val and self._is_real_value(str(val)) and not form_1571.get(key):
                            form_1571[key] = val
                    for key, val in consolidated.get("fda_1572", {}).items():
                        if val and self._is_real_value(str(val)) and not form_1572.get(key):
                            form_1572[key] = val
            except Exception as e:
                logger.error(f"LLM extraction failed: {e}")

        # Step 3: Cross-fill shared fields between forms
        for field in ['protocol_title', 'protocol_number', 'study_phase']:
            if form_1571.get(field) and not form_1572.get(field):
                form_1572[field] = form_1571[field]
            elif form_1572.get(field) and not form_1571.get(field):
                form_1571[field] = form_1572[field]

        # Step 4: Clean cid artifacts from ALL values
        form_1571 = self._clean_all_fields(form_1571)
        form_1572 = self._clean_all_fields(form_1572)

        # Step 5: NER-based validation for key fields
        if self._nlp_general or self._nlp:
            inv_name = form_1572.get('investigator_name')
            if inv_name and not self._validate_candidate(inv_name, 'PERSON'):
                logger.info(f"NER rejected investigator_name: '{inv_name}'")
                form_1572['investigator_name'] = None

            sponsor = form_1571.get('sponsor_name')
            if sponsor:
                # Strip phone/fax that leaked into sponsor name
                phone_match = re.search(r'(?i)(?:phone|tel|fax)[:\s]*(\+?[\d\s\-()]{7,20})', sponsor)
                if phone_match and not form_1571.get('contact_phone'):
                    form_1571['contact_phone'] = phone_match.group(1).strip()
                sponsor_clean = re.sub(r'(?i)\n?(phone|tel|fax)[:\s]*\S+.*', '', sponsor).strip()

                # If sponsor_name contains an address (commas + city/zip pattern),
                # split: first part = org name, rest -> sponsor_address for parsing
                parts = [p.strip() for p in sponsor_clean.split(',')]
                if len(parts) >= 3 and not form_1571.get('sponsor_address'):
                    form_1571['sponsor_name'] = parts[0]
                    form_1571['sponsor_address'] = ', '.join(parts[1:])
                elif sponsor_clean != sponsor:
                    form_1571['sponsor_name'] = sponsor_clean

        # Step 5b: UMLS-based indication NER validation
        try:
            indication_val = form_1571.get('indication')
            umls_indication = self._extract_indication_umls(full_text[:5000])
            if umls_indication and not indication_val:
                form_1571['indication'] = umls_indication['text']
                logger.info(f"UMLS NER filled indication: {umls_indication['text']} (CUI: {umls_indication.get('umls_id')})")
            if umls_indication:
                form_1571['indication_umls_cui'] = umls_indication.get('umls_id')
                form_1571['indication_umls_name'] = umls_indication.get('canonical_name')
        except Exception as e:
            logger.debug(f"UMLS indication NER skipped: {e}")

        # Step 6: Validate required fields
        validation_1571 = self._validate_form(form_1571, '1571')
        validation_1572 = self._validate_form(form_1572, '1572')

        # Step 7: Self-validation via LLM audit
        extracted = {'fda_1571': form_1571, 'fda_1572': form_1572}
        self_val = self.self_validate(extracted, full_text)

        # Step 8: Auto-correct wrong fields
        correction_log = []
        wrong_fields = [f for f in self_val.get('flagged_fields', [])
                        if self_val.get('field_scores', {}).get(f, {}).get('verdict') == 'wrong']
        if wrong_fields:
            correction_log = self._auto_correct(form_1571, form_1572, wrong_fields, full_text, self_val)
            # Re-clean after corrections
            form_1571 = self._clean_all_fields(form_1571)
            form_1572 = self._clean_all_fields(form_1572)
            # Re-validate
            validation_1571 = self._validate_form(form_1571, '1571')
            validation_1572 = self._validate_form(form_1572, '1572')

        # Step 9: Parse composite addresses into structured components
        self._parse_address_components(
            form_1571, 'sponsor_address', 'sponsor_city', 'sponsor_state',
            'sponsor_zipcode', 'sponsor_country'
        )
        self._parse_address_components(
            form_1572, 'investigator_address', 'investigator_city', 'investigator_state',
            'investigator_zip', 'investigator_country'
        )
        self._parse_address_components(
            form_1572, 'irb_address', 'irb_city', 'irb_state',
            'irb_zip', 'irb_country'
        )

        return {
            'document_hash': hashlib.sha256(full_text.encode()).hexdigest(),
            'fda_1571': form_1571,
            'fda_1572': form_1572,
            'validation': {'form_1571': validation_1571, 'form_1572': validation_1572},
            'self_validation': self_val,
            'correction_log': correction_log,
            'metadata': {
                'processed_at': datetime.utcnow().isoformat(),
                'text_length': len(full_text),
                'structured_fields_found': len(structured_data),
            }
        }

    # ---- PDF reading ----

    def _extract_text_with_tables(self, pdf_path: str) -> tuple:
        full_text = ""
        structured_data = {}
        try:
            import pdfplumber
            with pdfplumber.open(pdf_path) as pdf:
                for page_num, page in enumerate(pdf.pages):
                    if page_num < 5:
                        tables = page.extract_tables()
                        for table in tables:
                            if table:
                                structured_data.update(self._parse_table(table))
                    text = page.extract_text() or ""
                    full_text += f"\n--- PAGE {page_num + 1} ---\n{text}\n"
        except Exception:
            try:
                import fitz
                doc = fitz.open(pdf_path)
                for page in doc:
                    full_text += page.get_text("text") + "\n\n"
                doc.close()
            except Exception as e:
                logger.error(f"PDF extraction failed: {e}")
        return full_text, structured_data

    def _parse_table(self, table: List[List[str]]) -> Dict:
        data = {}
        mappings = {
            'protocol_number': ['protocol number', 'protocol id', 'study id', 'study number'],
            'drug_name': ['name of product', 'investigational product', 'active ingredient'],
            'sponsor_name': ['sponsor', 'name of sponsor'],
            'indication': ['indication', 'clinical indication'],
            'study_phase': ['phase'],
            'protocol_title': ['protocol title', 'study title', 'full title'],
            'investigator_name': ['principal investigator', 'coordinating investigator'],
        }
        for row in table:
            if not row:
                continue
            cells = [str(c).strip() if c else "" for c in row]
            if not any(cells):
                continue
            key_candidate = cells[0].lower().strip(': ')
            value_candidate = ' '.join(cells[1:]).strip()
            for ik, syns in mappings.items():
                if any(syn in key_candidate for syn in syns):
                    if value_candidate:
                        data[ik] = value_candidate
                    break
        return data

    def _compute_hash(self, pdf_path: str) -> str:
        sha = hashlib.sha256()
        with open(pdf_path, "rb") as f:
            for block in iter(lambda: f.read(4096), b""):
                sha.update(block)
        return sha.hexdigest()

    # ---- Regex-based extraction ----

    def _extract_1571_basic(self, text: str, structured: Dict) -> Dict:
        result = {
            "ind_number": None, "submission_type": None, "drug_name": None,
            "dosage_form": None, "route_of_administration": None, "indication": None,
            "study_phase": None, "protocol_title": None, "protocol_number": None,
            "sponsor_name": None, "sponsor_address": None, "sponsor_city": None,
            "sponsor_state": None, "sponsor_zipcode": None, "sponsor_country": None,
            "sponsor_fax": None, "contact_person": None, "contact_phone": None,
            "contact_email": None, "serial_number": None, "signed_by": None,
            "monitor_name": None, "safety_officer": None,
            "cross_reference_inds": [],
        }
        for key in result:
            if key in structured and structured[key]:
                result[key] = structured[key]

        if not result['protocol_number']:
            for p in [r'(?i)Protocol\s+(?:Number|No\.?|Code|ID)[:\s]+([A-Z0-9][A-Z0-9\-_]{4,})',
                       r'(?i)(NCT\d{8})']:
                m = re.search(p, text)
                if m:
                    result['protocol_number'] = m.group(1)
                    break

        if not result['protocol_title']:
            for p in [
                r'(?i)(?:Protocol\s+Title|Full\s+Title|Study\s+Title)[:\s]*\n?\s*(.+?)(?:\n\n|\n[A-Z])',
                r'(?i)^(.+?(?:Phase|Study|Trial|Investigation).+?)$',
            ]:
                m = re.search(p, text, re.MULTILINE)
                if m:
                    title = m.group(1).strip()
                    if len(title) > 20 and len(title) < 500:
                        result['protocol_title'] = title
                        break

        if not result['study_phase']:
            m = re.search(r'(?i)Phase[:\s]+(I{1,3}|IV|[1-4])\b', text)
            if m:
                roman = {'I': '1', 'II': '2', 'III': '3', 'IV': '4'}
                p = m.group(1).upper()
                result['study_phase'] = f"Phase {roman.get(p, p)}"

        if not result['dosage_form']:
            for p in [
                r'(?i)Dosage\s+Form[:\s]+(.+?)(?:\n|$)',
                r'(?i)(?:tablets?|capsules?|injection|solution|powder|suspension|syrup)(?:\s+for\s+\w+)?',
            ]:
                m = re.search(p, text)
                if m:
                    val = m.group(1).strip() if m.lastindex else m.group(0).strip()
                    if len(val) >= 3:
                        result['dosage_form'] = val[:80]
                        break

        if not result['route_of_administration']:
            for p in [
                r'(?i)Route\s+of\s+Administration[:\s]+(.+?)(?:\n|$)',
                r'(?i)(?:administered|given)\s+(?:by\s+)?(?:the\s+)?(oral(?:ly)?|intravenous(?:ly)?|subcutaneous(?:ly)?|intramuscular(?:ly)?|topical(?:ly)?)',
            ]:
                m = re.search(p, text)
                if m:
                    val = m.group(1).strip() if m.lastindex else m.group(0).strip()
                    route_map = {'orally': 'Oral', 'oral': 'Oral', 'intravenous': 'Intravenous',
                                 'intravenously': 'Intravenous', 'subcutaneous': 'Subcutaneous',
                                 'subcutaneously': 'Subcutaneous', 'intramuscular': 'Intramuscular',
                                 'intramuscularly': 'Intramuscular', 'topical': 'Topical',
                                 'topically': 'Topical'}
                    result['route_of_administration'] = route_map.get(val.lower(), val[:50])
                    break

        if not result['contact_email']:
            em = re.search(r'[\w.+-]+@[\w-]+\.[\w.-]+', text)
            if em:
                result['contact_email'] = em.group(0)

        if not result['contact_phone']:
            ph = re.search(r'(?i)(?:Phone|Tel(?:ephone)?)[:\s]*(\+?[\d\s\-()]{7,20})', text)
            if ph:
                result['contact_phone'] = ph.group(1).strip()

        if not result['sponsor_fax']:
            fx = re.search(r'(?i)Fax[:\s]*(\+?[\d\s\-()]{7,20})', text)
            if fx:
                result['sponsor_fax'] = fx.group(1).strip()

        return result

    def _extract_1572_basic(self, text: str, structured: Dict) -> Dict:
        result = {
            "protocol_title": None, "protocol_number": None,
            "investigator_name": None, "investigator_address": None,
            "investigator_city": None, "investigator_state": None,
            "investigator_zip": None, "investigator_country": None,
            "investigator_phone": None, "investigator_email": None,
            "irb_name": None, "irb_address": None, "irb_city": None,
            "irb_state": None, "irb_zip": None, "irb_country": None,
            "research_facility": None, "research_facility_address": None,
            "clinical_lab": None, "clinical_lab_address": None,
            "study_sites": [], "sub_investigators": [], "clinical_laboratories": [],
            "study_phase": None,
        }
        for key in ['protocol_number', 'investigator_name']:
            if key in structured and structured[key]:
                result[key] = structured[key]

        if not result['investigator_name']:
            for p in [
                r'(?i)Principal\s+Investigator[:\s]+(.+?)(?=\n|$)',
                r'(?i)Study\s+Director[:\s]+(.+?)(?=\n|$)',
                r'(?i)Coordinating\s+Investigator[:\s]+(.+?)(?=\n|$)',
            ]:
                m = re.search(p, text)
                if m:
                    name = m.group(1).strip()[:100]
                    if len(name) > 3:
                        result['investigator_name'] = name
                        break

        if not result['irb_name']:
            for p in [
                r'(?i)(?:IRB|Ethics\s+Committee|IEC)[:\s]+(.+?)(?=\n|$)',
                r'(?i)Institutional\s+Review\s+Board[:\s]+(.+?)(?=\n|$)',
            ]:
                m = re.search(p, text)
                if m:
                    name = m.group(1).strip()[:150]
                    if len(name) > 3:
                        result['irb_name'] = name
                        break

        if not result['research_facility']:
            for p in [
                r'(?i)(?:Research\s+Facility|Study\s+Site|Clinical\s+Site|Study\s+Center)[:\s]+(.+?)(?=\n|$)',
                r'(?i)(?:Site\s+Name|Center\s+Name)[:\s]+(.+?)(?=\n|$)',
            ]:
                m = re.search(p, text)
                if m:
                    val = m.group(1).strip()[:150]
                    if len(val) > 3:
                        result['research_facility'] = val
                        break

        if not result['clinical_lab']:
            for p in [
                r'(?i)(?:Clinical\s+Laboratory|Central\s+Laboratory|Local\s+Laboratory)[:\s]+(.+?)(?=\n|$)',
                r'(?i)(?:Laboratory\s+(?:Name|Facility))[:\s]+(.+?)(?=\n|$)',
            ]:
                m = re.search(p, text)
                if m:
                    val = m.group(1).strip()[:150]
                    if len(val) > 3:
                        result['clinical_lab'] = val
                        break

        if not result['clinical_laboratories']:
            lab_patterns = [
                r'(?i)(?:Clinical\s+Laborator(?:y|ies)|Central\s+(?:Conventional\s+)?Serology|PCR\s+Analysis|Quality\s+Control\s+PCR)\s*\n\s*(.+?)(?:\n\n|\n(?:[A-Z]{2,}|\d))',
            ]
            for lp in lab_patterns:
                for m in re.finditer(lp, text, re.DOTALL):
                    labs = [l.strip() for l in m.group(1).split('\n') if l.strip() and len(l.strip()) > 5]
                    result['clinical_laboratories'].extend(labs)
            facility_names = re.findall(
                r'((?:Laboratorio|Instituto|CEADES|Laboratory)\s+[^\n]{5,80})',
                text
            )
            for fn in facility_names:
                fn = fn.strip()
                if fn and len(fn) > 10 and fn not in result['clinical_laboratories']:
                    result['clinical_laboratories'].append(fn)
            result['clinical_laboratories'] = result['clinical_laboratories'][:10]

        if not result['research_facility']:
            facility_patterns = [
                r'((?:Plataforma|Centro|Hospital|Institut[eo]|Facultad|Universidad)\s+[^\n]{5,80})',
            ]
            facilities = []
            for fp in facility_patterns:
                for m in re.finditer(fp, text):
                    name = m.group(1).strip()
                    if len(name) > 10 and name not in facilities:
                        facilities.append(name)
            if facilities:
                result['research_facility'] = facilities if len(facilities) > 1 else facilities[0]

        return result

    # ---- UMLS-based indication NER ----

    def _extract_indication_umls(self, text: str) -> Optional[Dict]:
        """Extract the primary clinical indication using UMLS semantic types."""
        try:
            from backend.utils.bio_nlp import extract_bio_entities, DISEASE_TUIS
            entities = extract_bio_entities(text, max_chars=5000, tui_filter=DISEASE_TUIS)
            if not entities:
                return None

            best = max(entities, key=lambda e: (e.get("confidence", 0), len(e.get("text", ""))))
            return {
                "text": best.get("canonical_name") or best["text"],
                "umls_id": best.get("umls_id"),
                "canonical_name": best.get("canonical_name"),
                "types": sorted(best.get("types", set())),
                "confidence": best.get("confidence", 0),
            }
        except Exception as e:
            logger.debug(f"UMLS indication extraction failed: {e}")
            return None

    # ---- LLM extraction ----

    def _llm_extract(self, context_text: str, hints_1571: Dict, hints_1572: Dict) -> Optional[Dict]:
        compact = {k: v for k, v in hints_1571.items() if isinstance(v, str) and self._is_real_value(v)}

        prompt = f"""Extract ALL clinical trial fields from this protocol text. Return valid JSON only.

TEXT:
{context_text[:12000]}

HINTS (verify against text):
{json.dumps(compact)}

Return JSON with keys "fda_1571" and "fda_1572" containing ALL extracted fields.
For fda_1571: sponsor_name (organization name ONLY, not address), drug_name, indication, study_phase (format: "Phase N"), protocol_title, protocol_number, contact_phone, contact_email, etc.
For fda_1572: investigator_name (full legal name of a PERSON, not a phrase or title), protocol_title, protocol_number, irb_name, etc.
Use null for fields not found. Do NOT guess or hallucinate."""

        try:
            response = self._llm.invoke(prompt)
            return self._parse_llm_json(response)
        except Exception as e:
            logger.error(f"LLM extraction failed: {e}")
        return None

    def _validate_form(self, data: Dict, form_type: str) -> Dict:
        errors = []
        if form_type == '1571':
            for f in ['drug_name', 'study_phase', 'protocol_number', 'sponsor_name']:
                if not data.get(f):
                    errors.append(f"Missing: {f}")
        elif form_type == '1572':
            for f in ['investigator_name', 'protocol_number']:
                if not data.get(f):
                    errors.append(f"Missing: {f}")
        non_null = sum(1 for v in data.values() if v)
        completeness = non_null / len(data) if data else 0
        return {
            'valid': len(errors) == 0,
            'errors': errors,
            'completeness': round(completeness, 2),
            'fields_found': non_null,
            'total_fields': len(data),
        }

    def re_extract_with_feedback(self, source_text: str, current_data: Dict,
                                  corrections: Dict, form_type: str = "1571") -> Dict:
        form_key = f"fda_{form_type}"
        current = current_data.get(form_key, {})
        updated = dict(current)
        log = []
        for k, v in corrections.items():
            updated[k] = v
            log.append({
                "field": k, "old_value": current.get(k), "new_value": v,
                "source": "user_correction", "timestamp": datetime.utcnow().isoformat()
            })
        return {"updated_fields": updated, "correction_log": log}
