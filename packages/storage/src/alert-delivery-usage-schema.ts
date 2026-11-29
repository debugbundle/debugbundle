import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const ALERT_DELIVERY_USAGE_MIGRATION = defineStorageSchemaMigration({
  id: "202611270007_record_alert_delivery_usage",
  description: "Persist account usage for admitted direct alerts and notification groups.",
  statements: [
    `CREATE TABLE alert_delivery_usage (
      kind text NOT NULL CHECK (kind IN ('direct','short_digest','daily')),
      delivery_id uuid NOT NULL,
      project_id uuid NOT NULL,
      organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      admission_id uuid NOT NULL,
      accounted_at timestamptz NOT NULL,
      PRIMARY KEY(kind,delivery_id,project_id)
    )`,
    `CREATE INDEX alert_delivery_usage_org_time_idx
      ON alert_delivery_usage(organization_id,accounted_at)`,
    `CREATE FUNCTION debugbundle_record_alert_delivery_usage()
      RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE delivery_kind text := TG_ARGV[0]; delivery uuid; admission uuid;
      BEGIN
        IF delivery_kind='direct' THEN
          delivery := NEW.id;
          admission := NEW.id;
        ELSIF delivery_kind='short_digest' THEN
          delivery := NEW.digest_id;
          admission := NEW.id;
        ELSE
          IF NOT NEW.billable THEN RETURN NEW; END IF;
          delivery := NEW.batch_id;
          admission := NEW.batch_id;
        END IF;
        INSERT INTO alert_delivery_usage(kind,delivery_id,project_id,organization_id,admission_id,accounted_at)
        SELECT delivery_kind,delivery,NEW.project_id,p.organization_id,admission,NEW.created_at
        FROM projects p WHERE p.id=NEW.project_id
        ON CONFLICT (kind,delivery_id,project_id) DO NOTHING;
        RETURN NEW;
      END
      $$`,
    `CREATE TRIGGER alert_deliveries_record_usage AFTER INSERT ON alert_deliveries
      FOR EACH ROW EXECUTE FUNCTION debugbundle_record_alert_delivery_usage('direct')`,
    `CREATE TRIGGER alert_email_digest_items_record_usage AFTER INSERT ON alert_email_digest_items
      FOR EACH ROW EXECUTE FUNCTION debugbundle_record_alert_delivery_usage('short_digest')`,
    `CREATE TRIGGER notification_daily_allowance_usage_record_usage AFTER INSERT ON notification_daily_allowance_usage
      FOR EACH ROW EXECUTE FUNCTION debugbundle_record_alert_delivery_usage('daily')`,
    `INSERT INTO alert_delivery_usage(kind,delivery_id,project_id,organization_id,admission_id,accounted_at)
      SELECT prior.kind,prior.id,prior.project_id,p.organization_id,prior.id,prior.created_at
      FROM (
        SELECT 'direct' AS kind,id,project_id,created_at FROM alert_deliveries
        UNION ALL
        SELECT 'short_digest',id,project_id,created_at FROM alert_email_digests
        UNION ALL
        SELECT 'daily',batch_id,project_id,created_at FROM notification_daily_allowance_usage WHERE billable
      ) prior JOIN projects p ON p.id=prior.project_id
      ON CONFLICT (kind,delivery_id,project_id) DO NOTHING`
  ]
});

export async function alertDeliveryUsageSchemaAvailable(db: Queryable): Promise<boolean> {
  const result = await db.query<{ available: boolean }>(
    `SELECT to_regclass('public.alert_delivery_usage') IS NOT NULL
      AND to_regclass('public.alert_delivery_usage_org_time_idx') IS NOT NULL
      AND (SELECT count(*)=3 FROM pg_trigger WHERE tgenabled='O'
        AND tgfoid=to_regprocedure('public.debugbundle_record_alert_delivery_usage()')
        AND (tgname,tgrelid) IN (
          ('alert_deliveries_record_usage',to_regclass('public.alert_deliveries')),
          ('alert_email_digest_items_record_usage',to_regclass('public.alert_email_digest_items')),
          ('notification_daily_allowance_usage_record_usage',to_regclass('public.notification_daily_allowance_usage'))
        )) AS available`,
    []
  );
  return result.rows[0]?.available === true;
}
