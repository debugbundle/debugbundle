import {
  restoreStoragePredecessor,
  POST_PREDECESSOR_MIGRATION_IDS
} from "../helpers/storage-predecessor.js";
import { randomUUID } from "node:crypto";

import { afterAll, expect, it } from "vitest";

import {
  assertStorageSchemaMigrationsApplied,
  migrateStorageSchema
} from "../../packages/storage/src/schema-migrations.js";
import { PROBE_ACTIVATION_USAGE_MIGRATION } from "../../packages/storage/src/probe-activation-usage-schema.js";
import { SECURITY_MIGRATION } from "../../packages/storage/src/security-schema.js";
import {
  createIntegrationPool,
  createQueryable,
  runIntegration,
  seedOwnedProject
} from "../helpers/integration-setup.ts";

runIntegration("storage usage migrations", () => {
  const pool = createIntegrationPool();
  afterAll(async () => {
    await pool.end();
  });

  it("applies the application security migration cleanly, validates trigger evidence, and preserves admitted usage after deletion", async () => {
    await restoreStoragePredecessor(pool);
    const db = createQueryable(pool);
    await migrateStorageSchema(db);
    await pool.query(
      `DROP TABLE IF EXISTS report_security_facts, security_alert_deliveries,
        security_findings, security_request_observations, security_receipts, security_sources`
    );
    await pool.query("ALTER TABLE alert_delivery_usage DROP COLUMN IF EXISTS security");
    await pool.query("DELETE FROM storage_migration_ledger WHERE id = $1", [SECURITY_MIGRATION.id]);
    const projectId = randomUUID();
    const organizationId = randomUUID();
    const sourceId = randomUUID();
    const findingId = randomUUID();
    const ordinaryDeliveryId = randomUUID();
    const securityDeliveryId = randomUUID();
    await seedOwnedProject({
      pool,
      projectId,
      organizationId,
      organizationName: "Installed workspace",
      organizationSlug: projectId,
      projectName: "Existing application",
      projectSlug: projectId
    });
    await pool.query(
      `INSERT INTO alert_delivery_usage(kind,delivery_id,project_id,organization_id,admission_id,accounted_at)
       VALUES ('direct',$1,$2,$3,$1,now())`,
      [ordinaryDeliveryId, projectId, organizationId]
    );
    await expect(assertStorageSchemaMigrationsApplied(db)).rejects.toThrow(
      `storage_schema_missing_migrations: ${SECURITY_MIGRATION.id}`
    );
    expect((await migrateStorageSchema(db)).applied).toEqual([SECURITY_MIGRATION.id]);
    await expect(assertStorageSchemaMigrationsApplied(db)).resolves.toBeUndefined();
    expect(
      (
        await pool.query(
          "SELECT delivery_id, security FROM alert_delivery_usage WHERE organization_id=$1",
          [organizationId]
        )
      ).rows
    ).toEqual([{ delivery_id: ordinaryDeliveryId, security: false }]);
    await pool.query(
      "INSERT INTO security_sources(id,project_id,service,environment) VALUES ($1,$2,'api','test')",
      [sourceId, projectId]
    );
    await pool.query(
      `INSERT INTO security_findings(id,source_id,revision,name,action,key_version,group_key,severity,
        first_at,last_at,window_start,window_end,rule,total,distinct_count,largest,reasons)
        VALUES ($1,$2,1,'auth.sign_in_failed','',1,'','high',
          now(),now(),now(),now(),'{}',12,1,12,ARRAY['repeat'])`,
      [findingId, sourceId]
    );
    await pool.query(
      `INSERT INTO alert_delivery_usage(kind,delivery_id,project_id,organization_id,admission_id,accounted_at,security)
       VALUES ('direct',$1,$2,$3,$1,now(),true)`,
      [securityDeliveryId, projectId, organizationId]
    );
    const result = await pool.query(
      "SELECT total,trigger_evidence,status,episode_count FROM security_findings WHERE id=$1",
      [findingId]
    );
    expect(result.rows).toEqual([
      { total: 12, trigger_evidence: null, status: "open", episode_count: 1 }
    ]);
    const update = (json: string) =>
      pool.query("UPDATE security_findings SET trigger_evidence=$1 WHERE id=$2", [json, findingId]);
    for (const invalid of ["[]", "null", JSON.stringify({ repeat: "x".repeat(16384) })])
      await expect(update(invalid)).rejects.toMatchObject({
        constraint: "security_trigger_evidence_object"
      });
    await update('{"repeat":{"total":12}}');
    await pool.query(
      "ALTER TABLE security_findings RENAME COLUMN trigger_evidence TO absent_evidence"
    );
    try {
      await expect(assertStorageSchemaMigrationsApplied(db)).rejects.toThrow(
        "security_schema_incomplete"
      );
    } finally {
      await pool.query(
        "ALTER TABLE security_findings RENAME COLUMN absent_evidence TO trigger_evidence"
      );
    }
    await pool.query("DELETE FROM storage_migration_ledger");
    expect((await migrateStorageSchema(db)).applied).toEqual([
      "202611180001_reconcile_offer_publication"
    ]);
    await assertStorageSchemaMigrationsApplied(db);
    await pool.query("DELETE FROM security_sources WHERE id=$1", [sourceId]);
    const usage = await pool.query(
      "SELECT kind,delivery_id FROM alert_delivery_usage WHERE organization_id=$1 AND security",
      [organizationId]
    );
    expect(usage.rows).toEqual([{ kind: "direct", delivery_id: securityDeliveryId }]);
    await pool.query("ALTER TABLE alert_delivery_usage ALTER COLUMN security SET DEFAULT true");
    try {
      await expect(assertStorageSchemaMigrationsApplied(db)).rejects.toThrow(
        "security_schema_incomplete"
      );
    } finally {
      await pool.query("ALTER TABLE alert_delivery_usage ALTER COLUMN security SET DEFAULT false");
    }
  });

  it("backfills allowance usage and requires compatibility triggers at startup", async () => {
    await restoreStoragePredecessor(pool);
    const db = createQueryable(pool);
    const organizationId = randomUUID();
    const projectId = randomUUID();
    const activationId = randomUUID();
    const deliveryId = randomUUID();
    const incidentId = randomUUID();
    const generationId = randomUUID();
    const { ownerUserId } = await seedOwnedProject({
      pool,
      organizationId,
      projectId,
      organizationName: "Allowance migration",
      organizationSlug: organizationId,
      projectName: "Existing probe",
      projectSlug: projectId
    });
    await pool.query(
      `INSERT INTO probe_activations(id,project_id,created_by_member_id,label_pattern,service,environment,
        trigger_expires_at,expires_at)
        VALUES($1,$2,$3,'legacy.*','*','production',now(),now())`,
      [activationId, projectId, ownerUserId]
    );
    await pool.query(
      `INSERT INTO webhook_deliveries(id,project_id,event_type,target_url,signing_secret,occurred_at,payload)
        VALUES($1,$2,'bundle.created','https://hooks.example.test','fixture-secret',now(),'{}')`,
      [deliveryId, projectId]
    );
    await pool.query(
      `INSERT INTO incidents(id,project_id,fingerprint,title,severity,first_seen_at,last_seen_at)
        VALUES($1,$2,'legacy-allowance','Existing incident','high',now(),now())`,
      [incidentId, projectId]
    );
    await pool.query(
      `INSERT INTO bundle_generations(id,project_id,incident_id,bundle_type,generation_number,
        source_event_id,source_occurred_at,trigger,created_at,updated_at)
        VALUES($1,$2,$3,'failure',1,gen_random_uuid(),now(),'occurrence_threshold',now(),now())`,
      [generationId, projectId, incidentId]
    );
    await expect(assertStorageSchemaMigrationsApplied(db)).rejects.toThrow(
      PROBE_ACTIVATION_USAGE_MIGRATION.id
    );
    await migrateStorageSchema(db);
    const result = await pool.query(
      `SELECT u.organization_id, u.accounted_at=pa.created_at AS same_timestamp
        FROM probe_activation_usage u JOIN probe_activations pa ON pa.id=u.activation_id
        WHERE u.activation_id=$1`,
      [activationId]
    );
    expect(result.rows).toEqual([{ organization_id: organizationId, same_timestamp: true }]);
    const webhookUsage = await pool.query(
      `SELECT u.organization_id,u.accounted_at=wd.created_at AS same_timestamp
        FROM webhook_delivery_usage u JOIN webhook_deliveries wd ON wd.id=u.delivery_id
        WHERE u.delivery_id=$1`,
      [deliveryId]
    );
    expect(webhookUsage.rows).toEqual([{ organization_id: organizationId, same_timestamp: true }]);
    const bundleUsage = await pool.query(
      `SELECT u.organization_id,u.accounted_at=bg.created_at AS same_timestamp
        FROM bundle_request_usage u JOIN bundle_generations bg ON bg.id=u.generation_id
        WHERE u.generation_id=$1`,
      [generationId]
    );
    expect(bundleUsage.rows).toEqual([{ organization_id: organizationId, same_timestamp: true }]);
    for (const [table, error] of [
      ["probe_activations", "probe_activation_usage_schema_incomplete"],
      ["webhook_deliveries", "webhook_delivery_usage_schema_incomplete"],
      ["bundle_generations", "bundle_request_usage_schema_incomplete"]
    ]) {
      const trigger = `${table}_record_usage`;
      await pool.query(`ALTER TABLE ${table} DISABLE TRIGGER ${trigger}`);
      try {
        await expect(assertStorageSchemaMigrationsApplied(db)).rejects.toThrow(error);
      } finally {
        await pool.query(`ALTER TABLE ${table} ENABLE TRIGGER ${trigger}`);
      }
    }
  });

  it("expands only the provisional saved-funnel default through the ordered forward migration", async (): Promise<void> => {
    await pool.query("DROP SCHEMA IF EXISTS public CASCADE");
    await pool.query("CREATE SCHEMA public");

    const db = createQueryable(pool);
    await restoreStoragePredecessor(pool);

    const freeProjectId = randomUUID();
    const soloProjectId = randomUUID();
    const teamProjectId = randomUUID();
    await seedOwnedProject({
      pool,
      organizationId: randomUUID(),
      projectId: freeProjectId,
      organizationName: "Free analytics preview migration",
      organizationSlug: `free-analytics-${freeProjectId.slice(0, 8)}`,
      projectName: "Free analytics project",
      projectSlug: `free-analytics-project-${freeProjectId.slice(0, 8)}`,
      organizationPlan: "free"
    });
    await seedOwnedProject({
      pool,
      organizationId: randomUUID(),
      projectId: soloProjectId,
      organizationName: "Solo funnel migration",
      organizationSlug: `solo-funnel-${soloProjectId.slice(0, 8)}`,
      projectName: "Solo funnel project",
      projectSlug: `solo-funnel-project-${soloProjectId.slice(0, 8)}`,
      organizationPlan: "solo"
    });
    await seedOwnedProject({
      pool,
      organizationId: randomUUID(),
      projectId: teamProjectId,
      organizationName: "Team funnel migration",
      organizationSlug: `team-funnel-${teamProjectId.slice(0, 8)}`,
      projectName: "Team funnel project",
      projectSlug: `team-funnel-project-${teamProjectId.slice(0, 8)}`,
      organizationPlan: "team"
    });
    await pool.query(
      `
        INSERT INTO project_analytics_settings (project_id, max_saved_funnels)
        VALUES ($1, 0), ($2, 3), ($3, 3)
      `,
      [freeProjectId, soloProjectId, teamProjectId]
    );
    await pool.query(
      "ALTER TABLE project_analytics_settings ALTER COLUMN max_saved_funnels SET DEFAULT 3"
    );
    await pool.query("DELETE FROM storage_migration_ledger WHERE id = ANY($1::text[])", [
      [
        "202607130001_expand_default_saved_funnel_capacity",
        "202607140001_enable_free_analytics_preview"
      ]
    ]);

    const migrated = await migrateStorageSchema(db);

    expect(migrated.applied).toEqual([
      "202607130001_expand_default_saved_funnel_capacity",
      "202607140001_enable_free_analytics_preview",
      ...POST_PREDECESSOR_MIGRATION_IDS
    ]);
    const settings = await pool.query<{
      project_id: string;
      max_saved_funnels: number;
    }>(
      `
        SELECT project_id, max_saved_funnels
        FROM project_analytics_settings
        WHERE project_id = ANY($1::uuid[])
        ORDER BY max_saved_funnels ASC
      `,
      [[freeProjectId, soloProjectId, teamProjectId]]
    );
    expect(settings.rows).toEqual([
      { project_id: freeProjectId, max_saved_funnels: 1 },
      { project_id: soloProjectId, max_saved_funnels: 10 },
      { project_id: teamProjectId, max_saved_funnels: 50 }
    ]);

    const defaultResult = await pool.query<{ column_default: string }>(
      `
        SELECT column_default
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'project_analytics_settings'
          AND column_name = 'max_saved_funnels'
      `
    );
    expect(defaultResult.rows[0]?.column_default).toContain("10");
    await expect(assertStorageSchemaMigrationsApplied(db)).resolves.toBeUndefined();
  });

  it("expands zero custom-dimension capacity by tier without replacing configured limits", async (): Promise<void> => {
    await pool.query("DROP SCHEMA IF EXISTS public CASCADE");
    await pool.query("CREATE SCHEMA public");

    const db = createQueryable(pool);
    await restoreStoragePredecessor(pool);

    const freeProjectId = randomUUID();
    const soloProjectId = randomUUID();
    const teamProjectId = randomUUID();
    const configuredTeamProjectId = randomUUID();
    const projects = [
      { id: freeProjectId, plan: "free" as const, name: "Free" },
      { id: soloProjectId, plan: "solo" as const, name: "Solo" },
      { id: teamProjectId, plan: "team" as const, name: "Team" },
      { id: configuredTeamProjectId, plan: "team" as const, name: "Configured Team" }
    ];
    for (const project of projects) {
      await seedOwnedProject({
        pool,
        organizationId: randomUUID(),
        projectId: project.id,
        organizationName: `${project.name} custom dimension migration`,
        organizationSlug: `${project.plan}-dimensions-${project.id.slice(0, 8)}`,
        projectName: `${project.name} custom dimension project`,
        projectSlug: `${project.plan}-dimensions-project-${project.id.slice(0, 8)}`,
        organizationPlan: project.plan
      });
    }
    await pool.query(
      `
        INSERT INTO project_analytics_settings (project_id, max_custom_dimensions)
        VALUES ($1, 0), ($2, 0), ($3, 0), ($4, 2)
      `,
      [freeProjectId, soloProjectId, teamProjectId, configuredTeamProjectId]
    );
    await pool.query(
      "ALTER TABLE project_analytics_settings ALTER COLUMN max_custom_dimensions SET DEFAULT 0"
    );
    await pool.query("DELETE FROM storage_migration_ledger WHERE id = $1", [
      "202607140002_expand_custom_dimension_capacity"
    ]);

    const migrated = await migrateStorageSchema(db);

    expect(migrated.applied).toEqual([
      "202607140002_expand_custom_dimension_capacity",
      ...POST_PREDECESSOR_MIGRATION_IDS
    ]);
    const settings = await pool.query<{
      project_id: string;
      max_custom_dimensions: number;
    }>(
      `
        SELECT project_id, max_custom_dimensions
        FROM project_analytics_settings
        WHERE project_id = ANY($1::uuid[])
      `,
      [[freeProjectId, soloProjectId, teamProjectId, configuredTeamProjectId]]
    );
    expect(
      new Map(settings.rows.map((row) => [row.project_id, row.max_custom_dimensions]))
    ).toEqual(
      new Map([
        [freeProjectId, 1],
        [soloProjectId, 3],
        [teamProjectId, 8],
        [configuredTeamProjectId, 2]
      ])
    );

    const defaultResult = await pool.query<{ column_default: string }>(
      `
        SELECT column_default
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'project_analytics_settings'
          AND column_name = 'max_custom_dimensions'
      `
    );
    expect(defaultResult.rows[0]?.column_default).toContain("3");
    await expect(assertStorageSchemaMigrationsApplied(db)).resolves.toBeUndefined();
  });
});
