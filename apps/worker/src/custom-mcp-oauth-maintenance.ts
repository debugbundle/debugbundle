import type { RuntimeLogger } from "../../../packages/runtime-logger/src/index.js";
import type { CustomMcpOAuthCleanupResult } from "../../../packages/storage/src/index.js";

export interface CustomMcpOAuthMaintenance {
  runIfDue(): Promise<boolean>;
}

export function createCustomMcpOAuthMaintenance(input: {
  cleanupExpiredRecords(request: { limit: number }): Promise<CustomMcpOAuthCleanupResult>;
  logger: RuntimeLogger;
  intervalMs: number;
  batchSize: number;
  now?: () => number;
}): CustomMcpOAuthMaintenance {
  let lastAttemptAt = 0;
  const now = input.now ?? Date.now;

  return {
    async runIfDue(): Promise<boolean> {
      const startedAt = now();
      if (lastAttemptAt !== 0 && startedAt - lastAttemptAt < input.intervalMs) {
        return false;
      }
      lastAttemptAt = startedAt;
      const result = await input.cleanupExpiredRecords({ limit: input.batchSize });
      input.logger.info(
        {
          event: "custom_mcp_oauth_cleanup",
          interactions_deleted: result.interactions,
          authorization_codes_deleted: result.authorizationCodes,
          access_tokens_deleted: result.accessTokens,
          refresh_tokens_deleted: result.refreshTokens,
          grants_deleted: result.grants,
          stale_dcr_clients_deleted: result.staleDcrClients,
          duration_ms: Math.max(0, Math.round(now() - startedAt))
        },
        "custom_mcp_oauth_cleanup_completed"
      );
      return true;
    }
  };
}
