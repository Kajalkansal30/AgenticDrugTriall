"""
RegulatoryAgent — Prepopulates submission packages, tracks regulatory checklists,
drafts protocol amendments, and compiles CSR sections.
Also reviews fda_extractor, protocol_designer, and tmf_agent outputs for regulatory completeness.
"""

from typing import Optional

from backend.agents.base_agent import BaseAgent
from backend.agents.feedback import AgentFeedback, FeedbackType, Severity
from backend.event_bus import EventType


class RegulatoryAgent(BaseAgent):
    name = "regulatory_agent"
    description = "Regulatory submission preparation and compliance tracking"
    regulatory_output = True
    output_event_type = EventType.REGULATORY_PREPARED

    def _get_system_prompt(self) -> str:
        return (
            "You are a regulatory affairs specialist for US FDA-regulated clinical trials. "
            "You prepare IND submissions, protocol amendments, safety reports (IND Safety Reports), "
            "and NDA/BLA components. You track compliance with 21 CFR 312, ICH-GCP E6(R2), "
            "and ensure all submission artifacts are complete. Never auto-submit — always "
            "require human sign-off."
        )

    def _build_reasoning_prompt(self, context: dict) -> str:
        payload = context.get("observation", {}).get("payload", {})

        fda_out = payload.get("fda_extractor_output", {})
        fda_1571 = fda_out.get("result", fda_out).get("fda_1571", {}) if fda_out else {}
        proto_out = payload.get("protocol_designer_output", {})
        proto_result = proto_out.get("result", proto_out) if proto_out else {}

        trial_context = ""
        if fda_1571:
            trial_context = (
                f"\nTRIAL:\n- Drug: {fda_1571.get('drug_name', 'N/A')}"
                f"\n- Indication: {fda_1571.get('indication', 'N/A')}"
                f"\n- Phase: {fda_1571.get('study_phase', 'N/A')}"
                f"\n- Sponsor: {fda_1571.get('sponsor_name', 'N/A')}"
                f"\n- Protocol #: {fda_1571.get('protocol_number', 'N/A')}\n"
            )
        if proto_result:
            trial_context += f"- Primary endpoints: {proto_result.get('primary_endpoints', 'N/A')}\n"
            trial_context += f"- Sample size: {proto_result.get('sample_size', 'N/A')}\n"

        safety_out = payload.get("safety_monitor_output", {})
        safety_result = safety_out.get("result", safety_out) if safety_out else {}
        if safety_result:
            signals = safety_result.get("signals", [])
            saes = [s for s in signals if s.get("is_sae")]
            trial_context += f"- Safety signals: {len(signals)}, SAEs: {len(saes)}\n"

        filled_pdfs = fda_out.get("result", fda_out).get("filled_pdfs", {}) if fda_out else {}
        if filled_pdfs:
            trial_context += f"- FDA Forms prepared: {list(filled_pdfs.keys())}\n"

        interim = payload.get("interim_data", {})
        if interim:
            trial_context += f"- Enrollment: {interim.get('enrollment', {}).get('enrolled', 'N/A')}/{interim.get('enrollment', {}).get('target', 'N/A')}\n"

        return f"""Prepare regulatory submission components.
{trial_context}
SAFETY DATA:
{str(payload.get('safety_data', {}).get('adverse_events', []))[:1500]}

INTERIM DATA:
{str(interim)[:500]}

Return JSON:
{{
  "submission_package": {{
    "type": "IND|amendment|safety_report|annual_report",
    "sections_prepared": ["..."],
    "checklist": [{{"item": "...", "status": "complete|pending|na"}}],
    "missing_items": ["..."],
    "regulatory_references": ["21 CFR 312.xx", "..."]
  }},
  "compliance_status": "ready|needs_review|incomplete",
  "confidence": 0.0-1.0
}}"""

    _REG_SCHEMA = (
        '{"submission_package": {"type": "IND|amendment|safety_report|annual_report", '
        '"sections_prepared": ["..."], '
        '"checklist": [{"item": "...", "status": "complete|pending|na"}], '
        '"missing_items": ["..."], '
        '"regulatory_references": ["21 CFR 312.xx"]}, '
        '"compliance_status": "ready|needs_review|incomplete", "confidence": 0.9}'
    )

    async def _parse_reasoning(self, raw_response: str, context: dict) -> dict:
        return await self._flexible_json_parse(raw_response, context, self._REG_SCHEMA)

    async def _execute(self, reasoning: dict, context: dict) -> dict:
        structured = reasoning.get("structured", {})
        package = structured.get("submission_package", {})
        payload = context.get("observation", {}).get("payload", {})

        if not package or not package.get("sections_prepared"):
            fda_out = payload.get("fda_extractor_output", {})
            fda_1571 = {}
            if fda_out:
                r1 = fda_out.get("result", fda_out)
                fda_1571 = r1.get("fda_1571", {})
                if not fda_1571 and isinstance(r1, dict):
                    r2 = r1.get("result", {})
                    fda_1571 = r2.get("fda_1571", r2) if isinstance(r2, dict) else {}

            proto_out = payload.get("protocol_designer_output", {})
            proto_result = proto_out.get("result", proto_out) if proto_out else {}

            safety_data = payload.get("safety_data", {})
            interim = payload.get("interim_data", {})
            aes = safety_data.get("adverse_events", [])
            saes = [a for a in aes if a.get("is_sae")]

            has_fda_forms = bool(fda_1571.get("drug_name"))
            has_protocol = bool(proto_result.get("screening_criteria") or proto_result.get("inclusion_criteria"))
            has_safety = len(aes) > 0
            has_interim = bool(interim)

            checklist = [
                {"item": "FDA Form 1571 (IND Application)", "status": "complete" if has_fda_forms else "pending"},
                {"item": "FDA Form 1572 (Investigator Statement)", "status": "complete" if has_fda_forms else "pending"},
                {"item": "Protocol Document", "status": "complete" if has_protocol else "pending"},
                {"item": "Investigator's Brochure", "status": "pending"},
                {"item": "Clinical Protocol with Amendments", "status": "complete" if has_protocol else "pending"},
                {"item": "Informed Consent Form (ICF)", "status": "pending"},
                {"item": "IRB/IEC Approval Documentation", "status": "pending"},
                {"item": "GMP Certificates for Study Drug", "status": "pending"},
                {"item": "Chemistry, Manufacturing, and Controls (CMC)", "status": "pending"},
                {"item": "Nonclinical Study Reports", "status": "na"},
                {"item": "Previous Human Experience Summary", "status": "pending"},
                {"item": "Statistical Analysis Plan (SAP)", "status": "pending"},
            ]
            if has_safety and saes:
                checklist.append({"item": "IND Safety Reports (7/15-day)", "status": "complete"})
            if has_interim:
                checklist.append({"item": "Annual Report (21 CFR 312.33)", "status": "pending"})

            complete = sum(1 for c in checklist if c["status"] == "complete")
            total = sum(1 for c in checklist if c["status"] != "na")
            missing = [c["item"] for c in checklist if c["status"] == "pending"]

            sections = []
            if has_fda_forms:
                sections.extend(["FDA Form 1571", "FDA Form 1572", "Cover Letter"])
            if has_protocol:
                sections.extend(["Clinical Protocol", "Eligibility Criteria Summary"])
            if has_safety:
                sections.append(f"Safety Summary ({len(aes)} AEs, {len(saes)} SAEs)")
            if has_interim:
                sections.append("Enrollment Progress Report")

            package = {
                "type": "IND" if not has_interim else "annual_report",
                "sections_prepared": sections or ["Awaiting data for section preparation"],
                "checklist": checklist,
                "missing_items": missing[:10],
                "completeness": f"{complete}/{total} ({complete/total*100:.0f}%)" if total > 0 else "0/0",
                "regulatory_references": [
                    "21 CFR 312.23 (IND Content and Format)",
                    "21 CFR 312.32 (IND Safety Reporting)",
                    "21 CFR 312.33 (Annual Reports)",
                    "ICH E6(R2) (Good Clinical Practice)",
                    "ICH E2A (Clinical Safety Data Management)",
                ],
            }

        compliance = structured.get("compliance_status", "needs_review")
        if package.get("checklist"):
            pending_count = sum(1 for c in package["checklist"] if c["status"] == "pending")
            if pending_count == 0:
                compliance = "ready"
            elif pending_count <= 3:
                compliance = "needs_review"
            else:
                compliance = "incomplete"

        return {
            "submission_package": package,
            "compliance_status": compliance,
            "status": "regulatory_prepared",
        }

    async def review_output(self, agent_name: str, output: dict, context: dict) -> Optional[AgentFeedback]:
        """Review fda_extractor, protocol_designer, and tmf_agent for regulatory completeness."""
        trial_id = context.get("trial_id", "")

        if agent_name == "fda_extractor":
            result = output.get("result", {})
            fda_result = result.get("result", result)
            fda_1571 = fda_result.get("fda_1571", fda_result)
            required_fields = ["drug_name", "indication", "study_phase", "sponsor_name"]
            missing = [f for f in required_fields if not fda_1571.get(f)]
            if missing:
                return AgentFeedback(
                    from_agent=self.name,
                    to_agent=agent_name,
                    trial_id=trial_id,
                    feedback_type=FeedbackType.MISSING_DATA,
                    issues=[f"FDA 1571 missing required field(s): {', '.join(missing)}"],
                    suggested_fix="Re-extract from protocol PDF with focus on missing regulatory fields",
                    severity=Severity.HIGH,
                )

        if agent_name == "protocol_designer":
            result = output.get("result", {})
            proto = result.get("result", result)
            proto_data = proto.get("protocol_data", proto)
            issues = []

            if not proto_data.get("primary_endpoints"):
                issues.append("Missing primary endpoints — required for regulatory submission")

            incl = proto_data.get("inclusion_criteria", [])
            excl = proto_data.get("exclusion_criteria", [])
            screening = proto_data.get("screening_criteria", [])
            total_criteria = len(incl) + len(excl) + len(screening)

            if not excl:
                issues.append("No exclusion criteria extracted — regulatory protocols require explicit exclusion criteria")
            if not incl and not screening:
                issues.append("No inclusion or screening criteria extracted — cannot assess patient eligibility")

            if total_criteria > 0 and total_criteria == len(incl) and len(incl) > 20:
                issues.append(
                    f"All {len(incl)} criteria classified as inclusion with 0 exclusion — "
                    "likely misclassified; protocols always have exclusion criteria"
                )

            all_criteria_text = " ".join(incl + excl + screening)
            import re as _re
            has_lab_values = bool(_re.search(
                r'(?:WBC|platelet|bilirubin|ALT|AST|creatinine|ULN|mm3|µmol|mmol)',
                all_criteria_text, _re.IGNORECASE
            ))
            has_numeric_ranges = bool(_re.search(
                r'[<>≤≥±]\s*\d|\d+\s*[-–]\s*\d+',
                all_criteria_text
            ))
            if total_criteria > 5 and not has_lab_values and not has_numeric_ranges:
                issues.append(
                    "Criteria lack lab value ranges or numeric thresholds — "
                    "most protocols specify lab safety ranges in exclusion criteria"
                )

            if issues:
                return AgentFeedback(
                    from_agent=self.name,
                    to_agent=agent_name,
                    trial_id=trial_id,
                    feedback_type=FeedbackType.COMPLIANCE_ISSUE,
                    issues=issues,
                    suggested_fix=(
                        "Re-analyze protocol PDF — extract ALL criteria VERBATIM "
                        "including lab value ranges, EKG parameters, contraindications"
                    ),
                    severity=Severity.HIGH,
                )

        if agent_name == "tmf_agent":
            result = output.get("result", {})
            tmf_result = result.get("result", result)
            completeness = tmf_result.get("completeness", tmf_result.get("tmf_completeness", 0))
            if isinstance(completeness, (int, float)) and completeness < 0.3:
                return AgentFeedback(
                    from_agent=self.name,
                    to_agent=agent_name,
                    trial_id=trial_id,
                    feedback_type=FeedbackType.QUALITY_LOW,
                    issues=[f"TMF completeness is {completeness:.0%} — below regulatory threshold"],
                    suggested_fix="Ensure all essential TMF documents are indexed",
                    severity=Severity.MEDIUM,
                )

        return None
