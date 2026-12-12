# Product Vision — FlowPilot AI

## 1. Vision Statement
Provide small and medium-sized UAE businesses—starting with **Dubai AC Maintenance & Facilities Management companies**—with a multi-tenant AI operations copilot that understands company-specific policies and pricing, structures messy customer enquiries, checks deterministic business rules, and drafts operational actions under strict human approval.

## 2. Problem Statement
A typical Dubai AC maintenance company receives dozens of daily customer enquiries (*"AC not cooling in Al Barsha"*, *"water leak in Marina"*, *"need AMC quote"*). Dispatch coordinators currently spend excessive manual effort:
- Reading unstructured messages and chasing missing details (AC unit type, building/apartment number, `+971` phone, preferred slot).
- Searching across static PDFs for inspection fees (AED), emergency surcharges, warranty terms, and AMC exclusions.
- Checking technician availability per Dubai zone and logging Service Requests manually.

Generic chatbots only generate text—they cannot safely interact with business logic or enforce multi-tenant boundaries. FlowPilot AI bridges **grounded company knowledge (RAG)** with **validated operational APIs** under **human-in-the-loop control**.

## 3. Differentiators
1. **Grounded, Not Guessed:** Answers cite exact company documents and page numbers, and abstain when evidence is unavailable.
2. **Controlled Agency:** The AI proposes structured Service Request drafts via typed tools; the Node.js backend enforces RBAC, business rules, and explicit Coordinator approval before committing.
3. **Production Multi-Tenancy:** Tenant isolation (`tenantId`) is enforced end-to-end across MongoDB, Qdrant vector payloads, object storage prefixes, and APIs.
4. **UAE-Ready Foundation:** Built with `AED` currency, `+971` phone validation, `Asia/Dubai` timezone handling, and UTF-8/RTL-ready storage.

## 4. MVP North-Star Success Metrics

| Metric | MVP Target | Measurement Method |
| :--- | :--- | :--- |
| **Enquiry-to-Draft Time** | < 30 seconds | End-to-end trace latency in Langfuse |
| **RAG Grounding & Citation Rate** | 100% of policy/pricing claims cite doc + page | Ragas + automated eval suite (`ai-evaluation.md`) |
| **Abstention Accuracy** | >= 95% on unsupported/out-of-scope queries | Eval suite (`EVAL-09` to `EVAL-14`) |
| **Draft Approval Rate** | >= 80% approved with minor/no coordinator edits | Service Request `approvalMeta` tracking |
| **Cross-Tenant Leakage** | 0% (hard release blocker) | Automated tenant-isolation & red-team tests |

## 5. Synthetic Demonstration Dataset ("CoolBreeze AC Services LLC")
All development and testing uses **100% synthetic data** (zero real customer PII, respecting UAE PDPL Federal Decree-Law No. 45 of 2021).

- **Primary Demo Tenant:** `CoolBreeze AC Services LLC` (Dubai)
- **Secondary Isolation Tenant:** `DesertFrost MEP` (used exclusively to test cross-tenant isolation)

### Synthetic Company Documents to Prepare
1. `rate-card-2026.pdf` — Inspection fee (AED, waiver rules), Split vs. Ducted deep cleaning rates, refrigerant top-up, after-hours emergency surcharge.
2. `amc-warranty-policy.pdf` — 30-day workmanship warranty, Silver vs. Gold AMC tiers, exclusions (e.g., DEWA power surge damage, civil/ceiling cutting).
3. `zones-sla.pdf` — Covered Dubai zones (Al Barsha, JLT, Dubai Marina, Downtown, Business Bay, JVC, Mirdif), excluded zones (Hatta, Abu Dhabi), standard vs. emergency SLAs, operating hours (`Asia/Dubai`).
4. `intake-sop.pdf` — Mandatory booking fields (area, building/unit, AC type, issue summary, `+971` phone, preferred window) and electrical-panel water-leak safety instructions.
