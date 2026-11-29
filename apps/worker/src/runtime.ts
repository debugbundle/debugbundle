import { createPostgresRawIngestionAdmissionStore } from "../../../packages/storage/src/raw-ingestion-admission.js";
import { expireUnfinishedAnalyticsIngestionClaims } from "../../../packages/storage/src/analytics-ingestion-admission.js";
import { reconcileRawIngestionAdmissions } from "../../../packages/storage/src/raw-ingestion-reconciliation.js";
import { fenceObjectNamespaceWrites } from "../../../packages/storage/src/object-namespace-writer.js";
import { createObjectNamespaceCleanup } from "../../../packages/storage/src/object-namespace-cleanup.js";
import { createReferralProcessingLane } from "./referral-processing-lane.js";
import { createSmartReportProcessor } from "./smart-report-runtime.js";
import { createBillingContactProcessor } from "./billing-contact-processor.js";
import { createWorkerActivationState } from "./worker-activation.js";
import {
  isProjectJobInitiatorAuthorized,
  type ProjectJobAuthorization
} from "../../../packages/storage/src/project-job-authorization.js";
import { createDurableWorkerQueue } from "./durable-queue.js";
import { createDurableIncidentProcessing } from "./durable-incident-processing.js";
import { createNotificationPreferencesStore } from "../../../packages/storage/src/notification-preferences-store.js";
import { createNotificationDailyStore } from "../../../packages/storage/src/notification-daily-store.js";
import { deliverNextDailyNotification } from "../../../packages/storage/src/notification-delivery-service.js";
import { createDailyNotificationTransport } from "./notification-daily-transport.js";
import {
  createWorkerJobStore,
  WORKER_JOB_PROTOCOL
} from "../../../packages/storage/src/worker-job-store.js";
import { Pool } from "pg";
import { Redis } from "ioredis";

import {
  createRuntimeLoggerFromEnv,
  type RuntimeLogger
} from "../../../packages/runtime-logger/src/index.js";
import { buildPostgresSslConfig } from "../../../packages/storage/src/postgres-ssl.js";
import {
  createSesEmailTransport,
  formatProductFromEmail
} from "../../../packages/email/src/index.js";
import {
  createPostgresAlertDeliveryStore,
  createPostgresAccountAnalyticsStore,
  createPostgresAnalyticsBundleGenerationStore,
  createPostgresAnalyticsJourneySampleStore,
  createPostgresAnalyticsMetricsStore,
  createPostgresAnalyticsOpportunityEvaluator,
  createPostgresAnalyticsOpportunitySchedulerStore,
  createPostgresAnalyticsRollupStore,
  createPostgresAnalyticsSettingsStore,
  createPostgresAnalyticsUsageStore,
  createPostgresAvailabilityCheckStore,
  createPostgresBillingStore,
  createIncidentLifecycleService,
  createPostgresGitHubStore,
  createPostgresImprovementOpportunityStore,
  createPostgresOperationalEmailDeliveryStore,
  createPostgresOpenAiOAuthStore,
  createPostgresSlackDestinationStore,
  createPostgresWebhookDeliveryStore,
  createPostgresMetadataStore,
  createPostgresRetentionStore,
  createRetentionCleanupService,
  createPostgresWeeklyReportChannelStore,
  createPostgresWeeklyReportDeliveryStore,
  createRedisIncidentFrequencyCounter,
  createRedisRequestAnomalyCounter,
  createRedisQueueClient,
  createS3ObjectStoreClient
} from "../../../packages/storage/src/index.js";
import {
  processNextBuildBundleJob,
  processNextBuildReproductionJob,
  processNextEvaluateAlertsJob,
  processNextCleanupRetentionJob,
  processNextDeliverAlertEmailDigestJob,
  processNextDeliverGitHubDispatchJob,
  processNextDeliverWebhookJob,
  processNextGenerateWeeklyReportJob
} from "./processor.js";
import {
  processNextAggregateAnalyticsEventsJob,
  type AggregateAnalyticsWorkerQueue
} from "./analytics-aggregation.js";
import {
  processNextEvaluateAnalyticsOpportunitiesJob,
  scheduleAnalyticsOpportunityEvaluation,
  type AnalyticsOpportunityEvaluationQueue
} from "./analytics-opportunity-evaluation.js";
import { processAvailabilityCheckBatch } from "./availability-checks.js";
import { createAvailabilityNetworkVerifier } from "../../../packages/storage/src/availability-network-verification.js";
import { processNextDeliverOperationalEmailJob } from "./operational-email-processor.js";
import { createCreatorEmailProcessor } from "./creator-email-processor.js";
import {
  processNextBuildImprovementBundleJob,
  type ImprovementBundleJobQueue
} from "./improvement-bundle-processor.js";
import { processNextBuildAnalyticsBundleJob } from "./analytics-bundle-processor.js";
import { scheduleTrialLifecycleEmails } from "./trial-lifecycle-scheduler.js";
import { registerWorkerDogfooding } from "./dogfooding.js";
import { createOpenAiOAuthMaintenance } from "./openai-oauth-maintenance.js";
import {
  buildWorkerReadinessCheck,
  createPoolQueryable,
  createWorkerShutdownState,
  delayUntilNextPollOrShutdown,
  getProjectName,
  getProjectOrganizationId,
  getWebhookOwnerNotificationRecipient,
  normalizeWorkerBaseUrl,
  parseWorkerEnv,
  resolveWorkerEmailAssetBaseUrl,
  type WorkerShutdownState
} from "./worker-env.js";
import {
  createAlertEmailDigestTransport,
  createAlertTransport,
  createGitHubDispatchPublisher,
  createGitHubDispatchTransport,
  createLifecycleWebhookPublisher,
  createLifecycleWebhookTransport,
  createWeeklyReportTransport,
  createWorkerHealthServer,
  scheduleDueAlertEmailDigests,
  scheduleDueGitHubDispatches,
  scheduleDueWebhookDeliveries,
  scheduleRetentionCleanup,
  scheduleWeeklyReports
} from "./worker-notifications.js";
import { runWorkerProcessStep, runWorkerStep, runWorkerLane } from "./worker-steps.js";

