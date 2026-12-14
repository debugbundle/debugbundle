import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import {
  processNextGroupIncidentJob,
  processNextNormalizeEventsJob
} from "../../../apps/worker/src/processor.js";
import { createEventEnvelope } from "../../../packages/shared-types/src/index.js";
import type { GroupIncidentJob, NormalizeEventsJob } from "../../../packages/storage/src/index.js";

const PROJECT_ID = "00000000-0000-4000-8000-000000000001";

describe("worker Noise Shield normalization and distinct-session threshold gate", () => {
  it("demotes Noise Shield HTTP 429 to context_signal while still recording Request Security", async () => {
    const event = createEventEnvelope({
      event_type: "request_event",
      service: { name: "api", environment: "production", runtime: "php", framework: "laravel" },
      payload: {
        method: "GET",
        path: "/api/events",
        query: {},
        headers: {},
        response_status: 429,
        duration_ms: 11
      }
    });

    const normalizeJob: NormalizeEventsJob = {
      project_id: PROJECT_ID,
      event_id: event.event_id,
      object_key: "raw/429.json.gz",
      received_at: "2026-12-14T10:00:00.000Z",
      capture_preset: "balanced",
      noise_shield: {
        shield_key: "demote_rate_limit_429",
        outcome: "demoted",
        reason: "HTTP 429 rate-limit response demoted to context.",
        sample_title: "GET /api/events (429)"
      }
    };

    const enqueue = vi.fn().mockResolvedValue(undefined);
    const recordRequestSecurity = vi.fn().mockResolvedValue(undefined);
    await processNextNormalizeEventsJob({
      queue: {
        dequeue: vi.fn().mockResolvedValueOnce(normalizeJob),
        enqueue
      } as never,
      objectStore: {
        getObject: vi.fn().mockResolvedValue(gzipSync(Buffer.from(JSON.stringify(event), "utf8")))
      },
      processedEventStore: {
        upsertProcessedEvent: vi.fn().mockResolvedValue({ inserted: true })
      },
      recordRequestSecurity
    });

    // Security tracking MUST still observe 429 rate-limit bursts!
    expect(recordRequestSecurity).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith(
      "group-incident",
      expect.objectContaining({
        event_class: "context_signal",
        matched_fields: expect.arrayContaining(["noise_shield_demote"])
      })
    );
  });

  it("hashes session_id and forwards noise_shield_threshold from normalize to group-incident gate", async () => {
    const event = createEventEnvelope({
      event_type: "frontend_exception",
      service: { name: "web", environment: "production", runtime: "browser", framework: "react" },
      correlation: { session_id: "raw-visitor-session-123" },
      payload: {
        name: "Error",
        message: "Resource error",
        stack: "Error: Resource error",
        route: "/checkout",
        browser: { name: "Chrome", version: "131.0.0.0" },
        browser_event: {
          kind: "resource_error",
          message: null,
          file_name: "https://app.example.com/assets/app.js",
          line_number: null,
          column_number: null,
          opaque: true,
          page: {
            url: "https://app.example.com/checkout",
            referrer: null,
            visibility_state: "visible",
            ready_state: "complete"
          },
          target: { tag_name: "script", source_url: "https://app.example.com/assets/app.js" }
        }
      }
    });

    const normalizeJob: NormalizeEventsJob = {
      project_id: PROJECT_ID,
      event_id: event.event_id,
      object_key: "raw/script.json.gz",
      received_at: "2026-12-14T10:00:00.000Z",
      capture_preset: "balanced",
      noise_shield: {
        shield_key: "smart_resource_filtering",
        outcome: "thresholded",
        reason: "First-party critical asset failure gated by distinct-session threshold.",
        sample_title: "JavaScript asset failed to load: app.js (app.example.com)",
        threshold_count: 3,
        threshold_window_seconds: 900,
        threshold_group_by: "resource",
        threshold_count_mode: "distinct_sessions"
      }
    };

    const enqueuedGroupJobs: GroupIncidentJob[] = [];
    await processNextNormalizeEventsJob({
      queue: {
        dequeue: vi.fn().mockResolvedValueOnce(normalizeJob),
        enqueue: vi.fn().mockImplementation(async (name, payload) => {
          if (name === "group-incident") enqueuedGroupJobs.push(payload as GroupIncidentJob);
        })
      } as never,
      objectStore: {
        getObject: vi.fn().mockResolvedValue(gzipSync(Buffer.from(JSON.stringify(event), "utf8")))
      },
      processedEventStore: {
        upsertProcessedEvent: vi.fn().mockResolvedValue({ inserted: true })
      }
    });

    expect(enqueuedGroupJobs).toHaveLength(1);
    const groupJob = enqueuedGroupJobs[0]!;
    expect(groupJob.noise_shield_threshold).toMatchObject({
      shield_key: "smart_resource_filtering",
      threshold_count: 3,
      threshold_window_seconds: 900,
      threshold_count_mode: "distinct_sessions",
      bucket_key: JSON.stringify(["resource", "app.example.com", "/assets/app.js"])
    });
    expect(groupJob.noise_shield_threshold?.session_key).toMatch(/^[0-9a-f]{64}$/);
    expect(groupJob.noise_shield_threshold?.session_key).not.toContain("raw-visitor-session-123");

    // When below threshold -> group-incident returns threshold_pending with zero incident upsert.
    const upsertIncident = vi.fn();
    const evaluateNoiseShieldThresholdGate = vi
      .fn()
      .mockResolvedValueOnce({ status: "pending", count: 1 });
    const consumeNoiseShieldThresholdEvents = vi.fn().mockResolvedValue(undefined);

    const pendingResult = await processNextGroupIncidentJob({
      queue: {
        dequeue: vi.fn().mockResolvedValueOnce(groupJob),
        enqueue: vi.fn()
      } as never,
      incidentStore: {
        upsertIncident,
        insertIncidentEvent: vi.fn(),
        markIncidentSpiking: vi.fn()
      },
      noiseShieldStore: {
        evaluateNoiseShieldThresholdGate,
        consumeNoiseShieldThresholdEvents
      },
      frequencyCounter: { recordOccurrence: vi.fn() },
      lifecycleWebhookPublisher: { publish: vi.fn() }
    });

    expect(pendingResult).toEqual({ processed: true, reason: "threshold_pending" });
    expect(upsertIncident).not.toHaveBeenCalled();
    expect(consumeNoiseShieldThresholdEvents).not.toHaveBeenCalled();
  });
});
