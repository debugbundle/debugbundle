import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { getBillingCatalogPrice } from "../../packages/shared-types/src/billing-catalog.js";

const readWorkspaceFile = (path: string): string => readFileSync(join(process.cwd(), path), "utf8");

describe("Pricing catalog contract", () => {
  it("enforces the authoritative USD base and extra-capacity prices in shared-types", () => {
    expect(getBillingCatalogPrice("solo", "month", "plan").amount_minor).toBe(1900);
    expect(getBillingCatalogPrice("solo", "year", "plan").amount_minor).toBe(19200);
    expect(getBillingCatalogPrice("team", "month", "plan").amount_minor).toBe(4900);
    expect(getBillingCatalogPrice("team", "year", "plan").amount_minor).toBe(46800);
    expect(getBillingCatalogPrice("business", "month", "plan").amount_minor).toBe(14900);
    expect(getBillingCatalogPrice("business", "year", "plan").amount_minor).toBe(148800);
    expect(getBillingCatalogPrice("solo", "month", "extra_capacity").amount_minor).toBe(500);
    expect(getBillingCatalogPrice("solo", "year", "extra_capacity").amount_minor).toBe(4800);
  });

  it("documents tax-exclusive pricing philosophy in spec/product.md", () => {
    const productSpec = readWorkspaceFile("spec/product.md");
    expect(productSpec).toContain("exclusive of applicable taxes");
    expect(productSpec).toContain("calculated and applied at checkout");
  });
});
