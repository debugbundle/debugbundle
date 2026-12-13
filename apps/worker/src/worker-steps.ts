import type { WorkerJobStore } from "../../../packages/storage/src/worker-job-store.js";
import { pruneSecurityHistory } from "../../../packages/storage/src/security-worker.js";
import { expireUnfinishedAnalyticsIngestionClaims } from "../../../packages/storage/src/analytics-ingestion-admission.js";
import { reconcileRawIngestionAdmissions } from "../../../packages/storage/src/raw-ingestion-reconciliation.js";
import type { RawIngestionAdmissionStore } from "../../../packages/storage/src/raw-ingestion-admission.js";
import type { ObjectStoreReader } from "../../../packages/storage/src/object-store-types.js";
import type { Queryable } from "../../../packages/storage/src/types.js";
import { getErrorMessage, type RuntimeLogger } from "../../../packages/runtime-logger/src/index.js";
import type { RedisQueueClient } from "../../../packages/storage/src/index.js";
import { captureWorkerDogfoodingStepFailure } from "./dogfooding.js";
import type { WorkerQueue } from "./processor.js";
import type { WorkerShutdownState } from "./worker-env.js";

export function createJobMaintenance(
  logger: RuntimeLogger,
  jobs: Pick<WorkerJobStore, "maintain" | "summary">,
  ingestion: () => Promise<boolean>
): () => Promise<void> {
  let lastPass = 0,
    interval = 60_000,
    lastSummary = 0;
  return async (): Promise<void> => {
    if (Date.now() - lastPass < interval) return;
    lastPass = Date.now();
    await runWorkerStep(logger, "worker-job-maintenance", async () => {
      // Drain both queues independently. Catch-up must not increase log frequency.
      interval = (await jobs.maintain()) ? 1000 : 60_000;
      if (await ingestion()) interval = 1000;
      if (Date.now() - lastSummary < 60_000) return;
      lastSummary = Date.now();
      const summary = await jobs.summary();
      if (summary.failed > 0) logger.warn(summary, "worker_jobs_require_attention");
      else logger.info(summary, "worker_job_backlog");
    });
  };
}

// Wait for every cleanup operation before reporting an error or scheduling a shorter pass.
export async function maintainIngestion(
  db: Queryable,
  admission: RawIngestionAdmissionStore,
  objects: ObjectStoreReader
): Promise<boolean> {
  const results = await Promise.allSettled([
    pruneSecurityHistory(db),
    reconcileRawIngestionAdmissions(admission, objects),
    expireUnfinishedAnalyticsIngestionClaims(db)
  ]);
  const [security, raw, analytics] = results;
  if (
    security.status === "rejected" ||
    raw.status === "rejected" ||
    analytics.status === "rejected"
  )
    throw new Error("ingestion_admission_maintenance_retry");
  return security.value;
}

// Match bounded incident fan-out without letting one lane monopolize the worker.
export function deliveryStepBudget(name: string, runOnce: boolean): number {
  if (runOnce) return 1;
  return ["evaluate-alerts", "publish-incident-lifecycle", "delete-retained-object"].includes(name)
    ? 4
    : 1;
}

export async function runWorkerLane(input: {
  logger: RuntimeLogger;
  name: string;
  shutdown: WorkerShutdownState;
  idleIntervalMs: number;
  processPass(): Promise<{ processed: boolean }>;
}): Promise<void> {
  while (!input.shutdown.isShuttingDown()) {
    const result = await runWorkerProcessStep(input.logger, input.name, () => input.processPass());
    await input.shutdown.waitForNextPoll(result.processed ? 0 : input.idleIntervalMs);
  }
}

export function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

export async function runWorkerStep(
  logger: RuntimeLogger,
  jobName: string,
  work: () => Promise<void>
): Promise<boolean> {
  try {
    await work();
    return true;
  } catch (error) {
    logger.error(
      { error_message: getErrorMessage(error, "unknown_worker_step_error"), job_name: jobName },
      "worker_step_failed"
    );
    captureWorkerDogfoodingStepFailure(jobName, error);
    return false;
  }
}

export async function runWorkerProcessStep<Result extends { processed: boolean; reason?: string }>(
  logger: RuntimeLogger,
  jobName: string,
  work: () => Promise<Result>,
  claimTracker?: {
    ackClaimedJobs(result?: { processed: boolean; reason?: string }): Promise<void>;
    dropClaimedJobs(): void;
    failClaimedJobs?(): Promise<void>;
  }
): Promise<Result> {
  try {
    const result = await work();
    await claimTracker?.ackClaimedJobs(result);
    return result;
  } catch (error) {
    if (claimTracker?.failClaimedJobs) {
      await claimTracker.failClaimedJobs().catch(() => claimTracker.dropClaimedJobs());
    } else {
      claimTracker?.dropClaimedJobs();
    }
    logger.error(
      { error_message: getErrorMessage(error, "unknown_worker_step_error"), job_name: jobName },
      "worker_step_failed"
    );
    captureWorkerDogfoodingStepFailure(jobName, error);
    return {
      processed: false,
      reason: "step_error"
    } as Result;
  }
}

export interface ClaimTrackingWorkerQueue extends WorkerQueue {
  acquireLease(key: string, ttlSeconds: number): Promise<boolean>;
  ackClaimedJobs(result?: { processed: boolean; reason?: string }): Promise<void>;
  close(): Promise<void>;
  dropClaimedJobs(): void;
  releaseLease(key: string): Promise<void>;
}

export function createClaimTrackingWorkerQueue(queue: RedisQueueClient): ClaimTrackingWorkerQueue {
  let pendingAcks: Array<() => Promise<void>> = [];

  return {
    ...queue,
    dequeue: (async (jobName: Parameters<RedisQueueClient["claim"]>[0]) => {
      const claimed = await queue.claim(jobName);
      if (claimed === null) {
        return null;
      }

      pendingAcks.push(() => claimed.ack());
      return claimed.payload;
    }) as WorkerQueue["dequeue"],
    async ackClaimedJobs(): Promise<void> {
      const acks = pendingAcks;
      pendingAcks = [];
      for (const ack of acks) {
        await ack();
      }
    },
    dropClaimedJobs(): void {
      pendingAcks = [];
    }
  };
}
