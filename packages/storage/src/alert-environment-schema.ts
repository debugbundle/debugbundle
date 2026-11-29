import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const ALERT_ENVIRONMENT_COLUMN = `environments text[] NOT NULL DEFAULT ARRAY[]::text[]
  CONSTRAINT alert_rules_environments_check
  CHECK (cardinality(environments) <= 25 AND array_position(environments, NULL) IS NULL)`;

export const ALERT_ENVIRONMENT_MIGRATION = defineStorageSchemaMigration({
  id: "202611270001_add_alert_rule_environments",
  description: "Persist optional exact environment filters for ordinary alert rules.",
  statements: [`ALTER TABLE alert_rules ADD COLUMN ${ALERT_ENVIRONMENT_COLUMN}`]
});

export async function alertEnvironmentSchemaAvailable(db: Queryable): Promise<boolean> {
  const result = await db.query<{ available: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM pg_attribute
        WHERE attrelid = to_regclass('public.alert_rules') AND attname = 'environments'
        AND atttypid = 'text[]'::regtype AND attnotnull AND atthasdef AND NOT attisdropped)
      AND EXISTS(SELECT 1 FROM pg_constraint
        WHERE conrelid = to_regclass('public.alert_rules')
        AND conname = 'alert_rules_environments_check' AND convalidated) AS available`,
    []
  );
  return result.rows[0]?.available === true;
}