const WORKER_SHUTDOWN_GRACE_MS = 30_000;

export { createProcessedEventStore } from "../../../packages/storage/src/processed-event-store.js";

export {
  assertWorkerRedisReady,
  assertWorkerS3BucketReady,
  assertWorkerSchema,
  createWorkerShutdownState,
  parseWorkerEnv,
  resolveWorkerEmailAssetBaseUrl
} from "./worker-env.js";

export {
  buildGitHubAppJwt,
  createAlertEmailDigestTransport,
  createAlertTransport,
  createGitHubDispatchPublisher,
  createGitHubDispatchTransport,
  createLifecycleWebhookPublisher,
  createLifecycleWebhookTransport,
  createWorkerHealthServer,
  createWeeklyReportTransport,
  encodeBase64Url,
  getIncidentStatusForDispatchEvent,
  normalizeGitHubPrivateKey,
  scheduleDueAlertEmailDigests,
  scheduleDueGitHubDispatches,
  scheduleDueWebhookDeliveries,
  scheduleRetentionCleanup,
  scheduleWeeklyReports
} from "./worker-notifications.js";

export async function runAvailabilityCheckLoop(input: {
  logger: RuntimeLogger;
  shutdownState: WorkerShutdownState;
  intervalMs: number;
  processBatch: () => Promise<{ processed: boolean; reason?: string }>;
}): Promise<void> {
  while (!input.shutdownState.isShuttingDown()) {
    await runWorkerProcessStep(input.logger, "availability-checks", input.processBatch);
    await delayUntilNextPollOrShutdown(input.intervalMs, input.shutdownState);
  }
}

