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

---

## Executed Spike Results (2026-12-12)

| Spike | Status | Verified Findings & Locked Decisions |
| :--- | :---: | :--- |
| **POC 1** | **PASS** | `pdfplumber` preserved 1-based `pageNumber` and extracted structured table rows (`Split Unit \| 250 AED`) cleanly from `rate-card-2026.pdf` and `amc-warranty-policy.pdf`. Note: PyMuPDF 2.2 deprecated `import fitz` in favor of `import pymupdf`. **Decision:** Use `pdfplumber` as primary extractor for tabular AC docs. |
| **POC 2** | **PASS** | `fastembed` (`BAAI/bge-small-en-v1.5`, **384 dims**) embedded 8 chunks locally at $0 cost. Qdrant `tenantId` filtering isolated `coolbreeze_001` (`rate-card-2026.pdf p.1`, score `0.646`) from `desertfrost_002`, and `FilterSelector` delete removed 100% of targeted document vectors. |
| **POC 3** | **PASS** | FastAPI + Pydantic `TriageResult` validated OpenRouter JSON responses cleanly (`WATER_LEAK`, `OUT_OF_SCOPE`), and automatic fallback on `429`/error succeeded. **Finding:** Hardcoded `:free` slugs rotate (`llama-3.3-70b-instruct:free` returned `404`); **`openrouter/free`** + cross-provider fallback (Gemini AI Studio / Groq) is more reliable, and prompts should explicitly map Dubai buildings (e.g., *Marina Gate 2*) to canonical zones (*Dubai Marina*). |
| **POC 4** | **PASS** | `langgraph` + `langgraph-checkpoint-mongodb` (`MongoDBSaver` on MongoDB 8.0) persisted `interrupt()` state across **separate Python OS processes** and resumed cleanly for both `APPROVED` (`COMMITTED_SERVICE_REQUEST`) and `REJECTED` (`REJECTED_NO_BOOKING`). |

