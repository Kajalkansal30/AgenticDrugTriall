"""
AgenticDrugTrial — Fully Agentic Clinical Trial Platform
FastAPI entry point with event-driven multi-agent orchestration.
"""

import asyncio
import logging
import os
from logging.handlers import RotatingFileHandler
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.config import PORT
from backend.db_models import Base, engine
from backend.event_bus import EventBus
from backend.agents.orchestrator import Orchestrator
from backend.agents.fda_extractor import FDAExtractorAgent
from backend.agents.insilico_agent import InSilicoAgent
from backend.agents.recruitment_agent import RecruitmentAgent
from backend.routers import (
    events_router,
    agents_router,
    gates_router,
    stream_router,
    trials_router,
    safety_router,
    audit_router,
    chat_router,
)
from backend.routers import fda_router, insilico_router, recruitment_router, monitoring_router

LOG_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "logs")
os.makedirs(LOG_DIR, exist_ok=True)

LOG_FORMAT = "%(asctime)s [%(name)s] %(levelname)s: %(message)s"
logging.basicConfig(level=logging.INFO, format=LOG_FORMAT)

_file_handler = RotatingFileHandler(
    os.path.join(LOG_DIR, "agentictrial.log"),
    maxBytes=10 * 1024 * 1024,  # 10 MB
    backupCount=5,
    encoding="utf-8",
)
_file_handler.setFormatter(logging.Formatter(LOG_FORMAT))
_file_handler.setLevel(logging.INFO)
logging.getLogger().addHandler(_file_handler)

logger = logging.getLogger("main")

orchestrator = Orchestrator()

orchestrator.register_agent("fda_extractor", FDAExtractorAgent())
orchestrator.register_agent("insilico_agent", InSilicoAgent())
orchestrator.register_agent("recruitment_agent", RecruitmentAgent())


def _warmup_nlp():
    """Pre-load SciSpaCy + UMLS linker in a background thread."""
    import threading

    def _load():
        try:
            from backend.utils.nlp_utils import get_nlp
            logger.info("[WARMUP] Loading en_core_sci_lg + UMLS linker...")
            get_nlp("en_core_sci_lg", load_linker=True)
            logger.info("[WARMUP] UMLS NLP pipeline ready")
        except Exception as e:
            logger.warning(f"[WARMUP] UMLS warmup failed (agents will lazy-load): {e}")

    threading.Thread(target=_load, daemon=True).start()


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("=== AgenticDrugTrial Platform Starting ===")

    Base.metadata.create_all(bind=engine)
    logger.info("Database tables created")

    try:
        with engine.connect() as conn:
            from sqlalchemy import text, inspect
            inspector = inspect(engine)
            cols = {c["name"] for c in inspector.get_columns("agentic_trials")}
            if "fda_1571" not in cols:
                conn.execute(text("ALTER TABLE agentic_trials ADD COLUMN fda_1571 JSON"))
                logger.info("Added fda_1571 column to agentic_trials")
            if "fda_1572" not in cols:
                conn.execute(text("ALTER TABLE agentic_trials ADD COLUMN fda_1572 JSON"))
                logger.info("Added fda_1572 column to agentic_trials")
            if "created_by" not in cols:
                conn.execute(text("ALTER TABLE agentic_trials ADD COLUMN created_by VARCHAR(100)"))
                logger.info("Added created_by column to agentic_trials")
            if "pipeline_state" not in cols:
                conn.execute(text("ALTER TABLE agentic_trials ADD COLUMN pipeline_state JSON"))
                logger.info("Added pipeline_state column to agentic_trials")
            conn.commit()
    except Exception as e:
        logger.warning(f"Column migration check: {e}")

    _warmup_nlp()

    orchestrator.register_sse_callback(stream_router.broadcast_sse)
    agents_router.set_orchestrator(orchestrator)

    await orchestrator.start()
    logger.info("Orchestrator and continuous agents started")

    yield

    await orchestrator.stop()
    await EventBus.close()
    logger.info("=== AgenticDrugTrial Platform Stopped ===")


app = FastAPI(
    title="AgenticDrugTrial Platform",
    description="Fully agentic, event-driven clinical drug trial management system",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(events_router.router)
app.include_router(agents_router.router)
app.include_router(gates_router.router)
app.include_router(stream_router.router)
app.include_router(trials_router.router)
app.include_router(safety_router.router)
app.include_router(audit_router.router)
app.include_router(chat_router.router)
app.include_router(fda_router.router)
app.include_router(insilico_router.router)
app.include_router(recruitment_router.router)
app.include_router(monitoring_router.router)


@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "service": "agentictrial-backend",
        "version": "2.0.0",
        "agents": len(orchestrator.agents),
        "agents_list": list(orchestrator.agents.keys()),
    }


@app.get("/")
async def root():
    return {
        "name": "AgenticDrugTrial Platform",
        "version": "2.0.0",
        "description": "Fully agentic clinical trial management with 15 autonomous AI agents",
        "endpoints": {
            "health": "/health",
            "agents": "/api/agents/status",
            "events": "/api/events/recent",
            "gates": "/api/gates/pending",
            "trials": "/api/trials",
            "fda": "/api/fda/documents",
            "insilico": "/api/insilico/results/{trial_id}",
            "recruitment": "/api/recruitment/results/{trial_id}",
            "monitoring": "/api/monitoring/overview",
            "stream": "/api/stream/agents",
            "audit": "/api/audit/logs",
        },
    }
