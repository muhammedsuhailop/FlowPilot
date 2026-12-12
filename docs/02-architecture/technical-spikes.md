# M2 Technical Spikes (Proofs of Concept) — FlowPilot AI

Before scaffolding the full monorepo (`M3`) and implementing features (`M4+`), execute these 4 focused technical spikes to eliminate architectural risk on our zero-cost stack.

---

## POC 1 — PDF Extraction with Page Preservation
- **Question:** Can Python extract clean text from multi-page AC Rate Card and AMC Policy PDFs while accurately preserving `pageNumber` metadata (including tables)?
- **Candidate Libraries:** `pymupdf` (`fitz`) or `pdfplumber`
- **Test Input:** Synthetic `rate-card-2026.pdf` and `amc-warranty-policy.pdf` (with pricing tables).
- **Exit Criteria:**
  - Every extracted block/chunk retains accurate `1-based` `pageNumber`.
  - Table rows (e.g., `Split AC Deep Clean | 250 AED`) remain readable rather than scrambled across columns.

---

## POC 2 — Free Embeddings + Qdrant Tenant-Isolated Retrieval
- **Question:** Can we generate embeddings for free (local `fastembed` vs. Gemini Embedding API), upsert into Qdrant with `is_tenant: true` on `tenantId`, and guarantee zero cross-tenant bleed?
- **Test Input:** Chunks from Tenant A (`CoolBreeze`) and Tenant B (`DesertFrost`) in a single `flowpilot_chunks` collection.
- **Exit Criteria:**
  - Querying with `tenantId = CoolBreeze` returns **0** chunks from `DesertFrost` even on identical queries (e.g., *"inspection fee"*).
  - Deleting `documentId` removes 100% of that document's points for that tenant.
  - Lock final embedding dimension (`384` vs `768`) in `database-design.md`.

---

## POC 3 — FastAPI Structured Output + Free LLM Routing + Langfuse
- **Question:** Can FastAPI call Gemini Flash / Groq via an OpenAI-compatible client, enforce a strict Pydantic `TriageResult` schema, handle `429` fallback cleanly, and log token/latency traces to Langfuse?
- **Test Input:** 5 messy AC customer messages (including missing fields and an out-of-scope plumbing message).
- **Exit Criteria:**
  - 100% valid Pydantic JSON parsing (with retry on schema error).
  - Fallback from primary free provider to secondary provider works on simulated `429`.
  - Trace, input/output tokens, and latency appear in local Langfuse UI.

---

## POC 4 — LangGraph Interrupt & Resume for Human Approval
- **Question:** Can a LangGraph workflow pause at an `interrupt()` node after creating a `DRAFT_PENDING_APPROVAL`, persist state in MongoDB (`langgraph-checkpoint-mongodb`), survive a Python process restart, and resume cleanly upon Coordinator `Approve` or `Reject`?
- **Test Input:** Mock `create_service_request_draft` tool + simulated Coordinator approval/rejection payload.
- **Exit Criteria:**
  - Workflow stops cleanly before final confirmation and returns `threadId`.
  - Restarting the Python process does not lose thread state.
  - Calling `resume` with `APPROVED` executes the final step; calling with `REJECTED` exits without committing.
