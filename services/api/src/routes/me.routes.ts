import { Router } from "express";
import { toPublicOrganization, toPublicUser } from "../auth/auth.service.js";
import { AppError } from "../http/errors.js";
import { requireAuth } from "../http/authenticate.js";
import { findOrganization } from "../repositories/organization.repository.js";
import { findUserById } from "../repositories/user.repository.js";

/** GET /api/me: the signed-in user and their organization. Mount behind authenticate(). */
export function meRouter(): Router {
  const router = Router();
  router.get("/", async (req, res) => {
    const { tenantId, userId } = requireAuth(req);
    const [user, organization] = await Promise.all([
      findUserById(tenantId, String(userId)),
      findOrganization(tenantId),
    ]);
    if (!user || user.status !== "ACTIVE" || !organization) {
      throw new AppError(401, "UNAUTHENTICATED", "Account is no longer active");
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ user: toPublicUser(user), organization: toPublicOrganization(organization) });
  });
  return router;
}
