"""
Synthetic clinical trial data generator.
Produces realistic patient EHR records, safety data, eCRF entries, and
interim analysis data. Patients are designed against the BENDITA protocol
criteria (Chagas Phase 2) to produce a realistic distribution of:

  - FULLY ELIGIBLE: meet all screening, inclusion, and exclusion criteria
  - PARTIALLY ELIGIBLE: borderline on one or more criteria
  - INELIGIBLE: clear exclusion violations

BENDITA key criteria (from protocol sections 4.1–4.3):
  Screening: consent, age >18 to <50, weight >50–80 kg, confirmed T. cruzi
    (2+ serology), vectorial-free residence, no cardiac/digestive CD,
    no contraindications to BZN/E1224, no prior BZN/NFX treatment,
    no itraconazole/ketoconazole/posaconazole/allopurinol history,
    no CYP3A4 narrow-range substrates, no familial short QT / sudden death,
    normal EKG (PR≤200, QRS<120, QTc ≤350M/≤450F msec),
    labs within range (WBC 3800–10500, platelets ≤550k, bilirubin normal,
    ALT/AST <1.25×ULN, creatinine <1.10×ULN, ALP <2.5×ULN,
    GGT ≤2×ULN, fasting glucose normal, electrolytes normal),
    negative pregnancy test + double-barrier contraception for women
  Inclusion: confirmed PCR (3 samples), negative pregnancy, normal EKG
  Exclusion: cardiac/digestive CD signs
"""

import random
from datetime import datetime, timedelta


def _rand_date(start_days_ago=90, end_days_ago=1):
    d = datetime.utcnow() - timedelta(days=random.randint(end_days_ago, start_days_ago))
    return d.strftime("%Y-%m-%d")


