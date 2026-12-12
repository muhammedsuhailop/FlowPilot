# FlowPilot AI

**AI-Powered Business Operations Copilot** — Initial Domain: **UAE Facilities Management / AC Maintenance**

## Current Milestone
- **Completed:** `M0` (Product Discovery), `M1` (Requirements, Evals & Threat Model), `M2` (Architecture, ADRs & Technical Spikes POC 1–4), `M3` (Docker-Ready Monorepo & CI Scaffolding)
- **In progress:** `M4` (Authentication, Organizations, RBAC & Multi-Tenant Isolation): MongoDB data layer, tenant isolation, register/login/refresh/logout, request authentication, RBAC, rate limits, and invites/user management done

## Monorepo Layout
- `apps/web` — React + TypeScript + Vite + Tailwind CSS + Redux Toolkit / RTK Query
- `services/api` — Node.js + Express + TypeScript (Auth, RBAC, Business APIs, BullMQ)
- `services/ai-service` — Python + FastAPI (PDF extraction, embeddings, Qdrant RAG, LangGraph)
- `packages/shared-types` — Shared TypeScript domain contracts and UAE defaults
- `infrastructure/docker` — Production/dev Dockerfiles (`api`, `ai-service`, `web`)
- `docs/` — Product, requirements, architecture, ADRs, AI evals, threat model, API contracts

## Quick Start (Docker Compose)
1. Copy `.env.example` to `.env` and fill your free-tier `LLM_API_KEY`.
2. Start all services (MongoDB, Redis, Qdrant, RustFS, AI Service, API, Web):
   ```bash
   docker compose up --build
   ```

## Local Development (without Docker for app services)
Prerequisites: Node.js 22+, Python 3.13, Docker Desktop (for MongoDB, Redis, Qdrant, RustFS).

1. One-time setup: installs npm workspaces, creates `services/ai-service/.venv` with
   `requirements-dev.txt`, and creates `.env` with generated dev secrets (never overwrites an existing one):
   ```powershell
   powershell -ExecutionPolicy Bypass -File infrastructure/scripts/setup-dev.ps1
   ```
2. Set `LLM_API_KEY` in `.env`. All services read this single root `.env`
   (API via `dotenv`, web via Vite `envDir`, AI service via `pydantic-settings`).
3. Start backing services only: `docker compose up -d --wait mongodb redis qdrant rustfs`
   - If a native MongoDB already listens on `27017`, set `MONGO_HOST_PORT=27018` and
     `MONGO_URI=mongodb://localhost:27018/flowpilot` in `.env`, otherwise apps silently hit the native instance.
4. Run the apps in separate terminals:
   ```bash
   npm run dev:api                                   # http://localhost:4000/health
   npm run dev:web                                   # http://localhost:5173
   cd services/ai-service && .venv/Scripts/python -m uvicorn app.main:app --reload --port 8000
   ```

## Local Verification Commands
Run every check (same as CI) with:
```powershell
powershell -ExecutionPolicy Bypass -File infrastructure/scripts/dev-check.ps1
```
Or individually:
```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```
The Redis rate-limiter integration test runs only when `TEST_REDIS_URL` is set (CI sets it). Locally, with the Docker Redis running:
```bash
TEST_REDIS_URL=redis://localhost:6379 npm test
```
For `services/ai-service` (using its `.venv`):
```bash
ruff check .
pytest
```

## Planning Documentation
- **Product (`docs/00-product/`)**
  - [Product Vision & Demo Pack](docs/00-product/product-vision.md)
  - [MVP Scope & Boundaries](docs/00-product/mvp-scope.md)
  - [User Personas & RBAC](docs/00-product/user-personas.md)
  - [Product Requirements Document (PRD)](docs/00-product/prd.md)
- **Requirements (`docs/01-requirements/`)**
  - [Business Workflows & Edge Cases](docs/01-requirements/business-workflows.md)
  - [User Stories & Acceptance Criteria](docs/01-requirements/user-stories.md)
- **Architecture (`docs/02-architecture/`)**
  - [System Overview & C4 Diagrams](docs/02-architecture/system-overview.md)
  - [Database & Vector Design](docs/02-architecture/database-design.md)
  - [Technical Spikes (POC 1–4)](docs/02-architecture/technical-spikes.md)
  - [ADR-0001: Technology Stack](docs/02-architecture/adr/0001-technology-stack.md)
  - [ADR-0002: Backend Separation](docs/02-architecture/adr/0002-backend-separation.md)
  - [ADR-0003: Object Storage & Vector DB](docs/02-architecture/adr/0003-object-storage-and-vector-db.md)
  - [ADR-0004: AI Orchestration](docs/02-architecture/adr/0004-ai-orchestration.md)
  - [ADR-0005: Authentication & Sessions](docs/02-architecture/adr/0005-authentication-and-sessions.md)
  - [ADR-0006: Invites & Role Hierarchy](docs/02-architecture/adr/0006-invites-and-role-hierarchy.md)
- **AI Engineering (`docs/03-ai/`)**
  - [AI Evaluation Dataset & Release Gates](docs/03-ai/ai-evaluation.md)
- **Security (`docs/04-security/`)**
  - [Threat Model (OWASP LLM Top 10 – 2026)](docs/04-security/threat-model.md)
- **API Contracts (`docs/05-api/`)**
  - [Internal Node <-> Python AI Contract](docs/05-api/internal-ai-api.md)
  - [Auth API (`/api/auth`)](docs/05-api/auth-api.md)
  - [Users API (`/api/users`, invites)](docs/05-api/users-api.md)
