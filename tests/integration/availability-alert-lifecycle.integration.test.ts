import { randomUUID } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { processNextAvailabilityCheck } from "../../apps/worker/src/availability-checks.js";
import { createDurableWorkerQueue } from "../../apps/worker/src/durable-queue.js";
import { processNextEvaluateAlertsJob } from "../../apps/worker/src/processor-alerts.js";
import { processNextBuildBundleJob } from "../../apps/worker/src/processor-bundles.js";
import { BundleV1Schema } from "../../packages/shared-types/src/index.js";
import { createAlertCoverageReader } from "../../packages/storage/src/alert-coverage.js";
import { createPostgresAvailabilityCheckStore } from "../../packages/storage/src/availability-check-store.js";
import { createAvailabilityNetworkVerifier } from "../../packages/storage/src/availability-network-verification.js";
import { fetchGuardedOutbound } from "../../packages/storage/src/alert-outbound-guard.js";
import {
  buildBundleObjectKey,
  createPostgresAlertDeliveryStore,
  createPostgresMetadataStore,
  executeAvailabilityCheck
} from "../../packages/storage/src/index.js";
import { createNotificationPreferencesStore } from "../../packages/storage/src/notification-preferences-store.js";
import { setupAlertDeliveryIntegration } from "../helpers/alert-delivery-integration.js";
import {
  bootstrapStorageAndCreateBucket,
  createQueryable,
  createS3AdminClient,
  createTestObjectStore,
  createTestQueue,
  runIntegration
} from "../helpers/integration-setup.js";

// Simulate customer and reference observations. Persistence and delivery admission are real.
vi.mock("../../packages/storage/src/alert-outbound-guard.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../packages/storage/src/alert-outbound-guard.js")>()),
  fetchGuardedOutbound: vi.fn()
}));
vi.mock("../../packages/storage/src/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../packages/storage/src/index.js")>()),
  executeAvailabilityCheck: vi.fn()
}));

