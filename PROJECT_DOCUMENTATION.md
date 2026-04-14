# AgenticDrugTrial — Project Documentation

## 1. What Is This Project?

AgenticDrugTrial is a **fully autonomous, multi-agent clinical trial management platform**. It takes a single uploaded protocol PDF and orchestrates 14+ specialized AI agents to execute the entire drug trial pipeline — from FDA form extraction to post-market surveillance — with human-in-the-loop oversight at safety-critical decision points.

The system is designed for US FDA-regulated clinical trials (Phases I–IV) and demonstrates how agentic AI can reduce the manual burden of trial management while maintaining regulatory compliance, patient safety, and audit integrity.

### The Core Idea

In a traditional clinical trial, dozens of specialists (regulatory affairs, biostatisticians, data managers, safety officers, site coordinators) work sequentially over months. This platform replaces that sequential handoff with a **fleet of AI agents** that:

1. **Observe** incoming events (a new PDF, a safety signal, a data anomaly)
2. **Reason** using LLMs grounded in domain knowledge
3. **Score their own confidence** in the output
4. **Decide autonomously** whether to execute, request human review, or escalate
5. **Act** on the decision and emit results for downstream agents
6. **Audit** every step with a tamper-evident hash chain
7. **Learn** from past episodes to improve future runs

---

## 2. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        Frontend (React)                         │
│   User Portal (trial flow)  |  Admin Dashboard (agent OS)      │
└──────────────────────────────┬──────────────────────────────────┘
                               │ REST + SSE
┌──────────────────────────────▼──────────────────────────────────┐
│                    Node.js Backend (Express)                     │
│   JWT Auth  |  Prisma ORM  |  Proxy to Python  |  Rate Limit   │
└──────────────────────────────┬──────────────────────────────────┘
                               │ HTTP
┌──────────────────────────────▼──────────────────────────────────┐
│                   Python Backend (FastAPI)                       │
│                                                                  │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────────────────┐  │
│  │ Orchestrator │──│  Event Bus   │──│  14 Specialized Agents │  │
│  │   (AI OS)    │  │(Redis Stream)│  │  (BaseAgent subclass)  │  │
│  └──────┬──────┘  └──────────────┘  └────────────────────────┘  │
│         │                                                        │
│  ┌──────▼──────┐  ┌──────────────┐  ┌────────────────────────┐  │
│  │   Policy    │  │    Memory    │  │   Gates (Human-in-     │  │
│  │   Engine    │  │  (3 types)   │  │   the-Loop)            │  │
│  └─────────────┘  └──────────────┘  └────────────────────────┘  │
│                                                                  │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────────────────┐  │
│  │   Audit     │  │  Bio NLP     │  │   External Data        │  │
│  │   Logger    │  │ (SciSpaCy +  │  │  (OpenFDA, FHIR,       │  │
│  │ (hash chain)│  │  UMLS)       │  │   ClinicalTrials.gov)  │  │
│  └─────────────┘  └──────────────┘  └────────────────────────┘  │
└──────────────────────────────┬──────────────────────────────────┘
                               │
        ┌──────────┬───────────┼───────────┬──────────┐
        │          │           │           │          │
   PostgreSQL    Redis      Qdrant      Neo4j     Ollama
   (trials,     (events,   (vector     (graph    (LLM:
    decisions,   state,     RAG for     KB)       qwen2.5:14b,
    gates,       working    knowledge)            nomic-embed)
    audit)       memory)
