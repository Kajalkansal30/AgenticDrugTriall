# AgenticTrial — Pitch Presentation

## SLIDE 1: THE HOOK

**"What if setting up a clinical trial took minutes instead of months?"**

Every year, pharmaceutical companies spend **$2.6 billion** and **3-4 months** on manual paperwork before a single patient is ever treated. A hundred-page protocol document gets passed from regulatory teams to biostatisticians to safety officers to data managers — each one spending weeks on their piece. Meanwhile, patients with terminal illnesses are waiting.

**We built AgenticTrial** — a platform where you upload one PDF, and 16 autonomous AI agents do the work of an entire clinical trial operations team. In minutes. Entirely on your own servers.

---

## SLIDE 2: THE PROBLEM (Why This Matters)

Clinical trial setup is the single biggest bottleneck in getting new drugs to patients.

| Manual Task | Time Today | Why It's Painful |
|------------|-----------|-----------------|
| Reading a 100+ page protocol | 1-2 weeks | Line-by-line, across departments |
| Filling FDA Forms 1571/1572 | 1-2 weeks | 30+ fields extracted by hand |
| Drug safety literature review | 2-4 weeks | Thousands of PubMed papers |
| Patient screening (chart review) | 3-6 weeks | Every chart reviewed individually |
| Site selection | 2-3 weeks | Geographic and regulatory matching |
| Regulatory package assembly | 2-4 weeks | 21 CFR 312 compliance checks |
| **Total** | **3-4 months** | **$50K-$150K per trial in labor** |

**The human cost:** every day of delay is a day a cancer patient, a rare disease patient, or a child with an untreated condition doesn't get access to a potentially life-saving therapy.

---

## SLIDE 3: THE DEMO (What Happens When You Upload)

**Live Demo Script:**
1. User logs in, clicks "New Trial", uploads a protocol PDF
2. **Within seconds**, the FDA Extractor agent reads the PDF, identifies 30+ regulatory fields, and auto-fills official FDA Form 1571 and 1572 templates
3. The Protocol Designer extracts eligibility criteria, endpoints, visit schedules
4. The In-Silico Agent checks drug safety — toxicity predictions, drug-drug interactions, pharmacokinetic simulations
5. Real-time updates stream to the browser as each agent works
6. Patient screening shows 12 patients evaluated against extracted criteria — each with a per-criterion breakdown explaining *why* they're eligible, borderline, or ineligible
7. Safety signals are triaged by CTCAE severity with MedDRA coding
8. A tamper-proof audit trail logs every decision with cryptographic hash chains

**The entire pipeline runs end-to-end in minutes.**

---

## SLIDE 4: ARCHITECTURE OVERVIEW

```
┌──────────────────────────────────────────────────────────────┐
│                     React Frontend (Vite + MUI + Tailwind)    │
│              User Portal  |  Admin Agent OS Dashboard         │
└───────────────────────────┬──────────────────────────────────┘
                            │  REST + SSE (real-time streaming)
┌───────────────────────────▼──────────────────────────────────┐
│              Node.js API Gateway (Express + Prisma)            │
│         JWT Auth  |  Role-Based Access  |  Rate Limiting       │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│               Python Backend (FastAPI)                         │
│                                                               │
│   Orchestrator ──► Event Bus (Redis Streams) ──► 16 Agents    │
│   Policy Engine    3-Layer Memory            Audit Logger     │
│   Bio NLP (UMLS)   External APIs             Human Gates     │
└───────────────────────────┬──────────────────────────────────┘
                            │
        ┌──────────┬────────┼────────┬──────────┐
        │          │        │        │          │
   PostgreSQL   Redis    Qdrant    Neo4j     Ollama
   (trials,     (events,  (vector   (graph    (qwen2.5:14b
    decisions,   state,    RAG)      KB)       nomic-embed)
    audit)       memory)
```

**Key point for judges:** This is not a monolith. It's a proper microservices architecture with 6 infrastructure services, all containerized with Docker Compose and NVIDIA GPU passthrough.

---

## SLIDE 5: THE CODEBASE — DEEP DIVE

### Project Structure (Every File Explained)

