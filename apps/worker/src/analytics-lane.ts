import type { RuntimeLogger } from "../../../packages/runtime-logger/src/index.js";
import type {
  AnalyticsBundleGenerationStore,
  AnalyticsJourneySampleStore,
  AnalyticsMetricsStore,
  AnalyticsOpportunityEvaluator,
  AnalyticsOpportunitySchedulerStore,
  AnalyticsRollupStore,
  AnalyticsSettingsStore,
  AnalyticsUsageStore,
  BillingStore,
  ObjectStoreClient,
  ObjectStoreReader
} from "../../../packages/storage/src/index.js";
import {
  processNextAggregateAnalyticsEventsJob,
  type AggregateAnalyticsWorkerQueue
} from "./analytics-aggregation.js";
import { processNextBuildAnalyticsBundleJob } from "./analytics-bundle-processor.js";
import {
  processNextEvaluateAnalyticsOpportunitiesJob,
  type AnalyticsOpportunityEvaluationQueue
} from "./analytics-opportunity-evaluation.js";
import type { DurableWorkerQueue } from "./durable-queue.js";
import type { WorkerShutdownState } from "./worker-env.js";
import { runWorkerProcessStep } from "./worker-steps.js";

const ANALYTICS_AGGREGATION_STEP_BUDGET = 8;

export interface AnalyticsLaneDependencies {
  logger: RuntimeLogger;
  queue: DurableWorkerQueue;
  shutdownState: WorkerShutdownState;
  runOnce: boolean;
  objectStore: ObjectStoreClient & ObjectStoreReader;
  analyticsRollupStore: AnalyticsRollupStore;
  analyticsSettingsStore: AnalyticsSettingsStore;
  analyticsJourneySampleStore: AnalyticsJourneySampleStore;
  analyticsUsageStore: AnalyticsUsageStore;
  analyticsBundleGenerationStore: AnalyticsBundleGenerationStore;
  analyticsMetricsStore: AnalyticsMetricsStore;
  analyticsOpportunitySchedulerStore: AnalyticsOpportunitySchedulerStore;
  analyticsOpportunityEvaluator: AnalyticsOpportunityEvaluator;
  billingStore: BillingStore;
  resolveOrganizationIdForProject: (projectId: string) => Promise<string | null>;
}

/**
 * Isolated worker pass for analytics aggregation, opportunity evaluation, and
 * AnalyticsBundle generation so high-volume analytics traffic never stalls
 * real-time error normalization, grouping, or alerting.
 */
export function createAnalyticsLaneProcessor(
  deps: AnalyticsLaneDependencies
): () => Promise<{ processed: boolean }> {
  return async (): Promise<{ processed: boolean }> => {
    let processed = false;
    const aggregationBudget = deps.runOnce ? 1 : ANALYTICS_AGGREGATION_STEP_BUDGET;

    for (
      let index = 0;
      index < aggregationBudget && !deps.shutdownState.isShuttingDown();
      index++
    ) {
      const result = await runWorkerProcessStep(
        deps.logger,
        "aggregate-analytics-events",
        async () =>
          processNextAggregateAnalyticsEventsJob({
            queue: deps.queue as unknown as AggregateAnalyticsWorkerQueue,
            objectStore: deps.objectStore,
            analyticsRollupStore: deps.analyticsRollupStore,
            analyticsJourneySamples: {
              analyticsSettingsStore: deps.analyticsSettingsStore,
              analyticsJourneySampleStore: deps.analyticsJourneySampleStore,
              analyticsUsageStore: deps.analyticsUsageStore,
              billingStore: deps.billingStore,
              resolveOrganizationIdForProject: deps.resolveOrganizationIdForProject,
              acquireLease: (key, ttlSeconds) => deps.queue.acquireLease(key, ttlSeconds),
              releaseLease: (key) => deps.queue.releaseLease(key),
              objectStore: deps.objectStore
            }
          }),
        deps.queue
      );
      processed ||= result.processed;
      if (!result.processed) break;
    }

    if (!deps.shutdownState.isShuttingDown()) {
      const bundleResult = await runWorkerProcessStep(
        deps.logger,
        "build-analytics-bundle",
        async () =>
          processNextBuildAnalyticsBundleJob({
            queue: deps.queue,
            analyticsBundleGenerationStore: deps.analyticsBundleGenerationStore,
            analyticsMetricsStore: deps.analyticsMetricsStore,
            analyticsJourneySampleStore: deps.analyticsJourneySampleStore,
            objectStore: deps.objectStore,
            logger: deps.logger
          }),
        deps.queue
      );
      processed ||= bundleResult.processed;
    }

    if (!deps.shutdownState.isShuttingDown()) {
      const oppResult = await runWorkerProcessStep(
        deps.logger,
        "evaluate-analytics-opportunities",
        async () =>
          processNextEvaluateAnalyticsOpportunitiesJob({
            queue: deps.queue as unknown as AnalyticsOpportunityEvaluationQueue,
            projectStore: deps.analyticsOpportunitySchedulerStore,
            opportunityEvaluator: deps.analyticsOpportunityEvaluator
          }),
        deps.queue
      );
      processed ||= oppResult.processed;
    }

    return { processed };
  };
}
