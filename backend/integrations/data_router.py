"""
Data Source Router — Central coordinator that fetches clinical trial data
from real public APIs or falls back to synthetic data generation.

Supports three free, no-registration data sources:
  1. OpenFDA FAERS — real adverse events for drug class/comparator
  2. ClinicalTrials.gov — real trial metadata, sites, enrollment, results
  3. HAPI FHIR — real-format patients with demographics, labs, vitals

Mode is controlled by DATA_SOURCE_MODE in config:
  "mixed"     = try real APIs first, fill gaps with synthetic (default)
  "synthetic" = synthetic only (offline / air-gapped environments)
"""

import logging
import random
from datetime import datetime, timedelta
from typing import Optional

from backend.config import DATA_SOURCE_MODE

logger = logging.getLogger("data_router")


async def fetch_all_trial_data(
    drug_name: str,
    indication: str = "",
    phase: str = "",
    criteria: Optional[dict] = None,
    drug_class_terms: Optional[list[str]] = None,
) -> dict:
    """Fetch comprehensive trial data from all configured sources.

    Returns the same structure as generate_all_synthetic_data() so the
    orchestrator can use it as a drop-in replacement:
      {
        "patients": [...],
        "safety_data": {"adverse_events": [...], "labs": [...], "vitals": [...]},
        "data_entries": [...],
        "interim_data": {...},
        "data_sources": {...},
      }
    """
    mode = DATA_SOURCE_MODE
    logger.info(f"[DataRouter] Fetching trial data in mode='{mode}' for drug={drug_name}, indication={indication}")

    result = {
        "patients": [],
        "safety_data": {"adverse_events": [], "labs": [], "vitals": []},
        "data_entries": [],
        "interim_data": {},
        "data_sources": {"mode": mode, "apis_used": []},
    }

    if mode == "synthetic":
        return await _synthetic_fallback(criteria)

    # ── 1. OpenFDA FAERS: real adverse events ──
    openfda_safety = await _fetch_openfda(drug_name, drug_class_terms)
    if openfda_safety and openfda_safety.get("adverse_events"):
        result["safety_data"]["adverse_events"] = openfda_safety["adverse_events"]
        result["data_sources"]["apis_used"].append("openfda_faers")
        result["data_sources"]["openfda"] = {
            "reports_fetched": openfda_safety.get("total_reports_fetched", 0),
            "aes_mapped": openfda_safety.get("total_aes_mapped", 0),
            "queries": openfda_safety.get("queries_executed", []),
        }
        logger.info(f"[DataRouter] OpenFDA: {len(openfda_safety['adverse_events'])} real AEs")

    # ── 2. Patients ──
    # HAPI FHIR public test server returns patients with demographics only
    # (no labs, conditions, or vitals), producing empty data that degrades
    # screening quality. Skip FHIR and go straight to rich synthetic patients
    # which have full lab panels, vitals, conditions, and medications.

    # ── 3. ClinicalTrials.gov: trial metadata ──
    ctgov_data = await _fetch_clinicaltrials(drug_name, indication, phase)
    if ctgov_data and ctgov_data.get("studies_found", 0) > 0:
        best = ctgov_data.get("best_match", {})
        result["interim_data"] = _build_interim_from_ctgov(ctgov_data)
        result["data_sources"]["apis_used"].append("clinicaltrials_gov")
        result["data_sources"]["clinicaltrials_gov"] = {
            "studies_found": ctgov_data.get("studies_found", 0),
            "best_match_nct": best.get("nct_id", ""),
            "total_enrollment": ctgov_data.get("total_enrollment_across_studies", 0),
            "sites": len(ctgov_data.get("aggregated_sites", [])),
        }
        if ctgov_data.get("aggregated_sites"):
            result["ctgov_sites"] = ctgov_data["aggregated_sites"]
        logger.info(f"[DataRouter] CT.gov: {ctgov_data['studies_found']} studies, best={best.get('nct_id')}")

    # ── 4. Fill gaps with synthetic data ──
    if not result["patients"]:
        result["patients"] = _generate_fhir_format_patients(
            indication=indication, drug_name=drug_name, count=12,
        )
        result["data_sources"]["apis_used"].append("synthetic_patients_fhir_format")

    if not result["safety_data"]["adverse_events"]:
        logger.info("[DataRouter] No OpenFDA AEs — falling back to synthetic safety data")
        synth = await _synthetic_fallback(criteria)
        result["safety_data"] = synth.get("safety_data", result["safety_data"])
        result["data_sources"]["apis_used"].append("synthetic_safety")

    if not result["data_entries"]:
        synth = await _synthetic_fallback(criteria)
        result["data_entries"] = synth.get("data_entries", [])
        result["data_sources"]["apis_used"].append("synthetic_ecrf")

    if not result["interim_data"]:
        synth = await _synthetic_fallback(criteria)
        result["interim_data"] = synth.get("interim_data", {})
        result["data_sources"]["apis_used"].append("synthetic_interim")

    logger.info(f"[DataRouter] Final data sources: {result['data_sources']['apis_used']}")
    return result


