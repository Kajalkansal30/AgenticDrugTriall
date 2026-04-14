"""
OpenFDA FAERS Client — Fetches real adverse event reports from the FDA
Adverse Event Reporting System (FAERS) via the free public OpenFDA API.

For investigational (new) drugs, queries the drug CLASS or comparator drugs
to provide a real-world safety baseline for the safety_monitor agent.

API docs: https://open.fda.gov/apis/drug/event/
No registration required. Optional API key for higher rate limits.
"""

import logging
from typing import Optional
from datetime import datetime

import httpx

from backend.config import OPENFDA_BASE_URL, OPENFDA_API_KEY

logger = logging.getLogger("openfda_client")

_FAERS_ENDPOINT = f"{OPENFDA_BASE_URL}/drug/event.json"
_TIMEOUT = 30.0


async def fetch_adverse_events(
    drug_name: str,
    drug_class_terms: Optional[list[str]] = None,
    limit: int = 50,
) -> dict:
    """Fetch real adverse events from OpenFDA FAERS for a drug or drug class.

    For new/investigational drugs with no FAERS data, falls back to querying
    related drug class terms (e.g., azole antifungals for E1224).

    Returns data in the internal safety_data format used by agents.
    """
    results = []
    queries_tried = []

    search_terms = [drug_name]
    if drug_class_terms:
        search_terms.extend(drug_class_terms)

    for term in search_terms:
        if len(results) >= limit:
            break
        query_result = await _query_faers(term, limit=min(limit - len(results), 100))
        queries_tried.append({"term": term, "count": len(query_result)})
        results.extend(query_result)

    adverse_events = []
    labs = []
    vitals = []

    for i, report in enumerate(results[:limit]):
        patient = report.get("patient", {})
        reactions = patient.get("reaction", [])
        drugs = patient.get("drug", [])
        patient_age = _extract_age(patient)
        patient_sex = _map_sex(patient.get("patientsex"))

        primary_drug = drugs[0] if drugs else {}
        drug_indication = primary_drug.get("drugindication", "")

        for j, reaction in enumerate(reactions):
            ae = {
                "ae_id": f"FAERS-{i+1:04d}-{j+1}",
                "patient_id": f"FAERS-PT-{i+1:04d}",
                "term": reaction.get("reactionmeddrapt", "Unknown"),
                "meddra_code": reaction.get("reactionmeddraversionpt", ""),
                "narrative": f"FAERS report: {reaction.get('reactionmeddrapt', '')} "
                             f"in patient taking {primary_drug.get('medicinalproduct', drug_name)}",
                "onset_date": report.get("receiptdate", ""),
                "is_sae": report.get("serious", "1") == "1",
                "is_susar": False,
                "ctcae_grade": _estimate_ctcae_grade(report),
                "outcome": _map_outcome(reaction.get("reactionoutcome")),
                "causality": primary_drug.get("drugcharacterization", "1"),
                "description": reaction.get("reactionmeddrapt", ""),
                "report_source": "OpenFDA FAERS",
                "report_id": report.get("safetyreportid", ""),
                "seriousness_criteria": _extract_seriousness(report),
                "patient_age": patient_age,
                "patient_sex": patient_sex,
                "drug_indication": drug_indication,
            }
            adverse_events.append(ae)

    safety_data = {
        "adverse_events": adverse_events,
        "labs": labs,
        "vitals": vitals,
        "data_source": "openfda_faers",
        "queries_executed": queries_tried,
        "total_reports_fetched": len(results),
        "total_aes_mapped": len(adverse_events),
        "fetch_timestamp": datetime.utcnow().isoformat(),
    }

    logger.info(
        f"[OpenFDA] Fetched {len(results)} FAERS reports -> {len(adverse_events)} AEs "
        f"for terms: {[q['term'] for q in queries_tried]}"
    )
    return safety_data