def generate_patients(criteria: dict, count: int = 12) -> list:
    """Generate synthetic patient EHR records with realistic clinical data.

    Returns a mix designed so the LLM patient_matcher can classify them into
    ELIGIBLE, POTENTIALLY_ELIGIBLE, and INELIGIBLE based on the extracted
    protocol criteria.
    """

    patients = [
        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        # FULLY ELIGIBLE (4 patients — meet ALL criteria)
        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        {
            "patient_id": "PT-001",
            "name": "Maria Gonzalez",
            "age": 38,
            "sex": "F",
            "weight_kg": 62,
            "residence": "Cochabamba urban (vectorial-transmission-free zone)",
            "diagnosis": "Chronic Indeterminate Chagas Disease",
            "serology": "T. cruzi IgG positive — ELISA and IFA confirmed (2 methods)",
            "pcr": "Serial qualitative PCR: 3 samples collected, 2/3 positive",
            "ecg": "Normal sinus rhythm, PR 160 msec, QRS 88 msec, QTc 410 msec",
            "labs": {
                "WBC": "6200/mm3", "platelets": "245000/mm3",
                "bilirubin": "0.7 mg/dL (normal)", "ALT": "22 U/L",
                "AST": "19 U/L", "creatinine": "0.8 mg/dL",
                "ALP": "58 U/L", "GGT": "24 U/L",
                "fasting_glucose": "88 mg/dL", "Ca": "9.2 mg/dL",
                "Mg": "2.1 mg/dL", "K": "4.3 mEq/L",
            },
            "medications": ["Multivitamin"],
            "comorbidities": [],
            "pregnant": False,
            "pregnancy_test": "Negative",
            "contraception": "IUD + condoms (double barrier)",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "None",
            "family_history": "No sudden death, no sudden infant death",
            "allergies": [],
            "expected_status": "ELIGIBLE",
        },
        {
            "patient_id": "PT-002",
            "name": "Carlos Mendez",
            "age": 45,
            "sex": "M",
            "weight_kg": 74,
            "residence": "Santa Cruz city (vectorial-transmission-free zone)",
            "diagnosis": "Chronic Indeterminate Chagas Disease",
            "serology": "T. cruzi positive — Conventional ELISA and Recombinant ELISA (2 methods)",
            "pcr": "Serial qualitative PCR: 3 samples, 1/3 positive",
            "ecg": "Normal sinus rhythm, PR 170 msec, QRS 92 msec, QTc 340 msec",
            "labs": {
                "WBC": "7800/mm3", "platelets": "310000/mm3",
                "bilirubin": "0.9 mg/dL", "ALT": "28 U/L",
                "AST": "25 U/L", "creatinine": "1.0 mg/dL",
                "ALP": "72 U/L", "GGT": "35 U/L",
                "fasting_glucose": "94 mg/dL", "Ca": "9.5 mg/dL",
                "Mg": "1.9 mg/dL", "K": "4.1 mEq/L",
            },
            "medications": [],
            "comorbidities": [],
            "pregnant": False,
            "pregnancy_test": "N/A (male)",
            "contraception": "N/A",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "Social drinker, no abuse",
            "family_history": "No sudden death history",
            "allergies": [],
            "expected_status": "ELIGIBLE",
        },
        {
            "patient_id": "PT-005",
            "name": "Isabella Vargas",
            "age": 34,
            "sex": "F",
            "weight_kg": 58,
            "residence": "Tarija urban (vectorial-transmission-free)",
            "diagnosis": "Chronic Indeterminate Chagas Disease",
            "serology": "T. cruzi IgG positive — ELISA + IFA (2 methods)",
            "pcr": "Serial qualitative PCR: 3 samples, 3/3 positive",
            "ecg": "Normal sinus rhythm, PR 150 msec, QRS 80 msec, QTc 420 msec",
            "labs": {
                "WBC": "5900/mm3", "platelets": "280000/mm3",
                "bilirubin": "0.6 mg/dL", "ALT": "24 U/L",
                "AST": "20 U/L", "creatinine": "0.7 mg/dL",
                "ALP": "65 U/L", "GGT": "22 U/L",
                "fasting_glucose": "82 mg/dL", "Ca": "9.4 mg/dL",
                "Mg": "2.0 mg/dL", "K": "4.5 mEq/L",
            },
            "medications": ["Oral contraceptive"],
            "comorbidities": [],
            "pregnant": False,
            "pregnancy_test": "Negative",
            "contraception": "Oral contraceptive + condoms (double barrier)",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "None",
            "family_history": "Unremarkable",
            "allergies": [],
            "expected_status": "ELIGIBLE",
        },
        {
            "patient_id": "PT-008",
            "name": "Pedro Castillo",
            "age": 48,
            "sex": "M",
            "weight_kg": 78,
            "residence": "Sucre urban (vectorial-transmission-free)",
            "diagnosis": "Chronic Indeterminate Chagas Disease",
            "serology": "T. cruzi positive — ELISA + Western Blot (2 methods)",
            "pcr": "Serial qualitative PCR: 3 samples, 2/3 positive",
            "ecg": "Normal sinus rhythm, PR 180 msec, QRS 96 msec, QTc 345 msec",
            "labs": {
                "WBC": "8100/mm3", "platelets": "290000/mm3",
                "bilirubin": "0.8 mg/dL", "ALT": "30 U/L",
                "AST": "27 U/L", "creatinine": "1.0 mg/dL",
                "ALP": "80 U/L", "GGT": "38 U/L",
                "fasting_glucose": "91 mg/dL", "Ca": "9.3 mg/dL",
                "Mg": "2.2 mg/dL", "K": "4.0 mEq/L",
            },
            "medications": [],
            "comorbidities": [],
            "pregnant": False,
            "pregnancy_test": "N/A (male)",
            "contraception": "N/A",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "None",
            "family_history": "No sudden death",
            "allergies": [],
            "expected_status": "ELIGIBLE",
        },

        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        # PARTIALLY ELIGIBLE / BORDERLINE (5 patients — one or two flags)
        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        {
            "patient_id": "PT-006",
            "name": "Roberto Silva",
            "age": 49,
            "sex": "M",
            "weight_kg": 82,
            "residence": "Cochabamba peri-urban",
            "diagnosis": "Chronic Indeterminate Chagas Disease",
            "serology": "T. cruzi positive (ELISA + IFA)",
            "pcr": "Serial qualitative PCR: 3 samples, 1/3 positive",
            "ecg": "Sinus rhythm, PR 195 msec (borderline), QRS 110 msec, QTc 348 msec",
            "labs": {
                "WBC": "10200/mm3", "platelets": "340000/mm3",
                "bilirubin": "1.0 mg/dL", "ALT": "52 U/L (1.3x ULN — borderline high)",
                "AST": "44 U/L (1.1x ULN)", "creatinine": "1.15 mg/dL (borderline, ~1.08x ULN)",
                "ALP": "95 U/L", "GGT": "55 U/L",
                "fasting_glucose": "108 mg/dL (borderline high)", "Ca": "9.1 mg/dL",
                "Mg": "1.8 mg/dL", "K": "4.2 mEq/L",
            },
            "medications": ["Atorvastatin"],
            "comorbidities": ["Hyperlipidemia", "Pre-diabetes"],
            "pregnant": False,
            "pregnancy_test": "N/A (male)",
            "contraception": "N/A",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "Moderate alcohol use, no abuse",
            "family_history": "Father had hypertension",
            "allergies": [],
            "expected_status": "POTENTIALLY_ELIGIBLE — weight 82 kg exceeds 80 kg limit; ALT 1.3x ULN exceeds <1.25x threshold; borderline creatinine and fasting glucose",
        },
        {
            "patient_id": "PT-010",
            "name": "Eduardo Morales",
            "age": 42,
            "sex": "M",
            "weight_kg": 70,
            "residence": "La Paz urban (vectorial-free)",
            "diagnosis": "Chronic Indeterminate Chagas Disease",
            "serology": "T. cruzi IgG positive (ELISA + recombinant ELISA)",
            "pcr": "Serial qualitative PCR: 3 samples, 0/3 positive (all negative)",
            "ecg": "Occasional PVCs noted, PR 170 msec, QRS 100 msec, QTc 360 msec",
            "labs": {
                "WBC": "5500/mm3", "platelets": "200000/mm3",
                "bilirubin": "0.8 mg/dL", "ALT": "42 U/L (1.05x ULN)",
                "AST": "38 U/L", "creatinine": "1.0 mg/dL",
                "ALP": "70 U/L", "GGT": "40 U/L",
                "fasting_glucose": "90 mg/dL", "Ca": "9.0 mg/dL",
                "Mg": "2.0 mg/dL", "K": "4.4 mEq/L",
            },
            "medications": ["Ketoconazole cream (topical only)"],
            "comorbidities": ["Fungal skin infection (tinea)"],
            "pregnant": False,
            "pregnancy_test": "N/A (male)",
            "contraception": "N/A",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "None",
            "family_history": "Unremarkable",
            "allergies": [],
            "expected_status": "POTENTIALLY_ELIGIBLE — PCR 0/3 positive (inclusion requires ≥1 positive); PVCs on EKG may concern investigator; topical ketoconazole unlikely to trigger exclusion but flagged",
        },
        {
            "patient_id": "PT-011",
            "name": "Sofia Herrera",
            "age": 31,
            "sex": "F",
            "weight_kg": 55,
            "residence": "Oruro city (vectorial-free)",
            "diagnosis": "Suspected Chagas Disease (serology pending confirmation)",
            "serology": "T. cruzi ELISA indeterminate — repeat pending; IFA not yet performed",
            "pcr": "Not yet collected (pending serology confirmation)",
            "ecg": "Normal sinus rhythm, PR 155 msec, QRS 82 msec, QTc 415 msec",
            "labs": {
                "WBC": "6800/mm3", "platelets": "260000/mm3",
                "bilirubin": "0.5 mg/dL", "ALT": "20 U/L",
                "AST": "18 U/L", "creatinine": "0.6 mg/dL",
                "ALP": "55 U/L", "GGT": "18 U/L",
                "fasting_glucose": "85 mg/dL", "Ca": "9.6 mg/dL",
                "Mg": "2.1 mg/dL", "K": "4.3 mEq/L",
            },
            "medications": [],
            "comorbidities": [],
            "pregnant": False,
            "pregnancy_test": "Negative",
            "contraception": "Condoms",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "None",
            "family_history": "Unremarkable",
            "allergies": [],
            "expected_status": "POTENTIALLY_ELIGIBLE — serology indeterminate (needs 2 positive tests); PCR not yet collected; only single-barrier contraception (protocol requires double-barrier)",
        },
        {
            "patient_id": "PT-014",
            "name": "Valentina Cruz",
            "age": 27,
            "sex": "F",
            "weight_kg": 52,
            "residence": "Santa Cruz (vectorial-free zone)",
            "diagnosis": "Chronic Indeterminate Chagas Disease",
            "serology": "T. cruzi positive (ELISA + recombinant ELISA)",
            "pcr": "Serial qualitative PCR: 3 samples, 2/3 positive",
            "ecg": "Normal sinus rhythm, PR 148 msec, QRS 78 msec, QTc 435 msec",
            "labs": {
                "WBC": "4100/mm3", "platelets": "220000/mm3",
                "bilirubin": "0.6 mg/dL", "ALT": "19 U/L",
                "AST": "17 U/L", "creatinine": "0.6 mg/dL",
                "ALP": "48 U/L", "GGT": "15 U/L",
                "fasting_glucose": "79 mg/dL", "Ca": "9.5 mg/dL",
                "Mg": "2.2 mg/dL", "K": "4.6 mEq/L",
            },
            "medications": ["Omeprazole 20 mg daily"],
            "comorbidities": ["GERD"],
            "pregnant": False,
            "pregnancy_test": "Negative",
            "contraception": "Oral contraceptive only (single method — protocol requires double barrier)",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "None",
            "family_history": "Unremarkable",
            "allergies": ["Penicillin (rash — not related to study drugs)"],
            "expected_status": "POTENTIALLY_ELIGIBLE — only single-barrier contraception; penicillin allergy not related to BZN/E1224 but may require PI assessment",
        },
        {
            "patient_id": "PT-015",
            "name": "Andres Gutierrez",
            "age": 19,
            "sex": "M",
            "weight_kg": 51,
            "residence": "Cochabamba (vectorial-free)",
            "diagnosis": "Chronic Indeterminate Chagas Disease",
            "serology": "T. cruzi positive (ELISA + IFA)",
            "pcr": "Serial qualitative PCR: 3 samples, 1/3 positive",
            "ecg": "Sinus rhythm, PR 140 msec, QRS 84 msec, QTc 355 msec (male — threshold ≤350)",
            "labs": {
                "WBC": "8900/mm3", "platelets": "310000/mm3",
                "bilirubin": "0.9 mg/dL", "ALT": "26 U/L",
                "AST": "23 U/L", "creatinine": "0.9 mg/dL",
                "ALP": "68 U/L", "GGT": "20 U/L",
                "fasting_glucose": "86 mg/dL", "Ca": "9.4 mg/dL",
                "Mg": "2.0 mg/dL", "K": "4.2 mEq/L",
            },
            "medications": [],
            "comorbidities": [],
            "pregnant": False,
            "pregnancy_test": "N/A (male)",
            "contraception": "N/A",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "None",
            "family_history": "Unremarkable",
            "allergies": [],
            "expected_status": "POTENTIALLY_ELIGIBLE — QTc 355 msec marginally exceeds male threshold of ≤350 msec; weight 51 kg just at lower boundary",
        },

        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        # INELIGIBLE (5 patients — clear exclusion violations)
        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        {
            "patient_id": "PT-003",
            "name": "Ana Lucia Torres",
            "age": 29,
            "sex": "F",
            "weight_kg": 65,
            "residence": "Cochabamba urban",
            "diagnosis": "Chronic Indeterminate Chagas Disease",
            "serology": "T. cruzi IgG positive (ELISA + IFA)",
            "pcr": "Serial qualitative PCR: 3 samples, 2/3 positive",
            "ecg": "Normal sinus rhythm, PR 152 msec, QRS 80 msec, QTc 420 msec",
            "labs": {
                "WBC": "7100/mm3", "platelets": "270000/mm3",
                "bilirubin": "0.6 mg/dL", "ALT": "18 U/L",
                "AST": "16 U/L", "creatinine": "0.7 mg/dL",
                "ALP": "52 U/L", "GGT": "20 U/L",
                "fasting_glucose": "83 mg/dL", "Ca": "9.3 mg/dL",
                "Mg": "2.1 mg/dL", "K": "4.4 mEq/L",
            },
            "medications": ["Prenatal vitamins"],
            "comorbidities": [],
            "pregnant": True,
            "pregnancy_test": "Positive (8 weeks gestation)",
            "contraception": "N/A",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "None",
            "family_history": "Unremarkable",
            "allergies": [],
            "expected_status": "INELIGIBLE — currently pregnant; pregnancy is an absolute exclusion",
        },
        {
            "patient_id": "PT-004",
            "name": "Jorge Ramirez",
            "age": 52,
            "sex": "M",
            "weight_kg": 88,
            "residence": "Rural Cochabamba (vectorial transmission area — Triatoma infestans present)",
            "diagnosis": "Chagas Cardiomyopathy (NYHA Class III)",
            "serology": "T. cruzi positive (ELISA + IFA)",
            "pcr": "Serial qualitative PCR: 3 samples, 3/3 positive",
            "ecg": "Left bundle branch block, ventricular ectopy, PR 220 msec, QRS 140 msec, QTc 480 msec",
            "labs": {
                "WBC": "4200/mm3", "platelets": "180000/mm3",
                "bilirubin": "1.8 mg/dL (elevated)", "ALT": "65 U/L (1.6x ULN)",
                "AST": "72 U/L (1.8x ULN)", "creatinine": "1.5 mg/dL (1.4x ULN)",
                "ALP": "180 U/L (2.8x ULN)", "GGT": "120 U/L (3.4x ULN)",
                "fasting_glucose": "142 mg/dL (elevated)", "Ca": "8.4 mg/dL (low)",
                "Mg": "1.5 mg/dL (low)", "K": "3.2 mEq/L (low)",
            },
            "medications": ["Enalapril", "Carvedilol", "Furosemide", "Amiodarone"],
            "comorbidities": ["Chagas cardiomyopathy", "Heart failure NYHA III", "Hepatic congestion"],
            "pregnant": False,
            "pregnancy_test": "N/A (male)",
            "contraception": "N/A",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "None",
            "family_history": "Father died of sudden cardiac death at age 45",
            "allergies": [],
            "expected_status": "INELIGIBLE — multiple exclusions: age >50, weight >80 kg, cardiac CD (not indeterminate), abnormal EKG (PR>200, QRS>120, QTc>450M), elevated ALT/AST/creatinine/ALP/GGT all above thresholds, abnormal electrolytes, family history of sudden death, Amiodarone (QT-shortening medication), resides in vectorial transmission area",
        },
        {
            "patient_id": "PT-007",
            "name": "Lucia Fernandez",
            "age": 41,
            "sex": "F",
            "weight_kg": 68,
            "residence": "Santa Cruz urban (vectorial-free)",
            "diagnosis": "Chronic Indeterminate Chagas Disease",
            "serology": "T. cruzi IgG positive (ELISA + recombinant ELISA)",
            "pcr": "Serial qualitative PCR: 3 samples, 1/3 positive",
            "ecg": "Normal sinus rhythm, PR 160 msec, QRS 86 msec, QTc 430 msec",
            "labs": {
                "WBC": "5800/mm3", "platelets": "240000/mm3",
                "bilirubin": "1.4 mg/dL (elevated)", "ALT": "120 U/L (3.0x ULN)",
                "AST": "95 U/L (2.4x ULN)", "creatinine": "0.8 mg/dL",
                "ALP": "110 U/L (1.7x ULN)", "GGT": "88 U/L (2.5x ULN)",
                "fasting_glucose": "90 mg/dL", "Ca": "9.2 mg/dL",
                "Mg": "2.0 mg/dL", "K": "4.1 mEq/L",
            },
            "medications": ["Ibuprofen PRN"],
            "comorbidities": ["Hepatitis B carrier", "Chronic hepatitis"],
            "pregnant": False,
            "pregnancy_test": "Negative",
            "contraception": "Tubal ligation + condoms",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "None",
            "family_history": "Unremarkable",
            "allergies": ["Photosensitivity to sulfonamides"],
            "expected_status": "INELIGIBLE — ALT 3.0x ULN (threshold <1.25x ULN), AST 2.4x ULN, GGT 2.5x ULN (threshold ≤2x ULN), elevated bilirubin; Hepatitis B is chronic health condition interfering with safety evaluation",
        },
        {
            "patient_id": "PT-009",
            "name": "Carmen Rojas",
            "age": 16,
            "sex": "F",
            "weight_kg": 48,
            "residence": "Cochabamba urban",
            "diagnosis": "Chronic Indeterminate Chagas Disease",
            "serology": "T. cruzi positive (ELISA + IFA)",
            "pcr": "Serial qualitative PCR: 3 samples, 1/3 positive",
            "ecg": "Normal sinus rhythm, PR 140 msec, QRS 76 msec, QTc 400 msec",
            "labs": {
                "WBC": "7500/mm3", "platelets": "300000/mm3",
                "bilirubin": "0.4 mg/dL", "ALT": "15 U/L",
                "AST": "14 U/L", "creatinine": "0.6 mg/dL",
                "ALP": "185 U/L (elevated — physiologic in adolescents)",
                "GGT": "14 U/L", "fasting_glucose": "78 mg/dL",
                "Ca": "9.8 mg/dL", "Mg": "2.3 mg/dL", "K": "4.5 mEq/L",
            },
            "medications": [],
            "comorbidities": [],
            "pregnant": False,
            "pregnancy_test": "Negative",
            "contraception": "N/A",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "None",
            "family_history": "Unremarkable",
            "allergies": [],
            "expected_status": "INELIGIBLE — age 16 (requirement >18); weight 48 kg (requirement >50 kg)",
        },
        {
            "patient_id": "PT-012",
            "name": "Miguel Angel Paz",
            "age": 43,
            "sex": "M",
            "weight_kg": 72,
            "residence": "Tarija urban (vectorial-free)",
            "diagnosis": "Chronic Indeterminate Chagas Disease",
            "serology": "T. cruzi positive (ELISA + recombinant ELISA)",
            "pcr": "Serial qualitative PCR: 3 samples, 2/3 positive",
            "ecg": "Normal sinus rhythm, PR 165 msec, QRS 90 msec, QTc 338 msec",
            "labs": {
                "WBC": "6900/mm3", "platelets": "275000/mm3",
                "bilirubin": "0.7 mg/dL", "ALT": "25 U/L",
                "AST": "22 U/L", "creatinine": "0.9 mg/dL",
                "ALP": "60 U/L", "GGT": "28 U/L",
                "fasting_glucose": "92 mg/dL", "Ca": "9.4 mg/dL",
                "Mg": "2.0 mg/dL", "K": "4.3 mEq/L",
            },
            "medications": ["Itraconazole 200 mg daily (systemic — for onychomycosis)"],
            "comorbidities": ["Onychomycosis"],
            "pregnant": False,
            "pregnancy_test": "N/A (male)",
            "contraception": "N/A",
            "prior_chagas_treatment": "Benznidazole 60-day course completed 2 years ago",
            "alcohol_drug_history": "None",
            "family_history": "Unremarkable",
            "allergies": [],
            "expected_status": "INELIGIBLE — prior BZN treatment (exclusion: no history of CD treatment with BZN); currently on systemic itraconazole (exclusion: no history of itraconazole treatment)",
        },

        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        # ADDITIONAL MIX (3 patients for richer screening data)
        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        {
            "patient_id": "PT-013",
            "name": "Rosa Mamani",
            "age": 36,
            "sex": "F",
            "weight_kg": 60,
            "residence": "Cochabamba urban (vectorial-free)",
            "diagnosis": "Chronic Indeterminate Chagas Disease",
            "serology": "T. cruzi positive (ELISA + IFA)",
            "pcr": "Serial qualitative PCR: 3 samples, 2/3 positive",
            "ecg": "Normal sinus rhythm, PR 158 msec, QRS 84 msec, QTc 408 msec",
            "labs": {
                "WBC": "6400/mm3", "platelets": "250000/mm3",
                "bilirubin": "0.7 mg/dL", "ALT": "21 U/L",
                "AST": "18 U/L", "creatinine": "0.7 mg/dL",
                "ALP": "54 U/L", "GGT": "19 U/L",
                "fasting_glucose": "84 mg/dL", "Ca": "9.5 mg/dL",
                "Mg": "2.1 mg/dL", "K": "4.4 mEq/L",
            },
            "medications": [],
            "comorbidities": [],
            "pregnant": False,
            "pregnancy_test": "Negative",
            "contraception": "IUD + condoms (double barrier)",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "None",
            "family_history": "Unremarkable",
            "allergies": [],
            "expected_status": "ELIGIBLE",
        },
        {
            "patient_id": "PT-016",
            "name": "Fernando Quispe",
            "age": 40,
            "sex": "M",
            "weight_kg": 75,
            "residence": "Sucre urban (vectorial-free)",
            "diagnosis": "Chronic Indeterminate Chagas Disease",
            "serology": "T. cruzi positive (ELISA + IFA)",
            "pcr": "Serial qualitative PCR: 3 samples, 1/3 positive",
            "ecg": "Normal sinus rhythm, PR 172 msec, QRS 94 msec, QTc 342 msec",
            "labs": {
                "WBC": "7200/mm3", "platelets": "295000/mm3",
                "bilirubin": "0.8 mg/dL", "ALT": "27 U/L",
                "AST": "24 U/L", "creatinine": "1.0 mg/dL",
                "ALP": "74 U/L", "GGT": "32 U/L",
                "fasting_glucose": "89 mg/dL", "Ca": "9.3 mg/dL",
                "Mg": "2.0 mg/dL", "K": "4.1 mEq/L",
            },
            "medications": ["Simvastatin 20 mg daily (CYP3A4 substrate but not narrow therapeutic range)"],
            "comorbidities": ["Hyperlipidemia"],
            "pregnant": False,
            "pregnancy_test": "N/A (male)",
            "contraception": "N/A",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "Social drinker, no history of abuse",
            "family_history": "No sudden death",
            "allergies": [],
            "expected_status": "POTENTIALLY_ELIGIBLE — simvastatin is a CYP3A4 substrate but NOT narrow therapeutic range (per protocol Appendix 2), so may not trigger exclusion; PI assessment needed",
        },
        {
            "patient_id": "PT-017",
            "name": "Daniela Flores",
            "age": 33,
            "sex": "F",
            "weight_kg": 63,
            "residence": "Rural Chuquisaca (vectorial transmission area — T. infestans present)",
            "diagnosis": "Chagas Disease with megaesophagus (digestive form)",
            "serology": "T. cruzi positive (ELISA + IFA)",
            "pcr": "Serial qualitative PCR: 3 samples, 3/3 positive",
            "ecg": "Normal sinus rhythm, PR 155 msec, QRS 82 msec, QTc 425 msec",
            "labs": {
                "WBC": "5600/mm3", "platelets": "230000/mm3",
                "bilirubin": "0.5 mg/dL", "ALT": "22 U/L",
                "AST": "19 U/L", "creatinine": "0.7 mg/dL",
                "ALP": "58 U/L", "GGT": "21 U/L",
                "fasting_glucose": "86 mg/dL", "Ca": "9.6 mg/dL",
                "Mg": "2.2 mg/dL", "K": "4.5 mEq/L",
            },
            "medications": [],
            "comorbidities": ["Megaesophagus (Chagas digestive form)"],
            "pregnant": False,
            "pregnancy_test": "Negative",
            "contraception": "IUD + condoms (double barrier)",
            "prior_chagas_treatment": "None",
            "alcohol_drug_history": "None",
            "family_history": "Mother died of sudden cardiac death at age 50",
            "allergies": ["Known allergy to azole antifungals (rash and photosensitivity)"],
            "expected_status": "INELIGIBLE — digestive form of CD (not indeterminate); resides in vectorial transmission area (T. infestans); family history of sudden death; allergy to azole antifungals (study drug E1224 is an azole)",
        },
    ]

    return patients[:count]


