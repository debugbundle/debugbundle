import { describe, expect, it } from "vitest";
import { getFirstPurchaseEligibility } from "../../../packages/shared-types/src/first-purchase-eligibility.js";

const startedAt = "2026-10-22T15:00:00.000Z";

describe("first paid purchase eligibility", () => {
  it("allows immediate paid conversion on day 0 of a trial without a 7-day lock", () => {
    const input = { trial_started_at: startedAt, previously_paid: false };
    expect(getFirstPurchaseEligibility(input, Date.parse(startedAt))).toEqual({
      allowed: true,
      unlocks_at: null
    });
    expect(getFirstPurchaseEligibility(input, Date.parse(startedAt) + 1_000)).toEqual({
      allowed: true,
      unlocks_at: null
    });
  });

  it.each([null, "", "invalid", "1", "2026-10-23T15:00:00Z"])(
    "allows direct first-time paid purchase regardless of trial start value %s",
    (trial_started_at) => {
      expect(
        getFirstPurchaseEligibility(
          { trial_started_at, previously_paid: false },
          Date.parse(startedAt)
        )
      ).toEqual({ allowed: true, unlocks_at: null });
    }
  );

  it("allows previously paid and NaN-clock evaluations without throwing", () => {
    expect(
      getFirstPurchaseEligibility(
        { trial_started_at: null, previously_paid: true },
        Date.parse(startedAt)
      )
    ).toEqual({ allowed: true, unlocks_at: null });
    expect(
      getFirstPurchaseEligibility(
        { trial_started_at: startedAt, previously_paid: false },
        Number.NaN
      )
    ).toEqual({ allowed: true, unlocks_at: null });
  });
});
