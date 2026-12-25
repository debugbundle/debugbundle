import {
  getTierCapabilities,
  normalizeTierName,
  type BillingInterval,
  type TierCapabilities,
  type TierName
} from "../../shared-types/src/index.js";
import { resolveBillingUsageWindow, type BillingUsageWindow } from "./billing-allowance-window.js";
import type { Queryable } from "./types.js";

interface BillingUsageOrganizationRow extends Record<string, unknown> {
  plan: string;
  billing_state: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  additional_capacity_units: number | null;
  billing_period_starts_at: string | null;
  billing_period_ends_at: string | null;
  billing_interval?: BillingInterval | null;
  billing_allowance_anchor_at?: string | null;
  trial_plan: string | null;
  trial_started_at: string | null;
  trial_ends_at: string | null;
  trial_used_at: string | null;
  trial_converted_at: string | null;
  trial_expired_at: string | null;
}

interface BillingUsageContext {
  organization: BillingUsageOrganizationRow;
  plan: TierName;
  capabilities: TierCapabilities;
  usageWindow: BillingUsageWindow;
  additionalPurchased: number;
  totalCapacityUnits: number;
}

export async function readBillingUsageContext(
  db: Queryable,
  input: { organization_id: string; now: Date }
): Promise<BillingUsageContext | null> {
  const organizationResult = await db.query<BillingUsageOrganizationRow>(
    `
        SELECT
          COALESCE(plan, 'free') AS plan,
          billing_state,
          stripe_customer_id,
          stripe_subscription_id,
          COALESCE(additional_capacity_units, 0)::int AS additional_capacity_units,
          billing_period_starts_at::text AS billing_period_starts_at,
          billing_period_ends_at::text AS billing_period_ends_at,
          billing_interval,
          billing_allowance_anchor_at::text AS billing_allowance_anchor_at,
          trial_plan,
          trial_started_at::text AS trial_started_at,
          trial_ends_at::text AS trial_ends_at,
          trial_used_at::text AS trial_used_at,
          trial_converted_at::text AS trial_converted_at,
          trial_expired_at::text AS trial_expired_at
        FROM organizations
        WHERE id = $1
        LIMIT 1
      `,
    [input.organization_id]
  );

  const organization = organizationResult.rows[0];
  if (organization === undefined) {
    return null;
  }

  const plan = normalizeTierName(organization.plan);
  const billingPeriodStartsAt = organization.billing_period_starts_at ?? null;
  const billingPeriodEndsAt = organization.billing_period_ends_at ?? null;
  const { now } = input;
  const capabilities = getTierCapabilities(plan);
  const usageWindow = resolveBillingUsageWindow({
    now,
    plan,
    billing_period_starts_at: billingPeriodStartsAt,
    billing_period_ends_at: billingPeriodEndsAt,
    billing_interval: organization.billing_interval === "year" ? "year" : "month",
    billing_allowance_anchor_at: organization.billing_allowance_anchor_at ?? null
  });
  const additionalPurchased = Math.max(0, organization.additional_capacity_units ?? 0);
  const totalCapacityUnits = capabilities.included_capacity_units + additionalPurchased;
  return { organization, plan, capabilities, usageWindow, additionalPurchased, totalCapacityUnits };
}
