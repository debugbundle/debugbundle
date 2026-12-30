import { createIncidentContextEventStore } from "./core-efficiency-and-context-schema.js";
import type { Queryable } from "./types.js";

const DEFAULT_AUDIT_LOG_RETENTION_DAYS = 90;
const MIN_AUDIT_LOG_RETENTION_DAYS = 7;
const MAX_AUDIT_LOG_RETENTION_DAYS = 3650;

export function resolveAuditLogRetentionDays(override?: number): number {
  const raw =
    override !== undefined
      ? override
      : Number(process.env["AUDIT_LOG_RETENTION_DAYS"] ?? DEFAULT_AUDIT_LOG_RETENTION_DAYS);
  if (!Number.isFinite(raw)) {
    return DEFAULT_AUDIT_LOG_RETENTION_DAYS;
  }
  return Math.max(
    MIN_AUDIT_LOG_RETENTION_DAYS,
    Math.min(MAX_AUDIT_LOG_RETENTION_DAYS, Math.trunc(raw))
  );
}

/**
 * Bounded batch pruning for operational and ephemeral tables so Postgres
 * stays lean and retention guarantees hold across all tables.
 */
export async function pruneExpiredOperationalRecords(
  db: Queryable,
  input: {
    now: string;
    limit: number;
    audit_log_retention_days?: number;
  }
): Promise<number> {
  const limit = Math.max(1, Math.min(2000, Math.trunc(input.limit)));
  const auditRetentionDays = resolveAuditLogRetentionDays(input.audit_log_retention_days);
  let maxDeleted = 0;

  const contextDeleted = await createIncidentContextEventStore(db).pruneExpired({
    now: input.now,
    limit
  });
  maxDeleted = Math.max(maxDeleted, contextDeleted);

  const queries: Array<{ sql: string; params: unknown[] }> = [
    {
      sql: `
        DELETE FROM processed_events
        WHERE ctid IN (
          SELECT ctid
          FROM processed_events
          WHERE processed_at < $1::timestamptz - interval '30 days'
          ORDER BY processed_at ASC
          LIMIT $2
        )
        RETURNING 1 AS deleted
      `,
      params: [input.now, limit]
    },
    {
      sql: `
        DELETE FROM webhook_deliveries
        WHERE id IN (
          SELECT id
          FROM webhook_deliveries
          WHERE status IN ('delivered', 'failed', 'disabled')
            AND updated_at < $1::timestamptz - interval '30 days'
          ORDER BY updated_at ASC, id ASC
          LIMIT $2
        )
        RETURNING 1 AS deleted
      `,
      params: [input.now, limit]
    },
    {
      sql: `
        DELETE FROM alert_deliveries
        WHERE id IN (
          SELECT id
          FROM alert_deliveries
          WHERE status IN ('delivered', 'failed')
            AND updated_at < $1::timestamptz - interval '30 days'
          ORDER BY updated_at ASC, id ASC
          LIMIT $2
        )
        RETURNING 1 AS deleted
      `,
      params: [input.now, limit]
    },
    {
      sql: `
        DELETE FROM github_device_authorizations
        WHERE id IN (
          SELECT id
          FROM github_device_authorizations
          WHERE expires_at < $1::timestamptz - interval '1 day'
          ORDER BY expires_at ASC, id ASC
          LIMIT $2
        )
        RETURNING 1 AS deleted
      `,
      params: [input.now, limit]
    },
    {
      sql: `
        DELETE FROM email_auth_challenges
        WHERE id IN (
          SELECT id
          FROM email_auth_challenges
          WHERE expires_at < $1::timestamptz - interval '1 day'
          ORDER BY expires_at ASC, id ASC
          LIMIT $2
        )
        RETURNING 1 AS deleted
      `,
      params: [input.now, limit]
    },
    {
      sql: `
        DELETE FROM audit_logs
        WHERE id IN (
          SELECT id
          FROM audit_logs
          WHERE occurred_at < $1::timestamptz - make_interval(days => $3::int)
          ORDER BY occurred_at ASC, id ASC
          LIMIT $2
        )
        RETURNING 1 AS deleted
      `,
      params: [input.now, limit, auditRetentionDays]
    },
    {
      // Settled raw ingestion admissions are only needed for short-window retry dedupe
      // alongside processed_events (30 days); active holds remain untouched.
      sql: `
        DELETE FROM raw_ingestion_admissions
        WHERE id IN (
          SELECT id
          FROM raw_ingestion_admissions
          WHERE state = 'queued'
            AND expires_at < $1::timestamptz - interval '30 days'
          ORDER BY expires_at ASC, id ASC
          LIMIT $2
        )
        RETURNING 1 AS deleted
      `,
      params: [input.now, limit]
    },
    {
      // All account metric totals live permanently in account_metric_periods; the
      // dedupe log is only queried for current-UTC-month active-account windows.
      // Preserve backfill and once-per-account lifecycle markers indefinitely.
      sql: `
        DELETE FROM account_metric_events
        WHERE ctid IN (
          SELECT ctid
          FROM account_metric_events
          WHERE occurred_at < $1::timestamptz - interval '45 days'
            AND metric_source NOT IN (
              'backfill_retained_rows',
              'account_created',
              'account_deleted',
              'trial_started',
              'trial_converted',
              'trial_expired'
            )
          ORDER BY occurred_at ASC
          LIMIT $2
        )
        RETURNING 1 AS deleted
      `,
      params: [input.now, limit]
    }
  ];

  for (const query of queries) {
    const result = await db.query<{ deleted: number }>(query.sql, query.params);
    maxDeleted = Math.max(maxDeleted, result.rows.length);
  }

  return maxDeleted;
}
