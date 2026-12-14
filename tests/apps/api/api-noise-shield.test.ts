import { describe, expect, it, vi } from "vitest";
import { createApiServer } from "../../../apps/api/src/server.js";
import type { ApiDependencies } from "../../../apps/api/src/api-types.js";
import {
  DEFAULT_NOISE_SHIELD,
  createEventEnvelope
} from "../../../packages/shared-types/src/index.js";

const PROJECT_ID = "00000000-0000-4000-8000-000000000001";

function createTestApi(overrides: Partial<ApiDependencies> = {}) {
  const persistAndEnqueue = vi.fn().mockResolvedValue({ object_key: "raw/test.json.gz" });
  const recordNoiseShieldEvent = vi.fn().mockResolvedValue(undefined);
  const getNoiseShieldStats = vi.fn().mockResolvedValue({
    window_days: 7,
    total_filtered: 5,
    dropped_count: 3,
    demoted_count: 2,
    thresholded_count: 0,
    by_shield: [
      {
        shield_key: "filter_bots_and_crawlers",
        outcome: "dropped",
        event_count: 3,
        last_sample_title: "Window error",
        last_matched_at: "2026-12-14T10:00:00.000Z"
      }
    ]
  });

  const app = createApiServer({
    ingestionMetadata: {
      resolveProjectByTokenHash: vi.fn().mockResolvedValue({
        project_id: PROJECT_ID,
        organization_id: "org_123",
        organization_plan: "team",
        allowed_origins: null
      })
    },
    ingestionPersistence: {
      persistAndEnqueue
    },
    capturePolicyManagement: {
      getCapturePolicyForProject: vi.fn().mockResolvedValue({
        project_id: PROJECT_ID,
        preset: "balanced",
        capture_logs: null,
        capture_request_events: null,
        capture_breadcrumbs: null,
        capture_probe_events: null,
        capture_diagnostic_context: null,
        immediate_client_error_statuses: null,
        immediate_client_error_path_rules: null,
        noise_shield: null,
        updated_at: "2026-12-14T00:00:00.000Z"
      }),
      upsertCapturePolicyForProject: vi.fn()
    },
    memberAuth: {
      resolveMemberByTokenHash: vi.fn().mockResolvedValue({
        member_id: "usr_owner",
        organization_id: "org_123",
        role: "owner",
        revoked_at: null,
        expires_at: null
      })
    },
    projectManagement: {
      resolveProjectAccessForUser: vi.fn().mockResolvedValue({
        project_id: PROJECT_ID,
        organization_id: "org_123",
        organization_plan: "team",
        effective_role: "owner",
        owner_user_id: "usr_owner"
      }),
      listProjectsForOrganization: vi.fn().mockResolvedValue([]),
      createProjectForOrganization: vi.fn(),
      updateProjectForOrganization: vi.fn(),
      deleteProjectForOrganization: vi.fn()
    },
    tokenManagement: {
      listProjectTokensForOrganization: vi.fn().mockResolvedValue([]),
      createProjectTokenForOrganization: vi.fn().mockResolvedValue(null),
      revokeProjectTokenForOrganization: vi.fn().mockResolvedValue(null),
      listMemberTokensForOrganization: vi.fn().mockResolvedValue([]),
      createMemberTokenForOrganization: vi.fn().mockResolvedValue(null),
      revokeMemberTokenForOrganization: vi.fn().mockResolvedValue(null)
    },
    incidentRetrieval: {
      listIncidentsForOrganization: vi.fn().mockResolvedValue([]),
      getIncidentForOrganization: vi.fn().mockResolvedValue(null),
      listIncidentLogsForOrganization: vi.fn().mockResolvedValue([])
    },
    objectStoreReader: { getObject: vi.fn() },
    webhookDelivery: {
      listDeliveriesForWebhookInOrganization: vi.fn().mockResolvedValue(null)
    },
    noiseShieldStore: {
      recordNoiseShieldEvent,
      getNoiseShieldStats
    },
    ...(overrides.capturePolicyManagement === undefined
      ? {}
      : { capturePolicyManagement: overrides.capturePolicyManagement }),
    ...(overrides.captureRuleManagement === undefined
      ? {}
      : { captureRuleManagement: overrides.captureRuleManagement }),
    ...(overrides.projectManagement === undefined
      ? {}
      : { projectManagement: overrides.projectManagement }),
    ...(overrides.memberAuth === undefined ? {} : { memberAuth: overrides.memberAuth })
  });

  return { app, persistAndEnqueue, recordNoiseShieldEvent, getNoiseShieldStats };
}

