import { randomBytes } from "node:crypto";
import type {
  AuthResponse,
  PublicOrganization,
  PublicUser,
  UserRole,
} from "@flowpilot/shared-types";
import { mongo } from "mongoose";
import { toTenantId, type TenantId } from "../db/tenancy.js";
import { AppError } from "../http/errors.js";
import {
  ORGANIZATION_SLUG,
  OrganizationModel,
  type OrganizationDocument,
} from "../models/organization.model.js";
import type { UserDocument } from "../models/user.model.js";
import { createOrganization, findOrganization } from "../repositories/organization.repository.js";
import {
  createSession,
  findSessionByPreviousHash,
  revokeSessionById,
  revokeSessionByToken,
  rotateSession,
} from "../repositories/session.repository.js";
import {
  createUser,
  findUserByEmailForLogin,
  findUserById,
} from "../repositories/user.repository.js";
import { hashPassword, verifyAgainstDummy, verifyPassword } from "./password.js";
import {
  formatRefreshToken,
  generateRefreshSecret,
  hashRefreshSecret,
  parseRefreshToken,
  signAccessToken,
  type TokenKeys,
} from "./tokens.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface AuthSettings extends TokenKeys {
  refreshTokenTtlDays: number;
  sessionMaxAgeDays: number;
}

export interface ClientInfo {
  userAgent?: string | null;
  ip?: string | null;
}

/** Everything a route needs: the JSON body plus the refresh token to put in the cookie. */
export interface AuthResult {
  body: AuthResponse;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export interface RegisterInput {
  organizationName: string;
  organizationSlug?: string;
  fullName: string;
  email: string;
  password: string;
}

const INVALID_CREDENTIALS = () =>
  new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
const INVALID_REFRESH = () =>
  new AppError(401, "INVALID_REFRESH_TOKEN", "Session expired, please sign in again");

function isDuplicateKey(err: unknown, field?: string): boolean {
  if (!(err instanceof mongo.MongoServerError) || err.code !== 11000) return false;
  return field === undefined || Object.keys(err.keyPattern ?? {}).includes(field);
}

export function toPublicUser(user: UserDocument): PublicUser {
  return {
    id: String(user._id),
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    status: user.status,
  };
}

export function toPublicOrganization(org: OrganizationDocument): PublicOrganization {
  return {
    id: String(org._id),
    name: org.name,
    slug: org.slug,
    currency: org.currency,
    timezone: org.timezone,
  };
}

/** "CoolBreeze AC Services LLC" -> "coolbreeze-ac-services-llc" (ASCII, URL-safe, 3..50 chars). */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return slug.length >= 3 && ORGANIZATION_SLUG.test(slug) ? slug : "org";
}

export class AuthService {
  constructor(private readonly settings: AuthSettings) {}

  async register(input: RegisterInput, client: ClientInfo): Promise<AuthResult> {
    if (await findUserByEmailForLogin(input.email)) {
      throw new AppError(409, "EMAIL_TAKEN", "An account with this email already exists");
    }
    const passwordHash = await hashPassword(input.password);
    const { organization, tenantId } = await this.createOrganizationWithSlug(input);

    let user: UserDocument;
    try {
      user = await createUser(tenantId, {
        email: input.email,
        fullName: input.fullName,
        role: "BUSINESS_OWNER",
        status: "ACTIVE",
        passwordHash,
      });
    } catch (err) {
      // No multi-document transaction on a standalone MongoDB: compensate so a failed signup
      // never leaves an owner-less organization behind.
      await OrganizationModel.deleteOne({ _id: organization._id }).exec();
      if (isDuplicateKey(err, "email")) {
        throw new AppError(409, "EMAIL_TAKEN", "An account with this email already exists");
      }
      throw err;
    }
    return this.issueSession(user, organization, tenantId, client);
  }

  async login(email: string, password: string, client: ClientInfo): Promise<AuthResult> {
    const user = await findUserByEmailForLogin(email);
    if (!user?.passwordHash) {
      await verifyAgainstDummy(password);
      throw INVALID_CREDENTIALS();
    }
    if (!(await verifyPassword(user.passwordHash, password))) throw INVALID_CREDENTIALS();

    // Account state is only revealed to someone who already proved the password.
    if (user.status !== "ACTIVE") {
      throw new AppError(403, "ACCOUNT_DISABLED", "This account is not active");
    }
    const tenantId = toTenantId(user.tenantId);
    const organization = await findOrganization(tenantId);
    if (!organization || organization.status !== "ACTIVE") {
      throw new AppError(403, "ORGANIZATION_SUSPENDED", "This organization is not active");
    }
    return this.issueSession(user, organization, tenantId, client);
  }

