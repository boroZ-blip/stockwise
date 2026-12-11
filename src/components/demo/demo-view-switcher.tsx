"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { AlertBanner } from "@/components/ui/alert-banner";
import {
  DEMO_MOBILE_HEIGHT_PX,
  DEMO_MOBILE_WIDTH_PX,
  demoFramePath,
  type DemoView,
} from "@/lib/demo/view";

/**
 * Where this document sits. Read through `useSyncExternalStore` so the server
 * render and the first client render agree: `pending` until the browser has
 * answered, then `window` or `frame`. The value never changes while the page is
 * open, so the store has nothing to subscribe to.
 */
type Surface = "pending" | "window" | "frame";

function subscribeToSurface() {
  return () => {};
}

function readSurface(): Surface {
  return window.self === window.top ? "window" : "frame";
}

function readServerSurface(): Surface {
  return "pending";
}

/**
 * Demo View Switcher (Wave 5C) — a presentation frame, not a business setting.
 *
 * The approved approach is Option A from the discovery report: a same-origin
 * iframe gives a **real** viewport, so the application's existing `sm:`/`lg:`
 * media queries answer it the way they answer a phone. Nothing global is
 * rewritten, nothing is scaled, and the viewport meta tag is untouched.
 *
 * Key behaviours:
 *  - the frame is created once per demonstration and only its width changes, so
 *    the route and the page's client state (cart, filters, report range) survive
 *    a switch;
 *  - the frame loads the same URL on the same origin with the same cookies, so
 *    `requireAccount()`, `can()` and RLS still decide what is shown;
 *  - exactly one control exists: inside the frame it renders nothing, because
 *    the parent owns the state;
 *  - no `postMessage` is used at all, so there is no message to validate and no
 *    parent/child loop to break;
 *  - the control lives in a bar above the frame, never behind it, so it stays
 *    reachable and no focus trap is created.
 *
 * The whole component renders nothing unless `NEXT_PUBLIC_DEMO_VIEW=1`.
 */
