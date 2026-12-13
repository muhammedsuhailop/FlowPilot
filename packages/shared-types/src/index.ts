/**
 * Shared domain contracts for FlowPilot AI (UAE AC Maintenance MVP).
 */

export const UAE_DEFAULTS = {
  currency: "AED",
  timezone: "Asia/Dubai",
  emirate: "Dubai",
  phoneRegex: /^\+971(?:5[024568]|2|3|4|6|7|9)\d{7}$/,
} as const;

/** Ordered from most to least privileged. */
export const USER_ROLES = ["BUSINESS_OWNER", "BUSINESS_ADMIN", "SUPPORT_AGENT", "VIEWER"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ["INVITED", "ACTIVE", "DISABLED"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const ORGANIZATION_STATUSES = ["ACTIVE", "SUSPENDED"] as const;
export type OrganizationStatus = (typeof ORGANIZATION_STATUSES)[number];

export const WEEK_DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

export type AcType = "SPLIT" | "CENTRAL_DUCTED" | "CHILLER" | "WINDOW" | "UNKNOWN";

export type IssueCategory =
  | "NOT_COOLING"
  | "WATER_LEAK"
  | "STRANGE_NOISE"
  | "BAD_ODOR"
  | "ROUTINE_SERVICE"
  | "THERMOSTAT_ISSUE"
  | "AMC_ENQUIRY";

export type UrgencyLevel = "EMERGENCY" | "HIGH" | "NORMAL";

export type TimeWindow = "MORNING" | "AFTERNOON" | "EVENING";

export type ServiceRequestStatus =
  | "DRAFT_PENDING_APPROVAL"
  | "APPROVED"
  | "SCHEDULED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED";

export type DocumentStatus =
  | "UPLOADED"
  | "VALIDATING"
  | "PROCESSING"
  | "CHUNKING"
  | "EMBEDDING"
  | "INDEXING"
  | "COMPLETED"
  | "FAILED";

export type ConversationStatus =
  "OPEN" | "AWAITING_CUSTOMER_INFO" | "PENDING_APPROVAL" | "RESOLVED";

export interface HealthResponse {
  status: "ok";
  service: string;
  timestamp: string;
  defaults: {
    currency: typeof UAE_DEFAULTS.currency;
    timezone: typeof UAE_DEFAULTS.timezone;
  };
}

// ---------- Auth API (services/api /api/auth/*) ----------

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
}

export interface PublicOrganization {
  id: string;
  name: string;
  slug: string;
  currency: string;
  timezone: string;
}

export interface RegisterRequest {
  organizationName: string;
  /** Optional URL-safe slug; derived from organizationName when omitted. */
  organizationSlug?: string;
  fullName: string;
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

/**
 * Returned by register, login and refresh. The refresh token is never in the body: it is set as
 * an httpOnly cookie scoped to /api/auth. Keep the access token in memory only.
 */
export interface AuthResponse {
  accessToken: string;
  tokenType: "Bearer";
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: PublicUser;
  organization: PublicOrganization;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

// ---------- RBAC (docs/00-product/user-personas.md §2) ----------

/**
 * Fine-grained permissions. "Read-only" and "Limited" cells in the persona matrix are split into
 * separate view/act permissions so every cell maps to a yes/no check.
 */
export const PERMISSIONS = [
  "ORG_SETTINGS_MANAGE",
  "USERS_MANAGE",
  "KNOWLEDGE_BASE_MANAGE",
  "ZONES_MANAGE",
  "ASSISTANT_VIEW",
  "ASSISTANT_ASK",
  "CUSTOMERS_VIEW",
  "CUSTOMERS_MANAGE",
  "SERVICE_REQUESTS_VIEW",
  "SERVICE_REQUESTS_MANAGE",
  "SERVICE_REQUESTS_APPROVE",
  "DASHBOARD_VIEW",
  "DASHBOARD_VIEW_FULL",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const AGENT_PERMISSIONS = [
  "ASSISTANT_VIEW",
  "ASSISTANT_ASK",
  "CUSTOMERS_VIEW",
  "CUSTOMERS_MANAGE",
  "SERVICE_REQUESTS_VIEW",
  "SERVICE_REQUESTS_MANAGE",
  "SERVICE_REQUESTS_APPROVE",
  "DASHBOARD_VIEW",
] as const satisfies readonly Permission[];

const ADMIN_PERMISSIONS = [
  ...AGENT_PERMISSIONS,
  "USERS_MANAGE",
  "KNOWLEDGE_BASE_MANAGE",
  "ZONES_MANAGE",
  "DASHBOARD_VIEW_FULL",
] as const satisfies readonly Permission[];

export const ROLE_PERMISSIONS: Readonly<Record<UserRole, readonly Permission[]>> = {
  BUSINESS_OWNER: [...ADMIN_PERMISSIONS, "ORG_SETTINGS_MANAGE"],
  BUSINESS_ADMIN: ADMIN_PERMISSIONS,
  SUPPORT_AGENT: AGENT_PERMISSIONS,
  // Read-only: sees the assistant, customers, service requests and the full dashboard.
  VIEWER: [
    "ASSISTANT_VIEW",
    "CUSTOMERS_VIEW",
    "SERVICE_REQUESTS_VIEW",
    "DASHBOARD_VIEW",
    "DASHBOARD_VIEW_FULL",
  ],
};

export function can(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

// ---------- User management (services/api /api/users/*, /api/auth/invites/*) ----------

/** Higher number = more privilege. */
export const ROLE_RANK: Readonly<Record<UserRole, number>> = {
  BUSINESS_OWNER: 4,
  BUSINESS_ADMIN: 3,
  SUPPORT_AGENT: 2,
  VIEWER: 1,
};

/** Roles that can ever be given through invites or role changes. There is exactly one owner. */
export const ASSIGNABLE_ROLES = ["BUSINESS_ADMIN", "SUPPORT_AGENT", "VIEWER"] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

/**
 * Whether `actor` may invite into, change, disable or cancel a user with role `target`:
 * never the owner, never above the actor's own rank. Self-changes are blocked separately.
 */
export function canManageRole(actor: UserRole, target: UserRole): boolean {
  if (target === "BUSINESS_OWNER") return false;
  return can(actor, "USERS_MANAGE") && ROLE_RANK[target] <= ROLE_RANK[actor];
}

/** Roles `actor` may assign, for role pickers. */
export function assignableRolesFor(actor: UserRole): AssignableRole[] {
  return ASSIGNABLE_ROLES.filter((role) => canManageRole(actor, role));
}

export interface TeamMember extends PublicUser {
  createdAt: string;
  /** Set for INVITED users with a live invite link. */
  inviteExpiresAt?: string;
}

export interface InviteUserRequest {
  email: string;
  fullName: string;
  role: AssignableRole;
}

/** `inviteUrl` carries the only copy of the secret: show it once and let the admin share it. */
export interface InviteUserResponse {
  user: TeamMember;
  inviteUrl: string;
  expiresAt: string;
}

export interface InvitePreviewRequest {
  token: string;
}

export interface InvitePreview {
  email: string;
  fullName: string;
  role: UserRole;
  organizationName: string;
  expiresAt: string;
}

export interface AcceptInviteRequest {
  token: string;
  password: string;
  /** Optional correction of the name the admin entered. */
  fullName?: string;
}

export interface UpdateUserRoleRequest {
  role: AssignableRole;
}

export interface UpdateUserStatusRequest {
  status: "ACTIVE" | "DISABLED";
}