export async function runWorkerFromEnv(
  envInput: Record<string, string | undefined>
): Promise<void> {
  const env = parseWorkerEnv(envInput);
  registerWorkerDogfooding(envInput);
  const logger = createRuntimeLoggerFromEnv({
    app: "worker",
    defaultService: "debugbundle-worker",
    env: envInput,
    ...(process.env["npm_package_version"] === undefined
      ? {}
      : { version: process.env["npm_package_version"] })
  });
  const dbSsl = buildPostgresSslConfig(env.DB_SSL_MODE);

  const startupPool = new Pool({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    ...(dbSsl === undefined ? {} : { ssl: dbSsl })
  });

  try {
    await buildWorkerReadinessCheck({
      env,
      queryable: {
        query: async <Row extends Record<string, unknown>>(sql: string, params: unknown[]) =>
          startupPool.query<Row>(sql, params)
      }
    })();
  } finally {
    await startupPool.end();
  }

  const pool = new Pool({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    ...(dbSsl === undefined ? {} : { ssl: dbSsl })
  });

  const queryable = createPoolQueryable(pool);
  let openAiOAuthMaintenance: ReturnType<typeof createOpenAiOAuthMaintenance> | null = null;
  if (env.OPENAI_OAUTH_ENABLED === "true" || env.OPENAI_OAUTH_ENABLED === "1") {
    const encryptionKey = env.OPENAI_OAUTH_ADAPTER_ENCRYPTION_KEY;
    if (encryptionKey === undefined) {
      throw new Error("openai_oauth_worker_encryption_key_missing");
    }
    const oauthStore = createPostgresOpenAiOAuthStore(queryable, encryptionKey);
    openAiOAuthMaintenance = createOpenAiOAuthMaintenance({
      cleanupExpiredCredentials: (request) => oauthStore.cleanupExpiredCredentials(request),
      logger,
      intervalMs: env.OPENAI_OAUTH_CLEANUP_INTERVAL_MS,
      batchSize: env.OPENAI_OAUTH_CLEANUP_BATCH_SIZE,
      ...(env.OPENAI_REVIEWER_CREDENTIAL_EXPIRES_AT === undefined
        ? {}
        : {
            reviewerCredentialExpiresAt: env.OPENAI_REVIEWER_CREDENTIAL_EXPIRES_AT
          })
    });
  }
  const shutdownState = createWorkerShutdownState();
  const activationState = createWorkerActivationState(env.WORKER_START_PAUSED === "1");
  const readinessCheck = buildWorkerReadinessCheck({ env, queryable });
  const drainingReadinessCheck = async (): Promise<void> => {
    await shutdownState.readinessCheck(readinessCheck);
  };
  const healthServer =
    env.WORKER_HEALTH_PORT > 0
      ? createWorkerHealthServer({
          port: env.WORKER_HEALTH_PORT,
          readinessCheck: drainingReadinessCheck,
          processingState: () => ({
            processing_enabled: activationState.isActive(),
            worker_job_protocol: WORKER_JOB_PROTOCOL
          })
        })
      : null;

  const redisQueue = createRedisQueueClient({ redisUrl: env.REDIS_URL });
  const queue = createDurableWorkerQueue(queryable, redisQueue);
  const deliveryQueue = createDurableWorkerQueue(queryable, redisQueue, false);
  const durableJobs = createWorkerJobStore(queryable);
  const rawAdmission = createPostgresRawIngestionAdmissionStore(queryable);
  // Background availability producers must not inherit an unrelated lane's active job identity.
  const producerQueue = {
    ...redisQueue,
    enqueue: (async (name: string, payload: unknown) => {
      await durableJobs.enqueue(name, payload);
    }) as typeof redisQueue.enqueue
  };

  const objectStore = fenceObjectNamespaceWrites(queryable, createS3ObjectStoreClient({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    accessKeyId: env.AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    forcePathStyle: true
  }));
  const cleanupObjectNamespace = createObjectNamespaceCleanup({
    db: queryable,
    objects: objectStore,
    onFailure: (summary) => logger.warn(summary, "object_namespace_cleanup_failed")
  });

  const incidentStore = createPostgresMetadataStore(queryable);
  const billingStore = createPostgresBillingStore(queryable);
  const analyticsRollupStore = createPostgresAnalyticsRollupStore(queryable);
  const analyticsSettingsStore = createPostgresAnalyticsSettingsStore(queryable);
  const analyticsJourneySampleStore = createPostgresAnalyticsJourneySampleStore(queryable);
  const analyticsUsageStore = createPostgresAnalyticsUsageStore(queryable);
  const analyticsMetricsStore = createPostgresAnalyticsMetricsStore(queryable);
  const analyticsOpportunityEvaluator = createPostgresAnalyticsOpportunityEvaluator(queryable);
  const analyticsOpportunitySchedulerStore =
    createPostgresAnalyticsOpportunitySchedulerStore(queryable);
  const analyticsBundleGenerationStore = createPostgresAnalyticsBundleGenerationStore(queryable);
  const projectJobAuthorization: ProjectJobAuthorization = {
    isAuthorized: (request) => isProjectJobInitiatorAuthorized(queryable, request)
  };
  const accountAnalyticsStore = createPostgresAccountAnalyticsStore({
    db: queryable,
    analyticsHashSecret: env.ANALYTICS_HASH_SECRET
  });
  const improvementOpportunityStore = createPostgresImprovementOpportunityStore(queryable, {
    accountAnalyticsStore
  });
  const availabilityCheckStore = createPostgresAvailabilityCheckStore(queryable);
  const alertDeliveryStore = createPostgresAlertDeliveryStore(queryable);
  const operationalEmailDeliveryStore = createPostgresOperationalEmailDeliveryStore(queryable);
  const slackDestinationStore = createPostgresSlackDestinationStore(queryable);
  const webhookDeliveryStore = createPostgresWebhookDeliveryStore(queryable, {
    enforceMonthlyAllowance: env.WEBHOOK_MONTHLY_ATOMIC_ADMISSION_ENABLED === "true"
  });
  const githubStore = createPostgresGitHubStore(queryable);
  const incidentLifecycle = createIncidentLifecycleService({
    incidentStore,
    improvementStore: improvementOpportunityStore,
    webhookDeliveryStore,
    fallbackTargetUrl: env.LIFECYCLE_WEBHOOK_TARGET_URL ?? null,
    fallbackSigningSecret: env.LIFECYCLE_WEBHOOK_SECRET ?? null,
    accountAnalyticsStore,
    billingStore,
    operationalEmailDeliveryStore
  });
  const retentionStore = createPostgresRetentionStore(queryable);
  const weeklyReportChannelStore = createPostgresWeeklyReportChannelStore(queryable);
  const notificationPreferences = createNotificationPreferencesStore(queryable);
  const notificationDaily = createNotificationDailyStore(queryable);
  const weeklyReportDeliveryStore = createPostgresWeeklyReportDeliveryStore(queryable);
  const frequencyCounter = createRedisIncidentFrequencyCounter({
    redisUrl: env.REDIS_URL,
    snapshotStore: queryable
  });
  const requestAnomalyCounter = createRedisRequestAnomalyCounter({
    redisUrl: env.REDIS_URL
  });
  const resolveOrganizationIdForProject = (projectId: string): Promise<string | null> =>
    getProjectOrganizationId(queryable, projectId);
  const lifecycleWebhookPublisher = createLifecycleWebhookPublisher({
    fallbackTargetUrl: env.LIFECYCLE_WEBHOOK_TARGET_URL ?? null,
    fallbackSigningSecret: env.LIFECYCLE_WEBHOOK_SECRET ?? null,
    webhookDeliveryStore,
    billingStore,
    operationalEmailDeliveryStore,
    accountAnalyticsStore,
    resolveOrganizationIdForProject
  });
  const githubDispatchPublisher = createGitHubDispatchPublisher({
    githubStore,
    accountAnalyticsStore,
    resolveOrganizationIdForProject
  });
  const lifecycleWebhookTransport = createLifecycleWebhookTransport({
    timeoutMs: env.WEBHOOK_DELIVERY_TIMEOUT_MS
  });
  const githubTokenRedis =
    env.GITHUB_APP_ID !== undefined && env.GITHUB_APP_PRIVATE_KEY !== undefined
      ? new Redis(env.REDIS_URL)
      : null;
  const githubDispatchTransport =
    env.GITHUB_APP_ID !== undefined &&
    env.GITHUB_APP_PRIVATE_KEY !== undefined &&
    githubTokenRedis !== null
      ? createGitHubDispatchTransport({
          appId: env.GITHUB_APP_ID,
          privateKey: env.GITHUB_APP_PRIVATE_KEY,
          tokenCache: {
            async get(key) {
              const value = await githubTokenRedis.get(key);
              return value;
            },
            async set(key, value, ttlSeconds) {
              await githubTokenRedis.set(key, value, "EX", ttlSeconds);
            }
          }
        })
      : null;
  const emailTransport =
    env.SES_FROM_EMAIL !== undefined
      ? createSesEmailTransport({
          region: env.SES_REGION ?? env.S3_REGION,
          fromEmail: formatProductFromEmail(env.SES_FROM_EMAIL),
          timeoutMs: env.WEEKLY_REPORT_EMAIL_TIMEOUT_MS,
          accessKeyId: env.AWS_ACCESS_KEY_ID,
          secretAccessKey: env.AWS_SECRET_ACCESS_KEY
        })
      : null;
  const alertTransport = createAlertTransport({
    timeoutMs: env.WEBHOOK_DELIVERY_TIMEOUT_MS,
    emailTransport,
    slackDestinationStore,
    ...(env.INTEGRATION_SECRET_ENCRYPTION_KEY === undefined
      ? {}
      : { integrationSecretEncryptionKey: env.INTEGRATION_SECRET_ENCRYPTION_KEY }),
    resolveProjectName: (projectId) => getProjectName(queryable, projectId),
    appBaseUrl: normalizeWorkerBaseUrl(envInput["APP_BASE_URL"]),
    emailAssetBaseUrl: resolveWorkerEmailAssetBaseUrl(envInput),
    apiBaseUrl: normalizeWorkerBaseUrl(
      envInput["DEBUGBUNDLE_API_URL"] ?? envInput["API_BASE_URL"] ?? envInput["VITE_API_URL"]
    )
  });
  const alertEmailDigestTransport = createAlertEmailDigestTransport({
    emailTransport,
    resolveProjectName: (projectId) => getProjectName(queryable, projectId),
    appBaseUrl: normalizeWorkerBaseUrl(envInput["APP_BASE_URL"]),
    emailAssetBaseUrl: resolveWorkerEmailAssetBaseUrl(envInput),
    apiBaseUrl: normalizeWorkerBaseUrl(
      envInput["DEBUGBUNDLE_API_URL"] ?? envInput["API_BASE_URL"] ?? envInput["VITE_API_URL"]
    )
  });
  const weeklyReportTransport = createWeeklyReportTransport({
    emailTransport,
    slackDestinationStore,
    appBaseUrl: normalizeWorkerBaseUrl(envInput["APP_BASE_URL"]),
    emailAssetBaseUrl: resolveWorkerEmailAssetBaseUrl(envInput),
    ...(env.INTEGRATION_SECRET_ENCRYPTION_KEY === undefined
      ? {}
      : { integrationSecretEncryptionKey: env.INTEGRATION_SECRET_ENCRYPTION_KEY })
  });
  const syncBillingContact = createBillingContactProcessor(
    queryable,
    envInput["STRIPE_SECRET_KEY"]
  );
  const processReferralReceipts = createReferralProcessingLane({ db: queryable, env: envInput });
  const processCreatorEmails = createCreatorEmailProcessor({
    db: queryable,
    env: envInput,
    logger
  });
  const processSmartReports = createSmartReportProcessor({
    db: queryable,
    objects: objectStore,
    env: envInput
  });
  const appBaseUrl = normalizeWorkerBaseUrl(envInput["APP_BASE_URL"]);
  const emailAssetBaseUrl = resolveWorkerEmailAssetBaseUrl(envInput);
  const dailyNotificationTransport = createDailyNotificationTransport({
    emailTransport,
    appBaseUrl,
    emailAssetBaseUrl
  });
  const retentionCleanupRunner = createRetentionCleanupService({
    retentionStore,
    objectStore
  });
  const docsBaseUrl =
    normalizeWorkerBaseUrl(envInput["DEBUGBUNDLE_DOCS_URL"]) ??
    (normalizeWorkerBaseUrl(envInput["PUBLIC_SITE_URL"]) === null
      ? null
      : `${normalizeWorkerBaseUrl(envInput["PUBLIC_SITE_URL"])}/docs`);

  const durableProcessingInput = {
    queue,
    objectStore,
    logger,
    analyticsHashSecret: env.ANALYTICS_HASH_SECRET,
    frequencyCounter,
    requestAnomalyCounter,
    lifecycleWebhookPublisher,
    githubDispatchPublisher,
    improvementWorker: {
      atomicMonthlyBundleAdmission: env.BUNDLE_REQUEST_MONTHLY_ATOMIC_ADMISSION_ENABLED === "true",
      improvementOpportunityStore,
      billingStore,
      webhookDeliveryStore,
      operationalEmailDeliveryStore,
      accountAnalyticsStore,
      resolveOrganizationIdForProject,
      fallbackTargetUrl: env.LIFECYCLE_WEBHOOK_TARGET_URL ?? null,
      fallbackSigningSecret: env.LIFECYCLE_WEBHOOK_SECRET ?? null,
      objectStore,
      apiBaseUrl: normalizeWorkerBaseUrl(
        envInput["DEBUGBUNDLE_API_URL"] ?? envInput["API_BASE_URL"] ?? envInput["VITE_API_URL"]
      ),
      appBaseUrl: normalizeWorkerBaseUrl(envInput["APP_BASE_URL"]),
      docsBaseUrl
    }
  };
  const durableProcessing = createDurableIncidentProcessing(durableProcessingInput);
  const deliveryProcessing = createDurableIncidentProcessing({
    ...durableProcessingInput,
    queue: deliveryQueue
  });

  let passDidWork = false;
  let lastSchedulingAt = 0;
  let lastJobMaintenanceAt = 0;
  let jobMaintenanceIntervalMs = 60_000;
  let lastJobSummaryAt = 0;

  logger.info(
    {
      poll_interval_ms: env.WORKER_POLL_INTERVAL_MS,
      availability_check_loop_interval_ms: env.AVAILABILITY_CHECK_LOOP_INTERVAL_MS,
      availability_check_claim_batch_size: env.AVAILABILITY_CHECK_CLAIM_BATCH_SIZE,
      availability_check_concurrency: env.AVAILABILITY_CHECK_CONCURRENCY,
      availability_network_verification_enabled: env.AVAILABILITY_EGRESS_REFERENCE_URLS.length === 2,
      analytics_opportunity_evaluation_interval_ms:
        env.ANALYTICS_OPPORTUNITY_EVALUATION_INTERVAL_MS,
      run_once: env.WORKER_RUN_ONCE === "1"
    },
    "worker_started"
  );

  const runClaimedProcessStep = async <Result extends { processed: boolean; reason?: string }>(
    jobName: string,
    work: () => Promise<Result>
  ): Promise<Result> => {
    const result = await runWorkerProcessStep(logger, jobName, work, queue);
    passDidWork ||= result.processed;
    return result;
  };

  const verifyNetworkResult = createAvailabilityNetworkVerifier(env.AVAILABILITY_EGRESS_REFERENCE_URLS);
  let lastAvailabilityRetentionPurgeAt = 0;
  const processAvailabilityBatch = async (): Promise<{ processed: boolean; reason?: string }> => {
    const now = Date.now();
    const purgeRetainedDataOnNoDue = now - lastAvailabilityRetentionPurgeAt >= 60_000;
    if (purgeRetainedDataOnNoDue) {
      lastAvailabilityRetentionPurgeAt = now;
    }

    return await processAvailabilityCheckBatch({
      availabilityCheckStore,
      verifyNetworkResult,
      incidentStore,
      incidentLifecycle,
      queue: producerQueue,
      objectStore,
      lifecycleWebhookPublisher,
      githubDispatchPublisher,
      logger,
      batchSize: env.AVAILABILITY_CHECK_CLAIM_BATCH_SIZE,
      concurrency: env.AVAILABILITY_CHECK_CONCURRENCY,
      purgeRetainedDataOnNoDue
    });
  };

  async function processDeliveryPass(): Promise<{ processed: boolean }> {
    const queue = deliveryQueue;
    let processed = false;
    const runDeliveryProcessStep = async (
      name: string,
      work: () => Promise<{ processed: boolean; reason?: string }>
    ): Promise<void> => {
      // Match bounded incident fan-out without letting one lane monopolize the worker.
      const budget =
        env.WORKER_RUN_ONCE === "1"
          ? 1
          : ["evaluate-alerts", "publish-incident-lifecycle", "delete-retained-object"].includes(
                name
              )
            ? 4
            : 1;
      for (let index = 0; index < budget && !shutdownState.isShuttingDown(); index++) {
        const result = await runWorkerProcessStep(logger, name, work, queue);
        processed ||= result.processed;
        if (!result.processed) break;
      }
    };
    await runDeliveryProcessStep("sync-billing-contact", () => syncBillingContact(queue));
    await runDeliveryProcessStep("evaluate-alerts", async () =>
      processNextEvaluateAlertsJob({
        atomicMonthlyAlertAdmission: env.ALERT_MONTHLY_ATOMIC_ADMISSION_ENABLED === "true",
        queue,
        alertStore: alertDeliveryStore,
        alertTransport,
        notificationPreferences,
        notificationDaily,
        billingStore,
        operationalEmailDeliveryStore,
        accountAnalyticsStore,
        resolveOrganizationIdForProject
      })
    );

    if (Date.now() - lastSchedulingAt >= env.WORKER_POLL_INTERVAL_MS) {
      lastSchedulingAt = Date.now();
      await runWorkerStep(logger, "schedule-alert-email-digests", async () => {
        await scheduleDueAlertEmailDigests({
          queue,
          alertStore: alertDeliveryStore,
          batchSize: env.WEBHOOK_DELIVERY_SCHEDULER_BATCH_SIZE
        });
      });
      await runWorkerStep(logger, "schedule-webhook-deliveries", async () => {
        await scheduleDueWebhookDeliveries({
          queue,
          webhookDeliveryStore,
          batchSize: env.WEBHOOK_DELIVERY_SCHEDULER_BATCH_SIZE
        });
      });
      await runWorkerStep(logger, "schedule-github-dispatches", async () => {
        await scheduleDueGitHubDispatches({
          queue,
          githubStore,
          batchSize: env.WEBHOOK_DELIVERY_SCHEDULER_BATCH_SIZE
        });
      });
      await runWorkerStep(logger, "schedule-weekly-reports", async () => {
        await scheduleWeeklyReports({
          queue,
          weeklyReportingStore: incidentStore,
          weeklyReportChannelStore,
          weeklyReportDeliveryStore,
          batchSize: env.WEEKLY_REPORT_SCHEDULER_BATCH_SIZE
        });
      });
      await runWorkerStep(logger, "schedule-retention-cleanup", async () => {
        await scheduleRetentionCleanup({
          queue,
          intervalMs: env.RETENTION_CLEANUP_INTERVAL_MS
        });
      });
      await runWorkerStep(logger, "schedule-analytics-opportunities", async () => {
        await scheduleAnalyticsOpportunityEvaluation({
          queue: queue as unknown as AnalyticsOpportunityEvaluationQueue,
          intervalMs: env.ANALYTICS_OPPORTUNITY_EVALUATION_INTERVAL_MS
        });
      });
      await runWorkerStep(logger, "schedule-trial-lifecycle-emails", async () => {
        await scheduleTrialLifecycleEmails({
          batchSize: env.WEEKLY_REPORT_SCHEDULER_BATCH_SIZE,
          billingStore,
          operationalEmailDeliveryStore
        });
      });
    }
    if (processCreatorEmails)
      await runWorkerStep(logger, "creator-referral-emails", async () => {
        await processCreatorEmails();
      });
    await runDeliveryProcessStep("deliver-alert-email-digest", async () =>
      processNextDeliverAlertEmailDigestJob({
        queue,
        alertStore: alertDeliveryStore,
        alertEmailDigestTransport,
        notificationPreferences,
        notificationDaily,
        accountAnalyticsStore,
        resolveOrganizationIdForProject
      })
    );

    if (emailTransport !== null) {
      await runWorkerStep(logger, "deliver-operational-email", async () => {
        await processNextDeliverOperationalEmailJob({
          logger,
          appBaseUrl,
          emailAssetBaseUrl,
          operationalEmailDeliveryStore,
          emailTransport,
          accountAnalyticsStore,
          resolveOrganizationIdForProject
        });
      });
    }

    await runDeliveryProcessStep("deliver-webhook", async () =>
      processNextDeliverWebhookJob({
        queue,
        logger,
        webhookDeliveryStore,
        lifecycleWebhookTransport,
        accountAnalyticsStore,
        resolveOrganizationIdForProject,
        async onWebhookDisabled({ webhook_id, target_url }) {
          try {
            const webhook = await getWebhookOwnerNotificationRecipient(queryable, webhook_id);
            if (webhook === null) {
              return;
            }
            await operationalEmailDeliveryStore.queueProjectOperationalEmailDelivery({
              project_id: webhook.projectId,
              kind: "webhook_auto_disabled",
              dedupe_key: `webhook_auto_disabled:${webhook_id}:${new Date().toISOString().slice(0, 10)}`,
              payload: {
                webhook_id,
                target_url
              }
            });
          } catch {
            // Notification enqueue failure must not block delivery processing.
          }
        }
      })
    );

    if (githubDispatchTransport !== null) {
      await runDeliveryProcessStep("deliver-github-dispatch", async () =>
        processNextDeliverGitHubDispatchJob({
          queue,
          logger,
          githubStore,
          githubDispatchTransport,
          accountAnalyticsStore,
          resolveOrganizationIdForProject
        })
      );
    }

    await runDeliveryProcessStep("generate-weekly-report", async () =>
      processNextGenerateWeeklyReportJob({
        queue,
        logger,
        weeklyReportingStore: incidentStore,
        weeklyReportChannelStore,
        weeklyReportDeliveryStore,
        weeklyReportTransport,
        notificationPreferences,
        accountAnalyticsStore,
        resolveOrganizationIdForProject
      })
    );

    await runDeliveryProcessStep("cleanup-retention", async () =>
      processNextCleanupRetentionJob({
        queue,
        retentionCleanupRunner: {
          runCleanup: async (job) => {
            await notificationDaily.cleanup();
            return retentionCleanupRunner.runCleanup(job);
          }
        }
      })
    );

    await runDeliveryProcessStep("publish-incident-lifecycle", deliveryProcessing.publishLifecycle);
    await runDeliveryProcessStep("delete-retained-object", deliveryProcessing.deleteRetainedObject);
    if (env.OBJECT_NAMESPACE_CLEANUP_ENABLED === "true")
      await runDeliveryProcessStep("delete-object-namespace", cleanupObjectNamespace);
    return { processed };
  }

  let workerShutdownStarted = false;
  let workerForceExitTimer: NodeJS.Timeout | null = null;
  function requestWorkerShutdown(signal: NodeJS.Signals): void {
    if (workerShutdownStarted) {
      return;
    }

    workerShutdownStarted = true;
    shutdownState.requestShutdown();
    logger.info({ signal }, "worker_draining");

    workerForceExitTimer = setTimeout(() => {
      logger.error({ signal }, "worker_shutdown_timeout");
      process.exit(1);
    }, WORKER_SHUTDOWN_GRACE_MS);
    workerForceExitTimer.unref();
  }

  if (process.env["NODE_ENV"] !== "test") {
    process.once("SIGTERM", () => {
      requestWorkerShutdown("SIGTERM");
    });
    process.once("SIGINT", () => {
      requestWorkerShutdown("SIGINT");
    });
  }

  // A large daily digest must not occupy the live-alert delivery lane.
  const processDailyPass = async (): Promise<{ processed: boolean }> => ({
    processed: await deliverNextDailyNotification({
      store: notificationDaily,
      preferences: notificationPreferences,
      deliver: dailyNotificationTransport
    })
  });
  let dailyLoopPromise: Promise<void> | null = null;
  let referralLoopPromise: Promise<void> | null = null;
  let reportLoopPromise: Promise<void> | null = null;
  let availabilityLoopPromise: Promise<void> | null = null;
  let deliveryLoopPromise: Promise<void> | null = null;
  try {
    if (!activationState.isActive()) logger.info({}, "worker_waiting_for_activation");
    await activationState.wait(shutdownState);
    if (shutdownState.isShuttingDown()) return;
    if (env.WORKER_RUN_ONCE === "1") {
      await runWorkerProcessStep(logger, "availability-checks", processAvailabilityBatch);
    } else {
      availabilityLoopPromise = runAvailabilityCheckLoop({
        logger,
        shutdownState,
        intervalMs: env.AVAILABILITY_CHECK_LOOP_INTERVAL_MS,
        processBatch: processAvailabilityBatch
      });
      if (emailTransport !== null) {
        dailyLoopPromise = runWorkerLane({
          logger,
          name: "daily-email-lane",
          shutdown: shutdownState,
          idleIntervalMs: env.WORKER_POLL_INTERVAL_MS,
          processPass: processDailyPass
        });
      }
      if (processReferralReceipts !== null)
        referralLoopPromise = runWorkerLane({
          logger,
          name: "referral-reconciliation-lane",
          shutdown: shutdownState,
          idleIntervalMs: env.WORKER_POLL_INTERVAL_MS,
          processPass: processReferralReceipts
        });
      reportLoopPromise = runWorkerLane({
        logger,
        name: "smart-report-lane",
        shutdown: shutdownState,
        idleIntervalMs: env.WORKER_POLL_INTERVAL_MS,
        processPass: processSmartReports
      });
      deliveryLoopPromise = runWorkerLane({
        logger,
        name: "delivery-lane",
        shutdown: shutdownState,
        idleIntervalMs: env.WORKER_POLL_INTERVAL_MS,
        processPass: processDeliveryPass
      });
    }
    do {
      passDidWork = false;
      if (shutdownState.isShuttingDown()) {
        break;
      }

      if (openAiOAuthMaintenance !== null) {
        await runWorkerStep(logger, "openai-oauth-maintenance", async () => {
          await openAiOAuthMaintenance.runIfDue();
        });
      }

      await runClaimedProcessStep("normalize-events", durableProcessing.normalize);

      await runClaimedProcessStep("aggregate-analytics-events", async () =>
        processNextAggregateAnalyticsEventsJob({
          queue: queue as unknown as AggregateAnalyticsWorkerQueue,
          objectStore,
          analyticsRollupStore,
          analyticsJourneySamples: {
            analyticsSettingsStore,
            analyticsJourneySampleStore,
            analyticsUsageStore,
            billingStore,
            resolveOrganizationIdForProject,
            acquireLease: (key, ttlSeconds) => queue.acquireLease(key, ttlSeconds),
            releaseLease: (key) => queue.releaseLease(key),
            objectStore
          }
        })
      );

      await runClaimedProcessStep("group-incident", durableProcessing.group);

      await runClaimedProcessStep("build-bundle", async () =>
        processNextBuildBundleJob({
          projectJobAuthorization,
          queue,
          logger,
          env: envInput,
          atomicMonthlyBundleAdmission: env.BUNDLE_REQUEST_MONTHLY_ATOMIC_ADMISSION_ENABLED === "true",
          incidentStore,
          objectStore,
          billingStore,
          operationalEmailDeliveryStore,
          accountAnalyticsStore,
          resolveOrganizationIdForProject
        })
      );

      await runClaimedProcessStep("build-improvement-bundle", async () =>
        processNextBuildImprovementBundleJob({
          queue: queue as unknown as ImprovementBundleJobQueue,
          logger,
          dependencies: {
            projectJobAuthorization,
            atomicMonthlyBundleAdmission: env.BUNDLE_REQUEST_MONTHLY_ATOMIC_ADMISSION_ENABLED === "true",
            improvementOpportunityStore,
            billingStore,
            webhookDeliveryStore,
            operationalEmailDeliveryStore,
            accountAnalyticsStore,
            resolveOrganizationIdForProject,
            fallbackTargetUrl: env.LIFECYCLE_WEBHOOK_TARGET_URL ?? null,
            fallbackSigningSecret: env.LIFECYCLE_WEBHOOK_SECRET ?? null,
            objectStore,
            apiBaseUrl: normalizeWorkerBaseUrl(
              envInput["DEBUGBUNDLE_API_URL"] ??
                envInput["API_BASE_URL"] ??
                envInput["VITE_API_URL"]
            ),
            appBaseUrl: normalizeWorkerBaseUrl(envInput["APP_BASE_URL"]),
            docsBaseUrl
          }
        })
      );

      await runClaimedProcessStep("build-analytics-bundle", async () =>
        processNextBuildAnalyticsBundleJob({
          queue,
          analyticsBundleGenerationStore,
          analyticsMetricsStore,
          analyticsJourneySampleStore,
          objectStore,
          logger
        })
      );

      await runClaimedProcessStep("evaluate-analytics-opportunities", async () =>
        processNextEvaluateAnalyticsOpportunitiesJob({
          queue: queue as unknown as AnalyticsOpportunityEvaluationQueue,
          projectStore: analyticsOpportunitySchedulerStore,
          opportunityEvaluator: analyticsOpportunityEvaluator
        })
      );

      await runClaimedProcessStep("build-reproduction", async () =>
        processNextBuildReproductionJob({
          projectJobAuthorization,
          queue,
          accountAnalyticsStore,
          objectStore,
          resolveOrganizationIdForProject
        })
      );

      await runClaimedProcessStep(
        "evaluate-event-improvement",
        durableProcessing.evaluateEventImprovement
      );
      await runClaimedProcessStep(
        "evaluate-incident-improvement",
        durableProcessing.evaluateIncidentImprovement
      );
      if (Date.now() - lastJobMaintenanceAt >= jobMaintenanceIntervalMs) {
        lastJobMaintenanceAt = Date.now();
        await runWorkerStep(logger, "worker-job-maintenance", async () => {
          // Drain full retention batches promptly without an unbounded cleanup loop or log flood.
          jobMaintenanceIntervalMs = (await durableJobs.maintain()) ? 1000 : 60_000;
          const admissionMaintenance = await Promise.allSettled([
            reconcileRawIngestionAdmissions(rawAdmission, objectStore),
            expireUnfinishedAnalyticsIngestionClaims(queryable)
          ]);
          if (admissionMaintenance.some((result) => result.status === "rejected"))
            throw new Error("ingestion_admission_maintenance_retry");
          if (Date.now() - lastJobSummaryAt >= 60_000) {
            lastJobSummaryAt = Date.now();
            const summary = await durableJobs.summary();
            if (summary.failed > 0) logger.warn(summary, "worker_jobs_require_attention");
            else logger.info(summary, "worker_job_backlog");
          }
        });
      }

      if (env.WORKER_RUN_ONCE === "1") {
        await runWorkerProcessStep(logger, "smart-report-lane", processSmartReports);
        if (processReferralReceipts !== null)
          await runWorkerProcessStep(
            logger,
            "referral-reconciliation-lane",
            processReferralReceipts
          );
        await processDeliveryPass();
        if (emailTransport !== null)
          await runWorkerProcessStep(logger, "deliver-daily-notification", processDailyPass);
        break;
      }

      // A busy pass yields without the idle poll delay. Each lane still gets at most one job per pass.
      await delayUntilNextPollOrShutdown(
        passDidWork ? 0 : env.WORKER_POLL_INTERVAL_MS,
        shutdownState
      );
    } while (!shutdownState.isShuttingDown());
  } finally {
    shutdownState.requestShutdown();
    if (availabilityLoopPromise !== null) {
      await availabilityLoopPromise;
    }
    if (deliveryLoopPromise !== null) await deliveryLoopPromise;
    if (dailyLoopPromise !== null) await dailyLoopPromise;
    if (referralLoopPromise !== null) await referralLoopPromise;
    if (reportLoopPromise !== null) await reportLoopPromise;
    await deliveryQueue.close();
    if (healthServer !== null) {
      healthServer.close();
    }
    if (githubTokenRedis !== null) {
      await githubTokenRedis.quit();
    }
    await frequencyCounter.close();
    await requestAnomalyCounter.close();
    await queue.close();
    await pool.end();
    if (workerForceExitTimer !== null) {
      clearTimeout(workerForceExitTimer);
    }
    if (workerShutdownStarted) {
      logger.info("worker_shutdown_complete");
    }
  }
}