describe("API Noise Shield ingestion & capture-policy integration", () => {
  it("drops bot browser errors at ingestion with noise_shield_dropped and records daily stats", async () => {
    const { app, persistAndEnqueue, recordNoiseShieldEvent } = createTestApi();
    const botEvent = createEventEnvelope({
      event_type: "frontend_exception",
      service: { name: "web", environment: "production", runtime: "browser", framework: "react" },
      payload: {
        name: "Error",
        message: "Window error",
        stack: "Error: Window error",
        route: "/events",
        browser: { name: "Chrome", version: "120.0.0.0" },
        device: {
          user_agent: "Baiduspider-render/2.0",
          os: { name: "Linux", version: null },
          device_type: "desktop",
          screen: { width: 1280, height: 720 },
          viewport: { width: 1280, height: 720 },
          device_pixel_ratio: 1,
          touch_capable: false,
          language: "en",
          connection_type: null,
          color_scheme_preference: null
        }
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/events",
      headers: { authorization: "Bearer dbundle_proj_test_token" },
      payload: { events: [botEvent] }
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({
      accepted: 0,
      rejected: 1,
      errors: [{ index: 0, reason: "noise_shield_dropped" }]
    });
    expect(persistAndEnqueue).not.toHaveBeenCalled();
    expect(recordNoiseShieldEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        project_id: PROJECT_ID,
        shield_key: "filter_bots_and_crawlers",
        outcome: "dropped"
      })
    );
  });

  it("demotes HTTP 429 rate-limit requests while forwarding noise_shield metadata to the worker", async () => {
    const { app, persistAndEnqueue, recordNoiseShieldEvent } = createTestApi();
    const event429 = createEventEnvelope({
      event_type: "request_event",
      service: { name: "api", environment: "production", runtime: "php", framework: "laravel" },
      payload: {
        method: "GET",
        path: "/api/events",
        query: {},
        headers: { "user-agent": "Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36" },
        response_status: 429,
        duration_ms: 8
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/events",
      headers: { authorization: "Bearer dbundle_proj_test_token" },
      payload: { events: [event429] }
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toMatchObject({ accepted: 1, rejected: 0 });
    expect(persistAndEnqueue).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: "request_event" }),
      PROJECT_ID,
      expect.objectContaining({
        noiseShield: expect.objectContaining({
          shield_key: "demote_rate_limit_429",
          outcome: "demoted"
        })
      })
    );
    expect(recordNoiseShieldEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        shield_key: "demote_rate_limit_429",
        outcome: "demoted"
      })
    );
  });

  it("allows an explicit allow capture rule to bypass Noise Shield", async () => {
    const { app, persistAndEnqueue, recordNoiseShieldEvent } = createTestApi({
      captureRuleManagement: {
        listCaptureRulesForProject: vi.fn().mockResolvedValue([]),
        listActiveCaptureRulesForProject: vi.fn().mockResolvedValue([
          {
            id: "00000000-0000-4000-8000-000000000999",
            project_id: PROJECT_ID,
            name: "Allow Google Sign-In script",
            description: null,
            enabled: true,
            action: "allow",
            matcher: {
              event_types: ["frontend_exception"],
              browser_event_kind: "resource_error",
              resource_url: { host: "accounts.google.com", path_equals: "/gsi/client" }
            },
            sample_rate: null,
            sample_event_class: null,
            threshold_count: null,
            threshold_window_seconds: null,
            threshold_group_by: null,
            created_by_user_id: null,
            created_from_incident_id: null,
            created_from_event_id: null,
            expires_at: null,
            hit_count: 0,
            last_matched_at: null,
            created_at: "2026-12-14T00:00:00.000Z",
            updated_at: "2026-12-14T00:00:00.000Z"
          }
        ]),
        createCaptureRuleForProject: vi.fn(),
        updateCaptureRuleForProject: vi.fn(),
        deleteCaptureRuleForProject: vi.fn()
      }
    });

    const gsiResourceEvent = createEventEnvelope({
      event_type: "frontend_exception",
      service: { name: "web", environment: "production", runtime: "browser", framework: "react" },
      payload: {
        name: "Error",
        message: "Resource load error",
        stack: "Error: Resource load error",
        route: "/login",
        browser: { name: "Chrome", version: "131.0.0.0" },
        browser_event: {
          kind: "resource_error",
          message: null,
          file_name: "https://accounts.google.com/gsi/client",
          line_number: null,
          column_number: null,
          opaque: true,
          page: {
            url: "https://app.example.com/login",
            referrer: null,
            visibility_state: "visible",
            ready_state: "complete"
          },
          target: { tag_name: "script", source_url: "https://accounts.google.com/gsi/client" }
        }
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/events",
      headers: { authorization: "Bearer dbundle_proj_test_token" },
      payload: { events: [gsiResourceEvent] }
    });

    expect(response.statusCode).toBe(202);
    expect(persistAndEnqueue).toHaveBeenCalledWith(
      expect.anything(),
      PROJECT_ID,
      expect.objectContaining({
        captureRule: expect.objectContaining({ outcome: "allow" })
      })
    );
    expect(persistAndEnqueue.mock.calls[0]?.[2]).not.toHaveProperty("noiseShield");
    expect(recordNoiseShieldEvent).not.toHaveBeenCalled();
  });

  it("returns resolved noise_shield and 7-day noise_shield_stats on GET /v1/projects/:id/capture-policy", async () => {
    const { app, getNoiseShieldStats } = createTestApi();
    const response = await app.inject({
      method: "GET",
      url: `/v1/projects/${PROJECT_ID}/capture-policy`,
      headers: { authorization: "Bearer dbundle_mem_test_token" }
    });

    expect(response.statusCode).toBe(200);
    expect(getNoiseShieldStats).toHaveBeenCalledWith({ project_id: PROJECT_ID, window_days: 7 });
    const body = response.json<{
      policy: { noise_shield: unknown };
      noise_shield_stats: { total_filtered: number; dropped_count: number; demoted_count: number };
    }>();
    expect(body.policy.noise_shield).toEqual(DEFAULT_NOISE_SHIELD);
    expect(body.noise_shield_stats).toMatchObject({
      total_filtered: 5,
      dropped_count: 3,
      demoted_count: 2
    });
  });

  it("omits server-only noise_shield from GET /v1/sdk/config to preserve installed SDK compatibility", async () => {
    const previousSecret = process.env["DEBUGBUNDLE_PROBE_TRIGGER_SECRET"];
    process.env["DEBUGBUNDLE_PROBE_TRIGGER_SECRET"] = "test-probe-trigger-secret";
    try {
      const { app } = createTestApi({
        capturePolicyManagement: {
          getCapturePolicyForProject: vi.fn().mockResolvedValue({
            project_id: PROJECT_ID,
            preset: "balanced",
            capture_logs: null,
            capture_request_events: null,
            capture_breadcrumbs: null,
            capture_probe_events: null,
            capture_diagnostic_context: null,
            immediate_client_error_statuses: null,
            immediate_client_error_path_rules: null,
            noise_shield: { filter_bots_and_crawlers: false },
            updated_at: "2026-12-14T00:00:00.000Z"
          }),
          upsertCapturePolicyForProject: vi.fn()
        }
      });

      const response = await app.inject({
        method: "GET",
        url: "/v1/sdk/config",
        headers: { authorization: "Bearer dbundle_proj_test_token" }
      });

      expect(response.statusCode).toBe(200);
      const body = response.json<{ capture_policy: Record<string, unknown> }>();
      expect(body.capture_policy).not.toHaveProperty("noise_shield");
    } finally {
      if (previousSecret === undefined) {
        delete process.env["DEBUGBUNDLE_PROBE_TRIGGER_SECRET"];
      } else {
        process.env["DEBUGBUNDLE_PROBE_TRIGGER_SECRET"] = previousSecret;
      }
    }
  });
});
