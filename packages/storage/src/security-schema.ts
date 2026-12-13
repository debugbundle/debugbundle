import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

/** Single cohesive migration for Application Security (automatic request detection,
 * authenticated backend decisions, pattern-grouped lifecycle, unified alert-rule
 * delivery, and immutable numeric trend facts for Reports and Smart Improvements). */
export const SECURITY_MIGRATION = defineStorageSchemaMigration({
  id: "202612130001_add_application_security",
  description:
    "Add application security sources, receipts, pattern-grouped findings, unified alert deliveries, and report trend facts.",
  statements: [
    `CREATE TABLE security_sources(
      id uuid PRIMARY KEY,
      project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      service text NOT NULL,
      environment text NOT NULL,
      secret_hash text UNIQUE,
      automatic boolean NOT NULL DEFAULT false,
      enabled boolean NOT NULL DEFAULT true,
      revision integer NOT NULL DEFAULT 1,
      effective_from timestamptz,
      limited_at timestamptz,
      received integer NOT NULL DEFAULT 0,
      unknown_refs integer NOT NULL DEFAULT 0,
      last_received_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT security_automatic_without_secret CHECK (NOT automatic OR secret_hash IS NULL)
    )`,
    `CREATE UNIQUE INDEX security_sources_scope
      ON security_sources(project_id, service, environment)
      WHERE secret_hash IS NOT NULL`,
    `CREATE UNIQUE INDEX security_automatic_scope
      ON security_sources(project_id, service, environment)
      WHERE automatic`,
    `CREATE TABLE security_receipts(
      source_id uuid NOT NULL REFERENCES security_sources(id) ON DELETE CASCADE,
      event_id uuid NOT NULL,
      body_hash text NOT NULL,
      received_at timestamptz NOT NULL,
      occurred_at timestamptz NOT NULL,
      revision integer NOT NULL,
      name text NOT NULL,
      action text NOT NULL,
      key_version integer NOT NULL,
      ref text,
      eligible boolean NOT NULL,
      pending boolean NOT NULL,
      PRIMARY KEY(source_id, event_id)
    )`,
    `CREATE INDEX security_window ON security_receipts(source_id, received_at)`,
    `CREATE INDEX security_pending ON security_receipts(received_at, source_id) WHERE pending`,
    `CREATE INDEX security_expiry ON security_receipts(received_at)`,
    `CREATE TABLE security_request_observations(
      source_id uuid NOT NULL REFERENCES security_sources(id) ON DELETE CASCADE,
      event_id uuid NOT NULL,
      revision integer NOT NULL,
      received_at timestamptz NOT NULL,
      occurred_at timestamptz NOT NULL,
      name text NOT NULL,
      category text NOT NULL,
      PRIMARY KEY(source_id, event_id)
    )`,
    `CREATE INDEX security_request_window ON security_request_observations(source_id, received_at DESC)`,
    `CREATE INDEX security_request_expiry ON security_request_observations(received_at)`,
    `CREATE TABLE security_findings(
      id uuid PRIMARY KEY,
      source_id uuid NOT NULL REFERENCES security_sources(id) ON DELETE CASCADE,
      revision integer NOT NULL,
      name text NOT NULL,
      action text NOT NULL,
      key_version integer NOT NULL,
      group_key text NOT NULL,
      severity text NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
      first_at timestamptz NOT NULL,
      last_at timestamptz NOT NULL,
      window_start timestamptz NOT NULL,
      window_end timestamptz NOT NULL,
      rule jsonb NOT NULL,
      total integer NOT NULL,
      distinct_count integer NOT NULL,
      largest integer NOT NULL,
      reasons text[] NOT NULL,
      trigger_evidence jsonb CONSTRAINT security_trigger_evidence_object CHECK (
        trigger_evidence IS NULL OR (
          jsonb_typeof(trigger_evidence) = 'object'
          AND octet_length(trigger_evidence::text) <= 16384
        )
      ),
      episode_count integer NOT NULL DEFAULT 1,
      status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'snoozed', 'expected')),
      resolved_at timestamptz,
      resolved_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
      snoozed_until timestamptz,
      expected_at timestamptz,
      expected_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
      expected_reasons text[],
      recurred_at timestamptz,
      alert_pending_at timestamptz,
      deployment_id uuid REFERENCES deployments(id) ON DELETE SET NULL,
      UNIQUE(source_id, name, action, key_version, group_key)
    )`,
    `CREATE INDEX security_source_history ON security_findings(source_id, last_at DESC, id)`,
    `CREATE INDEX security_history ON security_findings(last_at DESC, id)`,
    `CREATE INDEX security_alert_pending ON security_findings(alert_pending_at) WHERE alert_pending_at IS NOT NULL`,
    `CREATE TABLE security_alert_deliveries(
      id uuid PRIMARY KEY,
      alert_id uuid NOT NULL REFERENCES alert_rules(id) ON DELETE CASCADE,
      project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      finding_id uuid NOT NULL REFERENCES security_findings(id) ON DELETE CASCADE,
      episode_number integer NOT NULL,
      channel text NOT NULL CHECK (channel IN ('email', 'slack', 'discord', 'webhook')),
      destination_key text NOT NULL,
      delivery_mode text NOT NULL DEFAULT 'immediate' CHECK (delivery_mode IN ('immediate', 'daily')),
      status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'delivered', 'suppressed', 'limited', 'failed')),
      attempts integer NOT NULL DEFAULT 0,
      next_attempt_at timestamptz,
      delivered_at timestamptz,
      last_error text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(finding_id, episode_number, channel, destination_key)
    )`,
    `CREATE INDEX security_alert_deliveries_due ON security_alert_deliveries(next_attempt_at) WHERE next_attempt_at IS NOT NULL`,
    `CREATE INDEX security_alert_deliveries_cooldown ON security_alert_deliveries(alert_id, finding_id, created_at DESC)`,
    `CREATE INDEX security_alert_deliveries_finding ON security_alert_deliveries(finding_id, created_at DESC)`,
    `CREATE TABLE report_security_facts(
      id uuid PRIMARY KEY,
      project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      source_id uuid REFERENCES security_sources(id) ON DELETE SET NULL,
      finding_id uuid REFERENCES security_findings(id) ON DELETE SET NULL,
      service text NOT NULL,
      environment text NOT NULL,
      name text NOT NULL,
      action text NOT NULL,
      severity text NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
      event_type text NOT NULL CHECK (event_type IN ('opened', 'recurred', 'resolved', 'snoozed', 'expected', 'reopened')),
      matched_total integer NOT NULL DEFAULT 0,
      reasons text[] NOT NULL DEFAULT ARRAY[]::text[],
      occurred_at timestamptz NOT NULL,
      recorded_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX report_security_facts_project_occurred ON report_security_facts(project_id, occurred_at DESC)`,
    `ALTER TABLE public.alert_delivery_usage ADD COLUMN IF NOT EXISTS security boolean NOT NULL DEFAULT false`
  ]
});

