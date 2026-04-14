"""
FHIR R4 client for EHR data integration.
Connects to any FHIR R4 server (default: HAPI public test server).
No registration or authentication required for HAPI.

Provides patient demographics, conditions, and laboratory observations
in standard FHIR R4 format for use by the patient_matcher agent.
"""

import logging
from typing import Optional

import httpx

from backend.config import FHIR_BASE_URL, FHIR_AUTH_TOKEN

logger = logging.getLogger("fhir_client")

_TIMEOUT = 30.0


class FHIRClient:
    def __init__(self, base_url: Optional[str] = None, auth_token: Optional[str] = None):
        self.base_url = (base_url or FHIR_BASE_URL).rstrip("/")
        self.headers = {"Accept": "application/fhir+json"}
        token = auth_token or FHIR_AUTH_TOKEN
        if token:
            self.headers["Authorization"] = f"Bearer {token}"

    async def get_patient(self, patient_id: str) -> Optional[dict]:
        try:
            async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
                resp = await client.get(f"{self.base_url}/Patient/{patient_id}", headers=self.headers)
                resp.raise_for_status()
                return resp.json()
        except Exception as e:
            logger.warning(f"[FHIR] Failed to get patient {patient_id}: {e}")
            return None

    async def search_patients(self, params: Optional[dict] = None, count: int = 15) -> list[dict]:
        """Search for patients. On HAPI, returns real-format test patients."""
        search_params = params or {}
        search_params["_count"] = count
        try:
            async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
                resp = await client.get(
                    f"{self.base_url}/Patient",
                    params=search_params,
                    headers=self.headers,
                )
                resp.raise_for_status()
                bundle = resp.json()
                entries = [entry.get("resource", {}) for entry in bundle.get("entry", [])]
                logger.info(f"[FHIR] Found {len(entries)} patients")
                return entries
        except Exception as e:
            logger.warning(f"[FHIR] Patient search failed: {e}")
            return []

    async def get_conditions(self, patient_id: str) -> list[dict]:
        try:
            async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
                resp = await client.get(
                    f"{self.base_url}/Condition",
                    params={"patient": patient_id, "_count": 20},
                    headers=self.headers,
                )
                resp.raise_for_status()
                bundle = resp.json()
                return [entry.get("resource", {}) for entry in bundle.get("entry", [])]
        except Exception as e:
            logger.debug(f"[FHIR] No conditions for patient {patient_id}: {e}")
            return []

    async def get_observations(self, patient_id: str, category: str = "laboratory") -> list[dict]:
        try:
            async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
                resp = await client.get(
                    f"{self.base_url}/Observation",
                    params={"patient": patient_id, "category": category, "_count": 50},
                    headers=self.headers,
                )
                resp.raise_for_status()
                bundle = resp.json()
                return [entry.get("resource", {}) for entry in bundle.get("entry", [])]
        except Exception as e:
            logger.debug(f"[FHIR] No observations for patient {patient_id}: {e}")
            return []

    async def get_vitals(self, patient_id: str) -> list[dict]:
        return await self.get_observations(patient_id, category="vital-signs")
