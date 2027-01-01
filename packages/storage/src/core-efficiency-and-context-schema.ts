import {
  sanitizeNullableUnicodeText,
  sanitizeUnicodeText
} from "../../event-normalizer/src/unicode-safety.js";
import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const CORE_EFFICIENCY_AND_CONTEXT_TABLES = ["incident_context_events"] as const;

export const CORE_EFFICIENCY_AND_CONTEXT_STATEMENTS = [
  `CREATE INDEX IF NOT EXISTS incidents_project_last_seen_idx ON incidents (project_id, last_seen_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS incidents_project_status_last_seen_idx ON incidents (project_id, status, last_seen_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS incident_events_event_id_idx ON incident_events (event_id)`,
  `CREATE INDEX IF NOT EXISTS incident_events_sampled_occurred_idx ON incident_events (occurred_at ASC, event_id ASC) WHERE is_sampled = true`,
  `CREATE INDEX IF NOT EXISTS incident_events_incident_class_occurred_idx ON incident_events (incident_id, event_class, occurred_at ASC, event_id ASC)`,
  `CREATE INDEX IF NOT EXISTS worker_jobs_running_job_lease_idx ON worker_jobs (job_name, lease_expires_at) WHERE status = 'running'`,
  `CREATE INDEX IF NOT EXISTS processed_events_processed_at_idx ON processed_events (processed_at)`,
  `CREATE INDEX IF NOT EXISTS organizations_trial_ends_idx ON organizations (trial_ends_at) WHERE billing_state = 'trialing'`,
  `CREATE TABLE IF NOT EXISTS incident_context_events (
    event_id uuid PRIMARY KEY,
    project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    environment text NOT NULL,
    service_name text NOT NULL,
    event_type text NOT NULL,
    trace_id text,
    request_id text,
    object_key text NOT NULL,
    occurred_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS incident_context_events_window_idx ON incident_context_events (project_id, environment, service_name, event_type, occurred_at DESC, event_id DESC)`,
  `CREATE INDEX IF NOT EXISTS incident_context_events_trace_idx ON incident_context_events (project_id, environment, trace_id, occurred_at ASC, event_id ASC) WHERE trace_id IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS incident_context_events_expiry_idx ON incident_context_events (expires_at, event_id)`,
  `ALTER TABLE agent_webhooks ADD COLUMN IF NOT EXISTS signing_secret_ciphertext text`,
  `ALTER TABLE alert_rules ADD COLUMN IF NOT EXISTS signing_secret_ciphertext text`,
  `ALTER TABLE github_device_authorizations ADD COLUMN IF NOT EXISTS device_code_hash text`,
  `ALTER TABLE incidents ADD COLUMN IF NOT EXISTS last_resolved_deploy_version text`,
  `ALTER TABLE incidents ADD COLUMN IF NOT EXISTS regression_count_24h integer NOT NULL DEFAULT 0`,
  `ALTER TABLE incidents ADD COLUMN IF NOT EXISTS last_regression_at timestamptz`
] as const;

export const CORE_EFFICIENCY_AND_CONTEXT_MIGRATION = defineStorageSchemaMigration({
  id: "202612250001_add_core_indexes_context_events_and_secret_columns",
  description:
    "Add core query indexes, TTL-indexed incident_context_events for logs/probes/trace correlation, expand columns for encrypted webhook/alert signing secrets, and regression/flapping tracking.",
  statements: [...CORE_EFFICIENCY_AND_CONTEXT_STATEMENTS]
});

export async function coreEfficiencyAndContextSchemaAvailable(db: Queryable): Promise<boolean> {
  const { rows } = await db.query<{ ready: boolean }>(
    `SELECT to_regclass('public.incident_context_events') IS NOT NULL
      AND to_regclass('public.incidents_project_last_seen_idx') IS NOT NULL
      AND to_regclass('public.incidents_project_status_last_seen_idx') IS NOT NULL
      AND to_regclass('public.incident_events_event_id_idx') IS NOT NULL
      AND to_regclass('public.incident_events_sampled_occurred_idx') IS NOT NULL
      AND to_regclass('public.incident_events_incident_class_occurred_idx') IS NOT NULL
      AND to_regclass('public.worker_jobs_running_job_lease_idx') IS NOT NULL
      AND to_regclass('public.processed_events_processed_at_idx') IS NOT NULL
      AND to_regclass('public.organizations_trial_ends_idx') IS NOT NULL
      AND to_regclass('public.incident_context_events_window_idx') IS NOT NULL
      AND to_regclass('public.incident_context_events_trace_idx') IS NOT NULL
      AND to_regclass('public.incident_context_events_expiry_idx') IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'agent_webhooks'
          AND column_name = 'signing_secret_ciphertext'
      )
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'alert_rules'
          AND column_name = 'signing_secret_ciphertext'
      )
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'incidents'
          AND column_name = 'last_resolved_deploy_version'
      ) AS ready`,
    []
  );
  return rows[0]?.ready === true;
}

