import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const REQUEST_ROUTE_EVIDENCE_MIGRATION = defineStorageSchemaMigration({
  id: "202611270012_add_request_route_evidence",
  description: "Index bounded privacy-safe evidence for reviewable request route regressions.",
  statements: [
    `CREATE TABLE request_route_evidence (
      project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      event_id uuid NOT NULL,
      service_name text NOT NULL,
      environment text NOT NULL,
      route text NOT NULL CHECK (length(route) <= 160),
      method text NOT NULL,
      kind text NOT NULL CHECK (kind IN ('success', 'not_found')),
      occurred_at timestamptz NOT NULL,
      expires_at timestamptz NOT NULL,
      PRIMARY KEY (project_id,event_id)
    )`,
    `CREATE INDEX request_route_evidence_recent_idx
      ON request_route_evidence(project_id,kind,occurred_at DESC,event_id)`,
    `CREATE INDEX request_route_evidence_scope_idx
      ON request_route_evidence(project_id,service_name,environment,route,method,kind,occurred_at DESC)`,
    `CREATE INDEX request_route_evidence_expiry_idx ON request_route_evidence(expires_at,project_id,event_id)`
  ]
});

export async function requestRouteEvidenceSchemaAvailable(db: Queryable): Promise<boolean> {
  const result = await db.query<{ available: boolean }>(
    `SELECT to_regclass('public.request_route_evidence') IS NOT NULL
         AND to_regclass('public.request_route_evidence_recent_idx') IS NOT NULL
         AND to_regclass('public.request_route_evidence_scope_idx') IS NOT NULL
         AND to_regclass('public.request_route_evidence_expiry_idx') IS NOT NULL AS available`,
    []
  );
  return result.rows[0]?.available === true;
}
