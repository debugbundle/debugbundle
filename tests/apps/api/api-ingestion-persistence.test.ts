import { describe, expect, it, vi } from "vitest";
import {
  createEventEnvelope,
  type AnalyticsEventEnvelope,
  type EventEnvelope
} from "../../../packages/shared-types/src/index.js";
import type { ApiDependencies } from "../../../apps/api/src/api-types.js";
import {
  persistAcceptedAnalyticsEvents,
  persistDebugEvents
} from "../../../apps/api/src/routes/ingestion-persistence.js";
import type {
  RawIngestionDecision,
  RawIngestionHold
} from "../../../packages/storage/src/raw-ingestion-admission.js";
import type { PreparedRawEvent } from "../../../packages/storage/src/types.js";

function sampleDebugEvent(id: string): EventEnvelope {
  return createEventEnvelope({
    event_id: id,
    event_type: "log_event",
    occurred_at: "2026-12-30T10:00:00.000Z",
    sdk_name: "@debugbundle/sdk-node",
    sdk_version: "1.0.0",
    service: { name: "api", runtime: "node", framework: "fastify", environment: "production" },
    payload: { level: "error", message: "boom", attributes: {} }
  });
}

function sampleAnalyticsEvent(id: string, projectId: string): AnalyticsEventEnvelope {
  return {
    schema_version: "2026-07-analytics-01",
    event_id: id,
    event_type: "analytics_event",
    occurred_at: "2026-12-30T10:00:00.000Z",
    project_id: projectId,
    sdk_name: "@debugbundle/sdk-browser",
    sdk_version: "1.0.0",
    service: { name: "web", runtime: "browser", framework: "react", environment: "production" },
    correlation: {
      session_id: "sess_1",
      visitor_id_hash: null,
      user_id_hash: null,
      trace_id: null,
      deploy_id: null
    },
    payload: {
      kind: "page_view",
      privacy: { mode: "strict", consent_granted: false },
      route: { path: "/pricing", normalized_path: "/pricing", title: "Pricing" },
      dimensions: {
        auth_state: "anonymous",
        device_type: "desktop",
        browser_family: "Chrome",
        browser_major: 130,
        os_family: "macOS",
        os_major: 15,
        language: "en",
        locale: "en-US",
        viewport_bucket: "large",
        referrer_domain: null,
        utm_source: null,
        utm_medium: null,
        utm_campaign: null,
        country_code: null,
        region_code: null
      },
      custom_dimensions: {}
    }
  };
}

function samplePrepared(projectId: string, eventId: string): PreparedRawEvent {
  return {
    body: Buffer.from("{}"),
    job: {
      project_id: projectId,
      event_id: eventId,
      object_key: `raw-events/${projectId}/${eventId}.json.gz`
    }
  };
}

function sampleHold(orgId: string, projectId: string, eventId: string): RawIngestionHold {
  return {
    id: "33333333-3333-4333-8333-333333333331",
    organization_id: orgId,
    body_sha256: "a".repeat(64),
    job: {
      project_id: projectId,
      event_id: eventId,
      object_key: `raw-events/${projectId}/${eventId}.json.gz`
    }
  };
}

