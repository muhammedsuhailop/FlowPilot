import {
  canManageRole,
  type AssignableRole,
  type InvitePreview,
  type InviteUserResponse,
  type TeamMember,
} from "@flowpilot/shared-types";
import { mongo, Types } from "mongoose";
import type { AuthResult, AuthService, ClientInfo } from "../auth/auth.service.js";
import { toPublicUser } from "../auth/auth.service.js";
import { hashPassword } from "../auth/password.js";
import {
  formatInviteToken,
  generateInviteSecret,
  hashInviteSecret,
  parseInviteToken,
} from "../auth/tokens.js";
import { toTenantId, type TenantId } from "../db/tenancy.js";
import type { AuthContext } from "../http/authenticate.js";
import { AppError } from "../http/errors.js";
import type { UserDocument } from "../models/user.model.js";
import {
  claimInvitation,
  createInvitation,
  findPendingInvitation,
  pendingInviteExpiries,
  revokePendingInvitations,
  unclaimInvitation,
} from "../repositories/invitation.repository.js";
import { findOrganization } from "../repositories/organization.repository.js";
import { revokeUserSessions } from "../repositories/session.repository.js";
import {
  createUser,
  deleteInvitedUser,
  findUserByEmailForLogin,
  findUserById,
  listUsers,
  updateUserIf,
} from "../repositories/user.repository.js";

const HOUR_MS = 60 * 60 * 1000;

export interface UserManagementSettings {
  /** HMAC key for invite secrets (the refresh-token key, domain-separated). */
  tokenKey: string;
  /** Web app origin used to build invite links, e.g. https://app.example.com */
  appBaseUrl: string;
  inviteTtlHours: number;
}

const userNotFound = () => new AppError(404, "USER_NOT_FOUND", "User not found");
const invalidInvite = () =>
  new AppError(400, "INVALID_INVITE", "This invite link is invalid or has expired");
const roleNotAllowed = () =>
  new AppError(403, "ROLE_NOT_ALLOWED", "You cannot manage users with this role");
const conflict = () =>
  new AppError(409, "CONFLICT", "The user was changed by someone else, reload and try again");

function isDuplicateEmail(err: unknown): boolean {
  return (
    err instanceof mongo.MongoServerError &&
    err.code === 11000 &&
    Object.keys(err.keyPattern ?? {}).includes("email")
  );
}

function toTeamMember(user: UserDocument, inviteExpiresAt?: Date): TeamMember {
  return {
    ...toPublicUser(user),
    createdAt: user.createdAt.toISOString(),
    ...(inviteExpiresAt ? { inviteExpiresAt: inviteExpiresAt.toISOString() } : {}),
  };
}

export class UserManagementService {
  constructor(
    private readonly auth: AuthService,
    private readonly settings: UserManagementSettings,
  ) {}

  async list(actor: AuthContext): Promise<TeamMember[]> {
    const users = await listUsers(actor.tenantId);
    const invited = users.filter((u) => u.status === "INVITED").map((u) => u._id);
    const expiries = await pendingInviteExpiries(actor.tenantId, invited);
    return users.map((u) => toTeamMember(u, expiries.get(String(u._id))));
  }

  async invite(
    actor: AuthContext,
    input: { email: string; fullName: string; role: AssignableRole },
  ): Promise<InviteUserResponse> {
    if (!canManageRole(actor.role, input.role)) throw roleNotAllowed();
    // Emails are unique platform-wide (login resolves the tenant from the email).
    if (await findUserByEmailForLogin(input.email)) {
      throw new AppError(409, "EMAIL_TAKEN", "An account with this email already exists");
    }
    let user: UserDocument;
    try {
      user = await createUser(actor.tenantId, {
        email: input.email,
        fullName: input.fullName,
        role: input.role,
        status: "INVITED",
      });
    } catch (err) {
      if (isDuplicateEmail(err)) {
        throw new AppError(409, "EMAIL_TAKEN", "An account with this email already exists");
      }
      throw err;
    }
    return this.issueInvite(actor, user);
  }

  /** New link for a still-INVITED user; every earlier link for them stops working. */
  async resendInvite(actor: AuthContext, userId: string): Promise<InviteUserResponse> {
    const user = await this.loadManageable(actor, userId);
    if (user.status !== "INVITED") {
      throw new AppError(409, "NOT_INVITED", "This user has already accepted their invite");
    }
    await revokePendingInvitations(actor.tenantId, user._id);
    return this.issueInvite(actor, user);
  }

  async cancelInvite(actor: AuthContext, userId: string): Promise<void> {
    const user = await this.loadManageable(actor, userId);
    if (user.status !== "INVITED") {
      throw new AppError(
        409,
        "NOT_INVITED",
        "Only pending invites can be cancelled; disable the user instead",
      );
    }
    await revokePendingInvitations(actor.tenantId, user._id);
    if (!(await deleteInvitedUser(actor.tenantId, user._id))) throw conflict();
  }

