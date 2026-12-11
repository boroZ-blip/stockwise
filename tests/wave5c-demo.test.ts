/**
 * Wave 5C — Demo View Switcher rules.
 *
 * The switcher is a classroom tool, so the tests pin the three things that keep
 * it from becoming anything else: it is off unless the flag is exactly `1`, it
 * never builds a path that leaves the application, and the phone view is a real
 * 390 px viewport rather than a scaled desktop.
 */
import { describe, expect, it } from "vitest";

import {
  DEMO_MOBILE_HEIGHT_PX,
  DEMO_MOBILE_WIDTH_PX,
  demoFramePath,
  demoFrameWidth,
  isDemoViewEnabled,
} from "@/lib/demo/view";

describe("demo flag", () => {
  it("is enabled only by the exact value 1", () => {
    expect(isDemoViewEnabled("1")).toBe(true);
    expect(isDemoViewEnabled(undefined)).toBe(false);
    expect(isDemoViewEnabled("")).toBe(false);
    expect(isDemoViewEnabled("0")).toBe(false);
    expect(isDemoViewEnabled("true")).toBe(false);
    expect(isDemoViewEnabled("yes")).toBe(false);
    expect(isDemoViewEnabled(" 1 ")).toBe(false);
  });
});

describe("frame geometry", () => {
  it("uses a real phone viewport for mobile and the window for desktop", () => {
    expect(demoFrameWidth("mobile")).toBe(`${DEMO_MOBILE_WIDTH_PX}px`);
    expect(demoFrameWidth("mobile")).toBe("390px");
    expect(demoFrameWidth("desktop")).toBe("100%");
    expect(DEMO_MOBILE_HEIGHT_PX).toBe(844);
  });
});

describe("frame path", () => {
  it("starts on the route the presenter is looking at", () => {
    expect(demoFramePath({ pathname: "/inventory" })).toBe("/inventory");
    expect(demoFramePath({ pathname: "/inventory/6" })).toBe("/inventory/6");
  });

  it("carries a selected report range", () => {
    expect(
      demoFramePath({ pathname: "/reports", search: "?from=2026-12-01&to=2026-12-10" }),
    ).toBe("/reports?from=2026-12-01&to=2026-12-10");
  });

  it("carries a hash and drops a malformed query or hash", () => {
    expect(demoFramePath({ pathname: "/ai", hash: "#trash" })).toBe("/ai#trash");
    expect(demoFramePath({ pathname: "/ai", search: "from=2026", hash: "trash" })).toBe("/ai");
  });

  it("never builds a path outside the application", () => {
    // A protocol-relative or absolute value would leave the origin.
    expect(demoFramePath({ pathname: "//example.com/steal" })).toBe("/dashboard");
    expect(demoFramePath({ pathname: "https://example.com" })).toBe("/dashboard");
    expect(demoFramePath({ pathname: "" })).toBe("/dashboard");
    expect(demoFramePath({ pathname: "inventory" })).toBe("/dashboard");
  });
});
