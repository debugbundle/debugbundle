import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { createRuntimeLogger } from "../../../packages/runtime-logger/src/index.js";
import { createAnalyticsLaneProcessor } from "../../../apps/worker/src/analytics-lane.js";
import type { DurableWorkerQueue } from "../../../apps/worker/src/durable-queue.js";
import { createWorkerShutdownState } from "../../../apps/worker/src/worker-env.js";

function sampleAnalyticsPayload(eventId: string) {
  return {
    schema_version: "2026-07-analytics-01",
    event_id: eventId,
    event_type: "analytics_event",
    occurred_at: "2026-12-30T10:00:00.000Z",
    sdk_name: "@debugbundle/sdk-browser",
    sdk_version: "1.0.0",
    service: { name: "web", runtime: "browser", framework: "react", environment: "production" },
    correlation: {
      session_id: "sess_lane_1",
      visitor_id_hash: null,
      user_id_hash: null,
      trace_id: null,
      deploy_id: null
    },
    payload: {
      kind: "page_view",
      privacy: { mode: "standard", consent_granted: true },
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

function createTestAnalyticsLane(overrides: {
  runOnce: boolean;
  dequeueImpl: (name: string) => Promise<Record<string, unknown> | null>;
  withJourneySampling?: boolean;
}) {
  const logger = createRuntimeLogger({
    app: "worker",
    service: "test",
    environment: "test",
    level: "silent"
  });
  const ackClaimedJobs = vi.fn().mockResolvedValue(undefined);
  const failClaimedJobs = vi.fn().mockResolvedValue(undefined);
  const acquireLease = vi.fn().mockResolvedValue(true);
  const releaseLease = vi.fn().mockResolvedValue(undefined);
  const queue = {
    dequeue: vi.fn(overrides.dequeueImpl),
    ackClaimedJobs,
    failClaimedJobs,
    dropClaimedJobs: vi.fn(),
    acquireLease,
    releaseLease
  } as unknown as DurableWorkerQueue;

  const processPass = createAnalyticsLaneProcessor({
    logger,
    queue,
    shutdownState: createWorkerShutdownState(),
    runOnce: overrides.runOnce,
    objectStore: {
      getObject: vi.fn(async ({ key }: { key: string }) => {
        const match = /evt-([0-9a-f-]+)\.json\.gz$/.exec(key);
        if (match !== null) {
          return gzipSync(Buffer.from(JSON.stringify(sampleAnalyticsPayload(match[1]!))));
        }
        throw new Error("s3_object_not_found");
      }),
      putObject: vi.fn().mockResolvedValue(undefined)
    },
    analyticsRollupStore: { recordAnalyticsEvent: vi.fn().mockResolvedValue({ recorded: true }) },
    analyticsSettingsStore: {
      getAnalyticsSettingsByProjectId: vi.fn().mockResolvedValue({
        enabled: true,
        privacy_mode: "standard",
        consent_required: false,
        journey_sample_rate: overrides.withJourneySampling === true ? 1 : 0,
        sample_retention_days: 7,
        hourly_retention_days: 30,
        aggregate_retention_months: 12
      })
    } as never,
    analyticsJourneySampleStore: {
      reserveAnalyticsJourneySample: vi.fn().mockResolvedValue("exists"),
      recordAnalyticsJourneySample: vi.fn().mockResolvedValue(undefined),
      deleteAnalyticsJourneySampleForProject: vi.fn().mockResolvedValue(undefined)
    } as never,
    analyticsUsageStore: {} as never,
    analyticsBundleGenerationStore: {} as never,
    analyticsMetricsStore: {} as never,
    analyticsOpportunitySchedulerStore: { listDueProjects: vi.fn().mockResolvedValue([]) } as never,
    analyticsOpportunityEvaluator: {} as never,
    billingStore: {} as never,
    resolveOrganizationIdForProject: vi.fn().mockResolvedValue(null)
  });

  return { processPass, queue, acquireLease, releaseLease };
}

describe("worker isolated analytics lane", () => {
  it("drains up to 1 aggregate job in runOnce mode and checks bundle + opportunity queues", async () => {
    const seen: string[] = [];
    const { processPass } = createTestAnalyticsLane({
      runOnce: true,
      dequeueImpl: async (name) => {
        seen.push(name);
        return null;
      }
    });

    await expect(processPass()).resolves.toEqual({ processed: false });
    expect(seen).toEqual([
      "aggregate-analytics-events",
      "build-analytics-bundle",
      "evaluate-analytics-opportunities"
    ]);
  });

  it("stops aggregate-analytics-events loop immediately when empty in daemon mode", async () => {
    const seen: string[] = [];
    const { processPass } = createTestAnalyticsLane({
      runOnce: false,
      dequeueImpl: async (name) => {
        seen.push(name);
        return null;
      }
    });

    await expect(processPass()).resolves.toEqual({ processed: false });
    expect(seen).toEqual([
      "aggregate-analytics-events",
      "build-analytics-bundle",
      "evaluate-analytics-opportunities"
    ]);
  });

  it("drains multiple aggregate jobs in daemon mode and forwards journey sample leases", async () => {
    const previousSecret = process.env["ANALYTICS_HASH_SECRET"];
    process.env["ANALYTICS_HASH_SECRET"] = "test-analytics-secret";
    try {
      const eventIds = [
        "44444444-4444-4444-8444-444444444441",
        "44444444-4444-4444-8444-444444444442"
      ];
      let index = 0;
      const { processPass, acquireLease, releaseLease } = createTestAnalyticsLane({
        runOnce: false,
        withJourneySampling: true,
        dequeueImpl: async (name) => {
          if (name === "aggregate-analytics-events" && index < eventIds.length) {
            const eventId = eventIds[index++]!;
            return {
              project_id: "22222222-2222-4222-8222-222222222222",
              event_id: eventId,
              object_key: `analytics-raw/22222222-2222-4222-8222-222222222222/evt-${eventId}.json.gz`
            };
          }
          return null;
        }
      });

      await expect(processPass()).resolves.toEqual({ processed: true });
      expect(index).toBe(2);
      expect(acquireLease).toHaveBeenCalled();
      expect(releaseLease).toHaveBeenCalled();
    } finally {
      if (previousSecret === undefined) delete process.env["ANALYTICS_HASH_SECRET"];
      else process.env["ANALYTICS_HASH_SECRET"] = previousSecret;
    }
  });
});
