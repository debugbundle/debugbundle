import { describe, expect, it, vi } from "vitest";

import {
  processNextCleanupRetentionJob,
  processNextNormalizeEventsJob
} from "../../../apps/worker/src/processor.js";

it("retries a missing raw event until its processed receipt can be confirmed", async () => {
  const missing = new Error("s3_object_not_found");
  const unavailable = new Error("receipt store unavailable");
  const job = { project_id: "project-a", event_id: "event-1", object_key: "raw/event-1" };
  const queue = { enqueue: vi.fn(), dequeue: vi.fn().mockResolvedValue(job) };
  const objectStore = { getObject: vi.fn().mockRejectedValue(missing) };
  const upsertProcessedEvent = vi.fn();
  const dependencies = { queue, objectStore, processedEventStore: { upsertProcessedEvent } };
  await expect(processNextNormalizeEventsJob(dependencies)).rejects.toBe(missing);

  const hasProcessedEvent = vi
    .fn()
    .mockRejectedValueOnce(unavailable)
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  const retry = () =>
    processNextNormalizeEventsJob({
      ...dependencies,
      processedEventStore: { upsertProcessedEvent, hasProcessedEvent }
    });
  await expect(retry()).rejects.toBe(unavailable);
  await expect(retry()).rejects.toBe(missing);
  await expect(retry()).resolves.toEqual({ processed: true });
  expect(hasProcessedEvent).toHaveBeenLastCalledWith(job.project_id, job.event_id);
  expect(upsertProcessedEvent).not.toHaveBeenCalled();
  expect(queue.enqueue).not.toHaveBeenCalled();
});

describe("worker retention cleanup processor", () => {
  it("should return no_jobs when the cleanup-retention queue is empty", async (): Promise<void> => {
    const result = await processNextCleanupRetentionJob({
      queue: {
        enqueue: vi.fn(),
        dequeue: vi.fn().mockResolvedValue(null)
      },
      retentionCleanupRunner: {
        runCleanup: vi.fn()
      }
    });

    expect(result).toEqual({ processed: false, reason: "no_jobs" });
  });

  it("should execute the retention cleanup runner for queued cleanup-retention work", async (): Promise<void> => {
    const runCleanup = vi.fn().mockResolvedValue(undefined);

    const result = await processNextCleanupRetentionJob({
      queue: {
        enqueue: vi.fn(),
        dequeue: vi.fn().mockResolvedValue({ scheduled_at: "2026-04-04T12:00:00.000Z" })
      },
      retentionCleanupRunner: {
        runCleanup
      }
    });

    expect(runCleanup).toHaveBeenCalledWith({ scheduled_at: "2026-04-04T12:00:00.000Z" });
    expect(result).toEqual({ processed: true });
  });

  it("queues one continuation with the same cutoff when cleanup still has work", async () => {
    const job = { scheduled_at: "2026-10-03T00:00:00.000Z" };
    const enqueue = vi.fn().mockResolvedValue(undefined);
    await processNextCleanupRetentionJob({
      queue: { dequeue: vi.fn().mockResolvedValue(job), enqueue },
      retentionCleanupRunner: { runCleanup: vi.fn().mockResolvedValue({ has_more: true }) }
    });
    expect(enqueue).toHaveBeenCalledExactlyOnceWith("cleanup-retention", job);
  });

  it("propagates continuation enqueue failure so durable work can retry", async () => {
    await expect(
      processNextCleanupRetentionJob({
        queue: {
          dequeue: vi.fn().mockResolvedValue({ scheduled_at: "2026-10-03T00:00:00.000Z" }),
          enqueue: vi.fn().mockRejectedValue(new Error("queue_unavailable"))
        },
        retentionCleanupRunner: { runCleanup: vi.fn().mockResolvedValue({ has_more: true }) }
      })
    ).rejects.toThrow("queue_unavailable");
  });
});
