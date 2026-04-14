"""
SiteSelector Agent — Ranks clinical trial sites by protocol fit,
using real ClinicalTrials.gov registered site data when available.

In a real US healthcare clinical trial, investigator sites come from
ClinicalTrials.gov registrations. This agent reads actual registered
facility data fetched by the data router and asks the LLM to rank them
by therapeutic fit, geographic coverage, and enrollment potential.
"""

import json
import logging
from typing import Optional

from backend.agents.base_agent import BaseAgent
from backend.event_bus import EventType
from backend.utils.llm_client import llm_generate_json

logger = logging.getLogger("site_selector")


class SiteSelectorAgent(BaseAgent):
    name = "site_selector"
    description = "Identifies and ranks optimal investigator sites using ClinicalTrials.gov registry data"
    output_event_type = EventType.SITES_RANKED

    def _get_system_prompt(self) -> str:
        return (
            "You are a clinical trial site feasibility specialist. You evaluate clinical trial "
            "sites sourced from the ClinicalTrials.gov registry. These sites come from PRIOR or "
            "ONGOING studies that match the drug and/or therapeutic area — they are NOT sites "
            "pre-assigned to the current trial. Your job is to assess whether these historically "
            "active sites would be good candidates for the NEW trial being planned, based on "
            "therapeutic area expertise, geographic patient pool coverage, regulatory readiness, "
            "and enrollment capacity. "
            "Only use the sites provided — do NOT invent or hallucinate site names. "
            "Clearly indicate each site's provenance (same-drug prior trial vs. same-indication "
            "different-drug trial). Include a confidence score (0-1)."
        )

    def _build_reasoning_prompt(self, context: dict) -> str:
        payload = context.get("observation", {}).get("payload", {})
        protocol_data = payload.get("protocol_data", {})
        kb = context.get("knowledge_base", "")

        fda_out = payload.get("fda_extractor_output", {})
        fda_1571 = fda_out.get("result", fda_out).get("fda_1571", {}) if fda_out else {}
        proto_out = payload.get("protocol_designer_output", {})
        proto_result = proto_out.get("result", proto_out) if proto_out else {}

        indication = proto_result.get("indication") or fda_1571.get("indication") or protocol_data.get("indication", "N/A")
        phase = proto_result.get("phase") or fda_1571.get("study_phase") or protocol_data.get("phase", "N/A")
        sample_size = proto_result.get("sample_size") or protocol_data.get("sample_size", "N/A")
        inclusion = proto_result.get("inclusion_criteria") or protocol_data.get("inclusion_criteria", [])
        drug = fda_1571.get("drug_name", "N/A")

        ctgov_sites = payload.get("ctgov_sites", [])

        same_drug_sites = [s for s in ctgov_sites if s.get("match_type") == "same_drug"]
        same_indication_sites = [s for s in ctgov_sites if s.get("match_type") == "same_indication"]
        broad_sites = [s for s in ctgov_sites if s.get("match_type") == "broad_match"]

        sites_section = self._build_sites_section(ctgov_sites)

        if ctgov_sites:
            provenance_note = self._build_provenance_note(
                drug, same_drug_sites, same_indication_sites, broad_sites
            )
            return f"""Evaluate and rank the sites below as CANDIDATES for a NEW trial of {drug}.

IMPORTANT CONTEXT — WHAT THESE SITES ARE:
{provenance_note}
These sites are NOT pre-assigned to the current trial. They are historical references
that demonstrate relevant experience. Rank them by how suitable they would be for the
NEW {phase} trial of {drug} for {indication}.

PROTOCOL DATA:
- Drug: {drug}
- Indication: {indication}
- Phase: {phase}
- Target Sample Size: {sample_size}
- Key Inclusion Criteria: {json.dumps(inclusion[:5]) if isinstance(inclusion, list) else inclusion}

{sites_section}

KNOWLEDGE BASE:
{kb[:500]}

IMPORTANT: Only rank sites from the list above. Do NOT invent new sites.
Evaluate each site on: therapeutic area fit for {indication}, geographic patient pool,
enrollment capacity, and regulatory readiness.
For each site, note its provenance (same-drug prior trial vs same-indication trial).

Return JSON:
{{
  "recommended_sites": [
    {{
      "rank": 1,
      "site_name": "facility name from list",
      "location": "City, State, Country",
      "investigator": "contact name if available",
      "fit_score": 0.0-1.0,
      "strengths": ["specific reasons this site is suitable"],
      "risks": ["potential challenges"],
      "estimated_enrollment_rate": "patients/month estimate",
      "therapeutic_experience": "why this site fits the indication",
      "registration_status": "status from ClinicalTrials.gov",
      "provenance": "same_drug | same_indication | broad_match",
      "source_study": "NCT ID or study title this site came from",
      "data_source": "clinicaltrials_gov"
    }}
  ],
  "total_sites_evaluated": {len(ctgov_sites)},
  "geographic_coverage": "description of geographic distribution",
  "selection_rationale": "overall methodology — note that these are candidate sites from prior studies, not pre-assigned sites",
  "confidence": 0.0-1.0
}}"""
        else:
            return f"""No registered sites are available from ClinicalTrials.gov for {drug}.

This likely means {drug} is a novel investigational compound with no prior clinical trials
registered on ClinicalTrials.gov, OR the search terms did not match any existing studies.

PROTOCOL DATA:
- Drug: {drug}
- Indication: {indication}
- Phase: {phase}
- Target Sample Size: {sample_size}

Since no historical site data is available, recommend site CRITERIA (not specific sites)
that would be ideal for this trial based on the indication, phase, and patient population.

Return JSON:
{{
  "recommended_sites": [],
  "total_sites_evaluated": 0,
  "site_criteria": {{
    "therapeutic_expertise": "what specialties are needed",
    "geographic_regions": "where the patient population is concentrated for {indication}",
    "minimum_requirements": ["regulatory readiness items"],
    "recommended_site_types": ["academic medical centers", "community hospitals", etc.],
    "rationale": "why these criteria fit a {phase} trial for {indication}"
  }},
  "selection_rationale": "No prior ClinicalTrials.gov studies found for {drug}. This is expected for novel compounds. Site criteria provided based on {indication} epidemiology and {phase} requirements.",
  "confidence": 0.3
}}"""

    def _build_provenance_note(
        self, drug: str, same_drug: list, same_indication: list, broad: list
    ) -> str:
        """Build a human-readable explanation of where the sites come from."""
        parts = []
        if same_drug:
            ncts = set(s.get("source_nct_id", "?") for s in same_drug)
            parts.append(
                f"- {len(same_drug)} site(s) from PRIOR TRIALS of the SAME DRUG ({drug}): "
                f"{', '.join(ncts)}. These sites have direct experience with {drug}."
            )
        if same_indication:
            ncts = set(s.get("source_nct_id", "?") for s in same_indication)
            parts.append(
                f"- {len(same_indication)} site(s) from trials of DIFFERENT DRUGS for the "
                f"SAME INDICATION. These sites have relevant therapeutic area expertise "
                f"but have NOT used {drug} before."
            )
        if broad:
            parts.append(
                f"- {len(broad)} site(s) from LOOSELY RELATED studies. These are less "
                f"directly relevant and should be ranked lower unless they have strong "
                f"geographic or capacity advantages."
            )
        if not parts:
            parts.append("- Site provenance metadata is not available.")
        return "\n".join(parts)

    def _build_sites_section(self, ctgov_sites: list) -> str:
        """Format ClinicalTrials.gov sites into a structured prompt section."""
        if not ctgov_sites:
            return ""

        lines = [f"CANDIDATE SITES FROM PRIOR STUDIES (ClinicalTrials.gov — {len(ctgov_sites)} sites):"]
        for i, site in enumerate(ctgov_sites[:20], 1):
            facility = site.get("facility", "Unknown Facility")
            city = site.get("city", "")
            state = site.get("state", "")
            country = site.get("country", "")
            status = site.get("status", "")
            match_type = site.get("match_type", "unknown")
            source_study = site.get("source_study", "")
            source_nct = site.get("source_nct_id", "")
            location = ", ".join(filter(None, [city, state, country]))

            contacts = site.get("contacts", [])
            contact_str = ""
            if contacts:
                primary = contacts[0]
                contact_name = primary.get("name", "")
                contact_role = primary.get("role", "")
                if contact_name:
                    contact_str = f" | Contact: {contact_name} ({contact_role})"

            provenance_tag = {
                "same_drug": "SAME-DRUG",
                "same_indication": "SAME-INDICATION",
                "broad_match": "BROAD-MATCH",
            }.get(match_type, "UNKNOWN")

            source_tag = f" (from {source_nct})" if source_nct else ""

            lines.append(
                f"  {i}. [{provenance_tag}] {facility} — {location}"
                f"{f' [Status: {status}]' if status else ''}"
                f"{contact_str}{source_tag}"
            )

        return "\n".join(lines)

    async def _parse_reasoning(self, raw_response: str, context: dict) -> dict:
        parse_prompt = f"Parse site recommendations into clean JSON:\n{raw_response[:3000]}"
        if context.get("_has_feedback"):
            parse_prompt += (
                "\n\nPreserve ALL fields including non-standard ones added to address user feedback."
            )
        return await llm_generate_json(parse_prompt)

    def _apply_rules(self, reasoning: dict, context: dict) -> float:
        structured = reasoning.get("structured", {})
        sites = structured.get("recommended_sites", [])
        if not sites:
            if structured.get("site_criteria"):
                return 0.5
            return 0.4
        return min(1.0, 0.5 + len(sites) * 0.05)

    async def _execute(self, reasoning: dict, context: dict) -> dict:
        structured = reasoning.get("structured", {})
        sites = structured.get("recommended_sites", [])

        payload = context.get("observation", {}).get("payload", {})
        ctgov_sites = payload.get("ctgov_sites", [])
        has_real_data = bool(ctgov_sites)

        same_drug_count = sum(1 for s in ctgov_sites if s.get("match_type") == "same_drug")
        same_indication_count = sum(1 for s in ctgov_sites if s.get("match_type") == "same_indication")

        provenance_summary = {
            "total_source_sites": len(ctgov_sites),
            "same_drug_sites": same_drug_count,
            "same_indication_sites": same_indication_count,
            "broad_match_sites": len(ctgov_sites) - same_drug_count - same_indication_count,
            "note": (
                "These sites are from PRIOR studies on ClinicalTrials.gov, not pre-assigned "
                "to this trial. They are recommended based on historical experience."
            ),
        }

        known_keys = {
            "recommended_sites",
            "total_sites_evaluated",
            "geographic_coverage",
            "site_criteria",
            "selection_rationale",
            "confidence",
        }

        if not sites and not structured.get("site_criteria"):
            result = {
                "sites": [],
                "total_evaluated": 0,
                "status": "awaiting_data",
                "message": (
                    "No prior studies found on ClinicalTrials.gov for this drug/indication. "
                    "This is expected for novel investigational compounds. "
                    "Site recommendations require registered study sites or CTMS integration."
                ),
                "data_source": "protocol_analysis",
                "provenance": provenance_summary,
                "selection_rationale": structured.get("selection_rationale", ""),
            }
            for key, value in structured.items():
                if key not in known_keys and key not in result:
                    result[key] = value
            return result

        if not sites and structured.get("site_criteria"):
            result = {
                "sites": [],
                "total_evaluated": 0,
                "site_criteria": structured["site_criteria"],
                "status": "criteria_only",
                "message": (
                    "No prior study sites available. This is typical for novel compounds. "
                    "Site selection criteria provided for manual feasibility assessment."
                ),
                "data_source": "protocol_analysis",
                "provenance": provenance_summary,
                "selection_rationale": structured.get("selection_rationale", ""),
            }
            for key, value in structured.items():
                if key not in known_keys and key not in result:
                    result[key] = value
            return result

        result = {
            "sites": sites,
            "total_evaluated": structured.get("total_sites_evaluated", len(ctgov_sites)),
            "geographic_coverage": structured.get("geographic_coverage", ""),
            "status": "sites_ranked",
            "data_source": "clinicaltrials_gov" if has_real_data else "llm_analysis",
            "provenance": provenance_summary,
            "selection_rationale": structured.get("selection_rationale", ""),
        }
        for key, value in structured.items():
            if key not in known_keys and key not in result:
                result[key] = value
        return result
