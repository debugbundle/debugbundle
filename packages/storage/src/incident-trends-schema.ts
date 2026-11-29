import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const INCIDENT_TRENDS_MIGRATION = defineStorageSchemaMigration({
  id: "202611270013_add_incident_trends",
  description: "Record bounded numeric incident transitions for local-day workspace comparisons.",
  statements: [
    `CREATE TABLE incident_trend_changes (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      incident_id uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      attention_at timestamptz, active_delta smallint NOT NULL, regressed_delta smallint NOT NULL
    )`,
    `CREATE INDEX incident_trend_changes_window ON incident_trend_changes(project_id,recorded_at)`,
    `CREATE INDEX incident_trend_changes_expiry ON incident_trend_changes(recorded_at,id)`,
    `CREATE FUNCTION debugbundle_record_incident_trend() RETURNS trigger LANGUAGE plpgsql AS $$
     DECLARE before_state text; after_state text; attention timestamptz; origin uuid; incident uuid;
     BEGIN
       IF TG_OP<>'INSERT' THEN before_state:=OLD.status; origin:=OLD.project_id; incident:=OLD.id; END IF;
       IF TG_OP<>'DELETE' THEN after_state:=NEW.status; origin:=NEW.project_id; incident:=NEW.id; END IF;
       IF TG_OP='UPDATE' AND before_state=after_state THEN RETURN NULL; END IF;
       IF TG_OP='INSERT' THEN attention:=NEW.first_seen_at;
       ELSIF TG_OP='UPDATE' AND after_state='regressed' THEN attention:=NEW.regressed_at; END IF;
       -- Cascading project deletion must never recreate a dependent record.
       INSERT INTO incident_trend_changes(project_id,incident_id,attention_at,active_delta,regressed_delta)
       SELECT origin,incident,attention,
         COALESCE((after_state IN ('open','regressed'))::int,0)-COALESCE((before_state IN ('open','regressed'))::int,0),
         COALESCE((after_state='regressed')::int,0)-COALESCE((before_state='regressed')::int,0)
       FROM projects WHERE id=origin;
       RETURN NULL;
     END $$`,
    `CREATE TRIGGER incidents_dashboard_history AFTER INSERT OR UPDATE OF status OR DELETE ON incidents
      FOR EACH ROW EXECUTE FUNCTION debugbundle_record_incident_trend()`
  ]
});

export async function incidentTrendsSchemaAvailable(db: Queryable): Promise<boolean> {
  const result = await db.query<{ available: boolean }>(
    `SELECT
    to_regclass('public.incident_trend_changes_window') IS NOT NULL AND
    to_regclass('public.incident_trend_changes_expiry') IS NOT NULL AND
    EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='incidents_dashboard_history' AND tgenabled='O'
      AND tgtype=29 AND tgrelid=to_regclass('public.incidents') AND tgfoid=to_regprocedure('public.debugbundle_record_incident_trend()')) AS available`,
    []
  );
  return result.rows[0]?.available === true;
}
