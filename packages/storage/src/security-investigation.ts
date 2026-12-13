import type { SecurityFinding } from "../../shared-types/src/security-events.js";
import type { CategoryCount } from "../../shared-types/src/request-security.js";
import {
  SecurityFirstMatchSchema,
  securityComparisonCategory,
  type SecurityInvestigation
} from "../../shared-types/src/security-investigation.js";

type Match = NonNullable<SecurityInvestigation["first_matches"]>[number];
type Counts = { total: number; distinct: number; largest: number };
type Coverage = SecurityInvestigation["current_request_coverage"];
type Source = SecurityInvestigation["current_source"];

// Only persist the crossing counters. Category rows may also contain event times,
// and private groups use reference digests that must never follow the finding.
export function firstMatches(
  at: Date,
  summary: Counts,
  reasons: string[],
  categories: readonly CategoryCount[]
): Record<string, Match> {
  const window_start = new Date(at.getTime() - 300000).toISOString();
  return Object.fromEntries(
    reasons.map((reason) => {
      const category = securityComparisonCategory(reason);
      const counts = category && categories.find((item) => item.category === category);
      if (category && !counts) throw Error("Missing security comparison");
      return [
        reason,
        SecurityFirstMatchSchema.parse({
          reason,
          window_start,
          window_end: at.toISOString(),
          total: summary.total,
          distinct_count: summary.distinct,
          largest: summary.largest,
          ...(counts
            ? {
                comparison: {
                  category,
                  current: counts.n,
                  previous: counts.previous,
                  previous_start: new Date(at.getTime() - 600000).toISOString(),
                  previous_end: window_start
                }
              }
            : {})
        })
      ] as const;
    })
  );
}

// Require the complete set. Older writers and partially upgraded episodes cannot
// establish when a reason first qualified from the latest rolling totals alone.
function readMatches(raw: unknown, reasons: string[]): SecurityInvestigation["first_matches"] {
  if (!raw || typeof raw !== "object" || reasons.length === 0 || reasons.length > 3) return null;
  const matches = [];
  for (const reason of reasons) {
    const result = SecurityFirstMatchSchema.safeParse((raw as Record<string, unknown>)[reason]);
    if (!result.success || result.data.reason !== reason) return null;
    matches.push(result.data);
  }
  return matches.sort(
    (a, b) => a.window_end.localeCompare(b.window_end) || a.reason.localeCompare(b.reason)
  );
}

function guidance(f: SecurityFinding): [SecurityInvestigation["count_unit"], string] {
  switch (f.name) {
    case "request.unauthorized":
      return ["responses", "Check session expiry, sign-in changes and client retries."];
    case "request.access_denied":
      return ["responses", "Check permission changes and expected access denials."];
    case "request.rate_limited":
      return ["responses", "Compare rate limits with client retries and scheduled traffic."];
    case "request.probe_pattern":
      return ["responses", "Check authorized scan schedules and changes in routing."];
    case "auth.sign_in_failed":
      return [
        "failed_sign_ins",
        "Check sign-in availability and compare repeated failures with failures across accounts."
      ];
    case "admin.action_denied":
      return ["denials", "Review recent role changes and expected administrative jobs."];
    case "auth.revoked_credential_presented":
      return [
        "credential_presentations",
        "Check for scheduled jobs or deployments still using a revoked credential."
      ];
    case "framework.decision":
      return [
        "framework_reports",
        f.action === "csrf_rejected"
          ? "Review CSRF configuration, session expiry and cookie changes."
          : f.action === "access_denied"
            ? "Review recent permissions and framework policy changes."
            : f.action === "account_locked"
              ? "Check lockout thresholds and changes in sign-in activity."
              : "Check sign-in availability and framework authentication changes."
      ];
  }
}

export function investigate(
  f: SecurityFinding,
  raw: unknown,
  source: Source,
  coverage: Coverage
): SecurityInvestigation {
  const http = f.name.startsWith("request.");
  const framework = f.name === "framework.decision";
  const first_matches = readMatches(raw, f.reasons);
  const limitations: SecurityInvestigation["limitations"] = [];
  const [count_unit, check] = guidance(f);
  if (http || framework) limitations.push("no_identity");
  if (http) limitations.push("partial_visibility");
  if (f.name === "auth.sign_in_failed") limitations.push("unidentified_accounts_excluded");
  if (!first_matches) limitations.push("first_matches_unavailable");
  if (source.revision !== f.revision) limitations.push("source_changed");
  if (source.limited) limitations.push("recent_limit");
  if (http && !coverage) limitations.push("coverage_unavailable");
  if (f.nearby_incidents === null) limitations.push("nearby_incidents_unavailable");
  return {
    version: 1,
    evidence_kind: http ? "reported_http" : framework ? "framework_decision" : "server_decision",
    count_unit,
    first_matches,
    current_source: source,
    current_request_coverage: http ? coverage : null,
    limitations,
    next_steps: [
      check,
      ...(http ? ["Check SDK and capture settings before inferring traffic volume."] : []),
      "Corroborate the timing with authorized application evidence before attributing intent or changing controls."
    ]
  };
}
