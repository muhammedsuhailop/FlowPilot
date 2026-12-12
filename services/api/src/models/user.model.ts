import { USER_ROLES, USER_STATUSES, type UserRole, type UserStatus } from "@flowpilot/shared-types";
import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { publicJson } from "../db/serialize.js";
import { tenantOwnedFields, tenantScopePlugin } from "../db/tenancy.js";

export interface User {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  email: string;
  /** Excluded from queries by default; select explicitly with `+passwordHash` for login only. */
  passwordHash?: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<User>;

// Pragmatic shape check; deliverability is proven by the invite/login flow, not by regex.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new Schema<User>(
  {
    ...tenantOwnedFields,
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      match: EMAIL,
    },
    // Not required at the schema level: INVITED users have no password until they accept.
    passwordHash: { type: String, select: false },
    fullName: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    role: { type: String, enum: USER_ROLES, required: true },
    status: { type: String, enum: USER_STATUSES, default: "ACTIVE" },
  },
  { timestamps: true, collection: "users" },
);

// MVP: one account per email across the platform, so login can resolve the tenant from email.
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ tenantId: 1, role: 1 });

userSchema.plugin(tenantScopePlugin);

userSchema.set("toJSON", publicJson(["passwordHash"]));

export const UserModel = model<User>("User", userSchema);
