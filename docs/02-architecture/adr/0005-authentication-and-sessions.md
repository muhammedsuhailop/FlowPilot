# ADR-0005: Authentication — Short-Lived JWT Access Tokens + Rotating Per-Device Refresh Sessions

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
US-1.1 requires registration, login, JWT access tokens and refresh-token rotation, with `tenantId` and `role` attached to every authenticated request. The original design (`database-design.md`) stored one `refreshTokenHash` on the user, which allows only one signed-in device and cannot tell a stolen token apart from a legitimate one. The web client is a browser SPA, so token storage must resist XSS and CSRF.

## Decision
1. **Passwords:** Argon2id via `@node-rs/argon2` (prebuilt binaries, no compiler needed on Windows or Alpine) with the OWASP baseline `m=19456 KiB, t=2, p=1`. New passwords must be 12–128 characters; the upper bound keeps hashing cost bounded. Login for an unknown email still runs one Argon2 verification so response time does not reveal registered emails, and wrong-password and unknown-email answers are identical (`401 INVALID_CREDENTIALS`).
2. **Access token:** HS256 JWT signed with `JWT_ACCESS_SECRET`, 15 minutes (`ACCESS_TOKEN_TTL_SECONDS`), claims `sub` (userId), `tid` (tenantId), `role`, `sid` (sessionId), `iss=flowpilot-api`, `aud=flowpilot-web`. Verification pins the algorithm, issuer and audience. Returned in the JSON body; the web app keeps it **in memory only**.
3. **Refresh token:** opaque `<sessionId>.<256-bit random secret>`, sent only as an `httpOnly`, `SameSite=Strict`, `Path=/api/auth` cookie (`Secure` in production), never in a response body. Stored server-side only as `HMAC-SHA256(JWT_REFRESH_SECRET, secret)`.
4. **Sessions collection:** one document per signed-in device (`sessions`, tenant-scoped). Each refresh is an atomic compare-and-swap that replaces `tokenHash` and records the previous hash. Presenting the **previous** token again is treated as theft: the whole session is revoked (`REUSE_DETECTED`). A wrong secret for a known session id is a plain `401` and does **not** revoke, so knowing a session id is not enough to log someone out.
5. **Lifetimes:** sliding 7 days per refresh (`REFRESH_TOKEN_TTL_DAYS`), capped by an absolute 30 days from login (`SESSION_MAX_AGE_DAYS`). A TTL index deletes expired sessions.
6. **Fresh authorization on refresh:** every refresh re-reads the user and organization. Disabled users and suspended organizations lose their session, and role changes take effect within one access-token lifetime.
7. **Configuration safety:** secrets must be at least 32 characters; in production the API refuses to start with placeholder (`change-me`) secrets or identical access/refresh secrets, and cookies default to `Secure`.
8. **Registration atomicity:** MongoDB runs standalone (no multi-document transactions), so registration creates the organization, then the owner, and deletes the organization if creating the owner fails.

## Alternatives Considered
- **Single `refreshTokenHash` on the user:** Rejected. Logging in on a second device logs out the first, and reuse cannot be detected.
- **Refresh token in `localStorage` / response body:** Rejected. Readable by any XSS payload.
- **Refresh JWTs:** Rejected. Opaque random tokens plus a server-side session row give revocation and reuse detection without a token denylist.
- **bcrypt:** Acceptable but weaker against GPU cracking than memory-hard Argon2id, and has a 72-byte input limit.
- **Reuse grace window for concurrent refreshes:** Not adopted. A short window would let a thief race the victim. Instead the web client must serialize refreshes (single-flight), which step 8 implements.

## Consequences
- Several devices per user can stay signed in, and each can be revoked individually.
- A stolen refresh token stops working for both parties as soon as either uses it after the other, which forces a fresh login.
- Two concurrent refreshes with the same token look identical to a replay and revoke the session, so the client **must** single-flight refreshes.
- Every authenticated request also checks that the token's session (`sid`) is still live, at the cost of one indexed read. Logout and revocation therefore take effect immediately, not after the access token expires.
- Refresh and logout look sessions up by id before the tenant is known, so they use the explicit `SKIP_TENANT_SCOPE` bypass; every such query also requires the token's HMAC.
- `SameSite=Strict` requires the web app and API to be served from the same site (true for `localhost` in development and planned for production).
