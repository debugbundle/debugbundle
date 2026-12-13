import { it, expect } from "vitest";
import { SecurityFindingSchema } from "../../../packages/shared-types/src/security-events.js";
import { SecurityInvestigationSchema } from "../../../packages/shared-types/src/security-investigation.js";
import { requestSecurityReasons } from "../../../packages/shared-types/src/request-security.js";
import { firstMatches, investigate } from "../../../packages/storage/src/security-investigation.js";
import { investigationFixture } from "../../helpers/security-finding.js";

const { investigation, ...summary } = investigationFixture();
const finding = SecurityFindingSchema.parse(summary);
const source = investigation.current_source;
const policy = investigation.current_request_coverage;
const match = investigation.first_matches[0];

it("retains two distinct category comparisons and a simultaneous burst without retaining event fields", () => {
  const counts = [
    { category: "sign_in", n: 12, previous: 4 },
    { category: "privileged", n: 21, previous: 7 },
    { category: "other", n: 5, previous: 1 }
  ];
  const reasons = requestSecurityReasons("request.unauthorized", counts);
  const raw = firstMatches(
    new Date(finding.window_end),
    { total: 38, distinct: 3, largest: 21 },
    reasons,
    counts
  );
  const record = investigate(
    { ...finding, total: 38, distinct_count: 3, largest: 21, reasons },
    raw,
    source,
    policy
  );
  expect(record.first_matches).toMatchObject([
    {
      reason: "privileged_increase",
      comparison: { category: "privileged", previous: 7, current: 21 }
    },
    { reason: "sign_in_increase", comparison: { category: "sign_in", previous: 4, current: 12 } },
    { reason: "unauthorized_burst", total: 38 }
  ]);
  expect(record.first_matches![2]).not.toHaveProperty("comparison");
  expect(SecurityInvestigationSchema.parse(record)).toEqual(record);
  expect(() =>
    firstMatches(new Date(), { total: 38, distinct: 3, largest: 21 }, reasons, [])
  ).toThrow("Missing security comparison");
});

it.each([
  { ...match, reason: "unexpected" },
  { ...match, path: "/private" },
  { ...match, comparison: undefined },
  { ...match, comparison: { ...match.comparison, category: "privileged" } },
  { ...match, comparison: { ...match.comparison, previous_end: match.window_end } }
])("withholds incomplete or inconsistent saved comparisons", (entry) => {
  const record = investigate(
    finding,
    { sign_in_increase: entry },
    { ...source, limited: true },
    null
  );
  expect(record.first_matches).toBeNull();
  expect(record.limitations).toEqual(
    expect.arrayContaining(["first_matches_unavailable", "recent_limit", "coverage_unavailable"])
  );
  expect(JSON.stringify(record)).not.toContain("/private");
});

it.each([
  ["request.access_denied", null, "responses", "permission"],
  ["request.probe_pattern", null, "responses", "scan"],
  ["request.rate_limited", null, "responses", "client retries"],
  ["admin.action_denied", "data_export", "denials", "role changes"],
  ["auth.revoked_credential_presented", null, "credential_presentations", "scheduled jobs"],
  ["auth.sign_in_failed", null, "failed_sign_ins", "across accounts"],
  ["framework.decision", "csrf_rejected", "framework_reports", "CSRF"],
  ["framework.decision", "sign_in_failed", "framework_reports", "authentication"],
  ["framework.decision", "account_locked", "framework_reports", "lockout"],
  ["framework.decision", "access_denied", "framework_reports", "permissions"]
] as const)("recommends checks scoped to %s %s", (name, action, unit, check) => {
  const record = investigate({ ...finding, name, action }, null, source, policy);
  expect(record.count_unit).toBe(unit);
  expect(record.next_steps[0]).toContain(check);
  expect(record.current_request_coverage).toEqual(name.startsWith("request.") ? policy : null);
});