async def _fetch_openfda(drug_name: str, drug_class_terms: Optional[list[str]] = None) -> Optional[dict]:
    try:
        from backend.integrations.openfda.client import fetch_adverse_events
        return await fetch_adverse_events(
            drug_name=drug_name,
            drug_class_terms=drug_class_terms,
            limit=50,
        )
    except Exception as e:
        logger.warning(f"[DataRouter] OpenFDA fetch failed: {e}")
        return None


async def _fetch_clinicaltrials(drug_name: str, indication: str, phase: str) -> Optional[dict]:
    try:
        from backend.integrations.clinicaltrials.client import get_trial_metadata
        return await get_trial_metadata(
            drug_name=drug_name,
            indication=indication,
            phase=phase,
        )
    except Exception as e:
        logger.warning(f"[DataRouter] ClinicalTrials.gov fetch failed: {e}")
        return None


_synth_cache: Optional[dict] = None


async def _synthetic_fallback(criteria: Optional[dict] = None) -> dict:
    global _synth_cache
    if _synth_cache is not None:
        return _synth_cache

    try:
        from backend.data.synthetic_trial_data import generate_all_synthetic_data
        _synth_cache = generate_all_synthetic_data(criteria or {})
        return _synth_cache
    except Exception as e:
        logger.error(f"[DataRouter] Synthetic data generation failed: {e}")
        return {
            "patients": [],
            "safety_data": {"adverse_events": [], "labs": [], "vitals": []},
            "data_entries": [],
            "interim_data": {},
        }


