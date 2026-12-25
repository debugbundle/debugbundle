import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { createApiServer } from "../../../apps/api/src/server.js";
import { createApiDependencies } from "../../../apps/api/src/default-dependencies.js";
import type { ApiDependencies } from "../../../apps/api/src/api-types.js";
import { createBoundedTtlCache } from "../../../apps/api/src/ingestion-read-cache.js";
import { createEventEnvelope } from "../../../packages/shared-types/src/index.js";
import {
  createIncidentRetrievalDependency,
  createMemberAuthDependency,
  createObjectStoreReaderDependency,
  createTokenManagementDependency,
  createWebhookDeliveryDependency
} from "../../helpers/api-ingestion-dependencies.js";

function createTestDeps(overrides: Partial<ApiDependencies> = {}): ApiDependencies {
  return {
    ingestionPersistence: {
      persistAndEnqueue: vi.fn().mockResolvedValue({ object_key: "raw-events/p/k.json.gz" })
    },
    ingestionMetadata: {
      resolveProjectByTokenHash: vi.fn().mockResolvedValue({
        project_id: "00000000-0000-4000-8000-000000000001",
        organization_id: "00000000-0000-4000-8000-000000000002",
        organization_plan: "team",
        allowed_origins: null,
        revoked_at: null,
        expires_at: null
      })
    },
    memberAuth: createMemberAuthDependency(),
    incidentRetrieval: createIncidentRetrievalDependency(),
    objectStoreReader: createObjectStoreReaderDependency(),
    tokenManagement: createTokenManagementDependency(),
    webhookDelivery: createWebhookDeliveryDependency(),
    ...overrides
  };
}

describe("API ingestion compression, client Noise Shield rollups, and read cache", () => {
  it("accepts bounded gzip-compressed POST /v1/events payloads", async () => {
    const persistAndEnqueue = vi.fn().mockResolvedValue({ object_key: "raw-events/p/k.json.gz" });
    const app = createApiServer(createTestDeps({ ingestionPersistence: { persistAndEnqueue } }));

    const event = createEventEnvelope({
      event_type: "backend_exception",
      service: { name: "api", environment: "production", runtime: "node", framework: "fastify" },
      payload: {
        name: "Error",
        message: "Compressed batch failure",
        stack: "Error: Compressed batch failure\n    at src/orders.ts:42:7",
        handled: false,
        request: { method: "POST", path: "/orders", query: {}, headers: {}, body: null },
        response: { status_code: 500, duration_ms: 12 },
        runtime: { version: "24.0.0" }
      }
    });
    const compressed = gzipSync(Buffer.from(JSON.stringify({ events: [event] }), "utf8"));

    const response = await app.inject({
      method: "POST",
      url: "/v1/events",
      headers: {
        authorization: "Bearer dbundle_proj_test",
        "content-type": "application/json",
        "content-encoding": "gzip"
      },
      payload: compressed
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toMatchObject({ accepted: 1, rejected: 0 });
    expect(persistAndEnqueue).toHaveBeenCalledTimes(1);
  });

  it("records client_noise_shield error_suppressed rollups into daily stats without persisting raw events", async () => {
    const persistAndEnqueue = vi.fn().mockResolvedValue({ object_key: "raw-events/p/k.json.gz" });
    const recordNoiseShieldEventsBatch = vi.fn().mockResolvedValue(undefined);
    const app = createApiServer(
      createTestDeps({
        ingestionPersistence: { persistAndEnqueue },
        noiseShieldStore: {
          recordNoiseShieldEvent: vi.fn().mockResolvedValue(undefined),
          recordNoiseShieldEventsBatch,
          getNoiseShieldStats: vi.fn()
        }
      })
    );

    const rollup = createEventEnvelope({
      event_type: "error_suppressed",
      service: { name: "web", environment: "production", runtime: "browser", framework: "react" },
      payload: {
        fingerprint: "client-noise-shield:filter_browser_extensions",
        suppressed_count: 17,
        window_seconds: 60,
        first_seen: "2026-12-25T10:00:00.000Z",
        last_seen: "2026-12-25T10:01:00.000Z",
        reason: "client_noise_shield",
        shield_key: "filter_browser_extensions",
        sample_title: "chrome-extension://abc/content.js"
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/events",
      headers: { authorization: "Bearer dbundle_proj_test" },
      payload: { events: [rollup] }
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toMatchObject({ accepted: 1, rejected: 0 });
    expect(persistAndEnqueue).not.toHaveBeenCalled();
    expect(recordNoiseShieldEventsBatch).toHaveBeenCalledWith([
      expect.objectContaining({
        shield_key: "filter_browser_extensions",
        outcome: "dropped",
        count: 17
      })
    ]);
  });

  it("evicts expired and LRU entries cleanly in BoundedTtlCache", () => {
    const cache = createBoundedTtlCache<string>({ ttlMs: 1_000, maxEntries: 16 });
    cache.set("k1", "v1", 100);
    expect(cache.get("k1", 500)).toBe("v1");
    expect(cache.get("k1", 1_100)).toBeUndefined();

    for (let i = 0; i < 20; i += 1) {
      cache.set(`item:${i}`, `val:${i}`, 2_000);
    }
    expect(cache.get("item:0", 2_001)).toBeUndefined();
    expect(cache.get("item:19", 2_001)).toBe("val:19");
    cache.deleteByPrefix("item:1");
    expect(cache.get("item:19", 2_001)).toBeUndefined();
  });

  it("caches active project token lookups and immediately invalidates on token revocation", async () => {
    const query = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes("FROM project_tokens")) {
        return {
          rows: [
            {
              project_id: "00000000-0000-4000-8000-000000000001",
              organization_id: "00000000-0000-4000-8000-000000000002",
              organization_plan: "team",
              token_id: "00000000-0000-4000-8000-000000000003",
              allowed_origins: null,
              revoked_at: null,
              expires_at: null
            }
          ]
        };
      }
      if (sql.includes("UPDATE project_tokens")) {
        return {
          rows: [
            {
              token_id: "00000000-0000-4000-8000-000000000003",
              project_id: "00000000-0000-4000-8000-000000000001",
              revoked_at: "2026-12-25T10:05:00.000Z"
            }
          ]
        };
      }
      return { rows: [] };
    });

    const deps = createApiDependencies({
      db: { query },
      objectStore: {
        putObject: vi.fn(),
        getObject: vi.fn(),
        deleteObjectsByPrefix: vi.fn()
      },
      queue: { enqueue: vi.fn() },
      enableReadCache: true
    });

    const first = await deps.ingestionMetadata.resolveProjectByTokenHash("hash_abc");
    const second = await deps.ingestionMetadata.resolveProjectByTokenHash("hash_abc");
    expect(first).not.toBeNull();
    expect(second).toEqual(first);
    const selectCallsBeforeRevoke = query.mock.calls.filter(([sql]) =>
      String(sql).includes("FROM project_tokens")
    ).length;
    expect(selectCallsBeforeRevoke).toBe(1);

    await deps.tokenManagement.revokeProjectTokenForOrganization({
      organization_id: "00000000-0000-4000-8000-000000000002",
      project_id: "00000000-0000-4000-8000-000000000001",
      token_id: "00000000-0000-4000-8000-000000000003",
      revoked_at: "2026-12-25T10:05:00.000Z"
    });

    await deps.ingestionMetadata.resolveProjectByTokenHash("hash_abc");
    const selectCallsAfterRevoke = query.mock.calls.filter(([sql]) =>
      String(sql).includes("FROM project_tokens")
    ).length;
    expect(selectCallsAfterRevoke).toBe(2);
  });
});
