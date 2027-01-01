import { randomUUID } from "node:crypto";

import {
  CUSTOM_MCP_ISSUER,
  CUSTOM_MCP_RESOURCE,
  CUSTOM_MCP_SCOPES,
  CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX,
  CUSTOM_OAUTH_ACCESS_TOKEN_TTL_SECONDS,
  CUSTOM_OAUTH_CLIENT_ID_PREFIX,
  CUSTOM_OAUTH_CLIENT_SECRET_PREFIX,
  CUSTOM_OAUTH_CODE_PREFIX,
  CUSTOM_OAUTH_CODE_TTL_SECONDS,
  CUSTOM_OAUTH_INTERACTION_PREFIX,
  CUSTOM_OAUTH_INTERACTION_TTL_SECONDS,
  CUSTOM_OAUTH_MAX_MANUAL_CLIENTS_PER_USER,
  CUSTOM_OAUTH_REFRESH_ROTATION_THRESHOLD_PERCENT,
  CUSTOM_OAUTH_REFRESH_TOKEN_PREFIX,
  CUSTOM_OAUTH_REFRESH_TOKEN_TTL_SECONDS,
  generateCustomOAuthToken,
  hashCustomOAuthSecret,
  verifyPkceS256
} from "../../auth/src/custom-mcp-oauth.js";
import {
  cleanupExpiredCustomMcpOAuthRecords,
  type CustomMcpOAuthStore,
  type CustomOAuthAuthMethod,
  type CustomOAuthClientRecord,
  type CustomOAuthClientType
} from "./custom-mcp-oauth-store-types.js";
import type { Queryable } from "./types.js";

export {
  cleanupExpiredCustomMcpOAuthRecords,
  isCustomOAuthGrantActive,
  type CustomMcpOAuthCleanupResult,
  type CustomMcpOAuthStore,
  type CustomOAuthAuthMethod,
  type CustomOAuthClientRecord,
  type CustomOAuthClientType,
  type CustomOAuthConnectionRecord,
  type CustomOAuthInteractionRecord,
  type CustomOAuthTokenPair,
  type VerifiedCustomOAuthAccessToken
} from "./custom-mcp-oauth-store-types.js";

const ALLOWED_SCOPE_SET = new Set<string>(CUSTOM_MCP_SCOPES);

function normalizeScopes(scopes: readonly string[]): string[] {
  const unique = [...new Set(scopes)].filter((scope) => ALLOWED_SCOPE_SET.has(scope)).sort();
  if (unique.length === 0 || unique.length !== scopes.length) {
    throw new Error("custom_oauth_scopes_invalid");
  }
  return unique;
}

function withTransaction<Result>(
  db: Queryable,
  callback: (tx: Queryable) => Promise<Result>
): Promise<Result> {
  return db.transaction === undefined ? callback(db) : db.transaction(callback);
}

interface ClientRow extends Record<string, unknown> {
  id: string;
  client_type: CustomOAuthClientType;
  owner_user_id: string | null;
  organization_id: string | null;
  client_name: string;
  redirect_uris: string[];
  token_endpoint_auth_method: CustomOAuthAuthMethod;
  client_secret_hash: string | null;
  created_at: string;
  revoked_at: string | null;
}

interface InteractionRow extends Record<string, unknown> {
  client_id: string;
  client_name: string;
  client_type: CustomOAuthClientType;
  client_owner_user_id: string | null;
  client_organization_id: string | null;
  redirect_uri: string;
  issuer: string;
  resource: string;
  scopes: string[];
  code_challenge: string;
  state: string | null;
  expires_at: string;
}

function mapClientRow(row: ClientRow): CustomOAuthClientRecord {
  return {
    clientId: row.id,
    clientType: row.client_type,
    ownerUserId: row.owner_user_id,
    organizationId: row.organization_id,
    clientName: row.client_name,
    redirectUris: Array.isArray(row.redirect_uris) ? row.redirect_uris : [],
    tokenEndpointAuthMethod: row.token_endpoint_auth_method,
    clientSecretHash: row.client_secret_hash,
    createdAt: row.created_at,
    revokedAt: row.revoked_at
  };
}

