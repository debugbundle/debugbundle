import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const CUSTOM_MCP_OAUTH_TABLES = [
  "custom_oauth_clients",
  "custom_oauth_interactions",
  "custom_oauth_grants",
  "custom_oauth_authorization_codes",
  "custom_oauth_access_tokens",
  "custom_oauth_refresh_tokens"
] as const;

export const CUSTOM_MCP_OAUTH_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS custom_oauth_clients (
    id text PRIMARY KEY,
    client_type text NOT NULL CHECK (client_type IN ('dcr', 'manual')),
    owner_user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    organization_id uuid REFERENCES organizations(id) ON DELETE CASCADE,
    client_name text NOT NULL,
    redirect_uris text[] NOT NULL CHECK (array_length(redirect_uris, 1) > 0),
    token_endpoint_auth_method text NOT NULL CHECK (token_endpoint_auth_method IN ('none', 'client_secret_post', 'client_secret_basic')),
    client_secret_hash text,
    created_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz
  )`,
  `CREATE INDEX IF NOT EXISTS custom_oauth_clients_owner_idx ON custom_oauth_clients (owner_user_id, organization_id, created_at DESC) WHERE owner_user_id IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS custom_oauth_clients_dcr_created_idx ON custom_oauth_clients (created_at, id) WHERE client_type = 'dcr'`,
  `CREATE TABLE IF NOT EXISTS custom_oauth_interactions (
    id_hash text PRIMARY KEY,
    client_id text NOT NULL REFERENCES custom_oauth_clients(id) ON DELETE CASCADE,
    redirect_uri text NOT NULL,
    resource text NOT NULL CHECK (resource = 'https://mcp.debugbundle.com/custom'),
    scopes text[] NOT NULL CHECK (array_length(scopes, 1) > 0),
    code_challenge text NOT NULL,
    state text,
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS custom_oauth_interactions_expires_idx ON custom_oauth_interactions (expires_at, id_hash)`,
  `CREATE TABLE IF NOT EXISTS custom_oauth_grants (
    id uuid PRIMARY KEY,
    client_id text NOT NULL REFERENCES custom_oauth_clients(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    resource text NOT NULL CHECK (resource = 'https://mcp.debugbundle.com/custom'),
    scopes text[] NOT NULL CHECK (array_length(scopes, 1) > 0),
    project_ids uuid[],
    consented_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    revocation_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS custom_oauth_grants_user_org_idx ON custom_oauth_grants (user_id, organization_id, consented_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS custom_oauth_grants_expires_idx ON custom_oauth_grants (expires_at, id)`,
  `CREATE INDEX IF NOT EXISTS custom_oauth_grants_revoked_idx ON custom_oauth_grants (revoked_at, id)`,
  `CREATE TABLE IF NOT EXISTS custom_oauth_authorization_codes (
    id uuid PRIMARY KEY,
    grant_id uuid NOT NULL REFERENCES custom_oauth_grants(id) ON DELETE CASCADE,
    client_id text NOT NULL,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    code_hash text NOT NULL UNIQUE,
    redirect_uri text NOT NULL,
    resource text NOT NULL CHECK (resource = 'https://mcp.debugbundle.com/custom'),
    scopes text[] NOT NULL CHECK (array_length(scopes, 1) > 0),
    code_challenge text NOT NULL,
    code_challenge_method text NOT NULL CHECK (code_challenge_method = 'S256'),
    issued_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz
  )`,
  `CREATE INDEX IF NOT EXISTS custom_oauth_authorization_codes_expires_idx ON custom_oauth_authorization_codes (expires_at, id)`,
  `CREATE TABLE IF NOT EXISTS custom_oauth_access_tokens (
    id uuid PRIMARY KEY,
    grant_id uuid NOT NULL REFERENCES custom_oauth_grants(id) ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE,
    scopes text[] NOT NULL CHECK (array_length(scopes, 1) > 0),
    issued_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz
  )`,
  `CREATE INDEX IF NOT EXISTS custom_oauth_access_tokens_grant_idx ON custom_oauth_access_tokens (grant_id)`,
  `CREATE INDEX IF NOT EXISTS custom_oauth_access_tokens_expires_idx ON custom_oauth_access_tokens (expires_at, id)`,
  `CREATE TABLE IF NOT EXISTS custom_oauth_refresh_tokens (
    id uuid PRIMARY KEY,
    grant_id uuid NOT NULL REFERENCES custom_oauth_grants(id) ON DELETE CASCADE,
    family_id uuid NOT NULL,
    parent_token_id uuid REFERENCES custom_oauth_refresh_tokens(id) ON DELETE SET NULL,
    replacement_token_id uuid REFERENCES custom_oauth_refresh_tokens(id) ON DELETE SET NULL,
    token_hash text NOT NULL UNIQUE,
    scopes text[] NOT NULL CHECK (array_length(scopes, 1) > 0),
    issued_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    revoked_at timestamptz,
    revocation_reason text,
    reuse_detected_at timestamptz
  )`,
  `CREATE INDEX IF NOT EXISTS custom_oauth_refresh_tokens_family_idx ON custom_oauth_refresh_tokens (grant_id, family_id, issued_at DESC)`,
  `CREATE INDEX IF NOT EXISTS custom_oauth_refresh_tokens_expires_idx ON custom_oauth_refresh_tokens (expires_at, id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS custom_oauth_refresh_tokens_one_current_family_idx ON custom_oauth_refresh_tokens (family_id) WHERE used_at IS NULL AND revoked_at IS NULL`
] as const;

export const CUSTOM_MCP_OAUTH_MIGRATION = defineStorageSchemaMigration({
  id: "202612300001_add_custom_mcp_oauth",
  description:
    "Add isolated OAuth 2.1 clients, interactions, grants, codes, and sliding refresh/access tokens for custom hosted MCP connectors.",
  statements: [...CUSTOM_MCP_OAUTH_STATEMENTS]
});

export async function customMcpOAuthSchemaAvailable(db: Queryable): Promise<boolean> {
  const { rows } = await db.query<{ ready: boolean }>(
    `SELECT to_regclass('public.custom_oauth_clients') IS NOT NULL
      AND to_regclass('public.custom_oauth_interactions') IS NOT NULL
      AND to_regclass('public.custom_oauth_grants') IS NOT NULL
      AND to_regclass('public.custom_oauth_authorization_codes') IS NOT NULL
      AND to_regclass('public.custom_oauth_access_tokens') IS NOT NULL
      AND to_regclass('public.custom_oauth_refresh_tokens') IS NOT NULL
      AND to_regclass('public.custom_oauth_refresh_tokens_one_current_family_idx') IS NOT NULL AS ready`,
    []
  );
  return rows[0]?.ready === true;
}
