import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const AVAILABILITY_SEVERITY_COLUMN = `incident_severity text NOT NULL DEFAULT 'high'
  CONSTRAINT availability_checks_incident_severity_check
  CHECK (incident_severity IN ('medium', 'high', 'critical'))`;

export const AVAILABILITY_SEVERITY_MIGRATION = defineStorageSchemaMigration({
  id: "202611270002_add_availability_incident_severity",
  description: "Store availability incident severity with high for existing checks.",
  statements: [`ALTER TABLE availability_checks ADD COLUMN ${AVAILABILITY_SEVERITY_COLUMN}`]
});

export async function availabilitySeveritySchemaAvailable(db: Queryable): Promise<boolean> {
  const result = await db.query<{ available: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM pg_attribute
        WHERE attrelid = to_regclass('public.availability_checks') AND attname = 'incident_severity'
        AND atttypid = 'text'::regtype AND attnotnull AND atthasdef AND NOT attisdropped)
      AND EXISTS(SELECT 1 FROM pg_constraint
        WHERE conrelid = to_regclass('public.availability_checks')
        AND conname = 'availability_checks_incident_severity_check' AND convalidated) AS available`,
    []
  );
  return result.rows[0]?.available === true;
}
