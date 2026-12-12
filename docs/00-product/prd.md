# Product Requirements Document (PRD) — FlowPilot AI (MVP)

## 1. Overview & Objectives
FlowPilot AI is a multi-tenant SaaS operations copilot built initially for **UAE AC Maintenance companies**. Its primary MVP objective is to reduce enquiry-to-booking friction while maintaining **strict tenant isolation**, **grounded RAG answers**, and **mandatory human approval** before operational state changes.

### Core Architectural Principle
The **Node.js + Express backend** is the single source of truth for business logic, authorization, and MongoDB persistence. The **Python + FastAPI AI service** handles document extraction, embeddings, RAG retrieval, and LangGraph orchestration—and **never writes directly to MongoDB**.

---

## 2. AC Maintenance Domain Data Model (Product Specification)

Every tenant-owned business document in MongoDB must enforce `tenantId: ObjectId` derived exclusively from the authenticated user's organization context (never trusted from request payloads).

### 2.1 Customer Profile
- `tenantId`: ObjectId (required, indexed)
- `fullName`: string
- `phone`: string (validated UAE mobile/landline format, e.g. `+971 5X XXX XXXX`)
- `email`: string (optional)
- `address`: `{ emirate: "Dubai", area: string, buildingOrCommunity: string, unitNumber: string }`
- `amcStatus`: `NONE | ACTIVE | EXPIRED`
- `amcTier`: `SILVER | GOLD | null`

### 2.2 Service Availability / Zone Rule
- `tenantId`: ObjectId (required, indexed)
- `zoneName`: string (e.g., `Al Barsha`, `Dubai Marina`, `JLT`, `Downtown`, `Business Bay`, `JVC`, `Mirdif`)
- `isCovered`: boolean
- `timeWindows`: `MORNING (09:00–13:00)` | `AFTERNOON (13:00–17:00)` | `EVENING (17:00–20:00)` (`Asia/Dubai`)
- `maxDailySlotsPerWindow`: number
- `bookedCount`: number (used deterministically by `check_service_availability`)

### 2.3 Service Request
- `tenantId`: ObjectId (required, indexed)
- `requestNumber`: string (tenant-unique, e.g., `SR-2026-0042`)
- `customerId`: ObjectId
- `conversationId`: ObjectId (optional if created manually)
- `acType`: `SPLIT | CENTRAL_DUCTED | CHILLER | WINDOW | UNKNOWN`
- `issueCategory`: `NOT_COOLING | WATER_LEAK | STRANGE_NOISE | BAD_ODOR | ROUTINE_SERVICE | THERMOSTAT_ISSUE | AMC_ENQUIRY`
- `urgency`: `EMERGENCY | HIGH | NORMAL`
- `location`: `{ area, buildingOrCommunity, unitNumber }`
- `preferredDate`: ISODate (`Asia/Dubai`)
- `preferredWindow`: `MORNING | AFTERNOON | EVENING`
- `estimatedCalloutAED`: number (grounded from company rate card, never fabricated)
- `pricingNote`: string (optional rate card reference)
- `amcCovered`: boolean
- `status`: `DRAFT_PENDING_APPROVAL | APPROVED | SCHEDULED | IN_PROGRESS | COMPLETED | REJECTED | CANCELLED`
- `source`: `MANUAL | AI_DRAFTED`
- `approvalMeta`: `{ proposedByAgentRunId?, reviewedByUserId?, reviewedAt?, rejectionReason? }`

### 2.4 Enquiry / Conversation
- `tenantId`: ObjectId (required, indexed)
- `customerId`: ObjectId (nullable until identified)
- `channel`: `WEB_SIMULATOR` (MVP)
- `aiClassification`: `{ intent, urgency, confidence, missingFields[] }`
- `status`: `OPEN | AWAITING_CUSTOMER_INFO | PENDING_APPROVAL | RESOLVED`

---

## 3. Dependency-Ordered MVP Epics

| Order | Epic | Scope Summary |
| :--- | :--- | :--- |
| **Epic 1** | **Multi-Tenant Core & UAE Defaults** | JWT auth, org onboarding (`AED`, `Asia/Dubai`), RBAC, `tenantId` repository enforcement, audit logs, isolation tests. |
| **Epic 2** | **Knowledge Base & Async Ingestion** | Upload API, MIME/size validation, S3-compatible tenant-prefixed storage (`RustFS`/`Backblaze B2`), BullMQ worker, Python extraction/chunking/embedding, Qdrant indexing with `tenantId` payload, retry & vector-clean delete. |
| **Epic 3** | **Grounded RAG Copilot (Read-Only)** | Employee Q&A endpoint, mandatory Qdrant `tenantId` filter, document + page citations, strict abstention when unsupported, conversation history. |
| **Epic 4** | **Core Business Ops (Non-AI CRUD)** | Manual CRUD for Customers (`+971`), Availability Zones/Slots, Service Requests (`POST/GET/PATCH`), and Operational Dashboard. **Must operate 100% independently of AI.** |
| **Epic 5** | **Controlled AI Agent & Human Approval** | LangGraph workflow: intent/entity extraction, missing-field detection, typed Node.js tools (`search_knowledge_base`, `check_service_availability`, `create_service_request_draft`), interrupt/resume for Coordinator approval. |
| **Epic 6** | **AI Evaluation, Security & Monitoring** | 32-case automated eval suite (`ai-evaluation.md`), OWASP 2026 threat guardrails (`threat-model.md`), Langfuse token/latency/error telemetry & rate limits. |

---

## 4. Key Non-Functional Requirements
- **Tenant Isolation:** Zero cross-tenant reads or writes across MongoDB, Qdrant, object storage, and LangGraph state.
- **Graceful Degradation:** If the Python AI service or LLM provider is unavailable, Coordinators can still view conversations and create/manage Service Requests manually.
- **Localization Readiness:** UTF-8 storage for English/Arabic text, `Asia/Dubai` timestamps, `AED` monetary display, UAE `+971` phone validation, and RTL-compatible layout structure.
- **Compliance Discipline:** Synthetic data only during development; third-party LLM data-handling policies documented before any production onboarding.