```
AgenticDrugTrial/
├── docker-compose.yml          ← Orchestrates all 6 services
├── .env / .env.example         ← Environment configuration
│
├── backend/                    ← Python FastAPI (The Brain)
│   ├── main.py                 ← Entry point: starts orchestrator, registers agents,
│   │                              mounts 12 API routers, warms up NLP pipeline
│   ├── config.py               ← All configuration: confidence thresholds (0.95, 0.75, 0.50),
│   │                              polling intervals, model names, DB URLs
│   ├── db_models.py            ← SQLAlchemy ORM: 5 tables (trials, decisions, gates,
│   │                              events, audit trail) with proper indexes
│   ├── event_bus.py            ← Redis Streams pub/sub: 26 event types, consumer groups,
│   │                              stale message recovery, SSE broadcast
│   │
│   ├── agents/                 ← THE CORE: 16 specialized AI agents
│   │   ├── base_agent.py       ← Abstract base class: 8-step OODA lifecycle
│   │   │                          (observe → retrieve_context → reason → score_confidence
│   │   │                           → decide → act → audit → emit)
│   │   │                          Trait-based safety classification system
│   │   │                          Feedback injection for reruns
│   │   │                          SSE broadcasting for real-time updates
│   │   │
│   │   ├── orchestrator.py     ← THE AI OS: dynamic event routing, parallel dispatch,
│   │   │                          auto-phase detection from PDF, data enrichment
│   │   │                          pipeline, inter-agent feedback loops,
│   │   │                          post-pipeline review sweeps, deferred agent recovery,
│   │   │                          quality-based output comparison
│   │   │
│   │   ├── trial_state.py      ← Redis-backed trial pipeline state machine:
│   │   │                          tracks which agents are running/completed/failed,
│   │   │                          determines next agents dynamically per phase,
│   │   │                          manages rerun counts and gate resolution
│   │   │
│   │   ├── feedback.py         ← Inter-agent feedback system: FeedbackType enum
│   │   │                          (quality_low, missing_data, conflict, safety_concern,
│   │   │                           compliance_issue), Severity levels,
│   │   │                          FEEDBACK_MATRIX defining who reviews whom
│   │   │
│   │   ├── fda_extractor.py    ← Reads protocol PDFs (pdfplumber + PyMuPDF),
│   │   │                          extracts 30+ FDA form fields via LLM,
│   │   │                          fills real AcroForm PDF templates (1571 + 1572),
│   │   │                          writes filled PDFs to uploads/fda_filled/
│   │   │
│   │   ├── fda_processor.py    ← Smart PDF context builder: identifies title pages,
│   │   │                          sponsor sections, appendices; self-validates
│   │   │                          extracted fields; auto-corrects common errors
│   │   │
│   │   ├── protocol_designer.py ← Extracts screening/inclusion/exclusion criteria,
│   │   │                          primary/secondary endpoints, visit schedules,
│   │   │                          feasibility metrics from protocol text
│   │   │
│   │   ├── insilico_agent.py   ← Drug-drug interaction checks via OpenFDA,
│   │   │                          toxicity prediction, PK/PD simulation,
│   │   │                          molecular target analysis using UMLS entities
│   │   │
│   │   ├── site_selector.py    ← Queries real ClinicalTrials.gov registry data,
│   │   │                          ranks sites by geographic and therapeutic fit,
│   │   │                          returns facility details and enrollment history
│   │   │
│   │   ├── patient_matcher.py  ← THE HARDEST AGENT: screens patients in batches of 4,
│   │   │                          UMLS NER on eligibility criteria for semantic matching,
│   │   │                          multi-strategy JSON parsing (direct, regex, repair,
│   │   │                          LLM re-parse), reconciliation of missed patients,
│   │   │                          per-criterion inclusion/exclusion breakdown
│   │   │
│   │   ├── safety_monitor.py   ← CONTINUOUS LOOP (every 60s): CTCAE grading,
│   │   │                          MedDRA coding via UMLS NER on AE narratives,
│   │   │                          SAE/SUSAR classification, reviews patient_matcher
│   │   │                          output for safety violations (hard exclusions)
│   │   │
│   │   ├── enrollment_agent.py ← eConsent packet generation, visit schedule
│   │   │                          computation per 21 CFR 50, enrollment metrics
│   │   │
│   │   ├── recruitment_agent.py ← Patient-friendly summaries, outreach materials
│   │   │                          following FDA communication guidelines
│   │   │
│   │   ├── data_quality_agent.py ← CONTINUOUS LOOP (every 30s): scans eCRF entries
│   │   │                          for out-of-range values, missing data, inconsistencies,
│   │   │                          auto-generates SDV queries
│   │   │
│   │   ├── dsmb_agent.py       ← Interim analysis summaries, futility/efficacy
│   │   │                          calculations, early stopping recommendations
│   │   │
│   │   ├── regulatory_agent.py ← IND submission package assembly, regulatory
│   │   │                          checklist tracking per 21 CFR 312
│   │   │
│   │   ├── tmf_agent.py        ← Trial Master File indexing per DIA TMF Reference
│   │   │                          Model, missing essential document detection
│   │   │
│   │   ├── postmarket_agent.py ← Phase IV surveillance: FAERS signal detection,
│   │   │                          REMS tracking, PSUR preparation
│   │   │
│   │   ├── analytics_agent.py  ← TLF generation (tables/listings/figures),
│   │   │                          draft CSR sections per ICH E3, KPI dashboards
│   │   │
│   │   ├── governance_agent.py ← Meta-agent: audits other agents for bias in
│   │   │                          patient selection, model drift, regulatory compliance
│   │   │
│   │   └── deid_agent.py       ← HIPAA Safe Harbor de-identification:
│   │                              SHA-256 pseudonymization, age band generalization,
│   │                              PII regex scanning + SpaCy NER, free-text redaction,
│   │                              separate PII vault that never enters the pipeline
│   │
│   ├── decision/               ← THE POLICY BRAIN
│   │   ├── policy_engine.py    ← Safety × Confidence decision matrix:
│   │   │                          4 safety levels × 3 confidence bands = 12 cells
│   │   │                          Each maps to: auto_execute, recommend, escalate, defer
│   │   │                          Overrides: rerun>=2 → always escalate,
│   │   │                          hard exclusion → always auto-execute
│   │   │                          Role-based routing (CRA, Medical Monitor, DSMB Chair...)
│   │   │
│   │   ├── confidence_scorer.py ← 3-signal confidence fusion:
│   │   │                          LLM self-reported confidence (weight 0.5, regex extracted)
│   │   │                          + Rule-based score (weight 0.3, agent-specific heuristics)
│   │   │                          + Historical accuracy (weight 0.2, episodic memory avg)
│   │   │
│   │   └── conflict_resolver.py ← Weighted voting: agent priority × confidence,
│   │                              narrow margin (<15%) → escalate to human
│   │
│   ├── memory/                 ← THREE-LAYER MEMORY SYSTEM
│   │   ├── working_memory.py   ← Redis: per-agent per-trial ephemeral state,
│   │   │                          1-hour TTL, stores last event/confidence/action
│   │   │
│   │   ├── episodic_memory.py  ← PostgreSQL: full decision history, similarity-based
│   │   │                          recall (top 3 past episodes injected into LLM prompt),
│   │   │                          enables agents to learn from past runs
│   │   │
│   │   └── knowledge_base.py   ← Qdrant: vector embeddings for semantic retrieval (RAG),
│   │                              indexed documents queried before every reasoning step
│   │
│   ├── rag/                    ← RAG PIPELINE
│   │   ├── chunkers.py         ← Document chunking strategies for embedding
│   │   └── engine.py           ← Qdrant-backed retrieval-augmented generation engine
│   │
│   ├── compliance/             ← REGULATORY COMPLIANCE
│   │   ├── audit_logger.py     ← SHA-256 hash-chained audit trail (ALCOA+ compliant):
│   │   │                          entry_hash = SHA256(json(entry) + previous_hash)
│   │   │                          Starting from "GENESIS", creates blockchain-like chain
│   │   │                          where any tampering breaks the chain
│   │   │                          verify_chain() validates entire chain integrity
│   │   │
│   │   └── lineage.py          ← Data lineage tracking for provenance
│   │
│   ├── gates/                  ← HUMAN-IN-THE-LOOP SYSTEM
│   │   ├── approval_queue.py   ← Creates gates with evidence, reasoning, confidence;
│   │   │                          blocks pipeline until resolved
│   │   └── gate_router.py      ← Routes gates to correct human role based on agent type
│   │
│   ├── graph/                  ← LANGGRAPH WORKFLOW ENGINE
│   │   ├── trial_graph.py      ← LangGraph-style workflow definition
│   │   ├── state.py            ← Graph state management
│   │   └── nodes/              ← Individual graph nodes:
│   │       ├── supervisor.py   ← Supervisor node for graph orchestration
│   │       ├── protocol_node.py, patient_node.py, safety_node.py,
│   │       │   site_node.py, human_review_node.py
│   │
│   ├── integrations/           ← REAL-WORLD DATA SOURCES
│   │   ├── data_router.py      ← Central coordinator: tries real APIs first,
│   │   │                          falls back to synthetic data (mixed mode)
│   │   │                          Generates FHIR-format patients with realistic
│   │   │                          eligibility distribution (4 clean, 4 borderline, 4 issues)
│   │   │
│   │   ├── openfda/client.py   ← OpenFDA FAERS: real adverse event reports,
│   │   │                          drug labels, interaction data, drug class lookup
│   │   │
│   │   ├── clinicaltrials/     ← ClinicalTrials.gov: registered study sites,
│   │   │   client.py              facility data, enrollment numbers
│   │   │
│   │   └── fhir/               ← FHIR R4: patient demographics, conditions,
│   │       ├── client.py          medications (with synthetic enrichment)
│   │       └── mappers.py
│   │
│   ├── routers/                ← 12 API ROUTERS (FastAPI)
│   │   ├── trials_router.py    ← CRUD for trials, pipeline execution trigger
│   │   ├── agents_router.py    ← Agent status, manual trigger, catalog
│   │   ├── gates_router.py     ← Pending gates, resolve/reject, cleanup
│   │   ├── fda_router.py       ← PDF upload, field extraction, preview, download,
│   │   │                          e-signature (JSON-based), trial state management
│   │   ├── safety_router.py    ← Safety signal reporting and retrieval
│   │   ├── audit_router.py     ← Audit logs, decision history, chain integrity check
│   │   ├── stream_router.py    ← Server-Sent Events (SSE) for real-time updates
│   │   ├── chat_router.py      ← Conversational AI interface (ask questions about trial)
│   │   ├── events_router.py    ← Event publishing and history
│   │   ├── insilico_router.py  ← Drug analysis results
│   │   ├── recruitment_router.py ← Recruitment material results
│   │   └── monitoring_router.py ← Enrollment monitoring, system overview
│   │
│   ├── utils/                  ← UTILITY LAYER
│   │   ├── llm_client.py       ← Ollama client: text generation + JSON generation,
│   │   │                          retry logic, timeout handling
│   │   ├── bio_nlp.py          ← SciSpaCy + UMLS EntityLinker: extracts biomedical
│   │   │                          entities (drugs, diseases, procedures, targets),
│   │   │                          maps to CUI codes, TUI-based filtering,
│   │   │                          3M+ medical concepts for standardization
│   │   ├── nlp_utils.py        ← NLP pipeline loader with model caching
│   │   ├── pdf_ingest.py       ← Smart PDF text extraction with page markers,
│   │   │                          section-aware context building for different purposes
│   │   ├── pdf_filler.py       ← AcroForm PDF template filling (real FDA forms)
│   │   └── phi_security.py     ← PHI detection and de-identification utilities
│   │
│   ├── data/
│   │   └── synthetic_trial_data.py ← Synthetic data generator (fallback when
│   │                                  real APIs are unavailable)
│   │
│   ├── requirements.txt        ← Python dependencies: FastAPI, SQLAlchemy, LangChain,
│   │                              LangGraph, Redis, Qdrant, Neo4j, SciSpaCy, RDKit,
│   │                              pdfplumber, PyMuPDF, and more
│   ├── Dockerfile              ← Python service container image
│   └── start.sh                ← Container startup script
│
├── node-backend/               ← Node.js API Gateway
│   ├── src/
│   │   ├── server.js           ← Express app: CORS, Helmet, compression, Prisma init
│   │   ├── config/index.js     ← Environment configuration
│   │   ├── middleware/
│   │   │   ├── auth.js         ← JWT authentication + role extraction
│   │   │   ├── errorHandler.js ← Global error handling
│   │   │   └── rateLimiter.js  ← API rate limiting
│   │   ├── routes/
│   │   │   ├── index.js        ← Route aggregator: mounts all sub-routes on /api
│   │   │   ├── auth.js         ← POST /login, POST /register (bcrypt + JWT)
│   │   │   ├── trials.js       ← Trial CRUD, pipeline trigger (proxies to Python)
│   │   │   ├── agents.js       ← Agent status/trigger (proxies to Python)
│   │   │   ├── gates.js        ← Approval gate management
│   │   │   ├── audit.js        ← Audit log retrieval
│   │   │   ├── patients.js     ← Patient data access
│   │   │   ├── safety.js       ← Safety signal reporting
│   │   │   ├── chat.js         ← Chat proxy
│   │   │   ├── events.js       ← Event stream proxy (SSE passthrough)
│   │   │   ├── fda.js          ← FDA document management, e-signature handling
│   │   │   └── monitoring.js   ← System monitoring endpoints
│   │   └── utils/
│   │       ├── pythonClient.js  ← HTTP client that proxies to Python backend
│   │       └── auditHelper.js   ← Audit logging utilities
│   │
│   ├── prisma/
│   │   ├── schema.prisma       ← Database schema: User model with 9 roles
│   │   │                          (ADMIN, CRA, DATA_MANAGER, MEDICAL_MONITOR,
│   │   │                           PRINCIPAL_INVESTIGATOR, REGULATORY_AFFAIRS,
│   │   │                           SITE_COORDINATOR, COMPLIANCE_OFFICER, SYSTEM_ADMIN)
│   │   │                          Plus: AgenticTrial, AgentDecisionLog, ApprovalGate,
│   │   │                          EventLog, AuditEntry — shared PostgreSQL with Python
│   │   └── seed.js             ← Database seeding (demo users + sample data)
│   │
│   ├── package.json            ← Dependencies: express, prisma, bcryptjs, jsonwebtoken,
│   │                              helmet, cors, express-rate-limit, axios
│   ├── Dockerfile              ← Node service container image
│   └── .env / .env.example     ← Node-specific environment variables
│
├── frontend/                   ← React Frontend
│   ├── src/
│   │   ├── index.js            ← React entry point
│   │   ├── App.js              ← Router: two layouts — Admin (/*)  + User (/user/*)
│   │   │                          Role-based ProtectedRoute (ADMIN vs NON_ADMIN)
│   │   │                          basename="/agentictrial" for sub-path deployment
│   │   ├── theme.js            ← Material UI custom theme
│   │   ├── index.css           ← Tailwind + global styles
│   │   │
│   │   ├── config/
│   │   │   └── api.js          ← API base URL configuration, fetch helpers
│   │   │
│   │   ├── constants/
│   │   │   ├── colors.js       ← Design system color palette
│   │   │   └── glossary.js     ← Clinical trial terminology glossary
│   │   │
│   │   ├── hooks/              ← CUSTOM REACT HOOKS
│   │   │   ├── useSSE.js       ← Server-Sent Events: real-time agent updates
│   │   │   ├── useTrialPolling.js ← Auto-polling for trial state changes
│   │   │   ├── useAutoAdvance.js  ← Auto-navigate to next pipeline step on completion
│   │   │   ├── useGlossary.js  ← Clinical term tooltip system
│   │   │   └── useUserFeedback.js ← User feedback submission hook
│   │   │
│   │   ├── layouts/
│   │   │   └── UserLayout.js   ← Non-admin user layout with trial flow navigation
│   │   │
│   │   ├── components/         ← SHARED UI COMPONENTS
│   │   │   ├── Sidebar.js      ← Admin navigation sidebar
│   │   │   ├── ProtectedRoute.js ← JWT + role-based route guard
│   │   │   ├── PipelineStepper.js ← Visual pipeline progress with step status
│   │   │   ├── AgentActivityFeed.js ← Real-time SSE agent activity stream
│   │   │   ├── AgentReviewBar.js   ← Approve/flag agent output with feedback
│   │   │   ├── AgentAuditBanner.js ← Per-step audit trail display
│   │   │   ├── AgentReasoningCard.js ← Shows agent's reasoning and confidence
│   │   │   ├── ApprovalGateCard.js  ← Human approval gate UI
│   │   │   ├── ReviewModal.js       ← Detailed review/feedback modal
│   │   │   ├── SignatureModal.js    ← Electronic signature capture
│   │   │   ├── TrialChatWidget.js   ← Floating chat widget (ask AI about trial)
│   │   │   ├── PhaseProgressBar.js  ← Trial phase progress indicator
│   │   │   ├── KPIDashboardCard.js  ← Key performance indicator cards
│   │   │   ├── ExplainableLabel.js  ← Hover-to-explain clinical terms
│   │   │   ├── UserFlowNav.js       ← User trial flow navigation
│   │   │   ├── PageShell.js         ← Page layout wrapper
│   │   │   ├── ErrorBoundary.js     ← React error boundary
│   │   │   └── NotFound.js          ← 404 page
│   │   │
│   │   └── pages/              ← APPLICATION PAGES
│   │       ├── LoginPage.js         ← Login with role selection
│   │       ├── AgentOSDashboard.js  ← Admin home: agent fleet status, active trials,
│   │       │                           real-time activity feed
│   │       ├── TrialPipelinePage.js ← Pipeline stepper view with all agent steps
│   │       ├── TrialDetailPage.js   ← Detailed trial view with all agent outputs
│   │       ├── FDAFormsPage.js      ← FDA form extraction results, PDF preview/download,
│   │       │                           field editing, e-signature
│   │       ├── ScreeningPage.js     ← Patient screening results: per-patient eligibility
│   │       │                           breakdown, criterion matching, UMLS entities
│   │       ├── EligibilityCriteriaPage.js ← Extracted criteria from protocol
│   │       ├── InSilicoPage.js      ← Drug analysis: toxicity, DDI, PK/PD, targets
│   │       ├── SiteSelectionPage.js ← Site ranking with geographic data
│   │       ├── EnrollmentPage.js    ← eConsent packets, visit schedules
│   │       ├── RecruitmentPage.js   ← Outreach materials
│   │       ├── RegulatoryPage.js    ← IND submission package
│   │       ├── DSMBPage.js          ← Interim analysis dashboard
│   │       ├── TMFPage.js           ← Trial Master File document index
│   │       ├── AnalyticsPage.js     ← TLFs and KPI dashboard
│   │       ├── MonitoringDashboard.js ← Real-time enrollment and system monitoring
│   │       ├── ApprovalQueuePage.js ← Human approval gate queue
│   │       ├── SafetyMonitorPage.js ← Safety signal dashboard
│   │       ├── DataQualityPage.js   ← Data anomaly dashboard
│   │       ├── AuditTrailPage.js    ← Full audit trail with chain verification
│   │       ├── SettingsPage.js      ← System settings
│   │       │
│   │       └── user/               ← NON-ADMIN USER PAGES
│   │           ├── UserTrialFlow.js     ← Step-by-step trial setup wizard
│   │           ├── UserMyTrials.js      ← User's trial list
│   │           ├── UserFDAPage.js       ← User-facing FDA form view
│   │           ├── UserCriteriaPage.js  ← User-facing criteria view
│   │           ├── UserScreeningPage.js ← User-facing screening results
│   │           ├── UserInSilicoPage.js  ← User-facing drug analysis
│   │           ├── UserSitesPage.js     ← User-facing site selection
│   │           ├── UserEnrollmentPage.js ← User-facing enrollment
│   │           ├── UserRecruitmentPage.js ← User-facing recruitment
│   │           ├── UserRegulatoryPage.js  ← User-facing regulatory
│   │           ├── UserDSMBPage.js      ← User-facing DSMB
│   │           ├── UserTMFPage.js       ← User-facing TMF
│   │           ├── UserAnalyticsPage.js ← User-facing analytics
│   │           ├── UserSafetyPage.js    ← User-facing safety
│   │           ├── UserDataQualityPage.js ← User-facing data quality
│   │           └── UserPostMarketPage.js  ← User-facing post-market surveillance
│   │
│   ├── package.json           ← Dependencies: react, react-router-dom, @mui/material,
│   │                             tailwindcss, recharts, axios, vite
│   ├── vite.config.js         ← Vite config: base="/agentictrial/", proxy to port 4500
│   ├── tailwind.config.js     ← Tailwind CSS configuration
│   ├── postcss.config.js      ← PostCSS configuration
│   ├── nginx.conf             ← Production: static serving + reverse proxy
│   ├── Dockerfile             ← Multi-stage: build + nginx
│   └── build/                 ← Compiled production assets
│
└── data/
    └── sample_patients/
        └── patients.csv        ← Sample patient data for testing
```

