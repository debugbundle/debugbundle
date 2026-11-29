import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const OBJECT_DELETION_STATEMENTS = [
  `CREATE TABLE object_namespace_leases (
    scope_kind text NOT NULL CHECK (scope_kind IN ('project','avatar')),
    scope_id uuid NOT NULL,
    write_until timestamptz NOT NULL,
    PRIMARY KEY(scope_kind,scope_id)
  )`,
  `CREATE TABLE object_namespace_deletions (
    scope_kind text NOT NULL CHECK (scope_kind IN ('project','avatar')),
    scope_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    next_attempt_at timestamptz NOT NULL,
    attempts integer NOT NULL DEFAULT 0,
    prefix_index integer NOT NULL DEFAULT 0,
    first_empty_at timestamptz,
    completed_at timestamptz,
    claim_token uuid,
    claimed_until timestamptz,
    last_error text,
    PRIMARY KEY(scope_kind,scope_id)
  )`,
  `CREATE INDEX object_namespace_deletions_due_idx
    ON object_namespace_deletions(next_attempt_at,scope_kind,scope_id) WHERE completed_at IS NULL`,
  `CREATE FUNCTION debugbundle_schedule_object_deletion()
    RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE until_at timestamptz;
    BEGIN
      DELETE FROM object_namespace_leases WHERE scope_kind = TG_ARGV[0] AND scope_id = OLD.id
        RETURNING write_until INTO until_at;
      INSERT INTO object_namespace_deletions(scope_kind,scope_id,next_attempt_at)
      VALUES (TG_ARGV[0], OLD.id, GREATEST(clock_timestamp(), until_at) + interval '2 minutes')
      ON CONFLICT DO NOTHING;
      RETURN OLD;
    END
    $$`,
  `CREATE TRIGGER projects_object_namespace_delete AFTER DELETE ON projects FOR EACH ROW
    EXECUTE FUNCTION debugbundle_schedule_object_deletion('project')`,
  `CREATE TRIGGER users_avatar_namespace_delete AFTER DELETE ON users FOR EACH ROW
    EXECUTE FUNCTION debugbundle_schedule_object_deletion('avatar')`
] as const;

export const OBJECT_DELETION_MIGRATION = defineStorageSchemaMigration({
  id: "202611270003_add_durable_object_deletion",
  description: "Record object cleanup and writer deadlines across account and project deletion.",
  statements: OBJECT_DELETION_STATEMENTS
});

export async function objectDeletionSchemaAvailable(db: Queryable): Promise<boolean> {
  const result = await db.query<{ available: boolean }>(
    `SELECT to_regclass('public.object_namespace_leases') IS NOT NULL
      AND to_regclass('public.object_namespace_deletions') IS NOT NULL
      AND to_regclass('public.object_namespace_deletions_due_idx') IS NOT NULL
      AND (SELECT count(*) = 2 FROM pg_trigger
        WHERE tgfoid=to_regprocedure('public.debugbundle_schedule_object_deletion()')
        AND tgenabled='O'
        AND (tgname,tgrelid) IN (
          ('projects_object_namespace_delete',to_regclass('public.projects')),
          ('users_avatar_namespace_delete',to_regclass('public.users'))
        )) AS available`,
    []
  );
  return result.rows[0]?.available === true;
}
