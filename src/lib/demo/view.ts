/**
 * Demo View Switcher — pure rules (Wave 5C).
 *
 * The switcher exists so one physical device can demonstrate both responsive
 * layouts. It is a demonstration tool, not a business setting:
 *
 *  - it is opt-in through `NEXT_PUBLIC_DEMO_VIEW=1`, which is set for the
 *    Preview environment only, so a normal deployment renders no control;
 *  - it never stores a preference, so a later visit starts from the real
 *    device layout;
 *  - it changes no permission, no route and no record. It only decides how
 *    large the presentation frame is.
 *
 * Nothing here touches React or the DOM, so every rule is unit-testable.
 */

/** The two views the presenter may choose between. */
export type DemoView = "desktop" | "mobile";

/** Name of the environment flag. Documented in `.env.example`. */
export const DEMO_VIEW_FLAG = "NEXT_PUBLIC_DEMO_VIEW";

/**
 * A phone reference viewport. The frame is a real 390 px viewport, so the
 * application's own `sm:`/`lg:` media queries answer it exactly as they answer a
 * phone — no global style is rewritten and nothing is scaled.
 */
export const DEMO_MOBILE_WIDTH_PX = 390;
export const DEMO_MOBILE_HEIGHT_PX = 844;

/**
 * Whether the switcher may render. Only the exact value `"1"` enables it, so an
 * empty string, `"0"`, `"true"` or a missing value all keep it off.
 */
export function isDemoViewEnabled(value: string | undefined = process.env.NEXT_PUBLIC_DEMO_VIEW): boolean {
  return value === "1";
}

/** The frame width for a view: a real phone viewport, or the whole window. */
export function demoFrameWidth(view: DemoView): string {
  return view === "mobile" ? `${DEMO_MOBILE_WIDTH_PX}px` : "100%";
}

/**
 * The path the frame starts on: the route the presenter is looking at, so the
 * demonstration begins where they left off rather than at a fixed screen.
 *
 * Only a same-origin absolute path is accepted (a value that does not start with
 * one `/` would be a protocol-relative or absolute URL), and the query and hash
 * are carried so a selected report range survives.
 */
export function demoFramePath(input: {
  pathname: string;
  search?: string;
  hash?: string;
}): string {
  const pathname =
    input.pathname.startsWith("/") && !input.pathname.startsWith("//") ? input.pathname : "/dashboard";
  const search = input.search?.startsWith("?") ? input.search : "";
  const hash = input.hash?.startsWith("#") ? input.hash : "";
  return `${pathname}${search}${hash}`;
}
