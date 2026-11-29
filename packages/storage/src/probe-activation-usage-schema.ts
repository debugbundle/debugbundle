import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { BillingUsageWindow } from "./billing-allowance-window.js";
import type { Queryable } from "./types.js";

// Keep the billable receipt after the activation, project or member is deleted.
// An account deletion still cascades to its receipts.
export const PROBE_ACTIVATION_USAGE_MIGRATION = defineStorageSchemaMigration({
  id: "202611270004_record_probe_activation_usage",
  description: "Keep monthly probe activation usage independent of retained project data.",
  statements: [
    `CREATE TABLE probe_activation_usage (
      activation_id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      accounted_at timestamptz NOT NULL
    )`,
    `CREATE INDEX probe_activation_usage_org_time_idx
      ON probe_activation_usage(organization_id,accounted_at)`,
    `CREATE FUNCTION debugbundle_record_probe_activation_usage()
      RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO probe_activation_usage(activation_id,organization_id,accounted_at)
        SELECT NEW.id,p.organization_id,NEW.created_at FROM projects p WHERE p.id=NEW.project_id
        ON CONFLICT (activation_id) DO NOTHING;
        RETURN NEW;
      END
      $$`,
    `CREATE TRIGGER probe_activations_record_usage AFTER INSERT ON probe_activations
      FOR EACH ROW EXECUTE FUNCTION debugbundle_record_probe_activation_usage()`,
    `INSERT INTO probe_activation_usage(activation_id,organization_id,accounted_at)
      SELECT pa.id,p.organization_id,pa.created_at
      FROM probe_activations pa JOIN projects p ON p.id=pa.project_id
      ON CONFLICT (activation_id) DO NOTHING`
  ]
});

export async function probeActivationUsageSchemaAvailable(db: Queryable): Promise<boolean> {
  const result = await db.query<{ available: boolean }>(
    `SELECT to_regclass('public.probe_activation_usage') IS NOT NULL
      AND to_regclass('public.probe_activation_usage_org_time_idx') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='probe_activations_record_usage'
        AND tgrelid=to_regclass('public.probe_activations') AND tgenabled='O'
        AND tgfoid=to_regprocedure('public.debugbundle_record_probe_activation_usage()')) AS available`,
    []
  );
  return result.rows[0]?.available === true;
}

export async function readProbeActivationUsage(
  db: Queryable,
  organizationId: string,
  window: BillingUsageWindow
): Promise<number> {
  const result = await db.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM probe_activation_usage
      WHERE organization_id=$1 AND accounted_at >= $2::timestamptz AND accounted_at < $3::timestamptz`,
    [organizationId, window.starts_at, window.ends_at]
  );
  return result.rows[0]?.count ?? 0;
}
