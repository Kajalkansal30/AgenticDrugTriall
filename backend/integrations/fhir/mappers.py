"""
FHIR R4 resource mappers — transforms FHIR resources into the internal
patient/lab/vital format expected by patient_matcher and other agents.
"""

import logging
from datetime import datetime
from typing import Optional

logger = logging.getLogger("fhir_mappers")


def map_patient(fhir_patient: dict) -> dict:
    """Map a FHIR Patient resource to internal patient format."""
    name = fhir_patient.get("name", [{}])[0]
    given = " ".join(name.get("given", []))
    family = name.get("family", "")
    full_name = f"{given} {family}".strip() or f"Patient-{fhir_patient.get('id', '?')}"

    age = _calculate_age(fhir_patient.get("birthDate"))
    gender = fhir_patient.get("gender", "unknown")

    address = fhir_patient.get("address", [{}])[0] if fhir_patient.get("address") else {}

    return {
        "patient_id": f"FHIR-{fhir_patient.get('id', '')}",
        "fhir_id": fhir_patient.get("id", ""),
        "name": full_name,
        "age": age,
        "gender": gender,
        "sex": gender,
        "birth_date": fhir_patient.get("birthDate", ""),
        "city": address.get("city", ""),
        "state": address.get("state", ""),
        "country": address.get("country", ""),
        "active": fhir_patient.get("active", True),
        "data_source": "fhir",
    }


def map_condition(fhir_condition: dict) -> dict:
    """Map a FHIR Condition resource to internal format."""
    coding = fhir_condition.get("code", {}).get("coding", [{}])[0]
    clinical_status = ""
    cs = fhir_condition.get("clinicalStatus", {})
    if cs:
        cs_coding = cs.get("coding", [{}])
        clinical_status = cs_coding[0].get("code", "") if cs_coding else ""

    return {
        "condition_id": fhir_condition.get("id", ""),
        "code": coding.get("code", ""),
        "system": coding.get("system", ""),
        "display": coding.get("display", ""),
        "clinical_status": clinical_status,
        "onset_date": fhir_condition.get("onsetDateTime", ""),
    }


def map_observation_to_lab(fhir_obs: dict) -> dict:
    """Map a FHIR Observation (laboratory) to internal lab format."""
    coding = fhir_obs.get("code", {}).get("coding", [{}])[0]
    value_qty = fhir_obs.get("valueQuantity", {})
    ref_range = fhir_obs.get("referenceRange", [{}])
    ref = ref_range[0] if ref_range else {}

    normal_low = ref.get("low", {}).get("value")
    normal_high = ref.get("high", {}).get("value")
    normal_range = ""
    if normal_low is not None and normal_high is not None:
        normal_range = f"{normal_low}-{normal_high}"

    value = value_qty.get("value")
    is_abnormal = False
    if value is not None and normal_low is not None and normal_high is not None:
        is_abnormal = value < normal_low or value > normal_high

    interpretation = fhir_obs.get("interpretation", [{}])
    interp_code = interpretation[0].get("coding", [{}])[0].get("code", "") if interpretation else ""

    return {
        "lab_id": fhir_obs.get("id", ""),
        "patient_id": _extract_patient_ref(fhir_obs),
        "test_name": coding.get("display", coding.get("code", "")),
        "loinc_code": coding.get("code", ""),
        "value": value,
        "unit": value_qty.get("unit", ""),
        "normal_range": normal_range,
        "is_abnormal": is_abnormal,
        "interpretation": interp_code,
        "effective_date": fhir_obs.get("effectiveDateTime", ""),
        "status": fhir_obs.get("status", ""),
        "data_source": "fhir",
    }


def map_observation_to_vital(fhir_obs: dict) -> dict:
    """Map a FHIR Observation (vital-signs) to internal vital format."""
    coding = fhir_obs.get("code", {}).get("coding", [{}])[0]
    value_qty = fhir_obs.get("valueQuantity", {})

    components = {}
    for comp in fhir_obs.get("component", []):
        comp_coding = comp.get("code", {}).get("coding", [{}])[0]
        comp_value = comp.get("valueQuantity", {})
        comp_name = comp_coding.get("display", comp_coding.get("code", ""))
        components[comp_name] = {
            "value": comp_value.get("value"),
            "unit": comp_value.get("unit", ""),
        }

    return {
        "vital_id": fhir_obs.get("id", ""),
        "patient_id": _extract_patient_ref(fhir_obs),
        "type": coding.get("display", coding.get("code", "")),
        "value": value_qty.get("value"),
        "unit": value_qty.get("unit", ""),
        "components": components,
        "effective_date": fhir_obs.get("effectiveDateTime", ""),
        "data_source": "fhir",
    }


def enrich_patient_with_clinical_data(
    patient: dict,
    conditions: list[dict],
    labs: list[dict],
    vitals: list[dict],
) -> dict:
    """Combine patient demographics with their clinical data into the
    format expected by patient_matcher agent."""
    mapped_conditions = [map_condition(c) for c in conditions]
    mapped_labs = [map_observation_to_lab(l) for l in labs]
    mapped_vitals = [map_observation_to_vital(v) for v in vitals]

    condition_names = [c["display"] for c in mapped_conditions if c.get("display")]

    patient["medical_history"] = condition_names
    patient["conditions"] = mapped_conditions
    patient["lab_results"] = {
        lab["test_name"]: {"value": lab["value"], "unit": lab["unit"], "normal_range": lab["normal_range"]}
        for lab in mapped_labs if lab.get("test_name") and lab.get("value") is not None
    }
    patient["vitals"] = {
        v["type"]: {"value": v["value"], "unit": v["unit"]}
        for v in mapped_vitals if v.get("type") and v.get("value") is not None
    }
    patient["raw_labs"] = mapped_labs
    patient["raw_vitals"] = mapped_vitals

    return patient


def _calculate_age(birth_date: Optional[str]) -> Optional[int]:
    if not birth_date:
        return None
    try:
        bd = datetime.strptime(birth_date[:10], "%Y-%m-%d")
        today = datetime.utcnow()
        return today.year - bd.year - ((today.month, today.day) < (bd.month, bd.day))
    except (ValueError, TypeError):
        return None


def _extract_patient_ref(fhir_resource: dict) -> str:
    subject = fhir_resource.get("subject", {})
    ref = subject.get("reference", "")
    if "/" in ref:
        return f"FHIR-{ref.split('/')[-1]}"
    return ref
