import {
  PERMISSIONS,
  ROLE_PERMISSIONS,
  USER_ROLES,
  assignableRolesFor,
  can,
  canManageRole,
  type Permission,
} from "@flowpilot/shared-types";
import { describe, expect, it } from "vitest";

// Transcribed from docs/00-product/user-personas.md §2. "Read-only"/"Limited" cells are split
// into view (granted) vs act (denied) permissions. [Owner, Admin, Agent, Viewer]
const MATRIX: Record<Permission, [boolean, boolean, boolean, boolean]> = {
  ORG_SETTINGS_MANAGE: [true, false, false, false],
  USERS_MANAGE: [true, true, false, false],
  KNOWLEDGE_BASE_MANAGE: [true, true, false, false],
  ZONES_MANAGE: [true, true, false, false],
  ASSISTANT_VIEW: [true, true, true, true],
  ASSISTANT_ASK: [true, true, true, false],
  CUSTOMERS_VIEW: [true, true, true, true],
  CUSTOMERS_MANAGE: [true, true, true, false],
  SERVICE_REQUESTS_VIEW: [true, true, true, true],
  SERVICE_REQUESTS_MANAGE: [true, true, true, false],
  SERVICE_REQUESTS_APPROVE: [true, true, true, false],
  DASHBOARD_VIEW: [true, true, true, true],
  DASHBOARD_VIEW_FULL: [true, true, false, true],
};

describe("RBAC matrix", () => {
  it("covers every permission", () => {
    expect(Object.keys(MATRIX).sort()).toEqual([...PERMISSIONS].sort());
  });

  it.each(PERMISSIONS)("%s matches the persona matrix for every role", (permission) => {
    const actual = USER_ROLES.map((role) => can(role, permission));
    expect(actual).toEqual(MATRIX[permission]);
  });

  it("grants no duplicate or unknown permissions", () => {
    for (const role of USER_ROLES) {
      const granted = ROLE_PERMISSIONS[role];
      expect(new Set(granted).size).toBe(granted.length);
      for (const p of granted) expect(PERMISSIONS).toContain(p);
    }
  });

  it("denies unknown roles", () => {
    expect(can("PLATFORM_ADMIN" as never, "DASHBOARD_VIEW")).toBe(false);
  });
});

describe("role hierarchy (ADR-0006)", () => {
  it("lets each role manage only roles at or below it, never the owner", () => {
    // rows: actor, columns: target [Owner, Admin, Agent, Viewer]
    const expected: Record<string, boolean[]> = {
      BUSINESS_OWNER: [false, true, true, true],
      BUSINESS_ADMIN: [false, true, true, true],
      SUPPORT_AGENT: [false, false, false, false],
      VIEWER: [false, false, false, false],
    };
    for (const actor of USER_ROLES) {
      expect(USER_ROLES.map((target) => canManageRole(actor, target))).toEqual(expected[actor]);
    }
  });

  it("offers role pickers only assignable roles", () => {
    expect(assignableRolesFor("BUSINESS_OWNER")).toEqual([
      "BUSINESS_ADMIN",
      "SUPPORT_AGENT",
      "VIEWER",
    ]);
    expect(assignableRolesFor("BUSINESS_ADMIN")).toEqual([
      "BUSINESS_ADMIN",
      "SUPPORT_AGENT",
      "VIEWER",
    ]);
    expect(assignableRolesFor("SUPPORT_AGENT")).toEqual([]);
  });
});
