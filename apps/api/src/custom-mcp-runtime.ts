import {
  createPostgresCustomMcpOAuthStore,
  type Queryable
} from "../../../packages/storage/src/index.js";
import {
  createOpenAiHostedOperations,
  type OpenAiHostedReadDependencies
} from "./openai-mcp-operations.js";
import { resolveOpenAiMcpConcurrency } from "./openai-plugin-runtime.js";
import type { OpenAiMcpAdmissionCoordinator } from "./openai-rate-limits.js";
import type { ApiServerOptions } from "./server.js";

const CUSTOM_MCP_DEFAULT_CONCURRENCY = 2;

export interface CustomMcpRuntimeConfig {
  customMcpEnabled: boolean;
  dbPoolMax: number;
  mcpMaxConcurrentRequests: number;
  dashboardBaseUrl?: string;
}

function parseFlag(value: string | undefined, key: string): boolean {
  if (value === undefined || value.trim() === "" || value === "false") {
    return false;
  }
  if (value === "true") {
    return true;
  }
  throw new Error(`custom_mcp_runtime_config_invalid:${key}`);
}

function parseInteger(value: string | undefined, fallback: number, key: string): number {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`custom_mcp_runtime_config_invalid:${key}`);
  }
  return parsed;
}

function requireHttpsOrigin(value: string | undefined, key: string): string {
  if (value === undefined) {
    throw new Error(`custom_mcp_runtime_config_invalid:${key}`);
  }
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username !== "" ||
      url.password !== "" ||
      url.search !== "" ||
      url.hash !== "" ||
      url.pathname !== "/"
    ) {
      throw new Error("invalid");
    }
    return url.origin;
  } catch {
    throw new Error(`custom_mcp_runtime_config_invalid:${key}`);
  }
}

export function parseCustomMcpRuntimeConfig(
  env: Record<string, string | undefined>
): CustomMcpRuntimeConfig {
  const customMcpEnabled = parseFlag(env["CUSTOM_MCP_ENABLED"], "CUSTOM_MCP_ENABLED");
  const dbPoolMax = parseInteger(env["DB_POOL_MAX"], 10, "DB_POOL_MAX");
  const requestedConcurrency = parseInteger(
    env["OPENAI_MCP_MAX_CONCURRENT_REQUESTS"],
    CUSTOM_MCP_DEFAULT_CONCURRENCY,
    "OPENAI_MCP_MAX_CONCURRENT_REQUESTS"
  );
  if (!customMcpEnabled) {
    return {
      customMcpEnabled: false,
      dbPoolMax,
      mcpMaxConcurrentRequests: CUSTOM_MCP_DEFAULT_CONCURRENCY
    };
  }
  const mcpMaxConcurrentRequests = resolveOpenAiMcpConcurrency({
    dbPoolMax,
    requested: requestedConcurrency
  });
  return {
    customMcpEnabled: true,
    dbPoolMax,
    mcpMaxConcurrentRequests,
    dashboardBaseUrl: requireHttpsOrigin(env["APP_BASE_URL"], "APP_BASE_URL")
  };
}

export function createCustomMcpServerOptions(input: {
  env: Record<string, string | undefined>;
  db: Queryable;
  hostedReadDependencies: OpenAiHostedReadDependencies;
  rateLimiter: OpenAiMcpAdmissionCoordinator;
}): Pick<ApiServerOptions, "customMcp" | "customOAuth" | "resolveCustomOrganizationName"> {
  const config = parseCustomMcpRuntimeConfig(input.env);
  if (!config.customMcpEnabled || config.dashboardBaseUrl === undefined) {
    return {};
  }

  const store = createPostgresCustomMcpOAuthStore(input.db);
  return {
    customOAuth: {
      expectedHost: "api.debugbundle.com",
      store,
      consentUiBaseUrl: config.dashboardBaseUrl,
      rateLimiter: input.rateLimiter
    },
    customMcp: {
      expectedHost: "mcp.debugbundle.com",
      oauthStore: store,
      operations: createOpenAiHostedOperations({
        dependencies: input.hostedReadDependencies,
        dashboardBaseUrl: config.dashboardBaseUrl
      }),
      hostedReadDependencies: input.hostedReadDependencies,
      dashboardBaseUrl: config.dashboardBaseUrl,
      rateLimiter: input.rateLimiter,
      maxConcurrentRequests: config.mcpMaxConcurrentRequests,
      maxConcurrentRequestsPerGrant: 2,
      operationTimeoutMs: 24_000
    },
    resolveCustomOrganizationName: async ({ userId, organizationId }) => {
      const result = await input.db.query<{ name: string } & Record<string, unknown>>(
        `
          SELECT o.name
          FROM organizations o
          JOIN organization_members om
            ON om.organization_id = o.id
           AND om.user_id = $1::uuid
          WHERE o.id = $2::uuid
            AND o.suspended_at IS NULL
            AND om.suspended_at IS NULL
          LIMIT 1
        `,
        [userId, organizationId]
      );
      return result.rows[0]?.name;
    }
  };
}