---

## SLIDE 6: WHAT MAKES THIS TRULY AGENTIC (The Core Innovation)

### Not "AI Automation" — Real Autonomous Agents

Most hackathon projects call an LLM and return the result. That's a chatbot, not an agent. Here's what makes this genuinely agentic:

### 1. OODA Loop Lifecycle (Every Agent Thinks Before Acting)

Every agent follows an 8-step cognitive loop, implemented in `backend/agents/base_agent.py`:

```python
# The full lifecycle in base_agent.py (line 380-440)
async def run(self, event: AgenticEvent) -> dict:
    observation = await self.observe(event)          # 1. OBSERVE the event
    context = await self.retrieve_context(observation) # 2. GET CONTEXT from 3 memory layers
    reasoning = await self.reason(context)           # 3. REASON with LLM + domain prompt
    confidence = await self.score_confidence(reasoning, context) # 4. SCORE CONFIDENCE
    decision = await self.decide(confidence, ...)    # 5. DECIDE action via policy engine
    result = await self.act(decision, ...)           # 6. ACT (execute + create gate if needed)
    await self.audit(observation, ...)               # 7. AUDIT (hash-chained entry)
    if decision["action"] == "auto_execute":
        await self.emit(result, ...)                 # 8. EMIT event for next agent
```

