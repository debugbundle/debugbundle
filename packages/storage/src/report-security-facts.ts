import {
  securityFindingTitle,
  type SecurityFindingName,
  type SecurityFindingStatus,
  type SecuritySeverity
} from "../../shared-types/src/security-events.js";
import type { ReportPeriod } from "../../smart-reports/src/report-period.js";
import type { ReportSecurityViewInput } from "../../smart-reports/src/report-security.js";
import type { Queryable } from "./types.js";

type TrendCountRow = {
  new_current: number;
  new_previous: number;
  recurring_current: number;
  recurring_previous: number;
  resolved_current: number;
  resolved_previous: number;
};

type FindingSnapshotRow = {
  id: string;
  severity: SecuritySeverity;
  status: SecurityFindingStatus;
  name: SecurityFindingName;
  action: string;
  service: string;
  environment: string;
  episode_count: number;
  total: number;
  last_at: string;
};

/** Read period-over-period security trend counts from immutable report_security_facts
 * and bounded finding highlights from security_findings within the caller's snapshot. */
export async function readReportSecurityPeriod(
  tx: Queryable,
  input: {
    project_id: string;
    period: ReportPeriod;
    previous_period: ReportPeriod;
    cutoff_at: string;
    privacy_mode: "full" | "restricted";
  }
): Promise<ReportSecurityViewInput> {
  const counts = (
    await tx.query<TrendCountRow>(
      `SELECT
         count(*) FILTER(WHERE event_type = 'opened' AND occurred_at >= $2::timestamptz AND occurred_at < $3::timestamptz)::int AS new_current,
         count(*) FILTER(WHERE event_type = 'opened' AND occurred_at >= $4::timestamptz AND occurred_at < $5::timestamptz)::int AS new_previous,
         count(*) FILTER(WHERE event_type = 'recurred' AND occurred_at >= $2::timestamptz AND occurred_at < $3::timestamptz)::int AS recurring_current,
         count(*) FILTER(WHERE event_type = 'recurred' AND occurred_at >= $4::timestamptz AND occurred_at < $5::timestamptz)::int AS recurring_previous,
         count(*) FILTER(WHERE event_type = 'resolved' AND occurred_at >= $2::timestamptz AND occurred_at < $3::timestamptz)::int AS resolved_current,
         count(*) FILTER(WHERE event_type = 'resolved' AND occurred_at >= $4::timestamptz AND occurred_at < $5::timestamptz)::int AS resolved_previous
       FROM report_security_facts
       WHERE project_id = $1
         AND occurred_at >= $4::timestamptz
         AND occurred_at < $3::timestamptz
         AND occurred_at <= $6::timestamptz`,
      [
        input.project_id,
        input.period.starts_at,
        input.period.ends_at,
        input.previous_period.starts_at,
        input.previous_period.ends_at,
        input.cutoff_at
      ]
    )
  ).rows[0] ?? {
    new_current: 0,
    new_previous: 0,
    recurring_current: 0,
    recurring_previous: 0,
    resolved_current: 0,
    resolved_previous: 0
  };

  const openSnapshot = (
    await tx.query<{ open_total: number; open_high_or_critical: number }>(
      `SELECT
         count(*) FILTER(
           WHERE (CASE WHEN f.status = 'snoozed' AND f.snoozed_until IS NOT NULL AND f.snoozed_until <= $2::timestamptz THEN 'open' ELSE f.status END) = 'open'
         )::int AS open_total,
         count(*) FILTER(
           WHERE (CASE WHEN f.status = 'snoozed' AND f.snoozed_until IS NOT NULL AND f.snoozed_until <= $2::timestamptz THEN 'open' ELSE f.status END) = 'open'
             AND f.severity IN ('high', 'critical')
         )::int AS open_high_or_critical
       FROM security_findings f
       JOIN security_sources s ON s.id = f.source_id
       WHERE s.project_id = $1
         AND f.first_at <= $2::timestamptz
         AND f.last_at > $2::timestamptz - interval '30 days'`,
      [input.project_id, input.cutoff_at]
    )
  ).rows[0] ?? { open_total: 0, open_high_or_critical: 0 };

  const findingRows = (
    await tx.query<FindingSnapshotRow>(
      `SELECT
         f.id,
         f.severity,
         (CASE WHEN f.status = 'snoozed' AND f.snoozed_until IS NOT NULL AND f.snoozed_until <= $2::timestamptz THEN 'open' ELSE f.status END) AS status,
         f.name,
         f.action,
         s.service,
         s.environment,
         f.episode_count,
         f.total,
         to_char(f.last_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS last_at
       FROM security_findings f
       JOIN security_sources s ON s.id = f.source_id
       WHERE s.project_id = $1
         AND f.first_at <= $2::timestamptz
         AND f.last_at > $2::timestamptz - interval '30 days'
         AND (
           f.last_at >= $3::timestamptz
           OR (CASE WHEN f.status = 'snoozed' AND f.snoozed_until IS NOT NULL AND f.snoozed_until <= $2::timestamptz THEN 'open' ELSE f.status END) = 'open'
         )
       ORDER BY
         CASE WHEN (CASE WHEN f.status = 'snoozed' AND f.snoozed_until IS NOT NULL AND f.snoozed_until <= $2::timestamptz THEN 'open' ELSE f.status END) = 'open' THEN 0 ELSE 1 END,
         CASE f.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
         f.last_at DESC,
         f.id
       LIMIT 5`,
      [input.project_id, input.cutoff_at, input.period.starts_at]
    )
  ).rows;

  const restricted = input.privacy_mode === "restricted";
  return {
    new_findings: { current: counts.new_current, previous: counts.new_previous },
    recurring_episodes: { current: counts.recurring_current, previous: counts.recurring_previous },
    resolved_findings: { current: counts.resolved_current, previous: counts.resolved_previous },
    open_high_or_critical: openSnapshot.open_high_or_critical,
    open_total: openSnapshot.open_total,
    findings: findingRows.map((row) => ({
      finding_id: row.id,
      severity: row.severity,
      status: row.status,
      title: restricted
        ? `${row.severity} ${row.status} security finding`
        : securityFindingTitle({ name: row.name, action: row.action || null }),
      service: restricted ? null : row.service,
      environment: restricted ? null : row.environment,
      episode_count: row.episode_count,
      total: row.total,
      last_at: row.last_at
    }))
  };
}
