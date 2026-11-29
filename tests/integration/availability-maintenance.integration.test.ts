import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createAvailabilityMaintenanceDependencies } from "../../apps/api/src/availability-maintenance-dependencies.js";
import { createPostgresAvailabilityCheckStore } from "../../packages/storage/src/availability-check-store.js";
import { createPostgresMetadataStore } from "../../packages/storage/src/index.js";
import { createReportDefinitionStore } from "../../packages/storage/src/report-definition-store.js";
import { createAvailabilityMaintenanceStore } from "../../packages/storage/src/availability-maintenance-store.js";
import { createOfferOperatorStore } from "../../packages/storage/src/offer-operator-store.js";
import {
  projectPublicStatus,
  type PublicStatusSource
} from "../../packages/storage/src/public-status-projection.js";
import { bootstrapStorageSchema } from "../../packages/storage/src/migrations.js";
import { migrateStorageSchema } from "../../packages/storage/src/schema-migrations.js";
import {
  createIntegrationPool,
  createQueryable,
  runIntegration,
  seedOwnedProject
} from "../helpers/integration-setup.js";

runIntegration("availability maintenance", () => {
  const pool = createIntegrationPool();
  const db = createQueryable(pool);
  const windows = createAvailabilityMaintenanceStore(db);
  const checks = createPostgresAvailabilityCheckStore(db);
  beforeAll(async () => {
    await bootstrapStorageSchema(db);
    await migrateStorageSchema(db);
  });
  afterAll(async () => pool.end());

  it("binds maintenance delegation to the verified session, exact credential and granted actions", async () => {
    const projectId = randomUUID();
    const organizationId = randomUUID();
    const email = `operator-${projectId}@example.test`;
    const { ownerUserId } = await seedOwnedProject({
      pool,
      projectId,
      organizationId,
      organizationName: "Maintenance operator",
      organizationSlug: organizationId,
      projectName: "App",
      projectSlug: projectId,
      ownerEmail: email
    });
    const tokenId = randomUUID();
    const sessionId = randomUUID();
    const bearer = `dbundle_mem_${randomUUID()}`;
    const hash = (value: string): string => createHash("sha256").update(value).digest("hex");
    await pool.query("UPDATE users SET email_verified_at=now() WHERE id=$1", [ownerUserId]);
    await pool.query(
      `INSERT INTO sessions(id,user_id,organization_id,session_token_hash,auth_method,expires_at)
       VALUES($1,$2,$3,$4,'github_oauth',now()+interval '1 hour')`,
      [sessionId, ownerUserId, organizationId, hash(sessionId)]
    );
    await pool.query(
      `INSERT INTO member_tokens(id,user_id,organization_id,token_hash,label)
       VALUES($1,$2,$3,$4,'Maintenance fixture')`,
      [tokenId, ownerUserId, organizationId, hash(bearer)]
    );
    const operators = createAvailabilityMaintenanceDependencies(db, [email]).operators;
    const input = {
      user_id: ownerUserId,
      session_id: sessionId,
      member_token_id: tokenId,
      actions: ["read" as const]
    };
    await expect(operators.issue(input)).rejects.toThrow(
      "availability_maintenance_operator_authorization_required"
    );
    await pool.query("UPDATE sessions SET auth_method='email_code' WHERE id=$1", [sessionId]);
    const { proof } = await operators.issue(input);
    const authorization = { bearer_token: bearer, proof, action: "read" as const };
    await expect(operators.authorize(authorization)).resolves.toEqual({
      user_id: ownerUserId,
      organization_id: organizationId
    });
    await expect(operators.authorize({ ...authorization, action: "manage" })).resolves.toBeNull();
    await expect(
      operators.authorize({ ...authorization, bearer_token: "another_fixture" })
    ).resolves.toBeNull();
    await expect(
      createOfferOperatorStore(db, [email]).authorize(authorization)
    ).resolves.toBeNull();
    const stored = await pool.query<{ proof_hash: string }>(
      "SELECT proof_hash FROM availability_maintenance_operator_delegations WHERE user_id=$1",
      [ownerUserId]
    );
    expect(stored.rows).toEqual([{ proof_hash: hash(proof) }]);
    await operators.revoke({ user_id: ownerUserId, proof });
    await expect(operators.authorize(authorization)).resolves.toBeNull();
  });

  it("serialises window starts and records the operator who ends one", async () => {
    const user_id = randomUUID();
    const input = {
      actor_user_id: user_id,
      reason: "Planned monitoring maintenance",
      expires_at: new Date(Date.now() + 15_000).toISOString()
    };
    const results = await Promise.allSettled([windows.start(input), windows.start(input)]);
    const winners = results.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : []
    );
    expect(winners).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toMatchObject([
      { reason: { code: "window_overlap" } }
    ]);
    const winner = winners[0]!;
    expect(winner.created_by_user_id).toBe(user_id);
    const endActor = randomUUID();
    const ended = await windows.end({ id: winner.id, actor_user_id: endActor });
    expect(ended.ended_by_user_id).toBe(endActor);
    expect(Date.parse(ended.ended_at!)).toBeLessThan(Date.parse(winner.expires_at));
    await expect(windows.end({ id: winner.id, actor_user_id: endActor })).rejects.toMatchObject({
      code: "window_not_active"
    });
  });

  it("stores suppressed measurements, resumes a fresh streak and rejects a stale writer", async () => {
    const project = randomUUID();
    const organization = randomUUID();
    const { ownerUserId } = await seedOwnedProject({
      pool,
      projectId: project,
      organizationId: organization,
      organizationName: "Availability maintenance",
      organizationSlug: organization,
      projectName: "App",
      projectSlug: project,
      organizationPlan: "business"
    });
    await pool.query("UPDATE users SET email_verified_at=now() WHERE id=$1", [ownerUserId]);
    await createReportDefinitionStore(db).create({
      organization_id: organization,
      initiator: { version: 1, kind: "browser_session", user_id: ownerUserId },
      request_id: randomUUID(),
      definition: {
        name: "Availability",
        cadence: "monthly",
        project_ids: [project],
        recipient_user_ids: [],
        privacy_mode: "restricted",
        source_collection_consent: false,
        schedule: { time: "09:00", timezone: "UTC" },
        enabled: true
      }
    });
    // The second window crosses UTC midnight regardless of the test runner's clock.
    const midnight = new Date();
    midnight.setUTCHours(48, 0, 0, 0);
    const starts = midnight.getTime() - 270_000;
    const end = starts + 60_000;
    const time = (value: number) => new Date(value).toISOString();
    const window = await windows.start({
      actor_user_id: ownerUserId,
      starts_at: time(starts),
      expires_at: time(end),
      reason: "Isolated availability maintenance"
    });
    const check = await checks.createCheckForProjectInOrganization({
      organization_id: organization,
      project_id: project,
      created_by_user_id: ownerUserId,
      name: "Checkout",
      url: "https://checks.example.test/checkout",
      method: "GET",
      expected_status_min: 200,
      expected_status_max: 399,
      timeout_ms: 1000,
      interval_seconds: 60,
      failure_threshold: 2,
      recovery_threshold: 2,
      environment: "production",
      enabled: true,
      now: time(starts - 1000)
    });
    if (typeof check === "string") throw new Error(check);
    const result = {
      status: "timeout" as const,
      http_status: null,
      duration_ms: 1000,
      error_kind: "timeout",
      error_message: "Timed out",
      redirect_count: 0,
      checked_url_host: "checks.example.test",
      checked_url_path: "/checkout",
      checked_url_query: {},
      final_url: "https://checks.example.test/checkout"
    };
    const record = async (started: number, success = false) => {
      const claim = await pool.query<{ claim: string; due: string }>(
        `UPDATE availability_checks SET next_check_at=$2::timestamptz,claimed_at=$2::timestamptz
          WHERE id=$1 RETURNING claimed_at::text AS claim,next_check_at::text AS due`,
        [check.check_id, time(started)]
      );
      return checks.recordCheckExecution({
        check_id: check.check_id,
        started_at: time(started),
        completed_at: time(started + 1000),
        claimed_at: claim.rows[0]!.claim,
        scheduled_for: claim.rows[0]!.due,
        result: success
          ? {
              ...result,
              status: "success",
              http_status: 200,
              error_message: null,
              error_kind: null
            }
          : result
      });
    };
    expect(await record(starts - 1000)).toMatchObject({ emit_failure_event: false });
    const suppressed = await record(starts);
    expect(suppressed).toMatchObject({
      emit_failure_event: false,
      resolve_incident_id: null,
      next_status: "unknown",
      result: { status: "timeout", maintenance_window_id: window.id }
    });
    await expect(
      pool.query(
        `INSERT INTO availability_check_results(
          id,check_id,project_id,started_at,completed_at,duration_ms,status,redirect_count,
          checked_url_host,checked_url_path,final_url)
        VALUES($1,$2,$3,$4,$5,1,'timeout',0,'checks.example.test','/checkout','https://checks.example.test/checkout')`,
        [randomUUID(), check.check_id, project, time(starts), time(starts + 1)]
      )
    ).rejects.toMatchObject({ message: "availability_maintenance_worker_upgrade_required" });
    expect(await record(end)).toMatchObject({ emit_failure_event: false });
    expect(await record(end + 60_000)).toMatchObject({ emit_failure_event: true });
    const rollups = await checks.listDailyRollupsForCheckInOrganization({
      organization_id: organization,
      project_id: project,
      check_id: check.check_id,
      limit: 30
    });
    expect(rollups).toEqual([
      expect.objectContaining({
        total_checks: 3,
        failed_checks: 3,
        maintenance_checks: 1,
        avg_duration_ms: 1000
      })
    ]);

    const metadata = createPostgresMetadataStore(db);
    const observe = (severity: "critical" | "medium", at: number) =>
      metadata.upsertIncident({
        project_id: project,
        environment: "production",
        service_name: "checkout",
        event_type: "request_event",
        fingerprint: check.check_id,
        fingerprint_version: "availability-v1",
        title: "Checkout unavailable",
        severity,
        event_id: randomUUID(),
        occurred_at: time(at)
      });
    const opened = await observe("critical", end + 60_000);
    const incidentId = opened.incident_id;
    await checks.linkIncidentToCheck({
      check_id: check.check_id,
      incident_id: incidentId,
      linked_at: time(end + 60_000)
    });
    const nextStart = end + 120_000;
    const nextEnd = nextStart + 120_000;
    await expect(
      checks.updateCheckForProjectInOrganization({
        organization_id: organization,
        project_id: project,
        check_id: check.check_id,
        incident_severity: "medium",
        now: time(nextStart - 1000)
      })
    ).resolves.toMatchObject({ incident_severity: "medium" });
    expect(await observe("medium", nextStart - 1000)).toMatchObject({
      incident_id: incidentId,
      availability_episode_severity: "critical"
    });
    const nextWindow = await windows.start({
      actor_user_id: ownerUserId,
      starts_at: time(nextStart),
      expires_at: time(nextEnd),
      reason: "Private operator reason for the next window"
    });
    expect(await record(nextStart, true)).toMatchObject({
      resolve_incident_id: null,
      next_status: "failing",
      result: { maintenance_window_id: nextWindow.id }
    });
    expect(await record(midnight.getTime())).toMatchObject({
      emit_failure_event: false,
      resolve_incident_id: null,
      result: { maintenance_window_id: nextWindow.id }
    });
    const publicInput: PublicStatusSource[] = [
      {
        name: "Storefront",
        project_id: project,
        checks: [
          {
            name: "Checkout",
            check_id: check.check_id,
            status: "failing",
            interval_seconds: 60,
            failure_threshold: 2,
            maintenance_active: true,
            rollups: rollups!
          }
        ]
      }
    ];
    const publicView = projectPublicStatus("Store", publicInput, new Date(nextStart), true);
    expect(publicView.projects[0]).toMatchObject({
      current_state: "down",
      maintenance_active: true
    });
    const json = JSON.stringify(publicView);
    for (const privateValue of [
      project,
      check.check_id,
      incidentId,
      nextWindow.id,
      ownerUserId,
      nextWindow.reason
    ]) {
      expect(json).not.toContain(privateValue);
    }
    expect(
      projectPublicStatus("Store", publicInput, new Date(nextStart)).projects[0]
    ).not.toHaveProperty("maintenance_active");
    expect(await record(nextEnd, true)).toMatchObject({
      resolve_incident_id: null,
      next_status: "failing"
    });
    expect(await record(nextEnd + 60_000, true)).toMatchObject({
      resolve_incident_id: incidentId,
      next_status: "passing"
    });
    await expect(
      metadata.resolveIncidentForOrganization({
        organization_id: organization,
        incident_id: incidentId,
        resolved_by_member_id: ownerUserId,
        resolved_at: time(nextEnd + 60_000)
      })
    ).resolves.not.toBeNull();
    expect(await record(nextEnd + 120_000)).toMatchObject({ emit_failure_event: false });
    expect(await record(nextEnd + 180_000)).toMatchObject({
      emit_failure_event: true,
      check: { incident_severity: "medium" }
    });
    expect(await observe("medium", nextEnd + 180_000)).toMatchObject({
      incident_id: incidentId,
      regressed_now: true,
      availability_episode_severity: "medium"
    });
    const days = await checks.listDailyRollupsForCheckInOrganization({
      organization_id: organization,
      project_id: project,
      check_id: check.check_id,
      limit: 30
    });
    expect(days).toMatchObject([
      {
        day: time(nextEnd).slice(0, 10),
        total_checks: 4,
        successful_checks: 2,
        failed_checks: 2,
        maintenance_checks: 1
      },
      {
        day: time(nextStart).slice(0, 10),
        total_checks: 3,
        failed_checks: 3,
        maintenance_checks: 2
      }
    ]);
    const reportDays = await pool.query(
      `SELECT day::text, total_checks, successful_checks, failed_checks, downtime_seconds
       FROM report_availability_days WHERE project_id=$1 AND check_id=$2 ORDER BY day DESC`,
      [project, check.check_id]
    );
    expect(reportDays.rows).toEqual(
      days?.map(({ day, total_checks, successful_checks, failed_checks, downtime_seconds }) => ({
        day,
        total_checks,
        successful_checks,
        failed_checks,
        downtime_seconds
      }))
    );
  });
});
