import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const RAW_INGESTION_ADMISSION_MIGRATION = defineStorageSchemaMigration({
  id: "202611270008_reserve_raw_ingestion",
  description: "Record account-scoped raw event admissions and recoverable enqueue intents.",
  statements: [
    `CREATE TABLE raw_ingestion_admissions (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      project_id uuid NOT NULL,
      event_id uuid NOT NULL,
      period_starts_at timestamptz NOT NULL,
      state text NOT NULL DEFAULT 'held' CHECK (state IN ('held','queued')),
      job jsonb,
      body_sha256 text,
      expires_at timestamptz NOT NULL,
      reconcile_after timestamptz NOT NULL,
      UNIQUE(organization_id,project_id,event_id),
      CHECK ((state='held' AND job IS NOT NULL AND body_sha256 IS NOT NULL)
        OR (state='queued' AND job IS NULL AND body_sha256 IS NULL))
    )`,
    `CREATE INDEX raw_ingestion_admissions_due_idx
      ON raw_ingestion_admissions(reconcile_after,id) WHERE state='held'`
  ]
});

export async function rawIngestionAdmissionSchemaAvailable(db: Queryable): Promise<boolean> {
  const result = await db.query<{ available: boolean }>(
    `SELECT to_regclass('public.raw_ingestion_admissions') IS NOT NULL
      AND to_regclass('public.raw_ingestion_admissions_due_idx') IS NOT NULL AS available`,
    []
  );
  return result.rows[0]?.available === true;
}
