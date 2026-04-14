"""
InSilicoAgent — Wraps DDI, toxicity, PK/PD, molecular target analysis
as a single BaseAgent. Triggered by PROTOCOL_ANALYZED.

Uses SciSpaCy + UMLS EntityLinker for ontology-backed molecular target
identification, then feeds verified entities into LLM reasoning.

Real-world drug interaction and AE frequency data is fetched from OpenFDA
labels and FAERS to ground the LLM analysis in actual FDA data.
"""

import logging
import json
import re
from typing import Optional

from backend.agents.base_agent import BaseAgent
from backend.event_bus import EventType, AgenticEvent
from backend.utils.llm_client import llm_generate, llm_generate_json
from backend.utils.bio_nlp import (
    extract_bio_entities,
    classify_entities,
    entities_to_prompt_section,
    _serialize,
    TARGET_TUIS,
    CHEMICAL_TUIS,
    DISEASE_TUIS,
)

logger = logging.getLogger("insilico_agent")


class InSilicoAgent(BaseAgent):
    name = "insilico_agent"
    affects_patients = True
    description = "Runs in-silico analysis: DDI checks, toxicity prediction, PK/PD simulation, molecular targets"
    output_event_type = EventType.INSILICO_COMPLETE

    def __init__(self):
        super().__init__()
        self._openfda_data: dict = {}

    def _get_system_prompt(self) -> str:
        return """You are a computational pharmacology expert. Given a drug name and indication,
perform in-silico analysis including:
1. Drug-drug interaction (DDI) risk assessment
2. Toxicity prediction based on molecular properties
3. PK/PD simulation estimates
4. Molecular target identification
Be evidence-based. Use the REAL-WORLD FDA DATA provided (drug interactions from labels,
adverse event frequencies from FAERS) as primary evidence. Cite specific mechanisms."""

    async def retrieve_context(self, observation: dict) -> dict:
        """Override to fetch real OpenFDA drug interaction data before reasoning."""
        context = await super().retrieve_context(observation)

        payload = observation.get("payload", {})
        fda_out = payload.get("fda_extractor_output", {})
        fda_1571 = {}
        if fda_out:
            r1 = fda_out.get("result", fda_out)
            fda_1571 = r1.get("fda_1571", {})
            if not fda_1571 and isinstance(r1, dict):
                r2 = r1.get("result", {})
                if isinstance(r2, dict):
                    fda_1571 = r2.get("fda_1571", r2)

        drug_name = fda_1571.get("drug_name") or payload.get("drug_name", "")
        if drug_name and drug_name != "Unknown":
            try:
                from backend.integrations.openfda.client import fetch_drug_interactions
                self._openfda_data = await fetch_drug_interactions(drug_name)
                logger.info(
                    f"[INSILICO] OpenFDA data fetched for '{drug_name}': "
                    f"label_found={self._openfda_data.get('label_found')}, "
                    f"{len(self._openfda_data.get('ae_frequency', []))} AE frequencies, "
                    f"{len(self._openfda_data.get('class_drugs', []))} class drugs"
                )
            except Exception as e:
                logger.warning(f"[INSILICO] OpenFDA fetch failed for '{drug_name}': {e}")
                self._openfda_data = {}

        return context

    def _build_reasoning_prompt(self, context: dict) -> str:
        payload = context.get("observation", {}).get("payload", {})
        fda_out = payload.get("fda_extractor_output", {})
        fda_1571 = {}
        if fda_out:
            r1 = fda_out.get("result", fda_out)
            fda_1571 = r1.get("fda_1571", {})
            if not fda_1571 and isinstance(r1, dict):
                r2 = r1.get("result", {})
                if isinstance(r2, dict):
                    fda_1571 = r2.get("fda_1571", r2)

        drug_name = fda_1571.get("drug_name") or payload.get("drug_name", "Unknown")
        indication = fda_1571.get("indication") or payload.get("indication", "Unknown")
        protocol_text = payload.get("protocol_text", "")[:3000]
        if not protocol_text:
            pdf_path = payload.get("pdf_path", "")
            if pdf_path:
                import os
                if os.path.exists(pdf_path):
                    try:
                        import pdfplumber
                        with pdfplumber.open(pdf_path) as pdf:
                            protocol_text = "\n".join(p.extract_text() or "" for p in pdf.pages)[:3000]
                    except Exception:
                        pass
        feedback = payload.get("_feedback", {})

        # --- UMLS NER: extract verified molecular entities from protocol ---
        umls_section = ""
        try:
            ner_text = f"{drug_name}. {indication}. {protocol_text[:3000]}"
            all_entities = extract_bio_entities(ner_text, max_chars=4000)
            classified = classify_entities(all_entities)
            self._umls_entities = all_entities

            parts = []
            if classified["targets"]:
                parts.append(entities_to_prompt_section(classified["targets"], "MOLECULAR TARGETS (UMLS-verified)"))
            if classified["chemicals"]:
                parts.append(entities_to_prompt_section(classified["chemicals"], "CHEMICALS / DRUGS (UMLS-verified)"))
            if classified["diseases"]:
                parts.append(entities_to_prompt_section(classified["diseases"], "DISEASES / CONDITIONS (UMLS-verified)"))
            if parts:
                umls_section = "\n".join(parts)
                logger.info(f"[INSILICO] UMLS NER: {len(classified['targets'])} targets, "
                            f"{len(classified['chemicals'])} chemicals, {len(classified['diseases'])} diseases")
        except Exception as e:
            logger.warning(f"[INSILICO] UMLS NER failed (falling back to LLM-only): {e}")
            self._umls_entities = []

        # --- Real-world FDA data section ---
        fda_data_section = self._build_fda_data_section()

        prompt = f"""Perform comprehensive in-silico analysis for this clinical trial drug.

DRUG: {drug_name}
INDICATION: {indication}
PROTOCOL EXCERPT: {protocol_text[:2000]}
{umls_section}
{fda_data_section}

IMPORTANT: Base your DDI analysis and safety signals on the REAL-WORLD FDA DATA above.
Use UMLS-verified entities as ground truth for molecular targets and drug identities.

Return JSON with:
{{
  "drug_name": "{drug_name}",
  "ddi_analysis": {{
    "risk_level": "low/moderate/high",
    "interactions": [{{"drug_pair": ["drug1", "drug2"], "mechanism": "...", "risk": "...", "source": "FDA label/FAERS/UMLS"}}],
    "prohibited_combinations": ["..."],
    "fda_label_based": true
  }},
  "toxicity_profile": {{
    "overall_risk": "low/moderate/high",
    "risk_score": 0.0-1.0,
    "risk_factors": ["..."],
    "lipinski_violations": 0
  }},
  "pkpd_estimates": {{
    "half_life_hours": 0,
    "bioavailability": "...",
    "route": "oral/iv/sc",
    "dosing_recommendation": "..."
  }},
  "molecular_targets": [
    {{"target": "...", "mechanism": "...", "confidence": "high/medium/low", "umls_cui": "...", "semantic_type": "..."}}
  ],
  "safety_signals": ["..."],
  "real_world_ae_profile": [{{"reaction": "...", "frequency_rank": 1, "faers_report_count": 0}}],
  "pharmacological_class": ["..."],
  "overall_risk": "low/moderate/high",
  "confidence": 0.0-1.0
}}"""

        if feedback:
            issues = feedback.get("issues", [])
            prompt += f"\n\nFEEDBACK FROM REVIEWER: {json.dumps(issues)}\nAddress these concerns."

        return prompt

    def _build_fda_data_section(self) -> str:
        """Build the real-world FDA data section from OpenFDA results."""
        if not self._openfda_data or not self._openfda_data.get("label_found"):
            if self._openfda_data.get("ae_frequency"):
                ae_lines = []
                for ae in self._openfda_data["ae_frequency"][:15]:
                    ae_lines.append(f"  - {ae['reaction']}: {ae['count']} FAERS reports")
                ae_section = "\n".join(ae_lines)
                class_drugs = self._openfda_data.get("class_drugs", [])
                class_note = f" (data from class drugs: {', '.join(class_drugs)})" if class_drugs else ""
                return f"""
REAL-WORLD FDA SAFETY DATA (from OpenFDA FAERS){class_note}:
Top adverse events by frequency:
{ae_section}
"""
            return "\nNOTE: No FDA label or FAERS data found for this drug. This may be an investigational compound. Base analysis on UMLS entities and protocol data.\n"

        parts = ["", "REAL-WORLD FDA DATA (from OpenFDA):"]

        pharm_classes = self._openfda_data.get("pharm_classes", [])
        if pharm_classes:
            parts.append(f"Pharmacological class: {', '.join(pharm_classes)}")

        class_drugs = self._openfda_data.get("class_drugs", [])
        if class_drugs:
            parts.append(f"Related drugs in same class: {', '.join(class_drugs)}")

        interactions = self._openfda_data.get("interactions_text", "")
        if interactions:
            parts.append(f"\nDRUG INTERACTIONS (from FDA-approved label):\n{interactions[:2000]}")

        warnings = self._openfda_data.get("warnings_text", "")
        if warnings:
            parts.append(f"\nWARNINGS (from FDA-approved label):\n{warnings[:1500]}")

        ae_freq = self._openfda_data.get("ae_frequency", [])
        if ae_freq:
            ae_lines = [f"  - {ae['reaction']}: {ae['count']} FAERS reports" for ae in ae_freq[:15]]
            parts.append(f"\nADVERSE EVENT FREQUENCY (from OpenFDA FAERS, ranked by report count):")
            parts.extend(ae_lines)

        return "\n".join(parts) + "\n"

    async def _parse_reasoning(self, raw_response: str, context: dict) -> dict:
        try:
            parse_prompt = f"Parse in-silico analysis into structured JSON:\n{raw_response[:4000]}"
            if context.get("_has_feedback"):
                parse_prompt += (
                    "\n\nPreserve ALL fields including non-standard ones added to address user feedback."
                )
            result = await llm_generate_json(
                parse_prompt,
                system_prompt="Return valid JSON with ddi_analysis, toxicity_profile, pkpd_estimates, molecular_targets.",
            )
            return result if isinstance(result, dict) else {"analysis": raw_response}
        except Exception:
            return {"analysis": raw_response}

    def _apply_rules(self, reasoning: dict, context: dict) -> Optional[float]:
        structured = reasoning.get("structured", {})
        risk = structured.get("overall_risk") or structured.get("toxicity_profile", {}).get("overall_risk", "moderate")
        risk_scores = {"low": 0.9, "moderate": 0.7, "high": 0.4}
        return risk_scores.get(risk.lower() if isinstance(risk, str) else "moderate", 0.6)

    async def _execute(self, reasoning: dict, context: dict) -> dict:
        structured = reasoning.get("structured", {})

        umls_entities = _serialize(getattr(self, "_umls_entities", []))
        classified = classify_entities(getattr(self, "_umls_entities", []))

        payload = context.get("observation", {}).get("payload", {})
        fda_out = payload.get("fda_extractor_output", {})
        fda_1571 = {}
        if fda_out:
            r1 = fda_out.get("result", fda_out)
            fda_1571 = r1.get("fda_1571", {})
            if not fda_1571 and isinstance(r1, dict):
                r2 = r1.get("result", {})
                if isinstance(r2, dict):
                    fda_1571 = r2.get("fda_1571", r2)
        fallback_drug = fda_1571.get("drug_name") or payload.get("drug_name", "Unknown")
        drug_name = structured.get("drug_name") or fallback_drug

        result = {
            "drug_name": drug_name,
            "ddi_analysis": structured.get("ddi_analysis", {}),
            "toxicity_profile": structured.get("toxicity_profile", {}),
            "pkpd_estimates": structured.get("pkpd_estimates", {}),
            "molecular_targets": structured.get("molecular_targets", []),
            "safety_signals": structured.get("safety_signals", []),
            "overall_risk": structured.get("overall_risk") or structured.get("toxicity_profile", {}).get("overall_risk", "unknown"),
            "umls_entities": {
                "targets": _serialize(classified.get("targets", [])),
                "chemicals": _serialize(classified.get("chemicals", [])),
                "diseases": _serialize(classified.get("diseases", [])),
                "total": len(umls_entities),
            },
            "status": "insilico_complete",
        }

        if self._openfda_data:
            result["openfda_data"] = {
                "label_found": self._openfda_data.get("label_found", False),
                "pharm_classes": self._openfda_data.get("pharm_classes", []),
                "class_drugs": self._openfda_data.get("class_drugs", []),
                "ae_frequency_top10": self._openfda_data.get("ae_frequency", [])[:10],
                "data_source": "openfda_labels_and_faers",
            }

        known_keys = {
            "drug_name",
            "ddi_analysis",
            "toxicity_profile",
            "pkpd_estimates",
            "molecular_targets",
            "safety_signals",
            "real_world_ae_profile",
            "pharmacological_class",
            "overall_risk",
            "confidence",
        }
        for key, value in structured.items():
            if key not in known_keys and key not in result:
                result[key] = value

        return result