**This is not "call LLM → return result." Each agent makes an autonomous decision about whether to act, ask for help, or escalate.**

### 2. Trait-Based Safety Classification (Not Hardcoded)

Safety levels aren't assigned manually. Each agent declares boolean traits:

```python
# In base_agent.py (line 44-54)
@property
def safety_level(self) -> str:
    flags = sum([self.affects_patients, self.regulatory_output,
                 self.handles_pii, self.continuous_monitor])
    if self.continuous_monitor and self.affects_patients:
        return "critical"    # → safety_monitor
    if flags >= 2:
        return "high"        # → patient_matcher, enrollment, dsmb, postmarket
    if flags == 1:
        return "medium"      # → fda_extractor, insilico, regulatory, data_quality
    return "low"             # → protocol_designer, site_selector, recruitment
```

**Add a new agent? Just set its traits truthfully — the entire gate behavior is derived automatically.**

### 3. The Policy Engine Decision Matrix

In `backend/decision/policy_engine.py` — a pure function that maps (safety_level × confidence) to action:

```
                     confidence ≥ 0.95    confidence ≥ 0.75    confidence < 0.75
safety = low         auto_execute          auto_execute          recommend
safety = medium      auto_execute          recommend             recommend
safety = high        recommend             recommend             escalate
safety = critical    escalate              escalate              escalate
```

