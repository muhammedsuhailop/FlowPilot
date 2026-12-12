import { isValidObjectId, type Types } from "mongoose";
import { SKIP_TENANT_SCOPE, type TenantId } from "../db/tenancy.js";
import {
  SessionModel,
  type SessionDocument,
  type SessionRevokeReason,
} from "../models/session.model.js";

export interface CreateSessionInput {
  userId: Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  absoluteExpiresAt: Date;
  userAgent?: string | null;
  ip?: string | null;
}

export function createSession(
  tenantId: TenantId,
  input: CreateSessionInput,
): Promise<SessionDocument> {
  return SessionModel.create({
    tenantId,
    userId: input.userId,
    tokenHash: input.tokenHash,
    expiresAt: input.expiresAt,
    absoluteExpiresAt: input.absoluteExpiresAt,
    lastUsedAt: new Date(),
    userAgent: input.userAgent?.slice(0, 512) ?? null,
    ip: input.ip?.slice(0, 64) ?? null,
  });
}

/*
 * Refresh-path lookups are keyed by session id from the refresh cookie, before any tenant is
 * known, so they bypass the tenant guard (SKIP_TENANT_SCOPE). This is safe because every match
 * also requires the HMAC of a 256-bit secret only the session holder has.
 */

/**
 * Atomic compare-and-swap rotation: succeeds only if the presented token is the session's current
 * one and the session is live, so two concurrent refreshes cannot both succeed.
 */
export function rotateSession(
  sessionId: string,
  presentedHash: string,
  nextHash: string,
  slidingTtlMs: number,
  now = new Date(),
): Promise<SessionDocument | null> {
  if (!isValidObjectId(sessionId)) return Promise.resolve(null);
  return SessionModel.findOneAndUpdate(
    {
      _id: sessionId,
      tokenHash: presentedHash,
      revokedAt: null,
      expiresAt: { $gt: now },
      absoluteExpiresAt: { $gt: now },
    },
    [
      {
        $set: {
          previousTokenHash: presentedHash,
          tokenHash: nextHash,
          lastUsedAt: now,
          expiresAt: { $min: [new Date(now.getTime() + slidingTtlMs), "$absoluteExpiresAt"] },
        },
      },
    ],
    { returnDocument: "after", updatePipeline: true },
  )
    .setOptions(SKIP_TENANT_SCOPE)
    .exec();
}

/** A token that was already rotated away is being replayed: someone else holds a copy. */
export function findSessionByPreviousHash(
  sessionId: string,
  presentedHash: string,
): Promise<SessionDocument | null> {
  if (!isValidObjectId(sessionId)) return Promise.resolve(null);
  return SessionModel.findOne({ _id: sessionId, previousTokenHash: presentedHash })
    .setOptions(SKIP_TENANT_SCOPE)
    .exec();
}

export async function revokeSessionById(
  sessionId: Types.ObjectId,
  reason: SessionRevokeReason,
): Promise<void> {
  await SessionModel.updateOne(
    { _id: sessionId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } },
  )
    .setOptions(SKIP_TENANT_SCOPE)
    .exec();
}

/** Logout: only the holder of the current token can revoke the session. */
export async function revokeSessionByToken(sessionId: string, tokenHash: string): Promise<boolean> {
  if (!isValidObjectId(sessionId)) return false;
  const res = await SessionModel.updateOne(
    { _id: sessionId, tokenHash, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: "LOGOUT" } },
  )
    .setOptions(SKIP_TENANT_SCOPE)
    .exec();
  return res.modifiedCount === 1;
}

/** Revoke every live session of a user (e.g. when disabled or after token reuse). */
export async function revokeUserSessions(
  tenantId: TenantId,
  userId: Types.ObjectId,
  reason: SessionRevokeReason,
): Promise<number> {
  const res = await SessionModel.updateMany(
    { tenantId, userId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } },
  ).exec();
  return res.modifiedCount;
}

/** Per-request check behind authenticate(): tenant-scoped, so no bypass is needed. */
export async function isSessionActive(
  tenantId: TenantId,
  sessionId: Types.ObjectId,
  userId: Types.ObjectId,
): Promise<boolean> {
  const now = new Date();
  const found = await SessionModel.exists({
    _id: sessionId,
    tenantId,
    userId,
    revokedAt: null,
    expiresAt: { $gt: now },
    absoluteExpiresAt: { $gt: now },
  }).exec();
  return found !== null;
}
