import { fenceObjectNamespaceWrites } from "../../../packages/storage/src/object-namespace-writer.js";
import { createWorkerJobStore } from "../../../packages/storage/src/worker-job-store.js";
import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { Redis } from "ioredis";
import { Pool } from "pg";
import { configureSmartReports } from "../../../packages/smart-reports/src/report-runtime-config.js";

import {
  createRedisAuthRateLimiter,
  createRedisIngestionRateLimiter,
  createRedisIncidentFrequencyCounter,
  createRedisQueueClient,
  createS3ObjectStoreClient,
  type Queryable
} from "../../../packages/storage/src/index.js";
import { buildPostgresSslConfig } from "../../../packages/storage/src/postgres-ssl.js";
import { createTurnstileVerifierFromEnv } from "../../../packages/auth/src/index.js";
import {
  createSesEmailTransport,
  formatProductFromEmail
} from "../../../packages/email/src/index.js";

import { createApiDependencies } from "./default-dependencies.js";
import type { DefaultApiDependencies } from "./default-dependency-types.js";
import { createOpenAiHostedReadDependencies } from "./openai-mcp-dependencies.js";
import type { OpenAiHostedReadDependencies } from "./openai-mcp-operations.js";
import {
  createAuthEmailSender,
  createBillingEmailService,
  createGithubOAuthConfigFromEnv,
  readAdminAnalyticsEmailsFromEnv,
  readBillingAdminEmailsFromEnv,
  readCsvEnv,
  readNonEmptyEnv,
  resolveEmailAssetBaseUrl
} from "./default-dependency-helpers.js";
import { createGitHubAppClientFromEnv } from "./github-app.js";
import { createStripeConfig } from "./stripe-config.js";
import { referralConfigFromEnv } from "./default-referrals.js";

function createPoolQueryable(pool: Pool): Queryable {
  return {
    query: async <Row extends Record<string, unknown>>(sql: string, params: unknown[]) =>
      pool.query<Row>(sql, params),
    transaction: async <Result>(callback: (db: Queryable) => Promise<Result>) => {
      const client = await pool.connect();
      const tx: Queryable = {
        query: async <Row extends Record<string, unknown>>(sql: string, params: unknown[]) =>
          client.query<Row>(sql, params)
      };

      try {
        await client.query("BEGIN", []);
        const result = await callback(tx);
        await client.query("COMMIT", []);
        return result;
      } catch (error) {
        await client.query("ROLLBACK", []).catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    }
  };
}

export function resolveApiDatabasePoolMax(env: Record<string, string | undefined>): number {
  const value = Number(env["DB_POOL_MAX"] ?? "10");
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new Error("api_database_pool_max_invalid");
  }
  return value;
}

