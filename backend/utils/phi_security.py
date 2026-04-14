"""
PHI de-identification utilities for HIPAA compliance.
"""

import re
import hashlib
from typing import Optional


_PHI_PATTERNS = {
    "ssn": re.compile(r"\b\d{3}-\d{2}-\d{4}\b"),
    "phone": re.compile(r"\b\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b"),
    "email": re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b"),
    "mrn": re.compile(r"\bMRN[:\s]*\d{6,}\b", re.IGNORECASE),
    "dob": re.compile(r"\b\d{1,2}/\d{1,2}/\d{4}\b"),
}


def deidentify_text(text: str) -> str:
    result = text
    for phi_type, pattern in _PHI_PATTERNS.items():
        result = pattern.sub(f"[REDACTED-{phi_type.upper()}]", result)
    return result


def hash_identifier(value: str, salt: Optional[str] = None) -> str:
    salted = f"{salt or 'agentictrial'}:{value}"
    return hashlib.sha256(salted.encode()).hexdigest()[:16]


def check_phi_risk(text: str) -> dict:
    findings = {}
    for phi_type, pattern in _PHI_PATTERNS.items():
        matches = pattern.findall(text)
        if matches:
            findings[phi_type] = len(matches)
    return {"has_phi": bool(findings), "findings": findings}
