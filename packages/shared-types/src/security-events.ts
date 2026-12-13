import { z } from "zod";
import { RequestSecurityCoverageSchema } from "./request-security.js";
import { SecurityInvestigationSchema } from "./security-investigation.js";
import { AlertCoverageSchema } from "./alert-coverage.js";

const label = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/);
export const SecuritySourceScopeSchema = z.strictObject({ service: label, environment: label });
export const SecurityRouteScopeSchema = SecuritySourceScopeSchema.extend({
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]),
  path: z
    .string()
    .max(160)
    .regex(/^\/(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]*$/)
    .refine((value) => !value.includes(".."), "Path must not contain parent segments."),
  status: z.union([z.literal(401), z.literal(403), z.literal(429)])
});
/** Compatible alias for route preview scope validation. */
export const SecurityWatchSchema = SecurityRouteScopeSchema;
export type SecurityWatch = z.infer<typeof SecurityRouteScopeSchema>;

export const SecuritySeveritySchema = z.enum(["low", "medium", "high", "critical"]);
export type SecuritySeverity = z.infer<typeof SecuritySeveritySchema>;

export const SecurityFindingStatusSchema = z.enum(["open", "resolved", "snoozed", "expected"]);
export type SecurityFindingStatus = z.infer<typeof SecurityFindingStatusSchema>;

export const SecurityFindingFilterStatusSchema = z.enum([
  "open",
  "resolved",
  "snoozed",
  "expected",
  "all"
]);
export type SecurityFindingFilterStatus = z.infer<typeof SecurityFindingFilterStatusSchema>;

export const SecurityAlertDeliveryStatusSchema = z.enum([
  "none",
  "pending",
  "delivered",
  "daily",
  "suppressed",
  "limited",
  "failed"
]);
export type SecurityAlertDeliveryStatus = z.infer<typeof SecurityAlertDeliveryStatusSchema>;

const reference = z.strictObject({
  key_version: z.number().int().min(1).max(65535),
  digest: z.string().regex(/^[a-f0-9]{64}$/)
});
const base = z.strictObject({
  schema_version: z.literal(1),
  event_id: z.string().uuid().toLowerCase(),
  occurred_at: z.string().datetime().max(30)
});
const frameworkActions = z.enum([
  "sign_in_failed",
  "access_denied",
  "account_locked",
  "csrf_rejected"
]);
export type FrameworkAction = z.infer<typeof frameworkActions>;
export const SecurityEventSchema = z.discriminatedUnion("name", [
  base.extend({ name: z.literal("framework.decision"), action: frameworkActions }),
  base.extend({ name: z.literal("auth.sign_in_failed"), account_ref: reference.optional() }),
  base.extend({
    name: z.literal("admin.action_denied"),
    actor_ref: reference,
    action: z.enum(["data_export", "role_change", "api_key_create"])
  }),
  base.extend({ name: z.literal("auth.revoked_credential_presented"), credential_ref: reference })
]);
export type SecurityEvent = z.infer<typeof SecurityEventSchema>;
export const SecurityBatchSchema = z.strictObject({ events: z.array(z.unknown()).min(1).max(25) });

export const SecurityFindingNameSchema = z.enum([
  "auth.sign_in_failed",
  "admin.action_denied",
  "auth.revoked_credential_presented",
  "framework.decision",
  "request.rate_limited",
  "request.access_denied",
  "request.unauthorized",
  "request.probe_pattern"
]);
export type SecurityFindingName = z.infer<typeof SecurityFindingNameSchema>;

const SEVERITY_ORDER: Record<SecuritySeverity, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4
};

export function securitySeverityRank(severity: SecuritySeverity): number {
  return SEVERITY_ORDER[severity];
}

export function maxSecuritySeverity(a: SecuritySeverity, b: SecuritySeverity): SecuritySeverity {
  return SEVERITY_ORDER[a] >= SEVERITY_ORDER[b] ? a : b;
}

/** Deterministic priority classification aligned with Incidents and Improvements. */
export function securityFindingSeverity(
  name: SecurityFindingName,
  reasons: readonly string[] = []
): SecuritySeverity {
  switch (name) {
    case "auth.revoked_credential_presented":
      return "critical";
    case "auth.sign_in_failed":
    case "admin.action_denied":
    case "framework.decision":
      return "high";
    case "request.unauthorized":
    case "request.access_denied":
    case "request.rate_limited":
      return reasons.includes("sign_in_increase") || reasons.includes("privileged_increase")
        ? "high"
        : "medium";
    case "request.probe_pattern":
      return "low";
  }
}

const id = z.string().guid();
export const SecurityReadSchema = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("summary") }),
  z.strictObject({ op: z.literal("sources") }),
  z.strictObject({
    op: z.literal("list"),
    status: SecurityFindingFilterStatusSchema.optional(),
    limit: z.number().int().min(1).max(100).optional(),
    offset: z.number().int().min(0).max(100000).optional()
  }),
  z.strictObject({ op: z.literal("detail"), id }),
  z.strictObject({ op: z.literal("preview"), scope: SecurityRouteScopeSchema })
]);