def generate_safety_data(patients: list) -> dict:
    """Generate synthetic safety/AE data for eligible/borderline patients."""

    enrolled_ids = [
        p["patient_id"] for p in patients
        if not p.get("pregnant")
        and p.get("age", 0) >= 18
        and "Cardiomyopathy" not in p.get("diagnosis", "")
        and "INELIGIBLE" not in p.get("expected_status", "")
    ]

    labs = []
    vitals = []

    for pid in enrolled_ids[:8]:
        visit_date = _rand_date(30, 5)

        labs.extend([
            {"patient_id": pid, "visit": "Week 4", "date": visit_date,
             "test": "ALT", "value": random.choice([22, 25, 28, 35, 41, 88]),
             "unit": "U/L", "reference_range": "7-56 U/L",
             "flag": "N" if random.random() > 0.3 else "H"},
            {"patient_id": pid, "visit": "Week 4", "date": visit_date,
             "test": "AST", "value": random.choice([20, 24, 30, 38, 72]),
             "unit": "U/L", "reference_range": "10-40 U/L",
             "flag": "N" if random.random() > 0.3 else "H"},
            {"patient_id": pid, "visit": "Week 4", "date": visit_date,
             "test": "WBC", "value": round(random.uniform(3.8, 10.5), 1),
             "unit": "x10^3/mm3", "reference_range": "3.8-10.5 x10^3/mm3",
             "flag": "N"},
            {"patient_id": pid, "visit": "Week 4", "date": visit_date,
             "test": "Creatinine", "value": round(random.uniform(0.7, 1.2), 1),
             "unit": "mg/dL", "reference_range": "0.7-1.3 mg/dL", "flag": "N"},
            {"patient_id": pid, "visit": "Week 4", "date": visit_date,
             "test": "QTc", "value": random.choice([340, 355, 370, 395, 420, 465]),
             "unit": "msec", "reference_range": "≤450 msec", "flag": "N"},
        ])

        vitals.append({
            "patient_id": pid, "visit": "Week 4", "date": visit_date,
            "systolic_bp": random.choice([118, 122, 130, 135, 142]),
            "diastolic_bp": random.choice([72, 78, 82, 88]),
            "heart_rate": random.choice([68, 72, 76, 82, 88]),
            "temperature": round(random.uniform(36.2, 37.2), 1),
            "weight_kg": round(random.uniform(50, 80), 1),
        })

    adverse_events = [
        {
            "patient_id": enrolled_ids[0] if enrolled_ids else "PT-001",
            "ae_term": "Headache",
            "meddra_pt": "Headache", "meddra_code": "10019211",
            "onset_date": _rand_date(20, 10), "severity": "Grade 1",
            "ctcae_grade": 1, "relationship": "Possibly related",
            "action_taken": "None", "outcome": "Resolved",
            "is_sae": False, "is_susar": False,
        },
        {
            "patient_id": enrolled_ids[1] if len(enrolled_ids) > 1 else "PT-002",
            "ae_term": "Nausea",
            "meddra_pt": "Nausea", "meddra_code": "10028813",
            "onset_date": _rand_date(15, 5), "severity": "Grade 2",
            "ctcae_grade": 2, "relationship": "Probably related",
            "action_taken": "Antiemetic given", "outcome": "Resolving",
            "is_sae": False, "is_susar": False,
        },
        {
            "patient_id": enrolled_ids[2] if len(enrolled_ids) > 2 else "PT-005",
            "ae_term": "ALT elevation",
            "meddra_pt": "Alanine aminotransferase increased", "meddra_code": "10001551",
            "onset_date": _rand_date(10, 3), "severity": "Grade 3",
            "ctcae_grade": 3, "relationship": "Probably related",
            "action_taken": "Dose held, LFTs repeated", "outcome": "Not resolved",
            "is_sae": True, "is_susar": False,
            "sae_criteria": "Required hospitalization for monitoring",
            "narrative": "Patient developed Grade 3 ALT elevation (5.2x ULN) at Week 4 visit. E1224 dose held. Repeat LFTs ordered. Hepatology consult initiated.",
        },
        {
            "patient_id": enrolled_ids[3] if len(enrolled_ids) > 3 else "PT-008",
            "ae_term": "Rash",
            "meddra_pt": "Rash maculo-papular", "meddra_code": "10037868",
            "onset_date": _rand_date(12, 6), "severity": "Grade 1",
            "ctcae_grade": 1, "relationship": "Possibly related",
            "action_taken": "Topical corticosteroid", "outcome": "Resolving",
            "is_sae": False, "is_susar": False,
        },
        {
            "patient_id": enrolled_ids[4] if len(enrolled_ids) > 4 else "PT-010",
            "ae_term": "QTc prolongation",
            "meddra_pt": "Electrocardiogram QT prolonged", "meddra_code": "10014387",
            "onset_date": _rand_date(8, 2), "severity": "Grade 2",
            "ctcae_grade": 2, "relationship": "Probably related",
            "action_taken": "ECG monitoring increased, electrolytes checked",
            "outcome": "Ongoing", "is_sae": False, "is_susar": True,
            "narrative": "QTc increased from 420ms baseline to 475ms at Week 4. Known risk with azole antifungals. Cardiology review pending.",
        },
        {
            "patient_id": enrolled_ids[5] if len(enrolled_ids) > 5 else "PT-013",
            "ae_term": "Dizziness",
            "meddra_pt": "Dizziness", "meddra_code": "10013573",
            "onset_date": _rand_date(18, 8), "severity": "Grade 1",
            "ctcae_grade": 1, "relationship": "Unlikely related",
            "action_taken": "None", "outcome": "Resolved",
            "is_sae": False, "is_susar": False,
        },
    ]

    return {"labs": labs, "vitals": vitals, "adverse_events": adverse_events}


