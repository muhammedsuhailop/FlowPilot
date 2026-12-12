import type { UserRole, UserStatus } from "@flowpilot/shared-types";
import { isValidObjectId, type Types } from "mongoose";
import { SKIP_TENANT_SCOPE, type TenantId } from "../db/tenancy.js";
import { UserModel, type UserDocument } from "../models/user.model.js";

export interface CreateUserInput {
  email: string;
  fullName: string;
  role: UserRole;
  status?: UserStatus;
  passwordHash?: string;
}

export function createUser(tenantId: TenantId, input: CreateUserInput): Promise<UserDocument> {
  return UserModel.create({ ...input, tenantId });
}

/** Returns null for ids that are malformed or belong to another tenant: callers answer 404. */
export function findUserById(tenantId: TenantId, id: string): Promise<UserDocument | null> {
  if (!isValidObjectId(id)) return Promise.resolve(null);
  return UserModel.findOne({ _id: id, tenantId }).exec();
}

export function listUsers(tenantId: TenantId): Promise<UserDocument[]> {
  return UserModel.find({ tenantId }).sort({ createdAt: 1 }).exec();
}

/**
 * The one deliberate cross-tenant lookup: login knows only the email, and the tenant is derived
 * from the account found. Includes passwordHash, so the result must never be serialized as-is.
 */
export function findUserByEmailForLogin(email: string): Promise<UserDocument | null> {
  return UserModel.findOne({ email: email.trim().toLowerCase() })
    .select("+passwordHash")
    .setOptions(SKIP_TENANT_SCOPE)
    .exec();
}

/**
 * Compare-and-swap update: applies only if the user still has `expected` role/status, so two
 * concurrent admin actions cannot interleave on stale reads. Returns the updated user or null.
 */
export function updateUserIf(
  tenantId: TenantId,
  userId: Types.ObjectId,
  expected: { role?: UserRole; status?: UserStatus },
  changes: { role?: UserRole; status?: UserStatus; passwordHash?: string; fullName?: string },
): Promise<UserDocument | null> {
  return UserModel.findOneAndUpdate(
    { _id: userId, tenantId, ...expected },
    { $set: changes },
    { returnDocument: "after", runValidators: true },
  ).exec();
}

/** Only INVITED users (cancelled invites) are ever deleted; real accounts are disabled instead. */
export async function deleteInvitedUser(
  tenantId: TenantId,
  userId: Types.ObjectId,
): Promise<boolean> {
  const res = await UserModel.deleteOne({ _id: userId, tenantId, status: "INVITED" }).exec();
  return res.deletedCount === 1;
}
