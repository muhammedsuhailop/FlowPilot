import {
  PERMISSIONS,
  ROLE_PERMISSIONS,
  USER_ROLES,
  can,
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
