# ADR-0002: Split Node.js Business Backend and Python AI Service

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
The application combines multi-tenant CRUD, RBAC, and transactional workflows with document chunking, embeddings, RAG, and stateful LangGraph workflows.

## Decision
Split the backend into two services with strict ownership:
1. **`services/api` (Node.js + Express + TypeScript):** Owns auth, RBAC, MongoDB persistence, organization/customer/availability/service-request APIs, and BullMQ job scheduling.
2. **`services/ai-service` (Python + FastAPI):** Owns text extraction, chunking, embedding generation, Qdrant retrieval, RAG generation, and LangGraph orchestration.

The Python AI service **must never connect directly to MongoDB for business mutations**. When an AI workflow needs operational data or wants to propose a Service Request draft, it calls authenticated internal endpoints on `services/api`.

## Alternatives Considered
1. **AI entirely in Node.js:** Rejected—Python libraries (PyMuPDF, LangGraph, Ragas, FastEmbed) are stronger for RAG and agent evaluation.
2. **Single Python backend:** Rejected—Node.js/TypeScript shares types cleanly with the React frontend (`packages/shared-types`) and aligns with team strengths.

## Consequences
- Clean separation of deterministic business rules from probabilistic AI logic.
- Eliminates risk of the LLM or Python service bypassing RBAC or validation (`LLM03:2026 Excessive Agency`).
- Requires maintaining a typed internal HTTP contract (`docs/05-api/internal-ai-api.md`) and shared internal auth header.