```

### Infrastructure (Docker Compose)

| Service | Technology | Purpose |
|---------|-----------|---------|
| `backend` | Python FastAPI | Agent orchestration, LLM reasoning, all core logic |
| `node-backend` | Express.js + Prisma | JWT authentication, API proxy, user management |
| `frontend` | React + Vite + Nginx | User trial portal and admin agent dashboard |
| `redis` | Redis 7 | Event bus (Streams), trial state, working memory |
| `qdrant` | Qdrant | Vector database for knowledge base RAG |
| `neo4j` | Neo4j 5.12 | Graph knowledge base (drug-target-disease relationships) |

---

## 3. The Agent Fleet

Every agent extends `BaseAgent`, which implements the full **OODA lifecycle**: Observe → Orient (retrieve context) → Decide → Act → Audit → Emit.

### 3.1 Agent Catalog

| # | Agent | What It Does | Computed Safety Level |
|---|-------|-------------|----------------------|
| 1 | **FDA Extractor** | Extracts FDA Form 1571/1572 fields from protocol PDFs, fills official AcroForm PDF templates | medium |
| 2 | **Protocol Designer** | Analyzes protocol text to extract endpoints, inclusion/exclusion criteria, visit schedules, feasibility metrics | low |
| 3 | **In-Silico Agent** | Runs drug-drug interaction checks, toxicity prediction, PK/PD simulation, molecular target analysis using UMLS + OpenFDA data | medium |
| 4 | **Site Selector** | Ranks investigator sites using real ClinicalTrials.gov registry data for geographic and therapeutic fit | low |
| 5 | **Patient Matcher** | Screens synthetic EHR patients against eligibility criteria using NLP; produces ranked eligibility lists with criterion-level breakdowns | high |
| 6 | **Safety Monitor** | Continuously monitors labs, vitals, adverse events for safety signals; triages by CTCAE severity; runs every 60 seconds | critical |
| 7 | **Enrollment Agent** | Prepares eConsent packets, suggests visit schedules, tracks enrollment metrics per 21 CFR 50 | high |
| 8 | **Recruitment Agent** | Generates patient-friendly summaries and outreach materials following FDA communication guidelines | low |
| 9 | **Data Quality Agent** | Continuously scans eCRF entries for anomalies (out-of-range, missing, inconsistent); auto-generates SDV queries; runs every 30 seconds | medium |
| 10 | **DSMB Agent** | Generates interim analysis summaries, futility/efficacy alerts, and adaptive trial recommendations for the Data Safety Monitoring Board | high |
| 11 | **Regulatory Agent** | Prepopulates IND submission packages, tracks regulatory checklists, compiles CSR sections per 21 CFR 312 | medium |
| 12 | **TMF Agent** | Auto-indexes Trial Master File documents per DIA TMF Reference Model, detects missing essential documents | low |
| 13 | **Post-Market Agent** | Phase IV surveillance: FAERS signal detection, real-world data analysis, REMS tracking, PSUR preparation | high |
| 14 | **Analytics Agent** | Generates TLFs (tables/listings/figures), draft CSR sections per ICH E3, KPI dashboards, CDISC-compliant outputs | low |
| 15 | **Governance Agent** | Audits all other agents for bias in patient selection, model drift, regulatory compliance, and decision quality | low |
| 16 | **De-ID Agent** | HIPAA Safe Harbor de-identification of patient data before it enters the pipeline; pseudonymization, PII vault | (utility, not in pipeline) |

### 3.2 Trait-Based Safety Classification

Rather than hardcoding safety levels, each agent declares boolean **trait flags** that describe what it actually does:

| Trait | Meaning |
|-------|---------|
| `affects_patients` | Output directly affects patient eligibility, treatment, or safety |
| `regulatory_output` | Output is a regulatory submission or compliance decision |
| `handles_pii` | Agent processes patient PII/PHI data |
| `continuous_monitor` | Agent runs as a continuous background loop |

The `safety_level` is then **computed automatically**:

| Computed Level | Rule | Example Agents |
|---------------|------|----------------|
| **critical** | continuous_monitor AND affects_patients | safety_monitor |
| **high** | 2+ traits set | patient_matcher, enrollment, dsmb, postmarket |
| **medium** | exactly 1 trait | fda_extractor, insilico, regulatory, data_quality |
| **low** | no traits | protocol_designer, site_selector, recruitment, tmf, analytics |

This means adding a new agent requires only setting its traits truthfully — the safety level and gate behavior are derived automatically.

---

## 4. The OODA Lifecycle (How Every Agent Thinks)

Every agent call follows the same 8-step lifecycle defined in `BaseAgent.run()`:

```
┌──────────┐    ┌──────────────────┐    ┌──────────┐    ┌────────────────┐
│ 1.OBSERVE│───▶│2.RETRIEVE CONTEXT│───▶│ 3.REASON │───▶│4.SCORE         │
│  (event) │    │ (working memory, │    │  (LLM +  │    │  CONFIDENCE    │
│          │    │  episodic memory,│    │  domain  │    │  (LLM + rules  │
│          │    │  knowledge base) │    │  prompt) │    │   + history)   │
└──────────┘    └──────────────────┘    └──────────┘    └───────┬────────┘
                                                                │
