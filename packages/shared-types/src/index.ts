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
