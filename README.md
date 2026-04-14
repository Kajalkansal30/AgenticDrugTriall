# Clinical Trial Automation Platform

**What if setting up a clinical trial took minutes instead of months?**

That's exactly what this platform does. You upload a clinical trial protocol (a PDF document), and a team of 16 AI agents gets to work — filling out FDA forms, checking drug safety, finding the right patients, preparing paperwork, and making sure everything meets regulations. All of it happens on your own servers, so sensitive medical data never leaves your hands.

---

## Why Does This Exist?

Starting a clinical trial is painfully slow. It usually takes **3 to 4 months** of manual effort:

- Someone has to read a 100+ page protocol document, line by line.
- FDA forms have to be filled out by hand.
- Researchers dig through thousands of medical papers looking for drug safety information.
- Patient charts get reviewed one at a time to see who qualifies.
- Regulatory, clinical, and data teams pass documents back and forth, waiting on each other.

All of this delays treatments that could save lives — and costs millions of dollars per trial.

**We built this to fix that.**

---

## What Does It Actually Do?

You upload a protocol PDF, and the platform handles the rest:

1. **Fills out FDA forms automatically** — Forms 1571 (IND application) and 1572 (Investigator statement) get populated from the protocol.
2. **Checks if the drug is safe** — Runs toxicity predictions, drug interaction checks, and simulates how the drug behaves in the body.
3. **Searches the medical literature** — Pulls relevant research from over 10,000 PubMed papers and maps out biological targets.
4. **Figures out who qualifies** — Uses medical NLP to extract eligibility criteria and screen patients, explaining *why* each person does or doesn't qualify.
5. **Prepares enrollment materials** — Consent forms, visit schedules, and recruitment outreach, all generated automatically.
6. **Keeps watch in the background** — Safety and data quality agents run continuously, catching problems early.
7. **Logs everything** — A tamper-proof audit trail tracks every decision, every action, every approval — ready for regulatory review.

---

## What Makes This Different?

### Your data stays with you. Period.

The AI runs entirely on open-source models (Qwen 2.5 and Llama 3.1) through Ollama on your own hardware. There are no cloud API calls. No data leaves your servers. This makes it suitable for HIPAA-compliant environments and even air-gapped networks.

### These agents actually think for themselves

This isn't just an LLM answering questions. Each agent follows a structured decision process (Observe, Orient, Decide, Act), scores its own confidence, and decides what to do next:

- **Confident and low-risk?** The agent acts on its own.
- **Not sure or high-stakes?** It flags the decision for a human to review.
- **Critical safety issue?** It escalates immediately.

Agents also review each other's work. If one agent finds a problem with another's output, it triggers an automatic redo with feedback.

### Three layers of memory

- **Short-term** (Redis) — What's happening right now in this trial.
- **Long-term** (PostgreSQL) — Full history of every decision ever made.
- **Knowledge base** (Qdrant) — Searchable documents for context retrieval.

---

## The 16 Agents

Every agent is a specialist. Here's what each one does:

| Agent | Job | Risk Level |
|-------|-----|------------|
| **FDA Extractor** | Reads the protocol PDF and fills out FDA forms | Medium |
| **Protocol Designer** | Pulls out endpoints, eligibility criteria, visit schedules | Low |
| **In-Silico Agent** | Drug safety — toxicity, interactions, how the drug moves through the body | Medium |
| **Site Selector** | Ranks clinical trial sites using real ClinicalTrials.gov data | Low |
| **Patient Matcher** | Screens patients against criteria and explains every decision | High |
| **Safety Monitor** | Watches for safety signals around the clock (checks every 60 seconds) | Critical |
| **Enrollment Agent** | Builds consent packets and visit schedules | High |
| **Recruitment Agent** | Writes patient-friendly summaries and outreach materials | Low |
| **Data Quality Agent** | Scans for data errors and missing entries (checks every 30 seconds) | Medium |
| **DSMB Agent** | Prepares interim analyses and early stopping recommendations | High |
| **Regulatory Agent** | Assembles the IND submission package | Medium |
| **TMF Agent** | Organizes the Trial Master File and flags missing documents | Low |
| **Post-Market Agent** | Phase IV surveillance — watches for problems after approval | High |
| **Analytics Agent** | Generates tables, figures, and reports | Low |
| **Governance Agent** | Audits all the other agents for bias, drift, and compliance | Low |
| **De-ID Agent** | Strips personal information from patient data (HIPAA Safe Harbor) | Utility |

