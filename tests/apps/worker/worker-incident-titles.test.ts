import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { buildBundle } from "../../../packages/bundle-engine/src/index.js";
import { createEventEnvelope } from "../../../packages/shared-types/src/index.js";
import {
  deriveIncidentTitle,
  humanizeEventType,
  isMachineGeneratedIncidentTitle,
  processNextGroupIncidentJob,
  processNextNormalizeEventsJob
} from "../../../apps/worker/src/processor.js";

describe("worker incident titles", () => {
  it("preserves the worker helper exports", () => {
    expect(deriveIncidentTitle({ event_type: "log_event", normalized_message: "log_event" })).toBe(
      "Application log error"
    );
    expect(humanizeEventType("error_suppressed")).toBe("Error Suppressed");
    expect(
      isMachineGeneratedIncidentTitle({ event_type: "log_event", normalized_message: "{}" })
    ).toBe(true);
  });

  it("uses one concise title for persisted incidents and all notification channels, including old queued jobs", async () => {
    const message = `IllegalStateException: patients unavailable ${"at {dynamic}//io.undertow.ManagedFilter.doFilter(ManagedFilter.java:{dynamic}) ".repeat(100)}`;
    const queue = {
      dequeue: vi.fn().mockResolvedValue({
        project_id: "proj_123",
        event_id: "evt_123",
        event_type: "log_event",
        service_name: "wildfly",
        environment: "staging",
        fingerprint: "unchanged_fingerprint",
        normalized_message: message,
        occurred_at: "2026-10-05T10:00:00.000Z",
        severity: "low"
      }),
      enqueue: vi.fn().mockResolvedValue(undefined)
    };
    const incidentStore = {
      upsertIncident: vi.fn().mockResolvedValue({
        incident_id: "inc_123",
        matched_fields: ["normalized_message"],
        status: "open",
        regressed_now: false,
        occurrence_count: 1,
        duplicate_event: false
      }),
      insertIncidentEvent: vi.fn().mockResolvedValue(undefined),
      markIncidentSpiking: vi.fn().mockResolvedValue(false)
    };
    const frequencyCounter = {
      recordOccurrence: vi.fn().mockResolvedValue({
        occurrences_1m: 1,
        occurrences_5m: 1,
        occurrences_1h: 1,
        occurrences_24h: 1,
        baseline_1h_per_5m: 1,
        spike_ratio_5m_to_1h: 1,
        has_sufficient_baseline: true,
        is_spiking: false
      })
    };
    const alertEvaluationQueue = { enqueue: vi.fn().mockResolvedValue(undefined) };
    const lifecycleWebhookPublisher = { publish: vi.fn().mockResolvedValue(undefined) };
    const githubDispatchPublisher = { publish: vi.fn().mockResolvedValue(undefined) };

    await processNextGroupIncidentJob({
      queue,
      incidentStore,
      frequencyCounter,
      alertEvaluationQueue,
      lifecycleWebhookPublisher,
      githubDispatchPublisher
    });

    const title = "IllegalStateException: patients unavailable";
    expect(incidentStore.upsertIncident).toHaveBeenCalledWith(
      expect.objectContaining({ title, fingerprint: "unchanged_fingerprint" })
    );
    expect(alertEvaluationQueue.enqueue).toHaveBeenCalledWith(
      "evaluate-alerts",
      expect.objectContaining({ summary: title })
    );
    expect(lifecycleWebhookPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: "bundle.created", title })
    );
    expect(githubDispatchPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: "bundle.created", title })
    );
  });

  it("reuses the canonical stored incident title for repeats, regressions, spikes, webhooks, and improvements", async () => {
    const queue = {
      dequeue: vi.fn().mockResolvedValue({
        project_id: "proj_123",
        event_id: "evt_repeat_1",
        event_type: "frontend_exception",
        service_name: "storefront-web",
        environment: "production",
        fingerprint: "fp_ma_existing",
        normalized_message: "Ma",
        incident_title: "Browser error (Ma)",
        occurred_at: "2026-12-17T10:00:00.000Z",
        severity: "high"
      }),
      enqueue: vi.fn().mockResolvedValue(undefined)
    };
    const incidentStore = {
      upsertIncident: vi.fn().mockResolvedValue({
        incident_id: "inc_ma_existing",
        title: "Ma",
        matched_fields: ["environment", "normalized_message", "error_type"],
        status: "regressed",
        created_now: false,
        regressed_now: true,
        occurrence_count: 3,
        duplicate_event: false
      }),
      insertIncidentEvent: vi.fn().mockResolvedValue(undefined),
      markIncidentSpiking: vi.fn().mockResolvedValue(true)
    };
    const frequencyCounter = {
      recordOccurrence: vi.fn().mockResolvedValue({
        occurrences_1m: 10,
        occurrences_5m: 30,
        occurrences_1h: 5,
        occurrences_24h: 35,
        baseline_1h_per_5m: 1,
        spike_ratio_5m_to_1h: 30,
        has_sufficient_baseline: true,
        is_spiking: true
      })
    };
    const alertEvaluationQueue = { enqueue: vi.fn().mockResolvedValue(undefined) };
    const lifecycleWebhookPublisher = { publish: vi.fn().mockResolvedValue(undefined) };
    const githubDispatchPublisher = { publish: vi.fn().mockResolvedValue(undefined) };
    const deferImprovement = vi.fn().mockResolvedValue(undefined);

    await processNextGroupIncidentJob({
      queue,
      incidentStore,
      frequencyCounter,
      alertEvaluationQueue,
      lifecycleWebhookPublisher,
      githubDispatchPublisher,
      deferImprovement
    });

    expect(incidentStore.upsertIncident).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Browser error (Ma)" })
    );
    expect(deferImprovement).toHaveBeenCalledWith(
      expect.objectContaining({ incident_title: "Ma" })
    );
    expect(alertEvaluationQueue.enqueue).toHaveBeenCalledWith(
      "evaluate-alerts",
      expect.objectContaining({ condition_type: "severity_threshold", summary: "Ma" })
    );
    expect(alertEvaluationQueue.enqueue).toHaveBeenCalledWith(
      "evaluate-alerts",
      expect.objectContaining({ condition_type: "incident_regressed", summary: "Ma" })
    );
    expect(alertEvaluationQueue.enqueue).toHaveBeenCalledWith(
      "evaluate-alerts",
      expect.objectContaining({ condition_type: "error_spike", summary: "Ma" })
    );
    expect(lifecycleWebhookPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: "bundle.reopened", title: "Ma" })
    );
    expect(lifecycleWebhookPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: "incident.spike_detected", title: "Ma" })
    );
    expect(githubDispatchPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: "bundle.reopened", title: "Ma" })
    );
    expect(githubDispatchPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: "incident.spike_detected", title: "Ma" })
    );
  });

  it("flows normalized incident_title and verified occurrence_context through normalize -> group -> bundle while preserving raw evidence", async () => {
    const event = createEventEnvelope({
      event_id: "550e8400-e29b-41d4-a716-446655440099",
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: {
        name: "storefront-web",
        environment: "production",
        runtime: "browser",
        framework: null
      },
      payload: {
        name: "Error",
        message: "Ma",
        stack: "Error: Ma\n    at unknown (unknown:1:1)",
        route: "/checkout/guest-abc123",
        browser: { name: "unknown", version: "unknown" },
        device: {
          user_agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) CriOS/130.0",
          os: { name: "iOS", version: "18.0" },
          device_type: "mobile",
          screen: { width: 390, height: 844 },
          viewport: { width: 390, height: 844 },
          device_pixel_ratio: 3,
          touch_capable: true,
          language: "en-US",
          connection_type: "4g",
          color_scheme_preference: "light"
        }
      }
    });

    const queuedGroupJobs: unknown[] = [];
    await processNextNormalizeEventsJob({
      queue: {
        dequeue: vi.fn().mockResolvedValue({
          project_id: "proj_1",
          event_id: event.event_id,
          object_key: "raw-events/proj_1/event.json.gz"
        }),
        enqueue: vi.fn(async (_name: string, payload: unknown) => {
          queuedGroupJobs.push(payload);
        })
      } as never,
      objectStore: {
        getObject: vi.fn().mockResolvedValue(gzipSync(Buffer.from(JSON.stringify(event), "utf8")))
      },
      processedEventStore: {
        upsertProcessedEvent: vi.fn().mockResolvedValue({ inserted: true })
      }
    });

    expect(queuedGroupJobs).toHaveLength(1);
    const groupJob = queuedGroupJobs[0] as Record<string, unknown>;
    expect(groupJob["incident_title"]).toBe("Browser error (Ma)");
    expect(groupJob["normalized_message"]).toBe("Ma");
    expect(groupJob["occurrence_context"]).toEqual({
      route: "/checkout/{param}",
      os: "iOS",
      device_type: "mobile"
    });

    const alertEvaluationQueue = { enqueue: vi.fn().mockResolvedValue(undefined) };
    await processNextGroupIncidentJob({
      queue: {
        dequeue: vi.fn().mockResolvedValue(groupJob),
        enqueue: vi.fn().mockResolvedValue(undefined)
      } as never,
      alertEvaluationQueue,
      incidentStore: {
        upsertIncident: vi.fn().mockResolvedValue({
          incident_id: "inc_ma_1",
          title: "Browser error (Ma)",
          matched_fields: groupJob["matched_fields"] as string[],
          status: "open",
          created_now: true,
          regressed_now: false,
          occurrence_count: 1,
          duplicate_event: false
        }),
        insertIncidentEvent: vi.fn().mockResolvedValue(undefined),
        markIncidentSpiking: vi.fn().mockResolvedValue(false)
      },
      frequencyCounter: {
        recordOccurrence: vi.fn().mockResolvedValue({
          occurrences_1m: 1,
          occurrences_5m: 1,
          occurrences_1h: 1,
          occurrences_24h: 1,
          baseline_1h_per_5m: 1,
          spike_ratio_5m_to_1h: 1,
          has_sufficient_baseline: false,
          is_spiking: false
        })
      },
      lifecycleWebhookPublisher: { publish: vi.fn().mockResolvedValue(undefined) }
    });

    expect(alertEvaluationQueue.enqueue).toHaveBeenCalledWith(
      "evaluate-alerts",
      expect.objectContaining({
        condition_type: "new_incident",
        summary: "Browser error (Ma)",
        occurrence_context: {
          route: "/checkout/{param}",
          os: "iOS",
          device_type: "mobile"
        }
      })
    );

    const bundle = buildBundle({
      job: { trigger: "occurrence_threshold" },
      incident: {
        incident_id: "inc_ma_1",
        project_id: "proj_1",
        service_id: "svc_1",
        service_name: "storefront-web",
        service_runtime: "browser",
        service_framework: null,
        environment: "production",
        fingerprint: String(groupJob["fingerprint"]),
        title: "Browser error (Ma)",
        severity: "high",
        first_seen_at: event.occurred_at,
        last_seen_at: event.occurred_at,
        occurrence_count: 1,
        source_event_types: ["frontend_exception"]
      },
      bundleMetadata: {
        generation_number: 1,
        created_at: event.occurred_at,
        updated_at: event.occurred_at,
        source_event_id: event.event_id,
        source_occurred_at: event.occurred_at
      },
      sourceEnvelopes: [event],
      probeDataItems: []
    });

    expect(bundle.summary.title).toBe("Browser error (Ma)");
    expect(bundle.summary.error_message).toBe("Ma");
    expect(bundle.context.error?.name).toBe("Error");
    expect(bundle.context.error?.message).toBe("Ma");
  });

  it("keeps distinct incidents with identical fallback titles separable by fingerprint and incident ID", async () => {
    const first = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: {
        name: "storefront-web",
        environment: "production",
        runtime: "browser",
        framework: null
      },
      payload: {
        name: "Error",
        message: "undefined",
        stack: "Error: undefined\n    at a (https://app.example.com/assets/chunk-a1b2c3d4.js:1:10)",
        browser: { name: "Chrome", version: "130.0" }
      }
    });
    const second = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: {
        name: "storefront-web",
        environment: "production",
        runtime: "browser",
        framework: null
      },
      payload: {
        name: "Error",
        message: "null",
        stack: "Error: null\n    at b (https://app.example.com/assets/chunk-e5f6a7b8.js:2:20)",
        browser: { name: "Chrome", version: "130.0" }
      }
    });

    const jobs: Array<Record<string, unknown>> = [];
    for (const event of [first, second]) {
      await processNextNormalizeEventsJob({
        queue: {
          dequeue: vi.fn().mockResolvedValue({
            project_id: "proj_1",
            event_id: event.event_id,
            object_key: `raw-events/proj_1/${event.event_id}.json.gz`
          }),
          enqueue: vi.fn(async (_name: string, payload: unknown) => {
            jobs.push(payload as Record<string, unknown>);
          })
        } as never,
        objectStore: {
          getObject: vi.fn().mockResolvedValue(gzipSync(Buffer.from(JSON.stringify(event), "utf8")))
        },
        processedEventStore: {
          upsertProcessedEvent: vi.fn().mockResolvedValue({ inserted: true })
        }
      });
    }

    expect(jobs).toHaveLength(2);
    expect(jobs[0]?.["incident_title"]).toBe("Browser error");
    expect(jobs[1]?.["incident_title"]).toBe("Browser error");
    expect(jobs[0]?.["fingerprint"]).not.toBe(jobs[1]?.["fingerprint"]);
  });
});