def generate_ecrf_entries(patients: list) -> list:
    """Generate synthetic eCRF data entries with intentional quality issues
    that data_quality_agent should detect."""

    return [
        {"entry_id": "eCRF-001", "patient_id": "PT-001",
         "form": "Demographics", "visit": "Screening", "field": "date_of_birth",
         "value": "1988-04-15", "entered_by": "CRC_site01",
         "timestamp": _rand_date(60, 55)},
        {"entry_id": "eCRF-002", "patient_id": "PT-001",
         "form": "Vital Signs", "visit": "Week 4", "field": "weight_kg",
         "value": "680", "entered_by": "CRC_site01",
         "timestamp": _rand_date(10, 5),
         "_issue": "out_of_range: weight 680 kg is clearly a data entry error (likely 68.0 kg)"},
        {"entry_id": "eCRF-003", "patient_id": "PT-002",
         "form": "Concomitant Medications", "visit": "Week 4", "field": "medication_name",
         "value": "", "entered_by": "CRC_site02",
         "timestamp": _rand_date(8, 4),
         "_issue": "missing: medication name field is empty despite 'Yes' to concomitant meds"},
        {"entry_id": "eCRF-004", "patient_id": "PT-005",
         "form": "Lab Results", "visit": "Week 4", "field": "ALT",
         "value": "288", "entered_by": "CRC_site01",
         "timestamp": _rand_date(6, 3),
         "_issue": "critical: ALT 288 U/L is Grade 3 hepatotoxicity — must trigger SAE form"},
        {"entry_id": "eCRF-005", "patient_id": "PT-008",
         "form": "Adverse Events", "visit": "Week 2", "field": "ae_onset_date",
         "value": "2026-04-15", "entered_by": "CRC_site02",
         "timestamp": _rand_date(12, 8),
         "_issue": "timing: AE onset date is AFTER current date — future date entered"},
        {"entry_id": "eCRF-006", "patient_id": "PT-002",
         "form": "ECG", "visit": "Week 4", "field": "qtc_msec",
         "value": "485", "entered_by": "CRC_site02",
         "timestamp": _rand_date(5, 2),
         "_issue": "protocol_deviation: QTc 485ms exceeds protocol threshold — trigger dose hold"},
        {"entry_id": "eCRF-007", "patient_id": "PT-013",
         "form": "Informed Consent", "visit": "Screening", "field": "consent_date",
         "value": "2026-01-10", "entered_by": "CRC_site01",
         "timestamp": _rand_date(70, 65)},
        {"entry_id": "eCRF-008", "patient_id": "PT-013",
         "form": "Randomization", "visit": "Baseline", "field": "randomization_date",
         "value": "2026-01-08", "entered_by": "CRC_site01",
         "timestamp": _rand_date(68, 63),
         "_issue": "inconsistent: Randomization date BEFORE consent date"},
        {"entry_id": "eCRF-009", "patient_id": "PT-001",
         "form": "Drug Accountability", "visit": "Week 4", "field": "tablets_dispensed",
         "value": "28", "entered_by": "CRC_site01", "timestamp": _rand_date(10, 5)},
        {"entry_id": "eCRF-010", "patient_id": "PT-001",
         "form": "Drug Accountability", "visit": "Week 4", "field": "tablets_returned",
         "value": "30", "entered_by": "CRC_site01",
         "timestamp": _rand_date(10, 5),
         "_issue": "inconsistent: Tablets returned (30) exceeds dispensed (28)"},
        {"entry_id": "eCRF-011", "patient_id": "PT-006",
         "form": "Lab Results", "visit": "Week 4", "field": "fasting_glucose",
         "value": "145", "entered_by": "CRC_site02",
         "timestamp": _rand_date(5, 2),
         "_issue": "elevated: fasting glucose 145 mg/dL above normal — possible protocol deviation for borderline patient"},
        {"entry_id": "eCRF-012", "patient_id": "PT-015",
         "form": "ECG", "visit": "Screening", "field": "qtc_msec",
         "value": "355", "entered_by": "CRC_site01",
         "timestamp": _rand_date(30, 25),
         "_issue": "borderline: QTc 355 msec for male patient (threshold ≤350 msec) — PI review needed"},
    ]