  async refresh(rawToken: unknown): Promise<AuthResult> {
    const parsed = parseRefreshToken(rawToken);
    if (!parsed) throw INVALID_REFRESH();

    const presentedHash = hashRefreshSecret(parsed.secret, this.settings.refreshSecret);
    const nextSecret = generateRefreshSecret();
    const session = await rotateSession(
      parsed.sessionId,
      presentedHash,
      hashRefreshSecret(nextSecret, this.settings.refreshSecret),
      this.settings.refreshTokenTtlDays * DAY_MS,
    );

    if (!session) {
      const replayed = await findSessionByPreviousHash(parsed.sessionId, presentedHash);
      if (replayed) {
        // The previous token was used again after rotation: assume it was stolen and kill the
        // whole session, so neither the attacker nor the victim can keep refreshing it.
        await revokeSessionById(replayed._id, "REUSE_DETECTED");
        throw new AppError(401, "REFRESH_TOKEN_REUSED", "Session revoked, please sign in again");
      }
      throw INVALID_REFRESH();
    }

    const tenantId = toTenantId(session.tenantId);
    const [user, organization] = await Promise.all([
      findUserById(tenantId, String(session.userId)),
      findOrganization(tenantId),
    ]);
    if (!user || user.status !== "ACTIVE") {
      await revokeSessionById(session._id, "USER_INACTIVE");
      throw INVALID_REFRESH();
    }
    if (!organization || organization.status !== "ACTIVE") {
      await revokeSessionById(session._id, "ORGANIZATION_INACTIVE");
      throw INVALID_REFRESH();
    }

    // Role and status are re-read here, so changes take effect within one access-token lifetime.
    return {
      body: await this.buildResponse(user, organization, String(session._id)),
      refreshToken: formatRefreshToken(String(session._id), nextSecret),
      refreshExpiresAt: session.expiresAt,
    };
  }

  /** Idempotent: unknown, expired or already-revoked tokens are simply ignored. */
  async logout(rawToken: unknown): Promise<void> {
    const parsed = parseRefreshToken(rawToken);
    if (!parsed) return;
    await revokeSessionByToken(
      parsed.sessionId,
      hashRefreshSecret(parsed.secret, this.settings.refreshSecret),
    );
  }

  private async createOrganizationWithSlug(input: RegisterInput) {
    const requested = input.organizationSlug;
    const base = requested ?? slugify(input.organizationName);
    for (let attempt = 0; attempt < 5; attempt++) {
      // Derived slugs get a random suffix on collision; an explicitly requested slug does not.
      const slug = attempt === 0 ? base : `${base.slice(0, 50)}-${randomBytes(3).toString("hex")}`;
      try {
        return await createOrganization({ name: input.organizationName, slug });
      } catch (err) {
        if (!isDuplicateKey(err, "slug")) throw err;
        if (requested) {
          throw new AppError(409, "SLUG_TAKEN", "This organization URL is already taken");
        }
      }
    }
    throw new AppError(
      409,
      "SLUG_TAKEN",
      "Could not allocate an organization URL, try another name",
    );
  }

  /** Opens a new device session and returns tokens; used by login, register and invite accept. */
  async issueSession(
    user: UserDocument,
    organization: OrganizationDocument,
    tenantId: TenantId,
    client: ClientInfo,
  ): Promise<AuthResult> {
    const now = Date.now();
    const absoluteExpiresAt = new Date(now + this.settings.sessionMaxAgeDays * DAY_MS);
    const expiresAt = new Date(
      Math.min(now + this.settings.refreshTokenTtlDays * DAY_MS, absoluteExpiresAt.getTime()),
    );
    const secret = generateRefreshSecret();
    const session = await createSession(tenantId, {
      userId: user._id,
      tokenHash: hashRefreshSecret(secret, this.settings.refreshSecret),
      expiresAt,
      absoluteExpiresAt,
      userAgent: client.userAgent ?? null,
      ip: client.ip ?? null,
    });
    return {
      body: await this.buildResponse(user, organization, String(session._id)),
      refreshToken: formatRefreshToken(String(session._id), secret),
      refreshExpiresAt: expiresAt,
    };
  }

  private async buildResponse(
    user: UserDocument,
    organization: OrganizationDocument,
    sessionId: string,
  ): Promise<AuthResponse> {
    const accessToken = await signAccessToken(
      {
        userId: String(user._id),
        tenantId: String(user.tenantId),
        role: user.role as UserRole,
        sessionId,
      },
      this.settings,
    );
    return {
      accessToken,
      tokenType: "Bearer",
      expiresIn: this.settings.accessTokenTtlSeconds,
      user: toPublicUser(user),
      organization: toPublicOrganization(organization),
    };
  }
}
