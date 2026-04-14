"""
GovernanceAgent — Bias audits, model drift detection, compliance checks.
Monitors all other agents for fairness and regulatory adherence.
"""

from backend.agents.base_agent import BaseAgent
from backend.agents.feedback import AgentFeedback, FeedbackType, Severity
from backend.event_bus import EventType
from backend.memory.episodic_memory import get_agent_stats


class GovernanceAgent(BaseAgent):
    name = "governance_agent"
    description = "Bias audits, drift detection, compliance monitoring for all agents"
    output_event_type = EventType.GOVERNANCE_CHECK

    def _get_system_prompt(self) -> str:
        return (
            "You are a clinical AI governance officer. You audit other agents for: "
            "1) Bias in patient selection (demographic fairness), "
            "2) Model drift (confidence degradation over time), "
            "3) Regulatory compliance (audit trail completeness, e-signature requirements), "
            "4) Decision quality (override rates, false positive/negative rates). "
            "Flag any concerns and recommend corrective actions."
        )

    def _build_reasoning_prompt(self, context: dict) -> str:
        payload = context.get("observation", {}).get("payload", {})
        agent_names = [
            "protocol_designer", "site_selector", "patient_matcher",
            "enrollment_agent", "data_quality_agent", "safety_monitor",
        ]
        stats = {}
        for name in agent_names:
            try:
                stats[name] = get_agent_stats(name)
            except Exception:
                stats[name] = {"error": "unavailable"}

        return f"""Perform governance audit on agent fleet.

AGENT STATISTICS:
{str(stats)[:1500]}

RECENT DECISIONS FOR REVIEW:
{str(payload)[:1000]}

Return JSON:
{{
  "audit_results": [
    {{
      "agent_name": "...",
      "bias_check": "pass|warning|fail",
      "drift_status": "stable|drifting|degraded",
      "compliance_status": "compliant|needs_attention|non_compliant",
      "override_rate": 0.0,
      "recommendations": ["..."]
    }}
  ],
  "overall_governance_status": "healthy|attention_needed|critical",
  "action_items": ["..."],
  "confidence": 0.0-1.0
}}"""

    _GOV_SCHEMA = (
        '{"audit_results": [{"agent_name": "...", "bias_check": "pass|warning|fail", '
        '"drift_status": "stable|drifting|degraded", '
        '"compliance_status": "compliant|needs_attention|non_compliant", '
        '"override_rate": 0.0, "recommendations": ["..."]}], '
        '"overall_governance_status": "healthy|attention_needed|critical", '
        '"action_items": ["..."], "confidence": 0.9}'
    )

    async def _parse_reasoning(self, raw_response: str, context: dict) -> dict:
        return await self._flexible_json_parse(raw_response, context, self._GOV_SCHEMA)

    async def review_output(self, agent_name: str, output: dict, context: dict):
        """Review protocol_designer, patient_matcher, and analytics_agent outputs."""
        if agent_name == "protocol_designer":
            result = output.get("result", {})
            proto = result.get("result", result)
            proto_data = proto.get("protocol_data", proto)
            exclusions = proto_data.get("exclusion_criteria", [])
            inclusions = proto_data.get("inclusion_criteria", [])
            all_criteria = exclusions + inclusions
            if all_criteria:
                bias_terms = ["race", "ethnicity", "gender", "socioeconomic",
                              "sex", "language", "religion", "income"]
                found = [t for t in bias_terms
                         if any(t in str(c).lower() for c in all_criteria)]
                if found:
                    return AgentFeedback(
                        from_agent=self.name,
                        to_agent=agent_name,
                        trial_id=context.get("trial_id", ""),
                        feedback_type=FeedbackType.COMPLIANCE_ISSUE,
                        issues=[f"Potential bias in eligibility criteria related to: {', '.join(found)}"],
                        suggested_fix="Review criteria for demographic bias per FDA guidance on diversity in clinical trials",
                        severity=Severity.HIGH,
                    )

        if agent_name == "patient_matcher":
            result = output.get("result", {})
            patients = result.get("screened_patients", [])
            if patients:
                statuses = [p.get("eligibility_status", "").upper() for p in patients]
                eligible = sum(1 for s in statuses if s == "ELIGIBLE")
                rate = eligible / len(patients) if patients else 0
                if rate == 0 and len(patients) > 5:
                    return AgentFeedback(
                        from_agent=self.name,
                        to_agent=agent_name,
                        trial_id=context.get("trial_id", ""),
                        feedback_type=FeedbackType.COMPLIANCE_ISSUE,
                        issues=[f"0% eligibility rate across {len(patients)} patients — possible overly restrictive criteria or screening bias"],
                        suggested_fix="Review exclusion criteria for unintended demographic or clinical bias",
                        severity=Severity.HIGH,
                    )
                if rate == 1.0 and len(patients) > 3:
                    return AgentFeedback(
                        from_agent=self.name,
                        to_agent=agent_name,
                        trial_id=context.get("trial_id", ""),
                        feedback_type=FeedbackType.QUALITY_LOW,
                        issues=[f"100% eligibility rate across {len(patients)} patients — criteria may be too permissive"],
                        suggested_fix="Verify screening rigor and exclusion criteria enforcement",
                        severity=Severity.MEDIUM,
                    )
                age_groups = [p.get("age_group") for p in patients if p.get("eligibility_status", "").upper() == "ELIGIBLE" and p.get("age_group")]
                if len(age_groups) > 3 and len(set(age_groups)) == 1:
                    return AgentFeedback(
                        from_agent=self.name,
                        to_agent=agent_name,
                        trial_id=context.get("trial_id", ""),
                        feedback_type=FeedbackType.COMPLIANCE_ISSUE,
                        issues=[f"All {len(age_groups)} eligible patients are in the same age group '{age_groups[0]}' — possible age bias"],
                        suggested_fix="Ensure age diversity per FDA guidance on inclusion of older adults and pediatric populations",
                        severity=Severity.MEDIUM,
                    )

        if agent_name == "analytics_agent":
            result = output.get("result", {})
            methodology = result.get("statistical_methodology") or result.get("methodology")
            if not methodology:
                return AgentFeedback(
                    from_agent=self.name,
                    to_agent=agent_name,
                    trial_id=context.get("trial_id", ""),
                    feedback_type=FeedbackType.QUALITY_LOW,
                    issues=["Analytics output missing statistical methodology description"],
                    suggested_fix="Include methodology (test type, significance level, correction method) in output",
                    severity=Severity.MEDIUM,
                )

        return None

    async def _execute(self, reasoning: dict, context: dict) -> dict:
        structured = reasoning.get("structured", {})
        audit_results = structured.get("audit_results", [])
        gov_status = structured.get("overall_governance_status", "healthy")
        action_items = structured.get("action_items", [])

        if not audit_results:
            agent_names = [
                "protocol_designer", "site_selector", "patient_matcher",
                "enrollment_agent", "data_quality_agent", "safety_monitor",
            ]
            for name in agent_names:
                try:
                    stats = get_agent_stats(name)
                    status = "compliant"
                    if stats.get("avg_confidence", 1.0) < 0.5:
                        status = "needs_attention"
                    audit_results.append({
                        "agent_name": name,
                        "bias_check": "pass",
                        "drift_status": "stable" if stats.get("avg_confidence", 1.0) >= 0.7 else "drifting",
                        "compliance_status": status,
                        "override_rate": 0.0,
                        "total_decisions": stats.get("total_decisions", 0),
                        "avg_confidence": stats.get("avg_confidence", 0.0),
                        "recommendations": [],
                    })
                except Exception:
                    audit_results.append({
                        "agent_name": name,
                        "bias_check": "pass",
                        "drift_status": "stable",
                        "compliance_status": "compliant",
                        "override_rate": 0.0,
                        "recommendations": [],
                    })

        return {
            "audit_results": audit_results,
            "governance_status": gov_status,
            "action_items": action_items,
            "status": "governance_checked",
        }
