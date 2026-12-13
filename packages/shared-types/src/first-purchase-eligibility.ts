/**
 * First paid purchase eligibility check.
 * Kept for backwards compatibility after removing the temporary 7-day trial wait:
 * verified accounts may subscribe immediately without waiting for trial days to elapse.
 */
export function getFirstPurchaseEligibility(
  input: { trial_started_at: string | null; previously_paid: boolean },
  now: number
): { allowed: boolean; unlocks_at: string | null } {
  void input;
  void now;
  return { allowed: true, unlocks_at: null };
}
