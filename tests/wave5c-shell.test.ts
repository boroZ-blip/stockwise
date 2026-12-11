/**
 * Wave 5C — the shell, the loading states and the two small visual fixes.
 *
 * These are source assertions on purpose: the regressions they guard are
 * structural (a route that forgets the shell, a loading state that drops the
 * navigation, a disabled button that keeps the primary fill), and a structure
 * test names the exact class or prop that must be there.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const LIST_HEAVY_PAGES = [
  "src/app/inventory/movements/page.tsx",
  "src/app/inventory/adjustments/page.tsx",
  "src/app/inventory/count/page.tsx",
  "src/app/more/users/page.tsx",
  "src/app/more/audit-trail/page.tsx",
  "src/app/reports/reversals/page.tsx",
  "src/app/reports/sales/[saleId]/page.tsx",
];

describe("desktop widths", () => {
  it.each(LIST_HEAVY_PAGES)("uses the wide column on %s", (path) => {
    const source = read(path);
    expect(source).toContain('width="wide"');
    // A page must not mix widths: every AppShell it renders is the wide one.
    const shells = source.match(/<AppShell[^>]*>/g) ?? [];
    expect(shells.length).toBeGreaterThan(0);
    for (const shell of shells) expect(shell).toContain('width="wide"');
  });

  it("keeps the forms and prose screens narrow", () => {
    expect(read("src/app/more/page.tsx")).not.toContain('width="wide"');
    expect(read("src/app/inventory/new/page.tsx")).not.toContain('width="wide"');
  });

  it("matches each loading state to its page width", () => {
    const pairs: [string, string][] = [
      ["src/app/inventory/movements/loading.tsx", "src/app/inventory/movements/page.tsx"],
      ["src/app/more/users/loading.tsx", "src/app/more/users/page.tsx"],
      ["src/app/more/audit-trail/loading.tsx", "src/app/more/audit-trail/page.tsx"],
      ["src/app/reports/loading.tsx", "src/app/reports/page.tsx"],
      ["src/app/pos/loading.tsx", "src/app/pos/page.tsx"],
      ["src/app/inventory/loading.tsx", "src/app/inventory/page.tsx"],
      ["src/app/dashboard/loading.tsx", "src/app/dashboard/page.tsx"],
    ];
    for (const [loadingPath, pagePath] of pairs) {
      const loading = read(loadingPath);
      const page = read(pagePath);
      if (page.includes('width="wide"')) {
        expect(loading, loadingPath).toContain('width="wide"');
      } else {
        expect(loading, loadingPath).not.toContain('width="wide"');
      }
    }
  });
});

describe("loading states use the shell", () => {
  function collectLoadingFiles(dir: string): string[] {
    const found: string[] = [];
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        found.push(...collectLoadingFiles(full));
      } else if (entry === "loading.tsx") {
        found.push(full);
      }
    }
    return found;
  }

  const files = collectLoadingFiles(join(process.cwd(), "src/app")).map((path) =>
    path.slice(process.cwd().length + 1).replace(/\\/g, "/"),
  );

  it("covers every authenticated section", () => {
    for (const route of [
      "src/app/dashboard/loading.tsx",
      "src/app/inventory/loading.tsx",
      "src/app/pos/loading.tsx",
      "src/app/reports/loading.tsx",
      "src/app/more/loading.tsx",
      "src/app/more/users/loading.tsx",
      "src/app/more/audit-trail/loading.tsx",
      "src/app/ai/loading.tsx",
    ]) {
      expect(files, route).toContain(route);
    }
  });

  it("puts the real shell around every loading state except the root one", () => {
    for (const file of files) {
      if (file === "src/app/loading.tsx") continue;
      const source = read(file);
      expect(source, file).toContain('from "@/components/app-shell"');
      expect(source, file).toContain("<SkeletonScreen");
      expect(source, file).toContain("<AppShell");
      // The loading label is what a screen reader hears instead of the blocks.
      expect(source, file).toMatch(/label="Loading/);
    }
  });
});

describe("Stockwise AI uses the application shell", () => {
  it.each(["src/app/ai/page.tsx", "src/app/ai/[sessionId]/page.tsx"])(
    "renders %s inside AppShell",
    (path) => {
      const source = read(path);
      expect(source).toContain('from "@/components/app-shell"');
      expect(source).toContain("<AppShell");
      // The old screen was its own 390 px column with its own height model.
      expect(source).not.toContain("max-w-[390px]");
      expect(source).not.toContain("h-dvh");
    },
  );

  it("keeps the conversation composer above the navigation", () => {
    const source = read("src/components/ai/ai-chat.tsx");
    // Pinned to the bottom of the shell's own scroll container.
    expect(source).toContain("sticky bottom-0");
    expect(source).not.toContain("h-dvh");
    expect(source).not.toContain("max-w-[390px]");
    expect(source).toContain("Conversations");
  });
});

describe("inventory count touch targets", () => {
  it("gives both recent-count links a 44 px target", () => {
    const source = read("src/app/inventory/count/page.tsx");
    const countLink = source.match(/href=\{`\/inventory\/count\/\$\{count\.countId\}`\}[\s\S]{0,200}?className="([^"]+)"/);
    const adjustLink = source.match(
      /href=\{`\/inventory\/count\/\$\{count\.countId\}\/adjust`\}[\s\S]{0,200}?className="([^"]+)"/,
    );
    expect(countLink?.[1]).toContain("min-h-[44px]");
    expect(adjustLink?.[1]).toContain("min-h-[44px]");
  });
});

describe("disabled controls look disabled", () => {
  it("returns a disabled primary button to the neutral surface", () => {
    const source = read("src/components/ui/button.tsx");
    expect(source).toContain("disabled:bg-chip disabled:text-muted");
    expect(source).not.toContain("disabled:bg-brand/60");
  });

  it("uses the same treatment for a product that cannot be added", () => {
    const source = read("src/components/pos/product-picker.tsx");
    expect(source).toContain("disabled:bg-chip");
    expect(source).not.toContain("disabled:opacity-50");
  });
});

describe("one focus ring colour", () => {
  const css = read("src/app/globals.css");

  it("keeps the 2 px ring and the 2 px offset", () => {
    expect(css).toContain("outline: 2px solid var(--color-brand)");
    expect(css).toContain("outline-offset: 2px");
  });

  it("stops the ring fading in from the text colour", () => {
    // `.transition-colors` lists `outline-color`, so without this the ring is
    // interpolated from `currentColor` and reads as a second focus colour.
    expect(css).toContain("@layer focus-ring");
    expect(css).toMatch(/@layer focus-ring \{[\s\S]*outline-color: var\(--color-brand\)/);
    expect(css).toMatch(/@layer focus-ring \{[\s\S]*transition-property: none/);
  });

  it("keeps the invalid-field ring red while focused", () => {
    const layer = css.match(/@layer focus-ring \{[\s\S]*?\n\}/)?.[0] ?? "";
    expect(layer).toContain('[aria-invalid="true"]:focus-visible');
    expect(layer).toContain("outline-color: var(--color-danger)");
  });
});

describe("demo switcher wiring", () => {
  it("mounts once, in the root layout, behind the flag", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).toContain("<DemoViewSwitcher enabled={isDemoViewEnabled()} />");
  });

  it("is an accessible control that never renders inside the frame", () => {
    const source = read("src/components/demo/demo-view-switcher.tsx");
    expect(source).toContain('role="group"');
    expect(source).toContain("aria-pressed");
    expect(source).toContain('role="dialog"');
    expect(source).toContain('role="status"');
    expect(source).toContain("min-h-[44px]");
    // One control only: inside the frame the component renders nothing.
    expect(source).toContain('if (!enabled || surface !== "window") return null;');
  });

  it("does not depend on postMessage", () => {
    // One control in the parent means there is no cross-document message to
    // validate and no parent/child loop to break.
    const source = read("src/components/demo/demo-view-switcher.tsx");
    expect(source).not.toContain(".postMessage(");
    expect(source).not.toContain('addEventListener("message"');
    expect(source).not.toContain("onMessage");
  });
});
