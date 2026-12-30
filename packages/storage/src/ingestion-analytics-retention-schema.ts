import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

/**
 * Forward migration adding indexes required by bounded operational, availability,
 * raw-admission, and analytics ephemeral-table retention queries.
 */
export const INGESTION_ANALYTICS_RETENTION_STATEMENTS = [
  `CREATE INDEX IF NOT EXISTS availability_check_results_completed_at_idx ON availability_check_results (completed_at)`,
  `CREATE INDEX IF NOT EXISTS account_metric_events_occurred_at_idx ON account_metric_events (occurred_at)`,
  `CREATE INDEX IF NOT EXISTS raw_ingestion_admissions_queued_expiry_idx ON raw_ingestion_admissions (expires_at, id) WHERE state = 'queued'`,
  `CREATE INDEX IF NOT EXISTS analytics_ingestion_ledger_prune_idx ON analytics_ingestion_ledger (occurred_at, project_id) WHERE raw_deleted_at IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS analytics_rollup_uniques_prune_idx ON analytics_rollup_uniques (bucket_granularity, bucket_start, rollup_kind)`
] as const;

export const INGESTION_ANALYTICS_RETENTION_MIGRATION = defineStorageSchemaMigration({
  id: "202612300002_add_ingestion_analytics_retention_indexes",
  description:
    "Add indexes for availability result retention, account metric pruning, settled raw admission pruning, and analytics ephemeral dedupe retention.",
  statements: [...INGESTION_ANALYTICS_RETENTION_STATEMENTS]
});

export async function ingestionAnalyticsRetentionSchemaAvailable(db: Queryable): Promise<boolean> {
  const { rows } = await db.query<{ ready: boolean }>(
    `SELECT to_regclass('public.availability_check_results_completed_at_idx') IS NOT NULL
      AND to_regclass('public.account_metric_events_occurred_at_idx') IS NOT NULL
      AND to_regclass('public.raw_ingestion_admissions_queued_expiry_idx') IS NOT NULL
      AND to_regclass('public.analytics_ingestion_ledger_prune_idx') IS NOT NULL
      AND to_regclass('public.analytics_rollup_uniques_prune_idx') IS NOT NULL AS ready`,
    []
  );
  return rows[0]?.ready === true;
}
