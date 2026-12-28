import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  buildIncidentContextRecord,
  createPostgresBillingStore,
  createPostgresMetadataStore,
  createPostgresNoiseShieldStore,
  pruneExpiredOperationalRecords,
  resolveAuditLogRetentionDays,
  sealSigningSecret,
  unsealSigningSecret,
  type Queryable
} from "../../../packages/storage/src/index.js";
import { PROJECT_MERGE_TABLE_DISPOSITIONS } from "../../../packages/storage/src/project-merge-inventory.js";

describe("core storage efficiency, context events, and secret sealing", () => {
  it("seals and unseals webhook/alert signing secrets with AES-256-GCM when key is configured", () => {
    const key = randomBytes(32).toString("base64url");
    const plaintext = "dbundle_whsec_super_secret_value_123456";
    const sealed = sealSigningSecret(plaintext, key);

    expect(sealed.ciphertext).toMatch(/^encv1\./);
    expect(sealed.legacyValue).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(sealed.legacyValue).not.toContain(plaintext);
    expect(
      unsealSigningSecret(
        {
          signing_secret_ciphertext: sealed.ciphertext,
          signing_secret: sealed.legacyValue
        },
        key
      )
    ).toBe(plaintext);

    // Pre-existing legacy plaintext rows continue working during expand/contract rollout.
    expect(
      unsealSigningSecret({
        signing_secret_ciphertext: null,
        signing_secret: "legacy_plaintext_secret"
      })
    ).toBe("legacy_plaintext_secret");
  });

  it("reads targeted single-meter raw ingestion allowance without computing all 6 billing meters", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          {
            plan: "solo",
            stripe_customer_id: "cus_1",
            additional_capacity_units: 0,
            billing_state: "active"
          }
        ]
      })
      .mockResolvedValueOnce({ rows: [{ raw_ingested_events: 42 }] });

    const store = createPostgresBillingStore({ query });
    const allowance = await store.getRawIngestionAllowanceForOrganization!({
      organization_id: "org_1",
      now: "2026-12-25T10:00:00.000Z"
    });

    expect(allowance).toMatchObject({
      plan: "solo",
      used: 42
    });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("batches noise shield daily stats updates into a single UNNEST query", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const store = createPostgresNoiseShieldStore({ query });

    await store.recordNoiseShieldEventsBatch!([
      {
        project_id: "00000000-0000-4000-8000-000000000001",
        shield_key: "filter_bots_and_crawlers",
        outcome: "dropped",
        sample_title: "Bot probe 1",
        matched_at: "2026-12-25T10:00:00.000Z"
      },
      {
        project_id: "00000000-0000-4000-8000-000000000001",
        shield_key: "filter_bots_and_crawlers",
        outcome: "dropped",
        sample_title: "Bot probe 2",
        matched_at: "2026-12-25T10:01:00.000Z",
        count: 5
      }
    ]);

    expect(query).toHaveBeenCalledTimes(1);
    const params = query.mock.calls[0]?.[1] as unknown[];
    expect(params?.[4]).toEqual([6]);
    expect(params?.[5]).toEqual(["Bot probe 2"]);
  });

  it("records standalone deploy_metadata without creating a fake incident", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ id: "svc_1" }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const store = createPostgresMetadataStore({ query });
    const result = await store.upsertIncident({
      event_id: "550e8400-e29b-41d4-a716-446655440000",
      event_type: "deploy_metadata",
      project_id: "proj_1",
      service_name: "api",
      environment: "production",
      fingerprint: "fp_deploy_sha",
      fingerprint_version: "v5",
      title: "Deploy Metadata",
      severity: "low",
      occurred_at: "2026-12-25T10:00:00.000Z",
      deploy_metadata: {
        commit_sha: "abc123",
        version: "2026.12.25",
        branch: "main",
        deployed_at: "2026-12-25T10:00:00.000Z"
      }
    });

    expect(result.deploy_only).toBe(true);
    expect(result.created_now).toBe(false);
    expect(query).toHaveBeenCalledTimes(3);
    expect(String(query.mock.calls[1]?.[0])).toContain("INSERT INTO deployments");
  });

  it("matches existing incidents via fingerprint_aliases and suppresses stale-client regressions", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ id: "svc_1" }] })
      .mockResolvedValueOnce({ rows: [] }) // v5 primary lookup miss
      .mockResolvedValueOnce({
        rows: [
          {
            id: "inc_existing",
            status: "resolved",
            severity: "high",
            fingerprint: "fp_v4_legacy",
            resolved_at: "2026-12-25T09:00:00.000Z",
            last_resolved_deploy_version: "2.0.0"
          }
        ]
      }) // alias lookup hit
      .mockResolvedValueOnce({ rows: [{ duplicate: false }] })
      .mockResolvedValueOnce({ rows: [{ has_event_type: true, has_request_event: false }] })
      .mockResolvedValueOnce({ rows: [{ is_older_release: true }] }) // stale client release
      .mockResolvedValueOnce({
        rows: [
          {
            incident_id: "inc_existing",
            title: "TypeError: x",
            matched_fields: ["error_type"],
            status: "resolved",
            occurrence_count: 5,
            created_now: false
          }
        ]
      });

    const store = createPostgresMetadataStore({ query });
    const result = await store.upsertIncident({
      event_id: "550e8400-e29b-41d4-a716-446655440099",
      event_type: "frontend_exception",
      project_id: "proj_1",
      service_name: "web",
      environment: "production",
      fingerprint: "fp_v5_new",
      fingerprint_version: "v5",
      fingerprint_aliases: ["fp_v4_legacy"],
      event_release_version: "1.9.0",
      title: "TypeError: x",
      severity: "high",
      occurred_at: "2026-12-25T10:00:00.000Z"
    });

    expect(result.incident_id).toBe("inc_existing");
    expect(result.regressed_now).toBe(false);
    expect(result.stale_client_suppressed).toBe(true);
    // Upsert reused the existing row's fingerprint so the incident was not split
    expect((query.mock.calls[6]?.[1] as unknown[])?.[4]).toBe("fp_v4_legacy");
  });

  it("prunes expired operational tables including 90-day default audit_logs", async () => {
    expect(resolveAuditLogRetentionDays(undefined)).toBe(90);
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const deleted = await pruneExpiredOperationalRecords({ query } as Queryable, {
      now: "2026-12-25T10:00:00.000Z",
      limit: 100
    });

    expect(deleted).toBe(0);
    const sqls = query.mock.calls.map(([sql]) => String(sql));
    expect(sqls.some((s) => s.includes("DELETE FROM incident_context_events"))).toBe(true);
    expect(sqls.some((s) => s.includes("DELETE FROM processed_events"))).toBe(true);
    expect(sqls.some((s) => s.includes("DELETE FROM webhook_deliveries"))).toBe(true);
    expect(sqls.some((s) => s.includes("DELETE FROM alert_deliveries"))).toBe(true);
    expect(sqls.some((s) => s.includes("DELETE FROM github_device_authorizations"))).toBe(true);
    expect(sqls.some((s) => s.includes("DELETE FROM email_auth_challenges"))).toBe(true);
    expect(sqls.some((s) => s.includes("DELETE FROM audit_logs"))).toBe(true);
  });

  it("prefers rich bundle log entries over message-less metadata rows in incident context", () => {
    const context = buildIncidentContextRecord({
      incident: {
        incident_id: "inc_1",
        title: "DB timeout",
        severity: "high",
        status: "open",
        service_name: "api",
        environment: "production",
        fingerprint: "fp_1",
        fingerprint_version: "v5",
        matched_fields: ["error_type"]
      },
      bundle: {
        status: "ready",
        body: {
          context: {
            logs: {
              items: [
                {
                  timestamp: "2026-12-25T10:00:00.000Z",
                  level: "error",
                  message: "pg pool exhausted after 5000ms"
                }
              ]
            }
          }
        }
      },
      reproduction: { status: "pending" },
      logs: {
        logs: [
          {
            event_id: "evt_1",
            event_type: "backend_exception",
            occurred_at: "2026-12-25T10:00:00.000Z",
            is_sampled: true,
            level: null
          }
        ],
        next_cursor: null
      }
    });

    expect(context.logs.source).toBe("bundle_context");
    expect(context.logs.items).toEqual([
      {
        timestamp: "2026-12-25T10:00:00.000Z",
        level: "error",
        message: "pg pool exhausted after 5000ms"
      }
    ]);
  });

  it("classifies incident_context_events as a retained_origin table in the project-merge inventory", () => {
    expect(PROJECT_MERGE_TABLE_DISPOSITIONS.retained_origin).toContain("incident_context_events");
  });
});