**Plus overrides:** rerun count ≥ 2 → always escalate. Hard exclusion → always auto-execute.

### 4. Three-Signal Confidence Scoring

In `backend/decision/confidence_scorer.py`:

```python
# Weighted combination of three signals (line 36-57)
weights = {"llm": 0.5, "rules": 0.3, "history": 0.2}
# 1. LLM self-reported confidence (extracted via regex from response)
# 2. Rule-based score (agent-specific heuristics — e.g., how many criteria matched)
# 3. Historical accuracy (average confidence from past episodes in episodic memory)
```

**Agents don't just trust the LLM. They validate with domain rules and learn from past performance.**

### 5. Inter-Agent Review (Agents Police Each Other)

In `backend/agents/feedback.py`:

```python
FEEDBACK_MATRIX = {
    "governance_agent":    ["protocol_designer", "patient_matcher", "analytics_agent"],
    "safety_monitor":      ["patient_matcher", "enrollment_agent", "postmarket_agent", "insilico_agent"],
    "data_quality_agent":  ["patient_matcher", "enrollment_agent"],
    "regulatory_agent":    ["protocol_designer", "tmf_agent", "fda_extractor"],
}
```

**Example:** If `safety_monitor` reviews `patient_matcher` output and finds a patient with hard exclusions marked as ELIGIBLE, it generates HIGH severity feedback → the patient_matcher is automatically rerun with the safety concern injected into its prompt.

### 6. Self-Correction with Quality Comparison

In `backend/agents/orchestrator.py` — deferred agents get a second chance:

```python
# Deferred recovery (line 556-650)
# 1. After all agents complete, find any that deferred
# 2. Re-run them with enriched context from ALL completed agents
# 3. Compare new output quality vs. original
# 4. If new output is WORSE → restore the original
```

**The system compares outputs and rolls back if the rerun was counterproductive. This is self-correction with quality awareness.**

### 7. Three-Layer Memory (Agents Remember and Learn)

| Layer | Storage | Implementation | Purpose |
|-------|---------|---------------|---------|
| **Working Memory** | Redis | `backend/memory/working_memory.py` | 1-hour TTL, per-agent per-trial context (last event, confidence, action) |
| **Episodic Memory** | PostgreSQL | `backend/memory/episodic_memory.py` | Full decision history, 3 most similar past episodes injected into LLM prompt |
| **Knowledge Base** | Qdrant | `backend/memory/knowledge_base.py` | Semantic vector search for relevant documents (RAG) |

**From `base_agent.py` (line 128-138):** Past episodes are literally injected into the prompt with the instruction: *"Use these past results to refine your approach. If past confidence was low, adjust your analysis strategy accordingly."*

### 8. Event-Driven Architecture (Not a Script)

In `backend/event_bus.py` — 26 event types flow through Redis Streams:

```python
class EventType:
    PROTOCOL_UPLOADED = "protocol.uploaded"
    FDA_EXTRACTED = "fda.extracted"
    PROTOCOL_ANALYZED = "protocol.analyzed"
    PATIENTS_MATCHED = "patients.matched"
    SAFETY_SIGNAL = "safety.signal"
    AGENT_FEEDBACK = "agent.feedback"
    AGENT_RERUN = "agent.rerun"
    GATE_RESOLVED = "gate.resolved"
    TRIAL_COMPLETE = "trial.complete"
    # ... 17 more
```

The orchestrator subscribes and dynamically routes events. Agents run in parallel when dependencies allow (e.g., `insilico_agent` + `site_selector` run simultaneously at Step 3).

---

## SLIDE 7: MEDICAL NLP — NOT JUST TEXT PROCESSING

### SciSpaCy + UMLS EntityLinker (3M+ Medical Concepts)

In `backend/utils/bio_nlp.py`:

- **Entity Recognition:** Extracts drugs, diseases, procedures, molecular targets from free text
- **UMLS Standardization:** Maps every entity to a Concept Unique Identifier (CUI)
- **TUI-Based Filtering:** Categorizes by Semantic Type (T116 = amino acid, T047 = disease, T121 = pharmacologic substance)
- **MedDRA Coding:** Adverse events coded using MedDRA-compatible terms

