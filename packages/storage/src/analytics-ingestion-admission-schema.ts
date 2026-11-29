import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const ANALYTICS_INGESTION_ADMISSION_MIGRATION = defineStorageSchemaMigration({
  id: "202611270009_reserve_analytics_ingestion",
  description: "Track analytics claims awaiting a durable ingestion job.",
  statements: [
    `ALTER TABLE analytics_usage_claims ADD COLUMN ingestion_hold_until timestamptz`,
    `CREATE INDEX analytics_usage_claims_ingestion_due_idx
      ON analytics_usage_claims(ingestion_hold_until,organization_id,period_starts_at)
      WHERE ingestion_hold_until IS NOT NULL`,
    `CREATE INDEX analytics_usage_claims_committed_key_idx
      ON analytics_usage_claims(organization_id,claim_key) WHERE ingestion_hold_until IS NULL`
  ]
});

export async function analyticsIngestionAdmissionSchemaAvailable(db: Queryable): Promise<boolean> {
  const result = await db.query<{ available: boolean }>(
    `SELECT to_regclass('public.analytics_usage_claims_ingestion_due_idx') IS NOT NULL
      AND to_regclass('public.analytics_usage_claims_committed_key_idx') IS NOT NULL
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
        AND table_name='analytics_usage_claims' AND column_name='ingestion_hold_until') AS available`,
    []
  );
  return result.rows[0]?.available === true;
}