export function createPostgresCustomMcpOAuthStore(db: Queryable): CustomMcpOAuthStore {
  return {
    async createDynamicClient(input) {
      const clientId = generateCustomOAuthToken(CUSTOM_OAUTH_CLIENT_ID_PREFIX, 16);
      const authMethod: CustomOAuthAuthMethod = input.tokenEndpointAuthMethod ?? "none";
      const clientSecret =
        authMethod === "none"
          ? null
          : generateCustomOAuthToken(CUSTOM_OAUTH_CLIENT_SECRET_PREFIX, 32);
      const clientSecretHash = clientSecret === null ? null : hashCustomOAuthSecret(clientSecret);
      const result = await db.query<ClientRow>(
        `
          INSERT INTO custom_oauth_clients (
            id, client_type, owner_user_id, organization_id, client_name,
            redirect_uris, token_endpoint_auth_method, client_secret_hash
          )
          VALUES ($1, 'dcr', NULL, NULL, $2, $3::text[], $4, $5)
          RETURNING id, client_type, owner_user_id::text, organization_id::text,
            client_name, redirect_uris, token_endpoint_auth_method, client_secret_hash,
            created_at::text, revoked_at::text
        `,
        [clientId, input.clientName, input.redirectUris, authMethod, clientSecretHash]
      );
      return { client: mapClientRow(result.rows[0]!), clientSecret };
    },

    async createManualClient(input) {
      const clientId = generateCustomOAuthToken(CUSTOM_OAUTH_CLIENT_ID_PREFIX, 16);
      const clientSecret = generateCustomOAuthToken(CUSTOM_OAUTH_CLIENT_SECRET_PREFIX, 32);
      const clientSecretHash = hashCustomOAuthSecret(clientSecret);
      const client = await withTransaction(db, async (tx) => {
        const count = await tx.query<{ count: string }>(
          `
            SELECT COUNT(*)::text AS count
            FROM custom_oauth_clients
            WHERE client_type = 'manual'
              AND owner_user_id = $1::uuid
              AND organization_id = $2::uuid
              AND revoked_at IS NULL
          `,
          [input.ownerUserId, input.organizationId]
        );
        if (Number(count.rows[0]?.count ?? 0) >= CUSTOM_OAUTH_MAX_MANUAL_CLIENTS_PER_USER) {
          throw new Error("custom_oauth_client_limit_reached");
        }
        const inserted = await tx.query<ClientRow>(
          `
            INSERT INTO custom_oauth_clients (
              id, client_type, owner_user_id, organization_id, client_name,
              redirect_uris, token_endpoint_auth_method, client_secret_hash
            )
            VALUES ($1, 'manual', $2::uuid, $3::uuid, $4, $5::text[], 'client_secret_post', $6)
            RETURNING id, client_type, owner_user_id::text, organization_id::text,
              client_name, redirect_uris, token_endpoint_auth_method, client_secret_hash,
              created_at::text, revoked_at::text
          `,
          [
            clientId,
            input.ownerUserId,
            input.organizationId,
            input.clientName,
            [input.redirectUri],
            clientSecretHash
          ]
        );
        return mapClientRow(inserted.rows[0]!);
      });
      return { client, clientSecret };
    },

    async findClientById(clientId) {
      const result = await db.query<ClientRow>(
        `
          SELECT id, client_type, owner_user_id::text, organization_id::text,
            client_name, redirect_uris, token_endpoint_auth_method, client_secret_hash,
            created_at::text, revoked_at::text
          FROM custom_oauth_clients
          WHERE id = $1 AND revoked_at IS NULL
          LIMIT 1
        `,
        [clientId]
      );
      return result.rows[0] === undefined ? undefined : mapClientRow(result.rows[0]);
    },

    async listManualClientsForUser(input) {
      const result = await db.query<ClientRow>(
        `
          SELECT id, client_type, owner_user_id::text, organization_id::text,
            client_name, redirect_uris, token_endpoint_auth_method, client_secret_hash,
            created_at::text, revoked_at::text
          FROM custom_oauth_clients
          WHERE client_type = 'manual'
            AND owner_user_id = $1::uuid
            AND organization_id = $2::uuid
            AND revoked_at IS NULL
          ORDER BY created_at DESC, id DESC
          LIMIT 50
        `,
        [input.userId, input.organizationId]
      );
      return result.rows.map(mapClientRow);
    },

    async deleteManualClientForUser(input) {
      return withTransaction(db, async (tx) => {
        const revoked = await tx.query<{ id: string }>(
          `
            UPDATE custom_oauth_clients
            SET revoked_at = now()
            WHERE id = $1
              AND client_type = 'manual'
              AND owner_user_id = $2::uuid
              AND organization_id = $3::uuid
              AND revoked_at IS NULL
            RETURNING id
          `,
          [input.clientId, input.userId, input.organizationId]
        );
        if (revoked.rows.length !== 1) {
          return false;
        }
        await tx.query(
          `
            WITH revoked_grants AS (
              UPDATE custom_oauth_grants
              SET revoked_at = COALESCE(revoked_at, now()),
                  revocation_reason = COALESCE(revocation_reason, 'client_deleted'),
                  updated_at = now()
              WHERE client_id = $1
              RETURNING id
            ), revoked_access AS (
              UPDATE custom_oauth_access_tokens
              SET revoked_at = COALESCE(revoked_at, now())
              WHERE grant_id IN (SELECT id FROM revoked_grants)
              RETURNING id
            )
            UPDATE custom_oauth_refresh_tokens
            SET revoked_at = COALESCE(revoked_at, now()),
                revocation_reason = COALESCE(revocation_reason, 'client_deleted')
            WHERE grant_id IN (SELECT id FROM revoked_grants)
          `,
          [input.clientId]
        );
        return true;
      });
    },

    async createInteraction(input) {
      const scopes = normalizeScopes(input.scopes);
      const interactionId = generateCustomOAuthToken(CUSTOM_OAUTH_INTERACTION_PREFIX, 24);
      const expiresAt = new Date(
        Date.now() + CUSTOM_OAUTH_INTERACTION_TTL_SECONDS * 1_000
      ).toISOString();
      await db.query(
        `
          INSERT INTO custom_oauth_interactions (
            id_hash, client_id, redirect_uri, issuer, resource, scopes, code_challenge, state, expires_at
          )
          VALUES ($1, $2, $3, $4, $5, $6::text[], $7, $8, $9::timestamptz)
        `,
        [
          hashCustomOAuthSecret(interactionId),
          input.clientId,
          input.redirectUri,
          input.issuer ?? CUSTOM_MCP_ISSUER,
          input.resource ?? CUSTOM_MCP_RESOURCE,
          scopes,
          input.codeChallenge,
          input.state,
          expiresAt
        ]
      );
      return { interactionId, expiresAt };
    },

    async findInteraction(interactionId) {
      const result = await db.query<InteractionRow>(
        `
          SELECT
            i.client_id,
            c.client_name,
            c.client_type,
            c.owner_user_id::text AS client_owner_user_id,
            c.organization_id::text AS client_organization_id,
            i.redirect_uri,
            i.issuer,
            i.resource,
            i.scopes,
            i.code_challenge,
            i.state,
            i.expires_at::text AS expires_at
          FROM custom_oauth_interactions i
          JOIN custom_oauth_clients c ON c.id = i.client_id
          WHERE i.id_hash = $1
            AND i.consumed_at IS NULL
            AND i.expires_at > now()
            AND c.revoked_at IS NULL
          LIMIT 1
        `,
        [hashCustomOAuthSecret(interactionId)]
      );
      const row = result.rows[0];
      if (row === undefined) {
        return undefined;
      }
      return {
        clientId: row.client_id,
        clientName: row.client_name,
        clientType: row.client_type,
        clientOwnerUserId: row.client_owner_user_id,
        clientOrganizationId: row.client_organization_id,
        redirectUri: row.redirect_uri,
        issuer: row.issuer,
        resource: row.resource,
        scopes: Array.isArray(row.scopes) ? row.scopes : [],
        codeChallenge: row.code_challenge,
        state: row.state,
        expiresAt: row.expires_at
      };
    },

    async consumeInteractionAndApprove(input) {
      const scopes = normalizeScopes(input.scopes);
      const code = generateCustomOAuthToken(CUSTOM_OAUTH_CODE_PREFIX, 32);
      const grantId = randomUUID();
      const codeId = randomUUID();
      return withTransaction(db, async (tx) => {
        const consumed = await tx.query<{
          client_id: string;
          redirect_uri: string;
          issuer: string;
          resource: string;
          code_challenge: string;
          state: string | null;
        }>(
          `
            UPDATE custom_oauth_interactions i
            SET consumed_at = now()
            FROM custom_oauth_clients c
            WHERE i.id_hash = $1
              AND i.client_id = c.id
              AND i.consumed_at IS NULL
              AND i.expires_at > now()
              AND c.revoked_at IS NULL
              AND (
                c.client_type = 'dcr'
                OR (c.owner_user_id = $2::uuid AND c.organization_id = $3::uuid)
              )
            RETURNING i.client_id, i.redirect_uri, i.issuer, i.resource, i.code_challenge, i.state
          `,
          [hashCustomOAuthSecret(input.interactionId), input.userId, input.organizationId]
        );
        const interaction = consumed.rows[0];
        if (interaction === undefined) {
          return undefined;
        }
        await tx.query(
          `
            INSERT INTO custom_oauth_grants (
              id, client_id, user_id, organization_id, resource, scopes, project_ids,
              consented_at, expires_at
            )
            VALUES (
              $1::uuid, $2, $3::uuid, $4::uuid, $5, $6::text[], $7::uuid[],
              now(), now() + make_interval(secs => $8)
            )
          `,
          [
            grantId,
            interaction.client_id,
            input.userId,
            input.organizationId,
            interaction.resource,
            scopes,
            input.projectIds,
            CUSTOM_OAUTH_REFRESH_TOKEN_TTL_SECONDS
          ]
        );
        await tx.query(
          `
            INSERT INTO custom_oauth_authorization_codes (
              id, grant_id, client_id, user_id, organization_id, code_hash,
              redirect_uri, resource, scopes, code_challenge, code_challenge_method, expires_at
            )
            VALUES (
              $1::uuid, $2::uuid, $3, $4::uuid, $5::uuid, $6,
              $7, $8, $9::text[], $10, 'S256', now() + make_interval(secs => $11)
            )
          `,
          [
            codeId,
            grantId,
            interaction.client_id,
            input.userId,
            input.organizationId,
            hashCustomOAuthSecret(code),
            interaction.redirect_uri,
            interaction.resource,
            scopes,
            interaction.code_challenge,
            CUSTOM_OAUTH_CODE_TTL_SECONDS
          ]
        );
        return {
          code,
          redirectUri: interaction.redirect_uri,
          issuer: interaction.issuer,
          state: interaction.state
        };
      });
    },

    async consumeInteractionAndDeny(interactionId) {
      const result = await db.query<{
        redirect_uri: string;
        issuer: string;
        state: string | null;
      }>(
        `
          UPDATE custom_oauth_interactions
          SET consumed_at = now()
          WHERE id_hash = $1 AND consumed_at IS NULL AND expires_at > now()
          RETURNING redirect_uri, issuer, state
        `,
        [hashCustomOAuthSecret(interactionId)]
      );
      const row = result.rows[0];
      return row === undefined
        ? undefined
        : { redirectUri: row.redirect_uri, issuer: row.issuer, state: row.state };
    },

    async exchangeAuthorizationCode(input) {
      const codeHash = hashCustomOAuthSecret(input.code);
      return withTransaction(db, async (tx) => {
        const consumed = await tx.query<{
          grant_id: string;
          client_id: string;
          redirect_uri: string;
          scopes: string[];
          code_challenge: string;
        }>(
          `
            UPDATE custom_oauth_authorization_codes c
            SET consumed_at = now()
            FROM custom_oauth_grants g
            JOIN organization_members om
              ON om.organization_id = g.organization_id AND om.user_id = g.user_id
            JOIN organizations o ON o.id = g.organization_id
            JOIN custom_oauth_clients cl ON cl.id = g.client_id
            WHERE c.code_hash = $1
              AND c.grant_id = g.id
              AND c.consumed_at IS NULL
              AND c.expires_at > now()
              AND c.client_id = $2
              AND c.redirect_uri = $3
              AND g.revoked_at IS NULL
              AND g.expires_at > now()
              AND cl.revoked_at IS NULL
              AND om.suspended_at IS NULL
              AND o.suspended_at IS NULL
            RETURNING c.grant_id::text, c.client_id, c.redirect_uri, c.scopes, c.code_challenge
          `,
          [codeHash, input.clientId, input.redirectUri]
        );
        const row = consumed.rows[0];
        if (row === undefined || !verifyPkceS256(input.codeVerifier, row.code_challenge)) {
          return undefined;
        }
        const accessToken = generateCustomOAuthToken(CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX, 32);
        const refreshToken = generateCustomOAuthToken(CUSTOM_OAUTH_REFRESH_TOKEN_PREFIX, 32);
        const familyId = randomUUID();
        await tx.query(
          `
            INSERT INTO custom_oauth_access_tokens (id, grant_id, token_hash, scopes, expires_at)
            VALUES ($1::uuid, $2::uuid, $3, $4::text[], now() + make_interval(secs => $5))
          `,
          [
            randomUUID(),
            row.grant_id,
            hashCustomOAuthSecret(accessToken),
            row.scopes,
            CUSTOM_OAUTH_ACCESS_TOKEN_TTL_SECONDS
          ]
        );
        await tx.query(
          `
            INSERT INTO custom_oauth_refresh_tokens (
              id, grant_id, family_id, token_hash, scopes, expires_at
            )
            VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::text[], now() + make_interval(secs => $6))
          `,
          [
            randomUUID(),
            row.grant_id,
            familyId,
            hashCustomOAuthSecret(refreshToken),
            row.scopes,
            CUSTOM_OAUTH_REFRESH_TOKEN_TTL_SECONDS
          ]
        );
        return {
          accessToken,
          refreshToken,
          expiresIn: CUSTOM_OAUTH_ACCESS_TOKEN_TTL_SECONDS,
          scopes: row.scopes
        };
      });
    },

    async refreshTokens(input) {
      const tokenHash = hashCustomOAuthSecret(input.refreshToken);
      return withTransaction(db, async (tx) => {
        // Lock the backing grant first to match revocation lock order (grants -> refresh -> access).
        const lookedUp = await tx.query<{
          token_id: string;
          grant_id: string;
          family_id: string;
          scopes: string[];
          issued_at_epoch: number;
          expires_at_epoch: number;
          used_at: string | null;
          token_revoked_at: string | null;
          grant_revoked_at: string | null;
          grant_expired: boolean;
          token_expired: boolean;
          client_active: boolean;
          member_active: boolean;
        }>(
          `
            SELECT
              rt.id::text AS token_id,
              rt.grant_id::text AS grant_id,
              rt.family_id::text AS family_id,
              rt.scopes,
              EXTRACT(EPOCH FROM rt.issued_at)::double precision AS issued_at_epoch,
              EXTRACT(EPOCH FROM rt.expires_at)::double precision AS expires_at_epoch,
              rt.used_at::text AS used_at,
              rt.revoked_at::text AS token_revoked_at,
              g.revoked_at::text AS grant_revoked_at,
              (g.expires_at <= now()) AS grant_expired,
              (rt.expires_at <= now()) AS token_expired,
              (cl.revoked_at IS NULL AND g.client_id = $2) AS client_active,
              (om.user_id IS NOT NULL AND om.suspended_at IS NULL AND o.suspended_at IS NULL) AS member_active
            FROM custom_oauth_refresh_tokens rt
            JOIN custom_oauth_grants g ON g.id = rt.grant_id
            JOIN custom_oauth_clients cl ON cl.id = g.client_id
            LEFT JOIN organization_members om
              ON om.organization_id = g.organization_id AND om.user_id = g.user_id
            LEFT JOIN organizations o ON o.id = g.organization_id
            WHERE rt.token_hash = $1
            LIMIT 1
            FOR UPDATE OF g, rt
          `,
          [tokenHash, input.clientId]
        );
        const row = lookedUp.rows[0];
        if (row === undefined || !row.client_active) {
          return undefined;
        }
        // Replay of a rotated refresh token immediately revokes the family, grant, and access tokens.
        if (row.used_at !== null) {
          await tx.query(
            `UPDATE custom_oauth_refresh_tokens SET reuse_detected_at = COALESCE(reuse_detected_at, now()) WHERE id = $1::uuid`,
            [row.token_id]
          );
          await tx.query(
            `UPDATE custom_oauth_grants SET revoked_at = COALESCE(revoked_at, now()), revocation_reason = COALESCE(revocation_reason, 'refresh_reuse'), updated_at = now() WHERE id = $1::uuid`,
            [row.grant_id]
          );
          await tx.query(
            `UPDATE custom_oauth_refresh_tokens SET revoked_at = COALESCE(revoked_at, now()), revocation_reason = COALESCE(revocation_reason, 'refresh_reuse') WHERE grant_id = $1::uuid`,
            [row.grant_id]
          );
          await tx.query(
            `UPDATE custom_oauth_access_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE grant_id = $1::uuid`,
            [row.grant_id]
          );
          return undefined;
        }
        if (
          row.token_revoked_at !== null ||
          row.grant_revoked_at !== null ||
          row.grant_expired ||
          row.token_expired ||
          !row.member_active
        ) {
          return undefined;
        }

        const nowSeconds = Date.now() / 1_000;
        const totalSeconds = Math.max(1, row.expires_at_epoch - row.issued_at_epoch);
        const pctElapsed = Math.floor((100 * (nowSeconds - row.issued_at_epoch)) / totalSeconds);
        let nextRefreshToken = input.refreshToken;
        if (pctElapsed >= CUSTOM_OAUTH_REFRESH_ROTATION_THRESHOLD_PERCENT) {
          const replacementId = randomUUID();
          nextRefreshToken = generateCustomOAuthToken(CUSTOM_OAUTH_REFRESH_TOKEN_PREFIX, 32);
          await tx.query(
            `UPDATE custom_oauth_refresh_tokens SET used_at = now() WHERE id = $1::uuid AND used_at IS NULL`,
            [row.token_id]
          );
          await tx.query(
            `
              INSERT INTO custom_oauth_refresh_tokens (
                id, grant_id, family_id, parent_token_id, token_hash, scopes, expires_at
              )
              VALUES (
                $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6::text[],
                now() + make_interval(secs => $7)
              )
            `,
            [
              replacementId,
              row.grant_id,
              row.family_id,
              row.token_id,
              hashCustomOAuthSecret(nextRefreshToken),
              row.scopes,
              CUSTOM_OAUTH_REFRESH_TOKEN_TTL_SECONDS
            ]
          );
          await tx.query(
            `UPDATE custom_oauth_refresh_tokens SET replacement_token_id = $2::uuid WHERE id = $1::uuid`,
            [row.token_id, replacementId]
          );
          await tx.query(
            `
              UPDATE custom_oauth_grants
              SET expires_at = GREATEST(expires_at, now() + make_interval(secs => $2)),
                  updated_at = now()
              WHERE id = $1::uuid AND revoked_at IS NULL AND expires_at > now()
            `,
            [row.grant_id, CUSTOM_OAUTH_REFRESH_TOKEN_TTL_SECONDS]
          );
        }

        const accessToken = generateCustomOAuthToken(CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX, 32);
        await tx.query(
          `
            INSERT INTO custom_oauth_access_tokens (id, grant_id, token_hash, scopes, expires_at)
            VALUES ($1::uuid, $2::uuid, $3, $4::text[], now() + make_interval(secs => $5))
          `,
          [
            randomUUID(),
            row.grant_id,
            hashCustomOAuthSecret(accessToken),
            row.scopes,
            CUSTOM_OAUTH_ACCESS_TOKEN_TTL_SECONDS
          ]
        );
        return {
          accessToken,
          refreshToken: nextRefreshToken,
          expiresIn: CUSTOM_OAUTH_ACCESS_TOKEN_TTL_SECONDS,
          scopes: row.scopes
        };
      });
    },

    async verifyAccessToken(accessToken) {
      if (!accessToken.startsWith(CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX)) {
        return undefined;
      }
      const result = await db.query<{
        grant_id: string;
        client_id: string;
        client_name: string;
        user_id: string;
        organization_id: string;
        organization_role: "owner" | "admin" | "member";
        scopes: string[];
        project_ids: string[] | null;
        expires_at_epoch: number;
      }>(
        `
          SELECT
            g.id::text AS grant_id,
            g.client_id,
            cl.client_name,
            g.user_id::text AS user_id,
            g.organization_id::text AS organization_id,
            om.role AS organization_role,
            at.scopes,
            g.project_ids::text[] AS project_ids,
            EXTRACT(EPOCH FROM at.expires_at)::integer AS expires_at_epoch
          FROM custom_oauth_access_tokens at
          JOIN custom_oauth_grants g ON g.id = at.grant_id
          JOIN custom_oauth_clients cl ON cl.id = g.client_id
          JOIN organization_members om
            ON om.organization_id = g.organization_id AND om.user_id = g.user_id
          JOIN organizations o ON o.id = g.organization_id
          WHERE at.token_hash = $1
            AND at.revoked_at IS NULL
            AND at.expires_at > now()
            AND g.revoked_at IS NULL
            AND g.expires_at > now()
            AND cl.revoked_at IS NULL
            AND om.suspended_at IS NULL
            AND o.suspended_at IS NULL
          LIMIT 1
        `,
        [hashCustomOAuthSecret(accessToken)]
      );
      const row = result.rows[0];
      if (row === undefined) {
        return undefined;
      }
      return {
        grantId: row.grant_id,
        clientId: row.client_id,
        clientName: row.client_name,
        userId: row.user_id,
        organizationId: row.organization_id,
        organizationRole: row.organization_role,
        scopes: row.scopes,
        projectIds: row.project_ids,
        expiresAt: row.expires_at_epoch
      };
    },

    async revokeToken(input) {
      const tokenHash = hashCustomOAuthSecret(input.token);
      return withTransaction(db, async (tx) => {
        const grantLookup = await tx.query<{ grant_id: string }>(
          `
            SELECT g.id::text AS grant_id
            FROM custom_oauth_grants g
            WHERE ($2::text IS NULL OR g.client_id = $2)
              AND (
                EXISTS (
                  SELECT 1 FROM custom_oauth_refresh_tokens rt
                  WHERE rt.grant_id = g.id AND rt.token_hash = $1
                )
                OR EXISTS (
                  SELECT 1 FROM custom_oauth_access_tokens at
                  WHERE at.grant_id = g.id AND at.token_hash = $1
                )
              )
            LIMIT 1
          `,
          [tokenHash, input.clientId ?? null]
        );
        const grantId = grantLookup.rows[0]?.grant_id;
        if (grantId === undefined) {
          return false;
        }
        await tx.query(
          `
            WITH revoked_grant AS (
              UPDATE custom_oauth_grants
              SET revoked_at = COALESCE(revoked_at, now()),
                  revocation_reason = COALESCE(revocation_reason, 'token_revoked'),
                  updated_at = now()
              WHERE id = $1::uuid
              RETURNING id
            ), revoked_access AS (
              UPDATE custom_oauth_access_tokens
              SET revoked_at = COALESCE(revoked_at, now())
              WHERE grant_id IN (SELECT id FROM revoked_grant)
              RETURNING id
            )
            UPDATE custom_oauth_refresh_tokens
            SET revoked_at = COALESCE(revoked_at, now()),
                revocation_reason = COALESCE(revocation_reason, 'token_revoked')
            WHERE grant_id IN (SELECT id FROM revoked_grant)
          `,
          [grantId]
        );
        return true;
      });
    },

    async listConnectionsForUser(input) {
      const result = await db.query<{
        grant_id: string;
        client_id: string;
        client_name: string;
        client_type: CustomOAuthClientType;
        organization_name: string;
        scopes: string[];
        project_ids: string[] | null;
        consented_at: string;
        expires_at: string;
        revoked_at: string | null;
      }>(
        `
          SELECT
            g.id::text AS grant_id,
            g.client_id,
            cl.client_name,
            cl.client_type,
            o.name AS organization_name,
            g.scopes,
            g.project_ids::text[] AS project_ids,
            g.consented_at::text AS consented_at,
            g.expires_at::text AS expires_at,
            g.revoked_at::text AS revoked_at
          FROM custom_oauth_grants g
          JOIN custom_oauth_clients cl ON cl.id = g.client_id
          JOIN organizations o ON o.id = g.organization_id
          WHERE g.user_id = $1::uuid
            AND g.organization_id = $2::uuid
          ORDER BY g.consented_at DESC, g.id DESC
          LIMIT 100
        `,
        [input.userId, input.organizationId]
      );
      return result.rows.map((row) => ({
        grantId: row.grant_id,
        clientId: row.client_id,
        clientName: row.client_name,
        clientType: row.client_type,
        organizationName: row.organization_name,
        scopes: row.scopes,
        projectIds: row.project_ids,
        consentedAt: row.consented_at,
        expiresAt: row.expires_at,
        revokedAt: row.revoked_at
      }));
    },

    async revokeConnectionForUser(input) {
      const result = await db.query<{ revoked: boolean }>(
        `
          WITH revoked_grant AS (
            UPDATE custom_oauth_grants
            SET revoked_at = COALESCE(revoked_at, now()),
                revocation_reason = COALESCE(revocation_reason, 'user_revoked'),
                updated_at = now()
            WHERE id = $1::uuid
              AND user_id = $2::uuid
              AND organization_id = $3::uuid
            RETURNING id
          ), revoked_access AS (
            UPDATE custom_oauth_access_tokens
            SET revoked_at = COALESCE(revoked_at, now())
            WHERE grant_id IN (SELECT id FROM revoked_grant)
            RETURNING id
          ), revoked_refresh AS (
            UPDATE custom_oauth_refresh_tokens
            SET revoked_at = COALESCE(revoked_at, now()),
                revocation_reason = COALESCE(revocation_reason, 'user_revoked')
            WHERE grant_id IN (SELECT id FROM revoked_grant)
            RETURNING id
          )
          SELECT EXISTS (SELECT 1 FROM revoked_grant) AS revoked
        `,
        [input.grantId, input.userId, input.organizationId]
      );
      return result.rows[0]?.revoked === true;
    },

    async cleanupExpiredRecords(input) {
      return cleanupExpiredCustomMcpOAuthRecords(db, input.limit);
    }
  };
}