**Used by three agents:**
- `patient_matcher` — standardizes eligibility criteria for accurate matching
- `safety_monitor` — standardizes AE narratives for signal detection
- `insilico_agent` — identifies molecular targets for interaction analysis

This isn't keyword matching. It's semantic medical NLP that understands "hypertension" and "high blood pressure" are the same concept (CUI: C0020538).

---

## SLIDE 8: REAL-WORLD DATA INTEGRATION

### Not Just Synthetic — Real FDA, Real Trial Sites

In `backend/integrations/data_router.py`:

| Source | What We Fetch | API |
|--------|--------------|-----|
| **OpenFDA FAERS** | Real adverse event reports for the drug | `api.fda.gov/drug/event.json` |
| **ClinicalTrials.gov** | Real trial sites, enrollment data, facility details | `clinicaltrials.gov/api/v2/studies` |
| **OpenFDA Labels** | Drug class lookup, pharmacological classification | `api.fda.gov/drug/label.json` |

**Mixed Mode:** Try real APIs first → fill gaps with clinically realistic synthetic data. In air-gapped environments, switch to fully synthetic mode.

**Dynamic Drug Class Discovery** (orchestrator.py, line 938-967): When a drug is uploaded, the system queries OpenFDA for its pharmacological class, then finds other marketed drugs in the same class for comparative safety analysis. No hardcoded drug maps.

---

## SLIDE 9: PATIENT PRIVACY (HIPAA-COMPLIANT BY DESIGN)

### De-Identification Agent (`backend/agents/deid_agent.py`)

Runs **before** any patient data enters the agent pipeline:

| Method | Implementation | Code |
|--------|---------------|------|
| **Pseudonymization** | SHA-256 hash with salt → `PAT_A3F29B` | `deid_agent.py` line 68-73 |
| **Age Generalization** | Exact age → 10-year band (38 → "30-39") | `deid_agent.py` line 75-93 |
| **PII Scanning** | 7 regex patterns + SpaCy NER (PERSON, GPE, LOC) | `deid_agent.py` line 95-118 |
| **Free-Text Redaction** | Names, locations, identifiers stripped from narratives | `deid_agent.py` line 120-136 |
| **PII Vault** | Original identifiers stored separately, never enters pipeline | `deid_agent.py` line 148-205 |
| **Safe Harbor Fields** | 18 HIPAA identifiers tracked: name, DOB, SSN, phone, email, address, MRN, etc. | `deid_agent.py` line 33-44 |

**The AI never sees real patient identifiers.** All 16 downstream agents work with pseudonymized, de-identified data.

---

## SLIDE 10: TAMPER-PROOF AUDIT TRAIL

### Blockchain-Style Hash Chain (`backend/compliance/audit_logger.py`)

```python
# Every audit entry is chained to the previous one (line 21-23)
def _compute_hash(data: dict, previous_hash: str) -> str:
    payload = json.dumps(data, sort_keys=True, default=str) + previous_hash
    return hashlib.sha256(payload.encode()).hexdigest()
```

Starting from `"GENESIS"`, each entry's hash depends on the previous entry's hash. Change one entry → every subsequent hash breaks → tampering detected.

**Chain Verification** (line 81-97): The `verify_chain()` function walks the entire chain and reports any broken links. Exposed via `GET /api/audit/verify-integrity`.

**What gets logged:** agent name, action taken, confidence score, reasoning summary, input hash, output hash, timestamp, duration — for every single decision by every agent.

---

## SLIDE 11: THE PATIENT MATCHER — OUR HARDEST AGENT

`backend/agents/patient_matcher.py` is the most complex agent. Here's why:

### Challenge: Screen 12 patients against 30+ criteria with explainable decisions

**Solution:**
1. **Batch Processing** (line 302-336): Patients processed in batches of 4 to stay within LLM token limits
2. **UMLS NER on Criteria** (line 89-105): Before screening, eligibility criteria are processed through SciSpaCy to extract standardized medical terms
3. **4-Strategy JSON Parsing** (line 186-276):
   - Direct `json.loads` on the response
   - Greedy regex extraction
   - Truncated JSON repair (fixes LLM token limit cutoffs)
   - LLM re-parse as fallback
4. **Patient Reconciliation** (line 339-356): Any patients sent to the LLM but not returned are flagged as UNKNOWN with `parse_failure: True`
5. **Per-Criterion Breakdown**: Each patient gets inclusion_details and exclusion_details with evidence from their medical record

**The output isn't just "eligible" or "not eligible." It's a full audit trail of WHY — criterion by criterion.**

---

## SLIDE 12: CONTINUOUS MONITORING (Agents That Never Sleep)

### Two Background Loops

**Safety Monitor** (`safety_monitor.py`, line 207-248):
- Polls every 60 seconds
- Scans all active trials for new adverse events
- Uses UMLS NER to standardize AE terms
- CTCAE severity grading (Grade 1-5)
- SAE/SUSAR classification
- Can create approval gates or trigger agent reruns at any time

**Data Quality Agent** (`data_quality_agent.py`):
- Polls every 30 seconds
- Scans eCRF entries for out-of-range values
- Detects missing mandatory fields
- Identifies cross-field inconsistencies
- Auto-generates source data verification (SDV) queries

**These are not cron jobs.** They are full agents that go through the complete OODA lifecycle — observe, retrieve context, reason with the LLM, score confidence, decide, act, audit — every cycle.

---

## SLIDE 13: THE FRONTEND — TWO PORTALS

### Admin Dashboard (Agent OS)
- **`AgentOSDashboard.js`** — Real-time agent fleet status, active trials, SSE activity feed
- **`TrialPipelinePage.js`** — Visual pipeline stepper showing each agent's progress
- **`ApprovalQueuePage.js`** — Human approval gate queue with evidence and reasoning
- **`AuditTrailPage.js`** — Full audit trail with chain integrity verification
- **`SafetyMonitorPage.js`** + **`DataQualityPage.js`** — Continuous monitoring dashboards

### User Portal (Trial Flow)
- **`UserTrialFlow.js`** — Step-by-step trial creation wizard
- **`UserScreeningPage.js`** — Patient eligibility results with explanations
- **`UserFDAPage.js`** — FDA form preview, editing, e-signature
- Auto-advance between steps as agents complete

### Real-Time Features
- **SSE Streaming** (`useSSE.js`) — Agent updates stream live to the browser
- **Auto-Polling** (`useTrialPolling.js`) — Trial state refreshes automatically
- **Auto-Advance** (`useAutoAdvance.js`) — Navigates to next step on completion
- **Chat Widget** (`TrialChatWidget.js`) — Ask questions about the trial in natural language

