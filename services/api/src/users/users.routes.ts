import { ASSIGNABLE_ROLES } from "@flowpilot/shared-types";
import { Router } from "express";
import { z } from "zod";
import { requireAuth, requirePermission } from "../http/authenticate.js";
import type { UserManagementService } from "./user-management.service.js";

const inviteSchema = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  fullName: z.string().trim().min(1).max(120),
  role: z.enum(ASSIGNABLE_ROLES),
});
const roleSchema = z.strictObject({ role: z.enum(ASSIGNABLE_ROLES) });
const statusSchema = z.strictObject({ status: z.enum(["ACTIVE", "DISABLED"]) });

/** /api/users: team management. Mount behind authenticate(); every route needs USERS_MANAGE. */
export function usersRouter(service: UserManagementService): Router {
  const router = Router();
  router.use(requirePermission("USERS_MANAGE"));

  router.get("/", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ users: await service.list(requireAuth(req)) });
  });

  router.post("/invites", async (req, res) => {
    const input = inviteSchema.parse(req.body);
    res.setHeader("Cache-Control", "no-store"); // the response carries a one-time secret
    res.status(201).json(await service.invite(requireAuth(req), input));
  });

  router.post("/:id/invites", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json(await service.resendInvite(requireAuth(req), req.params.id));
  });

  router.delete("/:id/invite", async (req, res) => {
    await service.cancelInvite(requireAuth(req), req.params.id);
    res.status(204).end();
  });

  router.patch("/:id/role", async (req, res) => {
    const { role } = roleSchema.parse(req.body);
    res.json({ user: await service.changeRole(requireAuth(req), req.params.id, role) });
  });

  router.patch("/:id/status", async (req, res) => {
    const { status } = statusSchema.parse(req.body);
    res.json({ user: await service.changeStatus(requireAuth(req), req.params.id, status) });
  });

  return router;
}