async def fetch_ae_counts_by_reaction(drug_name: str, top_n: int = 20) -> list[dict]:
    """Get top adverse event reactions and their counts for a drug."""
    params = {
        "search": f'patient.drug.medicinalproduct:"{drug_name}"',
        "count": "patient.reaction.reactionmeddrapt.exact",
        "limit": top_n,
    }
    if OPENFDA_API_KEY:
        params["api_key"] = OPENFDA_API_KEY

    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            resp = await client.get(_FAERS_ENDPOINT, params=params)
            if resp.status_code == 200:
                data = resp.json()
                return [
                    {"reaction": r.get("term", ""), "count": r.get("count", 0)}
                    for r in data.get("results", [])
                ]
    except Exception as e:
        logger.warning(f"[OpenFDA] AE count query failed for {drug_name}: {e}")
    return []


async def fetch_drug_class(drug_name: str) -> dict:
    """Look up a drug's pharmacological class and known interactions from OpenFDA drug labels.

    Returns:
        {
            "drug_name": str,
            "pharm_classes": ["Azole Antifungal [EPC]", ...],
            "class_terms": ["fluconazole", "itraconazole", ...],  # related drugs in same class
            "interactions_text": str,   # raw drug interactions section from label
            "warnings_text": str,       # raw warnings section from label
            "found": bool,
        }
    """
    _LABEL_ENDPOINT = f"{OPENFDA_BASE_URL}/drug/label.json"

    search_queries = [
        f'openfda.generic_name:"{drug_name}"',
        f'openfda.brand_name:"{drug_name}"',
        f'openfda.substance_name:"{drug_name}"',
    ]

    for search_q in search_queries:
        params = {"search": search_q, "limit": 1}
        if OPENFDA_API_KEY:
            params["api_key"] = OPENFDA_API_KEY

        try:
            async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
                resp = await client.get(_LABEL_ENDPOINT, params=params)
                if resp.status_code == 200:
                    data = resp.json()
                    results = data.get("results", [])
                    if results:
                        label = results[0]
                        openfda = label.get("openfda", {})
                        pharm_classes = openfda.get("pharm_class_epc", []) + openfda.get("pharm_class_moa", [])

                        class_terms = await _find_class_drugs(pharm_classes, drug_name)

                        interactions = label.get("drug_interactions", [""])[0] if label.get("drug_interactions") else ""
                        warnings = label.get("warnings", [""])[0] if label.get("warnings") else ""

                        logger.info(f"[OpenFDA] Drug label found for '{drug_name}': {len(pharm_classes)} pharm classes")
                        return {
                            "drug_name": drug_name,
                            "pharm_classes": pharm_classes,
                            "class_terms": class_terms,
                            "interactions_text": interactions[:3000],
                            "warnings_text": warnings[:2000],
                            "found": True,
                        }
                elif resp.status_code != 404:
                    logger.warning(f"[OpenFDA] Label HTTP {resp.status_code} for: {search_q}")
        except Exception as e:
            logger.warning(f"[OpenFDA] Label lookup failed for '{drug_name}': {e}")

    logger.info(f"[OpenFDA] No drug label found for '{drug_name}'")
    return {
        "drug_name": drug_name,
        "pharm_classes": [],
        "class_terms": [],
        "interactions_text": "",
        "warnings_text": "",
        "found": False,
    }


async def _find_class_drugs(pharm_classes: list[str], exclude_drug: str, limit: int = 5) -> list[str]:
    """Find other marketed drugs in the same pharmacological class."""
    if not pharm_classes:
        return []

    _LABEL_ENDPOINT = f"{OPENFDA_BASE_URL}/drug/label.json"
    class_query = " OR ".join(f'openfda.pharm_class_epc:"{pc}"' for pc in pharm_classes[:2])

    params = {"search": class_query, "limit": limit + 3}
    if OPENFDA_API_KEY:
        params["api_key"] = OPENFDA_API_KEY

    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            resp = await client.get(_LABEL_ENDPOINT, params=params)
            if resp.status_code == 200:
                data = resp.json()
                drug_names = set()
                for result in data.get("results", []):
                    for gn in result.get("openfda", {}).get("generic_name", []):
                        name = gn.lower().strip()
                        if name and name != exclude_drug.lower().strip():
                            drug_names.add(name)
                return list(drug_names)[:limit]
    except Exception as e:
        logger.warning(f"[OpenFDA] Class drug lookup failed: {e}")
    return []


