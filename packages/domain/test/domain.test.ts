import { describe, expect, test } from "vitest";
import { priceProviderCharge } from "../src/index.ts";

describe("@repo/domain spec bridge", () => {
  test("prices provider costs with the proved 20% floored markup and $0 OwnInference from gen/billing__prices.ts", () => {
    expect(priceProviderCharge(1000, "Building")).toEqual({
      meter: "Building",
      providerCents: 1000,
      markupCents: 200,
      totalCents: 1200,
      markupPercent: 20,
    });
    const floored = priceProviderCharge(7, "Production");
    expect(floored.markupCents).toBe(1);
    expect(floored.totalCents).toBe(8);
    expect(priceProviderCharge(500, "OwnInference")).toEqual({
      meter: "OwnInference",
      providerCents: 0,
      markupCents: 0,
      totalCents: 0,
      markupPercent: 20,
    });
  });
});
