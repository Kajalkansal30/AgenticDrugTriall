import os

DATABASE_URL = os.getenv("DATABASE_URL", "")
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL environment variable is required. Set it in .env or your environment.")
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6385/0")
QDRANT_URL = os.getenv("QDRANT_URL", "http://localhost:6340")
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:14b")
OLLAMA_EMBED_MODEL = os.getenv("OLLAMA_EMBED_MODEL", "nomic-embed-text")
NEO4J_URI = os.getenv("NEO4J_URI", "bolt://localhost:7690")
NEO4J_USER = os.getenv("NEO4J_USER", "neo4j")
NEO4J_PASSWORD = os.getenv("NEO4J_PASSWORD", "")
PORT = int(os.getenv("PORT", "8301"))

STREAM_KEY = "agentictrial:events"
CONSUMER_GROUP = "orchestrator_group"

CONFIDENCE_AUTO_EXECUTE = 0.95
CONFIDENCE_RECOMMEND = 0.75
CONFIDENCE_DEFER = 0.50

SAFETY_MONITOR_INTERVAL = 60
DATA_QUALITY_INTERVAL = 30

# ── External Data Source Configuration ──
# "mixed" = real APIs + synthetic fallback | "synthetic" = synthetic only
DATA_SOURCE_MODE = os.getenv("DATA_SOURCE_MODE", "mixed")
OPENFDA_BASE_URL = "https://api.fda.gov"
OPENFDA_API_KEY = os.getenv("OPENFDA_API_KEY", "")  # optional, for higher rate limits
FHIR_BASE_URL = os.getenv("FHIR_BASE_URL", "https://hapi.fhir.org/baseR4")
FHIR_AUTH_TOKEN = os.getenv("FHIR_AUTH_TOKEN", "")
CLINICALTRIALS_GOV_BASE_URL = "https://clinicaltrials.gov/api/v2"
