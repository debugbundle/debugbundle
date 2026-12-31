import type { RuntimeLogger } from "../../../packages/runtime-logger/src/index.js";
import type { TrialLifecycleBillingStore } from "../../../packages/storage/src/billing-store.js";
import type { PostgresOperationalEmailDeliveryStore } from "../../../packages/storage/src/operational-email-delivery-store.js";
import type {
  AlertDeliveryStore,
  BillingStore,
  GitHubStore,
  WebhookDeliveryStore,
  WeeklyReportChannelStore,
  WeeklyReportDeliveryStore,
  WeeklyReportingStore
} from "../../../packages/storage/src/index.js";
import {
  scheduleAnalyticsOpportunityEvaluation,
  type AnalyticsOpportunityEvaluationQueue
} from "./analytics-opportunity-evaluation.js";
import { scheduleTrialLifecycleEmails } from "./trial-lifecycle-scheduler.js";
import {
  scheduleDueAlertEmailDigests,
  scheduleDueGitHubDispatches,
  scheduleDueWebhookDeliveries,
  scheduleRetentionCleanup,
  scheduleWeeklyReports
} from "./worker-notifications.js";
import { runWorkerStep } from "./worker-steps.js";
import type { DurableWorkerQueue } from "./durable-queue.js";

const WEEKLY_REPORT_SCHEDULER_INTERVAL_MS = 60_000;
const CREATOR_EMAIL_SCHEDULER_INTERVAL_MS = 15_000;
const RETENTION_CHECK_INTERVAL_MS = 5 * 60_000;
const ANALYTICS_OPPORTUNITY_CHECK_INTERVAL_MS = 5 * 60_000;
const TRIAL_LIFECYCLE_SCHEDULER_INTERVAL_MS = 10 * 60_000;

export interface DeliverySchedulerDependencies {
  logger: RuntimeLogger;
  queue: DurableWorkerQueue;
  pollIntervalMs: number;
  deliveryBatchSize: number;
  weeklyReportBatchSize: number;
  retentionIntervalMs: number;
  analyticsOpportunityIntervalMs: number;
  alertDeliveryStore: AlertDeliveryStore;
  webhookDeliveryStore: WebhookDeliveryStore;
  githubStore: GitHubStore;
  weeklyReportingStore: WeeklyReportingStore;
  weeklyReportChannelStore: WeeklyReportChannelStore;
  weeklyReportDeliveryStore: WeeklyReportDeliveryStore;
  billingStore: BillingStore & Partial<TrialLifecycleBillingStore>;
  operationalEmailDeliveryStore:
    | Pick<PostgresOperationalEmailDeliveryStore, "queueOrganizationOperationalEmailDelivery">
    | Partial<
        Pick<PostgresOperationalEmailDeliveryStore, "queueOrganizationOperationalEmailDelivery">
      >;
  processCreatorEmails: (() => Promise<unknown>) | null;
  runOnce: boolean;
}

/**
 * Coordinates delivery-lane periodic schedulers with independent intervals so
 * rare background sweeps (weekly reports, retention, trial lifecycle) do not
 * run every second alongside due webhook/digest dispatchers.
 */
export function createDeliverySchedulerRunner(
  deps: DeliverySchedulerDependencies
): () => Promise<void> {
  let lastDueDeliveryAt = 0;
  let lastWeeklyReportsAt = 0;
  let lastRetentionCheckAt = 0;
  let lastAnalyticsCheckAt = 0;
  let lastTrialLifecycleAt = 0;
  let lastCreatorEmailsAt = 0;

  return async () => {
    const now = Date.now();
    const forceAll = deps.runOnce;
    const dueDeliveryIntervalMs = Math.max(deps.pollIntervalMs, 2_000);

    if (forceAll || now - lastDueDeliveryAt >= dueDeliveryIntervalMs) {
      lastDueDeliveryAt = now;
      await runWorkerStep(deps.logger, "schedule-alert-email-digests", async () => {
        await scheduleDueAlertEmailDigests({
          queue: deps.queue,
          alertStore: deps.alertDeliveryStore,
          batchSize: deps.deliveryBatchSize
        });
      });
      await runWorkerStep(deps.logger, "schedule-webhook-deliveries", async () => {
        await scheduleDueWebhookDeliveries({
          queue: deps.queue,
          webhookDeliveryStore: deps.webhookDeliveryStore,
          batchSize: deps.deliveryBatchSize
        });
      });
      await runWorkerStep(deps.logger, "schedule-github-dispatches", async () => {
        await scheduleDueGitHubDispatches({
          queue: deps.queue,
          githubStore: deps.githubStore,
          batchSize: deps.deliveryBatchSize
        });
      });
    }

    if (forceAll || now - lastWeeklyReportsAt >= WEEKLY_REPORT_SCHEDULER_INTERVAL_MS) {
      lastWeeklyReportsAt = now;
      await runWorkerStep(deps.logger, "schedule-weekly-reports", async () => {
        await scheduleWeeklyReports({
          queue: deps.queue,
          weeklyReportingStore: deps.weeklyReportingStore,
          weeklyReportChannelStore: deps.weeklyReportChannelStore,
          weeklyReportDeliveryStore: deps.weeklyReportDeliveryStore,
          batchSize: deps.weeklyReportBatchSize
        });
      });
    }

    if (forceAll || now - lastRetentionCheckAt >= RETENTION_CHECK_INTERVAL_MS) {
      lastRetentionCheckAt = now;
      await runWorkerStep(deps.logger, "schedule-retention-cleanup", async () => {
        await scheduleRetentionCleanup({
          queue: deps.queue,
          intervalMs: deps.retentionIntervalMs
        });
      });
    }

    if (forceAll || now - lastAnalyticsCheckAt >= ANALYTICS_OPPORTUNITY_CHECK_INTERVAL_MS) {
      lastAnalyticsCheckAt = now;
      await runWorkerStep(deps.logger, "schedule-analytics-opportunities", async () => {
        await scheduleAnalyticsOpportunityEvaluation({
          queue: deps.queue as unknown as AnalyticsOpportunityEvaluationQueue,
          intervalMs: deps.analyticsOpportunityIntervalMs
        });
      });
    }

    if (forceAll || now - lastTrialLifecycleAt >= TRIAL_LIFECYCLE_SCHEDULER_INTERVAL_MS) {
      lastTrialLifecycleAt = now;
      await runWorkerStep(deps.logger, "schedule-trial-lifecycle-emails", async () => {
        await scheduleTrialLifecycleEmails({
          batchSize: deps.weeklyReportBatchSize,
          billingStore: deps.billingStore,
          operationalEmailDeliveryStore: deps.operationalEmailDeliveryStore
        });
      });
    }

    if (
      deps.processCreatorEmails !== null &&
      (forceAll || now - lastCreatorEmailsAt >= CREATOR_EMAIL_SCHEDULER_INTERVAL_MS)
    ) {
      lastCreatorEmailsAt = now;
      await runWorkerStep(deps.logger, "creator-referral-emails", async () => {
        await deps.processCreatorEmails!();
      });
    }
  };
}
