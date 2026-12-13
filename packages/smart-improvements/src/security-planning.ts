import { z } from "zod";
import {
  securityFindingTitle,
  type SecurityFindingName,
  type SecurityFindingStatus,
  type SecuritySeverity
} from "../../shared-types/src/security-events.js";
import { redactReportData } from "../../smart-reports/src/report-redaction.js";

export const ReviewSecurityRecommendationSchema = z
  .object({
    ref: z.string().regex(/^s[1-5]$/),
    kind: z.enum([
      "recurring_security_finding",
      "revoked_credential_reuse",
      "repeated_expected_pattern",
      "inactive_auth_coverage",
      "security_source_limited"
    ]),
    severity: z.enum(["low", "medium", "high", "critical"]),
    title: z.string().min(1).max(160),
    reason: z.string().min(1).max(400),
    action: z.string().min(1).max(400),
    verification: z.string().min(1).max(400),
    finding_id: z.uuid().nullable(),
    link_target: z.enum(["finding", "capture_policy", "security"])
  })
  .strict();
export type ReviewSecurityRecommendation = z.infer<typeof ReviewSecurityRecommendationSchema>;

export interface SecurityPlanningFindingInput {
  id: string;
  name: SecurityFindingName;
  action: string | null;
  severity: SecuritySeverity;
  status: SecurityFindingStatus;
  service: string;
  environment: string;
  episode_count: number;
  total: number;
  reasons: readonly string[];
}

export interface SecurityPlanningInput {
  privacy_mode: "full" | "restricted";
  findings: readonly SecurityPlanningFindingInput[];
  limited_source_count: number;
  has_active_server_sources: boolean;
  auth_request_coverage_inactive: boolean;
}

const SEVERITY_ORDER: Record<SecuritySeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3
};

/** Server-owned deterministic preventative recommendations for Smart Improvements
 * weekly reviews. Generates actionable hardening steps from recurring security
 * findings, credential reuse, repeated expected patterns, and monitoring gaps. */
