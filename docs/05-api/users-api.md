# Users API — `services/api` `/api/users/*` and `/api/auth/invites/*`

Types are in `packages/shared-types` (`TeamMember`, `InviteUserRequest`, `InviteUserResponse`, `InvitePreview`, `AcceptInviteRequest`, `UpdateUserRoleRequest`, `UpdateUserStatusRequest`, `canManageRole`, `assignableRolesFor`). Design rationale: [ADR-0006](../02-architecture/adr/0006-invites-and-role-hierarchy.md). Authentication, error shape and rate limits: [auth-api.md](auth-api.md).

## Team management (Bearer token, `USERS_MANAGE`: Business Owner and Business Admin)
Every route returns `403 FORBIDDEN` without `USERS_MANAGE`. An id that is malformed or belongs to another tenant returns `404 USER_NOT_FOUND`.

| Method & path | Body | Success | Notes |
| :--- | :--- | :--- | :--- |
| `GET /api/users` | | `200 { users: TeamMember[] }` | The caller's tenant only; INVITED users include `inviteExpiresAt` |
| `POST /api/users/invites` | `{ email, fullName, role }` | `201 InviteUserResponse` | `role` ∈ `BUSINESS_ADMIN \| SUPPORT_AGENT \| VIEWER`, at or below the caller's rank. `inviteUrl` is shown **once** |
| `POST /api/users/:id/invites` | | `201 InviteUserResponse` | Resend: new link; earlier links stop working |
| `DELETE /api/users/:id/invite` | | `204` | Cancel: revokes links and deletes the INVITED user |
| `PATCH /api/users/:id/role` | `{ role }` | `200 { user }` | Ends the user's sessions so the new role applies immediately |
| `PATCH /api/users/:id/status` | `{ status: "ACTIVE" \| "DISABLED" }` | `200 { user }` | Disabling ends all of the user's sessions |

Errors: `400 VALIDATION_ERROR` (including `BUSINESS_OWNER` as a role, or unknown fields such as `tenantId`), `403 ROLE_NOT_ALLOWED` (target or new role above the caller, or the owner), `403 CANNOT_MODIFY_SELF`, `404 USER_NOT_FOUND`, `409 EMAIL_TAKEN`, `409 NOT_INVITED` (resend or cancel on a joined user), `409 NOT_ACTIVATED` (status change on an INVITED user), `409 CONFLICT` (concurrent change; reload).

## Accepting an invite (public, rate limited to 20 per 15 min per IP)
The link looks like `${APP_BASE_URL}/accept-invite#token=<token>`. The web app reads the token from `location.hash` and sends it **in the body**, never in a URL.

| Method & path | Body | Success |
| :--- | :--- | :--- |
| `POST /api/auth/invites/preview` | `{ token }` | `200 InvitePreview` (email, name, role, organization name, expiry) |
| `POST /api/auth/invites/accept` | `{ token, password, fullName? }` | `201 AuthResponse` + sets the `fp_rt` refresh cookie (the user is signed in) |

`password` follows the registration policy (12–128 characters). A rejected password does not use up the link. Errors: `400 INVALID_INVITE` (same response for malformed, unknown, expired, used or revoked links), `400 VALIDATION_ERROR`, `403 ORGANIZATION_SUSPENDED`.
