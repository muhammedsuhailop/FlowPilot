# CLAUDE.md — FlowPilot AI Project Context

See `AGENTS.md` for full engineering rules and documentation links.

## Monorepo Layout
- `apps/web`: React + TypeScript + Tailwind CSS + Redux Toolkit + RTK Query
- `services/api`: Node.js + Express + TypeScript (Auth, RBAC, Business APIs, BullMQ)
- `services/ai-service`: Python + FastAPI + pdfplumber + FastEmbed + Qdrant + LangGraph
- `packages/shared-types`: Shared TypeScript domain enums and DTOs
- `infrastructure/`: Dockerfiles and helper scripts
- `docs/`: Product, requirements, architecture, ADRs, AI evals, threat model, API contracts

## Guardrails
- Enforce TypeScript strict mode (`tsconfig.base.json`) and Pydantic v2 validation in Python.
- Never bypass `services/api` authorization or validation from `services/ai-service`.
- Always update relevant docs/ADRs if architectural behavior changes, and run `npm run typecheck && npm run lint && npm test` plus `ruff check . && pytest` before committing.