export async function securitySchemaAvailable(db: Queryable): Promise<boolean> {
  const result = await db.query<{ available: boolean }>(
    `SELECT to_regclass('public.security_sources') IS NOT NULL
      AND to_regclass('public.security_receipts') IS NOT NULL
      AND to_regclass('public.security_request_observations') IS NOT NULL
      AND to_regclass('public.security_findings') IS NOT NULL
      AND to_regclass('public.security_alert_deliveries') IS NOT NULL
      AND to_regclass('public.report_security_facts') IS NOT NULL
      AND to_regclass('public.security_sources_scope') IS NOT NULL
      AND to_regclass('public.security_automatic_scope') IS NOT NULL
      AND to_regclass('public.security_window') IS NOT NULL
      AND to_regclass('public.security_pending') IS NOT NULL
      AND to_regclass('public.security_expiry') IS NOT NULL
      AND to_regclass('public.security_request_window') IS NOT NULL
      AND to_regclass('public.security_request_expiry') IS NOT NULL
      AND to_regclass('public.security_source_history') IS NOT NULL
      AND to_regclass('public.security_history') IS NOT NULL
      AND to_regclass('public.security_alert_pending') IS NOT NULL
      AND to_regclass('public.security_alert_deliveries_due') IS NOT NULL
      AND to_regclass('public.security_alert_deliveries_cooldown') IS NOT NULL
      AND to_regclass('public.security_alert_deliveries_finding') IS NOT NULL
      AND to_regclass('public.report_security_facts_project_occurred') IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = to_regclass('public.security_sources')
          AND conname = 'security_automatic_without_secret'
          AND convalidated
      )
      AND EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = to_regclass('public.security_findings')
          AND conname = 'security_trigger_evidence_object'
          AND convalidated
      )
      AND EXISTS (
        SELECT 1
        FROM pg_attribute a
        JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE a.attrelid = to_regclass('public.alert_delivery_usage')
          AND a.attname = 'security'
          AND NOT a.attisdropped
          AND a.attnotnull
          AND pg_get_expr(d.adbin, d.adrelid) = 'false'
      )
      AND NOT EXISTS (
        SELECT 1 FROM (VALUES
          ('security_sources', 'enabled'),
          ('security_sources', 'automatic'),
          ('security_sources', 'secret_hash'),
          ('security_sources', 'effective_from'),
          ('security_sources', 'limited_at'),
          ('security_findings', 'severity'),
          ('security_findings', 'status'),
          ('security_findings', 'episode_count'),
          ('security_findings', 'snoozed_until'),
          ('security_findings', 'expected_reasons'),
          ('security_findings', 'trigger_evidence'),
          ('security_findings', 'alert_pending_at'),
          ('security_alert_deliveries', 'destination_key'),
          ('security_alert_deliveries', 'delivery_mode'),
          ('report_security_facts', 'event_type'),
          ('alert_delivery_usage', 'security')
        ) required(tbl, col)
        WHERE NOT EXISTS (
          SELECT 1 FROM pg_attribute a
          WHERE a.attrelid = to_regclass('public.' || required.tbl)
            AND a.attname = required.col
            AND NOT a.attisdropped
        )
      ) AS available`,
    []
  );
  return result.rows[0]?.available === true;
}