export const SecurityTriageChangeSchema = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("resolve"), id }),
  z.strictObject({ op: z.literal("resolve_many"), ids: z.array(id).min(1).max(100) }),
  z.strictObject({ op: z.literal("reopen"), id }),
  z.strictObject({ op: z.literal("reopen_many"), ids: z.array(id).min(1).max(100) }),
  z.strictObject({ op: z.literal("expect"), id }),
  z.strictObject({ op: z.literal("snooze"), id, snoozed_until: z.string().datetime() })
]);

export const SecurityAdminChangeSchema = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("configure"), id, enabled: z.boolean() }),
  z.strictObject({ op: z.literal("revoke"), id })
]);

export const SecurityChangeSchema = z.discriminatedUnion("op", [
  ...SecurityTriageChangeSchema.options,
  ...SecurityAdminChangeSchema.options
]);

export const SecurityOperationSchema = z.discriminatedUnion("op", [
  ...SecurityReadSchema.options,
  ...SecurityChangeSchema.options,
  SecuritySourceScopeSchema.extend({ op: z.literal("create") }),
  z.strictObject({ op: z.literal("rotate"), id })
]);
export type SecurityOperation = z.infer<typeof SecurityOperationSchema>;

export const SecurityPreviewSchema = z.object({
  state: z.enum(["inactive", "threshold", "immediate", "sample", "drop", "demote"]),
  eligible: z.boolean(),
  count: z.number().nullable(),
  window_seconds: z.number().nullable(),
  group_by: z.string().nullable(),
  incident_status: z.enum(["open", "regressed", "resolved"]).nullable(),
  rule_id: id.nullable(),
  action: z.string().nullable(),
  coverage: AlertCoverageSchema.nullable(),
  preview_id: z.string()
});
export type SecurityPreview = z.infer<typeof SecurityPreviewSchema>;

// Keep this version immutable. New presets require a distinct receipt revision.
const frameworkRule = { version: 1, clock: "received_at", window_seconds: 300 } as const;
export const FRAMEWORK_PRESETS_V1 = {
  sign_in_failed: { ...frameworkRule, repeat: 20 },
  access_denied: { ...frameworkRule, repeat: 10 },
  account_locked: { ...frameworkRule, repeat: 3 },
  csrf_rejected: { ...frameworkRule, repeat: 10 }
} as const satisfies Record<FrameworkAction, typeof frameworkRule & { repeat: number }>;
export const SECURITY_PRESETS_V1 = {
  "auth.sign_in_failed": {
    version: 1,
    clock: "received_at",
    window_seconds: 300,
    repeat: 10,
    spread: 30,
    distinct: 15
  },
  "admin.action_denied": { version: 1, clock: "received_at", window_seconds: 300, repeat: 5 },
  "auth.revoked_credential_presented": {
    version: 1,
    clock: "received_at",
    window_seconds: 300,
    repeat: 1
  }
} as const;

export const SecuritySourceSchema = z.object({
  id,
  service: label,
  environment: label,
  enabled: z.boolean(),
  revoked: z.boolean(),
  automatic: z.boolean(),
  limited: z.boolean(),
  received: z.number().int().nonnegative(),
  unknown_refs: z.number().int().nonnegative(),
  last_received_at: z.string().nullable()
});
export type SecuritySource = z.infer<typeof SecuritySourceSchema>;

const SecurityFindingSummarySchema = z.object({
  id,
  source_id: id,
  rule: z.object({
    version: z.number(),
    clock: z.literal("received_at"),
    window_seconds: z.number(),
    repeat: z.number(),
    spread: z.number().optional(),
    distinct: z.number().optional(),
    sensitive: z
      .object({ minimum: z.number(), prior_minimum: z.number(), multiple: z.number() })
      .optional()
  }),
  source_revoked: z.boolean(),
  service: label,
  environment: label,
  name: SecurityFindingNameSchema,
  action: z.string().nullable(),
  severity: SecuritySeveritySchema,
  status: SecurityFindingStatusSchema,
  key_version: z.number(),
  revision: z.number(),
  first_at: z.string(),
  last_at: z.string(),
  window_start: z.string(),
  window_end: z.string(),
  total: z.number().int().nonnegative(),
  distinct_count: z.number().int().nonnegative(),
  largest: z.number().int().nonnegative(),
  episode_count: z.number().int().positive(),
  reasons: z.array(z.string()),
  resolved_at: z.string().nullable(),
  snoozed_until: z.string().nullable(),
  expected_at: z.string().nullable(),
  recurred_at: z.string().nullable(),
  alert_delivery_status: SecurityAlertDeliveryStatusSchema,
  alert_delivery_count: z.number().int().nonnegative(),
  nearby_incidents: z.number().int().nonnegative().nullable(),
  deployment_id: id.nullable(),
  deployed_at: z.string().nullable()
});

