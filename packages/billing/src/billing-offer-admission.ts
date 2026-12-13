import type { PaidTierName, TierName } from "../../shared-types/src/index.js";

/** Unified trials may convert to any paid tier; active paid interval changes use renewal. */
export function canCheckoutToBillingPlan(
  billing: {
    plan: TierName;
    trial?: { active?: boolean; plan?: "solo" | "team" | "business" | null };
  },
  target: PaidTierName
): boolean {
  if (billing.trial?.active) return true;
  if (billing.plan === "free") return true;
  if (billing.plan === "solo") return target === "team" || target === "business";
  return billing.plan === "team" && target === "business";
}
