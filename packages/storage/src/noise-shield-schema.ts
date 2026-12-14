import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const NOISE_SHIELD_TABLES = [
  "noise_shield_threshold_events",
  "noise_shield_daily_stats"
] as const;

export const NOISE_SHIELD_MIGRATION = defineStorageSchemaMigration({
  id: "202612140001_add_noise_shield_and_session_thresholds",
  description:
    "Add capture policy Noise Shield configuration, distinct-session threshold counting, Noise Shield daily stats, and alert email volume index.",
  statements: [
    `ALTER TABLE capture_policies ADD COLUMN IF NOT EXISTS noise_shield jsonb CHECK (noise_shield IS NULL OR jsonb_typeof(noise_shield) = 'object')`,
    `ALTER TABLE capture_rules ADD COLUMN IF NOT EXISTS threshold_count_mode text CHECK (threshold_count_mode IS NULL OR threshold_count_mode IN ('events', 'distinct_sessions'))`,
    `ALTER TABLE capture_rule_threshold_events ADD COLUMN IF NOT EXISTS session_key text`,
    `CREATE TABLE IF NOT EXISTS noise_shield_threshold_events (
      event_id uuid PRIMARY KEY,
      project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      shield_key text NOT NULL,
      service_name text NOT NULL,
      environment text NOT NULL,
      bucket_key text NOT NULL,
      session_key text,
      resource_route text,
      occurred_at timestamptz NOT NULL,
      received_at timestamptz NOT NULL,
      expires_at timestamptz NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS noise_shield_threshold_events_bucket_idx ON noise_shield_threshold_events (project_id, shield_key, service_name, environment, bucket_key, received_at)`,
    `CREATE INDEX IF NOT EXISTS noise_shield_threshold_events_expiry_idx ON noise_shield_threshold_events (expires_at, event_id)`,
    `CREATE TABLE IF NOT EXISTS noise_shield_daily_stats (
      project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      bucket_date date NOT NULL,
      shield_key text NOT NULL,
      outcome text NOT NULL CHECK (outcome IN ('dropped', 'demoted', 'thresholded')),
      event_count integer NOT NULL DEFAULT 0 CHECK (event_count >= 0),
      last_sample_title text,
      last_matched_at timestamptz NOT NULL,
      PRIMARY KEY (project_id, bucket_date, shield_key, outcome)
    )`,
    `CREATE INDEX IF NOT EXISTS noise_shield_daily_stats_date_idx ON noise_shield_daily_stats (bucket_date)`,
    `CREATE INDEX IF NOT EXISTS alert_email_digests_project_recipient_delivered_idx ON alert_email_digests (project_id, recipient, delivered_at DESC) WHERE status = 'delivered'`
  ]
});

export async function noiseShieldSchemaAvailable(db: Queryable): Promise<boolean> {
  const { rows } = await db.query<{ ready: boolean }>(
    `SELECT to_regclass('public.noise_shield_threshold_events') IS NOT NULL
      AND to_regclass('public.noise_shield_daily_stats') IS NOT NULL
      AND to_regclass('public.noise_shield_threshold_events_bucket_idx') IS NOT NULL
      AND to_regclass('public.noise_shield_threshold_events_expiry_idx') IS NOT NULL
      AND to_regclass('public.noise_shield_daily_stats_date_idx') IS NOT NULL
      AND to_regclass('public.alert_email_digests_project_recipient_delivered_idx') IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'capture_policies'
          AND column_name = 'noise_shield' AND data_type = 'jsonb' AND is_nullable = 'YES'
      )
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'capture_rules'
          AND column_name = 'threshold_count_mode' AND data_type = 'text' AND is_nullable = 'YES'
      )
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'capture_rule_threshold_events'
          AND column_name = 'session_key' AND data_type = 'text' AND is_nullable = 'YES'
      )
      AND (SELECT count(*) FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'noise_shield_threshold_events'
             AND is_nullable = 'NO' AND (column_name, data_type) IN (
               ('event_id', 'uuid'),
               ('project_id', 'uuid'),
               ('shield_key', 'text'),
               ('service_name', 'text'),
               ('environment', 'text'),
               ('bucket_key', 'text'),
               ('occurred_at', 'timestamp with time zone'),
               ('received_at', 'timestamp with time zone'),
               ('expires_at', 'timestamp with time zone')
             )) = 9
      AND (SELECT count(*) FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'noise_shield_daily_stats'
             AND is_nullable = 'NO' AND (column_name, data_type) IN (
               ('project_id', 'uuid'),
               ('bucket_date', 'date'),
               ('shield_key', 'text'),
               ('outcome', 'text'),
               ('event_count', 'integer'),
               ('last_matched_at', 'timestamp with time zone')
             )) = 6 AS ready`,
    []
  );
  return rows[0]?.ready === true;
}