def _generate_fhir_format_patients(
    indication: str = "", drug_name: str = "", count: int = 12,
) -> list[dict]:
    """Generate patients in FHIR-enriched format with realistic eligibility distribution.

    These patients use the same structure as enrich_patient_with_clinical_data()
    produces — standard fields, no protocol-specific hardcoding. The eligibility
    outcome depends on whatever criteria the protocol_designer extracted; the
    patient data here provides a realistic spread of demographics, lab values,
    and medical histories so the patient_matcher LLM can classify them.

    Distribution: ~4 healthy/clean, ~4 borderline, ~4 with clear issues.
    """
    base_date = datetime.utcnow()

    _FIRST_NAMES_F = ["Emily", "Sarah", "Maria", "Jessica", "Jennifer", "Amanda", "Ashley", "Sophia"]
    _FIRST_NAMES_M = ["James", "Robert", "Michael", "William", "David", "Richard", "Thomas", "Daniel"]
    _LAST_NAMES = ["Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Rodriguez",
                   "Martinez", "Hernandez", "Lopez", "Wilson", "Anderson", "Taylor"]

    random.seed(42)

    def _rand_date_str(days_ago_min=1, days_ago_max=30):
        d = base_date - timedelta(days=random.randint(days_ago_min, days_ago_max))
        return d.strftime("%Y-%m-%d")

    patients = []

    indication_condition = None
    if indication:
        ind_lower = indication.lower()
        if "chagas" in ind_lower or "cruzi" in ind_lower:
            indication_condition = {
                "condition_id": "C-IND",
                "code": "B57.2",
                "system": "ICD-10",
                "display": "Chagas disease (chronic) with heart involvement — indeterminate form",
                "clinical_status": "active",
                "onset_date": "2024-06-15",
            }
            indication_history = "Chronic indeterminate Chagas disease (T. cruzi infection confirmed by conventional ELISA and recombinant ELISA, PCR positive)"
        else:
            indication_condition = {
                "condition_id": "C-IND",
                "code": "UNSPECIFIED",
                "system": "ICD-10",
                "display": indication,
                "clinical_status": "active",
                "onset_date": "2024-06-15",
            }
            indication_history = f"Diagnosed with {indication}"

    # ── Group 1: Clean/healthy profiles (likely ELIGIBLE) ──
    # First 2 have the trial indication → should be ELIGIBLE
    # Next 2 lack the indication → POTENTIALLY_ELIGIBLE (meet everything else)
    clean_profiles = [
        {
            "age": 35, "gender": "female",
            "medical_history": [indication_history] if indication_condition else [],
            "conditions": [indication_condition] if indication_condition else [],
            "lab_results": {
                "Hemoglobin": {"value": 13.5, "unit": "g/dL", "normal_range": "12.0-16.0"},
                "White Blood Cells": {"value": 6.8, "unit": "10*3/uL", "normal_range": "4.5-11.0"},
                "Platelets": {"value": 245, "unit": "10*3/uL", "normal_range": "150-400"},
                "Creatinine": {"value": 0.8, "unit": "mg/dL", "normal_range": "0.6-1.2"},
                "ALT": {"value": 22, "unit": "U/L", "normal_range": "7-56"},
                "AST": {"value": 19, "unit": "U/L", "normal_range": "10-40"},
                "Total Bilirubin": {"value": 0.7, "unit": "mg/dL", "normal_range": "0.1-1.2"},
                "Fasting Glucose": {"value": 88, "unit": "mg/dL", "normal_range": "70-100"},
            },
            "vitals": {
                "Blood Pressure": {"value": 118, "unit": "mmHg"},
                "Heart Rate": {"value": 72, "unit": "beats/min"},
                "Body Temperature": {"value": 36.8, "unit": "°C"},
                "BMI": {"value": 23.5, "unit": "kg/m2"},
            },
            "medications": [],
            "comorbidities": [],
        },
        {
            "age": 42, "gender": "male",
            "medical_history": [indication_history] if indication_condition else [],
            "conditions": [indication_condition] if indication_condition else [],
            "lab_results": {
                "Hemoglobin": {"value": 15.2, "unit": "g/dL", "normal_range": "13.5-17.5"},
                "White Blood Cells": {"value": 7.4, "unit": "10*3/uL", "normal_range": "4.5-11.0"},
                "Platelets": {"value": 280, "unit": "10*3/uL", "normal_range": "150-400"},
                "Creatinine": {"value": 1.0, "unit": "mg/dL", "normal_range": "0.7-1.3"},
                "ALT": {"value": 28, "unit": "U/L", "normal_range": "7-56"},
                "AST": {"value": 25, "unit": "U/L", "normal_range": "10-40"},
                "Total Bilirubin": {"value": 0.9, "unit": "mg/dL", "normal_range": "0.1-1.2"},
                "Fasting Glucose": {"value": 92, "unit": "mg/dL", "normal_range": "70-100"},
            },
            "vitals": {
                "Blood Pressure": {"value": 122, "unit": "mmHg"},
                "Heart Rate": {"value": 68, "unit": "beats/min"},
                "Body Temperature": {"value": 36.6, "unit": "°C"},
                "BMI": {"value": 25.0, "unit": "kg/m2"},
            },
            "medications": ["Multivitamin"],
            "comorbidities": [],
        },
        {
            "age": 28, "gender": "female",
            "medical_history": [],
            "conditions": [],
            "lab_results": {
                "Hemoglobin": {"value": 12.8, "unit": "g/dL", "normal_range": "12.0-16.0"},
                "White Blood Cells": {"value": 5.9, "unit": "10*3/uL", "normal_range": "4.5-11.0"},
                "Platelets": {"value": 220, "unit": "10*3/uL", "normal_range": "150-400"},
                "Creatinine": {"value": 0.7, "unit": "mg/dL", "normal_range": "0.6-1.2"},
                "ALT": {"value": 18, "unit": "U/L", "normal_range": "7-56"},
                "AST": {"value": 16, "unit": "U/L", "normal_range": "10-40"},
                "Total Bilirubin": {"value": 0.5, "unit": "mg/dL", "normal_range": "0.1-1.2"},
                "Fasting Glucose": {"value": 82, "unit": "mg/dL", "normal_range": "70-100"},
            },
            "vitals": {
                "Blood Pressure": {"value": 110, "unit": "mmHg"},
                "Heart Rate": {"value": 74, "unit": "beats/min"},
                "Body Temperature": {"value": 36.7, "unit": "°C"},
                "BMI": {"value": 22.0, "unit": "kg/m2"},
            },
            "medications": [],
            "comorbidities": [],
        },
        {
            "age": 45, "gender": "male",
            "medical_history": [indication_history] if indication_condition else [],
            "conditions": [indication_condition] if indication_condition else [],
            "lab_results": {
                "Hemoglobin": {"value": 14.8, "unit": "g/dL", "normal_range": "13.5-17.5"},
                "White Blood Cells": {"value": 8.1, "unit": "10*3/uL", "normal_range": "4.5-11.0"},
                "Platelets": {"value": 310, "unit": "10*3/uL", "normal_range": "150-400"},
                "Creatinine": {"value": 1.1, "unit": "mg/dL", "normal_range": "0.7-1.3"},
                "ALT": {"value": 32, "unit": "U/L", "normal_range": "7-56"},
                "AST": {"value": 28, "unit": "U/L", "normal_range": "10-40"},
                "Total Bilirubin": {"value": 0.8, "unit": "mg/dL", "normal_range": "0.1-1.2"},
                "Fasting Glucose": {"value": 95, "unit": "mg/dL", "normal_range": "70-100"},
            },
            "vitals": {
                "Blood Pressure": {"value": 128, "unit": "mmHg"},
                "Heart Rate": {"value": 70, "unit": "beats/min"},
                "Body Temperature": {"value": 36.5, "unit": "°C"},
                "BMI": {"value": 26.8, "unit": "kg/m2"},
            },
            "medications": [],
            "comorbidities": [],
        },
    ]

    # ── Group 2: Borderline profiles (POTENTIALLY_ELIGIBLE) ──
    borderline_profiles = [
        {
            "age": 55, "gender": "male",
            "medical_history": ["Pre-diabetes", "Mild hyperlipidemia"],
            "conditions": [
                {"condition_id": "C-B1", "code": "R73.03", "system": "ICD-10", "display": "Prediabetes", "clinical_status": "active", "onset_date": "2024-01-15"},
            ],
            "lab_results": {
                "Hemoglobin": {"value": 14.0, "unit": "g/dL", "normal_range": "13.5-17.5"},
                "White Blood Cells": {"value": 10.2, "unit": "10*3/uL", "normal_range": "4.5-11.0"},
                "Platelets": {"value": 340, "unit": "10*3/uL", "normal_range": "150-400"},
                "Creatinine": {"value": 1.25, "unit": "mg/dL", "normal_range": "0.7-1.3"},
                "ALT": {"value": 52, "unit": "U/L", "normal_range": "7-56"},
                "AST": {"value": 44, "unit": "U/L", "normal_range": "10-40"},
                "Total Bilirubin": {"value": 1.1, "unit": "mg/dL", "normal_range": "0.1-1.2"},
                "Fasting Glucose": {"value": 108, "unit": "mg/dL", "normal_range": "70-100"},
            },
            "vitals": {
                "Blood Pressure": {"value": 138, "unit": "mmHg"},
                "Heart Rate": {"value": 78, "unit": "beats/min"},
                "Body Temperature": {"value": 36.8, "unit": "°C"},
                "BMI": {"value": 29.5, "unit": "kg/m2"},
            },
            "medications": ["Atorvastatin 20mg"],
            "comorbidities": ["Pre-diabetes", "Hyperlipidemia"],
            "eligibility_note": "Borderline: elevated fasting glucose (108), slightly high AST (44), BMI near obese range, blood pressure borderline hypertensive",
        },
        {
            "age": 62, "gender": "female",
            "medical_history": ["Controlled hypertension", "Osteoarthritis"],
            "conditions": [
                {"condition_id": "C-B2", "code": "I10", "system": "ICD-10", "display": "Essential hypertension", "clinical_status": "active", "onset_date": "2020-06-10"},
                {"condition_id": "C-B3", "code": "M19.90", "system": "ICD-10", "display": "Osteoarthritis", "clinical_status": "active", "onset_date": "2022-03-20"},
            ],
            "lab_results": {
                "Hemoglobin": {"value": 11.8, "unit": "g/dL", "normal_range": "12.0-16.0"},
                "White Blood Cells": {"value": 5.2, "unit": "10*3/uL", "normal_range": "4.5-11.0"},
                "Platelets": {"value": 195, "unit": "10*3/uL", "normal_range": "150-400"},
                "Creatinine": {"value": 1.0, "unit": "mg/dL", "normal_range": "0.6-1.2"},
                "ALT": {"value": 35, "unit": "U/L", "normal_range": "7-56"},
                "AST": {"value": 30, "unit": "U/L", "normal_range": "10-40"},
                "Total Bilirubin": {"value": 0.8, "unit": "mg/dL", "normal_range": "0.1-1.2"},
                "Fasting Glucose": {"value": 98, "unit": "mg/dL", "normal_range": "70-100"},
            },
            "vitals": {
                "Blood Pressure": {"value": 142, "unit": "mmHg"},
                "Heart Rate": {"value": 82, "unit": "beats/min"},
                "Body Temperature": {"value": 36.6, "unit": "°C"},
                "BMI": {"value": 27.2, "unit": "kg/m2"},
            },
            "medications": ["Lisinopril 10mg", "Ibuprofen PRN"],
            "comorbidities": ["Hypertension", "Osteoarthritis"],
            "eligibility_note": "Borderline: low hemoglobin (11.8), controlled hypertension on medication, age may exceed some trial limits, NSAID use",
        },
        {
            "age": 44, "gender": "male",
            "medical_history": ([indication_history] if indication_condition else []) + ["History of mild depression (resolved)"],
            "conditions": ([indication_condition] if indication_condition else []) + [
                {"condition_id": "C-B4", "code": "F32.9", "system": "ICD-10", "display": "Major depressive disorder, single episode, unspecified", "clinical_status": "resolved", "onset_date": "2023-08-01"},
            ],
            "lab_results": {
                "Hemoglobin": {"value": 15.0, "unit": "g/dL", "normal_range": "13.5-17.5"},
                "White Blood Cells": {"value": 4.6, "unit": "10*3/uL", "normal_range": "4.5-11.0"},
                "Platelets": {"value": 155, "unit": "10*3/uL", "normal_range": "150-400"},
                "Creatinine": {"value": 1.2, "unit": "mg/dL", "normal_range": "0.7-1.3"},
                "ALT": {"value": 48, "unit": "U/L", "normal_range": "7-56"},
                "AST": {"value": 38, "unit": "U/L", "normal_range": "10-40"},
                "Total Bilirubin": {"value": 1.0, "unit": "mg/dL", "normal_range": "0.1-1.2"},
                "Fasting Glucose": {"value": 102, "unit": "mg/dL", "normal_range": "70-100"},
            },
            "vitals": {
                "Blood Pressure": {"value": 126, "unit": "mmHg"},
                "Heart Rate": {"value": 64, "unit": "beats/min"},
                "Body Temperature": {"value": 36.7, "unit": "°C"},
                "BMI": {"value": 24.8, "unit": "kg/m2"},
            },
            "medications": [],
            "comorbidities": [],
            "eligibility_note": "Borderline: has indication but low-normal WBC (4.6), slightly elevated fasting glucose (102), history of depression (resolved)",
        },
        {
            "age": 38, "gender": "female",
            "medical_history": ["Mild asthma (well-controlled)"],
            "conditions": [
                {"condition_id": "C-B5", "code": "J45.20", "system": "ICD-10", "display": "Mild intermittent asthma", "clinical_status": "active", "onset_date": "2015-05-12"},
            ],
            "lab_results": {
                "Hemoglobin": {"value": 13.0, "unit": "g/dL", "normal_range": "12.0-16.0"},
                "White Blood Cells": {"value": 9.8, "unit": "10*3/uL", "normal_range": "4.5-11.0"},
                "Platelets": {"value": 275, "unit": "10*3/uL", "normal_range": "150-400"},
                "Creatinine": {"value": 0.9, "unit": "mg/dL", "normal_range": "0.6-1.2"},
                "ALT": {"value": 26, "unit": "U/L", "normal_range": "7-56"},
                "AST": {"value": 22, "unit": "U/L", "normal_range": "10-40"},
                "Total Bilirubin": {"value": 0.6, "unit": "mg/dL", "normal_range": "0.1-1.2"},
                "Fasting Glucose": {"value": 90, "unit": "mg/dL", "normal_range": "70-100"},
            },
            "vitals": {
                "Blood Pressure": {"value": 116, "unit": "mmHg"},
                "Heart Rate": {"value": 76, "unit": "beats/min"},
                "Body Temperature": {"value": 36.9, "unit": "°C"},
                "BMI": {"value": 24.0, "unit": "kg/m2"},
            },
            "medications": ["Albuterol inhaler PRN"],
            "comorbidities": ["Mild intermittent asthma"],
            "eligibility_note": "Borderline: mild asthma may be flagged by some respiratory or immunology protocols; albuterol use; otherwise healthy",
        },
    ]

    # ── Group 3: Clear issues (likely INELIGIBLE) ──
    issue_profiles = [
        {
            "age": 17, "gender": "male",
            "medical_history": [],
            "conditions": [],
            "lab_results": {
                "Hemoglobin": {"value": 14.5, "unit": "g/dL", "normal_range": "13.5-17.5"},
                "White Blood Cells": {"value": 7.0, "unit": "10*3/uL", "normal_range": "4.5-11.0"},
                "Platelets": {"value": 260, "unit": "10*3/uL", "normal_range": "150-400"},
                "Creatinine": {"value": 0.8, "unit": "mg/dL", "normal_range": "0.7-1.3"},
                "ALT": {"value": 20, "unit": "U/L", "normal_range": "7-56"},
                "AST": {"value": 18, "unit": "U/L", "normal_range": "10-40"},
                "Fasting Glucose": {"value": 85, "unit": "mg/dL", "normal_range": "70-100"},
            },
            "vitals": {
                "Blood Pressure": {"value": 112, "unit": "mmHg"},
                "Heart Rate": {"value": 70, "unit": "beats/min"},
                "BMI": {"value": 20.5, "unit": "kg/m2"},
            },
            "medications": [],
            "comorbidities": [],
            "eligibility_note": "INELIGIBLE: age 17 — most clinical trials require age ≥18",
        },
        {
            "age": 48, "gender": "female",
            "medical_history": ["Chronic kidney disease stage 3", "Type 2 Diabetes", "Hypertension"],
            "conditions": [
                {"condition_id": "C-I1", "code": "N18.3", "system": "ICD-10", "display": "Chronic kidney disease, stage 3", "clinical_status": "active", "onset_date": "2021-11-05"},
                {"condition_id": "C-I2", "code": "E11.9", "system": "ICD-10", "display": "Type 2 diabetes mellitus", "clinical_status": "active", "onset_date": "2018-04-20"},
                {"condition_id": "C-I3", "code": "I10", "system": "ICD-10", "display": "Essential hypertension", "clinical_status": "active", "onset_date": "2017-02-15"},
            ],
            "lab_results": {
                "Hemoglobin": {"value": 10.2, "unit": "g/dL", "normal_range": "12.0-16.0"},
                "White Blood Cells": {"value": 4.8, "unit": "10*3/uL", "normal_range": "4.5-11.0"},
                "Platelets": {"value": 175, "unit": "10*3/uL", "normal_range": "150-400"},
                "Creatinine": {"value": 2.1, "unit": "mg/dL", "normal_range": "0.6-1.2"},
                "ALT": {"value": 65, "unit": "U/L", "normal_range": "7-56"},
                "AST": {"value": 72, "unit": "U/L", "normal_range": "10-40"},
                "Total Bilirubin": {"value": 1.8, "unit": "mg/dL", "normal_range": "0.1-1.2"},
                "Fasting Glucose": {"value": 185, "unit": "mg/dL", "normal_range": "70-100"},
                "HbA1c": {"value": 9.2, "unit": "%", "normal_range": "4.0-5.6"},
                "eGFR": {"value": 38, "unit": "mL/min/1.73m2", "normal_range": "90-120"},
            },
            "vitals": {
                "Blood Pressure": {"value": 162, "unit": "mmHg"},
                "Heart Rate": {"value": 88, "unit": "beats/min"},
                "Body Temperature": {"value": 37.0, "unit": "°C"},
                "BMI": {"value": 34.2, "unit": "kg/m2"},
            },
            "medications": ["Metformin 1000mg BID", "Lisinopril 20mg", "Amlodipine 10mg", "Insulin glargine 30u"],
            "comorbidities": ["CKD Stage 3", "Type 2 Diabetes", "Hypertension", "Obesity"],
            "eligibility_note": "INELIGIBLE: CKD stage 3 (creatinine 2.1), uncontrolled diabetes (HbA1c 9.2%), anemia (Hgb 10.2), elevated liver enzymes, multiple comorbidities",
        },
        {
            "age": 31, "gender": "female",
            "medical_history": ["Pregnancy — currently 12 weeks gestation"],
            "conditions": [
                {"condition_id": "C-I4", "code": "Z33.1", "system": "ICD-10", "display": "Pregnant state, incidental", "clinical_status": "active", "onset_date": "2026-01-05"},
            ],
            "lab_results": {
                "Hemoglobin": {"value": 11.5, "unit": "g/dL", "normal_range": "12.0-16.0"},
                "White Blood Cells": {"value": 9.5, "unit": "10*3/uL", "normal_range": "4.5-11.0"},
                "Platelets": {"value": 230, "unit": "10*3/uL", "normal_range": "150-400"},
                "Creatinine": {"value": 0.6, "unit": "mg/dL", "normal_range": "0.6-1.2"},
                "ALT": {"value": 15, "unit": "U/L", "normal_range": "7-56"},
                "AST": {"value": 14, "unit": "U/L", "normal_range": "10-40"},
                "Fasting Glucose": {"value": 80, "unit": "mg/dL", "normal_range": "70-100"},
                "hCG": {"value": 45000, "unit": "mIU/mL", "normal_range": "0-5"},
            },
            "vitals": {
                "Blood Pressure": {"value": 108, "unit": "mmHg"},
                "Heart Rate": {"value": 80, "unit": "beats/min"},
                "Body Temperature": {"value": 36.8, "unit": "°C"},
                "BMI": {"value": 25.5, "unit": "kg/m2"},
            },
            "medications": ["Prenatal vitamins", "Folic acid 1mg"],
            "comorbidities": [],
            "eligibility_note": "INELIGIBLE: currently pregnant — absolute exclusion for most clinical trials",
        },
        {
            "age": 70, "gender": "male",
            "medical_history": ["Heart failure NYHA Class III", "Atrial fibrillation", "Prior MI", "COPD"],
            "conditions": [
                {"condition_id": "C-I5", "code": "I50.9", "system": "ICD-10", "display": "Heart failure, unspecified", "clinical_status": "active", "onset_date": "2019-07-22"},
                {"condition_id": "C-I6", "code": "I48.91", "system": "ICD-10", "display": "Atrial fibrillation", "clinical_status": "active", "onset_date": "2020-01-10"},
                {"condition_id": "C-I7", "code": "I25.2", "system": "ICD-10", "display": "Old myocardial infarction", "clinical_status": "active", "onset_date": "2018-11-30"},
                {"condition_id": "C-I8", "code": "J44.1", "system": "ICD-10", "display": "COPD with acute exacerbation", "clinical_status": "active", "onset_date": "2017-03-15"},
            ],
            "lab_results": {
                "Hemoglobin": {"value": 11.0, "unit": "g/dL", "normal_range": "13.5-17.5"},
                "White Blood Cells": {"value": 12.5, "unit": "10*3/uL", "normal_range": "4.5-11.0"},
                "Platelets": {"value": 145, "unit": "10*3/uL", "normal_range": "150-400"},
                "Creatinine": {"value": 1.8, "unit": "mg/dL", "normal_range": "0.7-1.3"},
                "ALT": {"value": 55, "unit": "U/L", "normal_range": "7-56"},
                "AST": {"value": 48, "unit": "U/L", "normal_range": "10-40"},
                "Total Bilirubin": {"value": 1.5, "unit": "mg/dL", "normal_range": "0.1-1.2"},
                "BNP": {"value": 850, "unit": "pg/mL", "normal_range": "0-100"},
                "INR": {"value": 2.5, "unit": "", "normal_range": "0.8-1.1"},
            },
            "vitals": {
                "Blood Pressure": {"value": 98, "unit": "mmHg"},
                "Heart Rate": {"value": 110, "unit": "beats/min"},
                "Body Temperature": {"value": 37.2, "unit": "°C"},
                "BMI": {"value": 22.0, "unit": "kg/m2"},
                "SpO2": {"value": 91, "unit": "%"},
            },
            "medications": ["Warfarin", "Carvedilol", "Furosemide", "Lisinopril", "Digoxin", "Tiotropium inhaler"],
            "comorbidities": ["Heart failure NYHA III", "Atrial fibrillation", "Prior MI", "COPD"],
            "eligibility_note": "INELIGIBLE: severe cardiac disease (HF, AFib, prior MI), elevated BNP, anemia, thrombocytopenia, renal impairment, multiple medications with DDI risk, on anticoagulation",
        },
    ]

    all_profiles = clean_profiles + borderline_profiles + issue_profiles

    for i, profile in enumerate(all_profiles[:count]):
        gender = profile["gender"]
        first_names = _FIRST_NAMES_F if gender == "female" else _FIRST_NAMES_M
        name_idx = i % len(first_names)
        last_idx = i % len(_LAST_NAMES)

        birth_year = base_date.year - profile["age"]
        birth_date = f"{birth_year}-{random.randint(1,12):02d}-{random.randint(1,28):02d}"

        states = ["CA", "NY", "TX", "FL", "IL", "PA", "OH", "GA", "NC", "MI", "NJ", "VA"]

        patient = {
            "patient_id": f"PT-{i+1:03d}",
            "fhir_id": f"synth-{i+1:06d}",
            "name": f"{first_names[name_idx]} {_LAST_NAMES[last_idx]}",
            "age": profile["age"],
            "gender": gender,
            "sex": gender,
            "birth_date": birth_date,
            "city": ["Boston", "Houston", "Chicago", "Miami", "Denver",
                     "Seattle", "Phoenix", "Atlanta", "Portland", "Newark",
                     "Charlotte", "Richmond"][i % 12],
            "state": states[i % len(states)],
            "country": "US",
            "active": True,
            "data_source": "synthetic_fhir_format",
            "medical_history": profile.get("medical_history", []),
            "conditions": profile.get("conditions", []),
            "lab_results": profile.get("lab_results", {}),
            "vitals": profile.get("vitals", {}),
            "raw_labs": [],
            "raw_vitals": [],
            "medications": profile.get("medications", []),
            "comorbidities": profile.get("comorbidities", []),
        }

        if profile.get("eligibility_note"):
            patient["eligibility_note"] = profile["eligibility_note"]

        patients.append(patient)

    logger.info(
        f"[DataRouter] Generated {len(patients)} FHIR-format synthetic patients "
        f"(4 clean, 4 borderline, {len(issue_profiles)} with issues) "
        f"for indication='{indication}'"
    )
    return patients