Risk levels aren't hardcoded — they're computed from traits like "affects patients" or "handles personal health info." More traits = higher risk = more human oversight.

---

## How It's Built

```
┌──────────────────────────────────────────────────────┐
│              Frontend (React + Tailwind)              │
│                  User Portal                         │
└─────────────────────┬────────────────────────────────┘
                      │
┌─────────────────────▼────────────────────────────────┐
│           Node.js API Gateway (Express)               │
│       Login/auth, database access, request routing    │
└─────────────────────┬────────────────────────────────┘
                      │
┌─────────────────────▼────────────────────────────────┐
│            Python Backend (FastAPI)                    │
│                                                       │
│   Orchestrator ──▶ Event Bus ──▶ 16 AI Agents         │
│   Policy Engine    Memory         Audit Logger        │
│   Bio NLP          External APIs  Human Review Gates  │
└─────────────────────┬────────────────────────────────┘
                      │
      ┌───────┬───────┼───────┬────────┐
      │       │       │       │        │
  PostgreSQL Redis  Qdrant  Neo4j   Ollama
  (records)  (events) (search) (graph) (AI models)
```

### Tech at a glance

| What | Technology |
|------|-----------|
| **Frontend** | React 18, Vite, Material UI, Tailwind CSS, Recharts |
| **API layer** | Express.js, Prisma ORM, JWT authentication |
| **Backend** | FastAPI, Python 3.11, SQLAlchemy |
| **AI models** | Ollama + Qwen 2.5 (14B) for reasoning, nomic-embed-text for search |
| **Medical NLP** | SciSpaCy, UMLS EntityLinker (3M+ medical concepts) |
| **Drug analysis** | RDKit (molecular analysis), PubChem (drug lookups), OpenFDA (safety data) |
| **Databases** | PostgreSQL, Redis, Qdrant (vectors), Neo4j (knowledge graph) |
| **Orchestration** | LangGraph + custom event-driven orchestrator |
| **Deployment** | Docker Compose with NVIDIA GPU passthrough |

---

## How Decisions Get Made

Every agent follows the same process:

1. **Observe** — Receive an event (like "protocol uploaded").
2. **Gather context** — Check short-term memory, past decisions, and the knowledge base.
3. **Reason** — Use the LLM with a domain-specific prompt to analyze the situation.
4. **Score confidence** — Rate how sure it is about the answer (0 to 1).
5. **Decide** — A policy engine checks confidence against the agent's risk level to determine: act automatically, recommend for human review, or escalate.
6. **Act** — Execute the task (and pause for human approval if needed).
7. **Log** — Record everything in a tamper-proof audit trail.
8. **Notify** — Publish an event so the next agent in line can start.

### When does a human need to step in?

|  | Very confident (95%+) | Fairly confident (75%+) | Less confident (<75%) |
|--|----------------------|------------------------|----------------------|
| **Low risk** | Runs automatically | Runs automatically | Suggests for review |
| **Medium risk** | Runs automatically | Suggests for review | Suggests for review |
| **High risk** | Suggests for review | Suggests for review | Escalates urgently |
| **Critical** | Always escalates | Always escalates | Always escalates |

---

## What Makes AgenticTrial "Agentic"

### 1. OODA Loop Architecture (Observe → Orient → Decide → Act)

Every agent follows a cognitive loop, not just an API call:

