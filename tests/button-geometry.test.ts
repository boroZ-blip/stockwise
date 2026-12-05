import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Button, buttonClasses } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";

/**
 * The approved Figma exports measure the auth primary button at 52 px (2x PNG
 * halved), while COMPONENT_INVENTORY.md records 48 px and the earlier Phase 1.5
 * review recorded 54 px. Stage 2 (VQ-02) adopted the measured 52 px for the auth
 * submit path only; every other control keeps its reviewed 54 px.
 */
describe("button heights", () => {
  it("renders the auth submit at 52 px", () => {
    expect(buttonClasses("primary", "w-full", "auth")).toContain("min-h-[52px]");
    expect(buttonClasses("primary", "w-full", "auth")).not.toContain("min-h-[54px]");
  });

  it("keeps the default control height at 54 px", () => {
    expect(buttonClasses()).toContain("min-h-[54px]");
    expect(buttonClasses("secondary", "w-full")).toContain("min-h-[54px]");
    expect(buttonClasses("secondary", "w-full")).not.toContain("min-h-[52px]");
  });

  it("carries the shared geometry and variant tokens for both heights", () => {
    for (const classes of [buttonClasses("primary", "", "auth"), buttonClasses("primary")]) {
      expect(classes).toContain("rounded-xl");
      expect(classes).toContain("text-base");
      expect(classes).toContain("font-semibold");
      expect(classes).toContain("bg-brand");
    }
  });
});

/**
 * The class-level assertions above cannot see which height a component actually
 * asks for, so they stayed green if `SubmitButton` stopped defaulting to `auth`.
 * These render the real components (server markup, no DOM needed) and read the
 * class attribute that reaches the browser.
 */
describe("SubmitButton height wiring", () => {
  type SubmitProps = { height?: "default" | "auth"; className?: string };

  // `SubmitButton` takes its label as a required child, which `createElement`
  // then demands inside the props object; the lint rules forbid that. This local
  // view keeps the children argument and still types the props the test passes.
  const Submit = SubmitButton as unknown as (props: SubmitProps) => ReactElement;

  function renderClasses(element: ReactElement) {
    const html = renderToStaticMarkup(element);
    const match = html.match(/class="([^"]*)"/);
    if (!match) throw new Error(`rendered element has no class attribute: ${html}`);
    return match[1];
  }

  it("defaults to the 52 px auth height", () => {
    const classes = renderClasses(createElement(Submit, null, "Sign In"));

    expect(classes).toContain("min-h-[52px]");
    expect(classes).not.toContain("min-h-[54px]");
  });

  it("submits its form and keeps the caller's classes", () => {
    const html = renderToStaticMarkup(createElement(Submit, { className: "w-full" }, "Sign In"));

    expect(html).toContain('type="submit"');
    expect(html).toContain("w-full");
    expect(html).toContain("Sign In");
  });

  it("still accepts the default height explicitly", () => {
    const classes = renderClasses(createElement(Submit, { height: "default" }, "Sign In"));

    expect(classes).toContain("min-h-[54px]");
    expect(classes).not.toContain("min-h-[52px]");
  });

  it("leaves ordinary Button controls at 54 px", () => {
    const classes = renderClasses(createElement(Button, null, "Reset"));

    expect(classes).toContain("min-h-[54px]");
    expect(classes).not.toContain("min-h-[52px]");
  });
});
