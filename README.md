# FlowPilot AI

**AI-Powered Business Operations Copilot** — Initial Domain: **UAE Facilities Management / AC Maintenance**

## Current Milestone
- **Completed:** `M0` (Product Discovery), `M1` (Requirements, Evals & Threat Model), `M2` (Architecture, ADRs & Technical Spikes POC 1–4), `M3` (Docker-Ready Monorepo & CI Scaffolding)
- **Next:** `M4` (Authentication, Organizations, RBAC & Multi-Tenant Isolation)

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

## Local Verification Commands
```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```
For `services/ai-service`:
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
- **AI Engineering (`docs/03-ai/`)**
  - [AI Evaluation Dataset & Release Gates](docs/03-ai/ai-evaluation.md)
- **Security (`docs/04-security/`)**
  - [Threat Model (OWASP LLM Top 10 – 2026)](docs/04-security/threat-model.md)
- **API Contracts (`docs/05-api/`)**
  - [Internal Node <-> Python AI Contract](docs/05-api/internal-ai-api.md)
