# ADR-0006: Copyable Invite Links and a Role Hierarchy for User Management

- **Status:** Accepted
- **Date:** 2026-12-13

## Context
US-1.2 lets Owners and Admins invite staff and assign roles. Email delivery is deferred to Phase 2 (`mvp-scope.md`), so the MVP needs another way to get an invite to an employee. Role management also needs clear limits on who may change whom, and changes must take effect promptly even though access tokens carry the role.

## Decision
1. **Invite = INVITED user + single-use link.** Inviting creates the user (`status: INVITED`, no password) and an `invitations` row. The API returns `inviteUrl` once; the admin copies it to the employee, who sets their own password.
2. **Link format and storage.** `${APP_BASE_URL}/accept-invite#token=<invitationId>.<256-bit secret>`. The secret is in the URL **fragment**, which browsers never send to servers, so it stays out of access logs, proxies and `Referer` headers. The web app posts it in a request body. Only `HMAC-SHA256(JWT_REFRESH_SECRET, "invite:" + secret)` is stored; the `invite:` prefix separates invite hashes from refresh-token hashes.
3. **Single use, 72 hours.** Accepting atomically claims the invite (compare-and-swap on `acceptedAt: null`). Resending revokes earlier links. Cancelling revokes links and deletes the INVITED user, which frees the email. Links expire after `INVITE_TTL_HOURS` (default 72).
4. **Role hierarchy** (`canManageRole` in `shared-types`): rank `OWNER 4 > ADMIN 3 > AGENT 2 > VIEWER 1`. An actor with `USERS_MANAGE` may invite into, re-role, disable or cancel only users whose role rank is **≤ their own**, and may assign only roles ≤ their own. Nobody can assign or modify `BUSINESS_OWNER`, and nobody can change their own role or status through these endpoints. Admins can therefore manage fellow admins; the owner can always step in.
5. **Immediate effect.** Disabling a user or changing their role revokes all of that user's sessions (`USER_INACTIVE` / `ROLE_CHANGED`). Because `authenticate()` checks the session on every request, their current access tokens stop working at once and the next sign-in carries the new role.
6. **No deletion of real accounts.** Active users are disabled, not deleted, which keeps their history attributable for the audit log (M4 step 6).

## Alternatives Considered
- **Temporary password set by the admin:** Rejected. The admin would know the employee's password, and it tends to be weak and to travel over chat.
- **Token in a query string:** Rejected. Query strings end up in server and proxy logs and in `Referer` headers.
- **Strictly-below hierarchy (admins cannot touch admins):** Rejected. US-1.2 lets admins invite admins, so they should also be able to manage them.
- **Re-reading the role on every request instead of revoking sessions:** Possible, but it costs an extra user read on every request. Revoking on change is simpler and only costs anything when a change happens.

## Consequences
- Whoever holds a link before it is used can join as that user, so admins should share links privately. Links are single-use and expire, and the team list shows pending invites so stale ones can be cancelled.
- Because emails are unique platform-wide, inviting an email that exists in another organization returns `409 EMAIL_TAKEN`. This reveals that the email has an account somewhere, which is accepted for the MVP.
- A demoted or disabled user is signed out everywhere immediately.
