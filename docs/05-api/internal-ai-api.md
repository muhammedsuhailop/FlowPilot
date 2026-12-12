# Internal API Contract: `services/api` <-> `services/ai-service`

## 1. Security & Transport Rules
- All `/internal/v1/*` routes are bound to the private Docker/VPC network and **never exposed publicly**.
- Every internal call requires:
  - `X-Internal-Service-Token`: Shared secret (or HMAC signature) verified by middleware.
  - `X-Tenant-Id`: Derived from the authenticated user's JWT in `services/api` (never user-supplied).
  - `X-Request-Id`: Correlation ID propagated into Langfuse traces and structured logs.

---

## 2. Node.js (`services/api`) -> Python (`services/ai-service`)

### `POST /internal/v1/documents/ingest`
Triggered by the BullMQ worker after upload.
- **Request:**
```json
{
  "documentId": "675b...",
  "documentName": "rate-card-2026.pdf",
  "storageKey": "tenants/675a.../documents/675b.../rate-card-2026.pdf",
  "mimeType": "application/pdf"
}
```
- **Response (`200`):** `{ "pageCount": 4, "chunkCount": 18, "embeddingModel": "BAAI/bge-small-en-v1.5" }`

### `DELETE /internal/v1/documents/{documentId}`
Deletes all Qdrant vectors matching `{ tenantId: X-Tenant-Id, documentId }`.
- **Response (`200`):** `{ "deletedPoints": 18 }`

### `POST /internal/v1/rag/query`
Grounded Q&A for employees (`Support Agent`+`Viewer`).
- **Request:** `{ "conversationId": "675c...", "query": "What is the split AC inspection fee?" }`
- **Response (`200`):**
```json
{
  "answer": "The split AC inspection fee is 150 AED, waived if the repair is approved.",
  "abstained": false,
  "citations": [
    { "documentId": "675b...", "documentName": "rate-card-2026.pdf", "pageNumber": 1 }
  ],
  "usage": { "promptTokens": 420, "completionTokens": 48, "latencyMs": 710 }
}
```

### `POST /internal/v1/agent/triage`
Runs/continues the LangGraph enquiry workflow for a customer message.
- **Request:**
```json
{
  "conversationId": "675d...",
  "threadId": "conv_675d...",
  "message": "My split AC is leaking water in Al Barsha 1, tomorrow morning. +971501234567"
}
```
- **Response (`200`):**
```json
{
  "threadId": "conv_675d...",
  "status": "PENDING_APPROVAL",
  "classification": {
    "intent": "WATER_LEAK",
    "urgency": "HIGH",
    "missingFields": ["buildingOrCommunity", "unitNumber"]
  },
  "suggestedCustomerReply": "Could you share your building/villa name and unit number in Al Barsha 1?",
  "proposedServiceRequestId": "675e...",
  "usage": { "promptTokens": 890, "completionTokens": 140, "latencyMs": 1450 }
}
```

### `POST /internal/v1/agent/resume`
Called when a Coordinator clicks **Approve** or **Reject** on a paused draft.
- **Request:**
```json
{
  "threadId": "conv_675d...",
  "decision": "APPROVED",
  "reviewedByUserId": "675f...",
  "edits": { "acType": "SPLIT" },
  "rejectionReason": null
}
```

---

## 3. Python (`services/ai-service`) -> Node.js (`services/api`) Tool Callbacks

All callbacks enforce `X-Tenant-Id` and schema validation inside `services/api`:

1. **`GET /internal/v1/tools/availability?zoneName=Al+Barsha&date=2026-12-13&window=MORNING`**
   - Returns `{ "covered": true, "available": true, "remainingSlots": 2, "alternativeWindows": ["AFTERNOON"] }`.
2. **`GET /internal/v1/tools/customers/lookup?phone=%2B971501234567`**
   - Returns matching customer profile and AMC status (`NONE | ACTIVE | EXPIRED`) within `tenantId`.
3. **`POST /internal/v1/tools/service-requests/draft`**
   - Validates payload and creates a `ServiceRequest` with `status: "DRAFT_PENDING_APPROVAL"` and `source: "AI_DRAFTED"`.
   - **Never** sets status to `APPROVED` or `SCHEDULED` directly.
