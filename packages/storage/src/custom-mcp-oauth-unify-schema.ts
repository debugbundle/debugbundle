import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

/**
 * Additive forward migration unifying custom OAuth 2.1 interactions, grants, and
 * authorization codes onto the canonical hosted MCP endpoint (`/mcp`) while
 * preserving backwards-compatible `/custom` and `/custom-oauth` aliases.
 */
export const CUSTOM_MCP_OAUTH_UNIFY_STATEMENTS = [
  `ALTER TABLE custom_oauth_interactions
    ADD COLUMN IF NOT EXISTS issuer text NOT NULL DEFAULT 'https://api.debugbundle.com/custom-oauth'`,
  `ALTER TABLE custom_oauth_interactions
    DROP CONSTRAINT IF EXISTS custom_oauth_interactions_issuer_check`,
  `ALTER TABLE custom_oauth_interactions
    ADD CONSTRAINT custom_oauth_interactions_issuer_check
    CHECK (issuer IN ('https://api.debugbundle.com', 'https://api.debugbundle.com/custom-oauth'))`,
  `ALTER TABLE custom_oauth_interactions
    DROP CONSTRAINT IF EXISTS custom_oauth_interactions_resource_check`,
  `ALTER TABLE custom_oauth_interactions
    DROP CONSTRAINT IF EXISTS custom_oauth_interactions_resource_allowed_check`,
  `ALTER TABLE custom_oauth_interactions
    ADD CONSTRAINT custom_oauth_interactions_resource_allowed_check
    CHECK (resource IN ('https://mcp.debugbundle.com', 'https://mcp.debugbundle.com/mcp', 'https://mcp.debugbundle.com/custom'))`,
  `ALTER TABLE custom_oauth_grants
    DROP CONSTRAINT IF EXISTS custom_oauth_grants_resource_check`,
  `ALTER TABLE custom_oauth_grants
    DROP CONSTRAINT IF EXISTS custom_oauth_grants_resource_allowed_check`,
  `ALTER TABLE custom_oauth_grants
    ADD CONSTRAINT custom_oauth_grants_resource_allowed_check
    CHECK (resource IN ('https://mcp.debugbundle.com', 'https://mcp.debugbundle.com/mcp', 'https://mcp.debugbundle.com/custom'))`,
  `ALTER TABLE custom_oauth_authorization_codes
    DROP CONSTRAINT IF EXISTS custom_oauth_authorization_codes_resource_check`,
  `ALTER TABLE custom_oauth_authorization_codes
    DROP CONSTRAINT IF EXISTS custom_oauth_authorization_codes_resource_allowed_check`,
  `ALTER TABLE custom_oauth_authorization_codes
    ADD CONSTRAINT custom_oauth_authorization_codes_resource_allowed_check
    CHECK (resource IN ('https://mcp.debugbundle.com', 'https://mcp.debugbundle.com/mcp', 'https://mcp.debugbundle.com/custom'))`
] as const;

export const CUSTOM_MCP_OAUTH_UNIFY_MIGRATION = defineStorageSchemaMigration({
  id: "202612310001_unify_mcp_oauth_resource",
  description:
    "Allow canonical hosted MCP resources and record originating OAuth issuer on custom OAuth interactions.",
  statements: [...CUSTOM_MCP_OAUTH_UNIFY_STATEMENTS]
});

export async function customMcpOAuthUnifySchemaAvailable(db: Queryable): Promise<boolean> {
  const { rows } = await db.query<{ ready: boolean }>(
    `SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'custom_oauth_interactions'
          AND column_name = 'issuer'
      )
      AND EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'custom_oauth_interactions_issuer_check'
          AND conrelid = to_regclass('public.custom_oauth_interactions')
      )
      AND EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'custom_oauth_interactions_resource_allowed_check'
          AND conrelid = to_regclass('public.custom_oauth_interactions')
      )
      AND EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'custom_oauth_grants_resource_allowed_check'
          AND conrelid = to_regclass('public.custom_oauth_grants')
      )
      AND EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'custom_oauth_authorization_codes_resource_allowed_check'
          AND conrelid = to_regclass('public.custom_oauth_authorization_codes')
      ) AS ready`,
    []
  );
  return rows[0]?.ready === true;
}