describe("ingestion persistence helpers", () => {
  const projectA = "11111111-1111-4111-8111-111111111111";
  const projectB = "22222222-2222-4222-8222-222222222222";
  const orgId = "99999999-9999-4999-8999-999999999999";

  it("groups multi-origin non-atomic debug events into persistAndEnqueueBatch", async () => {
    const persistAndEnqueueBatch = vi.fn().mockResolvedValue([]);
    const dependencies = {
      ingestionPersistence: {
        persistAndEnqueue: vi.fn(),
        persistAndEnqueueBatch
      }
    } as unknown as ApiDependencies;

    const result = await persistDebugEvents({
      dependencies,
      atomic: undefined,
      events: [
        {
          index: 0,
          event: sampleDebugEvent("44444444-4444-4444-8444-444444444441"),
          captureRule: null,
          noiseShield: null
        },
        {
          index: 1,
          event: sampleDebugEvent("44444444-4444-4444-8444-444444444442"),
          captureRule: null,
          noiseShield: null
        }
      ],
      preparedEvents: new Map(),
      originFor: (index) => (index === 0 ? projectA : projectB),
      persistenceOptions: () => ({})
    });

    expect(result).toEqual({ accepted: 2, billingCountedDelta: 0 });
    expect(persistAndEnqueueBatch).toHaveBeenCalledTimes(2);
    expect(persistAndEnqueueBatch).toHaveBeenNthCalledWith(1, expect.any(Array), projectA);
    expect(persistAndEnqueueBatch).toHaveBeenNthCalledWith(2, expect.any(Array), projectB);
  });

  it("uses atomic.persistBatch for multi-event batches and tracks new_reservation billing deltas", async () => {
    const persistAndEnqueue = vi.fn().mockResolvedValue({ object_key: "k" });
    const persistBatch = vi.fn().mockResolvedValue([true, true, false]);
    const atomic = {
      reserve: vi.fn(),
      prepare: vi.fn(),
      persist: vi.fn(),
      persistBatch
    };
    const dependencies = {
      ingestionPersistence: { persistAndEnqueue, rawAdmission: atomic }
    } as unknown as ApiDependencies;

    const preparedEvents = new Map<
      number,
      { prepared: PreparedRawEvent; decision: RawIngestionDecision }
    >([
      [
        0,
        {
          prepared: samplePrepared(projectA, "44444444-4444-4444-8444-444444444441"),
          decision: {
            kind: "held",
            admission: sampleHold(orgId, projectA, "44444444-4444-4444-8444-444444444441"),
            new_reservation: true
          }
        }
      ],
      [
        1,
        {
          prepared: samplePrepared(projectA, "44444444-4444-4444-8444-444444444442"),
          decision: {
            kind: "held",
            admission: sampleHold(orgId, projectA, "44444444-4444-4444-8444-444444444442")
          }
        }
      ],
      [
        2,
        {
          prepared: samplePrepared(projectA, "44444444-4444-4444-8444-444444444443"),
          decision: { kind: "unmetered" }
        }
      ]
    ]);

    const result = await persistDebugEvents({
      dependencies,
      atomic,
      events: [
        {
          index: 0,
          event: sampleDebugEvent("44444444-4444-4444-8444-444444444441"),
          captureRule: null,
          noiseShield: null
        },
        {
          index: 1,
          event: sampleDebugEvent("44444444-4444-4444-8444-444444444442"),
          captureRule: null,
          noiseShield: null
        },
        {
          index: 2,
          event: sampleDebugEvent("44444444-4444-4444-8444-444444444443"),
          captureRule: null,
          noiseShield: null
        },
        {
          index: 3,
          event: sampleDebugEvent("44444444-4444-4444-8444-444444444444"),
          captureRule: null,
          noiseShield: null
        }
      ],
      preparedEvents,
      originFor: () => projectA,
      persistenceOptions: () => ({})
    });

    expect(result).toEqual({ accepted: 4, billingCountedDelta: 1 });
    expect(persistBatch).toHaveBeenCalledTimes(1);
    expect(persistAndEnqueue).toHaveBeenCalledTimes(1);
  });

  it("falls back to bounded-parallel atomic.persist when persistBatch is absent", async () => {
    const persist = vi.fn().mockResolvedValue(true);
    const persistAndEnqueue = vi.fn().mockResolvedValue({ object_key: "k" });
    const atomic = {
      reserve: vi.fn(),
      prepare: vi.fn(),
      persist
    };
    const dependencies = {
      ingestionPersistence: { persistAndEnqueue, rawAdmission: atomic }
    } as unknown as ApiDependencies;

    const preparedEvents = new Map<
      number,
      { prepared: PreparedRawEvent; decision: RawIngestionDecision }
    >([
      [
        0,
        {
          prepared: samplePrepared(projectA, "44444444-4444-4444-8444-444444444441"),
          decision: {
            kind: "held",
            admission: sampleHold(orgId, projectA, "44444444-4444-4444-8444-444444444441"),
            new_reservation: true
          }
        }
      ],
      [
        1,
        {
          prepared: samplePrepared(projectA, "44444444-4444-4444-8444-444444444442"),
          decision: { kind: "unmetered" }
        }
      ]
    ]);

    const result = await persistDebugEvents({
      dependencies,
      atomic,
      events: [
        {
          index: 0,
          event: sampleDebugEvent("44444444-4444-4444-8444-444444444441"),
          captureRule: null,
          noiseShield: null
        },
        {
          index: 1,
          event: sampleDebugEvent("44444444-4444-4444-8444-444444444442"),
          captureRule: null,
          noiseShield: null
        },
        {
          index: 2,
          event: sampleDebugEvent("44444444-4444-4444-8444-444444444443"),
          captureRule: null,
          noiseShield: null
        }
      ],
      preparedEvents,
      originFor: () => projectA,
      persistenceOptions: () => ({})
    });

    expect(result).toEqual({ accepted: 3, billingCountedDelta: 1 });
    expect(persist).toHaveBeenCalledTimes(2);
    expect(persistAndEnqueue).toHaveBeenCalledTimes(1);
  });

  it("handles single-event atomic and non-atomic debug persistence", async () => {
    const persist = vi.fn().mockResolvedValue(true);
    const persistAndEnqueue = vi.fn().mockResolvedValue({ object_key: "k" });
    const atomic = { reserve: vi.fn(), prepare: vi.fn(), persist };
    const dependencies = {
      ingestionPersistence: { persistAndEnqueue, rawAdmission: atomic }
    } as unknown as ApiDependencies;

    const preparedEvents = new Map<
      number,
      { prepared: PreparedRawEvent; decision: RawIngestionDecision }
    >([
      [
        0,
        {
          prepared: samplePrepared(projectA, "44444444-4444-4444-8444-444444444441"),
          decision: {
            kind: "held",
            admission: sampleHold(orgId, projectA, "44444444-4444-4444-8444-444444444441"),
            new_reservation: true
          }
        }
      ]
    ]);
    await expect(
      persistDebugEvents({
        dependencies,
        atomic,
        events: [
          {
            index: 0,
            event: sampleDebugEvent("44444444-4444-4444-8444-444444444441"),
            captureRule: null,
            noiseShield: null
          }
        ],
        preparedEvents,
        originFor: () => projectA,
        persistenceOptions: () => ({})
      })
    ).resolves.toEqual({ accepted: 1, billingCountedDelta: 1 });

    preparedEvents.set(0, {
      prepared: samplePrepared(projectA, "44444444-4444-4444-8444-444444444442"),
      decision: { kind: "unmetered" }
    });
    await expect(
      persistDebugEvents({
        dependencies,
        atomic,
        events: [
          {
            index: 0,
            event: sampleDebugEvent("44444444-4444-4444-8444-444444444442"),
            captureRule: null,
            noiseShield: null
          }
        ],
        preparedEvents,
        originFor: () => projectA,
        persistenceOptions: () => ({})
      })
    ).resolves.toEqual({ accepted: 1, billingCountedDelta: 0 });
  });

  it("persists accepted analytics events via batch or single fallback and tracks claim keys", async () => {
    const e1 = { event: sampleAnalyticsEvent("44444444-4444-4444-8444-444444444441", projectA) };
    const e2 = { event: sampleAnalyticsEvent("44444444-4444-4444-8444-444444444442", projectA) };
    const scope = {
      organization_id: orgId,
      period_starts_at: "2026-12-01T00:00:00.000Z",
      claim_keys: ["event:1"]
    };

    const persistAnalyticsAndEnqueue = vi.fn().mockResolvedValue({ object_key: "k" });
    const persistAnalyticsAndEnqueueBatch = vi.fn().mockResolvedValue([{ object_key: "k1" }]);
    const dependencies = {
      ingestionPersistence: {
        persistAndEnqueue: vi.fn(),
        persistAnalyticsAndEnqueue,
        persistAnalyticsAndEnqueueBatch
      }
    } as unknown as ApiDependencies;

    // Empty returns 0
    await expect(
      persistAcceptedAnalyticsEvents({
        dependencies,
        events: [],
        scopes: new Map(),
        persistedClaimKeys: new Set()
      })
    ).resolves.toBe(0);

    // Multi-event uses batch path
    const batchKeys = new Set<string>();
    await expect(
      persistAcceptedAnalyticsEvents({
        dependencies,
        events: [e1, e2],
        scopes: new Map([[e1, scope]]),
        persistedClaimKeys: batchKeys
      })
    ).resolves.toBe(2);
    expect(persistAnalyticsAndEnqueueBatch).toHaveBeenCalledTimes(1);
    expect(batchKeys.size).toBeGreaterThanOrEqual(2);

    // Single-event falls back to persistSingle (with and without scope)
    const singleKeys = new Set<string>();
    await expect(
      persistAcceptedAnalyticsEvents({
        dependencies,
        events: [e1],
        scopes: new Map([[e1, scope]]),
        persistedClaimKeys: singleKeys
      })
    ).resolves.toBe(1);
    expect(persistAnalyticsAndEnqueue).toHaveBeenCalledWith(e1.event, projectA, scope);

    await expect(
      persistAcceptedAnalyticsEvents({
        dependencies,
        events: [e2],
        scopes: new Map(),
        persistedClaimKeys: singleKeys
      })
    ).resolves.toBe(1);
    expect(persistAnalyticsAndEnqueue).toHaveBeenCalledWith(e2.event, projectA);
  });
});
