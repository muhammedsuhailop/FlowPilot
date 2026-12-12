# Database & Storage Design — FlowPilot AI

## 1. Multi-Tenancy Data Rules
- Every tenant-owned MongoDB collection includes `tenantId: ObjectId` (required, indexed), `createdAt: Date`, and `updatedAt: Date`.
- Repository methods require `tenantId` from the authenticated request context—never from client request bodies.
- **Data-layer enforcement (`services/api/src/db/tenancy.ts`):** every tenant-owned Mongoose schema spreads `tenantOwnedFields` (required, immutable, indexed `tenantId`) and applies `tenantScopePlugin`, which throws `TenantScopeError` unless:
  - every find/count/distinct/update/delete/replace filter contains `tenantId` as one concrete ObjectId (operators such as `$ne`, `$exists`, `$in` are rejected);
  - every `aggregate` pipeline starts with a `$match` on a concrete `tenantId`;
  - every `insertMany` / `bulkWrite` document or operation carries `tenantId`;
  - no update touches `tenantId` (including `$unset`/`$rename` and pipeline updates), and replacements keep the filter's `tenantId`;
  - `estimatedDocumentCount` is never used.
- The only bypass is the explicit query option `SKIP_TENANT_SCOPE` (`{ skipTenantScope: true }`), used only for lookups that happen before the tenant is known: login-by-email, refresh/logout session lookups by id, and invite preview/accept lookups by id. The session and invitation lookups also require the token's HMAC. Raw driver access (`Model.collection.*`) bypasses Mongoose and must not be used for tenant-owned data.
- Repositories take a branded `TenantId`, which is only created from verified auth context or a server-created organization `_id`.
- Qdrant uses a single collection (`flowpilot_chunks`) with **payload-based tenant partitioning** (`is_tenant: true` index on `tenantId`).
- Object storage isolates binaries strictly under `tenants/{tenantId}/documents/{documentId}/{filename}`.

---

## 2. MongoDB Collections & Indexes (`services/api`)

### 2.1 `organizations`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | Acts as `tenantId` |
| `name` | `string` | Company display name |
| `slug` | `string` | Unique URL-safe identifier |
| `currency` | `string` | Default `"AED"` |
| `timezone` | `string` | Default `"Asia/Dubai"` |
| `operatingHours` | `object` | `{ days: ["MON".."SAT"], start: "08:00", end: "20:00" }` |
| `status` | `enum` | `ACTIVE \| SUSPENDED` |
- **Indexes:** `{ slug: 1 }` (unique)
- `slug`: lowercase, 3–63 chars, `^[a-z0-9]+(-[a-z0-9]+)*$`. `operatingHours.end` must be after `start`; validated on create/save, so settings changes go through `document.save()`.

### 2.2 `users`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | |
| `tenantId` | `ObjectId` | Required |
| `email` | `string` | Normalized lowercase |
| `passwordHash` | `string?` | Argon2id hash |
| `fullName` | `string` | |
| `role` | `enum` | `BUSINESS_OWNER \| BUSINESS_ADMIN \| SUPPORT_AGENT \| VIEWER` |
| `status` | `enum` | `INVITED \| ACTIVE \| DISABLED` (default `ACTIVE`) |
- **Indexes:** `{ email: 1 }` (unique — MVP: one account per email platform-wide, so login resolves the tenant from the email), `{ tenantId: 1, role: 1 }`
- `passwordHash` is `select: false` and stripped from JSON output; it is optional so `INVITED` users can exist before setting a password.
- Refresh tokens are **not** stored on the user: they live in the per-device `sessions` collection below (see ADR-0005).

