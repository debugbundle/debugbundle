import { randomUUID } from "node:crypto";
import { getTierCapabilities } from "../../packages/shared-types/src/tier-capabilities.js";

import { expect, it, vi } from "vitest";

import {
  createPostgresAlertDeliveryStore,
  createPostgresMetadataStore
} from "../../packages/storage/src/index.js";
import { createNotificationDailyStore } from "../../packages/storage/src/notification-daily-store.js";
import { createAlertCoverageReader } from "../../packages/storage/src/alert-coverage.js";
import { createPostgresAvailabilityCheckStore } from "../../packages/storage/src/availability-check-store.js";
import { createNotificationPreferencesStore } from "../../packages/storage/src/notification-preferences-store.js";
import { createQueryable, runIntegration } from "../helpers/integration-setup.ts";

import { setupAlertDeliveryIntegration } from "../helpers/alert-delivery-integration.js";

runIntegration("alert admission and coverage", () => {
  const { pool, seedAlertContext } = setupAlertDeliveryIntegration();

  it("shares the last monthly alert unit across direct, short digest and daily admission", async () => {
    const context = await seedAlertContext({ channel: "email", suffix: randomUUID() });
    const directAlertId = randomUUID();
    const tier = getTierCapabilities("free");
    const limit = tier.included_capacity_units * tier.monthly_alert_deliveries;
    await pool.query("UPDATE organizations SET plan='free' WHERE id=$1", [context.organizationId]);
    await pool.query(
      `INSERT INTO alert_rules(id,project_id,created_by_user_id,channel,condition_type,cooldown_seconds,config)
        VALUES($1,$2,$3,'webhook','severity_threshold',0,'{}')`,
      [directAlertId, context.projectId, context.ownerUserId]
    );
    await pool.query(
      `INSERT INTO alert_deliveries(id,alert_id,project_id,incident_id,condition_type,
        dedupe_key,notification_key,channel,status,payload)
        SELECT gen_random_uuid(),$1,$2,$3,'severity_threshold',n::text,n::text,'webhook','delivered','{}'
        FROM generate_series(1,$4::int) n`,
      [directAlertId, context.projectId, context.incidentId, limit - 1]
    );
    const db = createQueryable(pool);
    const alerts = createPostgresAlertDeliveryStore(db);
    const daily = createNotificationDailyStore(db);
    const now = new Date();
    const base = {
      alert_id: context.alertId,
      project_id: context.projectId,
      incident_id: context.incidentId,
      condition_type: "severity_threshold" as const,
      dedupe_key: "severity:high",
      notification_key: context.notificationKey,
      cooldown_seconds: 0,
      enforce_monthly_allowance: true,
      payload: { environment: "production" }
    };
    const deliveries = await Promise.all([
      alerts.createAlertDeliveryIntent({ ...base, alert_id: directAlertId, channel: "webhook" }),
      alerts.queueAlertEmailDigestItem({
        ...base,
        recipient: "alerts@example.com",
        aggregation_window_seconds: 10,
        allow_new_digest: true
      }),
      daily.enqueue({
        ...base,
        recipient: "alerts@example.com",
        occurred_at: now.toISOString(),
        schedule: { time: "09:00", timezone: "UTC" },
        now
      })
    ]);
    expect(
      [deliveries[0].created, deliveries[1].created_digest, deliveries[2].created_delivery].filter(
        Boolean
      )
    ).toHaveLength(1);
  });

  it("allows a short digest to collect a second incident after the account reaches its limit", async () => {
    const context = await seedAlertContext({ channel: "email", suffix: randomUUID() });
    const tier = getTierCapabilities("free");
    const limit = tier.included_capacity_units * tier.monthly_alert_deliveries;
    const secondId = randomUUID();
    await pool.query("UPDATE organizations SET plan='free' WHERE id=$1", [context.organizationId]);
    await pool.query(
      `INSERT INTO incidents(id,project_id,fingerprint,title,severity,first_seen_at,last_seen_at)
        VALUES($1,$2,'second-alert','Second checkout failure','high',now(),now())`,
      [secondId, context.projectId]
    );
    await pool.query(
      `INSERT INTO alert_delivery_usage(kind,delivery_id,project_id,organization_id,admission_id,accounted_at)
        SELECT 'direct',gen_random_uuid(),$1,$2,gen_random_uuid(),now() FROM generate_series(1,$3::int)`,
      [context.projectId, context.organizationId, limit - 1]
    );
    const db = createQueryable(pool);
    const store = createPostgresAlertDeliveryStore(db);
    const request = {
      alert_id: context.alertId,
      project_id: context.projectId,
      condition_type: "severity_threshold" as const,
      dedupe_key: "severity:high",
      notification_key: context.notificationKey,
      cooldown_seconds: 0,
      recipient: "alerts@example.com",
      payload: { environment: "production" },
      aggregation_window_seconds: 300,
      allow_new_digest: true,
      enforce_monthly_allowance: true
    };
    const first = await store.queueAlertEmailDigestItem({
      ...request,
      incident_id: context.incidentId
    });
    const second = await store.queueAlertEmailDigestItem({ ...request, incident_id: secondId });
    expect(first).toMatchObject({ created: true, created_digest: true });
    expect(second).toMatchObject({
      digest_id: first.digest_id,
      created: true,
      created_digest: false,
      monthly_allowance: { used: limit, limit }
    });
    expect((await store.getAlertEmailDigest(first.digest_id!))?.total_incident_count).toBe(2);
  });

  it("matches production across services while legacy rules still match staging", async () => {
    const context = await seedAlertContext({ channel: "email", suffix: `env-${randomUUID()}` });
    const db = createQueryable(pool);
    const metadata = createPostgresMetadataStore(db);
    const fields = {
      organization_id: context.organizationId,
      project_id: context.projectId,
      created_by_user_id: context.ownerUserId,
      channel: "email" as const,
      condition_type: "new_incident" as const,
      cooldown_seconds: 0,
      config: { to: "alerts@example.com" },
      is_enabled: true
    };
    const legacy = await metadata.createAlertForOrganization(fields);
    const scoped = await metadata.createAlertForOrganization({
      ...fields,
      environments: ["production"]
    });
    const store = createPostgresAlertDeliveryStore(db);
    const matches = async (service_name: string, environment: string) =>
      (
        await store.listMatchingAlerts({
          project_id: context.projectId,
          condition_type: "new_incident",
          severity: "high",
          service_name,
          environment
        })
      ).map((rule) => rule.alert_id);
    expect(await matches("api", "production")).toEqual(
      expect.arrayContaining([legacy?.alert_id, scoped?.alert_id])
    );
    expect(await matches("worker", "production")).toEqual(
      expect.arrayContaining([legacy?.alert_id, scoped?.alert_id])
    );
    expect(await matches("worker", "staging")).toEqual([legacy?.alert_id]);
    expect(await matches("worker", "unknown")).toEqual([legacy?.alert_id]);
  });

  it("drops the staged members of a pending short digest after narrowing the rule", async () => {
    const context = await seedAlertContext({
      channel: "email",
      suffix: `digest-env-${randomUUID()}`
    });
    const db = createQueryable(pool);
    const metadata = createPostgresMetadataStore(db);
    const store = createPostgresAlertDeliveryStore(db);
    const stagingIncidentId = randomUUID();
    await pool.query(
      `INSERT INTO incidents(id, project_id, environment, fingerprint, fingerprint_version,
        title, severity, status, first_seen_at, last_seen_at, occurrence_count)
        VALUES ($1, $2, 'staging', 'staging-fp', 'v1', 'Staging issue', 'high', 'open', now(), now(), 1)`,
      [stagingIncidentId, context.projectId]
    );
    async function enqueue(incident_id: string, environment: string) {
      return store.queueAlertEmailDigestItem({
        alert_id: context.alertId,
        project_id: context.projectId,
        incident_id,
        condition_type: "severity_threshold",
        dedupe_key: environment,
        notification_key: environment,
        cooldown_seconds: 0,
        recipient: "alerts@example.com",
        payload: { environment },
        aggregation_window_seconds: 10,
        allow_new_digest: true
      });
    }

    const production = await enqueue(context.incidentId, "production");
    const staging = await enqueue(stagingIncidentId, "staging");
    expect(production.digest_id).not.toBeNull();
    expect(staging.digest_id).toBe(production.digest_id);
    const digestId = production.digest_id!;
    expect((await store.getAlertEmailDigest(digestId))?.total_incident_count).toBe(2);
    const daily = createNotificationDailyStore(db);
    const beforeWindow = new Date("2026-11-27T08:00:00Z");
    for (const incidentId of [context.incidentId, stagingIncidentId]) {
      await daily.enqueue({
        alert_id: context.alertId,
        incident_id: incidentId,
        project_id: context.projectId,
        recipient: "alerts@example.com",
        occurred_at: beforeWindow.toISOString(),
        schedule: { time: "09:00", timezone: "UTC" },
        now: beforeWindow
      });
    }
    const batch = await daily.claim(new Date("2026-11-27T09:01:00Z"));
    if (batch === null) throw new Error("missing_daily_claim");
    expect(await daily.listItems(batch, null)).toHaveLength(2);
    const revision = await daily.policyRevision(batch);

    const updated = await metadata.updateAlertForOrganization({
      organization_id: context.organizationId,
      project_id: context.projectId,
      alert_id: context.alertId,
      actor_user_id: context.ownerUserId,
      actor_role: "owner",
      environments: ["production"]
    });
    expect(updated?.environments).toEqual(["production"]);
    const digest = await store.getAlertEmailDigest(digestId);
    expect(digest?.items.map((item) => item.incident_id)).toEqual([context.incidentId]);
    expect(digest?.total_incident_count).toBe(1);
    expect(await daily.policyRevision(batch)).not.toBe(revision);
    expect((await daily.listItems(batch, null)).map((item) => item.incident_id)).toEqual([
      context.incidentId
    ]);
    expect((await enqueue(stagingIncidentId, "staging")).created).toBe(false);
    expect(
      await store.canDispatchDirectAlert?.({
        alert_id: context.alertId,
        project_id: context.projectId,
        environment: "staging"
      })
    ).toBe(false);
  });

  it("previews outage rules without signing a legacy webhook or generating delivery work", async () => {
    const context = await seedAlertContext({
      channel: "webhook",
      suffix: `preview-${randomUUID()}`
    });
    const db = createQueryable(pool);
    const coverageReader = createAlertCoverageReader(db, createNotificationPreferencesStore(db), {
      getSlackDestinationForOrganization: vi.fn().mockResolvedValue(null)
    });
    await pool.query(
      "UPDATE alert_rules SET environments=ARRAY['production'],severity_min='critical' WHERE id=$1",
      [context.alertId]
    );
    const query = {
      project_id: context.projectId,
      organization_id: context.organizationId,
      service: "",
      environment: "production",
      severity: "critical" as const,
      availability: "true" as const
    };
    const production = await coverageReader(query);
    expect(production.complete).toBe(true);
    expect(production.new_incident.webhook).toBe("configured");
    expect(production.incident_regressed.webhook).toBe("configured");
    expect((await coverageReader({ ...query, environment: "staging" })).new_incident.webhook).toBe(
      "unconfigured"
    );
    expect((await coverageReader({ ...query, severity: "high" })).incident_regressed.webhook).toBe(
      "unconfigured"
    );
    const checks = createPostgresAvailabilityCheckStore(db);
    await expect(
      checks.createCheckForProjectInOrganization({
        organization_id: context.organizationId,
        project_id: context.projectId,
        created_by_user_id: context.ownerUserId,
        name: "Checkout",
        url: "https://checks.example.test/checkout",
        method: "GET",
        environment: "production",
        incident_severity: "critical",
        expected_status_min: 200,
        expected_status_max: 399,
        interval_seconds: 60,
        timeout_ms: 1000,
        failure_threshold: 2,
        recovery_threshold: 2,
        enabled: true,
        now: new Date().toISOString()
      })
    ).resolves.toMatchObject({ incident_severity: "critical" });
    const rules = await pool.query("SELECT id FROM alert_rules WHERE project_id=$1", [
      context.projectId
    ]);
    expect(rules.rows).toEqual([{ id: context.alertId }]);
    const rule = await pool.query("SELECT signing_secret FROM alert_rules WHERE id=$1", [
      context.alertId
    ]);
    expect(rule.rows[0]).toEqual({ signing_secret: null });
    const delivery = await pool.query("SELECT 1 FROM alert_deliveries WHERE alert_id=$1", [
      context.alertId
    ]);
    expect(delivery.rows).toHaveLength(0);
    const alerts = createPostgresAlertDeliveryStore(db);
    for (const lifecycle_event of ["new_incident", "incident_regressed"] as const) {
      const match = {
        project_id: context.projectId,
        service_name: "",
        severity: "critical" as const,
        condition_type: "severity_threshold" as const,
        lifecycle_event
      };
      expect(await alerts.listMatchingAlerts({ ...match, environment: "staging" })).toHaveLength(0);
      expect(
        await alerts.listMatchingAlerts({ ...match, environment: "production" })
      ).toMatchObject([{ alert_id: context.alertId }]);
    }
  });
});