┌──────────┐    ┌──────────────────┐    ┌──────────┐    ┌───────▼────────┐
│ 8.EMIT   │◀───│   7.AUDIT        │◀───│ 6.ACT    │◀───│ 5.DECIDE       │
│ (publish │    │ (hash-chained    │    │(execute +│    │ (policy engine │
│  event)  │    │  audit trail +   │    │ gate if  │    │  matrix)       │
│          │    │  episodic store) │    │ needed)  │    │                │
└──────────┘    └──────────────────┘    └──────────┘    └────────────────┘
```

### Step-by-Step:

1. **Observe**: Extract event metadata (type, source agent, trial ID, payload, confidence).

2. **Retrieve Context**: Pull relevant context from three memory systems:
   - **Working Memory** (Redis): Short-term context for this agent + trial (last event, last confidence, last action)
   - **Episodic Memory** (PostgreSQL): Past decisions by this agent for similar events (up to 3 episodes)
   - **Knowledge Base** (Qdrant): Semantically relevant documents via vector search

3. **Reason**: Build a domain-specific prompt with the system prompt, context, and past episodes. If this is a rerun with user feedback, the feedback is prepended as a mandatory instruction. The LLM generates a structured response.

4. **Score Confidence**: Combine three signals into a single confidence score:
   - **LLM self-reported confidence** (extracted via regex from the response) — weight 0.5
   - **Rule-based score** (agent-specific heuristics, e.g., number of critical findings) — weight 0.3
   - **Historical accuracy** (average confidence from past episodes) — weight 0.2

5. **Decide**: The policy engine uses a **safety_level x confidence matrix** to choose an action:

   |  | confidence >= 0.95 | confidence >= 0.75 | confidence < 0.75 |
   |--|-------------------|-------------------|-------------------|
   | **low** | auto_execute | auto_execute | recommend |
   | **medium** | auto_execute | recommend | recommend |
   | **high** | recommend | recommend | escalate |
   | **critical** | escalate | escalate | escalate |

   Overrides: reruns >= 2 always escalate; hard exclusions always auto-execute.

6. **Act**: Based on the decision:
   - `auto_execute`: Run the agent's domain logic and proceed
   - `recommend`: Run the logic AND create an approval gate for human review
   - `escalate`: Same as recommend but with urgent priority
   - `defer`: Run the logic but mark as insufficient data (recovered later)

7. **Audit**: Write a hash-chained audit entry (tamper-evident) and store an episodic memory episode for future learning.

8. **Emit**: If auto-executed, publish the output event to the event bus for downstream agents.

---

## 5. The Pipeline (How a Trial Flows)

When a user uploads a protocol PDF, the orchestrator drives agents through a **phase-specific pipeline**. Each step must complete before the next begins. Within a step, agents can run in parallel.

### Phase I Pipeline (10 steps):

```
Step 1:  fda_extractor          ← Extract FDA form fields from PDF
Step 2:  protocol_designer      ← Extract criteria, endpoints, schedule
Step 3:  insilico + site_selector (parallel)  ← Drug analysis + site ranking
Step 4:  patient_matcher        ← Screen patients against criteria
Step 5:  safety_monitor         ← Initial safety assessment
Step 6:  enrollment_agent       ← Prepare eConsent + visit schedule
Step 7:  recruitment_agent      ← Generate outreach materials
Step 8:  data_quality_agent     ← Scan for data anomalies
Step 9:  regulatory_agent       ← Prepare submission package
Step 10: analytics_agent        ← Generate TLFs and KPIs
```

Phase II adds `dsmb_agent` and `tmf_agent`. Phase III adds `postmarket_agent`. Phase IV is a streamlined pipeline for post-approval surveillance.

### Auto-Phase Detection

The FDA Extractor reads the study phase from the protocol PDF. The orchestrator automatically reconfigures the pipeline to match (e.g., a Phase III protocol gets DSMB, TMF, and post-market agents added).

### Data Enrichment Between Steps

After `protocol_designer` completes, the orchestrator:
1. Runs the **De-ID Agent** to anonymize patient data (HIPAA Safe Harbor)
2. Fetches real data from external APIs (OpenFDA drug labels, FHIR patient records, ClinicalTrials.gov sites)
3. Injects this enriched, de-identified data into the payload for downstream agents

---

## 6. What Makes This "Agentic"

### 6.1 Autonomous Decision-Making

Agents don't just generate text — they **decide what to do** with their output. The policy engine matrix means a low-risk agent with high confidence will auto-execute without human intervention, while a safety-critical agent always escalates. This is not hardcoded per agent; it's computed from traits.

### 6.2 Inter-Agent Review (Feedback Loops)

Agents review each other's work. The `FEEDBACK_MATRIX` defines who reviews whom:

```
governance_agent  reviews → protocol_designer, patient_matcher, analytics_agent
safety_monitor    reviews → patient_matcher, enrollment_agent, postmarket_agent, insilico_agent
data_quality_agent reviews → patient_matcher, enrollment_agent
regulatory_agent  reviews → protocol_designer, tmf_agent, fda_extractor
```

Reviews happen at two points:
- **Inline**: Immediately after an agent completes, if the reviewer has already completed
- **Post-pipeline sweep**: After all agents finish, all reviewers run against all completed agents

If a reviewer finds issues (e.g., safety_monitor detects a patient with hard exclusions marked as eligible), it generates `AgentFeedback` with a severity. HIGH/CRITICAL severity triggers an automatic **rerun** of the target agent with the feedback injected into its prompt.

### 6.3 Three-Layer Memory System

| Memory Type | Storage | Purpose | TTL |
|------------|---------|---------|-----|
| **Working Memory** | Redis | Short-term context per agent per trial (last event, confidence, action) | 1 hour |
| **Episodic Memory** | PostgreSQL | Full decision history (input, reasoning, confidence, action, output, duration) | Permanent |
| **Knowledge Base** | Qdrant (vector DB) | Indexed documents for semantic retrieval (RAG) | Permanent |

Agents use episodic memory to **learn from past runs**. The 3 most similar past episodes are injected into the LLM prompt with the instruction: "Use these past results to refine your approach. If past confidence was low, adjust your analysis strategy accordingly."

### 6.4 Self-Correction

Three mechanisms for self-correction:

1. **User Feedback Reruns**: When a human flags an agent's output, the orchestrator reruns that agent with the feedback injected as a mandatory instruction in the prompt. The agent must address the feedback and may add new fields to its output.

2. **Inter-Agent Reruns**: When a reviewer agent finds HIGH/CRITICAL issues, the target agent is automatically rerun with the reviewer's feedback.

3. **Deferred Agent Recovery**: Agents that deferred due to low confidence are automatically rerun after all other agents complete, with enriched context from the full pipeline. If the rerun produces worse output (measured by a quality heuristic), the original output is restored.

### 6.5 Continuous Background Monitoring

Two agents run as **persistent background loops** independent of the pipeline:

- **Safety Monitor**: Polls every 60 seconds for new safety data across all active trials
- **Data Quality Agent**: Polls every 30 seconds for new eCRF entries to scan for anomalies

These agents use the same OODA lifecycle as pipeline agents but are triggered by their own polling rather than events.

### 6.6 Event-Driven Architecture

All communication between agents flows through a **Redis Streams event bus**. 26 event types are defined (protocol.uploaded, fda.extracted, patients.matched, safety.signal, etc.). The orchestrator subscribes to the stream and routes events to the appropriate agents based on trial state.

### 6.7 Human-in-the-Loop Gates

When an agent's decision is `recommend` or `escalate`, an **approval gate** is created. This gate:
- Records the agent's reasoning, evidence, and confidence
- Routes to the appropriate human role (CRA, Medical Monitor, DSMB Chair, Regulatory Affairs, etc.)
- Blocks the pipeline until resolved
- On approval: publishes a GATE_RESOLVED event and the pipeline continues
- On rejection with feedback: triggers an AGENT_RERUN event with the human's notes

### 6.8 Tamper-Evident Audit Trail

Every agent action is logged with a **hash-chained audit entry**:
```
entry_hash = SHA256(json(entry_data, sorted) + previous_hash)
```
Starting from a genesis hash, each entry's hash depends on the previous entry's hash. This creates a blockchain-like chain where any tampering is detectable by verifying the chain.

### 6.9 Conflict Resolution

When multiple agents produce conflicting recommendations, a **weighted voting system** resolves the conflict:
- Each agent has a priority (safety_monitor: 10, dsmb_agent: 9, governance_agent: 8, ...)
- Votes are weighted by `confidence * priority`
- If the margin between top two votes is narrow (< 15%), the decision is escalated to a human

---

## 7. Bio-NLP Pipeline

The platform uses **SciSpaCy with UMLS EntityLinker** for medical NLP:

- **Entity Recognition**: Extracts biomedical entities from text (drugs, diseases, procedures, molecular targets)
- **UMLS Standardization**: Maps entities to Concept Unique Identifiers (CUIs) for consistent terminology
- **TUI Classification**: Categorizes entities by UMLS Semantic Type (targets, chemicals, diseases, procedures, pathways)
- **MedDRA Coding**: Adverse events are coded using MedDRA-compatible terms via UMLS

This is used by:
- **Patient Matcher**: Standardizes eligibility criteria terms for accurate matching
- **Safety Monitor**: Standardizes adverse event narratives for signal detection
- **In-Silico Agent**: Identifies molecular targets for drug interaction analysis

---

## 8. External Data Integration

The platform integrates with real-world data sources:

| Source | What It Provides | Used By |
|--------|-----------------|---------|
| **OpenFDA** | Drug labels, adverse event reports (FAERS), drug interactions | In-Silico Agent, Post-Market Agent |
| **FHIR R4** | Synthetic patient records (demographics, conditions, medications) | Patient Matcher |
| **ClinicalTrials.gov** | Registered study sites, facility data | Site Selector |

The system operates in `mixed` mode by default: real APIs with synthetic fallback when real data is unavailable.

---

## 9. Frontend

### Two Portals

1. **User Portal** (`/user/*`): Trial-focused flow where users upload protocols, review agent outputs step-by-step, approve/flag decisions, and track trial progress.

2. **Admin Dashboard** (`/*`): Agent OS view showing the full pipeline, all agents, monitoring dashboards, approval queues, audit trails, and system settings.

### Key UI Features

- **Pipeline Stepper**: Visual progress through the agent pipeline with real-time status
- **Agent Review Bar**: Approve or flag each agent's output with feedback notes
- **Audit Banner**: Shows the audit trail for each agent step (who reviewed, when, what changed)
- **Real-time Updates**: Server-Sent Events (SSE) stream agent progress live to the browser
- **Trial Polling**: Automatic polling for trial state changes with configurable intervals
- **Auto-Advance**: Automatically navigates to the next pipeline step when the current one completes

---

## 10. Database Schema

### PostgreSQL Tables

| Table | Purpose |
|-------|---------|
| `agentic_trials` | Trial metadata, protocol data, criteria, FDA forms, pipeline state |
| `agent_decision_logs` | Episodic memory — every agent decision with full reasoning |
| `approval_gates` | Human review gates with evidence, status, resolution |
| `event_logs` | Event bus history for replay and debugging |
| `agentic_audit_trail` | Hash-chained audit entries for compliance |

### Prisma (Node.js)

The Node.js backend uses Prisma for user management, authentication, and trial ownership.

---

## 11. Configuration

Key configuration parameters (from `backend/config.py`):

| Parameter | Default | Purpose |
|-----------|---------|---------|
| `CONFIDENCE_AUTO_EXECUTE` | 0.95 | Minimum confidence for auto-execution |
| `CONFIDENCE_RECOMMEND` | 0.75 | Minimum confidence for recommendation (below = escalate for high-safety) |
| `CONFIDENCE_DEFER` | 0.50 | Below this, agent defers entirely |
| `SAFETY_MONITOR_INTERVAL` | 60s | Background safety polling interval |
| `DATA_QUALITY_INTERVAL` | 30s | Background data quality polling interval |
| `OLLAMA_MODEL` | qwen2.5:14b | LLM for reasoning |
| `OLLAMA_EMBED_MODEL` | nomic-embed-text | Embedding model for vector search |
| `MAX_RERUNS` | 2 | Maximum times an agent can be rerun before forced escalation |

---

## 12. How to Run

```bash
# Clone and start all services
docker compose up -d

# Services will be available at:
# Frontend:     http://localhost (via Nginx)
# Node API:     http://localhost:4500
# Python API:   http://localhost:8301
# Redis:        localhost:6385
# Qdrant:       localhost:6340
# Neo4j:        localhost:7480 (browser), localhost:7690 (bolt)
```

### Typical Workflow

1. Log in at the frontend
2. Click "New Trial" and upload a protocol PDF
3. Watch agents process the trial in real-time via SSE
4. Review and approve/flag agent outputs at each step
5. View the completed trial with all agent outputs, audit trail, and analytics

---

## 13. Summary: Why This Is Agentic

| Property | How It's Implemented |
|----------|---------------------|
| **Autonomy** | Agents decide their own actions via the policy engine matrix — no human needed for low-risk, high-confidence decisions |
| **Reasoning** | Every agent uses LLM reasoning with domain-specific prompts, grounded in retrieved context |
| **Memory** | Three-layer memory (working, episodic, knowledge base) enables learning from past decisions |
| **Self-Correction** | User feedback reruns, inter-agent review reruns, and deferred agent recovery |
| **Collaboration** | 14 agents work together via event bus, with 4 reviewer agents auditing others' work |
| **Continuous Monitoring** | Safety and data quality agents run persistent background loops |
| **Human-in-the-Loop** | Approval gates with role-based routing ensure humans review safety-critical decisions |
| **Audit & Compliance** | Hash-chained audit trail, HIPAA de-identification, 21 CFR 312 regulatory tracking |
| **Adaptability** | Auto-phase detection reconfigures the pipeline; trait-based safety levels adapt gate behavior |
| **Event-Driven** | Redis Streams event bus decouples agents; any agent can trigger any other via events |
