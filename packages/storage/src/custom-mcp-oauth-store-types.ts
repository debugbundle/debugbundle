import type { Queryable } from "./types.js";

export type CustomOAuthClientType = "dcr" | "manual";
export type CustomOAuthAuthMethod = "none" | "client_secret_post" | "client_secret_basic";

export interface CustomOAuthClientRecord {
  clientId: string;
  clientType: CustomOAuthClientType;
  ownerUserId: string | null;
  organizationId: string | null;
  clientName: string;
  redirectUris: string[];
  tokenEndpointAuthMethod: CustomOAuthAuthMethod;
  clientSecretHash: string | null;
  createdAt: string;
  revokedAt: string | null;
}

export interface CustomOAuthInteractionRecord {
  clientId: string;
  clientName: string;
  clientType: CustomOAuthClientType;
  clientOwnerUserId: string | null;
  clientOrganizationId: string | null;
  redirectUri: string;
  issuer: string;
  resource: string;
  scopes: string[];
  codeChallenge: string;
  state: string | null;
  expiresAt: string;
}

export interface CustomOAuthConnectionRecord {
  grantId: string;
  clientId: string;
  clientName: string;
  clientType: CustomOAuthClientType;
  organizationName: string;
  scopes: string[];
  projectIds: string[] | null;
  consentedAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface VerifiedCustomOAuthAccessToken {
  grantId: string;
  clientId: string;
  clientName: string;
  userId: string;
  organizationId: string;
  organizationRole?: "owner" | "admin" | "member";
  scopes: string[];
  projectIds: string[] | null;
  expiresAt: number;
}

export interface CustomOAuthTokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  scopes: string[];
}

export interface CustomMcpOAuthCleanupResult {
  interactions: number;
  authorizationCodes: number;
  accessTokens: number;
  refreshTokens: number;
  grants: number;
  staleDcrClients: number;
}

export interface CustomMcpOAuthStore {
  createDynamicClient(input: {
    clientName: string;
    redirectUris: string[];
    tokenEndpointAuthMethod?: CustomOAuthAuthMethod;
  }): Promise<{ client: CustomOAuthClientRecord; clientSecret: string | null }>;
  createManualClient(input: {
    ownerUserId: string;
    organizationId: string;
    clientName: string;
    redirectUri: string;
  }): Promise<{ client: CustomOAuthClientRecord; clientSecret: string }>;
  findClientById(clientId: string): Promise<CustomOAuthClientRecord | undefined>;
  listManualClientsForUser(input: {
    userId: string;
    organizationId: string;
  }): Promise<CustomOAuthClientRecord[]>;
  deleteManualClientForUser(input: {
    clientId: string;
    userId: string;
    organizationId: string;
  }): Promise<boolean>;
  createInteraction(input: {
    clientId: string;
    redirectUri: string;
    issuer?: string;
    resource?: string;
    scopes: string[];
    codeChallenge: string;
    state: string | null;
  }): Promise<{ interactionId: string; expiresAt: string }>;
  findInteraction(interactionId: string): Promise<CustomOAuthInteractionRecord | undefined>;
  consumeInteractionAndApprove(input: {
    interactionId: string;
    userId: string;
    organizationId: string;
    scopes: string[];
    projectIds: string[] | null;
  }): Promise<
    { code: string; redirectUri: string; issuer: string; state: string | null } | undefined
  >;
  consumeInteractionAndDeny(
    interactionId: string
  ): Promise<{ redirectUri: string; issuer: string; state: string | null } | undefined>;
  exchangeAuthorizationCode(input: {
    code: string;
    clientId: string;
    redirectUri: string;
    codeVerifier: string;
  }): Promise<CustomOAuthTokenPair | undefined>;
  refreshTokens(input: {
    refreshToken: string;
    clientId: string;
  }): Promise<CustomOAuthTokenPair | undefined>;
  verifyAccessToken(accessToken: string): Promise<VerifiedCustomOAuthAccessToken | undefined>;
  revokeToken(input: { token: string; clientId?: string }): Promise<boolean>;
  listConnectionsForUser(input: {
    userId: string;
    organizationId: string;
  }): Promise<CustomOAuthConnectionRecord[]>;
  revokeConnectionForUser(input: {
    grantId: string;
    userId: string;
    organizationId: string;
  }): Promise<boolean>;
  cleanupExpiredRecords(input: { limit: number }): Promise<CustomMcpOAuthCleanupResult>;
}

/**
 * Checks whether a Custom OAuth grant is currently active, non-revoked, belongs to an active
 * organization member, includes all required scopes, and optionally is unscoped across projects.
 */