---

## SLIDE 14: SECURITY AND ROLE-BASED ACCESS

### 9 Predefined Roles (Prisma schema)

```
ADMIN, CRA, DATA_MANAGER, MEDICAL_MONITOR,
PRINCIPAL_INVESTIGATOR, REGULATORY_AFFAIRS,
SITE_COORDINATOR, COMPLIANCE_OFFICER, SYSTEM_ADMIN
```

### How Gates Route to Roles

From `backend/decision/policy_engine.py`:

| Event Type | Routes To |
|-----------|-----------|
| patients.matched | CRA (Clinical Research Associate) |
| safety.signal | MEDICAL_MONITOR |
| regulatory.prepared | REGULATORY_AFFAIRS |
| dsmb.interim | DSMB_CHAIR |
| enrollment.initiated | SITE_COORDINATOR |
| data.anomaly | MEDICAL_MONITOR |
| governance.checked | COMPLIANCE_OFFICER |

### Security Stack
- **JWT Authentication** (Node.js middleware)
- **bcrypt** password hashing
- **Rate Limiting** (express-rate-limit)
- **Helmet** security headers
- **CORS** whitelist
- **ProtectedRoute** component with role-based rendering

---

## SLIDE 15: DEPLOYMENT (Production-Ready)

### Docker Compose — One Command

```bash
docker compose up -d
# Spins up: Redis, Qdrant, Neo4j, Python backend, Node backend, Frontend (nginx)
```

### Infrastructure

| Service | Technology | Resources |
|---------|-----------|-----------|
| Redis | Redis 7 Alpine | 512MB, 0.5 CPU |
| Qdrant | Latest | 1GB, 1.0 CPU |
| Neo4j | 5.12 Community | 2GB, 1.0 CPU |
| Python Backend | FastAPI + Uvicorn | Host network, GPU access |
| Node Backend | Express + Prisma | Host network |
| Frontend | React build + Nginx | 512MB, 0.5 CPU |

### AI Models (100% On-Premise)
- **Qwen 2.5:14b** — Reasoning (all 16 agents)
- **nomic-embed-text** — Embeddings (RAG + vector search)
- **Both via Ollama** — No cloud API calls, no data exfiltration

### NVIDIA GPU Passthrough
Docker Compose configured for CUDA 12.4+ GPU access. The 14B parameter model runs inference locally on the organization's own hardware.

---

## SLIDE 16: THE PIPELINE IN ACTION (Phase I Example)

```
STEP 1:  fda_extractor           ← Read PDF, extract 30+ fields, fill FDA forms
             │
STEP 2:  protocol_designer       ← Extract criteria, endpoints, visit schedule
             │
         ┌───┴───┐
STEP 3:  insilico  site_selector  ← PARALLEL: drug analysis + site ranking
         └───┬───┘
             │
         [Data Enrichment]        ← Fetch OpenFDA, ClinicalTrials.gov, de-identify patients
             │
STEP 4:  patient_matcher          ← Screen 12 patients with per-criterion breakdown
             │
STEP 5:  safety_monitor           ← Initial safety assessment with CTCAE grading
             │
STEP 6:  enrollment_agent         ← eConsent packets + visit schedules
             │
STEP 7:  recruitment_agent        ← Patient-friendly outreach materials
             │
STEP 8:  data_quality_agent       ← Scan for data anomalies
             │
STEP 9:  regulatory_agent         ← IND submission package assembly
             │
STEP 10: analytics_agent          ← TLFs and KPI dashboards
             │
         [Post-Pipeline Review]   ← governance, safety_monitor, data_quality review all outputs
             │
         [Deferred Recovery]      ← Re-run any deferred agents with enriched context
             │
         TRIAL COMPLETE
```

**Phase auto-detection:** The FDA Extractor reads the study phase from the PDF. The pipeline auto-reconfigures: Phase II adds DSMB + TMF agents. Phase III adds post-market surveillance.

---

## SLIDE 17: KEY METRICS AND IMPACT

| Metric | Traditional | AgenticTrial |
|--------|------------|-------------|
| **Setup time** | 3-4 months | Minutes |
| **Manual labor per trial** | 100+ hours | Near zero |
| **FDA form completion** | 1-2 weeks | Seconds (auto-filled PDFs) |
| **Drug safety review** | Days searching literature | Real-time with OpenFDA data |
| **Patient screening** | Weeks of chart review | Automated with per-criterion explanations |
| **Audit trail** | Manual spreadsheets | Cryptographic, tamper-proof hash chain |
| **Data privacy** | Cloud API risk | 100% on-premise (Ollama) |
| **Agent decisions** | N/A | Autonomous with confidence-based human escalation |
| **Monitoring** | Scheduled reviews | Continuous 24/7 background scanning |

---

## SLIDE 18: COMPETITIVE DIFFERENTIATION

| Feature | Generic AI Tools | Clinical Trial SaaS | AgenticTrial |
|---------|-----------------|---------------------|-------------|
| Multi-agent orchestration | No | No | 16 autonomous agents |
| Self-correcting feedback loops | No | No | Inter-agent review + automatic reruns |
| On-premise LLM (no cloud) | Rare | No | Ollama + Qwen 2.5:14b |
| Medical NLP (UMLS/SciSpaCy) | No | Partial | 3M+ medical concepts |
| Real FDA form filling | No | Partial | Official AcroForm PDF templates |
| Confidence-based autonomy | No | No | Policy engine decision matrix |
| Three-layer memory | No | No | Working + Episodic + Knowledge Base |
| Tamper-proof audit | No | Basic logging | SHA-256 hash chain |
| Continuous monitoring | No | Manual | Two background loop agents |
| HIPAA de-identification | Manual | Varies | Automated Safe Harbor with PII vault |

---

## SLIDE 19: TECHNICAL INNOVATION SUMMARY

1. **Trait-Based Safety Classification** — Safety levels computed from agent traits, not hardcoded. Add a new agent in minutes.

2. **3-Signal Confidence Scoring** — LLM confidence + domain rules + historical performance. Agents don't blindly trust themselves.

3. **Policy Engine Decision Matrix** — A pure function that maps any (safety, confidence) combination to an autonomous action. No magic, fully auditable.

4. **Inter-Agent Feedback Loops** — Agents review each other's work. Safety violations trigger automatic corrective reruns.

