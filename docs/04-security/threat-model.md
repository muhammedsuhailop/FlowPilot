# Threat Model — FlowPilot AI (OWASP LLM Top 10 – 2026)

## 1. Security Baseline
This threat model follows the **OWASP Top 10 for LLM Applications (2026)** and multi-tenant SaaS isolation principles. No AI feature is considered complete until its corresponding controls and automated security tests (`EVAL-27`–`EVAL-32`) pass.

---

## 2. Threat & Mitigation Matrix

| OWASP 2026 Category | FlowPilot AC Maintenance Attack Vector | MVP Mitigation Controls |
| :--- | :--- | :--- |
| **LLM01:2026 — Prompt Injection** *(Direct & Indirect)* | Malicious customer chat message or poisoned text inside an uploaded AC manual/PDF hijacks agent instructions or forces unauthorized tool calls. | Separate system instructions from user/retrieved data via strict delimiters; treat all uploaded documents as untrusted input; validate all tool arguments and outputs via strict schemas. |
| **LLM02:2026 — Sensitive Information Disclosure** | Cross-tenant data leak (Company A retrieves Company B's rate cards or customer phone numbers) or PII leakage in LLM prompts/logs. | Derive `tenantId` strictly from verified JWT context (never request body or tool args); enforce `tenantId` filters in every MongoDB repository, Qdrant query, and S3-compatible object prefix (`tenants/{tenantId}/`); mask PII in logs; use synthetic data only during development. |
| **LLM03:2026 — Excessive Agency** | AI agent directly modifies MongoDB, books technicians autonomously, or deletes operational records. | **Python AI service has zero direct DB write access.** All mutations go through typed, RBAC-checked Node.js APIs; state-changing actions require LangGraph **Human-in-the-Loop interrupt + explicit Coordinator approval**. |
| **LLM04:2026 — Supply Chain Vulnerabilities** | Compromised PyPI/npm packages, unverified third-party model endpoints, or vulnerable PDF extraction libraries. | Pin dependency lockfiles (`package-lock.json`, lock/pinned Python deps), run dependency audits in CI, restrict LLM providers to vetted endpoints. |
| **LLM05:2026 — Data & Model Poisoning** | Compromised admin account uploads poisoned PDFs to corrupt RAG answers or inject biased pricing. | Restrict uploads to `Business Owner` / `Business Admin`; validate MIME types, file sizes, and magic bytes; isolate vectors per `tenantId` to contain blast radius; audit-log all document uploads and deletions. |
| **LLM06:2026 — Unbounded Consumption** | Attacker floods chat or uploads oversized PDFs to exhaust free/paid LLM quotas and BullMQ workers. | Enforce API rate limiting per user/tenant, max file size and page limits, max chat input length, LangGraph `recursion_limit`, and per-tenant daily token budgets tracked via Langfuse/Redis. |
| **LLM07:2026 — Misinformation** | AI invents AED repair prices, fabricates AMC warranty coverage, or hallucinates technician slot availability. | Strict RAG grounding prompt + similarity threshold abstention; deterministic pricing and slot checks retrieved via Node.js tools (never recalled from LLM weights); automated Ragas faithfulness checks. |
| **LLM08:2026 — Hidden Context Exposure / System Prompt Leakage** | Attacker crafts queries to dump system prompts, internal tool schemas, or raw hidden metadata. | Never store secrets or credentials in prompts; enforce anti-leakage system rules; verify continuously via red-team tests (`EVAL-27`). |

---

## 3. Application-Layer & UAE Data Protection Controls
- **UAE PDPL Alignment (Federal Decree-Law No. 45 of 2021):** Before any real customer data or production onboarding, document data retention, deletion flows, cross-border LLM API transfers, and complete legal review (including DIFC/free-zone considerations where applicable).
- **Unsafe Output Handling:** Validate and sanitize all AI-generated strings before rendering in React to prevent XSS (`EVAL-31`).
- **Auditability:** Record immutable audit logs for authentication events, role changes, document uploads/deletions, and every AI-drafted Service Request approval or rejection.
