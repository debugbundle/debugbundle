import { createReferralReconciliationStore } from "../../../packages/storage/src/referral-reconciliation-store.js";
import { referralEventFromStripe } from "../../../packages/referrals/src/stripe-referral-events.js";
import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { Pool } from "pg";
import { Redis } from "ioredis";
import { z } from "zod";

import { createRuntimeLoggerFromEnv } from "../../../packages/runtime-logger/src/index.js";
import {
  buildPostgresSslConfig,
  parsePostgresSslMode,
  type PostgresSslMode
} from "../../../packages/storage/src/postgres-ssl.js";
import { REQUIRED_API_TABLES } from "../../../packages/storage/src/migrations.js";
import { assertStorageSchemaMigrationsApplied } from "../../../packages/storage/src/schema-migrations.js";
import {
  createPostgresBillingSyncStore,
  createPostgresGitHubMarketplaceStore
} from "../../../packages/storage/src/index.js";
import { createApiDependenciesFromEnv } from "./default-dependencies-env.js";
import { startHostedMcpEventLoopEvidence } from "./event-loop-evidence.js";
import {
  createOpenAiPluginServerOptions,
  parseOpenAiPluginRuntimeConfig
} from "./openai-plugin-runtime.js";
import {
  createCustomMcpServerOptions,
  parseCustomMcpRuntimeConfig
} from "./custom-mcp-runtime.js";
import { createApiServer, type ApiServerOptions } from "./server.js";
import { createTrustedProxyPolicy } from "./client-ip.js";
import { createBillingWebhookTransaction } from "../../../packages/billing/src/stripe-webhook-transaction.js";
import { createStripeConfig } from "./stripe-config.js";

const ApiRuntimeEnvSchema = z.object({
  API_HOST: z.string().min(1).default("0.0.0.0"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  PUBLIC_STATUS_TRUST_PROXY: z.enum(["true", "false"]).default("false"),
  ANALYTICS_HASH_SECRET: z.string().min(1),
  DEBUGBUNDLE_PROBE_TRIGGER_SECRET: z.string().min(1),
  DB_HOST: z.string().min(1).default("localhost"),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  DB_USER: z.string().min(1).default("debugbundle"),
  DB_PASSWORD: z.string().min(1).default("debugbundle"),
  DB_NAME: z.string().min(1).default("debugbundle"),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DB_SSL_MODE: z.string().optional(),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
  S3_ENDPOINT: z.string().min(1).default("http://localhost:4566"),
  S3_REGION: z.string().min(1).default("us-east-1"),
  S3_BUCKET: z.string().min(1).default("debugbundle-raw-events"),
  AWS_ACCESS_KEY_ID: z.string().min(1).default("test"),
  AWS_SECRET_ACCESS_KEY: z.string().min(1).default("test")
});

export type ApiRuntimeEnv = Omit<z.infer<typeof ApiRuntimeEnvSchema>, "DB_SSL_MODE"> & {
  DB_SSL_MODE: PostgresSslMode;
};

export interface Queryable {
  query<Row extends Record<string, unknown>>(
    sql: string,
    params: unknown[]
  ): Promise<{ rows: Row[] }>;
  transaction?<Result>(callback: (db: Queryable) => Promise<Result>): Promise<Result>;
}

export interface DrainingReadinessState {
  isDraining(): boolean;
  markDraining(): void;
  readinessCheck(): Promise<void>;
}

export function createDrainingReadinessState(
  baseReadinessCheck: () => Promise<void>
): DrainingReadinessState {
  let draining = false;

  return {
    isDraining() {
      return draining;
    },
    markDraining() {
      draining = true;
    },
    async readinessCheck() {
      if (draining) {
        throw new Error("api_draining");
      }

      await baseReadinessCheck();
    }
  };
}

export function parseApiRuntimeEnv(env: Record<string, string | undefined>): ApiRuntimeEnv {
  // Validate before opening pools; never interpret a broad trust flag as an IP.
  createTrustedProxyPolicy(env["API_TRUSTED_PROXY_IPS"]);
  const result = ApiRuntimeEnvSchema.safeParse({
    API_HOST: env["API_HOST"],
    API_PORT: env["API_PORT"],
    PUBLIC_STATUS_TRUST_PROXY: env["PUBLIC_STATUS_TRUST_PROXY"],
    ANALYTICS_HASH_SECRET: env["ANALYTICS_HASH_SECRET"],
    DEBUGBUNDLE_PROBE_TRIGGER_SECRET: env["DEBUGBUNDLE_PROBE_TRIGGER_SECRET"],
    DB_HOST: env["DB_HOST"],
    DB_PORT: env["DB_PORT"],
    DB_USER: env["DB_USER"],
    DB_PASSWORD: env["DB_PASSWORD"],
    DB_NAME: env["DB_NAME"],
    DB_POOL_MAX: env["DB_POOL_MAX"],
    DB_SSL_MODE: env["DB_SSL_MODE"],
    REDIS_URL: env["REDIS_URL"],
    S3_ENDPOINT: env["S3_ENDPOINT"],
    S3_REGION: env["S3_REGION"],
    S3_BUCKET: env["S3_BUCKET"],
    AWS_ACCESS_KEY_ID: env["AWS_ACCESS_KEY_ID"],
    AWS_SECRET_ACCESS_KEY: env["AWS_SECRET_ACCESS_KEY"]
  });

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`api_runtime_env_invalid: ${details}`);
  }

  let dbSslMode: PostgresSslMode;
  try {
    dbSslMode = parsePostgresSslMode(result.data.DB_SSL_MODE);
  } catch {
    throw new Error("api_runtime_env_invalid: DB_SSL_MODE: expected disable or require");
  }

  return {
    ...result.data,
    DB_SSL_MODE: dbSslMode
  };
}

