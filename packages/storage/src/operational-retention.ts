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
    },
    {
      // Cascades to alert_email_digest_items; monthly usage is accounted independently.
      sql: `
        DELETE FROM alert_email_digests
        WHERE id IN (
          SELECT id
          FROM alert_email_digests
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
        DELETE FROM github_dispatch_deliveries
        WHERE id IN (
          SELECT id
          FROM github_dispatch_deliveries
          WHERE status IN ('delivered', 'failed', 'skipped')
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
        DELETE FROM sessions
        WHERE id IN (
          SELECT id
          FROM sessions
          WHERE LEAST(expires_at, COALESCE(revoked_at, expires_at)) < $1::timestamptz - interval '30 days'
          ORDER BY LEAST(expires_at, COALESCE(revoked_at, expires_at)) ASC, id ASC
          LIMIT $2
        )
        RETURNING 1 AS deleted
      `,
      params: [input.now, limit]
    },
    {
      sql: `
        DELETE FROM account_deletion_challenges
        WHERE id IN (
          SELECT id
          FROM account_deletion_challenges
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
        DELETE FROM availability_maintenance_operator_delegations
        WHERE proof_hash IN (
          SELECT proof_hash
          FROM availability_maintenance_operator_delegations
          WHERE expires_at < $1::timestamptz - interval '30 days'
          ORDER BY expires_at ASC, proof_hash ASC
          LIMIT $2
        )
        RETURNING 1 AS deleted
      `,
      params: [input.now, limit]
    },
    {
      sql: `
        DELETE FROM project_invites
        WHERE id IN (
          SELECT id
          FROM project_invites
          WHERE COALESCE(accepted_at, canceled_at, expires_at) < $1::timestamptz - interval '90 days'
          ORDER BY COALESCE(accepted_at, canceled_at, expires_at) ASC, id ASC
          LIMIT $2
        )
        RETURNING 1 AS deleted
      `,
      params: [input.now, limit]
    },
    {
      // Per-delivery monthly allowance ledgers are only queried for active billing
      // cycles; 90 days retains three full billing windows and replay dedupe safely.
      sql: `
        DELETE FROM alert_delivery_usage
        WHERE ctid IN (
          SELECT ctid
          FROM alert_delivery_usage
          WHERE accounted_at < $1::timestamptz - interval '90 days'
          ORDER BY accounted_at ASC
          LIMIT $2
        )
        RETURNING 1 AS deleted
      `,
      params: [input.now, limit]
    },
    {
      sql: `
        DELETE FROM webhook_delivery_usage
        WHERE delivery_id IN (
          SELECT delivery_id
          FROM webhook_delivery_usage
          WHERE accounted_at < $1::timestamptz - interval '90 days'
          ORDER BY accounted_at ASC, delivery_id ASC
          LIMIT $2
        )
        RETURNING 1 AS deleted
      `,
      params: [input.now, limit]
    },
    {
      sql: `
        DELETE FROM bundle_request_usage
        WHERE generation_id IN (
          SELECT generation_id
          FROM bundle_request_usage
          WHERE accounted_at < $1::timestamptz - interval '90 days'
          ORDER BY accounted_at ASC, generation_id ASC
          LIMIT $2
        )
        RETURNING 1 AS deleted
      `,
      params: [input.now, limit]
    },
    {
      sql: `
        DELETE FROM probe_activation_usage
        WHERE activation_id IN (
          SELECT activation_id
          FROM probe_activation_usage
          WHERE accounted_at < $1::timestamptz - interval '90 days'
          ORDER BY accounted_at ASC, activation_id ASC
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

/**
 * Bounded 30-day retention pruning for availability check results and daily
 * rollups, executed from the durable cleanup-retention sweep so steady check
 * traffic cannot starve availability history cleanup.
 */
export async function pruneExpiredAvailabilityData(
  db: Queryable,
  input: {
    now: string;
    limit: number;
  }
): Promise<number> {
  const limit = Math.max(1, Math.min(2000, Math.trunc(input.limit)));
  const deletedResults = await db.query<{ deleted: number }>(
    `
      DELETE FROM availability_check_results
      WHERE ctid IN (
        SELECT ctid
        FROM availability_check_results
        WHERE completed_at < $1::timestamptz - interval '30 days'
        ORDER BY completed_at ASC
        LIMIT $2
      )
      RETURNING 1 AS deleted
    `,
    [input.now, limit]
  );
  const deletedRollups = await db.query<{ deleted: number }>(
    `
      DELETE FROM availability_check_daily_rollups
      WHERE ctid IN (
        SELECT ctid
        FROM availability_check_daily_rollups
        WHERE day < ($1::date - 30)
        ORDER BY day ASC
        LIMIT $2
      )
      RETURNING 1 AS deleted
    `,
    [input.now.slice(0, 10), limit]
  );
  return Math.max(deletedResults.rows.length, deletedRollups.rows.length);
}
