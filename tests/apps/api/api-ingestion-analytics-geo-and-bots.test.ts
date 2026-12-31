import { describe, expect, it, vi } from "vitest";

import { createApiServer } from "../../../apps/api/src/server.ts";
import type {
  AnalyticsEventEnvelope,
  AnalyticsSettings
} from "../../../packages/shared-types/src/index.js";

const PROJECT_ID = "00000000-0000-4000-8000-000000000123";

function createSettings(): AnalyticsSettings {
  return {
    enabled: true,
    privacy_mode: "standard",
    consent_required: false,
    capture_page_views: true,
    capture_route_changes: true,
    capture_actions: true,
    capture_friction_signals: true,
    journey_sample_rate: 0.1,
    raw_retention_days: 1,
    sample_retention_days: 7,
    hourly_retention_days: 30,
    aggregate_retention_months: 12,
    max_saved_funnels: 3,
    max_custom_dimensions: 0,
    approved_custom_dimensions: []
  };
}

function createAnalyticsEvent(
  eventId: string,
  countryCode: string | null = null
): AnalyticsEventEnvelope {
  return {
    schema_version: "2026-07-analytics-01",
    event_id: eventId,
    event_type: "analytics_event",
    occurred_at: "2026-12-30T12:00:00.000Z",
    sdk_name: "@debugbundle/sdk-browser",
    sdk_version: "3.7.5",
    service: {
      name: "debugbundle-site",
      runtime: "browser",
      framework: null,
      environment: "production"
    },
    correlation: {
      session_id: "sess_1",
      visitor_id_hash: null,
      user_id_hash: null,
      trace_id: null,
      deploy_id: null
    },
    payload: {
      kind: "page_view",
      privacy: { mode: "standard", consent_granted: true },
      route: { path: "/docs/", normalized_path: "/docs/", title: "Docs" },
      dimensions: {
        auth_state: "anonymous",
        device_type: "desktop",
        browser_family: "Chrome",
        browser_major: 159,
        os_family: "macOS",
        os_major: 10,
        language: "en-GB",
        locale: "en-GB",
        viewport_bucket: "large",
        referrer_domain: "github.com",
        utm_source: null,
        utm_medium: null,
        utm_campaign: null,
        country_code: countryCode,
        region_code: null
      },
      custom_dimensions: {}
    }
  };
}

function buildServer(options: { trustedProxyIps?: string } = {}) {
  const persistAnalyticsAndEnqueue = vi
    .fn()
    .mockResolvedValue({ object_key: "raw-analytics/p/k.json.gz" });
  const app = createApiServer(
    {
      ingestionPersistence: {
        persistAndEnqueue: vi.fn().mockResolvedValue({ object_key: "raw-events/p/k.json.gz" }),
        persistAnalyticsAndEnqueue
      },
      ingestionMetadata: {
        resolveProjectByTokenHash: vi.fn().mockResolvedValue({
          project_id: PROJECT_ID,
          organization_id: "org_123",
          organization_plan: "team"
        })
      },
      analyticsSettingsManagement: {
        getAnalyticsSettingsForProject: vi.fn().mockResolvedValue(createSettings()),
        updateAnalyticsSettingsForProject: vi.fn()
      },
      memberAuth: {
        resolveMemberByTokenHash: vi
          .fn()
          .mockResolvedValue({ member_id: "mem_123", organization_id: "org_123" })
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
      webhookDelivery: { listDeliveriesForWebhookInOrganization: vi.fn().mockResolvedValue(null) }
    },
    options
  );
  return { app, persistAnalyticsAndEnqueue };
}

describe("analytics ingestion bot headers and country derivation", () => {
  it("filters Sec-CH-UA HeadlessChrome, prefetch/prerender headers, and modern crawlers", async () => {
    const { app, persistAnalyticsAndEnqueue } = buildServer();

    const blockedCases = [
      {
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/160.0.0.0 Safari/537.36",
        "sec-ch-ua": '"HeadlessChrome";v="160", "Chromium";v="160"'
      },
      {
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/159.0.0.0",
        "sec-purpose": "prefetch;anonymous-client-ip"
      },
      {
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/159.0.0.0",
        purpose: "prefetch"
      },
      {
        "user-agent": "Mozilla/5.0 (compatible; Firecrawl/1.0)"
      },
      {
        "user-agent": "Mozilla/5.0 (compatible; YisouSpider/1.0)"
      }
    ];

    for (let i = 0; i < blockedCases.length; i++) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/events",
        headers: {
          authorization: "Bearer dbundle_proj_test",
          ...blockedCases[i]
        },
        payload: {
          events: [createAnalyticsEvent(`00000000-0000-4000-8000-00000000091${i}`)]
        }
      });
      expect(response.statusCode).toBe(202);
      expect(response.json()).toMatchObject({
        accepted: 0,
        rejected: 1,
        errors: [{ index: 0, reason: "analytics_bot_filtered" }]
      });
    }

    expect(persistAnalyticsAndEnqueue).not.toHaveBeenCalled();
  });

  it("overrides country_code from trusted edge headers, ignores untrusted spoofing, and preserves valid client fallback", async () => {
    // Untrusted peer: spoofed CF-IPCountry must be ignored, while valid client timezone fallback survives.
    const untrusted = buildServer();
    const untrustedResponse = await untrusted.app.inject({
      method: "POST",
      url: "/v1/events",
      headers: {
        authorization: "Bearer dbundle_proj_test",
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/159.0.0.0",
        "cf-ipcountry": "CN"
      },
      payload: {
        events: [createAnalyticsEvent("00000000-0000-4000-8000-000000000921", "GB")]
      }
    });
    expect(untrustedResponse.statusCode).toBe(202);
    const untrustedEvent = untrusted.persistAnalyticsAndEnqueue.mock
      .calls[0]?.[0] as AnalyticsEventEnvelope;
    expect(untrustedEvent.payload.dimensions.country_code).toBe("GB");

    // Trusted proxy peer (127.0.0.1 used by fastify.inject): authoritative CloudFront header overrides client value.
    const trusted = buildServer({ trustedProxyIps: "127.0.0.1" });
    const trustedResponse = await trusted.app.inject({
      method: "POST",
      url: "/v1/events",
      remoteAddress: "127.0.0.1",
      headers: {
        authorization: "Bearer dbundle_proj_test",
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/159.0.0.0",
        "cloudfront-viewer-country": "de"
      },
      payload: {
        events: [createAnalyticsEvent("00000000-0000-4000-8000-000000000922", "GB")]
      }
    });
    expect(trustedResponse.statusCode).toBe(202);
    const trustedEvent = trusted.persistAnalyticsAndEnqueue.mock
      .calls[0]?.[0] as AnalyticsEventEnvelope;
    expect(trustedEvent.payload.dimensions.country_code).toBe("DE");

    // Invalid sentinel edge country (XX / T1) is rejected and falls back to valid client value.
    const sentinelResponse = await trusted.app.inject({
      method: "POST",
      url: "/v1/events",
      remoteAddress: "127.0.0.1",
      headers: {
        authorization: "Bearer dbundle_proj_test",
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/159.0.0.0",
        "cf-ipcountry": "XX"
      },
      payload: {
        events: [createAnalyticsEvent("00000000-0000-4000-8000-000000000923", "MT")]
      }
    });
    expect(sentinelResponse.statusCode).toBe(202);
    const sentinelEvent = trusted.persistAnalyticsAndEnqueue.mock
      .calls[1]?.[0] as AnalyticsEventEnvelope;
    expect(sentinelEvent.payload.dimensions.country_code).toBe("MT");
  });
});