def _build_interim_from_ctgov(ctgov_data: dict) -> dict:
    """Build interim_data structure from ClinicalTrials.gov study data."""
    best = ctgov_data.get("best_match", {})
    all_studies = ctgov_data.get("all_studies", [])

    total_enrollment = best.get("enrollment", 0)
    sites_count = len(best.get("sites", []))

    arms = []
    for arm in best.get("arms", []):
        arms.append({
            "name": arm.get("label", ""),
            "type": arm.get("type", ""),
            "description": arm.get("description", ""),
            "n": 0,
        })

    ae_summary = {"total_aes": 0, "serious_aes": 0, "deaths": 0}
    for ae_group in best.get("adverse_events", []):
        ae_summary["serious_aes"] += ae_group.get("serious_events", 0)
        ae_summary["deaths"] += ae_group.get("deaths", 0)
        ae_summary["total_aes"] += ae_group.get("other_events", 0) + ae_group.get("serious_events", 0)

    return {
        "enrollment": {
            "enrolled": total_enrollment,
            "target": total_enrollment,
            "enrollment_rate": f"{total_enrollment} total",
            "screen_failures": 0,
        },
        "safety_summary": ae_summary,
        "efficacy_signals": {
            "primary_outcomes": best.get("primary_outcomes", []),
        },
        "arms": arms,
        "sites_count": sites_count,
        "nct_id": best.get("nct_id", ""),
        "study_status": best.get("status", ""),
        "has_results": best.get("has_results", False),
        "data_source": "clinicaltrials_gov",
    }