export async function isCustomOAuthGrantActive(
  db: Queryable,
  input: {
    grantId: string;
    userId: string;
    organizationId: string;
    scopes: readonly string[];
    requireUnscopedProjects?: boolean;
  }
): Promise<boolean> {
  const result = await db.query<{ active: boolean }>(
    `
      SELECT EXISTS (
        SELECT 1
        FROM custom_oauth_grants g
        JOIN custom_oauth_clients cl ON cl.id = g.client_id
        JOIN organization_members om
          ON om.organization_id = g.organization_id AND om.user_id = g.user_id
        JOIN organizations o ON o.id = g.organization_id
        WHERE g.id = $1::uuid
          AND g.user_id = $2::uuid
          AND g.organization_id = $3::uuid
          AND g.revoked_at IS NULL
          AND g.expires_at > now()
          AND cl.revoked_at IS NULL
          AND om.suspended_at IS NULL
          AND o.suspended_at IS NULL
          AND g.scopes @> $4::text[]
          AND (NOT $5::boolean OR g.project_ids IS NULL)
      ) AS active
    `,
    [
      input.grantId,
      input.userId,
      input.organizationId,
      [...input.scopes],
      input.requireUnscopedProjects ?? false
    ]
  );
  return result.rows[0]?.active === true;
}

export async function cleanupExpiredCustomMcpOAuthRecords(
  db: Queryable,
  limitInput: number
): Promise<CustomMcpOAuthCleanupResult> {
  const limit = Math.max(1, Math.min(500, Math.trunc(limitInput)));
  const interactions = await db.query<{ deleted: number }>(
    `
      DELETE FROM custom_oauth_interactions target
      WHERE target.ctid IN (
        SELECT c.ctid FROM custom_oauth_interactions c
        WHERE c.expires_at < now() - interval '24 hours'
           OR c.consumed_at < now() - interval '24 hours'
        ORDER BY c.expires_at, c.id_hash
        LIMIT $1
      )
      RETURNING 1 AS deleted
    `,
    [limit]
  );
  const authorizationCodes = await db.query<{ deleted: number }>(
    `
      DELETE FROM custom_oauth_authorization_codes target
      WHERE target.ctid IN (
        SELECT c.ctid FROM custom_oauth_authorization_codes c
        WHERE c.expires_at < now() - interval '24 hours'
           OR c.consumed_at < now() - interval '24 hours'
        ORDER BY c.expires_at, c.id
        LIMIT $1
      )
      RETURNING 1 AS deleted
    `,
    [limit]
  );
  const accessTokens = await db.query<{ deleted: number }>(
    `
      DELETE FROM custom_oauth_access_tokens target
      WHERE target.ctid IN (
        SELECT c.ctid FROM custom_oauth_access_tokens c
        WHERE c.expires_at < now() - interval '24 hours'
           OR c.revoked_at < now() - interval '24 hours'
        ORDER BY c.expires_at, c.id
        LIMIT $1
      )
      RETURNING 1 AS deleted
    `,
    [limit]
  );
  const refreshTokens = await db.query<{ deleted: number }>(
    `
      DELETE FROM custom_oauth_refresh_tokens target
      WHERE target.ctid IN (
        SELECT c.ctid FROM custom_oauth_refresh_tokens c
        WHERE (c.used_at IS NOT NULL OR c.revoked_at IS NOT NULL)
          AND COALESCE(c.revoked_at, c.used_at, c.expires_at) < now() - interval '30 days'
        ORDER BY c.expires_at, c.id
        LIMIT $1
      )
      RETURNING 1 AS deleted
    `,
    [limit]
  );
  const grants = await db.query<{ deleted: number }>(
    `
      DELETE FROM custom_oauth_grants target
      WHERE target.ctid IN (
        SELECT c.ctid FROM custom_oauth_grants c
        WHERE c.revoked_at < now() - interval '90 days'
           OR c.expires_at < now() - interval '90 days'
        ORDER BY c.expires_at, c.id
        LIMIT $1
      )
      RETURNING 1 AS deleted
    `,
    [limit]
  );
  const staleDcrClients = await db.query<{ deleted: number }>(
    `
      DELETE FROM custom_oauth_clients target
      WHERE target.ctid IN (
        SELECT c.ctid FROM custom_oauth_clients c
        WHERE c.client_type = 'dcr'
          AND c.created_at < now() - interval '90 days'
          AND NOT EXISTS (
            SELECT 1 FROM custom_oauth_grants g WHERE g.client_id = c.id
          )
        ORDER BY c.created_at, c.id
        LIMIT $1
      )
      RETURNING 1 AS deleted
    `,
    [limit]
  );
  return {
    interactions: interactions.rows.length,
    authorizationCodes: authorizationCodes.rows.length,
    accessTokens: accessTokens.rows.length,
    refreshTokens: refreshTokens.rows.length,
    grants: grants.rows.length,
    staleDcrClients: staleDcrClients.rows.length
  };
}
