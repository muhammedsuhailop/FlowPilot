import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { tenantOwnedFields, tenantScopePlugin } from "../db/tenancy.js";

/**
 * A single-use invite link for an INVITED user. The link's secret is never stored, only its
 * HMAC. Rows are kept after acceptance or revocation as a record of who invited whom.
 */
export interface Invitation {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  invitedBy: Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type InvitationDocument = HydratedDocument<Invitation>;

const invitationSchema = new Schema<Invitation>(
  {
    ...tenantOwnedFields,
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    invitedBy: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    tokenHash: { type: String, required: true, immutable: true },
    expiresAt: { type: Date, required: true, immutable: true },
    acceptedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "invitations" },
);

invitationSchema.index({ tenantId: 1, userId: 1, createdAt: -1 });
invitationSchema.plugin(tenantScopePlugin);

export const InvitationModel = model<Invitation>("Invitation", invitationSchema);