runIntegration("availability outage notification lifecycle", () => {
  const { pool, seedAlertContext } = setupAlertDeliveryIntegration();
  const db = createQueryable(pool);
  const objects = createTestObjectStore();
  const admin = createS3AdminClient();
  const queue = createDurableWorkerQueue(db, createTestQueue());
  beforeAll(() => bootstrapStorageAndCreateBucket(pool, admin));
  afterAll(async () => {
    admin.destroy();
    await queue.close();
  });

  it("matches the preview, persists the outage bundle and charges one delivery across retry and a narrowed rule", async () => {
    const f = await seedAlertContext({ channel: "webhook", suffix: randomUUID() });
    const metadata = createPostgresMetadataStore(db);
    const checks = createPostgresAvailabilityCheckStore(db);
    const rules = createPostgresAlertDeliveryStore(db);
    const scope = { organization_id: f.organizationId, project_id: f.projectId };
    const edit = (environments: string[]) =>
      metadata.updateAlertForOrganization({
        ...scope,
        actor_user_id: f.ownerUserId,
        actor_role: "owner",
        alert_id: f.alertId,
        severity_min: "critical",
        environments
      });
    await edit(["production"]);
    const coverage = createAlertCoverageReader(db, createNotificationPreferencesStore(db), {
      getSlackDestinationForOrganization: vi.fn().mockResolvedValue(null)
    });
    const preview = (environment: string) =>
      coverage({
        ...scope,
        environment,
        service: "",
        severity: "critical",
        availability: "true"
      });
    expect(await preview("production")).toMatchObject({
      new_incident: { webhook: "configured" },
      incident_regressed: { webhook: "configured" }
    });
    expect(await preview("staging")).toMatchObject({
      new_incident: { webhook: "unconfigured" },
      incident_regressed: { webhook: "unconfigured" }
    });
    const url = "https://checkout.example.test/health";
    const check = await checks.createCheckForProjectInOrganization({
      ...scope,
      created_by_user_id: f.ownerUserId,
      name: "Checkout",
      url,
      method: "GET",
      environment: "production",
      incident_severity: "critical",
      enabled: true,
      expected_status_min: 200,
      expected_status_max: 399,
      timeout_ms: 1000,
      interval_seconds: 60,
      failure_threshold: 1,
      recovery_threshold: 1,
      now: new Date().toISOString()
    });
    if (typeof check === "string") throw new Error(check);
    expect(
      (await pool.query("SELECT id FROM alert_rules WHERE project_id=$1", [f.projectId])).rows
    ).toEqual([{ id: f.alertId }]);
    const verifyNetworkResult = createAvailabilityNetworkVerifier(["https://one.example/", "https://two.example/"]);
    const reference = vi.mocked(fetchGuardedOutbound);
    const poll = async (healthy: boolean) => {
      vi.mocked(executeAvailabilityCheck).mockResolvedValueOnce({
        status: healthy ? "success" : "timeout",
        http_status: healthy ? 200 : null,
        duration_ms: healthy ? 5 : 1000,
        redirect_count: 0,
        error_kind: healthy ? null : "timeout",
        error_message: healthy ? null : "Timed out",
        checked_url_host: "checkout.example.test",
        checked_url_path: "/health",
        checked_url_query: {},
        final_url: url
      });
      await pool.query(
        "UPDATE availability_checks SET next_check_at=now()-interval '1 minute' WHERE id=$1",
        [check.check_id]
      );
      const result = await processNextAvailabilityCheck({
        availabilityCheckStore: checks,
        verifyNetworkResult,
        incidentStore: metadata,
        incidentLifecycle: metadata,
        queue,
        objectStore: objects,
        lifecycleWebhookPublisher: { publish: vi.fn() }
      });
      expect(result.processed).toBe(true);
    };
    const readIncident = async () =>
      (
        await pool.query<{ id: string; severity: string; status: string }>(
          `SELECT i.id,i.severity,i.status FROM incidents i JOIN availability_checks c
       ON c.linked_incident_id=i.id WHERE c.id=$1`,
          [check.check_id]
        )
      ).rows[0]!;
    const bundle = async (incidentId: string) => {
      const result = await processNextBuildBundleJob({
        queue,
        incidentStore: metadata,
        objectStore: objects
      });
      await queue.ackClaimedJobs(result);
      expect(result.processed).toBe(true);
      const raw = await objects.getObject({ key: buildBundleObjectKey(f.projectId, incidentId) });
      return BundleV1Schema.parse(JSON.parse(gunzipSync(raw).toString("utf8")));
    };
    const deliver = vi
      .fn()
      .mockRejectedValueOnce(new Error("test_sink_unavailable"))
      .mockResolvedValue(undefined);
    const drainAlerts = async () => {
      for (let attempt = 0; attempt < 12; attempt++) {
        try {
          const result = await processNextEvaluateAlertsJob({
            queue,
            alertStore: rules,
            atomicMonthlyAlertAdmission: true,
            alertTransport: { deliver }
          });
          await queue.ackClaimedJobs(result);
          if (!result.processed) return;
        } catch (error) {
          expect(error).toMatchObject({ message: "alert_delivery_transport_failed" });
          const job = queue.getActiveJobId?.();
          if (!job) throw new Error("missing_delivery_retry_job");
          await queue.failClaimedJobs();
          await pool.query(
            "UPDATE worker_jobs SET available_at=now() WHERE id=$1 AND project_id=$2",
            [job, f.projectId]
          );
        }
      }
      throw new Error("alert_queue_did_not_drain");
    };
    reference.mockRejectedValue(new Error("ENETUNREACH"));
    await poll(false);
    expect(await readIncident()).toBeUndefined();
    expect(await checks.listDailyRollupsForCheckInOrganization({ ...scope, check_id: check.check_id, limit: 1 })).toEqual([]);
    expect(await checks.listResultsForCheckInOrganization({ ...scope, check_id: check.check_id, limit: 1 }))
      .toMatchObject([{ status: "internal_error", error_kind: "monitor_network_unverified" }]);
    await drainAlerts();
    expect(deliver).not.toHaveBeenCalled();

    reference.mockResolvedValue(new Response(null, { status: 405 }));
    await poll(false);
    const opened = await readIncident();
    expect(opened).toMatchObject({ severity: "critical", status: "open" });
    expect((await bundle(opened.id)).signal.severity).toBe(opened.severity);
    await drainAlerts();
    expect(deliver).toHaveBeenCalledTimes(2);
    const first = deliver.mock.calls[0]![0] as { delivery_id: string };
    expect(deliver).toHaveBeenLastCalledWith(
      expect.objectContaining({
        delivery_id: first.delivery_id,
        incident_id: opened.id,
        payload: expect.objectContaining({ severity: opened.severity })
      })
    );
    reference.mockRejectedValue(new Error("ENETUNREACH"));
    await poll(false);
    expect(await readIncident()).toEqual(opened);
    expect(await checks.listDailyRollupsForCheckInOrganization({ ...scope, check_id: check.check_id, limit: 1 }))
      .toMatchObject([{ total_checks: 1, failed_checks: 1 }]);
    reference.mockResolvedValue(new Response(null, { status: 405 }));
    await poll(true);
    expect(
      (await pool.query("SELECT status FROM incidents WHERE id=$1", [opened.id])).rows
    ).toEqual([{ status: "resolved" }]);
    await poll(false);
    expect(await readIncident()).toEqual({ ...opened, status: "regressed" });
    expect((await bundle(opened.id)).summary.severity).toBe(opened.severity);
    await edit(["staging"]);
    expect((await preview("production")).incident_regressed.webhook).toBe("unconfigured");
    await drainAlerts();
    expect(deliver).toHaveBeenCalledTimes(2);
    expect(
      (await pool.query("SELECT id,status FROM alert_deliveries WHERE alert_id=$1", [f.alertId]))
        .rows
    ).toEqual([{ id: first.delivery_id, status: "delivered" }]);
    expect(
      (
        await pool.query("SELECT 1 FROM alert_delivery_usage WHERE organization_id=$1", [
          f.organizationId
        ])
      ).rowCount
    ).toBe(1);
  });
});
