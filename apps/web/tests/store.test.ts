import { UAE_DEFAULTS } from "@flowpilot/shared-types";
import { describe, expect, it } from "vitest";
import { store } from "../src/store";

describe("web store & UAE defaults", () => {
  it("initializes Redux store with flowpilotApi slice", () => {
    const state = store.getState();
    expect(state.flowpilotApi).toBeDefined();
    expect(UAE_DEFAULTS.currency).toBe("AED");
    expect(UAE_DEFAULTS.timezone).toBe("Asia/Dubai");
  });
});