export const SecurityFindingSchema = SecurityFindingSummarySchema.extend({
  investigation: SecurityInvestigationSchema.optional()
});
export type SecurityFinding = z.infer<typeof SecurityFindingSchema>;

export function parseSecurityDetail(data: unknown, expectedId: string): SecurityFinding {
  const result = SecurityFindingSchema.safeParse(data);
  if (!result.success || result.data.id.toLowerCase() !== expectedId.toLowerCase())
    throw Error("Invalid security result.");
  return result.data;
}

export const SecurityOverviewSchema = z.object({
  request_coverage: RequestSecurityCoverageSchema.nullable().optional(),
  sources: z.array(SecuritySourceSchema),
  findings: z.array(SecurityFindingSummarySchema),
  total_count: z.number().int().nonnegative(),
  more: z.boolean()
});
export type SecurityOverview = z.infer<typeof SecurityOverviewSchema>;

export const SecuritySummarySchema = z.object({
  open_count: z.number().int().nonnegative(),
  high_or_critical_open_count: z.number().int().nonnegative(),
  total_count: z.number().int().nonnegative()
});
export type SecuritySummary = z.infer<typeof SecuritySummarySchema>;

export const SecuritySourcesSchema = z.object({ sources: z.array(SecuritySourceSchema) });

export const SecurityResultSchema = z.union([
  SecurityOverviewSchema,
  SecuritySummarySchema,
  SecuritySourcesSchema,
  SecurityFindingSchema,
  SecurityPreviewSchema,
  z.object({ ok: z.literal(true), updated: z.number().int().nonnegative().optional() })
]);

export function securityFindingTitle(
  f: Pick<SecurityFinding, "name" | "action">
): string {
  switch (f.name) {
    case "request.unauthorized":
      return "Unauthorized requests (401)";
    case "request.access_denied":
      return "Access denied responses (403)";
    case "request.rate_limited":
      return "Rate limiting burst (429)";
    case "request.probe_pattern":
      return "Repeated probe requests (404)";
    case "framework.decision":
      switch (f.action) {
        case "access_denied":
          return "Framework access denials";
        case "sign_in_failed":
          return "Framework failed sign-ins";
        case "account_locked":
          return "Account lockouts";
        case "csrf_rejected":
          return "CSRF rejections";
        default:
          return "Framework security decisions";
      }
    case "auth.sign_in_failed":
      return "Failed sign-ins";
    case "auth.revoked_credential_presented":
      return "Revoked credential used";
    case "admin.action_denied":
      return f.action
        ? `Denied admin action (${f.action.replaceAll("_", " ")})`
        : "Denied administrative action";
  }
}

export function describeSecurityFinding(
  f: Pick<SecurityFinding, "name" | "total" | "distinct_count" | "largest" | "action">
): string {
  if (f.name === "framework.decision") {
    const decision =
      f.action === "account_locked"
        ? "account lockouts"
        : f.action === "sign_in_failed"
          ? "failed sign-ins"
          : f.action === "access_denied"
            ? "access denials"
            : "CSRF rejections";
    return `${f.total} framework reports of ${decision} in five minutes. Check authentication and policy changes. These reports have no account or actor information.`;
  }
  if (f.name === "request.probe_pattern")
    return `${f.total} reported HTTP 404 responses across ${f.distinct_count} categories of commonly probed files in five minutes. Check authorized scans and routing changes. Reports cannot identify an actor.`;
  if (f.name.startsWith("request.")) {
    const status =
      f.name === "request.rate_limited" ? 429 : f.name === "request.unauthorized" ? 401 : 403;
    return `${f.total} reported HTTP ${status} responses in five minutes. Check ${status === 429 ? "rate limits and retry loops" : status === 401 ? "session expiry and sign-in changes" : "access policy changes"}. Request reports cannot establish intent or identity.`;
  }
  if (f.name === "auth.sign_in_failed")
    return `${f.total} failed sign-ins across ${f.distinct_count} known ${f.distinct_count === 1 ? "account" : "accounts"} in five minutes. The largest count for one account was ${f.largest}. Check recent sign-in changes and service health.`;
  if (f.name === "admin.action_denied")
    return `${f.total} denials of ${f.action} for one actor in five minutes. Check recent permission changes.`;
  return `A revoked credential was presented ${f.total} ${f.total === 1 ? "time" : "times"} in five minutes. Check scheduled jobs for old credentials.`;
}

export function summariseSecurityWindow(
  counts: readonly number[],
  repeatThreshold: number,
  minimum: number,
  accounts: number
): { total: number; largest: number; distinct: number; repeat: boolean; spread: boolean } {
  const total = counts.reduce((sum, n) => sum + n, 0);
  const largest = counts.reduce((max, n) => Math.max(max, n), 0);
  return {
    total,
    largest,
    distinct: counts.length,
    repeat: largest >= repeatThreshold,
    spread: total >= minimum && counts.length >= accounts
  };
}