export function planSecurityRecommendations(
  input: SecurityPlanningInput
): ReviewSecurityRecommendation[] {
  const restricted = input.privacy_mode === "restricted";
  const scopeLabel = (item: SecurityPlanningFindingInput): string =>
    restricted ? "" : ` on ${item.service} (${item.environment})`;
  const titleLabel = (item: SecurityPlanningFindingInput): string =>
    restricted
      ? `${item.severity} security finding`
      : securityFindingTitle({ name: item.name, action: item.action });

  const candidates: Array<Omit<ReviewSecurityRecommendation, "ref">> = [];

  // 1. Revoked credential presentation — always top priority.
  const revoked = input.findings.find(
    (f) => f.name === "auth.revoked_credential_presented" && f.status !== "expected"
  );
  if (revoked) {
    candidates.push({
      kind: "revoked_credential_reuse",
      severity: "critical",
      title: restricted
        ? "Remove revoked credential usage"
        : `Remove revoked credential usage${scopeLabel(revoked)}`,
      reason: `A revoked credential was presented (${revoked.total} recent reports across ${revoked.episode_count} ${revoked.episode_count === 1 ? "episode" : "episodes"}).`,
      action:
        "Audit scheduled jobs, worker environment variables, and external API clients to purge stale credentials and confirm key rotation completed cleanly.",
      verification:
        "Confirm no further revoked-credential findings recur over the next reporting window.",
      finding_id: revoked.id,
      link_target: "finding"
    });
  }

  // 2. Recurring high/medium security findings (episode_count >= 2).
  const recurring = [...input.findings]
    .filter(
      (f) =>
        f.id !== revoked?.id &&
        f.episode_count >= 2 &&
        (f.status === "open" || f.status === "snoozed") &&
        f.severity !== "low"
    )
    .sort(
      (a, b) =>
        SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
        b.episode_count - a.episode_count ||
        b.total - a.total
    );
  for (const item of recurring.slice(0, 2)) {
    const label = titleLabel(item);
    const guidance =
      item.name === "request.rate_limited"
        ? "Tighten edge/application rate-limit budgets, add client backoff on retry loops, and separate internal jobs from public limits."
        : item.name === "auth.sign_in_failed" ||
            (item.name === "framework.decision" && item.action === "sign_in_failed")
          ? "Enforce progressive login throttling, credential-stuffing defenses, and session error monitoring on sign-in endpoints."
          : item.name === "admin.action_denied" ||
              item.name === "request.access_denied" ||
              (item.name === "framework.decision" && item.action === "access_denied")
            ? "Review role-based access policy changes, expired permission grants, and privileged route guards."
            : "Inspect recent authentication, CSRF, or session-expiry changes driving repeated authorization failures.";
    candidates.push({
      kind: "recurring_security_finding",
      severity: item.severity,
      title: restricted
        ? `Prevent recurring ${item.severity} security bursts`
        : `Harden ${label.toLowerCase()}${scopeLabel(item)}`,
      reason: `${label} has recurred ${item.episode_count} times (latest burst: ${item.total} reports).`,
      action: guidance,
      verification:
        "Deploy the hardening change, resolve the finding, and confirm the episode count stays flat next week.",
      finding_id: item.id,
      link_target: "finding"
    });
  }

  // 3. Repeatedly marked expected findings that keep producing volume.
  const repeatedExpected = input.findings.find(
    (f) => f.status === "expected" && f.episode_count >= 3
  );
  if (repeatedExpected) {
    const label = titleLabel(repeatedExpected);
    candidates.push({
      kind: "repeated_expected_pattern",
      severity: "medium",
      title: restricted
        ? "Reduce noisy expected security traffic"
        : `Filter expected ${label.toLowerCase()}${scopeLabel(repeatedExpected)}`,
      reason: `This pattern was marked expected but continues recurring (${repeatedExpected.episode_count} episodes).`,
      action:
        "Add a targeted capture rule, move authorized scanners or synthetic checks onto dedicated routes, or adjust upstream middleware so expected traffic stops obscuring real anomalies.",
      verification:
        "Verify expected traffic volume drops while real unauthorized requests remain visible.",
      finding_id: repeatedExpected.id,
      link_target: "finding"
    });
  }

  // 4. Security source hitting hourly admission rate limit.
  if (input.limited_source_count > 0) {
    candidates.push({
      kind: "security_source_limited",
      severity: "high",
      title: "Resolve security ingestion rate limiting",
      reason: `${input.limited_source_count} security ${input.limited_source_count === 1 ? "source hit" : "sources hit"} the hourly admission cap, which can drop high-value security signals.`,
      action:
        "Audit server SDK security hooks for duplicate middleware registrations, hot-loop retries, or misconfigured emitters sending non-security noise.",
      verification:
        "Confirm the source Limited badge clears and hourly event volume returns below the cap.",
      finding_id: null,
      link_target: "security"
    });
  }

  // 5. 401/403 request security coverage inactive while security signals exist.
  if (
    input.auth_request_coverage_inactive &&
    (input.findings.length > 0 || input.has_active_server_sources)
  ) {
    candidates.push({
      kind: "inactive_auth_coverage",
      severity: "medium",
      title: "Enable 401 and 403 coverage on sensitive routes",
      reason:
        "Automatic request security monitoring currently skips HTTP 401 and 403 responses under the active capture policy.",
      action:
        "Add sensitive authentication or admin path prefixes in Capture Policy so sudden unauthorized or access-denied bursts are detected automatically.",
      verification:
        "Check the Security tab monitoring summary to confirm 401 and 403 coverage shows Active or Targeted.",
      finding_id: null,
      link_target: "capture_policy"
    });
  }

  return candidates.slice(0, 5).map((item, index) =>
    ReviewSecurityRecommendationSchema.parse(
      redactReportData({
        ref: `s${index + 1}`,
        ...item
      })
    )
  );
}
