# ADR-0004: LangGraph Orchestration with Human-in-the-Loop Interrupts & Free-Tier LLM Routing

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
Customer AC enquiries require multi-step reasoning (intent classification -> entity extraction -> missing-info detection -> KB lookup -> availability check -> draft creation) and **must pause** for Coordinator approval before committing a Service Request. We also need $0 LLM development without locking into one provider.

## Decision
1. **Orchestration:** Use **LangGraph** with `langgraph-checkpoint-mongodb` so agent state persists across human approval pauses (`interrupt()`) and resumes cleanly when `services/api` receives an Approve/Reject action.
2. **LLM Access:** Route all LLM calls through an **OpenAI-compatible client interface** configured by env vars, defaulting in dev to **Google AI Studio (Gemini Flash free tier)** and **Groq (free tier)** as fast fallback, while remaining 1-config-change compatible with OpenAI in production.
3. **Hard Guardrails:** Enforce `recursion_limit`, Pydantic structured output validation, and zero direct write tools—the agent can only create `DRAFT_PENDING_APPROVAL` records via `services/api`.

## Alternatives Considered
- **Custom `while` loop tool caller:** Rejected—handling durable pause/resume across HTTP requests and server restarts is error-prone without a state-machine checkpointer.
- **Auto-booking without human approval:** Rejected—violates core product safety and `LLM03:2026 Excessive Agency` controls.

## Consequences
- Reliable, auditable human-in-the-loop workflow out of the box.
- Easy provider switching if free-tier rate limits (`429`) are hit during testing.
