import { OBJECT_DELETION_MIGRATION } from "../../../packages/storage/src/object-deletion-schema.js";
import { PROBE_ACTIVATION_USAGE_MIGRATION } from "../../../packages/storage/src/probe-activation-usage-schema.js";
import { WEBHOOK_DELIVERY_USAGE_MIGRATION } from "../../../packages/storage/src/webhook-delivery-usage-schema.js";
import { BUNDLE_REQUEST_USAGE_MIGRATION } from "../../../packages/storage/src/bundle-request-usage-schema.js";
import { ALERT_DELIVERY_USAGE_MIGRATION } from "../../../packages/storage/src/alert-delivery-usage-schema.js";
import { RAW_INGESTION_ADMISSION_MIGRATION } from "../../../packages/storage/src/raw-ingestion-admission-schema.js";
import { ANALYTICS_INGESTION_ADMISSION_MIGRATION } from "../../../packages/storage/src/analytics-ingestion-admission-schema.js";
import { AVAILABILITY_MAINTENANCE_MIGRATION } from "../../../packages/storage/src/availability-maintenance-schema.js";
import { PROJECT_INVITE_RESEND_MIGRATION } from "../../../packages/storage/src/project-invite-resend-schema.js";
import { SECURITY_MIGRATION } from "../../../packages/storage/src/security-schema.js";
import { NOISE_SHIELD_MIGRATION } from "../../../packages/storage/src/noise-shield-schema.js";
import { PROJECT_ICON_MIGRATION } from "../../../packages/storage/src/project-icon-schema.js";
import { CORE_EFFICIENCY_AND_CONTEXT_MIGRATION } from "../../../packages/storage/src/core-efficiency-and-context-schema.js";
import { CUSTOM_MCP_OAUTH_MIGRATION } from "../../../packages/storage/src/custom-mcp-oauth-schema.js";
import { CUSTOM_MCP_OAUTH_UNIFY_MIGRATION } from "../../../packages/storage/src/custom-mcp-oauth-unify-schema.js";
import { INGESTION_ANALYTICS_RETENTION_MIGRATION } from "../../../packages/storage/src/ingestion-analytics-retention-schema.js";
import { INCIDENT_TRENDS_MIGRATION } from "../../../packages/storage/src/incident-trends-schema.js";
import { REQUEST_ROUTE_EVIDENCE_MIGRATION } from "../../../packages/storage/src/request-route-evidence-schema.js";
import { AVAILABILITY_SEVERITY_MIGRATION } from "../../../packages/storage/src/availability-severity-schema.js";
import { ALERT_ENVIRONMENT_MIGRATION } from "../../../packages/storage/src/alert-environment-schema.js";
import { OFFER_PROGRAMME_MIGRATION } from "../../../packages/storage/src/offer-programme-schema.js";
import { OFFER_PUBLICATION_MIGRATION } from "../../../packages/storage/src/offer-publication-migration.js";
import { PAYOUT_PREFERENCE_MIGRATION } from "../../../packages/storage/src/payout-preference-schema.js";
import {
  PAYOUT_SYSTEM_MIGRATION,
  payoutSystemSchemaAvailable
} from "../../../packages/storage/src/payout-system-schema.js";
import { CREATOR_EMAIL_MIGRATION } from "../../../packages/storage/src/creator-email-schema.js";
import { REFERRAL_VISIT_MIGRATION } from "../../../packages/storage/src/referral-visit-schema.js";
import { CAPTURE_RULE_THRESHOLD_MIGRATION } from "../../../packages/storage/src/capture-rule-threshold-schema.js";
import { describe, expect, it, vi } from "vitest";

import {
  REQUIRED_API_TABLES,
  REQUIRED_WORKER_TABLES
} from "../../../packages/storage/src/migrations.js";
import {
  assertStorageSchemaMigrationsApplied,
  migrateStorageSchema,
  seedStorageMigrationLedgerForCurrentSchema,
  STORAGE_SCHEMA_MIGRATIONS
} from "../../../packages/storage/src/schema-migrations.js";
import { LEGACY_PLAN_CLEANUP_TASKS_MIGRATION_CHECKSUM } from "../../../packages/storage/src/schema-migration-compatibility.js";
import type { Queryable } from "../../../packages/storage/src/migrations.js";

