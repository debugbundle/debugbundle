import { gzipSync } from "node:zlib";
import { expect, it, vi } from "vitest";
import { createEventEnvelope } from "../../../packages/shared-types/src/index.js";
import { isClientOriginRequestEvent } from "../../../packages/storage/src/request-security.js";
import { processNextNormalizeEventsJob } from "../../../apps/worker/src/processor.js";

it("excludes browser and mobile client SDKs from automatic server request security monitoring", () => {
  expect(isClientOriginRequestEvent({ sdk_name: "@debugbundle/sdk-browser", service: { runtime: "browser" } })).toBe(true);
  expect(isClientOriginRequestEvent({ sdk_name: "@debugbundle/react-native", service: { runtime: "react-native" } })).toBe(true);
  expect(isClientOriginRequestEvent({ sdk_name: "debugbundle-android", service: { runtime: "android" } })).toBe(true);
  expect(isClientOriginRequestEvent({ sdk_name: "debugbundle-swift", service: { runtime: "ios" } })).toBe(true);
  expect(isClientOriginRequestEvent({ sdk_name: "@debugbundle/sdk-node", service: { runtime: "node" } })).toBe(false);
  expect(isClientOriginRequestEvent({ sdk_name: "debugbundle-python", service: { runtime: "python" } })).toBe(false);
});

it.each([
  "demote",
  "sampled_in",
  "sampled_out",
  "drop",
  "allow",
  "threshold",
  "unspecified",
  "missing_receipt",
  "duplicate"
])(
  "keeps request observations downstream of admission, deduplication and policy for %s",
  async (mode) => {
    const event = createEventEnvelope({
      event_type: "request_event",
      service: { name: "checkout", environment: "production", runtime: "node" },
      payload: {
        method: "POST",
        path: "/admin/export",
        response_status: 403,
        duration_ms: 2,
        headers: {},
        query: {}
      }
    });
    const received = new Date().toISOString();
    const recordRequestSecurity = vi.fn();
    const queue = {
      enqueue: vi.fn(),
      dequeue: vi.fn().mockResolvedValue({
        project_id: "project",
        event_id: event.event_id,
        object_key: "test.json.gz",
        capture_preset: "balanced",
        ...(mode === "missing_receipt" ? {} : { received_at: received }),
        ...(["unspecified", "duplicate", "missing_receipt"].includes(mode)
          ? {}
          : {
              capture_rule: {
                rule_id: "a",
                action: mode.startsWith("sampled") ? "sample" : mode,
                outcome: mode,
                sample_rate: null,
                sample_event_class: null
              }
            })
      })
    };
    await processNextNormalizeEventsJob({
      queue,
      recordRequestSecurity,
      objectStore: {
        getObject: vi.fn().mockResolvedValue(gzipSync(Buffer.from(JSON.stringify(event))))
      },
      processedEventStore: {
        upsertProcessedEvent: vi.fn().mockResolvedValue({ inserted: mode !== "duplicate" })
      }
    });
    if (["allow", "threshold", "unspecified"].includes(mode)) {
      expect(recordRequestSecurity).toHaveBeenCalledOnce();
      expect(recordRequestSecurity).toHaveBeenCalledWith({
        projectId: "project",
        event,
        receivedAt: received
      });
    } else expect(recordRequestSecurity).not.toHaveBeenCalled();
    if (mode === "duplicate") expect(queue.enqueue).not.toHaveBeenCalled();
    else
      expect(queue.enqueue).toHaveBeenCalledWith(
        "group-incident",
        expect.objectContaining({ event_class: "context_signal" })
      );
  }
);