export function DemoViewSwitcher({ enabled }: { enabled: boolean }) {
  const router = useRouter();

  const surface = useSyncExternalStore(subscribeToSurface, readSurface, readServerSurface);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<DemoView>("mobile");
  const [src, setSrc] = useState("");
  const [unreadable, setUnreadable] = useState(false);

  const frameRef = useRef<HTMLIFrameElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const firstClosedButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  const openFrame = useCallback((next: DemoView) => {
    setView(next);
    setUnreadable(false);
    setSrc(
      demoFramePath({
        pathname: window.location.pathname,
        search: window.location.search,
        hash: window.location.hash,
      }),
    );
    setOpen(true);
  }, []);

  const exitFrame = useCallback(() => {
    let next: string | null = null;
    try {
      const location = frameRef.current?.contentWindow?.location;
      if (location && typeof location.pathname === "string") {
        next = demoFramePath({
          pathname: location.pathname,
          search: location.search,
          hash: location.hash,
        });
      }
    } catch {
      next = null;
    }

    setOpen(false);
    setSrc("");
    setUnreadable(false);
    // Return to the route the presenter was last looking at.
    if (next !== null) router.replace(next);
  }, [router]);

  /**
   * Keeps the parent URL on the route shown in the frame, by reading the frame's
   * own location after each in-frame navigation. Same origin only, so the read
   * is allowed by the browser; if it ever fails the demo says so instead of
   * silently drifting.
   */
  const handleLoad = useCallback(() => {
    const frame = frameRef.current;
    if (!frame) return;
    try {
      const location = frame.contentWindow?.location;
      if (!location || typeof location.pathname !== "string") throw new Error("unreadable");
      setUnreadable(false);
      const next = demoFramePath({
        pathname: location.pathname,
        search: location.search,
        hash: location.hash,
      });
      const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (next !== current) window.history.replaceState(null, "", next);
    } catch {
      setUnreadable(true);
    }
  }, []);

  // Focus moves to the active view when the frame opens, and back to the first
  // control when it closes. Escape closes it too — for the parent's document only,
  // so the frame keeps its own Escape behaviour.
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      dialogRef.current?.querySelector<HTMLButtonElement>("[data-view-active='true']")?.focus();
      return;
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      firstClosedButtonRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      exitFrame();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, exitFrame]);

  if (!enabled || surface !== "window") return null;

  const segmentClass = (active: boolean) =>
    [
      "inline-flex min-h-[44px] items-center rounded-full px-3 text-sm font-semibold transition-colors",
      active ? "bg-brand text-white" : "text-body hover:bg-chip",
    ].join(" ");

  return (
    <>
      {open ? null : (
        <div className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-3 z-40 lg:bottom-4">
          <div
            role="group"
            aria-label="Demo view"
            className="flex items-center gap-1 rounded-full border border-line bg-surface p-1"
          >
            <span className="px-2 text-xs font-semibold text-muted">Demo</span>
            <button
              ref={firstClosedButtonRef}
              type="button"
              aria-pressed={false}
              onClick={() => openFrame("desktop")}
              className={segmentClass(false)}
            >
              Desktop
            </button>
            <button
              type="button"
              aria-pressed={false}
              onClick={() => openFrame("mobile")}
              className={segmentClass(false)}
            >
              Mobile
            </button>
          </div>
        </div>
      )}

      {open ? (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Demo view"
          className="fixed inset-0 z-50 flex flex-col bg-shell"
        >
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-surface px-3 py-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Demo view</span>

            <div role="group" aria-label="Demo view" className="flex items-center gap-1">
              <button
                type="button"
                aria-pressed={view === "desktop"}
                data-view-active={view === "desktop"}
                onClick={() => setView("desktop")}
                className={segmentClass(view === "desktop")}
              >
                Desktop
              </button>
              <button
                type="button"
                aria-pressed={view === "mobile"}
                data-view-active={view === "mobile"}
                onClick={() => setView("mobile")}
                className={segmentClass(view === "mobile")}
              >
                Mobile
              </button>
            </div>

            <span className="text-xs leading-4 text-body">
              {view === "mobile" ? `${DEMO_MOBILE_WIDTH_PX} px phone view` : "Full window"}
            </span>

            <button
              type="button"
              onClick={exitFrame}
              className="ml-auto inline-flex min-h-[44px] items-center rounded-xl border border-line px-3 text-sm font-semibold text-ink transition-colors hover:bg-chip"
            >
              Exit demo
            </button>
          </div>

          <span role="status" aria-live="polite" className="sr-only">
            {view === "mobile" ? "Mobile view" : "Desktop view"}
          </span>

          {unreadable ? (
            <div className="px-3 pt-2">
              <AlertBanner
                tone="warning"
                message="The demo frame could not be read, so the address bar may not follow it. Close the demo and open it again."
                dismissible={false}
              />
            </div>
          ) : null}

          {/* The frame is never narrower than 390 px: a narrow window scrolls, it
              does not squeeze the phone viewport and change the layout. The edge
              is a ring, not a border, because a border would take 2 px from the
              viewport and make it 388 px instead of a real phone width. */}
          <div className="flex min-h-0 flex-1 justify-center overflow-auto bg-shell sm:p-4">
            <div
              className={
                view === "mobile"
                  ? "h-full w-[390px] shrink-0 overflow-hidden rounded-xl bg-surface ring-1 ring-line"
                  : "h-full w-full overflow-hidden bg-surface"
              }
              style={view === "mobile" ? { maxHeight: DEMO_MOBILE_HEIGHT_PX } : undefined}
            >
              <iframe
                ref={frameRef}
                src={src}
                title="Stockwise application in the selected demo view"
                onLoad={handleLoad}
                className="h-full w-full border-0 bg-surface"
              />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
