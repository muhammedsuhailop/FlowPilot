# MVP Scope & Boundaries — FlowPilot AI

## 1. Confirmed Product Owner Decisions (M0–M1)
1. **Quotations in MVP:** Formal itemized PDF quotations are deferred to **Phase 2**. In MVP, Service Request drafts include `estimatedCalloutAED` and Rate Card price-range notes grounded in company documents.
2. **Customer Intake Channel in MVP:** External channels (WhatsApp Business, Email) are deferred to **Phase 2**. In MVP, customer enquiries are submitted via an in-app **Customer Enquiry Simulator / Coordinator Inbox** so the full intake-to-approval workflow can be validated end-to-end.
3. **Lean Zero-Cost Dev Stack:** Local development runs via Docker Compose (MongoDB, Redis, Qdrant, RustFS for S3-compatible storage, Langfuse) paired with free-tier LLM APIs (Google AI Studio Gemini Flash, Groq) behind an OpenAI-compatible client, and Ragas for automated RAG evaluation. Cloud demos use free tiers such as Backblaze B2 / Cloudflare R2.

---

## 2. In Scope — MVP (Must Have)

| Module | MVP Capabilities |
| :--- | :--- |
| **Authentication & RBAC** | Registration, login, JWT + refresh tokens, role-based permissions (`Business Owner`, `Business Admin`, `Support Agent`, `Viewer`) |
| **Organization & Multi-Tenancy** | Business registration, org settings (`AED`, `Asia/Dubai`), strict `tenantId` isolation across MongoDB, Qdrant, S3-compatible storage, and APIs |
| **User Management** | Invite employees, assign/manage roles within organization |
| **Knowledge Base** | Upload, validate, view status, retry failed processing, and cleanly delete company documents |
| **Document Processing** | Async BullMQ + Python FastAPI pipeline: extract text (preserving page numbers), clean, chunk, embed, and index in Qdrant from S3-compatible storage (`RustFS` / `Backblaze B2`) |
| **RAG AI Assistant** | Conversational Q&A grounded in tenant documents with document/page citations and strict abstention |
| **Customer & Conversation Mgmt** | Customer profiles (`+971` phone validation), enquiry history, conversation threads |
| **AI Classification & Extraction** | Intent classification, urgency detection, structured entity extraction, missing-field detection |
| **Business Operations APIs** | Independent CRUD for Customers, Service Availability slots/zones, Service Requests, and basic Operational Dashboard |
| **AI Agent & Human Approval** | Controlled LangGraph tool calling (`search_knowledge_base`, `check_service_availability`, `create_service_request_draft`) with interrupt/resume for human approval |
| **Monitoring & AI Evaluation** | Token consumption, latency, error tracking (Langfuse) + automated 32-case AC evaluation & security suite |

---

## 3. Phase 2 — Post-MVP Expansions
- WhatsApp Business API integration & automatic email ingestion
- Itemized PDF quotation generation & approval workflow
- Multilingual UI & Arabic support (building on UTF-8 / RTL-ready foundation)
- AI voice support & scheduled preventive maintenance reminders
- Multi-LLM configurable routing & CRM integrations
- Advanced analytics dashboard

---

## 4. Explicitly Out of Scope (Do Not Build in MVP)
- Autonomous AI agents executing state-changing operations without human approval
- Direct database writes from the Python AI service
- Custom LLM training or foundation model fine-tuning
- Complex multi-agent swarms
- Payment processing, invoicing, or full accounting/ERP
- Multi-industry templates outside Facilities Management / AC Maintenance
