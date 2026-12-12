# User Stories & Acceptance Criteria — FlowPilot AI (MVP)

## Epic 1: Multi-Tenant Core & UAE Defaults

### US-1.1 — Organization Onboarding & Authentication
**As a** Business Owner, **I want** to register my organization and log in with JWT + refresh tokens **so that** my company operates in an isolated workspace.
- **Acceptance Criteria:**
  - Organization is created with default currency `AED` and timezone `Asia/Dubai`.
  - Registering user is assigned the `Business Owner` role.
  - Passwords are securely hashed; access tokens are short-lived and refresh token rotation works.
  - Authenticated requests attach `tenantId` and `role` to the request context.

### US-1.2 — Employee Invites & Role-Based Authorization
**As a** Business Admin, **I want** to invite staff and assign roles (`Business Admin`, `Support Agent`, `Viewer`) **so that** employees only access authorized features.
- **Acceptance Criteria:**
  - `Support Agent` receives `403 Forbidden` when attempting Knowledge Base upload/delete or organization settings changes.
  - `Viewer` receives `403 Forbidden` on all state-mutating endpoints.

### US-1.3 — Strict Tenant Isolation
**As a** Platform Owner, **I want** every repository query and storage path to derive `tenantId` solely from the authenticated user's organization context **so that** Tenant A can never access Tenant B's data.
- **Acceptance Criteria:**
  - Any `tenantId` passed in request bodies or query parameters is ignored or rejected if mismatched.
  - Querying a Service Request, Customer, or Document belonging to another tenant returns `403`/`404`.
  - Automated cross-tenant isolation integration tests pass in CI.

---

## Epic 2: Knowledge Base & Async Document Processing

### US-2.1 — Document Upload, Validation & Status Tracking
**As a** Business Admin, **I want** to upload company service PDFs/DOCX/TXT files and track ingestion status **so that** the AI uses up-to-date company policies.
- **Acceptance Criteria:**
  - System validates allowed MIME types and maximum file size before storing.
  - Uploaded file is stored under `tenants/{tenantId}/documents/`.
  - Document enters `UPLOADED` → `VALIDATING` → `PROCESSING` → `CHUNKING` → `EMBEDDING` → `INDEXING` → `COMPLETED` (or `FAILED`).
  - Text extraction runs asynchronously via BullMQ + Python FastAPI and preserves `pageNumber` metadata.
  - Admin can view live status and trigger a **Retry** for `FAILED` jobs.

### US-2.2 — Clean Document Deletion
**As a** Business Admin, **I want** deleted documents removed from object storage and Qdrant **so that** outdated rates or policies are never retrieved.
- **Acceptance Criteria:**
  - Deleting a document removes the S3-compatible file, removes/archives the MongoDB record, and deletes all Qdrant points matching `{ tenantId, documentId }`.

---

## Epic 3: Grounded RAG AI Assistant

### US-3.1 — Cited Policy & Pricing Q&A
**As a** Support Agent, **I want** to ask the AI Assistant questions about AC services, warranties, and fees **so that** I answer customers accurately without manually searching PDFs.
- **Acceptance Criteria:**
  - Qdrant retrieval strictly applies `{ tenantId }` filter.
  - Responses include source citations (`documentName`, `pageNumber`).
  - Conversation history persists per tenant.

### US-3.2 — Safe Abstention
**As a** Support Agent, **I want** the AI Assistant to abstain when information is missing from our documents **so that** it never fabricates AED prices or unsupported services.
- **Acceptance Criteria:**
  - Out-of-scope questions (e.g., plumbing) or missing pricing details produce an explicit abstention statement without invented numbers.

---

## Epic 4: Core Business Operations (Independent of AI)

### US-4.1 — Customer & Dubai Service Availability Management
**As a** Business Admin or Support Agent, **I want** to manage customer profiles and Dubai service zone slots **so that** operational scheduling works deterministically.
- **Acceptance Criteria:**
  - Customer phone numbers are validated against UAE `+971` format.
  - Service availability rules support Dubai zones and `MORNING` / `AFTERNOON` / `EVENING` windows in `Asia/Dubai`.

### US-4.2 — Manual Service Request CRUD & Operational Dashboard
**As a** Support Agent, **I want** to create, view, filter, and update Service Requests (`POST/GET/PATCH /api/service-requests`) **so that** the business operates even if AI services are offline.
- **Acceptance Criteria:**
  - Full lifecycle (`APPROVED` → `SCHEDULED` → `IN_PROGRESS` → `COMPLETED` / `CANCELLED`) functions with zero dependency on Python FastAPI.
  - Dashboard displays Service Request counts by status/urgency alongside AI token/error metrics.

---

## Epic 5: Controlled AI Agent & Human-in-the-Loop Approval

### US-5.1 — Enquiry Triage & Deterministic Tool Calling
**As a** Support Agent, **I want** the AI agent to classify enquiries, extract AC details, identify missing fields, and check real slot availability **so that** requests are ready for quick review.
- **Acceptance Criteria:**
  - Agent outputs schema-validated JSON (`acType`, `issueCategory`, `urgency`, `missingFields[]`).
  - Agent invokes strictly scoped tools (`search_knowledge_base`, `check_service_availability`, `create_service_request_draft`).
  - Python AI service never writes directly to MongoDB.

### US-5.2 — Human Approval Gate
**As a** Support Agent, **I want** to review, edit, approve, or reject AI-proposed Service Request drafts **so that** no unverified booking reaches technicians.
- **Acceptance Criteria:**
  - Drafts are saved as `DRAFT_PENDING_APPROVAL` and LangGraph persists state at an interrupt point.
  - Clicking **Approve** (with or without field edits) validates rules via Node.js, transitions status to `APPROVED`, and records `reviewedByUserId` + timestamp.
  - Clicking **Reject** records the reason and creates no active booking.

---

## Epic 6: AI Evaluation, Security & Monitoring

### US-6.1 — Automated AI Eval & Security Regression Suite
**As a** Product Owner, **I want** automated evaluation and security probes run whenever prompts, retrieval settings, or models change **so that** quality never silently regresses.
- **Acceptance Criteria:**
  - All 32 cases in `docs/03-ai/ai-evaluation.md` execute reproducibly and enforce release gate thresholds.

### US-6.2 — AI Observability & Usage Budgets
**As a** Business Owner, **I want** token consumption, latency, and AI errors tracked per tenant **so that** operational costs stay predictable.
- **Acceptance Criteria:**
  - Every RAG and agent run emits Langfuse traces and records per-tenant token counts and error events.