export async function assertDatabaseSchema(queryable: Queryable): Promise<void> {
  const rows = await queryable.query<{ table_name: string }>(
    `
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = ANY($1::text[])
    `,
    [REQUIRED_API_TABLES]
  );

  const existing = new Set(rows.rows.map((row) => row.table_name));
  const missing = REQUIRED_API_TABLES.filter((table) => !existing.has(table));

  if (missing.length > 0) {
    throw new Error(`db_schema_missing_tables: ${missing.join(",")}`);
  }

  await assertStorageSchemaMigrationsApplied(queryable);
}

export async function assertRedisReady(redisUrl: string): Promise<void> {
  const redis = new Redis(redisUrl);
  try {
    const response = await redis.ping();
    if (response !== "PONG") {
      throw new Error("api_redis_not_ready");
    }
  } finally {
    await redis.quit();
  }
}

export async function assertS3BucketReady(env: ApiRuntimeEnv): Promise<void> {
  const s3 = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY
    }
  });

  try {
    await s3.send(new HeadBucketCommand({ Bucket: env.S3_BUCKET }));
  } finally {
    s3.destroy();
  }
}

function createApiPool(env: ApiRuntimeEnv): Pool {
  const ssl = buildPostgresSslConfig(env.DB_SSL_MODE);

  return new Pool({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    max: env.DB_POOL_MAX,
    ...(ssl === undefined ? {} : { ssl })
  });
}

