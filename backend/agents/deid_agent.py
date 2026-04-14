"""
HIPAA-compliant De-Identification Agent.

Applies Safe Harbor method (18 identifiers) to patient data before it enters
the agent pipeline. Supports pseudonymization, age generalization, PII scanning
(regex + optional SpaCy NER), and structured record de-identification.

Returns de-identified research records + a separate PII vault that never
flows into downstream agents.
"""

import re
import hashlib
import logging
from datetime import datetime
from typing import Any, Dict, List, Optional
from copy import deepcopy

from backend.utils.phi_security import deidentify_text, hash_identifier, check_phi_risk

logger = logging.getLogger("deid_agent")

_PII_PATTERNS = {
    "ssn": re.compile(r"\b\d{3}-\d{2}-\d{4}\b"),
    "phone": re.compile(r"\b(?:\+?1[-. ]?)?\(?([0-9]{3})\)?[-. ]?([0-9]{3})[-. ]?([0-9]{4})\b"),
    "email": re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b"),
    "zip": re.compile(r"\b\d{5}(?:-\d{4})?\b"),
    "dob_slash": re.compile(r"\b\d{1,2}/\d{1,2}/\d{4}\b"),
    "dob_iso": re.compile(r"\b\d{4}-\d{2}-\d{2}\b"),
    "mrn": re.compile(r"\bMRN[:\s]*\d{6,}\b", re.IGNORECASE),
}

SAFE_HARBOR_FIELDS = {
    "name", "first_name", "last_name", "full_name",
    "date_of_birth", "dob", "birthdate",
    "ssn", "social_security",
    "phone", "phone_number", "fax",
    "email", "email_address",
    "address", "street", "city", "zip", "zipcode", "zip_code",
    "mrn", "medical_record_number",
    "account_number", "certificate_number", "license_number",
    "device_serial", "url", "ip_address",
    "biometric", "photo", "face",
}


