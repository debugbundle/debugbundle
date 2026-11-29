import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const WEBHOOK_DELIVERY_USAGE_MIGRATION = defineStorageSchemaMigration({
  id: "202611270005_record_webhook_delivery_usage",
  description: "Preserve webhook allowance charges across retries and resource deletion.",
  statements: [
    `CREATE TABLE webhook_delivery_usage (
      delivery_id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      accounted_at timestamptz NOT NULL,
      operation_key text
    )`,
    `CREATE INDEX webhook_delivery_usage_org_time_idx
      ON webhook_delivery_usage(organization_id,accounted_at)`,
    `CREATE UNIQUE INDEX webhook_delivery_usage_operation_idx
      ON webhook_delivery_usage(organization_id,operation_key) WHERE operation_key IS NOT NULL`,
    `CREATE INDEX webhook_deliveries_lifecycle_replay_idx
      ON webhook_deliveries(project_id,event_type,occurred_at)
      WHERE (payload->>'test') IS DISTINCT FROM 'true'`,
    `CREATE FUNCTION debugbundle_record_webhook_delivery_usage()
      RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO webhook_delivery_usage(delivery_id,organization_id,accounted_at)
        SELECT NEW.id,p.organization_id,NEW.created_at FROM projects p WHERE p.id=NEW.project_id
        ON CONFLICT (delivery_id) DO NOTHING;
        RETURN NEW;
      END
      $$`,
    `CREATE TRIGGER webhook_deliveries_record_usage AFTER INSERT ON webhook_deliveries
      FOR EACH ROW EXECUTE FUNCTION debugbundle_record_webhook_delivery_usage()`,
    `INSERT INTO webhook_delivery_usage(delivery_id,organization_id,accounted_at)
      SELECT wd.id,p.organization_id,wd.created_at
      FROM webhook_deliveries wd JOIN projects p ON p.id=wd.project_id
      ON CONFLICT (delivery_id) DO NOTHING`
  ]
});

export async function webhookDeliveryUsageSchemaAvailable(db: Queryable): Promise<boolean> {
  const result = await db.query<{ available: boolean }>(
    `SELECT to_regclass('public.webhook_delivery_usage') IS NOT NULL
      AND to_regclass('public.webhook_delivery_usage_org_time_idx') IS NOT NULL
      AND to_regclass('public.webhook_delivery_usage_operation_idx') IS NOT NULL
      AND to_regclass('public.webhook_deliveries_lifecycle_replay_idx') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='webhook_deliveries_record_usage'
        AND tgrelid=to_regclass('public.webhook_deliveries') AND tgenabled='O'
        AND tgfoid=to_regprocedure('public.debugbundle_record_webhook_delivery_usage()')) AS available`,
    []
  );
  return result.rows[0]?.available === true;
}