export interface IncidentContextEventRecord {
  event_id: string;
  event_type: string;
  service_name: string;
  object_key: string;
  occurred_at: string;
  trace_id: string | null;
}

export interface IncidentContextEventStore {
  record(input: {
    event_id: string;
    project_id: string;
    environment: string;
    service_name: string;
    event_type: string;
    trace_id?: string | null;
    request_id?: string | null;
    object_key: string;
    occurred_at: string;
    ttl_days?: number;
  }): Promise<void>;
  listForServiceWindow(input: {
    project_id: string;
    environment: string;
    service_name: string;
    event_type: string;
    window_start: string;
    window_end: string;
    limit?: number;
  }): Promise<IncidentContextEventRecord[]>;
  listForTrace(input: {
    project_id: string;
    environment: string;
    trace_id: string;
    limit?: number;
  }): Promise<IncidentContextEventRecord[]>;
  pruneExpired(input: { now: string; limit: number }): Promise<number>;
}

const DEFAULT_CONTEXT_EVENT_TTL_DAYS = 14;

export function createIncidentContextEventStore(db: Queryable): IncidentContextEventStore {
  return {
    async record(input): Promise<void> {
      const ttlDays = Math.max(
        1,
        Math.min(90, Math.trunc(input.ttl_days ?? DEFAULT_CONTEXT_EVENT_TTL_DAYS))
      );
      const occurredMs = Date.parse(input.occurred_at);
      const baseMs = Number.isFinite(occurredMs) ? occurredMs : Date.now();
      const expiresAt = new Date(baseMs + ttlDays * 86_400_000).toISOString();
      await db.query(
        `
          INSERT INTO incident_context_events (
            event_id,
            project_id,
            environment,
            service_name,
            event_type,
            trace_id,
            request_id,
            object_key,
            occurred_at,
            expires_at
          )
          VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9::timestamptz, $10::timestamptz)
          ON CONFLICT (event_id) DO NOTHING
        `,
        [
          input.event_id,
          input.project_id,
          sanitizeUnicodeText(input.environment),
          sanitizeUnicodeText(input.service_name),
          sanitizeUnicodeText(input.event_type),
          sanitizeNullableUnicodeText(input.trace_id),
          sanitizeNullableUnicodeText(input.request_id),
          sanitizeUnicodeText(input.object_key),
          input.occurred_at,
          expiresAt
        ]
      );
    },

    async listForServiceWindow(input): Promise<IncidentContextEventRecord[]> {
      const limit = Math.max(1, Math.min(100, Math.trunc(input.limit ?? 50)));
      const result = await db.query<IncidentContextEventRecord & Record<string, unknown>>(
        `
          SELECT
            event_id::text AS event_id,
            event_type,
            service_name,
            object_key,
            occurred_at::text AS occurred_at,
            trace_id
          FROM incident_context_events
          WHERE project_id = $1::uuid
            AND environment = $2
            AND service_name = ANY(debugbundle_service_input_names($1::uuid, $3))
            AND event_type = $4
            AND occurred_at >= $5::timestamptz
            AND occurred_at <= $6::timestamptz
          ORDER BY occurred_at ASC, event_id ASC
          LIMIT $7
        `,
        [
          input.project_id,
          input.environment,
          input.service_name,
          input.event_type,
          input.window_start,
          input.window_end,
          limit
        ]
      );
      return result.rows;
    },

    async listForTrace(input): Promise<IncidentContextEventRecord[]> {
      const limit = Math.max(1, Math.min(100, Math.trunc(input.limit ?? 40)));
      const result = await db.query<IncidentContextEventRecord & Record<string, unknown>>(
        `
          SELECT
            event_id::text AS event_id,
            event_type,
            service_name,
            object_key,
            occurred_at::text AS occurred_at,
            trace_id
          FROM incident_context_events
          WHERE project_id = $1::uuid
            AND environment = $2
            AND trace_id = $3
          ORDER BY occurred_at ASC, event_id ASC
          LIMIT $4
        `,
        [input.project_id, input.environment, input.trace_id, limit]
      );
      return result.rows;
    },

    async pruneExpired(input): Promise<number> {
      const limit = Math.max(1, Math.min(2000, Math.trunc(input.limit)));
      const result = await db.query<{ event_id: string }>(
        `
          DELETE FROM incident_context_events
          WHERE event_id IN (
            SELECT event_id
            FROM incident_context_events
            WHERE expires_at <= $1::timestamptz
            ORDER BY expires_at ASC, event_id ASC
            LIMIT $2
          )
          RETURNING event_id::text AS event_id
        `,
        [input.now, limit]
      );
      return result.rows.length;
    }
  };
}