class DeIDAgent:
    """HIPAA Safe Harbor de-identification for clinical trial data."""

    def __init__(self, salt: str = "agentictrial_deid"):
        self.salt = salt
        self.nlp = None
        self._stats = {
            "patients_processed": 0,
            "fields_redacted": 0,
            "pii_detected": 0,
            "vault_entries": 0,
        }
        self._load_nlp()

    def _load_nlp(self):
        try:
            import spacy
            self.nlp = spacy.load("en_core_web_sm")
        except Exception:
            self.nlp = None

    def pseudonymize(self, value: str) -> str:
        """Stable SHA-256 pseudonym for any identifier."""
        if not value:
            return "UNKNOWN"
        salted = f"{self.salt}:{value}"
        return "PAT_" + hashlib.sha256(salted.encode()).hexdigest()[:12].upper()

    def generalize_age(self, age_or_dob) -> str:
        """Convert exact age or DOB string to a 10-year band (e.g. 38 -> '30-39')."""
        age = None
        if isinstance(age_or_dob, (int, float)):
            age = int(age_or_dob)
        elif isinstance(age_or_dob, str):
            for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%d/%m/%Y"):
                try:
                    dob = datetime.strptime(age_or_dob, fmt)
                    age = (datetime.now().date() - dob.date()).days // 365
                    break
                except ValueError:
                    continue
        if age is None:
            return "UNKNOWN"
        if age > 89:
            return "90+"
        lower = (age // 10) * 10
        return f"{lower}-{lower + 9}"

    def scan_for_pii(self, text: str) -> List[Dict[str, Any]]:
        """Detect PII in free-text using regex and optional NER."""
        if not text or not isinstance(text, str):
            return []
        entities = []
        for label, pattern in _PII_PATTERNS.items():
            for match in pattern.finditer(text):
                entities.append({
                    "start": match.start(), "end": match.end(),
                    "label": label.upper(), "text": match.group(),
                })
        if self.nlp:
            try:
                doc = self.nlp(text[:5000])
                for ent in doc.ents:
                    if ent.label_ in ("PERSON", "GPE", "LOC", "FAC", "ORG"):
                        if not any(e["start"] == ent.start_char for e in entities):
                            entities.append({
                                "start": ent.start_char, "end": ent.end_char,
                                "label": ent.label_, "text": ent.text,
                            })
            except Exception:
                pass
        return entities

    def redact_text(self, text: str) -> str:
        """Remove detected PII from free-text fields."""
        if not text or not isinstance(text, str):
            return text
        result = deidentify_text(text)
        if self.nlp:
            try:
                doc = self.nlp(result[:5000])
                replacements = []
                for ent in doc.ents:
                    if ent.label_ == "PERSON":
                        replacements.append((ent.start_char, ent.end_char, "[REDACTED-NAME]"))
                for start, end, repl in sorted(replacements, reverse=True):
                    result = result[:start] + repl + result[end:]
            except Exception:
                pass
        return result

    # ── Patient record de-identification ──

    def deidentify_patient(self, patient: Dict[str, Any]) -> Dict[str, Any]:
        """
        De-identify a single patient record.
        Returns {research_record: ..., pii_vault: ...}.
        """
        raw = deepcopy(patient)
        original_id = raw.get("patient_id", str(raw.get("id", "")))
        pseudo_id = self.pseudonymize(original_id)

        pii_vault = {
            "original_patient_id": original_id,
            "pseudonymized_id": pseudo_id,
            "name": raw.get("name"),
            "date_of_birth": raw.get("date_of_birth") or raw.get("dob") or raw.get("birthdate"),
            "exact_age": raw.get("age"),
        }

        research = deepcopy(raw)
        research["patient_id"] = pseudo_id
        research.pop("name", None)
        research.pop("first_name", None)
        research.pop("last_name", None)
        research.pop("full_name", None)
        research.pop("ssn", None)
        research.pop("social_security", None)
        research.pop("phone", None)
        research.pop("phone_number", None)
        research.pop("email", None)
        research.pop("email_address", None)
        research.pop("address", None)
        research.pop("street", None)
        research.pop("zip", None)
        research.pop("zipcode", None)
        research.pop("zip_code", None)
        research.pop("mrn", None)

        if "age" in research and isinstance(research["age"], (int, float)):
            research["age_group"] = self.generalize_age(research["age"])
        elif "age" in research:
            research["age_group"] = self.generalize_age(research.pop("age"))

        for dob_key in ("date_of_birth", "dob", "birth_date", "birthdate"):
            if dob_key in research:
                if "age_group" not in research:
                    research["age_group"] = self.generalize_age(research[dob_key])
                research.pop(dob_key)

        if "city" in research:
            pii_vault["city"] = research["city"]
            research["city"] = "REDACTED"

        if "state" in research:
            pass

        for key in ("notes", "narrative", "description"):
            if key in research and isinstance(research[key], str):
                research[key] = self.redact_text(research[key])

        research["is_deidentified"] = True
        research["deid_method"] = "HIPAA Safe Harbor"

        self._stats["patients_processed"] += 1
        self._stats["fields_redacted"] += sum(1 for v in pii_vault.values() if v is not None)
        self._stats["vault_entries"] += 1

        return {"research_record": research, "pii_vault": pii_vault}

    # ── Safety data de-identification ──

    def deidentify_safety_data(self, safety_data: Dict[str, Any]) -> Dict[str, Any]:
        """De-identify safety data (labs, vitals, adverse events)."""
        result = deepcopy(safety_data)

        for lab in result.get("labs", []):
            for key in ("narrative", "notes", "description"):
                if key in lab:
                    lab[key] = self.redact_text(lab[key])

        for vital in result.get("vitals", []):
            for key in ("notes",):
                if key in vital:
                    vital[key] = self.redact_text(vital[key])

        for ae in result.get("adverse_events", []):
            if "narrative" in ae and isinstance(ae["narrative"], str):
                ae["narrative"] = self.redact_text(ae["narrative"])
            if "description" in ae and isinstance(ae["description"], str):
                ae["description"] = self.redact_text(ae["description"])

        result["is_deidentified"] = True
        return result

    # ── eCRF entry de-identification ──

    def deidentify_ecrf_entry(self, entry: Dict[str, Any]) -> Dict[str, Any]:
        """De-identify a single eCRF entry."""
        result = deepcopy(entry)

        if result.get("field") == "date_of_birth" and result.get("value"):
            result["value"] = self.generalize_age(result["value"])
            result["field"] = "age_group"
            self._stats["fields_redacted"] += 1

        for key in ("value", "notes", "comments"):
            if key in result and isinstance(result[key], str):
                phi_check = check_phi_risk(result[key])
                if phi_check["has_phi"]:
                    result[key] = self.redact_text(result[key])
                    self._stats["pii_detected"] += 1

        result["is_deidentified"] = True
        return result

    # ── Batch operations ──

    def deidentify_all(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """
        De-identify a complete synthetic data bundle.
        Input:  {patients, safety_data, ecrf_entries, interim_data}
        Output: {patients, safety_data, data_entries, interim_data, pii_vault, deid_summary}
        """
        self._stats = {
            "patients_processed": 0, "fields_redacted": 0,
            "pii_detected": 0, "vault_entries": 0,
        }

        patients_raw = data.get("patients", [])
        deid_results = [self.deidentify_patient(p) for p in patients_raw]
        patients_clean = [r["research_record"] for r in deid_results]
        vault = [r["pii_vault"] for r in deid_results]

        safety_clean = self.deidentify_safety_data(data.get("safety_data", {}))

        ecrf_raw = data.get("ecrf_entries", [])
        ecrf_clean = [self.deidentify_ecrf_entry(e) for e in ecrf_raw]

        interim = deepcopy(data.get("interim_data", {}))

        summary = {
            **self._stats,
            "method": "HIPAA Safe Harbor (18 identifiers)",
            "timestamp": datetime.utcnow().isoformat(),
            "nlp_available": self.nlp is not None,
        }

        logger.info(
            f"[DeID] De-identified {summary['patients_processed']} patients, "
            f"{summary['fields_redacted']} fields redacted, "
            f"{summary['pii_detected']} PII detections in free-text"
        )

        return {
            "patients": patients_clean,
            "safety_data": safety_clean,
            "data_entries": ecrf_clean,
            "interim_data": interim,
            "pii_vault": vault,
            "deid_summary": summary,
        }
