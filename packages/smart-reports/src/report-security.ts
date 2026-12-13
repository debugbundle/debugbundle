import { z } from "zod";
import { ReportReferenceSchema } from "./model-evidence.js";
import { redactReportData } from "./report-redaction.js";
import { containsReportIdentity } from "./report-identity.js";

const count = z.number().int().safe().nonnegative();

export const ReportSecurityPeriodCountSchema = z
  .object({
    current: count,
    previous: count
  })
  .strict();

export const ReportSecurityProjectTrendSchema = z
  .object({
    project_ref: ReportReferenceSchema,
    project_id: z.uuid(),
    new_findings: ReportSecurityPeriodCountSchema,
    recurring_episodes: ReportSecurityPeriodCountSchema,
    resolved_findings: ReportSecurityPeriodCountSchema,
    open_high_or_critical: count,
    open_total: count
  })
  .strict();
export type ReportSecurityProjectTrend = z.infer<typeof ReportSecurityProjectTrendSchema>;

export const ReportSecurityFindingItemSchema = z
  .object({
    ref: z.string().regex(/^s[1-9][0-9]*$/),
    project_ref: ReportReferenceSchema,
    project_id: z.uuid(),
    finding_id: z.uuid(),
    severity: z.enum(["low", "medium", "high", "critical"]),
    status: z.enum(["open", "resolved", "snoozed", "expected"]),
    title: z.string().min(1).max(160),
    service: z.string().max(64).nullable(),
    environment: z.string().max(64).nullable(),
    episode_count: z.number().int().positive(),
    total: count,
    last_at: z.string().datetime()
  })
  .strict();
export type ReportSecurityFindingItem = z.infer<typeof ReportSecurityFindingItemSchema>;

export const ReportSecuritySummarySchema = z
  .object({
    projects: z.array(ReportSecurityProjectTrendSchema).max(10),
    findings: z.array(ReportSecurityFindingItemSchema).max(20)
  })
  .strict();
export type ReportSecuritySummary = z.infer<typeof ReportSecuritySummarySchema>;

export const ReportSecurityViewInputSchema = z
  .object({
    new_findings: ReportSecurityPeriodCountSchema,
    recurring_episodes: ReportSecurityPeriodCountSchema,
    resolved_findings: ReportSecurityPeriodCountSchema,
    open_high_or_critical: count,
    open_total: count,
    findings: z
      .array(
        z
          .object({
            finding_id: z.uuid(),
            severity: z.enum(["low", "medium", "high", "critical"]),
            status: z.enum(["open", "resolved", "snoozed", "expected"]),
            title: z.string().min(1).max(160),
            service: z.string().max(64).nullable(),
            environment: z.string().max(64).nullable(),
            episode_count: z.number().int().positive(),
            total: count,
            last_at: z.string().datetime()
          })
          .strict()
      )
      .max(5)
  })
  .strict();
export type ReportSecurityViewInput = z.infer<typeof ReportSecurityViewInputSchema>;

export function hasReportSecurityActivity(summary: ReportSecuritySummary | undefined): boolean {
  if (!summary) return false;
  if (summary.findings.length > 0) return true;
  return summary.projects.some(
    (p) =>
      p.new_findings.current > 0 ||
      p.new_findings.previous > 0 ||
      p.recurring_episodes.current > 0 ||
      p.recurring_episodes.previous > 0 ||
      p.resolved_findings.current > 0 ||
      p.resolved_findings.previous > 0 ||
      p.open_high_or_critical > 0 ||
      p.open_total > 0
  );
}

/** In restricted mode, mask service names, environments, and specific finding labels
 * so no project-identifying metadata crosses into reports or AI prompts. */
export function protectRestrictedReportSecurity(
  summary: ReportSecuritySummary,
  privacyMode: "full" | "restricted",
  identities: readonly string[] = []
): ReportSecuritySummary {
  const parsed = ReportSecuritySummarySchema.parse(summary);
  if (privacyMode !== "restricted") {
    return ReportSecuritySummarySchema.parse(redactReportData(parsed));
  }
  const masked: ReportSecuritySummary = {
    projects: parsed.projects,
    findings: parsed.findings.map((item) => {
      const genericTitle = `${item.severity} ${item.status} security finding`;
      return {
        ...item,
        title: containsReportIdentity(genericTitle, identities)
          ? "security finding"
          : genericTitle,
        service: null,
        environment: null
      };
    })
  };
  return ReportSecuritySummarySchema.parse(redactReportData(masked));
}

export function compactReportSecurityForModel(
  summary: ReportSecuritySummary | undefined
): Record<string, unknown> | undefined {
  if (!hasReportSecurityActivity(summary) || !summary) return undefined;
  return {
    projects: summary.projects.map((p) => ({
      project_ref: p.project_ref,
      new_findings: p.new_findings,
      recurring_episodes: p.recurring_episodes,
      resolved_findings: p.resolved_findings,
      open_high_or_critical: p.open_high_or_critical,
      open_total: p.open_total
    })),
    findings: summary.findings.slice(0, 10).map((f) => ({
      project_ref: f.project_ref,
      severity: f.severity,
      status: f.status,
      title: f.title,
      ...(f.service ? { service: f.service } : {}),
      ...(f.environment ? { environment: f.environment } : {}),
      episode_count: f.episode_count,
      total: f.total
    }))
  };
}
