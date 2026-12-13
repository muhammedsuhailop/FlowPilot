import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { tenantOwnedFields, tenantScopePlugin } from "../db/tenancy.js";

export const SESSION_REVOKE_REASONS = [
  "LOGOUT",
  "REUSE_DETECTED",
  "USER_INACTIVE",
  "ORGANIZATION_INACTIVE",
  /** Access tokens carry the role, so a role change ends sessions to apply it immediately. */
  "ROLE_CHANGED",
] as const;
export type SessionRevokeReason = (typeof SESSION_REVOKE_REASONS)[number];

/** One row per signed-in device. The refresh token itself is never stored, only its HMAC. */
export interface Session {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string;
  /** Hash of the token this one replaced; presenting it again means the old token was stolen. */
  previousTokenHash: string | null;
  /** Sliding expiry, extended on refresh but never beyond absoluteExpiresAt. */
  expiresAt: Date;
  absoluteExpiresAt: Date;
  lastUsedAt: Date;
  revokedAt: Date | null;
  revokedReason: SessionRevokeReason | null;
  userAgent: string | null;
  ip: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type SessionDocument = HydratedDocument<Session>;

const sessionSchema = new Schema<Session>(
  {
    ...tenantOwnedFields,
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    tokenHash: { type: String, required: true },
    previousTokenHash: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    absoluteExpiresAt: { type: Date, required: true, immutable: true },
    lastUsedAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, enum: [...SESSION_REVOKE_REASONS, null], default: null },
    userAgent: { type: String, default: null, maxlength: 512 },
    ip: { type: String, default: null, maxlength: 64 },
  },
  { timestamps: true, collection: "sessions" },
);

// MongoDB deletes sessions once their sliding expiry passes (revoked ones included, which keeps
// them around long enough to detect replay of their last token).
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ tenantId: 1, userId: 1 });

sessionSchema.plugin(tenantScopePlugin);

export const SessionModel = model<Session>("Session", sessionSchema);