const ALL_REQUIRED_TABLES = Array.from(
  new Set([...REQUIRED_API_TABLES, ...REQUIRED_WORKER_TABLES])
);

describe("storage schema migrations", () => {
  it("requires the Business billing foundation without rewriting installed history", () => {
    const migration = STORAGE_SCHEMA_MIGRATIONS.find(
      (entry) => entry.id === "202611070001_add_business_billing_foundation"
    );
    expect(migration).toBeDefined();
    const sql = migration!.statements.join("\n");
    expect(sql).toContain("billing_interval");
    expect(sql).toContain("billing_allowance_anchor_at");
    expect(sql).toContain("'solo','team','business'");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION debugbundle_rule_actor_allowed");
    expect(sql).not.toMatch(/DELETE FROM|TRUNCATE|DROP TABLE|UPDATE organizations/);
  });
  it("requires public flow tables and bounded hashed continuity before runtime use", () => {
    const migration = STORAGE_SCHEMA_MIGRATIONS.find(
      (entry) => entry.id === "202610030001_add_public_analytics_flows"
    );
    expect(migration).toBeDefined();
    const sql = migration!.statements.join("\n");
    expect(sql).toContain("context_hash text NOT NULL UNIQUE");
    expect(sql).toContain("token_hash text NOT NULL UNIQUE");
    expect(sql).toContain("ON DELETE CASCADE");
    expect(sql).toContain("interval '24 hours'");
    for (const table of ["definitions", "runs", "handoffs", "rollups"]) {
      expect(REQUIRED_API_TABLES).toContain(`analytics_flow_${table}`);
      expect(REQUIRED_WORKER_TABLES).toContain(`analytics_flow_${table}`);
    }
  });
  it("adds isolated agent credentials through an ordered, additive migration and requires the table at startup", () => {
    const migration = STORAGE_SCHEMA_MIGRATIONS.find(
      (entry) => entry.id === "202609200001_add_project_scoped_agent_tokens"
    );
    expect(migration).toBeDefined();
    expect(migration?.statements.join("\n")).toContain("CREATE TABLE IF NOT EXISTS agent_tokens");
    expect(migration?.statements.join("\n")).toContain("token_hash text NOT NULL UNIQUE");
    expect(migration?.statements.join("\n")).toContain("expires_at > created_at");
    expect(migration?.statements.join("\n")).not.toMatch(
      /DROP TABLE|ALTER TABLE member_tokens|UPDATE member_tokens/
    );
    expect(REQUIRED_API_TABLES).toContain("agent_tokens");
  });
  it("adds nullable resource route metadata without rewriting incident history", () => {
    const migration = STORAGE_SCHEMA_MIGRATIONS.find(
      (entry) => entry.id === "202609160001_add_browser_resource_routes"
    );
    expect(migration?.statements.join("\n")).toContain(
      "ADD COLUMN IF NOT EXISTS resource_route text"
    );
    expect(migration?.statements.join("\n")).not.toMatch(/UPDATE incidents|DELETE|DROP /);
  });
  it("should replace the provisional saved-funnel default with tier capacity", (): void => {
    const migration = STORAGE_SCHEMA_MIGRATIONS.find(
      (entry) => entry.id === "202607130001_expand_default_saved_funnel_capacity"
    );

    expect(migration).toBeDefined();
    expect(migration?.statements.join("\n")).toContain(
      "ALTER COLUMN max_saved_funnels SET DEFAULT 10"
    );
    expect(migration?.statements.join("\n")).toContain("WHEN 'team' THEN 50");
    expect(migration?.statements.join("\n")).toContain("WHEN 'solo' THEN 10");
    expect(migration?.statements.join("\n")).toContain("settings.max_saved_funnels = 3");
  });

  it("should expand existing Free projects to the preview funnel capacity", (): void => {
    const migration = STORAGE_SCHEMA_MIGRATIONS.find(
      (entry) => entry.id === "202607140001_enable_free_analytics_preview"
    );

    expect(migration).toBeDefined();
    expect(migration?.statements.join("\n")).toContain("organizations.plan = 'free'");
    expect(migration?.statements.join("\n")).toContain("max_saved_funnels = 1");
    expect(migration?.statements.join("\n")).toContain("settings.max_saved_funnels = 0");
  });

  it("should expand default custom-dimension capacity by tier", (): void => {
    const migration = STORAGE_SCHEMA_MIGRATIONS.find(
      (entry) => entry.id === "202607140002_expand_custom_dimension_capacity"
    );

    expect(migration).toBeDefined();
    expect(migration?.statements.join("\n")).toContain(
      "ALTER COLUMN max_custom_dimensions SET DEFAULT 3"
    );
    expect(migration?.statements.join("\n")).toContain("WHEN 'team' THEN 8");
    expect(migration?.statements.join("\n")).toContain("WHEN 'solo' THEN 3");
    expect(migration?.statements.join("\n")).toContain("ELSE 1");
    expect(migration?.statements.join("\n")).toContain("settings.max_custom_dimensions = 0");
  });

  it("should add bounded hourly analytics retention with tier defaults", (): void => {
    const migration = STORAGE_SCHEMA_MIGRATIONS.find(
      (entry) => entry.id === "202607160002_add_analytics_hourly_retention"
    );

    expect(migration).toBeDefined();
    expect(migration?.statements.join("\n")).toContain("hourly_retention_days");
    expect(migration?.statements.join("\n")).toContain("WHEN 'team' THEN 90");
    expect(migration?.statements.join("\n")).toContain("WHEN 'solo' THEN 30");
    expect(migration?.statements.join("\n")).toContain("ELSE 7");
  });

  it("should apply pending migrations once and persist checksums", async (): Promise<void> => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValue({ rows: [] });

    const result = await migrateStorageSchema({ query } as Queryable);

    expect(result.applied).toEqual(STORAGE_SCHEMA_MIGRATIONS.map((migration) => migration.id));
    expect(query).toHaveBeenCalledWith("BEGIN", []);
    expect(query).toHaveBeenCalledWith("COMMIT", []);
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining(
        "ALTER TABLE organizations ADD COLUMN IF NOT EXISTS suspended_at timestamptz"
      )
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS slack_destinations")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining(
        "ALTER TABLE github_dispatch_deliveries ADD COLUMN IF NOT EXISTS rule_name text"
      )
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS plan_cleanup_tasks")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS project_usage_counters")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS account_analytics_accounts")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS account_payment_retention_records")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS ingestion_rejection_diagnostic_periods")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("UPDATE project_invites")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS availability_checks")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS availability_check_daily_rollups")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("ALTER TABLE projects ADD COLUMN IF NOT EXISTS color_tag text")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining(
        "ALTER TABLE alert_rules ADD COLUMN IF NOT EXISTS severity_lifecycle_scope text"
      )
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS project_analytics_settings")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS analytics_rollup_uniques")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS analytics_bundle_generations")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("ADD COLUMN IF NOT EXISTS analytics_journey_samples")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("ADD COLUMN IF NOT EXISTS has_artifact")
    );
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("ADD COLUMN IF NOT EXISTS correlation_session_hash")
    );
  });

  it("should skip already-applied migrations with matching checksums", async (): Promise<void> => {
    const appliedRows = STORAGE_SCHEMA_MIGRATIONS.map((migration) => ({
      id: migration.id,
      checksum: migration.checksum
    }));
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: appliedRows })
      .mockResolvedValue({ rows: [] });

    const result = await migrateStorageSchema({ query } as Queryable);

    expect(result.applied).toEqual([]);
    expect(result.already_applied).toEqual(
      STORAGE_SCHEMA_MIGRATIONS.map((migration) => migration.id)
    );
    expect(query.mock.calls.map((call) => String(call[0]))).not.toContain(
      "ALTER TABLE organizations ADD COLUMN IF NOT EXISTS suspended_at timestamptz"
    );
  });

  it("should fail closed when an applied migration checksum changes", async (): Promise<void> => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ id: STORAGE_SCHEMA_MIGRATIONS[0]?.id, checksum: "wrong" }]
      });

    await expect(migrateStorageSchema({ query } as Queryable)).rejects.toThrow(
      "storage_migration_checksum_mismatch"
    );
    expect(query).toHaveBeenCalledWith("ROLLBACK", []);
  });

  it("should repair the known compatible legacy checksum for plan cleanup tasks", async (): Promise<void> => {
    const migration = STORAGE_SCHEMA_MIGRATIONS.find(
      (entry) => entry.id === "202606050002_add_durable_plan_cleanup_tasks"
    );
    expect(migration).toBeDefined();

    const query = vi.fn(
      async (sql: string): Promise<{ rows: Record<string, unknown>[]; rowCount?: number }> => {
        const sqlText = String(sql);

        if (sqlText.includes("SELECT id, checksum")) {
          return {
            rows: STORAGE_SCHEMA_MIGRATIONS.map((entry) => ({
              id: entry.id,
              checksum:
                entry.id === migration?.id
                  ? LEGACY_PLAN_CLEANUP_TASKS_MIGRATION_CHECKSUM
                  : entry.checksum
            }))
          };
        }

        if (
          sqlText.includes("FROM information_schema.columns") &&
          sqlText.includes("table_name = 'plan_cleanup_tasks'")
        ) {
          return {
            rows: [
              { column_name: "id", is_nullable: "NO", column_default: null },
              { column_name: "organization_id", is_nullable: "NO", column_default: null },
              { column_name: "project_id", is_nullable: "NO", column_default: null },
              { column_name: "cleanup_type", is_nullable: "NO", column_default: null },
              { column_name: "attempt_count", is_nullable: "NO", column_default: "0" },
              { column_name: "last_error", is_nullable: "YES", column_default: null },
              { column_name: "next_attempt_at", is_nullable: "NO", column_default: "now()" },
              { column_name: "completed_at", is_nullable: "YES", column_default: null },
              { column_name: "created_at", is_nullable: "NO", column_default: "now()" },
              { column_name: "updated_at", is_nullable: "NO", column_default: "now()" }
            ]
          };
        }

        if (sqlText.includes("FROM pg_indexes")) {
          return {
            rows: [
              {
                index_name: "plan_cleanup_tasks_pending_idx",
                index_definition:
                  "CREATE INDEX plan_cleanup_tasks_pending_idx ON public.plan_cleanup_tasks USING btree (completed_at, next_attempt_at, created_at)"
              },
              {
                index_name: "plan_cleanup_tasks_project_id_cleanup_type_key",
                index_definition:
                  "CREATE UNIQUE INDEX plan_cleanup_tasks_project_id_cleanup_type_key ON public.plan_cleanup_tasks USING btree (project_id, cleanup_type)"
              }
            ]
          };
        }

        return { rows: [] };
      }
    );

    const result = await migrateStorageSchema({ query } as Queryable);

    expect(result.applied).toEqual([]);
    expect(result.already_applied).toEqual(STORAGE_SCHEMA_MIGRATIONS.map((entry) => entry.id));
    expect(query.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining("UPDATE storage_migration_ledger")
    );
  });

  it("should assert all required migrations are applied before runtimes start", async (): Promise<void> => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ relation_name: "storage_migration_ledger" }] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(assertStorageSchemaMigrationsApplied({ query } as Queryable)).rejects.toThrow(
      "storage_schema_missing_migrations"
    );
  });

  it("should fail closed when the migration ledger is missing or has a checksum mismatch", async (): Promise<void> => {
    const missingLedgerQuery = vi.fn().mockResolvedValueOnce({ rows: [{ relation_name: null }] });
    const checksumMismatchQuery = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ relation_name: "storage_migration_ledger" }] })
      .mockResolvedValueOnce({
        rows: [{ id: STORAGE_SCHEMA_MIGRATIONS[0]?.id, checksum: "wrong" }]
      });

    await expect(
      assertStorageSchemaMigrationsApplied({ query: missingLedgerQuery } as Queryable)
    ).rejects.toThrow("storage_schema_missing_migrations");
    await expect(
      assertStorageSchemaMigrationsApplied({ query: checksumMismatchQuery } as Queryable)
    ).rejects.toThrow("storage_migration_checksum_mismatch");
  });

  it("seeds installed bootstrap history and applies the additive offer migration", async (): Promise<void> => {
    const currentSchemaColumns = [
      { table_name: "projects", column_name: "capture_rules_require_server" },
      { table_name: "capture_rules", column_name: "scope_origin_ids" },
      { table_name: "capture_rules", column_name: "filter_project_id" },
      { table_name: "probe_activations", column_name: "trigger_token_hash" },
      { table_name: "probe_activations", column_name: "scope_origin_ids" },
      { table_name: "probe_activations", column_name: "service_definition_id" },
      { table_name: "service_input_aliases", column_name: "service_definition_id" },
      { table_name: "service_project_aliases", column_name: "service_definition_id" },
      { table_name: "service_project_aliases", column_name: "is_current" },
      { table_name: "project_legacy_bindings", column_name: "scope_origin_ids" },
      { table_name: "project_merge_operations", column_name: "committed_at" },
      { table_name: "project_tokens", column_name: "scope_origin_ids" },
      { table_name: "agent_tokens", column_name: "scope_origin_ids" },
      { table_name: "services", column_name: "service_definition_id" },
      { table_name: "service_definitions", column_name: "origin_project_id" },
      { table_name: "service_definitions", column_name: "repository_default_project_id" },
      { table_name: "capture_policies", column_name: "capture_diagnostic_context" },
      { table_name: "evidence_context_events", column_name: "received_at" },
      { table_name: "evidence_context_events", column_name: "is_retained" },
      { table_name: "evidence_ingestion_receipts", column_name: "payload_hash" },
      { table_name: "billing_subscription_operations", column_name: "parameters" },
      { table_name: "billing_checkout_attempts", column_name: "parameters" },
      { table_name: "incident_events", column_name: "resource_route" },
      { table_name: "alert_deliveries", column_name: "coalescing_key" },
      { table_name: "alert_deliveries", column_name: "evaluation_job_id" },
      { table_name: "alert_rules", column_name: "webhook_payload_version" },
      { table_name: "worker_jobs", column_name: "depends_on" },
      { table_name: "worker_jobs", column_name: "operator_retries" },
      { table_name: "worker_jobs", column_name: "lease_token" },
      { table_name: "agent_webhooks", column_name: "created_by_user_id" },
      { table_name: "alert_rules", column_name: "created_by_user_id" },
      { table_name: "alert_rules", column_name: "cooldown_seconds" },
      { table_name: "alert_rules", column_name: "severity_lifecycle_scope" },
      { table_name: "capture_policies", column_name: "immediate_client_error_statuses" },
      { table_name: "capture_policies", column_name: "immediate_client_error_path_rules" },
      { table_name: "github_dispatch_rules", column_name: "created_by_user_id" },
      { table_name: "github_dispatch_deliveries", column_name: "rule_name" },
      { table_name: "github_dispatch_deliveries", column_name: "target_fingerprint" },
      { table_name: "incidents", column_name: "bundle_source_occurred_at" },
      { table_name: "incidents", column_name: "bundle_trigger" },
      { table_name: "organization_members", column_name: "suspended_at" },
      { table_name: "organizations", column_name: "suspended_at" },
      { table_name: "organizations", column_name: "trial_plan" },
      { table_name: "account_analytics_accounts", column_name: "metrics_collection_started_at" },
      { table_name: "account_payment_retention_records", column_name: "provider" },
      { table_name: "analytics_bundle_generations", column_name: "input_fingerprint" },
      { table_name: "analytics_journey_samples", column_name: "correlation_session_hash" },
      { table_name: "analytics_journey_samples", column_name: "has_artifact" },
      { table_name: "analytics_usage_counters", column_name: "analytics_events" },
      { table_name: "analytics_usage_counters", column_name: "analytics_journey_samples" },
      { table_name: "plan_cleanup_tasks", column_name: "cleanup_type" },
      { table_name: "project_analytics_settings", column_name: "enabled" },
      { table_name: "project_analytics_settings", column_name: "hourly_retention_days" },
      { table_name: "project_usage_counters", column_name: "updated_at" },
      { table_name: "project_tokens", column_name: "allowed_origins" },
      { table_name: "projects", column_name: "color_tag" },
      { table_name: "projects", column_name: "improvement_bundle_sensitivity" },
      { table_name: "sessions", column_name: "auth_method" },
      { table_name: "trial_lifecycle_events", column_name: "dedupe_key" },
      { table_name: "users", column_name: "avatar_source" }
    ];
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: ALL_REQUIRED_TABLES.map((table_name) => ({ table_name }))
      })
      .mockResolvedValueOnce({
        rows: currentSchemaColumns
      })
      .mockResolvedValueOnce({ rows: [{ definition: "CHECK includes billing_lifecycle" }] })
      .mockResolvedValueOnce({
        rows: [{ definition: "CHECK includes plan_schedule and plan_cancel" }]
      })
      .mockResolvedValueOnce({ rows: [{ project_service_schema_available: true }] })
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      // The current bootstrap also contains the validated referral and report structures.
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      // Current bootstrap includes the immutable customer invoice-benefit marker.
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      // Current bootstrap includes numeric observed health recoveries.
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      // Current bootstrap includes bounded report collection progress.
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      // Current bootstrap includes the email receipt guards and required column.
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      // Current bootstrap validates Business in the existing trial-plan constraint.
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      // Self-hosted inherited grants retain the explicit authority switch.
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      // Numeric history enforces the trial deadline before lifecycle cleanup.
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      // Current bootstrap includes allowlisted model diagnostics outside receipts.
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      // Additive identity/PDF projection, factual mode and weekly review guards.
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      // Current bootstrap freezes review planning versions and bounded context.
      .mockResolvedValueOnce({ rows: [{ available: true }] })
      .mockResolvedValue({ rows: [] });

    const result = await migrateStorageSchema({ query } as Queryable);
    // Bootstrap remains the installed baseline. These additions must run as
    // ordered forward migrations even when older history is seeded.
    expect(result.applied).toEqual([
      OFFER_PROGRAMME_MIGRATION.id,
      PAYOUT_PREFERENCE_MIGRATION.id,
      CREATOR_EMAIL_MIGRATION.id,
      OFFER_PUBLICATION_MIGRATION.id,
      REFERRAL_VISIT_MIGRATION.id,
      CAPTURE_RULE_THRESHOLD_MIGRATION.id,
      ALERT_ENVIRONMENT_MIGRATION.id,
      AVAILABILITY_SEVERITY_MIGRATION.id,
      OBJECT_DELETION_MIGRATION.id,
      PROBE_ACTIVATION_USAGE_MIGRATION.id,
      WEBHOOK_DELIVERY_USAGE_MIGRATION.id,
      BUNDLE_REQUEST_USAGE_MIGRATION.id,
      ALERT_DELIVERY_USAGE_MIGRATION.id,
      RAW_INGESTION_ADMISSION_MIGRATION.id,
      ANALYTICS_INGESTION_ADMISSION_MIGRATION.id,
      AVAILABILITY_MAINTENANCE_MIGRATION.id,
      PROJECT_INVITE_RESEND_MIGRATION.id,
      REQUEST_ROUTE_EVIDENCE_MIGRATION.id,
      INCIDENT_TRENDS_MIGRATION.id,
      SECURITY_MIGRATION.id,
      NOISE_SHIELD_MIGRATION.id,
      PROJECT_ICON_MIGRATION.id,
      CORE_EFFICIENCY_AND_CONTEXT_MIGRATION.id,
      CUSTOM_MCP_OAUTH_MIGRATION.id,
      INGESTION_ANALYTICS_RETENTION_MIGRATION.id,
      CUSTOM_MCP_OAUTH_UNIFY_MIGRATION.id,
      PAYOUT_SYSTEM_MIGRATION.id
    ]);
    expect(result.already_applied).toEqual(
      STORAGE_SCHEMA_MIGRATIONS.filter(
        (migration) =>
          ![
            OFFER_PROGRAMME_MIGRATION.id,
            PAYOUT_PREFERENCE_MIGRATION.id,
            CREATOR_EMAIL_MIGRATION.id,
            OFFER_PUBLICATION_MIGRATION.id,
            REFERRAL_VISIT_MIGRATION.id,
            CAPTURE_RULE_THRESHOLD_MIGRATION.id,
            ALERT_ENVIRONMENT_MIGRATION.id,
            AVAILABILITY_SEVERITY_MIGRATION.id,
            OBJECT_DELETION_MIGRATION.id,
            PROBE_ACTIVATION_USAGE_MIGRATION.id,
            WEBHOOK_DELIVERY_USAGE_MIGRATION.id,
            BUNDLE_REQUEST_USAGE_MIGRATION.id,
            ALERT_DELIVERY_USAGE_MIGRATION.id,
            RAW_INGESTION_ADMISSION_MIGRATION.id,
            ANALYTICS_INGESTION_ADMISSION_MIGRATION.id,
            AVAILABILITY_MAINTENANCE_MIGRATION.id,
            PROJECT_INVITE_RESEND_MIGRATION.id,
            REQUEST_ROUTE_EVIDENCE_MIGRATION.id,
            INCIDENT_TRENDS_MIGRATION.id,
            SECURITY_MIGRATION.id,
            NOISE_SHIELD_MIGRATION.id,
            PROJECT_ICON_MIGRATION.id,
            CORE_EFFICIENCY_AND_CONTEXT_MIGRATION.id,
            CUSTOM_MCP_OAUTH_MIGRATION.id,
            INGESTION_ANALYTICS_RETENTION_MIGRATION.id,
            CUSTOM_MCP_OAUTH_UNIFY_MIGRATION.id,
            PAYOUT_SYSTEM_MIGRATION.id
          ].includes(migration.id)
      ).map((migration) => migration.id)
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("CREATE TABLE offer_programmes"),
      []
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("CREATE TABLE referral_payout_preferences"),
      []
    );
    expect(query).not.toHaveBeenCalledWith(
      expect.stringContaining(
        "ALTER TABLE github_dispatch_deliveries RENAME COLUMN incident_fingerprint TO target_fingerprint"
      ),
      []
    );
  });

  it("adds payout evidence, cancellation archive, payout email outbox and dismissal tables via an ordered migration and fails closed when incomplete", async (): Promise<void> => {
    const migration = STORAGE_SCHEMA_MIGRATIONS.find(
      (entry) => entry.id === PAYOUT_SYSTEM_MIGRATION.id
    );
    expect(migration).toBeDefined();
    const sql = migration!.statements.join("\n");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS referral_payout_cancelled_entries");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS referral_payout_evidence");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS referral_payout_email_deliveries");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS referral_reconciliation_dismissals");
    expect(sql).toContain("'paypal','us_ach'");
    expect(sql).toContain("cancelled_at");
    expect(sql).toContain("settled_currency");
    expect(sql).not.toMatch(/DELETE FROM|TRUNCATE|DROP TABLE/);

    const missingQuery = vi.fn().mockResolvedValueOnce({ rows: [{ ready: false }] });
    await expect(payoutSystemSchemaAvailable({ query: missingQuery } as Queryable)).resolves.toBe(
      false
    );
    const presentQuery = vi.fn().mockResolvedValueOnce({ rows: [{ ready: true }] });
    await expect(payoutSystemSchemaAvailable({ query: presentQuery } as Queryable)).resolves.toBe(
      true
    );
  });

  it("should rollback and surface rollback failures during migration application", async (): Promise<void> => {
    const rollbackQuery = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockRejectedValueOnce(new Error("statement_failed"))
      .mockResolvedValueOnce({ rows: [] });
    const rollbackFailureQuery = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockRejectedValueOnce(new Error("statement_failed"))
      .mockRejectedValueOnce(new Error("rollback_failed"));

    await expect(migrateStorageSchema({ query: rollbackQuery } as Queryable)).rejects.toThrow(
      "statement_failed"
    );
    expect(rollbackQuery).toHaveBeenCalledWith("ROLLBACK", []);

    await expect(
      migrateStorageSchema({ query: rollbackFailureQuery } as Queryable)
    ).rejects.toThrow("storage_migration_rollback_failed");
  });

  it("should reject invalid migration metadata before touching the database", async (): Promise<void> => {
    const originalMigrations = STORAGE_SCHEMA_MIGRATIONS.slice();
    const mutatedMigrations = STORAGE_SCHEMA_MIGRATIONS as unknown as Array<{
      id: string;
      description: string;
      statements: readonly string[];
      checksum: string;
    }>;

    mutatedMigrations.splice(
      0,
      mutatedMigrations.length,
      {
        ...originalMigrations[0]!,
        id: "invalid-id"
      },
      {
        ...originalMigrations[1]!,
        statements: ["   "]
      }
    );

    try {
      await expect(migrateStorageSchema({ query: vi.fn() } as Queryable)).rejects.toThrow(
        "storage_migration_invalid_id"
      );

      mutatedMigrations.splice(0, mutatedMigrations.length, {
        ...originalMigrations[0]!,
        statements: []
      });
      await expect(
        assertStorageSchemaMigrationsApplied({ query: vi.fn() } as Queryable)
      ).rejects.toThrow("storage_migration_empty");

      mutatedMigrations.splice(
        0,
        mutatedMigrations.length,
        originalMigrations[1]!,
        originalMigrations[0]!
      );
      await expect(
        assertStorageSchemaMigrationsApplied({ query: vi.fn() } as Queryable)
      ).rejects.toThrow("storage_migration_order_invalid");
    } finally {
      mutatedMigrations.splice(0, mutatedMigrations.length, ...originalMigrations);
    }
  });

  it("should add nullable project website URL and icon metadata via an ordered additive migration and fail closed when incomplete", async (): Promise<void> => {
    const migration = STORAGE_SCHEMA_MIGRATIONS.find(
      (entry) => entry.id === PROJECT_ICON_MIGRATION.id
    );
    expect(migration).toBeDefined();
    const sql = migration!.statements.join("\n");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS website_url text");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS icon_object_key text");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS icon_content_type text");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS icon_source text");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS icon_updated_at timestamptz");
    expect(sql).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|TRUNCATE/);

    const appliedRows = STORAGE_SCHEMA_MIGRATIONS.map((entry) => ({
      id: entry.id,
      checksum: entry.checksum
    }));
    const query = vi.fn(async (sqlText: string) => {
      if (sqlText.includes("to_regclass('public.storage_migration_ledger')")) {
        return { rows: [{ relation_name: "storage_migration_ledger" }] };
      }
      if (sqlText.includes("SELECT id, checksum")) {
        return { rows: appliedRows };
      }
      if (sqlText.includes("table_name = 'projects'") && sqlText.includes("'icon_object_key'")) {
        return { rows: [{ ready: false, available: false }] };
      }
      return {
        rows: [{ project_service_schema_available: true, available: true, ready: true, ok: true }]
      };
    });

    await expect(assertStorageSchemaMigrationsApplied({ query } as Queryable)).rejects.toThrow(
      "project_icon_schema_incomplete"
    );
  });

  it("should leave the ledger empty when the schema is not at the current baseline", async (): Promise<void> => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ table_name: "capture_rules" }]
      })
      .mockResolvedValue({ rows: [] });

    const status = await seedStorageMigrationLedgerForCurrentSchema({ query } as Queryable);

    expect(status).toBe("not_current_schema");
  });
});