function readNonEmptyEnv(env: Record<string, string | undefined>, key: string): string | undefined {
  const value = env[key];
  if (value === undefined) {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function buildApiReadinessCheck(env: ApiRuntimeEnv): () => Promise<void> {
  return async () => {
    const pool = createApiPool(env);

    try {
      await assertDatabaseSchema({
        query: async <Row extends Record<string, unknown>>(sql: string, params: unknown[]) =>
          pool.query<Row>(sql, params)
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.startsWith("db_schema_missing_tables:") ||
          error.message.startsWith("storage_schema_missing_migrations:") ||
          error.message.startsWith("storage_migration_checksum_mismatch:"))
      ) {
        throw error;
      }

      throw new Error(
        `api_database_unreachable: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      await pool.end();
    }

    try {
      await assertRedisReady(env.REDIS_URL);
    } catch (error) {
      if (error instanceof Error && error.message === "api_redis_not_ready") {
        throw error;
      }

      throw new Error(
        `api_redis_unreachable: ${error instanceof Error ? error.message : String(error)}`
      );
    }

    try {
      await assertS3BucketReady(env);
    } catch (error) {
      throw new Error(
        `api_s3_bucket_unreachable: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  };
}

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

export async function startApiServerFromEnv(
  envInput: Record<string, string | undefined>
): Promise<void> {
  const env = parseApiRuntimeEnv(envInput);
  const openAiConfig = parseOpenAiPluginRuntimeConfig({
    ...envInput,
    DB_POOL_MAX: String(env.DB_POOL_MAX)
  });
  const customMcpConfig = parseCustomMcpRuntimeConfig({
    ...envInput,
    DB_POOL_MAX: String(env.DB_POOL_MAX)
  });
  const logger = createRuntimeLoggerFromEnv({
    app: "api",
    defaultService: "debugbundle-api",
    env: envInput,
    ...(process.env["npm_package_version"] === undefined
      ? {}
      : { version: process.env["npm_package_version"] })
  });
  // Run full fail-closed schema/migration + Redis + S3 verification once at startup.
  const startupReadinessCheck = buildApiReadinessCheck(env);
  await startupReadinessCheck();

  const dependencies = createApiDependenciesFromEnv({
    ...envInput,
    API_HOST: env.API_HOST,
    API_PORT: String(env.API_PORT),
    DEBUGBUNDLE_PROBE_TRIGGER_SECRET: env.DEBUGBUNDLE_PROBE_TRIGGER_SECRET,
    DB_HOST: env.DB_HOST,
    DB_PORT: String(env.DB_PORT),
    DB_USER: env.DB_USER,
    DB_PASSWORD: env.DB_PASSWORD,
    DB_NAME: env.DB_NAME,
    DB_POOL_MAX: String(env.DB_POOL_MAX),
    DB_SSL_MODE: env.DB_SSL_MODE,
    REDIS_URL: env.REDIS_URL,
    S3_ENDPOINT: env.S3_ENDPOINT,
    S3_REGION: env.S3_REGION,
    S3_BUCKET: env.S3_BUCKET,
    AWS_ACCESS_KEY_ID: env.AWS_ACCESS_KEY_ID,
    AWS_SECRET_ACCESS_KEY: env.AWS_SECRET_ACCESS_KEY
  });

  // Runtime /ready probes reuse existing pools and 60s-cached S3 health instead of
  // opening ephemeral Postgres/Redis/S3 clients or re-scanning 62 migrations every probe.
  const runtimeReadiness =
    "runtimeReadinessCheck" in dependencies &&
    typeof dependencies.runtimeReadinessCheck === "function"
      ? () => dependencies.runtimeReadinessCheck()
      : startupReadinessCheck;
  const readinessState = createDrainingReadinessState(runtimeReadiness);

  const serverOptions: ApiServerOptions = {
    trustedProxyIps: envInput["API_TRUSTED_PROXY_IPS"] ?? ""
  };
  const webhookPools: Pool[] = [];
  const sharedPrimaryDb = dependencies.openAiRuntime?.db;
  const stripeConfig = createStripeConfig(envInput);
  if (stripeConfig) {
    let syncDb: Queryable;
    if (sharedPrimaryDb !== undefined) {
      syncDb = sharedPrimaryDb;
    } else {
      const syncPool = createApiPool(env);
      webhookPools.push(syncPool);
      syncDb = createPoolQueryable(syncPool);
    }
    const billingSyncStore = createPostgresBillingSyncStore(syncDb);
    const referralSecret = z.string().min(32).max(4096).safeParse(envInput["REFERRAL_SECRET"]);
    const referralReceipts = createReferralReconciliationStore(
      syncDb,
      referralSecret.success ? { identityHashSecret: referralSecret.data } : {}
    );
    serverOptions.stripeWebhook = {
      stripeConfig,
      billingSyncStore,
      async captureReferralEvent(event) {
        const receipt = referralEventFromStripe(event);
        if (receipt) await referralReceipts.capture(receipt);
      },
      eventTransaction: createBillingWebhookTransaction(syncDb),
      ...(dependencies.auditLogging === undefined
        ? {}
        : { auditLogging: dependencies.auditLogging }),
      ...(dependencies.billingManagement === undefined
        ? {}
        : { billingSummaryReader: dependencies.billingManagement }),
      ...(dependencies.billingEmails === undefined
        ? {}
        : { billingEmails: dependencies.billingEmails })
    };
  }

  const githubMarketplaceWebhookSecret = readNonEmptyEnv(
    envInput,
    "GITHUB_MARKETPLACE_WEBHOOK_SECRET"
  );
  if (githubMarketplaceWebhookSecret !== undefined) {
    let marketplaceDb: Queryable;
    if (sharedPrimaryDb !== undefined) {
      marketplaceDb = sharedPrimaryDb;
    } else {
      const marketplacePool = createApiPool(env);
      webhookPools.push(marketplacePool);
      marketplaceDb = createPoolQueryable(marketplacePool);
    }
    serverOptions.githubMarketplaceWebhook = {
      webhookSecret: githubMarketplaceWebhookSecret,
      githubMarketplaceStore: createPostgresGitHubMarketplaceStore(marketplaceDb),
      ...(dependencies.auditLogging === undefined
        ? {}
        : { auditLogging: dependencies.auditLogging })
    };
  }

  if (openAiConfig.oauthEnabled || customMcpConfig.customMcpEnabled) {
    const rateLimiter = dependencies.authRateLimiter;
    if (
      rateLimiter === undefined ||
      rateLimiter.checkAvailability === undefined ||
      rateLimiter.acquireConcurrency === undefined ||
      rateLimiter.releaseConcurrency === undefined ||
      rateLimiter.getOpenAiCimdResponse === undefined ||
      rateLimiter.setOpenAiCimdResponse === undefined ||
      rateLimiter.claimOpenAiClientAssertionJti === undefined
    ) {
      throw new Error("openai_plugin_runtime_rate_limiter_missing");
    }
    const hostedRateLimiter = {
      claimRequest: rateLimiter.claimRequest.bind(rateLimiter),
      checkAvailability: rateLimiter.checkAvailability.bind(rateLimiter),
      acquireConcurrency: rateLimiter.acquireConcurrency.bind(rateLimiter),
      releaseConcurrency: rateLimiter.releaseConcurrency.bind(rateLimiter),
      getOpenAiCimdResponse: rateLimiter.getOpenAiCimdResponse.bind(rateLimiter),
      setOpenAiCimdResponse: rateLimiter.setOpenAiCimdResponse.bind(rateLimiter),
      claimOpenAiClientAssertionJti: rateLimiter.claimOpenAiClientAssertionJti.bind(rateLimiter)
    };
    if (openAiConfig.oauthEnabled) {
      Object.assign(
        serverOptions,
        createOpenAiPluginServerOptions({
          env: { ...envInput, DB_POOL_MAX: String(env.DB_POOL_MAX) },
          db: dependencies.openAiRuntime.db,
          hostedReadDependencies: dependencies.openAiRuntime.hostedReadDependencies,
          rateLimiter: hostedRateLimiter
        })
      );
    }
    if (customMcpConfig.customMcpEnabled) {
      Object.assign(
        serverOptions,
        createCustomMcpServerOptions({
          env: { ...envInput, DB_POOL_MAX: String(env.DB_POOL_MAX) },
          db: dependencies.openAiRuntime.db,
          hostedReadDependencies: dependencies.openAiRuntime.hostedReadDependencies,
          rateLimiter: hostedRateLimiter
        })
      );
    }
  }

  const app = createApiServer(dependencies, {
    ...serverOptions,
    logger,
    readinessCheck: () => readinessState.readinessCheck()
  });
  const eventLoopEvidence = startHostedMcpEventLoopEvidence(
    openAiConfig.hostedMcpEnabled || customMcpConfig.customMcpEnabled
  );

  let shutdownStarted = false;
  const closeDependencies =
    "close" in dependencies && typeof dependencies.close === "function"
      ? (dependencies.close.bind(dependencies) as () => Promise<void>)
      : undefined;

  async function shutdown(signal: NodeJS.Signals): Promise<void> {
    if (shutdownStarted) {
      return;
    }

    shutdownStarted = true;
    readinessState.markDraining();
    logger.info({ signal }, "api_server_draining");

    const forceExitTimer = setTimeout(() => {
      logger.error({ signal }, "api_server_shutdown_timeout");
      process.exit(1);
    }, 30_000);
    forceExitTimer.unref();

    try {
      await app.close();
      if (closeDependencies !== undefined) {
        await closeDependencies();
      }
      await Promise.all(webhookPools.map(async (pool) => pool.end()));
      eventLoopEvidence?.stop();
      clearTimeout(forceExitTimer);
      logger.info({ signal }, "api_server_shutdown_complete");
    } catch (error) {
      clearTimeout(forceExitTimer);
      logger.error(
        { signal, error: error instanceof Error ? error.message : String(error) },
        "api_server_shutdown_failed"
      );
      process.exit(1);
    }
  }

  if (process.env["NODE_ENV"] !== "test") {
    process.once("SIGTERM", () => {
      void shutdown("SIGTERM");
    });
    process.once("SIGINT", () => {
      void shutdown("SIGINT");
    });
  }

  logger.info({ host: env.API_HOST, port: env.API_PORT }, "api_server_starting");
  await app.listen({ host: env.API_HOST, port: env.API_PORT });
  logger.info({ host: env.API_HOST, port: env.API_PORT }, "api_server_listening");
}
