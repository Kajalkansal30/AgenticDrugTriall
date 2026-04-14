"""
PostMarketAgent — Phase IV surveillance: FAERS signal detection,
RWD analysis, REMS tracking, periodic safety update reports.
"""

from backend.agents.base_agent import BaseAgent
from backend.event_bus import EventType


class PostMarketAgent(BaseAgent):
    name = "postmarket_agent"
    description = "Post-marketing surveillance, FAERS signal detection, REMS tracking"
    affects_patients = True
    regulatory_output = True
    output_event_type = EventType.POSTMARKET_SIGNAL

    def _get_system_prompt(self) -> str:
        return (
            "You are a pharmacovigilance specialist focused on post-marketing surveillance. "
            "You analyze FAERS data, real-world evidence, and literature for new safety signals. "
            "You track REMS commitments and prepare Periodic Safety Update Reports (PSURs). "
            "Flag any new signal that could require labeling changes."
        )

    def _build_reasoning_prompt(self, context: dict) -> str:
        payload = context.get("observation", {}).get("payload", {})
        return f"""Analyze post-marketing safety data for signals.

DATA:
{str(payload)[:2000]}

Return JSON:
{{
  "signals_detected": [
    {{
      "signal_type": "new_ae|increased_frequency|drug_interaction|population_risk",
      "description": "...",
      "data_source": "FAERS|literature|RWD|registry",
      "strength_of_evidence": "weak|moderate|strong",
      "recommended_action": "monitor|investigate|label_update|REMS_modification"
    }}
  ],
  "rems_compliance": {{"status": "compliant|action_needed", "details": "..."}},
  "psur_readiness": "ready|in_progress|not_due",
  "confidence": 0.0-1.0
}}"""

    async def _execute(self, reasoning: dict, context: dict) -> dict:
        structured = reasoning.get("structured", {})
        return {
            "signals": structured.get("signals_detected", []),
            "rems": structured.get("rems_compliance", {}),
            "status": "postmarket_analyzed",
        }
