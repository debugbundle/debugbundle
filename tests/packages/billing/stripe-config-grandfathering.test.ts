import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { createStripeConfig } from "../../../packages/billing/src/stripe-config.js";
import { findStripeCatalogPrice } from "../../../packages/billing/src/stripe-price-catalog.js";
import {
  assertSupportedSubscriptionItems,
  derivePlanFromSubscriptionItems
} from "../../../packages/billing/src/stripe-subscription.js";

function baseEnv(overrides: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return {
    STRIPE_SECRET_KEY: "sk_test_123",
    STRIPE_WEBHOOK_SECRET: "whsec_test_123",
    STRIPE_SOLO_PRICE_ID: "price_solo_19_mo",
    STRIPE_TEAM_PRICE_ID: "price_team_49_mo",
    STRIPE_BUSINESS_PRICE_ID: "price_business_149_mo",
    STRIPE_SOLO_ANNUAL_PRICE_ID: "price_solo_190_yr",
    STRIPE_TEAM_ANNUAL_PRICE_ID: "price_team_490_yr",
    STRIPE_BUSINESS_ANNUAL_PRICE_ID: "price_business_1490_yr",
    STRIPE_SOLO_EXTRA_CAPACITY_PRICE_ID: "price_solo_cap_5_mo",
    STRIPE_TEAM_EXTRA_CAPACITY_PRICE_ID: "price_team_cap_5_mo",
    STRIPE_BUSINESS_EXTRA_CAPACITY_PRICE_ID: "price_business_cap_5_mo",
    STRIPE_SOLO_EXTRA_CAPACITY_ANNUAL_PRICE_ID: "price_solo_cap_50_yr",
    STRIPE_TEAM_EXTRA_CAPACITY_ANNUAL_PRICE_ID: "price_team_cap_50_yr",
    STRIPE_BUSINESS_EXTRA_CAPACITY_ANNUAL_PRICE_ID: "price_business_cap_50_yr",
    ...overrides
  };
}

describe("Stripe price configuration grandfathering", () => {
  it("keeps grandfathered legacy prices readable without offering them for new checkouts", () => {
    const config = createStripeConfig(
      baseEnv({
        STRIPE_LEGACY_SOLO_PRICE_IDS: "price_solo_old_5_mo, price_solo_older_4_mo",
        STRIPE_LEGACY_TEAM_ANNUAL_PRICE_IDS: "price_team_old_192_yr",
        STRIPE_LEGACY_BUSINESS_PRICE_IDS: "price_business_old_59_mo",
        STRIPE_LEGACY_SOLO_EXTRA_CAPACITY_PRICE_IDS: "price_solo_old_cap_1_mo",
        STRIPE_LEGACY_TEAM_EXTRA_CAPACITY_ANNUAL_PRICE_IDS: "price_team_old_cap_30_yr"
      })
    );
    expect(config).not.toBeNull();

    // New checkouts always select only the current active price IDs.
    expect(
      findStripeCatalogPrice(
        config!.priceMap,
        { plan: "solo", interval: "month", currency: "usd" },
        "plan"
      )
    ).toBe("price_solo_19_mo");
    expect(
      findStripeCatalogPrice(
        config!.priceMap,
        { plan: "team", interval: "year", currency: "usd" },
        "plan"
      )
    ).toBe("price_team_490_yr");
    expect(
      findStripeCatalogPrice(
        config!.priceMap,
        { plan: "solo", interval: "month", currency: "usd" },
        "extra_capacity"
      )
    ).toBe("price_solo_cap_5_mo");

    // Existing grandfathered subscribers remain valid across webhook sync and item validation.
    const grandfatheredSoloItems = [
      {
        id: "si_base",
        quantity: 1,
        price: {
          id: "price_solo_old_5_mo",
          currency: "usd",
          unit_amount: 500,
          tax_behavior: "exclusive",
          recurring: { interval: "month", interval_count: 1, usage_type: "licensed" }
        }
      },
      {
        id: "si_cap",
        quantity: 2,
        price: {
          id: "price_solo_old_cap_1_mo",
          currency: "usd",
          unit_amount: 100,
          tax_behavior: "exclusive",
          recurring: { interval: "month", interval_count: 1, usage_type: "licensed" }
        }
      }
    ] as unknown as Stripe.SubscriptionItem[];

    expect(derivePlanFromSubscriptionItems(grandfatheredSoloItems, config!.priceMap)).toEqual({
      plan: "solo",
      extraCapacityQuantity: 2
    });
    expect(() =>
      assertSupportedSubscriptionItems(
        { items: { has_more: false, data: grandfatheredSoloItems } } as Stripe.Subscription,
        config!.priceMap
      )
    ).not.toThrow();

    // Annual grandfathered Team subscriber with legacy capacity remains recognized.
    const grandfatheredAnnualTeam = [
      {
        id: "si_team_yr",
        quantity: 1,
        price: {
          id: "price_team_old_192_yr",
          currency: "usd",
          unit_amount: 19200,
          tax_behavior: "exclusive",
          recurring: { interval: "year", interval_count: 1, usage_type: "licensed" }
        }
      },
      {
        id: "si_team_cap_yr",
        quantity: 3,
        price: {
          id: "price_team_old_cap_30_yr",
          currency: "usd",
          unit_amount: 3000,
          tax_behavior: "exclusive",
          recurring: { interval: "year", interval_count: 1, usage_type: "licensed" }
        }
      }
    ] as unknown as Stripe.SubscriptionItem[];

    expect(derivePlanFromSubscriptionItems(grandfatheredAnnualTeam, config!.priceMap)).toEqual({
      plan: "team",
      extraCapacityQuantity: 3
    });
    expect(() =>
      assertSupportedSubscriptionItems(
        { items: { has_more: false, data: grandfatheredAnnualTeam } } as Stripe.Subscription,
        config!.priceMap
      )
    ).not.toThrow();
  });

  it("fails closed when a legacy price ID duplicates an active price ID", () => {
    expect(
      createStripeConfig(
        baseEnv({
          STRIPE_LEGACY_SOLO_PRICE_IDS: "price_solo_19_mo"
        })
      )
    ).toBeNull();
  });
});
