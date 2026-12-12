# ADR-0001: Core Technology Stack

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
FlowPilot AI requires a web UI, multi-tenant business APIs, asynchronous document processing, vector search, LLM orchestration, and observability—while keeping infrastructure costs at **$0** during development and demoing.

## Decision
Use the following stack across layers:
- **Frontend (`apps/web`):** React + TypeScript + Tailwind CSS + Redux Toolkit + RTK Query
- **Main Backend (`services/api`):** Node.js + Express + TypeScript
- **AI Service (`services/ai-service`):** Python + FastAPI
- **Primary Database:** MongoDB (Docker locally; MongoDB Atlas M0 for cloud demo)
- **Cache & Queue:** Redis + BullMQ (Docker locally; Upstash Redis free tier for demo)
- **Vector Database:** Qdrant (Docker locally; Qdrant Cloud free tier for demo)
- **Object Storage:** S3-compatible API (RustFS locally; Backblaze B2 / Cloudflare R2 for demo)
- **LLM Orchestration & Evals:** LangGraph + Ragas + Promptfoo
- **LLM Providers (OpenAI-compatible client):** Google AI Studio (Gemini Flash free tier) / Groq free tier in dev, swappable to OpenAI in production
- **Observability:** Langfuse (Docker self-hosted locally; Hobby free tier for demo)

## Alternatives Considered
1. **Next.js full-stack monolith:** Rejected because Python offers superior ecosystem maturity for PDF parsing, LangGraph, and Ragas evaluations.
2. **Adding PostgreSQL alongside MongoDB:** Rejected to keep operational overhead lean; MongoDB handles business documents and LangGraph checkpoints.

## Consequences
- Leverages MERN strengths for business logic while gaining Python AI ecosystem depth.
- All external paid dependencies have zero-cost local Docker or no-card free-tier equivalents.
