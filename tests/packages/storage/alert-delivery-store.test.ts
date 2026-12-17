import { describe, expect, it, vi } from "vitest";

import {
  buildRegressionAlertDedupeKey,
  buildSeverityThresholdDedupeKey
} from "../../../packages/storage/src/alert-lifecycle.js";
import { createPostgresAlertDeliveryStore } from "../../../packages/storage/src/alert-delivery-store.js";
import type { Queryable } from "../../../packages/storage/src/types.js";

describe("alert delivery store", () => {
  it.each(["direct", "email"] as const)(
    "takes one transaction even when %s delivery uses a savepoint-capable queryable",
    async (channel) => {
      const query = vi.fn().mockResolvedValue({ rows: [] });
      let transactions = 0;
      const db: Queryable = {
        query,
        async transaction(callback) {
          if (++transactions > 1) throw new Error("unexpected_nested_transaction");
          return callback(db);
        }
      };
      const store = createPostgresAlertDeliveryStore(db);
      const input = {
        alert_id: "00000000-0000-4000-8000-000000000001",
        project_id: "project",
        incident_id: "incident",
        condition_type: "new_incident" as const,
        dedupe_key: "new_incident",
        notification_key: "resource",
        cooldown_seconds: 300,
        payload: {}
      };
      if (channel === "direct") {
        await store.createAlertDeliveryIntent({
          ...input,
          channel: "webhook",
          coalescing_key: "burst",
          coalescing_window_seconds: 10
        });
      } else {
        await store.queueAlertEmailDigestItem({
          ...input,
          recipient: "ops@example.com",
          aggregation_window_seconds: 10,
          allow_new_digest: true
        });
      }
      expect(transactions).toBe(1);
      expect(query.mock.calls[0]![0]).toContain("SELECT pg_advisory_xact_lock");
      expect(query.mock.calls.at(-1)![0]).toContain("INSERT INTO alert_");
    }
  );

  it("keeps new-incident keys compatible and gives each regression a replay-stable key", () => {
    expect(
      buildSeverityThresholdDedupeKey({ severity: "high", lifecycleEvent: "new_incident" })
    ).toBe("severity_threshold:high");
    expect(
      buildSeverityThresholdDedupeKey({
        severity: "high",
        lifecycleEvent: "incident_regressed",
        transitionId: "evt_1"
      })
    ).toBe("severity_threshold:high:incident_regressed:evt_1");
    expect(
      buildSeverityThresholdDedupeKey({
        severity: "high",
        lifecycleEvent: "incident_regressed",
        transitionId: "evt_2"
      })
    ).toBe("severity_threshold:high:incident_regressed:evt_2");
    expect(
      buildRegressionAlertDedupeKey({ conditionType: "incident_regressed", transitionId: "evt_1" })
    ).toBe("incident_regressed:evt_1");
    expect(
      buildRegressionAlertDedupeKey({
        conditionType: "regression_after_deploy",
        transitionId: "evt_1"
      })
    ).toBe("regression_after_deploy:evt_1");
    expect(() =>
      buildSeverityThresholdDedupeKey({ severity: "high", lifecycleEvent: "incident_regressed" })
    ).toThrow("alert_regression_transition_id_required");
  });

  it("lists matching enabled alerts for a project condition with service and severity filtering", async (): Promise<void> => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          alert_id: "alt_1",
          project_id: "proj_123",
          created_by_user_id: "usr_123",
          service_id: null,
          channel: "webhook",
          signing_secret: "existing-key",
          webhook_payload_version: 0,
          condition_type: "severity_threshold",
          severity_min: "medium",
          severity_lifecycle_scope: "both",
          cooldown_seconds: 0,
          config: { target_url: "https://hooks.example.test/alerts" },
          is_enabled: true,
          created_at: "2026-03-15T00:00:00.000Z",
          updated_at: "2026-03-15T00:00:00.000Z"
        }
      ]
    });

    const store = createPostgresAlertDeliveryStore({ query });
    const alerts = await store.listMatchingAlerts({
      project_id: "proj_123",
      condition_type: "severity_threshold",
      service_name: "checkout-api",
      environment: "production",
      severity: "high",
      lifecycle_event: "new_incident"
    });

    expect(alerts).toEqual([
      {
        alert_id: "alt_1",
        project_id: "proj_123",
        created_by_user_id: "usr_123",
        service_id: null,
        channel: "webhook",
        signing_secret: "existing-key",
        webhook_payload_version: 0,
        condition_type: "severity_threshold",
        severity_min: "medium",
        severity_lifecycle_scope: "both",
        cooldown_seconds: 0,
        config: { target_url: "https://hooks.example.test/alerts" },
        is_enabled: true,
        created_at: "2026-03-15T00:00:00.000Z",
        updated_at: "2026-03-15T00:00:00.000Z"
      }
    ]);
    expect(query).toHaveBeenCalledOnce();
  });

  it("upgrades a legacy rule with its persisted concurrent winner key without changing its payload version", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          {
            alert_id: "legacy",
            project_id: "project",
            channel: "webhook",
            condition_type: "new_incident",
            severity_min: null,
            cooldown_seconds: 0,
            config: {},
            signing_secret: null,
            webhook_payload_version: 0
          }
        ]
      })
      .mockResolvedValueOnce({ rows: [{ signing_secret: "concurrent-winner" }] });
    const alerts = await createPostgresAlertDeliveryStore({ query }).listMatchingAlerts({
      project_id: "project",
      condition_type: "new_incident",
      service_name: "api",
      environment: "prod",
      severity: "high",
      lifecycle_event: "new_incident"
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      signing_secret: "concurrent-winner",
      webhook_payload_version: 0
    });
    expect(query.mock.calls[1]?.[1]).toEqual([
      "legacy",
      "project",
      expect.stringMatching(/^dbundle_asec_[A-Za-z0-9_-]{43}$/)
    ]);
  });

  it("does not deliver a legacy rule removed while provisioning its key", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          {
            alert_id: "removed",
            project_id: "project",
            channel: "webhook",
            condition_type: "new_incident",
            severity_min: null,
            cooldown_seconds: 0,
            config: {},
            signing_secret: null,
            webhook_payload_version: 0
          }
        ]
      })
      .mockResolvedValueOnce({ rows: [] });
    expect(
      await createPostgresAlertDeliveryStore({ query }).listMatchingAlerts({
        project_id: "project",
        condition_type: "new_incident",
        service_name: "api",
        environment: "prod",
        severity: "high",
        lifecycle_event: "new_incident"
      })
    ).toEqual([]);
  });

  it("filters severity-threshold alerts by configured lifecycle scope", async (): Promise<void> => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          alert_id: "alt_new",
          project_id: "proj_123",
          created_by_user_id: "usr_123",
          service_id: null,
          organization_plan: "team",
          channel: "email",
          condition_type: "severity_threshold",
          severity_min: "high",
          severity_lifecycle_scope: "new_incident",
          cooldown_seconds: 0,
          config: { to: "new@example.com" },
          is_enabled: true,
          created_at: "2026-03-15T00:00:00.000Z",
          updated_at: "2026-03-15T00:00:00.000Z"
        },
        {
          alert_id: "alt_regressed",
          project_id: "proj_123",
          created_by_user_id: "usr_123",
          service_id: null,
          organization_plan: "team",
          channel: "email",
          condition_type: "severity_threshold",
          severity_min: "high",
          severity_lifecycle_scope: "incident_regressed",
          cooldown_seconds: 0,
          config: { to: "regressed@example.com" },
          is_enabled: true,
          created_at: "2026-03-15T00:00:00.000Z",
          updated_at: "2026-03-15T00:00:00.000Z"
        },
        {
          alert_id: "alt_both",
          project_id: "proj_123",
          created_by_user_id: "usr_123",
          service_id: null,
          organization_plan: "team",
          channel: "email",
          condition_type: "severity_threshold",
          severity_min: "high",
          severity_lifecycle_scope: "both",
          cooldown_seconds: 0,
          config: { to: "both@example.com" },
          is_enabled: true,
          created_at: "2026-03-15T00:00:00.000Z",
          updated_at: "2026-03-15T00:00:00.000Z"
        }
      ]
    });

    const store = createPostgresAlertDeliveryStore({ query });
    const alerts = await store.listMatchingAlerts({
      project_id: "proj_123",
      condition_type: "severity_threshold",
      service_name: "checkout-api",
      environment: "production",
      severity: "high",
      lifecycle_event: "incident_regressed"
    });

    expect(alerts.map((alert) => alert.alert_id)).toEqual(["alt_regressed", "alt_both"]);
  });

  it("creates deduplicated alert delivery intents", async (): Promise<void> => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ delivery_id: "ad_123", created: true }] })
      .mockResolvedValueOnce({ rows: [] });

    const store = createPostgresAlertDeliveryStore({ query });

    const created = await store.createAlertDeliveryIntent({
      alert_id: "alt_123",
      project_id: "proj_123",
      incident_id: "inc_123",
      condition_type: "new_incident",
      dedupe_key: "new_incident",
      notification_key: "new_incident",
      cooldown_seconds: 0,
      channel: "webhook",
      payload: { incident_id: "inc_123" }
    });
    const duplicate = await store.createAlertDeliveryIntent({
      alert_id: "alt_123",
      project_id: "proj_123",
      incident_id: "inc_123",
      condition_type: "new_incident",
      dedupe_key: "new_incident",
      notification_key: "new_incident",
      cooldown_seconds: 0,
      channel: "webhook",
      payload: { incident_id: "inc_123" }
    });

    expect(created).toEqual({ delivery_id: "ad_123", created: true });
    expect(duplicate).toEqual({ delivery_id: null, created: false });
    expect(query.mock.calls[0]?.[0]).toContain("hashtext(($2::uuid)::text)");
    expect(query.mock.calls[0]?.[0]).toContain("WHERE alert_id = $2::uuid");
    expect(query.mock.calls[0]?.[0]).toContain("WHERE items.alert_id = $2::uuid");
  });

  it("suppresses slack alerts when the current plan no longer allows Slack", async (): Promise<void> => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          alert_id: "alt_1",
          project_id: "proj_123",
          created_by_user_id: "usr_123",
          service_id: null,
          organization_plan: "free",
          channel: "slack",
          condition_type: "severity_threshold",
          severity_min: "medium",
          severity_lifecycle_scope: "both",
          cooldown_seconds: 0,
          config: { slack_destination_id: "sd_123" },
          is_enabled: true,
          created_at: "2026-03-15T00:00:00.000Z",
          updated_at: "2026-03-15T00:00:00.000Z"
        }
      ]
    });

    const store = createPostgresAlertDeliveryStore({ query });
    const alerts = await store.listMatchingAlerts({
      project_id: "proj_123",
      condition_type: "severity_threshold",
      service_name: "checkout-api",
      environment: "production",
      severity: "high"
    });

    expect(alerts).toEqual([]);
  });

  it("queues email digest items and reports whether a new digest was created", async (): Promise<void> => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [{ digest_id: "dig_123", created: true, created_digest: true }]
    });

    const store = createPostgresAlertDeliveryStore({ query });

    const result = await store.queueAlertEmailDigestItem({
      alert_id: "alt_123",
      project_id: "proj_123",
      incident_id: "inc_123",
      condition_type: "new_incident",
      dedupe_key: "new_incident",
      notification_key: "new_incident",
      cooldown_seconds: 0,
      recipient: "team@example.com",
      payload: { incident_id: "inc_123" },
      aggregation_window_seconds: 10,
      allow_new_digest: true
    });

    expect(result).toEqual({
      digest_id: "dig_123",
      created: true,
      created_digest: true
    });
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0]?.[0]).toContain("WITH cooldown_lock AS");
    expect(query.mock.calls[0]?.[0]).toContain("hashtext(($5::uuid)::text)");
    expect(query.mock.calls[0]?.[0]).toContain("WHERE alert_id = $5::uuid");
    expect(query.mock.calls[0]?.[0]).toContain("WHERE items.alert_id = $5::uuid");
    expect(query.mock.calls[0]?.[0]).toContain("WHERE $12::boolean = true");
    expect(query.mock.calls[0]?.[0]).toContain("DO UPDATE SET\n              updated_at = now()");
    expect(query.mock.calls[0]?.[0]).not.toContain("BEGIN");
    expect(query.mock.calls[0]?.[1]?.[9]).toBe(JSON.stringify({ incident_id: "inc_123" }));
    expect(query.mock.calls[0]?.[1]?.[11]).toBe(true);
  });

  it("does not create a new digest when quota is exhausted and no pending digest exists", async (): Promise<void> => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [{ digest_id: null, created: false, created_digest: false }]
    });

    const store = createPostgresAlertDeliveryStore({ query });

    const result = await store.queueAlertEmailDigestItem({
      alert_id: "alt_123",
      project_id: "proj_123",
      incident_id: "inc_123",
      condition_type: "new_incident",
      dedupe_key: "new_incident",
      notification_key: "new_incident",
      cooldown_seconds: 0,
      recipient: "team@example.com",
      payload: { incident_id: "inc_123" },
      aggregation_window_seconds: 10,
      allow_new_digest: false
    });

    expect(result).toEqual({
      digest_id: null,
      created: false,
      created_digest: false
    });
  });

  it("claims due email digests and loads them with ordered items", async (): Promise<void> => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ digest_id: "dig_123" }] })
      .mockResolvedValueOnce({
        rows: [
          {
            digest_id: "dig_123",
            project_id: "proj_123",
            recipient: "team@example.com",
            status: "pending",
            next_attempt_at: "2026-05-17T10:00:10.000Z",
            claimed_at: "2026-05-17T10:00:11.000Z",
            last_error: null,
            delivered_at: null,
            created_at: "2026-05-17T10:00:00.000Z",
            updated_at: "2026-05-17T10:00:11.000Z"
          }
        ]
      })
      .mockResolvedValueOnce({
        rows: [
          {
            item_id: "item_1",
            digest_id: "dig_123",
            alert_id: "alt_1",
            project_id: "proj_123",
            incident_id: "inc_1",
            condition_type: "new_incident",
            condition_types: ["new_incident", "error_spike"],
            dedupe_key: "new_incident",
            notification_key: "new_incident",
            payload: { incident_id: "inc_1" },
            total_incident_count: 100,
            created_at: "2026-05-17T10:00:00.000Z"
          }
        ]
      });

    const store = createPostgresAlertDeliveryStore({ query });

    await expect(store.claimDueAlertEmailDigests(10)).resolves.toEqual([{ digest_id: "dig_123" }]);
    await expect(store.getAlertEmailDigest("dig_123")).resolves.toEqual({
      digest: {
        digest_id: "dig_123",
        project_id: "proj_123",
        recipient: "team@example.com",
        status: "pending",
        next_attempt_at: "2026-05-17T10:00:10.000Z",
        claimed_at: "2026-05-17T10:00:11.000Z",
        last_error: null,
        delivered_at: null,
        created_at: "2026-05-17T10:00:00.000Z",
        updated_at: "2026-05-17T10:00:11.000Z"
      },
      total_incident_count: 100,
      items: [
        {
          item_id: "item_1",
          digest_id: "dig_123",
          alert_id: "alt_1",
          project_id: "proj_123",
          incident_id: "inc_1",
          condition_type: "new_incident",
          condition_types: ["new_incident", "error_spike"],
          dedupe_key: "new_incident",
          notification_key: "new_incident",
          payload: { incident_id: "inc_1" },
          created_at: "2026-05-17T10:00:00.000Z"
        }
      ]
    });
    expect(String(query.mock.calls[2]?.[0])).toContain("LIMIT 25");
    expect(String(query.mock.calls[2]?.[0])).toContain("DISTINCT ON (items.incident_id)");
    expect(String(query.mock.calls[2]?.[0])).toContain("GROUP BY incident_id");
    expect(String(query.mock.calls[2]?.[0])).toContain("occurrence_context_variants");
    expect(String(query.mock.calls[2]?.[0])).toContain("items.payload - 'occurrence_context'");
  });

  it("marks alert deliveries and email digests delivered or failed", async (): Promise<void> => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ status: "delivered" }] })
      .mockResolvedValueOnce({ rows: [{ status: "failed" }] })
      .mockResolvedValueOnce({ rows: [{ status: "delivered" }] });

    const store = createPostgresAlertDeliveryStore({ query });
    const delivered = await store.markAlertDeliveryResult({
      delivery_id: "ad_123",
      delivered: true,
      error_message: null
    });
    const failed = await store.markAlertDeliveryResult({
      delivery_id: "ad_124",
      delivered: false,
      error_message: "alert_channel_not_supported:webhook"
    });
    const digestDelivered = await store.markAlertEmailDigestResult({
      digest_id: "dig_123",
      delivered: true,
      error_message: null
    });

    expect(delivered).toEqual({ status: "delivered" });
    expect(failed).toEqual({ status: "failed" });
    expect(digestDelivered).toEqual({ status: "delivered" });
  });
});
