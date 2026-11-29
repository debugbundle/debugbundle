import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, expect, it } from "vitest";

import { createPostgresAvailabilityCheckStore } from "../../packages/storage/src/availability-check-store.js";
import { createPostgresMetadataStore } from "../../packages/storage/src/index.js";
import type { AvailabilityCheckExecutionResult } from "../../packages/storage/src/availability-check-executor.js";
import { bootstrapStorageSchema } from "../../packages/storage/src/migrations.js";
import {
  assertStorageSchemaMigrationsApplied,
  migrateStorageSchema
} from "../../packages/storage/src/schema-migrations.js";
import { AVAILABILITY_SEVERITY_MIGRATION } from "../../packages/storage/src/availability-severity-schema.js";
import {
  createIntegrationPool,
  createQueryable,
  runIntegration,
  seedOwnedProject
} from "../helpers/integration-setup.ts";

runIntegration("availability checks integration", () => {
  const pool = createIntegrationPool();

  beforeAll(async (): Promise<void> => {
    await pool.query("DROP SCHEMA IF EXISTS public CASCADE");
    await pool.query("CREATE SCHEMA public");
    const db = createQueryable(pool);
    await bootstrapStorageSchema(db);
    await migrateStorageSchema(db);
  });

  afterAll(async (): Promise<void> => {
    await pool.end();
  });

  it("creates, claims, records, and reads a saved check through Postgres", async (): Promise<void> => {
    const organizationId = randomUUID();
    const projectId = randomUUID();
    const { ownerUserId } = await seedOwnedProject({
      pool,
      organizationId,
      projectId,
      organizationName: "Availability checks",
      organizationSlug: `availability-checks-${organizationId.slice(0, 8)}`,
      projectName: "Production app",
      projectSlug: `production-app-${projectId.slice(0, 8)}`,
      organizationPlan: "team"
    });

    const store = createPostgresAvailabilityCheckStore(createQueryable(pool));
    const created = await store.createCheckForProjectInOrganization({
      organization_id: organizationId,
      project_id: projectId,
      created_by_user_id: ownerUserId,
      name: "App login",
      url: "https://app.example.com/login",
      method: "GET",
      expected_status_min: 200,
      expected_status_max: 399,
      timeout_ms: 5000,
      interval_seconds: 60,
      failure_threshold: 3,
      recovery_threshold: 2,
      environment: "production",
      service_name: "debugbundle-app",
      enabled: true,
      now: "2026-06-15T10:00:00.000Z"
    });
    if (typeof created === "string") {
      throw new Error(`availability_check_create_failed:${created}`);
    }
    expect(created.incident_severity).toBe("critical");

    // Production may contain Team rows created when 30-second polling was allowed.
    await pool.query("UPDATE availability_checks SET interval_seconds = 30 WHERE id = $1::uuid", [
      created.check_id
    ]);

    const claimed = await store.claimNextDueCheck({
      now: "2026-06-15T10:00:00.000Z",
      claim_timeout_before: "2026-06-15T09:59:00.000Z"
    });
    expect(claimed).toEqual(
      expect.objectContaining({
        check_id: created.check_id,
        project_id: projectId,
        organization_id: organizationId,
        service_name: "debugbundle-app",
        incident_severity: "critical",
        prior_status: "unknown",
        interval_seconds: 60
      })
    );
    if (claimed === null) {
      throw new Error("availability_check_claim_failed");
    }

    const recorded = await store.recordCheckExecution({
      check_id: claimed.check_id,
      scheduled_for: claimed.due_at,
      claimed_at: claimed.claimed_at,
      started_at: "2026-06-15T10:00:01.000Z",
      completed_at: "2026-06-15T10:00:01.180Z",
      result: {
        status: "success",
        http_status: 200,
        duration_ms: 180,
        error_kind: null,
        error_message: null,
        checked_url_host: "app.example.com",
        checked_url_path: "/login",
        checked_url_query: {},
        final_url: "https://app.example.com/login",
        redirect_count: 0
      }
    });

    expect(recorded).toEqual(
      expect.objectContaining({
        check: expect.objectContaining({ interval_seconds: 60 }),
        next_status: "passing",
        emit_failure_event: false,
        resolve_incident_id: null
      })
    );

    const checks = await store.listChecksForProjectInOrganization({
      organization_id: organizationId,
      project_id: projectId,
      limit: 10
    });
    expect(checks?.[0]).toEqual(
      expect.objectContaining({
        check_id: created.check_id,
        status: "passing",
        interval_seconds: 60,
        last_checked_at: "2026-06-15 10:00:01.18+00",
        last_result_status: "success",
        last_result_http_status: 200
      })
    );

    const results = await store.listResultsForCheckInOrganization({
      organization_id: organizationId,
      project_id: projectId,
      check_id: created.check_id,
      limit: 10
    });
    expect(results).toEqual([
      expect.objectContaining({
        check_id: created.check_id,
        status: "success",
        http_status: 200
      })
    ]);

    const rollups = await store.listDailyRollupsForCheckInOrganization({
      organization_id: organizationId,
      project_id: projectId,
      check_id: created.check_id,
      limit: 10
    });
    expect(rollups).toEqual([
      expect.objectContaining({
        check_id: created.check_id,
        day: "2026-06-15",
        state: "operational",
        total_checks: 1,
        successful_checks: 1
      })
    ]);

    const persisted = await pool.query<{ interval_seconds: number }>(
      "SELECT interval_seconds FROM availability_checks WHERE id = $1::uuid",
      [created.check_id]
    );
    expect(persisted.rows[0]?.interval_seconds).toBe(30);

    const nextClaim = await store.claimNextDueCheck({
      now: "2026-06-15T10:01:00.000Z",
      claim_timeout_before: "2026-06-15T09:56:00.000Z"
    });
    expect(nextClaim?.check_id).toBe(created.check_id);
    if (nextClaim === null) {
      throw new Error("availability_check_second_claim_failed");
    }
    const unverified = await store.recordCheckExecution({
      check_id: nextClaim.check_id,
      scheduled_for: nextClaim.due_at,
      claimed_at: nextClaim.claimed_at,
      started_at: "2026-06-15T10:01:01.000Z",
      completed_at: "2026-06-15T10:01:01.180Z",
      result: {
        status: "internal_error",
        http_status: null,
        duration_ms: 180,
        error_kind: "internal_error",
        error_message: "fetch failed",
        checked_url_host: "app.example.com",
        checked_url_path: "/login",
        checked_url_query: {},
        final_url: "https://app.example.com/login",
        redirect_count: 0
      }
    });
    expect(unverified).toEqual(
      expect.objectContaining({
        next_status: "passing",
        emit_failure_event: false,
        resolve_incident_id: null
      })
    );
    const retainedResults = await store.listResultsForCheckInOrganization({
      organization_id: organizationId,
      project_id: projectId,
      check_id: created.check_id,
      limit: 10
    });
    expect(retainedResults?.map((result) => result.status)).toEqual(["internal_error", "success"]);
    const retainedRollups = await store.listDailyRollupsForCheckInOrganization({
      organization_id: organizationId,
      project_id: projectId,
      check_id: created.check_id,
      limit: 10
    });
    expect(retainedRollups).toEqual([
      expect.objectContaining({ total_checks: 1, successful_checks: 1, failed_checks: 0 })
    ]);
  });

  it("preserves current outage severity until a check opens a subsequent episode", async () => {
    const organizationId = randomUUID();
    const projectId = randomUUID();
    await seedOwnedProject({
      pool,
      organizationId,
      projectId,
      organizationName: "Availability episodes",
      organizationSlug: `availability-episodes-${organizationId}`,
      projectName: "Production app",
      projectSlug: `availability-app-${projectId}`,
      organizationPlan: "team"
    });
    const metadata = createPostgresMetadataStore(createQueryable(pool));
    const observation = {
      project_id: projectId,
      event_type: "request_event" as const,
      environment: "production",
      service_name: "api",
      fingerprint: randomUUID(),
      fingerprint_version: "availability-v1",
      title: "Availability check failed"
    };
    const observe = (severity: "critical" | "medium", occurred_at: string) =>
      metadata.upsertIncident({ ...observation, severity, occurred_at, event_id: randomUUID() });

    const opened = await observe("critical", "2026-11-27T10:00:00Z");
    const repeated = await observe("medium", "2026-11-27T10:01:00Z");
    expect(repeated.incident_id).toBe(opened.incident_id);
    expect(repeated.availability_episode_severity).toBe("critical");
    await pool.query(
      "UPDATE incidents SET status = 'resolved', resolved_at = '2026-11-27T10:02:00Z' WHERE id = $1",
      [opened.incident_id]
    );
    const regressed = await observe("medium", "2026-11-27T10:03:00Z");
    expect(regressed).toMatchObject({
      incident_id: opened.incident_id,
      regressed_now: true,
      availability_episode_severity: "medium"
    });
    const result = await pool.query(
      "SELECT severity, status FROM incidents WHERE id = $1",
      [opened.incident_id]
    );
    expect(result.rows[0]).toEqual({ severity: "medium", status: "regressed" });
  });

  it("retains threshold-backed outage history across midnight and recovery without duplicate incident references", async () => {
    const organizationId = randomUUID();
    const projectId = randomUUID();
    const incidentId = randomUUID();
    const { ownerUserId } = await seedOwnedProject({
      pool,
      organizationId,
      projectId,
      organizationName: "Outage history",
      organizationSlug: `outage-${organizationId}`,
      projectName: "Outage history",
      projectSlug: `outage-${projectId}`,
      organizationPlan: "team"
    });
    const store = createPostgresAvailabilityCheckStore(createQueryable(pool));
    const check = await store.createCheckForProjectInOrganization({
      organization_id: organizationId,
      project_id: projectId,
      created_by_user_id: ownerUserId,
      name: "API health",
      url: "https://app.example.com/health",
      method: "GET",
      expected_status_min: 200,
      expected_status_max: 399,
      timeout_ms: 5000,
      interval_seconds: 60,
      failure_threshold: 2,
      recovery_threshold: 2,
      enabled: true,
      environment: "production",
      service_name: "api",
      now: "2026-06-15T23:58:00.000Z"
    });
    if (typeof check === "string") throw new Error(`availability_check_create_failed:${check}`);
    const executionInput = (at: string, status: AvailabilityCheckExecutionResult["status"]) => ({
      check_id: check.check_id,
      scheduled_for: at,
      claimed_at: at,
      started_at: at,
      completed_at: at,
      result: {
        status,
        http_status: status === "success" ? 200 : null,
        duration_ms: 100,
        error_kind: status === "success" ? null : status,
        error_message: status === "success" ? null : "Check could not complete",
        checked_url_host: "app.example.com",
        checked_url_path: "/health",
        checked_url_query: {},
        final_url: "https://app.example.com/health",
        redirect_count: 0
      }
    });
    const execute = async (at: string, status: AvailabilityCheckExecutionResult["status"]) => {
      // Pin claim ownership and scheduling to the test's UTC clock without claiming other checks.
      await pool.query(
        "UPDATE availability_checks SET claimed_at = $2, next_check_at = $2 WHERE id = $1::uuid",
        [check.check_id, at]
      );
      return store.recordCheckExecution(executionInput(at, status));
    };
    const readRollups = () =>
      store.listDailyRollupsForCheckInOrganization({
        organization_id: organizationId,
        project_id: projectId,
        check_id: check.check_id,
        limit: 30
      });

    expect(await execute("2026-06-15T23:58:00.000Z", "timeout")).toMatchObject({
      emit_failure_event: false
    });
    expect((await readRollups())?.[0]).toMatchObject({
      state: "degraded",
      failed_checks: 1,
      incident_ids: []
    });
    expect(await execute("2026-06-15T23:59:00.000Z", "timeout")).toMatchObject({
      emit_failure_event: true
    });
    expect((await readRollups())?.[0]).toMatchObject({ state: "down", failed_checks: 2 });
    await pool.query(
      `INSERT INTO incidents (id, project_id, environment, fingerprint, title, severity, first_seen_at, last_seen_at)
       VALUES ($1::uuid, $2::uuid, 'production', $1::text, 'API unavailable', 'high', $3, $3)`,
      [incidentId, projectId, "2026-06-15T23:59:00.000Z"]
    );
    await store.linkIncidentToCheck({
      check_id: check.check_id,
      incident_id: incidentId,
      linked_at: "2026-06-15T23:59:00.000Z"
    });
    await store.appendIncidentToDailyRollup({
      check_id: check.check_id,
      project_id: projectId,
      day: "2026-06-15",
      incident_id: incidentId
    });

    expect(await execute("2026-06-16T00:00:00.000Z", "timeout")).toMatchObject({
      emit_failure_event: false,
      next_status: "failing"
    });
    expect((await readRollups())?.[0]).toMatchObject({
      day: "2026-06-16",
      state: "down",
      incident_ids: [incidentId]
    });
    expect(
      await store.recordCheckExecution(executionInput("2026-06-16T00:00:00.000Z", "timeout"))
    ).toBeNull();
    await execute("2026-06-16T00:01:00.000Z", "timeout");
    expect(await execute("2026-06-16T00:02:00.000Z", "success")).toMatchObject({
      next_status: "failing",
      resolve_incident_id: null
    });
    expect(await execute("2026-06-16T00:03:00.000Z", "success")).toMatchObject({
      next_status: "passing",
      resolve_incident_id: incidentId
    });
    expect((await readRollups())?.[0]).toMatchObject({
      state: "down",
      total_checks: 4,
      failed_checks: 2,
      successful_checks: 2,
      downtime_seconds: 120,
      incident_ids: [incidentId]
    });
    await pool.query("UPDATE incidents SET status = 'resolved' WHERE id = $1::uuid", [incidentId]);
    expect(await execute("2026-06-17T00:00:00.000Z", "internal_error")).toMatchObject({
      next_status: "passing",
      emit_failure_event: false
    });
    expect((await readRollups())?.map((row) => row.day)).toEqual(["2026-06-16", "2026-06-15"]);
    await execute("2026-06-17T00:01:00.000Z", "success");
    expect((await readRollups())?.[0]).toMatchObject({
      state: "operational",
      total_checks: 1,
      failed_checks: 0,
      incident_ids: []
    });
  });

  it("enforces Free monitored-project capacity when creating and re-enabling checks", async () => {
    const organizationId = randomUUID();
    const projectIds = Array.from({ length: 4 }, () => randomUUID());
    const { ownerUserId } = await seedOwnedProject({
      pool,
      organizationId,
      projectId: projectIds[0]!,
      organizationName: "Free availability capacity",
      organizationSlug: `free-availability-${organizationId.slice(0, 8)}`,
      projectName: "Free app 1",
      projectSlug: `free-app-1-${organizationId.slice(0, 8)}`,
      organizationPlan: "free"
    });

    for (const [index, projectId] of projectIds.slice(1).entries()) {
      await pool.query(
        `
          INSERT INTO projects (id, organization_id, owner_user_id, name, slug, environment_default)
          VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, 'production')
        `,
        [
          projectId,
          organizationId,
          ownerUserId,
          `Free app ${index + 2}`,
          `free-app-${index + 2}-${organizationId.slice(0, 8)}`
        ]
      );
    }

    const store = createPostgresAvailabilityCheckStore(createQueryable(pool));
    const createForProject = async (projectId: string, enabled: boolean) =>
      await store.createCheckForProjectInOrganization({
        organization_id: organizationId,
        project_id: projectId,
        created_by_user_id: ownerUserId,
        name: "Public health",
        url: "https://app.example.com/health",
        method: "GET",
        expected_status_min: 200,
        expected_status_max: 399,
        timeout_ms: 2500,
        interval_seconds: 300,
        failure_threshold: 3,
        recovery_threshold: 2,
        enabled,
        now: "2026-06-15T10:00:00.000Z"
      });

    for (const projectId of projectIds.slice(0, 3)) {
      expect(await createForProject(projectId, true)).not.toBe("limit_reached");
    }

    const preserved = await createForProject(projectIds[3]!, false);
    if (typeof preserved === "string") {
      throw new Error(`availability_check_create_failed:${preserved}`);
    }
    await expect(
      store.updateCheckForProjectInOrganization({
        organization_id: organizationId,
        project_id: projectIds[3]!,
        check_id: preserved.check_id,
        enabled: true,
        now: "2026-06-15T10:00:00.000Z"
      })
    ).resolves.toBe("limit_reached");

    // Simulate an enabled row preserved after a downgrade below the monitored-project cap.
    await pool.query(
      `
        UPDATE availability_checks
        SET enabled = true,
            created_at = now() + INTERVAL '1 minute'
        WHERE id = $1::uuid
      `,
      [preserved.check_id]
    );

    const preservedChecks = await store.listChecksForProjectInOrganization({
      organization_id: organizationId,
      project_id: projectIds[3]!,
      limit: 10
    });
    expect(preservedChecks?.[0]).toEqual(
      expect.objectContaining({
        check_id: preserved.check_id,
        enabled: true,
        status: "paused",
        paused_reason: "plan_monitored_project_limit_exceeded"
      })
    );

    const claimed = await store.claimDueChecks({
      now: "2026-06-15T10:00:00.000Z",
      claim_timeout_before: "2026-06-15T09:59:00.000Z",
      limit: 10
    });
    expect(claimed).toHaveLength(3);
    expect(claimed.map((check) => check.check_id)).not.toContain(preserved.check_id);
  });

  it.each([
    { plan: "free", counts: [3, 1, 1], checksPerProject: 1 },
    { plan: "solo", counts: [10, 10, 10, 3, 3, 3, 3, 3, 3], checksPerProject: 3 },
    { plan: "team", counts: [10, 5, 5, 5, 5, 5], checksPerProject: 5 },
    { plan: "business", counts: [10, 10, 10, 10, 10], checksPerProject: 10 }
  ])(
    "does not let per-project-paused checks consume $plan execution capacity",
    async ({ plan, counts, checksPerProject }) => {
      const organizationId = randomUUID();
      const projectIds = counts.map(() => randomUUID());
      const { ownerUserId } = await seedOwnedProject({
        pool,
        organizationId,
        projectId: projectIds[0]!,
        organizationName: "Availability downgrade",
        organizationSlug: `availability-downgrade-${organizationId}`,
        projectName: "Downgrade app 1",
        projectSlug: "downgrade-app-1",
        organizationPlan: "business"
      });
      const store = createPostgresAvailabilityCheckStore(createQueryable(pool));
      const eligibleIds: string[] = [];
      const pausedIds: string[] = [];
      const dueAt = "2026-06-15T10:00:00.000Z";
      let ordinal = 0;

      for (const [projectIndex, count] of counts.entries()) {
        const projectId = projectIds[projectIndex]!;
        if (projectIndex > 0) {
          await pool.query(
            `INSERT INTO projects (id, organization_id, owner_user_id, name, slug)
           VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5)`,
            [projectId, organizationId, ownerUserId, "Downgrade app", `app-${projectIndex}`]
          );
        }
        for (let checkIndex = 0; checkIndex < count; checkIndex += 1) {
          const created = await store.createCheckForProjectInOrganization({
            organization_id: organizationId,
            project_id: projectId,
            created_by_user_id: ownerUserId,
            name: `Check ${checkIndex}`,
            url: "https://app.example.com/health",
            method: "GET",
            expected_status_min: 200,
            expected_status_max: 399,
            timeout_ms: 2500,
            interval_seconds: 60,
            failure_threshold: 2,
            recovery_threshold: 2,
            enabled: true,
            now: dueAt
          });
          if (typeof created === "string") {
            throw new Error(`availability_check_create_failed:${created}`);
          }
          // Make the excess checks precede the later projects deterministically.
          await pool.query("UPDATE availability_checks SET created_at = $2 WHERE id = $1::uuid", [
            created.check_id,
            new Date(Date.UTC(2026, 5, 1, 0, 0, ordinal++)).toISOString()
          ]);
          (checkIndex < checksPerProject ? eligibleIds : pausedIds).push(created.check_id);
        }
      }

      await pool.query("UPDATE organizations SET plan = $2 WHERE id = $1::uuid", [
        organizationId,
        plan
      ]);
      const checks = (
        await Promise.all(
          projectIds.map((projectId) =>
            store.listChecksForProjectInOrganization({
              organization_id: organizationId,
              project_id: projectId,
              limit: 100
            })
          )
        )
      ).flat();
      expect(checks).toHaveLength(eligibleIds.length + pausedIds.length);
      expect(
        checks
          .filter((check) => check?.status !== "paused")
          .map((check) => check?.check_id)
          .sort()
      ).toEqual([...eligibleIds].sort());
      for (const check of checks.filter((row) => pausedIds.includes(row!.check_id))) {
        expect(check).toMatchObject({
          enabled: true,
          status: "paused",
          paused_reason: "plan_check_limit_exceeded"
        });
      }

      const claimed = await store.claimDueChecks({
        now: dueAt,
        claim_timeout_before: "2026-06-15T09:59:00.000Z",
        limit: 100
      });
      expect(
        claimed
          .filter((check) => check.organization_id === organizationId)
          .map((check) => check.check_id)
          .sort()
      ).toEqual([...eligibleIds].sort());
      const preserved = await pool.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM availability_checks c
       JOIN projects p ON p.id = c.project_id
       WHERE p.organization_id = $1::uuid AND c.enabled = true AND c.deleted_at IS NULL`,
        [organizationId]
      );
      expect(Number(preserved.rows[0]?.count)).toBe(eligibleIds.length + pausedIds.length);
      expect(
        (
          await pool.query(
            "SELECT count(*)::int AS count FROM incidents WHERE project_id=ANY($1::uuid[])",
            [projectIds]
          )
        ).rows[0].count
      ).toBe(0);
      if (plan === "team") {
        await pool.query("UPDATE organizations SET plan='business' WHERE id=$1", [organizationId]);
        const resumed = (
          await Promise.all(
            projectIds.map((project_id) =>
              store.listChecksForProjectInOrganization({
                organization_id: organizationId,
                project_id,
                limit: 100
              })
            )
          )
        ).flat();
        expect(resumed).toHaveLength(35);
        expect(resumed.every((check) => check?.status !== "paused")).toBe(true);
      }
    }
  );
  it("upgrades an installed check to high and refuses to start on a missing migration", async () => {
    const organizationId = randomUUID();
    const projectId = randomUUID();
    const { ownerUserId } = await seedOwnedProject({
      pool,
      organizationId,
      projectId,
      organizationName: "Previously installed checks",
      organizationSlug: `installed-checks-${organizationId}`,
      projectName: "Production app",
      projectSlug: `installed-app-${projectId}`,
      organizationPlan: "team"
    });
    const db = createQueryable(pool);
    const check = await createPostgresAvailabilityCheckStore(db)
      .createCheckForProjectInOrganization({
        organization_id: organizationId,
        project_id: projectId,
        created_by_user_id: ownerUserId,
        name: "Installed check",
        url: "https://app.example.com",
        method: "GET",
        expected_status_min: 200,
        expected_status_max: 299,
        timeout_ms: 2000,
        interval_seconds: 60,
        failure_threshold: 3,
        recovery_threshold: 2,
        environment: "production",
        enabled: false,
        now: "2026-11-27T10:00:00Z"
      });
    if (typeof check === "string") throw new Error(check);
    await pool.query("ALTER TABLE availability_checks DROP COLUMN incident_severity");
    await pool.query("DELETE FROM storage_migration_ledger WHERE id = $1", [
      AVAILABILITY_SEVERITY_MIGRATION.id
    ]);
    await expect(assertStorageSchemaMigrationsApplied(db)).rejects.toThrow(
      AVAILABILITY_SEVERITY_MIGRATION.id
    );
    const migrated = await migrateStorageSchema(db);
    expect(migrated.applied).toEqual([AVAILABILITY_SEVERITY_MIGRATION.id]);
    const record = await pool.query(
      "SELECT incident_severity FROM availability_checks WHERE id = $1",
      [check.check_id]
    );
    expect(record.rows[0]).toEqual({ incident_severity: "high" });
    await expect(assertStorageSchemaMigrationsApplied(db)).resolves.toBeUndefined();
  });


});
