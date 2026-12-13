import { createRuntimeLogger } from "../../../packages/runtime-logger/src/index.js";
import { beforeEach, expect, it, vi } from "vitest";
import {
  processNextNormalizeEventsJobMock,
  processNextGroupIncidentJobMock,
  processNextBuildBundleJobMock,
  processNextBuildReproductionJobMock,
  processNextEvaluateAlertsJobMock,
  resetWorkerRuntimeMocks
} from "../../helpers/worker-runtime-mocks.js";
import { runWorkerFromEnv } from "../../../apps/worker/src/runtime.js";
import {
  createJobMaintenance,
  deliveryStepBudget,
  maintainIngestion
} from "../../../apps/worker/src/worker-steps.js";

beforeEach(resetWorkerRuntimeMocks);

it("bounds security work while preserving incident throughput in continuous and single passes", () => {
  for (const name of ["security-observations", "security-email", "deliver-webhook"]) {
    expect(deliveryStepBudget(name, false)).toBe(1);
    expect(deliveryStepBudget(name, true)).toBe(1);
  }
  for (const name of ["evaluate-alerts", "publish-incident-lifecycle", "delete-retained-object"]) {
    expect(deliveryStepBudget(name, false)).toBe(4);
    expect(deliveryStepBudget(name, true)).toBe(1);
  }
});

it("drains full cleanup batches promptly without flooding job summaries", async () => {
  const logger = createRuntimeLogger({
    app: "worker",
    service: "test",
    environment: "test",
    level: "silent"
  });
  const now = vi.spyOn(Date, "now").mockReturnValue(100000);
  try {
    const jobs = {
      maintain: vi.fn().mockResolvedValue(false).mockResolvedValueOnce(true),
      summary: vi
        .fn()
        .mockResolvedValue({ pending: 0, failed: 0, running: 0, oldestPendingSeconds: 0 })
    };
    const ingestion = vi
      .fn()
      .mockResolvedValue(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const maintain = createJobMaintenance(logger, jobs, ingestion);
    await maintain();
    now.mockReturnValue(100999);
    await maintain();
    expect(jobs.maintain).toHaveBeenCalledTimes(1);
    for (const t of [101000, 102000, 103000]) {
      now.mockReturnValue(t);
      await maintain();
    }
    expect(ingestion).toHaveBeenCalledTimes(3);
    expect(jobs.summary).toHaveBeenCalledTimes(1);
    now.mockReturnValue(162000);
    await maintain();
    expect(jobs.summary).toHaveBeenCalledTimes(2);
  } finally {
    now.mockRestore();
  }
});

it("finishes independent maintenance work if security cleanup fails", async () => {
  const query = vi
    .fn()
    .mockRejectedValueOnce(Error("temporary database failure"))
    .mockResolvedValue({ rows: [] });
  const admission = {
    claimDue: vi.fn().mockResolvedValue([]),
    reserve: vi.fn(),
    commit: vi.fn(),
    release: vi.fn(),
    isQueued: vi.fn(),
    mayWrite: vi.fn()
  };
  await expect(maintainIngestion({ query }, admission, { getObject: vi.fn() })).rejects.toThrow(
    "ingestion_admission_maintenance_retry"
  );
  expect(admission.claimDue).toHaveBeenCalledOnce();
  expect(query.mock.calls.some(([sql]) => String(sql).includes("analytics_usage_claims"))).toBe(
    true
  );
});

it("makes downstream progress in the same bounded pass while ingestion remains busy", async () => {
  processNextNormalizeEventsJobMock.mockResolvedValue({ processed: true });
  processNextGroupIncidentJobMock.mockResolvedValue({ processed: true });
  processNextBuildBundleJobMock.mockResolvedValue({ processed: true });
  await runWorkerFromEnv({ WORKER_RUN_ONCE: "1", ANALYTICS_HASH_SECRET: "test-secret" });
  expect(processNextNormalizeEventsJobMock).toHaveBeenCalledTimes(1);
  expect(processNextGroupIncidentJobMock).toHaveBeenCalledTimes(1);
  expect(processNextBuildBundleJobMock).toHaveBeenCalledTimes(1);
  expect(processNextBuildReproductionJobMock).toHaveBeenCalledTimes(1);
  expect(processNextEvaluateAlertsJobMock).toHaveBeenCalledTimes(1);
});
