# AGENTS.md — Repository Guidance for AI Coding Assistants

## Project Overview
**FlowPilot AI** is a multi-tenant AI Business Operations Copilot targeting UAE SMEs (initial domain: **Dubai AC Maintenance**).
Read the authoritative specifications before implementing features:
- Product & Scope: `docs/00-product/prd.md`, `docs/00-product/mvp-scope.md`
- Workflows & Stories: `docs/01-requirements/business-workflows.md`, `docs/01-requirements/user-stories.md`
- Architecture & ADRs: `docs/02-architecture/system-overview.md`, `docs/02-architecture/database-design.md`, `docs/02-architecture/adr/`
- AI Contract & Evals: `docs/05-api/internal-ai-api.md`, `docs/03-ai/ai-evaluation.md`
- Security: `docs/04-security/threat-model.md`

## Architecture Boundaries (Non-Negotiable)
1. **Strict Service Separation:** `services/api` (Node.js + Express + TS) owns Auth, RBAC, MongoDB persistence, and business rules. `services/ai-service` (Python + FastAPI) owns PDF extraction, embeddings, Qdrant retrieval, and LangGraph—and **never writes directly to MongoDB for business mutations**.
2. **Multi-Tenancy:** Derive `tenantId` solely from verified JWT/auth context, never from request body or LLM tool arguments. Enforce `tenantId` in every MongoDB repository query, Qdrant filter, and S3 key (`tenants/{tenantId}/...`).
3. **Human-in-the-Loop:** AI agents may only create `DRAFT_PENDING_APPROVAL` service requests via `services/api` internal tools and must pause (`interrupt()`) until explicit Coordinator approval.
4. **UAE Defaults & Synthetic Data:** Default currency `AED`, timezone `Asia/Dubai`, UAE phone `+971`. Use 100% synthetic customer data during development.

## Engineering Workflow & Commands
Follow `Analyse -> Plan -> Implement (small units) -> Test -> Review -> Document -> Commit`.
- Root JS/TS checks: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`
- Python AI service checks (inside `services/ai-service`): `ruff check .`, `pytest`