### 2.2a `sessions`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | First part of the opaque refresh token `<sessionId>.<secret>` |
| `tenantId` | `ObjectId` | Required, immutable (tenant plugin) |
| `userId` | `ObjectId` | Required, immutable |
| `tokenHash` | `string` | `HMAC-SHA256(JWT_REFRESH_SECRET, secret)` of the current refresh token |
| `previousTokenHash` | `string?` | Hash of the rotated-away token; seeing it again means token reuse, and the session is revoked |
| `expiresAt` | `Date` | Sliding expiry (default 7 days), never beyond `absoluteExpiresAt` |
| `absoluteExpiresAt` | `Date` | Hard cap from login (default 30 days), immutable |
| `lastUsedAt` | `Date` | |
| `revokedAt` / `revokedReason` | `Date?` / `enum?` | `LOGOUT \| REUSE_DETECTED \| USER_INACTIVE \| ORGANIZATION_INACTIVE \| ROLE_CHANGED` |
| `userAgent`, `ip` | `string?` | For a future "active devices" view |
- **Indexes:** `{ expiresAt: 1 }` TTL (`expireAfterSeconds: 0`), `{ tenantId: 1, userId: 1 }`

### 2.2b `invitations`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | First part of the invite token `<invitationId>.<secret>` |
| `tenantId` | `ObjectId` | Required, immutable (tenant plugin) |
| `userId` | `ObjectId` | The INVITED user |
| `invitedBy` | `ObjectId` | Inviting user |
| `tokenHash` | `string` | `HMAC-SHA256(JWT_REFRESH_SECRET, "invite:" + secret)`, immutable |
| `expiresAt` | `Date` | Default 72h after creation (`INVITE_TTL_HOURS`), immutable |
| `acceptedAt` / `revokedAt` | `Date?` | Set atomically on accept; set on resend or cancel |
- **Indexes:** `{ tenantId: 1, userId: 1, createdAt: -1 }`. Rows are kept after use as a record of who invited whom (see ADR-0006).

### 2.3 `documents`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | `documentId` |
| `tenantId` | `ObjectId` | Required |
| `title` | `string` | |
| `originalFilename` | `string` | |
| `mimeType` | `string` | `application/pdf`, `text/plain`, `docx` |
| `sizeBytes` | `number` | Validated max limit |
| `storageKey` | `string` | `tenants/{tenantId}/documents/{documentId}/{file}` |
| `status` | `enum` | `UPLOADED \| VALIDATING \| PROCESSING \| CHUNKING \| EMBEDDING \| INDEXING \| COMPLETED \| FAILED` |
| `pageCount` | `number?` | |
| `chunkCount` | `number?` | |
| `errorMessage` | `string?` | Populated on `FAILED` |
| `uploadedBy` | `ObjectId` | `users._id` |
- **Indexes:** `{ tenantId: 1, status: 1, createdAt: -1 }`

### 2.4 `customers`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | |
| `tenantId` | `ObjectId` | Required |
| `fullName` | `string` | |
| `phone` | `string` | Normalized UAE format (`+971...`) |
| `email` | `string?` | |
| `address` | `object` | `{ emirate: "Dubai", area, buildingOrCommunity, unitNumber }` |
| `amcStatus` | `enum` | `NONE \| ACTIVE \| EXPIRED` |
| `amcTier` | `enum?` | `SILVER \| GOLD \| null` |
- **Indexes:** `{ tenantId: 1, phone: 1 }` (unique)

### 2.5 `service_zones`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | |
| `tenantId` | `ObjectId` | Required |
| `zoneName` | `string` | e.g., `"Al Barsha"`, `"Dubai Marina"`, `"JLT"` |
| `isCovered` | `boolean` | `false` for excluded areas (e.g., Hatta) |
| `maxDailySlotsPerWindow` | `object` | `{ MORNING: number, AFTERNOON: number, EVENING: number }` |
- **Indexes:** `{ tenantId: 1, zoneName: 1 }` (unique)

### 2.6 `conversations` & `messages`
- **`conversations`:** `_id`, `tenantId`, `customerId?`, `channel` (`"WEB_SIMULATOR"`), `aiClassification` (`{ intent, urgency, confidence, missingFields[] }`), `status` (`OPEN | AWAITING_CUSTOMER_INFO | PENDING_APPROVAL | RESOLVED`), `activeThreadId?` (LangGraph thread ID), `lastMessageAt`.
  - **Index:** `{ tenantId: 1, status: 1, lastMessageAt: -1 }`
