import { describe, expect, it, vi } from "vitest";

import {
  buildAnalyticsBundleObjectKey,
  buildAnalyticsJourneyObjectKey,
  buildAnalyticsRawEventObjectKey,
  createIncidentContextEventStore,
  createPostgresMetadataStore,
  deleteProjectObjects
} from "../../../packages/storage/src/index.js";
import { createProcessedEventStore } from "../../../packages/storage/src/processed-event-store.js";

describe("storage object helpers", () => {
  it("deletes debug, improvement, and analytics project object prefixes", async (): Promise<void> => {
    const deleteObjectsByPrefix = vi.fn().mockResolvedValue(undefined);

    await deleteProjectObjects({ deleteObjectsByPrefix }, "proj_abc");

    expect(deleteObjectsByPrefix).toHaveBeenCalledTimes(8);
    expect(deleteObjectsByPrefix).toHaveBeenNthCalledWith(1, "raw-events/proj_abc/");
    expect(deleteObjectsByPrefix).toHaveBeenNthCalledWith(2, "bundles/proj_abc/");
    expect(deleteObjectsByPrefix).toHaveBeenNthCalledWith(3, "improvement-bundles/proj_abc/");
    expect(deleteObjectsByPrefix).toHaveBeenNthCalledWith(4, "reproductions/proj_abc/");
    expect(deleteObjectsByPrefix).toHaveBeenNthCalledWith(5, "analytics-events/proj_abc/");
    expect(deleteObjectsByPrefix).toHaveBeenNthCalledWith(6, "analytics-journeys/proj_abc/");
    expect(deleteObjectsByPrefix).toHaveBeenNthCalledWith(7, "analytics-bundles/proj_abc/");
    expect(deleteObjectsByPrefix).toHaveBeenNthCalledWith(8, "project-icons/proj_abc/");
  });

  it("builds analytics object keys from the public storage contract", (): void => {
    const occurredAt = new Date("2026-07-07T09:08:07.000Z");

    expect(
      buildAnalyticsRawEventObjectKey({
        projectId: "proj_abc",
        eventId: "evt_123",
        occurredAt
      })
    ).toBe("analytics-events/proj_abc/2026/07/07/09/evt_123.json.gz");
    expect(buildAnalyticsJourneyObjectKey("proj_abc", "sample_123")).toBe(
      "analytics-journeys/proj_abc/sample_123.json.gz"
    );
    expect(buildAnalyticsBundleObjectKey("proj_abc", "gen_123")).toBe(
      "analytics-bundles/proj_abc/gen_123/analytics-bundle.json.gz"
    );
  });

  it("sanitizes NUL bytes and unpaired surrogates before Postgres text writes", async (): Promise<void> => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          event_id: "evt_123",
          id: "svc_1",
          incident_id: "inc_1",
          status: "open",
          occurrence_count: 1,
          matched_fields: ["normalized_message"]
        }
      ]
    });

    const processedStore = createProcessedEventStore({ query });
    await processedStore.upsertProcessedEvent({
      event_id: "evt_123",
      project_id: "proj_123",
      event_type: "backend_exception",
      fingerprint: "fp_123",
      normalized_message: "boom\u0000 \ud800 🚀 \udc00"
    });
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("INSERT INTO processed_events"),
      ["evt_123", "proj_123", "backend_exception", "fp_123", "boom \uFFFD 🚀 \uFFFD"]
    );

    const contextStore = createIncidentContextEventStore({ query });
    await contextStore.record({
      event_id: "evt_123",
      project_id: "proj_123",
      environment: "prod\u0000",
      service_name: "api\ud800svc",
      event_type: "log_event",
      trace_id: "tr\u0000ace",
      request_id: "req\udc00id",
      object_key: "raw/evt\u0000.json.gz",
      occurred_at: "2027-01-01T08:42:00.000Z"
    });
    const contextParams = query.mock.calls[1]?.[1] as unknown[];
    expect(contextParams.slice(2, 8)).toEqual([
      "prod",
      "api\uFFFDsvc",
      "log_event",
      "trace",
      "req\uFFFDid",
      "raw/evt.json.gz"
    ]);

    const metadataQuery = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ id: "svc_1" }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            incident_id: "inc_1",
            title: "bad \uFFFD 🚀",
            matched_fields: ["normalized_message"],
            status: "open",
            occurrence_count: 1,
            created_now: true
          }
        ]
      });
    const metadataStore = createPostgresMetadataStore({ query: metadataQuery });
    await metadataStore.upsertIncident({
      project_id: "proj_123",
      service_name: "api\u0000svc",
      environment: "prod\ud800",
      fingerprint: "fp_123",
      fingerprint_version: "v5",
      title: "bad\u0000 \ud800 🚀",
      severity: "high",
      occurred_at: "2027-01-01T08:42:00.000Z",
      event_id: "evt_123",
      event_type: "backend_exception",
      matched_fields: ["normalized_message"]
    });
    expect(metadataQuery.mock.calls[0]?.[1]).toEqual(["proj_123", "apisvc", "prod\uFFFD"]);
    expect(metadataQuery.mock.calls[2]?.[1]?.[3]).toBe("prod\uFFFD");
    expect(metadataQuery.mock.calls[2]?.[1]?.[6]).toBe("bad \uFFFD 🚀");
  });
});
