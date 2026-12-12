import { isValidObjectId, type Types } from "mongoose";
import { SKIP_TENANT_SCOPE, type TenantId } from "../db/tenancy.js";
import { InvitationModel, type InvitationDocument } from "../models/invitation.model.js";

export interface CreateInvitationInput {
  userId: Types.ObjectId;
  invitedBy: Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
}

export function createInvitation(
  tenantId: TenantId,
  input: CreateInvitationInput,
): Promise<InvitationDocument> {
  return InvitationModel.create({ ...input, tenantId });
}

const pending = (now: Date) => ({ acceptedAt: null, revokedAt: null, expiresAt: { $gt: now } });

/*
 * Accept/preview run before the invitee has any tenant context, so they look invitations up by
 * id with SKIP_TENANT_SCOPE. Safe for the same reason as refresh: every match also requires the
 * HMAC of the link's 256-bit secret.
 */

export function findPendingInvitation(
  invitationId: string,
  tokenHash: string,
): Promise<InvitationDocument | null> {
  if (!isValidObjectId(invitationId)) return Promise.resolve(null);
  return InvitationModel.findOne({ _id: invitationId, tokenHash, ...pending(new Date()) })
    .setOptions(SKIP_TENANT_SCOPE)
    .exec();
}

/** Atomically claims the invite, so a link can be used exactly once even under concurrency. */
export function claimInvitation(
  invitationId: string,
  tokenHash: string,
): Promise<InvitationDocument | null> {
  if (!isValidObjectId(invitationId)) return Promise.resolve(null);
  const now = new Date();
  return InvitationModel.findOneAndUpdate(
    { _id: invitationId, tokenHash, ...pending(now) },
    { $set: { acceptedAt: now } },
    { returnDocument: "after" },
  )
    .setOptions(SKIP_TENANT_SCOPE)
    .exec();
}

/** Undo a claim when the follow-up user update fails, so the link is usable again. */
export async function unclaimInvitation(tenantId: TenantId, invitationId: Types.ObjectId) {
  await InvitationModel.updateOne(
    { _id: invitationId, tenantId },
    { $set: { acceptedAt: null } },
  ).exec();
}

export async function revokePendingInvitations(
  tenantId: TenantId,
  userId: Types.ObjectId,
): Promise<void> {
  await InvitationModel.updateMany(
    { tenantId, userId, acceptedAt: null, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  ).exec();
}

/** Latest live invite expiry per INVITED user, for the team list. */
export async function pendingInviteExpiries(
  tenantId: TenantId,
  userIds: Types.ObjectId[],
): Promise<Map<string, Date>> {
  if (userIds.length === 0) return new Map();
  const rows = await InvitationModel.find({
    tenantId,
    userId: { $in: userIds },
    ...pending(new Date()),
  })
    .select({ userId: 1, expiresAt: 1 })
    .exec();
  const latest = new Map<string, Date>();
  for (const row of rows) {
    const key = String(row.userId);
    const current = latest.get(key);
    if (!current || row.expiresAt > current) latest.set(key, row.expiresAt);
  }
  return latest;
}