async def fetch_drug_interactions(drug_name: str) -> dict:
    """Fetch structured drug interaction data from OpenFDA labels.

    Combines the label's drug_interactions text with real AE frequency data
    to provide evidence-based DDI context for the in-silico agent.
    """
    label_info = await fetch_drug_class(drug_name)

    ae_counts = await fetch_ae_counts_by_reaction(drug_name, top_n=20)
    if not ae_counts and label_info.get("class_terms"):
        for class_drug in label_info["class_terms"][:2]:
            ae_counts = await fetch_ae_counts_by_reaction(class_drug, top_n=15)
            if ae_counts:
                logger.info(f"[OpenFDA] Using AE counts from class drug '{class_drug}' for '{drug_name}'")
                break

    return {
        "drug_name": drug_name,
        "pharm_classes": label_info.get("pharm_classes", []),
        "interactions_text": label_info.get("interactions_text", ""),
        "warnings_text": label_info.get("warnings_text", ""),
        "ae_frequency": ae_counts,
        "class_drugs": label_info.get("class_terms", []),
        "label_found": label_info.get("found", False),
        "data_source": "openfda_labels",
    }


async def _query_faers(search_term: str, limit: int = 50) -> list[dict]:
    """Execute a single FAERS query for a drug term."""
    search_queries = [
        f'patient.drug.medicinalproduct:"{search_term}"',
        f'patient.drug.openfda.generic_name:"{search_term}"',
        f'patient.drug.openfda.brand_name:"{search_term}"',
    ]

    for search_q in search_queries:
        params = {"search": search_q, "limit": limit}
        if OPENFDA_API_KEY:
            params["api_key"] = OPENFDA_API_KEY

        try:
            async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
                resp = await client.get(_FAERS_ENDPOINT, params=params)
                if resp.status_code == 200:
                    data = resp.json()
                    results = data.get("results", [])
                    if results:
                        logger.info(f"[OpenFDA] Found {len(results)} reports for query: {search_q}")
                        return results
                elif resp.status_code == 404:
                    continue
                else:
                    logger.warning(f"[OpenFDA] HTTP {resp.status_code} for query: {search_q}")
        except httpx.TimeoutException:
            logger.warning(f"[OpenFDA] Timeout for query: {search_q}")
        except Exception as e:
            logger.warning(f"[OpenFDA] Error for query {search_q}: {e}")

    logger.info(f"[OpenFDA] No FAERS results for '{search_term}'")
    return []


def _extract_age(patient: dict) -> Optional[int]:
    age = patient.get("patientonsetage")
    unit = patient.get("patientonsetageunit", "801")
    if age:
        try:
            age_val = float(age)
            if unit == "801":  # years
                return int(age_val)
            elif unit == "802":  # months
                return int(age_val / 12)
            elif unit == "800":  # decades
                return int(age_val * 10)
        except (ValueError, TypeError):
            pass
    return None


def _map_sex(sex_code: Optional[str]) -> str:
    return {"1": "male", "2": "female", "0": "unknown"}.get(str(sex_code), "unknown")


def _map_outcome(outcome_code: Optional[str]) -> str:
    return {
        "1": "recovered",
        "2": "recovering",
        "3": "not_recovered",
        "4": "recovered_with_sequelae",
        "5": "fatal",
        "6": "unknown",
    }.get(str(outcome_code), "unknown")


def _estimate_ctcae_grade(report: dict) -> int:
    """Estimate CTCAE grade from FAERS seriousness fields."""
    if report.get("seriousnessdeath") == "1":
        return 5
    if report.get("seriousnesslifethreatening") == "1":
        return 4
    if report.get("seriousnesshospitalization") == "1":
        return 3
    if report.get("seriousnessother") == "1":
        return 2
    return 1


def _extract_seriousness(report: dict) -> list[str]:
    criteria = []
    mapping = {
        "seriousnessdeath": "Death",
        "seriousnesslifethreatening": "Life-threatening",
        "seriousnesshospitalization": "Hospitalization",
        "seriousnessdisabling": "Disability",
        "seriousnesscongenitalanomali": "Congenital anomaly",
        "seriousnessother": "Other medically significant",
    }
    for field, label in mapping.items():
        if report.get(field) == "1":
            criteria.append(label)
    return criteria
