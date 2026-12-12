# System Overview & C4 Architecture — FlowPilot AI

## 1. Architectural Principles
1. **Single Source of Truth:** The **Node.js + Express (`services/api`)** service owns authentication, RBAC, MongoDB persistence, and all business rule validation.
2. **Isolated AI Compute:** The **Python + FastAPI (`services/ai-service`)** service owns document parsing, embeddings, Qdrant retrieval, and LangGraph workflows—and **never writes directly to MongoDB**.
3. **4-Layer Multi-Tenancy:** `tenantId` is derived strictly from verified JWT context and enforced across: (a) API middleware, (b) MongoDB repository queries, (c) Qdrant payload filters, and (d) S3-compatible object keys (`tenants/{tenantId}/...`).
4. **Zero-Cost Local & Portable Cloud Stack:** Local Docker Compose runs MongoDB, Redis, Qdrant, **RustFS** (S3-compatible), and Langfuse; production/demo swaps `.env` endpoints to Atlas, Upstash, Qdrant Cloud, and Backblaze B2 / Cloudflare R2 with zero code changes.

---

## 2. C4 Level 1 — System Context Diagram

```mermaid
flowchart LR
    Owner[Business Owner / Admin] -->|Configures org, uploads AC docs| FlowPilot[FlowPilot AI Platform]
    Agent[Dispatch Coordinator / Support Agent] -->|Triages inbox, asks RAG, approves drafts| FlowPilot
    Customer[End Customer - Web Simulator in MVP] -->|Submits AC enquiries| FlowPilot

    FlowPilot -->|Inference & embeddings| LLM[Free-Tier / OpenAI-Compatible LLM\nGemini Flash / Groq]
    FlowPilot -->|Document binaries| Storage[S3-Compatible Object Storage\nRustFS local / Backblaze B2 or R2]
    FlowPilot -->|Traces, latency, token metrics| Observability[Langfuse Observability]
```

---

## 3. C4 Level 2 — Container Diagram

```mermaid
flowchart TB
    Web["React + TypeScript + Tailwind\nRedux Toolkit + RTK Query\n(apps/web)"]
    API["Node.js + Express + TypeScript\nAuth, RBAC, Business APIs, BullMQ Producer\n(services/api)"]
    Worker["BullMQ Background Worker\nAsync Document Ingestion Orchestrator"]
    AI["Python + FastAPI\nDoc Extraction, RAG, LangGraph Agent\n(services/ai-service)"]

    Mongo[("MongoDB\nBusiness Data + Audit Logs +\nLangGraph Checkpoints")]
    Redis[("Redis\nBullMQ Queues, Rate Limits,\nToken Budgets")]
    Qdrant[("Qdrant Vector DB\nTenant-Partitioned Chunks")]
    S3[("S3-Compatible Storage\nRustFS / Backblaze B2 / R2")]
    LLM["LLM API\nGemini Flash / Groq"]
    Langfuse["Langfuse\nTraces & Evals"]

    Web -->|HTTPS REST + JWT| API
    API --> Mongo
    API --> Redis
    API --> S3
    API -->|Enqueue jobs| Redis
    Redis --> Worker
    Worker -->|Internal HTTP| AI
    API -->|Internal HTTP| AI
    AI -->|Read PDFs| S3
    AI --> Qdrant
    AI --> LLM
    AI --> Langfuse
    AI -->|Validated Tool Callbacks| API
```

---

## 4. C4 Level 3 — Service Boundaries & Components

### `services/api` (Node.js + Express + TypeScript)
- **Auth & Tenant Middleware:** Verifies JWT access/refresh tokens, injects `{ userId, tenantId, role }` into request scope.
- **RBAC Guard:** Enforces role permissions (`Business Owner`, `Business Admin`, `Support Agent`, `Viewer`).
- **Domain Modules:** `organizations`, `users`, `documents`, `customers`, `availability`, `conversations`, `service-requests`, `dashboard`, `audit-logs`.
- **Tenant-Aware Repository Base:** Forces `{ tenantId }` predicate on every read, update, and delete.
- **Internal Tool Gateway:** Exposes authenticated `/internal/v1/tools/*` endpoints for Python LangGraph tools (availability lookup, customer lookup, draft creation).

### `services/ai-service` (Python + FastAPI)
- **Ingestion Pipeline:** Downloads document from S3-compatible store → extracts text with `pageNumber` → cleans & chunks → embeds → upserts into Qdrant with `{ tenantId, documentId, pageNumber }`.
- **RAG Engine:** Embeds query → Qdrant filtered search (`tenantId == X`) → similarity threshold check → grounded generation with citations or explicit abstention.
- **LangGraph Agent:** Runs intent/entity extraction, missing-field detection, tool invocation against `services/api`, and persists state at `interrupt()` for Human-in-the-Loop approval.
- **Telemetry & Guardrails:** Pydantic strict output schemas, recursion limits, prompt delimiter isolation, and Langfuse instrumentation.
