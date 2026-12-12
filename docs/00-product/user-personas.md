# User Personas & RBAC Matrix — FlowPilot AI

## 1. MVP Personas (AC Maintenance Domain)

### Persona 1: Tariq — Business Owner (`Business Owner`)
- **Profile:** Owns a 12-technician AC maintenance company in Al Quoz, Dubai.
- **Pain Points:** Coordinators give inconsistent pricing/warranty answers; no visibility into enquiry backlog or AI costs.
- **Goals:** Onboard the company quickly, define Dubai coverage and `Asia/Dubai` operating hours, monitor operational volume and AI token spend.
- **Key Workflows:** Organization registration, team oversight, operational & AI monitoring dashboard.

### Persona 2: Nadia — Operations Manager (`Business Admin`)
- **Profile:** Manages SOPs, rate cards, AMC terms, and technician dispatch capacity.
- **Pain Points:** Staff quote outdated prices or forget AMC exclusions after policy updates.
- **Goals:** Upload current Rate Cards, AMC policies, and zone SLAs; confirm documents index cleanly; configure technician availability windows per Dubai zone.
- **Key Workflows:** Knowledge Base upload/retry/delete, availability zone setup, employee invites.

### Persona 3: Rami — Dispatch Coordinator (`Support Agent`)
- **Profile:** Frontline operations agent handling 40–80 customer enquiries daily.
- **Pain Points:** Repetitive manual triage, chasing missing flat/villa numbers and AC unit types, switching between PDFs and booking forms.
- **Goals:** Ask the AI Assistant policy questions with instant citations; review AI-prepared Service Request drafts; edit/approve or reject drafts quickly.
- **Key Workflows:** Inbox triage, RAG Q&A Copilot, Human-in-the-Loop draft approval/rejection, manual Service Request CRUD.

### Persona 4: Quality / Finance Reviewer (`Viewer`)
- **Profile:** Supervisor auditing service history and SLA compliance.
- **Goals:** Inspect completed requests, conversation logs, and operational dashboards without modifying records.

### Simulated Actor: End Customer (`WEB_SIMULATOR` in MVP)
- **Profile:** Dubai resident or tenant reporting an AC issue (e.g., *"AC not cooling in Al Barsha 1, tomorrow morning"*).
- **Role in MVP:** Submits messages through the in-app Customer Enquiry Simulator so intake, missing-info prompts, and human approval can be tested end-to-end without WhatsApp Business API dependencies.

*(Note: `Platform Admin` operates strictly out-of-band for SaaS platform administration and is excluded from tenant operational workflows.)*

---

## 2. Role-Based Access Control (RBAC) Matrix

| Capability | Business Owner | Business Admin | Support Agent | Viewer |
| :--- | :---: | :---: | :---: | :---: |
| Manage organization settings (`AED`, timezone) | Yes | No | No | No |
| Invite users & assign roles | Yes | Yes | No | No |
| Upload / retry / delete Knowledge Base docs | Yes | Yes | No | No |
| Configure Dubai zones & slot capacity | Yes | Yes | No | No |
| Use RAG AI Assistant (Q&A) | Yes | Yes | Yes | Read-only |
| Manage customers & conversations | Yes | Yes | Yes | Read-only |
| Approve / reject AI Service Request drafts | Yes | Yes | Yes | No |
| Create / update Service Requests manually | Yes | Yes | Yes | No |
| View operational & AI usage dashboard | Yes | Yes | Limited | Yes |
