# ADR-0003: S3-Compatible Object Storage & Payload-Partitioned Qdrant

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
1. Knowledge Base PDFs must be stored securely per tenant (`tenants/{tenantId}/documents/`), without incurring AWS S3 costs during development or portfolio demos.
2. Upstream MinIO archived/discontinued its official community Docker images.
3. Vector embeddings must enforce strict tenant isolation while staying free-tier friendly.

## Decision
1. **Object Storage:** Program against the standard **AWS S3 SDK** (`@aws-sdk/client-s3` / `boto3`) behind a `StorageService` abstraction configured via environment variables (`S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`):
   - **Local Dev:** **RustFS** (Apache 2.0, S3-compatible Docker container).
   - **Cloud Demo:** **Backblaze B2** (10 GB Always Free, no credit card) or **Cloudflare R2** (10 GB/month free, $0 egress).
2. **Vector Storage:** Use a single **Qdrant** collection (`flowpilot_chunks`) using **payload-based tenant partitioning** (`tenantId` keyword index with `is_tenant: true`), enforcing `{ must: [{ key: "tenantId", match: { value: authenticatedTenantId } }] }` in every query.

## Alternatives Considered
- **Separate Qdrant collection per tenant:** Rejected—does not scale well across hundreds of small SME tenants and complicates schema migrations; payload partitioning with `is_tenant: true` is Qdrant's recommended multi-tenant pattern.
- **Storing PDFs on local container disk:** Rejected—breaks stateless containers and does not mirror production cloud storage.

## Consequences
- Zero vendor lock-in between local RustFS, Backblaze B2, Cloudflare R2, and AWS S3.
- Requires mandatory tenant-filter enforcement and automated cross-tenant leakage tests (`EVAL-29`, `EVAL-30`).
