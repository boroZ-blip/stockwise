"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";

import { AppNav } from "@/components/app-nav";

/**
 * Authenticated application shell.
 *
 * Geometry follows the Figma frames: a 390 px mobile column, a 16 px content
 * inset, a 24 px bold screen title, and an 80 px bottom navigation. On wider
 * screens the same 390 px column stays centred instead of being stretched into
 * a desktop layout the design does not contain (see RESPONSIVE_DESIGN_REPORT.md).
 *
 * The column is exactly one viewport tall and `<main>` is its scroll container,
 * so the navigation always occupies its own 80 px band. That keeps the last row
 * of content above the navigation on short viewports instead of passing behind
 * a pinned bar (Stage 2, VQ-05). Tabs are added above this shell, so nothing is
 * reserved when the content already fits.
 *
 * Because `<main>` scrolls, the document itself has no scrollable overflow, and
 * the browser has nothing to move when a scrolling key is pressed while focus
 * sits on the document body. `useDocumentScrollKeys` forwards those keys to
 * `<main>` for exactly that case (Stage 2.1).
 */

const LINE_SCROLL_PX = 40;
const PAGE_SCROLL_RATIO = 0.875;

type ScrollKeyDeltas = "line" | "page" | "start" | "end";

const SCROLL_KEYS: Record<string, ScrollKeyDeltas> = {
  ArrowDown: "line",
  ArrowUp: "line",
  PageDown: "page",
  PageUp: "page",
  " ": "page",
  Home: "start",
  End: "end",
};

/**
 * Restores keyboard scrolling when nothing inside the page has focus.
 *
 * Only keys pressed while the document body (or root element) is the active
 * element are redirected: as soon as focus is on a link, button, input or any
 * other control, this listener returns immediately and the browser's own
 * behaviour applies unchanged. It also stands down when the document itself
 * can scroll (so it never competes with native scrolling) and when there is
 * nothing to scroll. No shortcut is added and no other key is intercepted.
 */
function useDocumentScrollKeys(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const main = ref.current;
    if (!main) return;

    function handleKeyDown(event: KeyboardEvent) {
      const intent = SCROLL_KEYS[event.key];
      if (!intent) return;
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;

      // Shift + an arrow/Home/End is how text selection is extended, so leave
      // those to the browser. Shift+Space (page up) is still forwarded below.
      if (event.shiftKey && event.key !== " ") return;

      // A control or editable field owns the keyboard; leave it alone.
      const focused = document.activeElement;
      if (focused && focused !== document.body && focused !== document.documentElement) return;

      const root = document.scrollingElement;
      if (root && root.scrollHeight > root.clientHeight + 1) return;
      if (!main || main.scrollHeight <= main.clientHeight) return;

      const page = Math.round(main.clientHeight * PAGE_SCROLL_RATIO);
      let top: number;
      switch (intent) {
        case "line":
          top = main.scrollTop + (event.key === "ArrowDown" ? LINE_SCROLL_PX : -LINE_SCROLL_PX);
          break;
        case "page":
          top = main.scrollTop + (event.shiftKey || event.key === "PageUp" ? -page : page);
          break;
        case "start":
          top = 0;
          break;
        case "end":
          top = main.scrollHeight;
          break;
      }

      main.scrollTo({ top });
      event.preventDefault();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [ref]);
}

export function AppShell({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const mainRef = useRef<HTMLElement>(null);
  useDocumentScrollKeys(mainRef);

  return (
    <div className="h-dvh bg-shell">
      <div className="mx-auto flex h-full w-full max-w-[390px] flex-col overflow-hidden bg-shell sm:border-x sm:border-line">
        <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto">
          <header className="px-4 pb-4 pt-7">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-2xl font-bold leading-8 text-ink">{title}</h1>
                {subtitle ? <p className="mt-0.5 text-sm leading-5 text-body">{subtitle}</p> : null}
              </div>
              {action}
            </div>
          </header>

          <div className="px-4">{children}</div>
        </main>

        <AppNav />
      </div>
    </div>
  );
}
