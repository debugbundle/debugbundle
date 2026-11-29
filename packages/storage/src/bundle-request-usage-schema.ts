import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const BUNDLE_REQUEST_USAGE_MIGRATION = defineStorageSchemaMigration({
  id: "202611270006_record_bundle_request_usage",
  description: "Preserve bundle request charges across retries and retention.",
  statements: [
    `CREATE TABLE bundle_request_usage (
      generation_id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      accounted_at timestamptz NOT NULL
    )`,
    `CREATE INDEX bundle_request_usage_org_time_idx
      ON bundle_request_usage(organization_id,accounted_at)`,
    `CREATE FUNCTION debugbundle_record_bundle_request_usage()
      RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO bundle_request_usage(generation_id,organization_id,accounted_at)
        SELECT NEW.id,p.organization_id,NEW.created_at FROM projects p WHERE p.id=NEW.project_id
        ON CONFLICT (generation_id) DO NOTHING;
        RETURN NEW;
      END
      $$`,
    `CREATE TRIGGER bundle_generations_record_usage AFTER INSERT ON bundle_generations
      FOR EACH ROW EXECUTE FUNCTION debugbundle_record_bundle_request_usage()`,
    `INSERT INTO bundle_request_usage(generation_id,organization_id,accounted_at)
      SELECT bg.id,p.organization_id,bg.created_at
      FROM bundle_generations bg JOIN projects p ON p.id=bg.project_id
      ON CONFLICT (generation_id) DO NOTHING`
  ]
});

export async function bundleRequestUsageSchemaAvailable(db: Queryable): Promise<boolean> {
  const result = await db.query<{ available: boolean }>(
    `SELECT to_regclass('public.bundle_request_usage') IS NOT NULL
      AND to_regclass('public.bundle_request_usage_org_time_idx') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='bundle_generations_record_usage'
        AND tgrelid=to_regclass('public.bundle_generations') AND tgenabled='O'
        AND tgfoid=to_regprocedure('public.debugbundle_record_bundle_request_usage()')) AS available`,
    []
  );
  return result.rows[0]?.available === true;
}
