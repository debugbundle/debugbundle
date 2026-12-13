import { z } from "zod";
import { RequestSecurityCoverageSchema } from "./request-security.js";

const count = z.number().int().nonnegative();
const timestamp = z.string().datetime();
const reason = z.enum([
  "multiple_probe_families",
  "unauthorized_burst",
  "denial_burst",
  "rate_limit_burst",
  "sign_in_increase",
  "privileged_increase",
  "repeat",
  "spread",
  "repeated_denial",
  "revoked_use",
  "sign_in_failed_burst",
  "access_denied_burst",
  "account_locked_burst",
  "csrf_rejected_burst"
]);
export function securityComparisonCategory(reason: string): "sign_in" | "privileged" | undefined {
  if (reason === "sign_in_increase") return "sign_in";
  if (reason === "privileged_increase") return "privileged";
  return undefined;
}

export const SecurityFirstMatchSchema = z
  .strictObject({
    reason,
    window_start: timestamp,
    window_end: timestamp,
    total: count,
    distinct_count: count,
    largest: count,
    comparison: z
      .strictObject({
        category: z.enum(["sign_in", "privileged"]),
        current: count,
        previous: count,
        previous_start: timestamp,
        previous_end: timestamp
      })
      .optional()
  })
  .refine((match) => {
    const comparison = match.comparison;
    if (comparison?.category !== securityComparisonCategory(match.reason)) return false;
    if (!comparison) return true;
    return (
      comparison.current <= match.total &&
      comparison.previous_end === match.window_start &&
      Date.parse(comparison.previous_end) - Date.parse(comparison.previous_start) ===
        Date.parse(match.window_end) - Date.parse(match.window_start)
    );
  }, "Invalid security comparison");

export const SecurityInvestigationSchema = z.object({
  version: z.literal(1),
  evidence_kind: z.enum(["reported_http", "framework_decision", "server_decision"]),
  count_unit: z.enum([
    "responses",
    "failed_sign_ins",
    "denials",
    "credential_presentations",
    "framework_reports"
  ]),
  first_matches: z.array(SecurityFirstMatchSchema).min(1).max(3).nullable(),
  current_source: z.object({
    revision: count,
    enabled: z.boolean(),
    limited: z.boolean()
  }),
  current_request_coverage: RequestSecurityCoverageSchema.nullable(),
  limitations: z.array(
    z.enum([
      "no_identity",
      "partial_visibility",
      "unidentified_accounts_excluded",
      "first_matches_unavailable",
      "source_changed",
      "recent_limit",
      "coverage_unavailable",
      "nearby_incidents_unavailable"
    ])
  ),
  next_steps: z.array(z.string().min(1).max(240)).min(1).max(4)
});
export type SecurityInvestigation = z.infer<typeof SecurityInvestigationSchema>;