  async changeRole(actor: AuthContext, userId: string, role: AssignableRole): Promise<TeamMember> {
    const user = await this.loadManageable(actor, userId);
    if (!canManageRole(actor.role, role)) throw roleNotAllowed();
    if (user.role === role) return toTeamMember(user);

    const updated = await updateUserIf(actor.tenantId, user._id, { role: user.role }, { role });
    if (!updated) throw conflict();
    // The role is inside every access token, so end the user's sessions to apply it now.
    await revokeUserSessions(actor.tenantId, user._id, "ROLE_CHANGED");
    return toTeamMember(updated);
  }

  async changeStatus(
    actor: AuthContext,
    userId: string,
    status: "ACTIVE" | "DISABLED",
  ): Promise<TeamMember> {
    const user = await this.loadManageable(actor, userId);
    if (user.status === "INVITED") {
      throw new AppError(409, "NOT_ACTIVATED", "This user has not accepted their invite yet");
    }
    if (user.status === status) return toTeamMember(user);

    const updated = await updateUserIf(
      actor.tenantId,
      user._id,
      { status: user.status },
      { status },
    );
    if (!updated) throw conflict();
    if (status === "DISABLED") await revokeUserSessions(actor.tenantId, user._id, "USER_INACTIVE");
    return toTeamMember(updated);
  }

  /** What the invitee sees before choosing a password. Reveals nothing for bad links. */
  async previewInvite(rawToken: unknown): Promise<InvitePreview> {
    const { invitation, user, organization } = await this.loadPendingInvite(rawToken);
    return {
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      organizationName: organization.name,
      expiresAt: invitation.expiresAt.toISOString(),
    };
  }

  async acceptInvite(
    rawToken: unknown,
    password: string,
    fullName: string | undefined,
    client: ClientInfo,
  ): Promise<AuthResult> {
    // Cheap validity checks first, so bad links never cost an Argon2 hash.
    const { tokenHash, parsed, organization } = await this.loadPendingInvite(rawToken);
    const passwordHash = await hashPassword(password);

    const invitation = await claimInvitation(parsed.sessionId, tokenHash);
    if (!invitation) throw invalidInvite(); // used or revoked concurrently
    const tenantId = toTenantId(invitation.tenantId);

    const user = await updateUserIf(
      tenantId,
      invitation.userId,
      { status: "INVITED" },
      { passwordHash, status: "ACTIVE", ...(fullName ? { fullName } : {}) },
    );
    if (!user) {
      await unclaimInvitation(tenantId, invitation._id);
      throw invalidInvite();
    }
    return this.auth.issueSession(user, organization, tenantId, client);
  }

  private async loadPendingInvite(rawToken: unknown) {
    const parsed = parseInviteToken(rawToken);
    if (!parsed) throw invalidInvite();
    const tokenHash = hashInviteSecret(parsed.secret, this.settings.tokenKey);
    const invitation = await findPendingInvitation(parsed.sessionId, tokenHash);
    if (!invitation) throw invalidInvite();

    const tenantId = toTenantId(invitation.tenantId);
    const [user, organization] = await Promise.all([
      findUserById(tenantId, String(invitation.userId)),
      findOrganization(tenantId),
    ]);
    if (!user || user.status !== "INVITED") throw invalidInvite();
    if (!organization || organization.status !== "ACTIVE") {
      throw new AppError(403, "ORGANIZATION_SUSPENDED", "This organization is not active");
    }
    return { invitation, tokenHash, parsed, user, organization };
  }

  /** Loads a user of the caller's tenant that the caller may manage (not self, not above them). */
  private async loadManageable(actor: AuthContext, userId: string): Promise<UserDocument> {
    const user = await findUserById(actor.tenantId, userId);
    if (!user) throw userNotFound();
    if (user._id.equals(actor.userId)) {
      throw new AppError(403, "CANNOT_MODIFY_SELF", "You cannot change your own account here");
    }
    if (!canManageRole(actor.role, user.role)) throw roleNotAllowed();
    return user;
  }

  private async issueInvite(actor: AuthContext, user: UserDocument): Promise<InviteUserResponse> {
    const secret = generateInviteSecret();
    const expiresAt = new Date(Date.now() + this.settings.inviteTtlHours * HOUR_MS);
    const invitation = await createInvitation(actor.tenantId as TenantId, {
      userId: user._id,
      invitedBy: new Types.ObjectId(String(actor.userId)),
      tokenHash: hashInviteSecret(secret, this.settings.tokenKey),
      expiresAt,
    });
    const token = formatInviteToken(String(invitation._id), secret);
    // Fragment, not query: browsers never send it to servers, so it stays out of access logs,
    // proxies and Referer headers.
    const inviteUrl = new URL("/accept-invite", this.settings.appBaseUrl);
    inviteUrl.hash = `token=${token}`;
    return {
      user: toTeamMember(user, expiresAt),
      inviteUrl: inviteUrl.toString(),
      expiresAt: expiresAt.toISOString(),
    };
  }
}
