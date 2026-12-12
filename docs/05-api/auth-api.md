# Auth API — `services/api` `/api/auth/*`

All bodies are JSON. Request and response types live in `packages/shared-types` (`RegisterRequest`, `LoginRequest`, `AuthResponse`, `ApiErrorResponse`). Design rationale: [ADR-0005](../02-architecture/adr/0005-authentication-and-sessions.md).

## Tokens
- **Access token:** returned as `accessToken` in the body. Send it as `Authorization: Bearer <token>`. Lifetime is `expiresIn` seconds (default 900). Keep it in memory only.
- **Refresh token:** `fp_rt` cookie, `HttpOnly; SameSite=Strict; Path=/api/auth` (plus `Secure` in production). Browsers send it automatically to the auth endpoints; clients never read it. Call fetch with `credentials: "include"`.
- **Single-flight refresh:** two concurrent refreshes with the same cookie revoke the session (they look like token theft). Clients must let only one refresh run at a time and queue other requests behind it.

## Endpoints

### `POST /api/auth/register` → `201 AuthResponse` + sets `fp_rt`
Creates an organization (defaults `AED`, `Asia/Dubai`) and its first user as `BUSINESS_OWNER`.

| Field | Rules |
| :--- | :--- |
| `organizationName` | 2–120 chars |
| `organizationSlug` | optional; 3–63 chars, `^[a-z0-9]+(-[a-z0-9]+)*$`. Derived from the name when omitted (a random suffix is added on collision) |
| `fullName` | 1–120 chars |
| `email` | valid email, trimmed and lowercased; unique platform-wide |
| `password` | 12–128 chars |

Unknown fields, such as `tenantId` or `role`, are rejected with `400`.
Errors: `400 VALIDATION_ERROR`, `400 INVALID_JSON`, `409 EMAIL_TAKEN`, `409 SLUG_TAKEN`.

### `POST /api/auth/login` → `200 AuthResponse` + sets `fp_rt`
Body `{ email, password }`. Each login opens a new session (one per device).
Errors: `401 INVALID_CREDENTIALS` (same response for an unknown email or a wrong password), `403 ACCOUNT_DISABLED`, `403 ORGANIZATION_SUSPENDED`.

### `POST /api/auth/refresh` → `200 AuthResponse` + rotates `fp_rt`
No body; uses the cookie. Returns a new access token (with the user's current role) and replaces the refresh cookie.
Errors (each also clears the cookie): `401 INVALID_REFRESH_TOKEN` (missing, malformed, expired or revoked; user disabled; organization suspended), `401 REFRESH_TOKEN_REUSED` (an already-rotated token was presented, so the session is revoked).

### `POST /api/auth/logout` → `204`
Revokes the current session (if the cookie is valid) and clears the cookie. Idempotent.

## Error shape
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [{ "path": "password", "message": "..." }] } }
```
Validation details contain field paths and messages only, never submitted values.