export function createApiDependenciesFromEnv(
  env: Record<string, string | undefined>
): DefaultApiDependencies & {
  openAiRuntime: {
    db: Queryable;
    hostedReadDependencies: OpenAiHostedReadDependencies;
  };
  runtimeReadinessCheck(): Promise<void>;
  close(): Promise<void>;
} {
  const githubOAuth = createGithubOAuthConfigFromEnv(env);
  const dbSsl = buildPostgresSslConfig(env["DB_SSL_MODE"]);
  const dbPool = new Pool({
    host: env["DB_HOST"] ?? "localhost",
    port: Number(env["DB_PORT"] ?? "5432"),
    user: env["DB_USER"] ?? "debugbundle",
    password: env["DB_PASSWORD"] ?? "debugbundle",
    database: env["DB_NAME"] ?? "debugbundle",
    max: resolveApiDatabasePoolMax(env),
    ...(dbSsl === undefined ? {} : { ssl: dbSsl })
  });
  const db = createPoolQueryable(dbPool);

  const redisUrl = env["REDIS_URL"] ?? "redis://localhost:6379";
  const sharedRedis = new Redis(redisUrl, { lazyConnect: true });
  sharedRedis.on("error", () => undefined);

  const queue = createRedisQueueClient({
    redisUrl,
    redisClient: sharedRedis
  });

  const workerJobStore =
    env["DURABLE_WORKER_JOBS"] === "false"
      ? undefined
      : createWorkerJobStore(db, {
          onEnqueued: (jobNames) => {
            if (jobNames.length > 0) {
              void sharedRedis
                .publish("debugbundle:worker:wakeup", jobNames[0] ?? "jobs")
                .catch(() => undefined);
            }
          }
        });

  const frequencyCounter = createRedisIncidentFrequencyCounter({
    redisUrl,
    redisClient: sharedRedis,
    snapshotStore: {
      query: async <Row extends Record<string, unknown>>(sql: string, params: unknown[]) =>
        dbPool.query<Row>(sql, params)
    }
  });

  const s3Endpoint = env["S3_ENDPOINT"] ?? "http://localhost:4566";
  const s3Region = env["S3_REGION"] ?? "us-east-1";
  const s3Bucket = env["S3_BUCKET"] ?? "debugbundle-raw-events";
  const s3AccessKeyId = env["AWS_ACCESS_KEY_ID"] ?? "test";
  const s3SecretAccessKey = env["AWS_SECRET_ACCESS_KEY"] ?? "test";
  const readinessS3Client = new S3Client({
    endpoint: s3Endpoint,
    region: s3Region,
    forcePathStyle: true,
    credentials: {
      accessKeyId: s3AccessKeyId,
      secretAccessKey: s3SecretAccessKey
    }
  });
  let lastS3ReadinessOkAt = 0;
  const S3_READINESS_CACHE_MS = 60_000;

  const objectStore = fenceObjectNamespaceWrites(
    db,
    createS3ObjectStoreClient({
      endpoint: s3Endpoint,
      region: s3Region,
      bucket: s3Bucket,
      accessKeyId: s3AccessKeyId,
      secretAccessKey: s3SecretAccessKey,
      forcePathStyle: true
    })
  );
  const authEmails =
    env["SES_FROM_EMAIL"] !== undefined
      ? createSesEmailTransport({
          region: env["SES_REGION"] ?? env["S3_REGION"] ?? "us-east-1",
          fromEmail: formatProductFromEmail(env["SES_FROM_EMAIL"]),
          ...(env["AWS_ACCESS_KEY_ID"] === undefined || env["AWS_SECRET_ACCESS_KEY"] === undefined
            ? {}
            : {
                accessKeyId: env["AWS_ACCESS_KEY_ID"],
                secretAccessKey: env["AWS_SECRET_ACCESS_KEY"]
              }),
          timeoutMs: Number(
            env["AUTH_EMAIL_TIMEOUT_MS"] ?? env["WEEKLY_REPORT_EMAIL_TIMEOUT_MS"] ?? "10000"
          )
        })
      : undefined;

  const appBaseUrl = env["APP_BASE_URL"] ?? "http://localhost:3000";
  const emailAssetBaseUrl = resolveEmailAssetBaseUrl(env);
  const authEmailSender =
    authEmails === undefined
      ? undefined
      : createAuthEmailSender({
          emailTransport: authEmails,
          appBaseUrl,
          ...(emailAssetBaseUrl === undefined ? {} : { emailAssetBaseUrl })
        });
  const billingEmails =
    authEmails === undefined
      ? undefined
      : createBillingEmailService({
          db: {
            query: async <Row extends Record<string, unknown>>(sql: string, params: unknown[]) =>
              dbPool.query<Row>(sql, params)
          },
          emailTransport: authEmails,
          appBaseUrl
        });

  const stripeConfig = createStripeConfig(env) ?? undefined;
  const referralConfig = referralConfigFromEnv(env);
  const githubAppClient = createGitHubAppClientFromEnv(env);
  const lifecycleWebhookFallbackTargetUrl = readNonEmptyEnv(env, "LIFECYCLE_WEBHOOK_TARGET_URL");
  const lifecycleWebhookFallbackSigningSecret = readNonEmptyEnv(env, "LIFECYCLE_WEBHOOK_SECRET");
  const adminAnalyticsAccessEmails = readAdminAnalyticsEmailsFromEnv(env);
  const billingAdminEmails = readBillingAdminEmailsFromEnv(env);
  const reviewAccessSecret = readNonEmptyEnv(env, "REVIEW_ACCESS_SECRET");

  const authRateLimiter = createRedisAuthRateLimiter({
    redisUrl,
    redisClient: sharedRedis
  });
  const ingestionRateLimiter = createRedisIngestionRateLimiter({
    redisUrl,
    redisClient: sharedRedis
  });
  const turnstileVerifier = createTurnstileVerifierFromEnv(env);

  const dependencies = createApiDependencies({
    smartReportConfig: configureSmartReports(env),
    smartImprovementReviewsEnabled: env["SMART_IMPROVEMENTS_ENABLED"] === "true",
    projectMergesEnabled: env["PROJECT_MERGES_ENABLED"] === "true",
    objectNamespaceCleanupEnabled: env["OBJECT_NAMESPACE_CLEANUP_ENABLED"] === "true",
    availabilitySeverityWritesEnabled: env["AVAILABILITY_SEVERITY_WRITES_ENABLED"] === "true",
    atomicMonthlyProbeAdmission: env["PROBE_MONTHLY_ATOMIC_ADMISSION_ENABLED"] === "true",
    atomicMonthlyWebhookAdmission: env["WEBHOOK_MONTHLY_ATOMIC_ADMISSION_ENABLED"] === "true",
    atomicMonthlyRawIngestionAdmission:
      env["RAW_INGESTION_MONTHLY_ATOMIC_ADMISSION_ENABLED"] === "true",
    atomicAnalyticsMonthlyAdmission: env["ANALYTICS_MONTHLY_ATOMIC_ADMISSION_ENABLED"] === "true",
    ...(env["AVAILABILITY_MAINTENANCE_ENABLED"] === "true"
      ? {
          availabilityMaintenanceOperatorEmails: readCsvEnv(
            env,
            "AVAILABILITY_MAINTENANCE_OPERATOR_EMAILS"
          )
        }
      : {}),
    alertEnvironmentWritesEnabled: (env["ALERT_ENVIRONMENT_WRITES_ENABLED"] ?? "true") === "true",
    captureRuleV2WritesEnabled: (env["CAPTURE_RULE_V2_WRITES_ENABLED"] ?? "true") === "true",
    db,
    queue,
    ...(workerJobStore === undefined ? {} : { workerJobStore }),
    enableReadCache: env["API_INGESTION_READ_CACHE_ENABLED"] !== "false",
    objectStore,
    frequencyCounter,
    ...(env["ANALYTICS_HASH_SECRET"] === undefined
      ? {}
      : { analyticsHashSecret: env["ANALYTICS_HASH_SECRET"] }),
    appBaseUrl,
    ...(env["PUBLIC_STATUS_PAGE_BASE_URL"] === undefined
      ? {}
      : { publicStatusBaseUrl: env["PUBLIC_STATUS_PAGE_BASE_URL"] }),
    publicStatusTrustProxy: env["PUBLIC_STATUS_TRUST_PROXY"] === "true",
    ...(adminAnalyticsAccessEmails === undefined ? {} : { adminAnalyticsAccessEmails }),
    ...(authEmailSender === undefined ? {} : { authEmails: authEmailSender }),
    ...(billingEmails === undefined ? {} : { billingEmails }),
    ...(githubOAuth === undefined ? {} : { githubOAuth }),
    ...(githubAppClient === undefined ? {} : { githubAppClient }),
    ...(billingAdminEmails === undefined && reviewAccessSecret === undefined
      ? {}
      : { billingAdminEmails: billingAdminEmails ?? [] }),
    ...(stripeConfig === undefined ? {} : { stripeConfig }),
    ...(referralConfig === undefined ? {} : { referralConfig }),
    ...(env["REFERRAL_PAYOUT_ENCRYPTION_KEY"]?.trim()
      ? { referralPayoutEncryptionKey: env["REFERRAL_PAYOUT_ENCRYPTION_KEY"].trim() }
      : {}),
    offerProgrammesEnabled: env["REFERRAL_PROGRAMMES_ENABLED"] === "true",
    ...(lifecycleWebhookFallbackTargetUrl === undefined
      ? {}
      : { lifecycleWebhookFallbackTargetUrl }),
    ...(lifecycleWebhookFallbackSigningSecret === undefined
      ? {}
      : { lifecycleWebhookFallbackSigningSecret }),
    authRateLimiter,
    ingestionRateLimiter,
    ...(turnstileVerifier === undefined ? {} : { turnstileVerifier })
  });

  return {
    ...dependencies,
    openAiRuntime: {
      db,
      hostedReadDependencies: createOpenAiHostedReadDependencies({
        db,
        objectStoreReader: { getObject: (request) => objectStore.getObject(request) }
      })
    },
    async runtimeReadinessCheck(): Promise<void> {
      try {
        await dbPool.query("SELECT 1", []);
      } catch (error) {
        throw new Error(
          `api_database_unreachable: ${error instanceof Error ? error.message : String(error)}`
        );
      }

      try {
        const pong = await sharedRedis.ping();
        if (pong !== "PONG") {
          throw new Error("api_redis_not_ready");
        }
      } catch (error) {
        if (error instanceof Error && error.message === "api_redis_not_ready") {
          throw error;
        }
        throw new Error(
          `api_redis_unreachable: ${error instanceof Error ? error.message : String(error)}`
        );
      }

      const nowMs = Date.now();
      if (nowMs - lastS3ReadinessOkAt >= S3_READINESS_CACHE_MS) {
        try {
          await readinessS3Client.send(new HeadBucketCommand({ Bucket: s3Bucket }));
          lastS3ReadinessOkAt = nowMs;
        } catch (error) {
          throw new Error(
            `api_s3_bucket_unreachable: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }
    },
    async close(): Promise<void> {
      await authRateLimiter.close();
      await ingestionRateLimiter.close();
      await frequencyCounter.close();
      await queue.close();
      await sharedRedis.quit();
      readinessS3Client.destroy();
      await dbPool.end();
    }
  };
}