```
Observe  →  Reason  →  Decide  →  Act  →  Audit
```

- **Observe**: Agent receives an event, enriches it with working memory, episodic memory, and knowledge base context.
- **Reason**: Agent calls the LLM with a structured prompt, gets back structured JSON reasoning.
- **Decide**: A policy engine evaluates confidence + safety level to choose: auto-execute, recommend (human gate), escalate, or defer.
- **Act**: Agent executes its domain task, optionally creating an approval gate for human review.
- **Audit**: Every decision is logged with full provenance — who, what, why, confidence, duration.

This is not "call GPT and return the answer." Each agent makes a decision about its own output before acting.

### 2. Multi-Agent Collaboration (Not Just a Pipeline)

Agents don't just run in sequence — they review each other's work:

- **safety_monitor** reviews patient_matcher output for safety concerns (patients with hard exclusions marked eligible).
- **data_quality_agent** reviews patient_matcher and enrollment_agent for data completeness (missing fields, inconsistencies).
- **regulatory_agent** reviews fda_extractor, protocol_designer, and tmf_agent for regulatory compliance.
- **governance_agent** reviews protocol_designer and patient_matcher for bias and ethical compliance.

This is agent-to-agent feedback — one agent can flag another agent's output and trigger a rerun with corrective feedback, without human intervention.

### 3. Memory Systems (Agents Learn and Remember)

Three layers of memory:

- **Working Memory** (Redis): Short-term context per agent per trial — last event, last confidence, last action. Agents use this to avoid redundant work.
- **Episodic Memory** (PostgreSQL): Agents recall similar past episodes. If the fda_extractor ran on a similar protocol before, it retrieves that episode to improve reasoning.
- **Knowledge Base** (Qdrant): Domain knowledge retrieved via semantic search — agents query relevant medical/regulatory knowledge before reasoning.

Agents don't start from zero each time. They recall past experience and use it.

### 4. Autonomous Decision-Making with Human-in-the-Loop

The policy engine makes a dynamic decision per agent per run:

- **High confidence + low risk** → auto-execute (no human needed)
- **Moderate confidence** → recommend (create gate, ask human)
- **Safety-critical** → escalate (urgent human review)
- **Low confidence** → defer (proceed with warning)

This is not "always ask the human" or "never ask the human." The system autonomously decides when it needs help based on its own confidence assessment.

### 5. Self-Correction via Feedback Loops

When a human flags an agent's output:

1. The agent is removed from completed.
2. The feedback note is injected into the rerun payload.
3. The agent re-runs with the feedback as additional context.
4. The new result replaces the old one.
5. If it fails again, the policy engine escalates (rerun count >= 2 → force human review).

Agents also self-correct via inter-agent feedback — safety_monitor can trigger a patient_matcher rerun without any human involvement.

### 6. Event-Driven Orchestration (Not Script-Driven)

The orchestrator doesn't run a hardcoded script. It:

- Listens to a Redis event bus for events.
- Dynamically determines which agent runs next based on the current pipeline state.
- Runs parallel agents when dependencies allow (insilico + site_selector run simultaneously).
- Handles recovery — deferred agents are re-attempted after more data arrives.
- Runs a post-pipeline review sweep where reviewer agents check all outputs after the pipeline completes.

### 7. Continuous Background Monitoring

safety_monitor and data_quality_agent run as continuous background loops (every 60s and 30s respectively), independently scanning for:

- New adverse events
- Data anomalies
- Safety signals

They can create gates or trigger reruns at any time, not just when explicitly called. This is autonomous monitoring behavior.

### Why This Is Agentic, Not Just "AI Automation"

