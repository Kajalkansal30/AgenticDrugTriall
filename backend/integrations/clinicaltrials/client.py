"""
ClinicalTrials.gov API v2 Client — Fetches real trial metadata, site locations,
enrollment data, and study results from the public ClinicalTrials.gov registry.

API docs: https://clinicaltrials.gov/data-api/about-api
Free, no registration, no authentication required.
"""

import logging
from typing import Optional

import httpx

from backend.config import CLINICALTRIALS_GOV_BASE_URL

logger = logging.getLogger("clinicaltrials_client")

_TIMEOUT = 30.0


async def search_studies(
    drug_name: str = "",
    condition: str = "",
    phase: str = "",
    max_results: int = 5,
) -> list[dict]:
    """Search ClinicalTrials.gov for matching studies."""
    query_parts = []
    if drug_name:
        query_parts.append(drug_name)
    if condition:
        query_parts.append(condition)

    params = {
        "query.term": " ".join(query_parts),
        "pageSize": min(max_results, 20),
        "format": "json",
    }
    if phase:
        phase_map = {
            "1": "PHASE1", "I": "PHASE1",
            "2": "PHASE2", "II": "PHASE2",
            "3": "PHASE3", "III": "PHASE3",
            "4": "PHASE4", "IV": "PHASE4",
        }
        mapped = phase_map.get(phase.strip(), "")
        if mapped:
            params["filter.phase"] = mapped

    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            resp = await client.get(
                f"{CLINICALTRIALS_GOV_BASE_URL}/studies",
                params=params,
            )
            resp.raise_for_status()
            data = resp.json()
            studies = data.get("studies", [])
            logger.info(f"[CT.gov] Found {len(studies)} studies for query: {params.get('query.term')}")
            return [_map_study(s) for s in studies]
    except Exception as e:
        logger.warning(f"[CT.gov] Search failed: {e}")
        return []


async def get_study_by_nct_id(nct_id: str) -> Optional[dict]:
    """Fetch a specific study by NCT ID (e.g., NCT01489228)."""
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            resp = await client.get(
                f"{CLINICALTRIALS_GOV_BASE_URL}/studies/{nct_id}",
                params={"format": "json"},
            )
            resp.raise_for_status()
            study = resp.json()
            logger.info(f"[CT.gov] Retrieved study {nct_id}")
            return _map_study(study)
    except Exception as e:
        logger.warning(f"[CT.gov] Failed to fetch {nct_id}: {e}")
        return None


async def get_trial_metadata(
    drug_name: str,
    indication: str = "",
    phase: str = "",
) -> dict:
    """Get comprehensive trial metadata for a drug/indication combination.

    Returns structured data usable by site_selector, analytics_agent,
    regulatory_agent, and other downstream agents.

    Each study and site is tagged with a ``match_type`` so downstream agents
    can distinguish between:
      - "same_drug"        — prior/ongoing trial of the *same* investigational drug
      - "same_indication"  — different drug but same therapeutic area / condition
      - "broad_match"      — loosely related (fallback search hit)
    """
    drug_lower = drug_name.lower().strip() if drug_name else ""
    indication_lower = indication.lower().strip() if indication else ""

    # --- primary search: drug + indication + phase ---
    studies = await search_studies(
        drug_name=drug_name,
        condition=indication,
        phase=phase,
        max_results=5,
    )
    primary_search = True

    if not studies:
        studies = await search_studies(
            drug_name=drug_name,
            max_results=3,
        )
        primary_search = False

    # --- classify each study by relevance ---
    for study in studies:
        study["match_type"] = _classify_study_match(study, drug_lower, indication_lower)

    best_match = studies[0] if studies else {}

    all_sites = []
    for s in studies:
        match_type = s.get("match_type", "broad_match")
        nct_id = s.get("nct_id", "")
        study_title = s.get("brief_title", "")
        for site in s.get("sites", []):
            site["match_type"] = match_type
            site["source_nct_id"] = nct_id
            site["source_study"] = study_title
        all_sites.extend(s.get("sites", []))

    total_enrollment = sum(s.get("enrollment", 0) for s in studies if s.get("enrollment"))

    ae_tables = []
    for s in studies:
        ae_tables.extend(s.get("adverse_events", []))

    same_drug_count = sum(1 for s in studies if s.get("match_type") == "same_drug")
    same_indication_count = sum(1 for s in studies if s.get("match_type") == "same_indication")

    metadata = {
        "studies_found": len(studies),
        "best_match": best_match,
        "all_studies": studies,
        "aggregated_sites": all_sites[:20],
        "total_enrollment_across_studies": total_enrollment,
        "adverse_event_tables": ae_tables,
        "data_source": "clinicaltrials_gov",
        "search_context": {
            "query_drug": drug_name,
            "query_indication": indication,
            "query_phase": phase,
            "primary_search_hit": primary_search,
            "same_drug_studies": same_drug_count,
            "same_indication_studies": same_indication_count,
            "broad_match_studies": len(studies) - same_drug_count - same_indication_count,
        },
    }

    logger.info(
        f"[CT.gov] Metadata for {drug_name}/{indication}: "
        f"{len(studies)} studies ({same_drug_count} same-drug, "
        f"{same_indication_count} same-indication), "
        f"{len(all_sites)} sites, enrollment={total_enrollment}"
    )
    return metadata