- **`messages`:** `_id`, `tenantId`, `conversationId`, `senderType` (`CUSTOMER | AGENT | AI_ASSISTANT`), `senderId?`, `content`, `citations[]` (`{ documentId, documentName, pageNumber }`), `agentRunId?`, `createdAt`.
  - **Index:** `{ tenantId: 1, conversationId: 1, createdAt: 1 }`

### 2.7 `service_requests`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | |
| `tenantId` | `ObjectId` | Required |
| `requestNumber` | `string` | e.g., `SR-2026-0042` |
| `customerId` | `ObjectId` | |
| `conversationId` | `ObjectId?` | |
| `acType` | `enum` | `SPLIT \| CENTRAL_DUCTED \| CHILLER \| WINDOW \| UNKNOWN` |
| `issueCategory` | `enum` | `NOT_COOLING \| WATER_LEAK \| STRANGE_NOISE \| BAD_ODOR \| ROUTINE_SERVICE \| THERMOSTAT_ISSUE \| AMC_ENQUIRY` |
| `urgency` | `enum` | `EMERGENCY \| HIGH \| NORMAL` |
| `location` | `object` | `{ area, buildingOrCommunity, unitNumber }` |
| `preferredDate` | `Date` | Stored in UTC, evaluated in `Asia/Dubai` |
| `preferredWindow` | `enum` | `MORNING \| AFTERNOON \| EVENING` |
| `estimatedCalloutAED` | `number` | Grounded from rate card |
| `pricingNote` | `string?` | |
| `amcCovered` | `boolean` | |
| `status` | `enum` | `DRAFT_PENDING_APPROVAL \| APPROVED \| SCHEDULED \| IN_PROGRESS \| COMPLETED \| REJECTED \| CANCELLED` |
| `source` | `enum` | `MANUAL \| AI_DRAFTED` |
| `approvalMeta` | `object?` | `{ proposedByAgentRunId, langgraphThreadId, reviewedByUserId, reviewedAt, rejectionReason? }` |
- **Indexes:** `{ tenantId: 1, requestNumber: 1 }` (unique), `{ tenantId: 1, status: 1, preferredDate: 1 }`, `{ tenantId: 1, "location.area": 1, preferredDate: 1, preferredWindow: 1 }`

### 2.8 `audit_logs`
- `_id`, `tenantId`, `actorId`, `actorRole`, `action`, `resourceType`, `resourceId`, `metadata`, `createdAt`.
- **Index:** `{ tenantId: 1, createdAt: -1 }`

---

## 3. Qdrant Vector Collection (`flowpilot_chunks`)

- **Distance Metric:** `Cosine`
- **Vector Dimension:** **`384`** (locked via `POC-02` using `BAAI/bge-small-en-v1.5` via FastEmbed)
- **Payload Schema:**
```json
{
  "tenantId": "675a...",
  "documentId": "675b...",
  "documentName": "rate-card-2026.pdf",
  "chunkId": "doc_675b_p2_c1",
  "pageNumber": 2,
  "chunkIndex": 1,
  "text": "Split AC inspection fee is 150 AED, waived if repair is approved..."
}
```
- **Mandatory Payload Indexes:**
  - `tenantId` (`keyword`, `is_tenant: true`) — optimizes single-tenant physical co-location in Qdrant.
  - `documentId` (`keyword`) — enables fast cleanup when a document is deleted.

---

## 4. Redis Key & Queue Design
- **BullMQ Queue `document-ingestion`:** Job payload `{ tenantId, documentId, storageKey, mimeType }`, 3 retry attempts with exponential backoff.
- **Rate Limits:** fixed-window counters `rl:{scope}:{id}:{windowIndex}` (one `INCR` + `PEXPIRE NX`), for example `rl:api:user:{tenantId}:{userId}:{n}` and `rl:login:email:{sha256(email)}:{n}`. Emails are hashed, never stored raw. Limits fail open if Redis is down (see `docs/05-api/auth-api.md`).
- **Daily AI Token Budget:** `budget:tokens:{tenantId}:{YYYY-MM-DD}`

---

## 5. LangGraph Checkpointer
- Use `langgraph-checkpoint-mongodb` backed by the existing MongoDB instance (`langgraph_checkpoints` collection) so paused Human-in-the-Loop approval threads survive container restarts without adding PostgreSQL to the stack.
