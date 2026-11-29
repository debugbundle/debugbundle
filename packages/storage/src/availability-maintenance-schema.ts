import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import { AVAILABILITY_CHECK_CONFIGURATION_RUNTIME_COLUMNS } from "./project-configuration-guard-schema.js";
import type { Queryable } from "./types.js";

export const AVAILABILITY_MAINTENANCE_MIGRATION = defineStorageSchemaMigration({
  id: "202611270010_add_availability_maintenance",
  description:
    "Store operator maintenance windows and fence availability transitions by observed start time.",
  statements: [
    `CREATE TABLE availability_maintenance_operator_delegations (
      proof_hash text PRIMARY KEY CHECK(proof_hash ~ '^[a-f0-9]{64}$'),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      member_token_id uuid NOT NULL, session_id uuid NOT NULL,
      actions jsonb NOT NULL CHECK(jsonb_typeof(actions)='array'),
      expires_at timestamptz NOT NULL, revoked_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT clock_timestamp()
    )`,
    `CREATE INDEX availability_delegation_expiry_idx
      ON availability_maintenance_operator_delegations(expires_at)`,
    `CREATE TABLE availability_maintenance_windows (
      id uuid PRIMARY KEY,
      starts_at timestamptz NOT NULL,
      expires_at timestamptz NOT NULL,
      ended_at timestamptz,
      reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 3 AND 500),
      created_by_user_id uuid NOT NULL,
      ended_by_user_id uuid,
      created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      CHECK (expires_at>starts_at AND expires_at<=starts_at+interval '2 hours'),
      CHECK (ended_at IS NULL OR (ended_at>starts_at AND ended_at<=expires_at)),
      CHECK ((ended_at IS NULL)=(ended_by_user_id IS NULL)),
      EXCLUDE USING gist (tstzrange(starts_at,LEAST(expires_at,ended_at),'[)') WITH &&)
    )`,
    `ALTER TABLE availability_check_results ADD COLUMN maintenance_window_id uuid
      REFERENCES availability_maintenance_windows(id) ON DELETE RESTRICT`,
    `ALTER TABLE availability_checks ADD COLUMN last_verified_started_at timestamptz`,
    // Polls claimed before a merge still update their own origin's execution fields.
    "DROP TRIGGER availability_checks_consolidation_guard ON availability_checks",
    `CREATE TRIGGER availability_checks_consolidation_guard BEFORE INSERT OR UPDATE OR DELETE ON availability_checks
      FOR EACH ROW EXECUTE FUNCTION guard_project_configuration(
        'project_id','${AVAILABILITY_CHECK_CONFIGURATION_RUNTIME_COLUMNS},last_verified_started_at','origin'
      )`,
    `ALTER TABLE availability_check_daily_rollups ADD COLUMN maintenance_checks integer NOT NULL DEFAULT 0
      CHECK (maintenance_checks>=0)`,
    `CREATE FUNCTION debugbundle_classify_availability_maintenance()
      RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
      BEGIN
        PERFORM pg_advisory_xact_lock_shared(hashtext('debugbundle_availability_maintenance'),0);
        SELECT w.id INTO NEW.maintenance_window_id FROM availability_maintenance_windows w
          WHERE tstzrange(w.starts_at,LEAST(w.expires_at,w.ended_at),'[)') @> NEW.started_at;
        IF NEW.maintenance_window_id IS NOT NULL AND
          current_setting('debugbundle.availability_maintenance_writer',true) IS DISTINCT FROM 'v1' THEN
          RAISE EXCEPTION 'availability_maintenance_worker_upgrade_required' USING ERRCODE='40001';
        END IF;
        RETURN NEW;
      END
      $$`,
    `CREATE TRIGGER availability_results_classify_maintenance
      BEFORE INSERT ON availability_check_results FOR EACH ROW
      EXECUTE FUNCTION debugbundle_classify_availability_maintenance()`,
    `CREATE FUNCTION debugbundle_availability_reset_after_maintenance(check_key uuid, observed_at timestamptz)
      RETURNS boolean LANGUAGE sql VOLATILE SET search_path=public,pg_temp AS $$
      SELECT EXISTS(
        SELECT 1 FROM availability_maintenance_windows w JOIN availability_checks c ON c.id=check_key
        WHERE LEAST(w.expires_at,w.ended_at)<=observed_at
          AND LEAST(w.expires_at,w.ended_at)>COALESCE(c.last_verified_started_at,c.last_checked_at,c.created_at)
      )
      $$`,
    `CREATE FUNCTION debugbundle_availability_active_maintenance(observed_at timestamptz)
      RETURNS boolean LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
      SELECT EXISTS(SELECT 1 FROM availability_maintenance_windows w
        WHERE tstzrange(w.starts_at,LEAST(w.expires_at,w.ended_at),'[)') @> observed_at)
      $$`
  ]
});

export async function availabilityMaintenanceSchemaAvailable(db: Queryable): Promise<boolean> {
  const result = await db.query<{ available: boolean }>(
    `SELECT to_regclass('public.availability_maintenance_windows') IS NOT NULL
      AND to_regclass('public.availability_maintenance_operator_delegations') IS NOT NULL
      AND to_regclass('public.availability_delegation_expiry_idx') IS NOT NULL
      AND to_regprocedure('public.debugbundle_availability_reset_after_maintenance(uuid,timestamptz)') IS NOT NULL
      AND to_regprocedure('public.debugbundle_availability_active_maintenance(timestamptz)') IS NOT NULL
      AND EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='availability_results_classify_maintenance'
        AND tgrelid=to_regclass('public.availability_check_results') AND tgenabled='O'
        AND tgfoid=to_regprocedure('public.debugbundle_classify_availability_maintenance()'))
      AND EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='availability_checks_consolidation_guard'
        AND tgrelid=to_regclass('public.availability_checks') AND tgenabled='O'
        AND position('last_verified_started_at' in pg_get_triggerdef(oid))>0)
      AND (SELECT count(*)=3 FROM information_schema.columns WHERE table_schema='public'
        AND (table_name,column_name) IN (
          ('availability_check_results','maintenance_window_id'),
          ('availability_checks','last_verified_started_at'),
          ('availability_check_daily_rollups','maintenance_checks')
        )) AS available`,
    []
  );
  return result.rows[0]?.available === true;
}