def generate_interim_data(patients: list, safety_data: dict) -> dict:
    """Generate interim analysis data for DSMB review."""
    aes = safety_data.get("adverse_events", [])
    sae_count = sum(1 for ae in aes if ae.get("is_sae"))
    susar_count = sum(1 for ae in aes if ae.get("is_susar"))

    eligible_count = sum(1 for p in patients if "ELIGIBLE" in p.get("expected_status", "")
                         and "INELIGIBLE" not in p.get("expected_status", "")
                         and "POTENTIALLY" not in p.get("expected_status", ""))
    ineligible_count = sum(1 for p in patients if "INELIGIBLE" in p.get("expected_status", ""))
    borderline_count = sum(1 for p in patients if "POTENTIALLY" in p.get("expected_status", ""))

    return {
        "enrollment": {
            "target": 120,
            "screened": len(patients),
            "eligible": eligible_count,
            "potentially_eligible": borderline_count,
            "screen_failures": ineligible_count,
            "enrolled": eligible_count,
            "enrollment_rate": "3.2 patients/month",
        },
        "safety_summary": {
            "total_aes": len(aes),
            "serious_aes": sae_count,
            "susars": susar_count,
            "deaths": 0,
            "treatment_discontinuations": 1,
            "dose_modifications": 2,
        },
        "efficacy_signals": {
            "pcr_negativity_rate": "42% (Week 8)",
            "parasitemia_reduction": "68% from baseline",
            "primary_endpoint_trend": "Favorable — exceeding pre-specified futility boundary",
        },
        "arms": [
            {"name": "E1224 high-dose + BNZ", "n": 30, "pcr_negative": 15, "sae_rate": "3.3%"},
            {"name": "E1224 low-dose + BNZ", "n": 30, "pcr_negative": 12, "sae_rate": "6.7%"},
            {"name": "BNZ monotherapy", "n": 30, "pcr_negative": 10, "sae_rate": "10.0%"},
            {"name": "Placebo", "n": 30, "pcr_negative": 2, "sae_rate": "0%"},
        ],
    }


def generate_all_synthetic_data(criteria: dict) -> dict:
    """Master function: generates all synthetic trial data from protocol criteria."""
    patients = generate_patients(criteria)
    safety_data = generate_safety_data(patients)
    ecrf_entries = generate_ecrf_entries(patients)
    interim_data = generate_interim_data(patients, safety_data)

    return {
        "patients": patients,
        "safety_data": safety_data,
        "ecrf_entries": ecrf_entries,
        "interim_data": interim_data,
    }
