import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("product edit Server Action binding (live crash regression)", () => {
  const source = readFileSync(
    "src/app/inventory/[productId]/edit/page.tsx",
    "utf8",
  );

  it("binds the server action instead of passing an inline arrow to the client form", () => {
    expect(source).toContain("updateProduct.bind(null, p.productId, p.updatedAt)");
    expect(source).not.toContain(
      "action={(prev, formData) => updateProduct(",
    );
  });

  it("still preserves the optimistic-concurrency token from the product detail", () => {
    expect(source).toContain("p.updatedAt");
    expect(source).toContain("getProduct");
  });
});