| Capability | Simple Automation | This System |
|-----------|------------------|-------------|
| **Decision-making** | Hardcoded rules | Dynamic policy engine with confidence-based decisions |
| **Memory** | Stateless | Working memory + episodic memory + knowledge base |
| **Collaboration** | Sequential pipeline | Agents review and correct each other |
| **Human interaction** | Always or never | Autonomously decides when to involve humans |
| **Error recovery** | Fail and stop | Self-correction via feedback loops + reruns |
| **Monitoring** | On-demand | Continuous autonomous background scanning |
| **Learning** | None | Episodic recall of similar past runs |

Each agent is an autonomous reasoning entity that observes, thinks, decides, and acts — and the system as a whole exhibits emergent collaborative behavior through inter-agent communication, shared memory, and feedback loops.

---

## Where the Data Comes From

The platform pulls real-world data from trusted sources:

| Source | What it provides |
|--------|-----------------|
| **OpenFDA** | Drug labels, adverse event reports, interaction data |
| **FHIR R4** | Patient records (demographics, conditions, medications) |
| **ClinicalTrials.gov** | Registered trial sites and facility data |
| **PubChem** | Drug molecular structures |
| **PubMed** | Biomedical research papers |
| **HGNC / UniProt** | Gene and protein validation |

If a real data source is unavailable, the system falls back to synthetic data so the pipeline keeps running.

---

## Patient Privacy

| What we do | How it works |
|------------|-------------|
| **Replace patient IDs** | Original IDs become anonymized codes (like `PAT_A3F29B`) |
| **Generalize ages** | Exact birthdates become ranges like "40–50" |
| **Remove locations** | City names get replaced with "REDACTED" |
| **Separate personal info** | Real names and details live in a locked vault, separate from everything else |
| **Keep AI local** | All AI processing happens on your servers — nothing goes to the cloud |
| **Prove integrity** | Every document gets a digital fingerprint (SHA-256 hash) that's verified throughout |

---

## Getting Started

### What you'll need

- **Docker & Docker Compose**
- **An NVIDIA GPU** with CUDA 12.4+ drivers (for running the AI models)
- **Ollama** installed on your machine
- **A PostgreSQL database** (set the connection string in your `.env` file)

### Setup

```bash
# 1. Clone the repository
git clone https://github.com/veersatech/hackathon-XeroLatency-2.0.git
cd hackathon-XeroLatency-2.0

# 2. Set up your environment
cp .env.example .env
# Open .env and fill in your database URL, Neo4j password, etc.

# 3. Download the AI models (this might take a while the first time)
ollama pull qwen2.5:14b
ollama pull nomic-embed-text

# 4. Start everything
docker compose up -d
```

### Once it's running

| What | Where to find it |
|------|-----------------|
| **The app** | http://localhost:3200/agentictrial/ |
| **Node API** | http://localhost:4500 |
| **Python API** | http://localhost:8301 |
| **Neo4j browser** | http://localhost:7480 |
| **Vector search** | http://localhost:6340 |

### Your first trial

1. Open the app and log in.
2. Click **"New Trial"** and upload a protocol PDF.
3. Watch the agents work in real-time — status updates stream in as each agent finishes.
4. Review what the agents produced and approve or flag anything that needs attention.
5. Export the completed trial setup — FDA forms, patient lists, safety reports, and audit logs.

---

## Who Is This For?

- **Pharma companies** running clinical trials at any phase (I through IV)
- **Hospitals and research centers** managing clinical studies
- **Trial coordinators** who spend weeks on regulatory paperwork
- **Contract research organizations (CROs)** juggling multiple trial sites
- **Academic medical centers** running investigator-initiated studies

---

## The Bottom Line

| | The old way | With this platform |
|--|------------|-------------------|
| **Setup time** | 3–4 months | Minutes |
| **Manual work** | 100+ hours per trial | Near zero |
| **Drug safety review** | Days of searching literature | Instant analysis |
| **Patient screening** | Weeks of chart review | Automated with explanations |
| **Data privacy** | Cloud API risk | Everything stays on-premise |
| **Audit trail** | Manual logs | Cryptographic, tamper-proof |

---

*One upload. A few minutes. Your trial is ready.*