def _classify_study_match(study: dict, drug_lower: str, indication_lower: str) -> str:
    """Classify how closely a ClinicalTrials.gov study matches the query."""
    title = (study.get("title", "") + " " + study.get("brief_title", "")).lower()
    description = study.get("description", "").lower()
    arms_text = " ".join(
        a.get("label", "") + " " + a.get("description", "")
        for a in study.get("arms", [])
    ).lower()
    combined = title + " " + description + " " + arms_text

    if drug_lower and drug_lower in combined:
        return "same_drug"

    if indication_lower and indication_lower in combined:
        return "same_indication"

    return "broad_match"


def _map_study(raw: dict) -> dict:
    """Map raw ClinicalTrials.gov API v2 response to internal format."""
    proto = raw.get("protocolSection", {})
    id_mod = proto.get("identificationModule", {})
    status_mod = proto.get("statusModule", {})
    design_mod = proto.get("designModule", {})
    eligibility_mod = proto.get("eligibilityModule", {})
    contacts_mod = proto.get("contactsLocationsModule", {})
    outcomes_mod = proto.get("outcomesModule", {})
    arms_mod = proto.get("armsInterventionsModule", {})
    desc_mod = proto.get("descriptionModule", {})
    results = raw.get("resultsSection", {})

    enrollment_info = design_mod.get("enrollmentInfo", {})
    phases = design_mod.get("phases", [])

    sites = []
    for loc in contacts_mod.get("locations", []):
        sites.append({
            "facility": loc.get("facility", ""),
            "city": loc.get("city", ""),
            "state": loc.get("state", ""),
            "country": loc.get("country", ""),
            "zip": loc.get("zip", ""),
            "status": loc.get("status", ""),
            "contacts": [
                {"name": c.get("name", ""), "role": c.get("role", ""), "phone": c.get("phone", ""), "email": c.get("email", "")}
                for c in loc.get("contacts", [])
            ],
        })

    primary_outcomes = [
        {"measure": o.get("measure", ""), "timeframe": o.get("timeFrame", ""), "description": o.get("description", "")}
        for o in outcomes_mod.get("primaryOutcomes", [])
    ]

    ae_data = []
    if results:
        ae_mod = results.get("adverseEventsModule", {})
        for group in ae_mod.get("eventGroups", []):
            ae_data.append({
                "group_title": group.get("title", ""),
                "serious_events": group.get("seriousNumAffected", 0),
                "other_events": group.get("otherNumAffected", 0),
                "deaths": group.get("deathsNumAffected", 0),
            })

    arms = []
    for arm in arms_mod.get("arms", []):
        arms.append({
            "label": arm.get("label", ""),
            "type": arm.get("type", ""),
            "description": arm.get("description", ""),
        })

    return {
        "nct_id": id_mod.get("nctId", ""),
        "title": id_mod.get("officialTitle", id_mod.get("briefTitle", "")),
        "brief_title": id_mod.get("briefTitle", ""),
        "sponsor": id_mod.get("organization", {}).get("fullName", ""),
        "status": status_mod.get("overallStatus", ""),
        "phase": ", ".join(phases) if phases else "",
        "enrollment": enrollment_info.get("count", 0),
        "enrollment_type": enrollment_info.get("type", ""),
        "start_date": status_mod.get("startDateStruct", {}).get("date", ""),
        "completion_date": status_mod.get("completionDateStruct", {}).get("date", ""),
        "eligibility_criteria": eligibility_mod.get("eligibilityCriteria", ""),
        "min_age": eligibility_mod.get("minimumAge", ""),
        "max_age": eligibility_mod.get("maximumAge", ""),
        "sex": eligibility_mod.get("sex", ""),
        "description": desc_mod.get("briefSummary", ""),
        "sites": sites,
        "primary_outcomes": primary_outcomes,
        "arms": arms,
        "adverse_events": ae_data,
        "has_results": bool(results),
        "data_source": "clinicaltrials_gov",
    }