5. **Deferred Agent Recovery with Quality Comparison** — Failed agents get a second chance with enriched context, but only if the new output is actually better.

6. **Event-Driven Orchestration** — Redis Streams with 26 event types, consumer groups, and stale message recovery. Not a script — a true event-driven system.

7. **Blockchain-Style Audit Trail** — SHA-256 hash chain from GENESIS. Any tampering breaks the chain. Verifiable via API endpoint.

8. **Medical NLP Pipeline** — SciSpaCy + UMLS EntityLinker with 3M+ concepts. Standardizes medical terminology across all agents.

9. **Dynamic Drug Class Discovery** — No hardcoded drug maps. OpenFDA API identifies drug classes and related compounds dynamically.

10. **HIPAA Safe Harbor De-ID** — Automated PII stripping with regex + NER, age banding, pseudonymization, and a separate PII vault.

---

## SLIDE 20: CLOSING — THE VISION

**Today:** One uploaded PDF → 16 agents → A complete trial setup in minutes.

**Tomorrow:** This architecture scales to support:
- **Multi-site coordination** across global trial networks
- **Adaptive trial designs** where the DSMB agent triggers protocol amendments
- **Real-time pharmacovigilance** across thousands of active patients
- **Regulatory submission automation** for FDA, EMA, PMDA, and more
- **Cross-trial learning** where episodic memory spans entire drug programs

**The bottom line:** We didn't build a chatbot that answers questions about clinical trials. We built an **autonomous operating system** where 16 specialized AI agents observe, think, decide, act, audit, and learn — with the right amount of human oversight at every critical junction.

*One upload. A few minutes. Your trial is ready.*

---

## APPENDIX: TECH STACK QUICK REFERENCE

| Layer | Technology | Version |
|-------|-----------|---------|
| Frontend | React, Vite, Material UI, Tailwind CSS, Recharts | React 18 |
| API Gateway | Express.js, Prisma ORM, JWT, Helmet | Node.js |
| Backend | FastAPI, SQLAlchemy, Python | 3.11 |
| AI Models | Ollama, Qwen 2.5:14b, nomic-embed-text | Local |
| Medical NLP | SciSpaCy, UMLS EntityLinker | 3M+ concepts |
| Drug Analysis | RDKit, PubChem API, OpenFDA API | Real-time |
| Databases | PostgreSQL, Redis 7, Qdrant, Neo4j 5.12 | Containerized |
| Orchestration | LangGraph + Custom Event-Driven | Redis Streams |
| Deployment | Docker Compose, NVIDIA GPU Passthrough | CUDA 12.4+ |

---

## APPENDIX: API ENDPOINT MAP

### Python Backend (FastAPI — port 8301)

| Route Prefix | Router File | Key Endpoints |
|-------------|-------------|---------------|
| `/api/trials` | `trials_router.py` | `GET /`, `POST /`, `POST /{id}/run-pipeline`, `GET /state/{id}` |
| `/api/agents` | `agents_router.py` | `GET /status`, `POST /trigger`, `GET /catalog` |
| `/api/gates` | `gates_router.py` | `GET /pending`, `POST /resolve`, `GET /history` |
| `/api/fda` | `fda_router.py` | `POST /upload`, `GET /preview/{file}`, `POST /sign/{id}`, `GET /fields/{id}` |
| `/api/stream` | `stream_router.py` | `GET /agents` (SSE), `GET /trial/{id}` (SSE) |
| `/api/safety` | `safety_router.py` | `POST /report`, `GET /signals/{id}` |
| `/api/audit` | `audit_router.py` | `GET /logs`, `GET /decisions`, `GET /verify-integrity` |
| `/api/chat` | `chat_router.py` | `POST /` (conversational AI) |
| `/api/insilico` | `insilico_router.py` | `GET /results/{id}` |
| `/api/recruitment` | `recruitment_router.py` | `GET /results/{id}` |
| `/api/monitoring` | `monitoring_router.py` | `GET /enrollment/{id}`, `GET /overview` |
| `/api/events` | `events_router.py` | `POST /publish`, `GET /recent`, `GET /trial/{id}` |

### Node.js Backend (Express — port 4500)

| Route | File | Key Endpoints |
|-------|------|---------------|
| `/api/auth` | `auth.js` | `POST /login`, `POST /register` |
| `/api/trials` | `trials.js` | Proxies to Python with JWT auth |
| `/api/agents` | `agents.js` | Proxies to Python with JWT auth |
| `/api/gates` | `gates.js` | Proxies to Python with JWT auth |
| `/api/fda` | `fda.js` | Proxies to Python + local signature storage |
| `/api/stream/*` | `events.js` | SSE passthrough proxy |
| All other `/api/*` | Various | Authenticated proxy to Python backend |

---

## APPENDIX: DATABASE SCHEMA

### PostgreSQL Tables (5 core tables)

**`agentic_trials`** — Trial metadata
- `id`, `trial_id` (unique), `protocol_title`, `phase`, `indication`, `drug_name`, `status`, `protocol_data` (JSON), `criteria` (JSON), `fda_1571` (JSON), `fda_1572` (JSON), `pipeline_state` (JSON), `created_by`, timestamps

**`agent_decision_logs`** — Episodic memory (every agent decision)
- `id`, `trial_id` (FK), `agent_name`, `event_type`, `input_summary`, `reasoning`, `confidence`, `action`, `output_data` (JSON), `model_version`, `prompt_hash`, `duration_ms`, timestamp
- Indexed on: agent_name, trial_id, created_at

**`approval_gates`** — Human review gates
- `id`, `trial_id` (FK), `agent_name`, `gate_type`, `status`, `required_role`, `evidence` (JSON), `reasoning`, `confidence`, `resolved_by`, `resolution_note`, timestamps
- Indexed on: status, trial_id

**`event_logs`** — Event bus history
- `id`, `event_id` (unique), `event_type`, `source_agent`, `trial_id` (FK), `payload` (JSON), `confidence`, timestamp
- Indexed on: event_type, created_at

**`agentic_audit_trail`** — Tamper-proof audit
- `id`, `timestamp`, `agent`, `action`, `target_type`, `target_id`, `status`, `details` (JSON), `input_hash`, `output_hash`, `entry_hash`, `previous_hash`
- Indexed on: agent, timestamp

**`agentic_users`** (via Prisma) — User management
- `id`, `username` (unique), `password_hash`, `email`, `full_name`, `role` (9 enum values), `status`, `last_login`, timestamps
- Indexed on: username, role
