import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const PROJECT_INVITE_RESEND_MIGRATION = defineStorageSchemaMigration({
  id: "202611270011_add_project_invite_resend",
  description: "Record the last token rotation for each pending project invitation.",
  statements: ["ALTER TABLE project_invites ADD COLUMN last_resent_at timestamptz"]
});

export async function projectInviteResendSchemaAvailable(db: Queryable): Promise<boolean> {
  const result = await db.query<{ available: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM pg_attribute
       WHERE attrelid=to_regclass('public.project_invites') AND attname='last_resent_at'
         AND atttypid='timestamptz'::regtype AND NOT attisdropped) AS available`,
    []
  );
  return result.rows[0]?.available === true;
}
