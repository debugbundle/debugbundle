import { createHash, randomUUID } from "node:crypto";

import Fastify, { type FastifyInstance } from "fastify";
import { exportJWK, generateKeyPair } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CUSTOM_MCP_ISSUER,
  CUSTOM_MCP_RESOURCE,
  CUSTOM_MCP_SCOPES,
  CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX,
  CUSTOM_OAUTH_CLIENT_ID_PREFIX,
  CUSTOM_OAUTH_CLIENT_SECRET_PREFIX,
  CUSTOM_OAUTH_CODE_PREFIX,
  CUSTOM_OAUTH_INTERACTION_PREFIX,
  CUSTOM_OAUTH_REFRESH_TOKEN_PREFIX,
  OPENAI_MCP_ISSUER,
  SESSION_COOKIE_NAME,
  UNIFIED_MCP_ENDPOINT,
  buildCsrfToken,
  createOpenAiOidcProvider,
  generateCustomOAuthToken,
  hashCustomOAuthSecret,
  verifyPkceS256
} from "../../../packages/auth/src/index.js";
import type {
  CustomMcpOAuthStore,
  CustomOAuthClientRecord,
  CustomOAuthInteractionRecord
} from "../../../packages/storage/src/index.js";
import { registerCustomOAuthHttpRoutes } from "../../../apps/api/src/custom-oauth-http.js";
import { registerOpenAiOAuthHttpRoutes } from "../../../apps/api/src/openai-oauth-http.js";
import { registerCustomMcpManagementRoutes } from "../../../apps/api/src/routes/custom-mcp-management.js";
import type { ApiDependencies } from "../../../apps/api/src/api-types.js";

const apps: FastifyInstance[] = [];
const OAUTH_HEADERS = {
  host: "api.debugbundle.com",
  "x-forwarded-host": "api.debugbundle.com",
  "x-forwarded-proto": "https",
  "x-debugbundle-surface": "custom-oauth"
};
const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "99999999-9999-4999-8999-999999999999";
const ORG_ID = "22222222-2222-4222-8222-222222222222";
const PROJECT_A = "33333333-3333-4333-8333-333333333333";
const PROJECT_B = "44444444-4444-4444-8444-444444444444";
const SESSION_TOKEN = "dbundle_sess_custom_oauth_test";

function createInMemoryCustomOAuthStore(): CustomMcpOAuthStore {
  const clients = new Map<string, CustomOAuthClientRecord>();
  const interactions = new Map<string, CustomOAuthInteractionRecord & { consumed: boolean }>();
  const codes = new Map<
    string,
    {
      grantId: string;
      clientId: string;
      redirectUri: string;
      scopes: string[];
      codeChallenge: string;
      consumed: boolean;
    }
  >();
  const grants = new Map<
    string,
    {
      grantId: string;
      clientId: string;
      userId: string;
      organizationId: string;
      scopes: string[];
      projectIds: string[] | null;
      consentedAt: string;
      expiresAt: string;
      revokedAt: string | null;
    }
  >();
  const accessTokens = new Map<string, { grantId: string; scopes: string[]; revoked: boolean }>();
  const refreshTokens = new Map<string, { grantId: string; scopes: string[]; revoked: boolean }>();

  return {
    async createDynamicClient(input) {
      const authMethod = input.tokenEndpointAuthMethod ?? "none";
      const clientSecret =
        authMethod === "none"
          ? null
          : generateCustomOAuthToken(CUSTOM_OAUTH_CLIENT_SECRET_PREFIX, 32);
      const client: CustomOAuthClientRecord = {
        clientId: generateCustomOAuthToken(CUSTOM_OAUTH_CLIENT_ID_PREFIX, 16),
        clientType: "dcr",
        ownerUserId: null,
        organizationId: null,
        clientName: input.clientName,
        redirectUris: input.redirectUris,
        tokenEndpointAuthMethod: authMethod,
        clientSecretHash: clientSecret === null ? null : hashCustomOAuthSecret(clientSecret),
        createdAt: new Date().toISOString(),
        revokedAt: null
      };
      clients.set(client.clientId, client);
      return { client, clientSecret };
    },
    async createManualClient(input) {
      const clientSecret = generateCustomOAuthToken(CUSTOM_OAUTH_CLIENT_SECRET_PREFIX, 32);
      const client: CustomOAuthClientRecord = {
        clientId: generateCustomOAuthToken(CUSTOM_OAUTH_CLIENT_ID_PREFIX, 16),
        clientType: "manual",
        ownerUserId: input.ownerUserId,
        organizationId: input.organizationId,
        clientName: input.clientName,
        redirectUris: [input.redirectUri],
        tokenEndpointAuthMethod: "client_secret_post",
        clientSecretHash: hashCustomOAuthSecret(clientSecret),
        createdAt: new Date().toISOString(),
        revokedAt: null
      };
      clients.set(client.clientId, client);
      return { client, clientSecret };
    },
    async findClientById(clientId) {
      const client = clients.get(clientId);
      return client && client.revokedAt === null ? client : undefined;
    },
    async listManualClientsForUser(input) {
      return [...clients.values()].filter(
        (c) =>
          c.clientType === "manual" &&
          c.ownerUserId === input.userId &&
          c.organizationId === input.organizationId &&
          c.revokedAt === null
      );
    },
    async deleteManualClientForUser(input) {
      const client = clients.get(input.clientId);
      if (
        !client ||
        client.clientType !== "manual" ||
        client.ownerUserId !== input.userId ||
        client.organizationId !== input.organizationId ||
        client.revokedAt !== null
      ) {
        return false;
      }
      client.revokedAt = new Date().toISOString();
      return true;
    },
    async createInteraction(input) {
      const client = clients.get(input.clientId)!;
      const interactionId = generateCustomOAuthToken(CUSTOM_OAUTH_INTERACTION_PREFIX, 24);
      const expiresAt = new Date(Date.now() + 600_000).toISOString();
      interactions.set(interactionId, {
        clientId: client.clientId,
        clientName: client.clientName,
        clientType: client.clientType,
        clientOwnerUserId: client.ownerUserId,
        clientOrganizationId: client.organizationId,
        redirectUri: input.redirectUri,
        issuer: input.issuer ?? CUSTOM_MCP_ISSUER,
        resource: input.resource ?? CUSTOM_MCP_RESOURCE,
        scopes: input.scopes,
        codeChallenge: input.codeChallenge,
        state: input.state,
        expiresAt,
        consumed: false
      });
      return { interactionId, expiresAt };
    },
    async findInteraction(interactionId) {
      const row = interactions.get(interactionId);
      return row && !row.consumed ? row : undefined;
    },
    async consumeInteractionAndApprove(input) {
      const row = interactions.get(input.interactionId);
      if (!row || row.consumed) return undefined;
      if (
        row.clientType === "manual" &&
        (row.clientOwnerUserId !== input.userId ||
          row.clientOrganizationId !== input.organizationId)
      ) {
        return undefined;
      }
      row.consumed = true;
      const grantId = randomUUID();
      grants.set(grantId, {
        grantId,
        clientId: row.clientId,
        userId: input.userId,
        organizationId: input.organizationId,
        scopes: input.scopes,
        projectIds: input.projectIds,
        consentedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString(),
        revokedAt: null
      });
      const code = generateCustomOAuthToken(CUSTOM_OAUTH_CODE_PREFIX, 32);
      codes.set(code, {
        grantId,
        clientId: row.clientId,
        redirectUri: row.redirectUri,
        scopes: input.scopes,
        codeChallenge: row.codeChallenge,
        consumed: false
      });
      return { code, redirectUri: row.redirectUri, issuer: row.issuer, state: row.state };
    },
    async consumeInteractionAndDeny(interactionId) {
      const row = interactions.get(interactionId);
      if (!row || row.consumed) return undefined;
      row.consumed = true;
      return { redirectUri: row.redirectUri, issuer: row.issuer, state: row.state };
    },
    async exchangeAuthorizationCode(input) {
      const row = codes.get(input.code);
      if (
        !row ||
        row.consumed ||
        row.clientId !== input.clientId ||
        row.redirectUri !== input.redirectUri
      ) {
        return undefined;
      }
      row.consumed = true;
      if (!verifyPkceS256(input.codeVerifier, row.codeChallenge)) {
        return undefined;
      }
      const accessToken = generateCustomOAuthToken(CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX, 32);
      const refreshToken = generateCustomOAuthToken(CUSTOM_OAUTH_REFRESH_TOKEN_PREFIX, 32);
      accessTokens.set(accessToken, { grantId: row.grantId, scopes: row.scopes, revoked: false });
      refreshTokens.set(refreshToken, { grantId: row.grantId, scopes: row.scopes, revoked: false });
      return { accessToken, refreshToken, expiresIn: 3600, scopes: row.scopes };
    },
    async refreshTokens(input) {
      const row = refreshTokens.get(input.refreshToken);
      if (!row || row.revoked) return undefined;
      const grant = grants.get(row.grantId);
      if (!grant || grant.revokedAt !== null || grant.clientId !== input.clientId) return undefined;
      const accessToken = generateCustomOAuthToken(CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX, 32);
      accessTokens.set(accessToken, { grantId: row.grantId, scopes: row.scopes, revoked: false });
      return { accessToken, refreshToken: input.refreshToken, expiresIn: 3600, scopes: row.scopes };
    },
    async verifyAccessToken(token) {
      const row = accessTokens.get(token);
      if (!row || row.revoked) return undefined;
      const grant = grants.get(row.grantId);
      if (!grant || grant.revokedAt !== null) return undefined;
      const client = clients.get(grant.clientId)!;
      return {
        grantId: grant.grantId,
        clientId: grant.clientId,
        clientName: client.clientName,
        userId: grant.userId,
        organizationId: grant.organizationId,
        scopes: row.scopes,
        projectIds: grant.projectIds,
        expiresAt: Math.floor(Date.now() / 1000) + 3600
      };
    },
    async revokeToken(input) {
      const access = accessTokens.get(input.token);
      const refresh = refreshTokens.get(input.token);
      const grantId = access?.grantId ?? refresh?.grantId;
      if (grantId === undefined) return false;
      const grant = grants.get(grantId);
      if (!grant || (input.clientId !== undefined && grant.clientId !== input.clientId))
        return false;
      grant.revokedAt = new Date().toISOString();
      return true;
    },
    async listConnectionsForUser(input) {
      return [...grants.values()]
        .filter((g) => g.userId === input.userId && g.organizationId === input.organizationId)
        .map((g) => {
          const client = clients.get(g.clientId)!;
          return {
            grantId: g.grantId,
            clientId: g.clientId,
            clientName: client.clientName,
            clientType: client.clientType,
            organizationName: "Acme Org",
            scopes: g.scopes,
            projectIds: g.projectIds,
            consentedAt: g.consentedAt,
            expiresAt: g.expiresAt,
            revokedAt: g.revokedAt
          };
        });
    },
    async revokeConnectionForUser(input) {
      const grant = grants.get(input.grantId);
      if (
        !grant ||
        grant.userId !== input.userId ||
        grant.organizationId !== input.organizationId
      ) {
        return false;
      }
      grant.revokedAt = new Date().toISOString();
      return true;
    },
    async cleanupExpiredRecords() {
      return {
        interactions: 0,
        authorizationCodes: 0,
        accessTokens: 0,
        refreshTokens: 0,
        grants: 0,
        staleDcrClients: 0
      };
    }
  };
}

function createHarness(activeUserId: string | null = USER_ID) {
  const app = Fastify();
  apps.push(app);
  const store = createInMemoryCustomOAuthStore();
  const auditLogs: unknown[] = [];
  const dependencies = {
    webAuth: {
      resolveSessionByToken: vi.fn(async (token: string) =>
        activeUserId !== null && token === SESSION_TOKEN
          ? {
              user_id: activeUserId,
              organization_id: ORG_ID,
              email: "dev@example.com",
              email_verified_at: new Date().toISOString(),
              role: "owner" as const
            }
          : null
      )
    },
    projectManagement: {
      listProjectsForUser: vi.fn(async () => [
        {
          project_id: PROJECT_A,
          organization_id: ORG_ID,
          name: "Checkout API",
          color_tag: "blue",
          shared_access_suspended: false
        },
        {
          project_id: PROJECT_B,
          organization_id: ORG_ID,
          name: "Storefront Web",
          color_tag: "emerald",
          shared_access_suspended: false
        }
      ]),
      resolveProjectAccessForUser: vi.fn(async ({ project_id }: { project_id: string }) =>
        project_id === PROJECT_A || project_id === PROJECT_B
          ? {
              project_id,
              organization_id: ORG_ID,
              shared_access_suspended: false,
              origin_project_ids: [project_id]
            }
          : null
      )
    },
    auditLogging: {
      createAuditLog: vi.fn(async (entry: unknown) => {
        auditLogs.push(entry);
      })
    }
  } as unknown as ApiDependencies;

  registerCustomOAuthHttpRoutes(app, {
    expectedHost: "api.debugbundle.com",
    store,
    consentUiBaseUrl: "https://app.debugbundle.com"
  });
  registerCustomMcpManagementRoutes(app, dependencies, {
    customMcpEnabled: true,
    openAiMcpEnabled: true,
    store,
    resolveOrganizationName: async () => "Acme Org"
  });

  return { app, store, auditLogs };
}

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe("Custom OAuth 2.1 HTTP routes and management API", () => {
  it("serves RFC 8414 discovery metadata across all 3 issuer path variants only on canonical surface", async () => {
    const { app } = createHarness();
    for (const path of [
      "/.well-known/oauth-authorization-server/custom-oauth",
      "/.well-known/openid-configuration/custom-oauth",
      "/custom-oauth/.well-known/openid-configuration"
    ]) {
      const ok = await app.inject({ method: "GET", url: path, headers: OAUTH_HEADERS });
      expect(ok.statusCode).toBe(200);
      expect(ok.json()).toMatchObject({
        issuer: CUSTOM_MCP_ISSUER,
        registration_endpoint: `${CUSTOM_MCP_ISSUER}/register`
      });

      const badSurface = await app.inject({
        method: "GET",
        url: path,
        headers: { ...OAUTH_HEADERS, "x-debugbundle-surface": "openai-oauth" }
      });
      expect(badSurface.statusCode).toBe(421);
    }
  });

  it("runs end-to-end DCR -> authorize -> consent (project-scoped) -> PKCE token -> refresh -> revoke", async () => {
    const { app, store } = createHarness();
    const sessionHeaders = {
      cookie: `${SESSION_COOKIE_NAME}=${SESSION_TOKEN}`,
      "x-csrf-token": buildCsrfToken(SESSION_TOKEN)
    };

    const reg = await app.inject({
      method: "POST",
      url: "/custom-oauth/register",
      headers: OAUTH_HEADERS,
      payload: {
        client_name: "Gemini Web",
        redirect_uris: ["https://gemini.google.com/mcp/callback"]
      }
    });
    expect(reg.statusCode).toBe(201);
    const clientId = reg.json().client_id as string;

    const verifier = "v".repeat(64);
    const challenge = createHash("sha256").update(verifier, "ascii").digest("base64url");
    const authorize = await app.inject({
      method: "GET",
      url: `/custom-oauth/authorize?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent("https://gemini.google.com/mcp/callback")}&response_type=code&code_challenge=${challenge}&code_challenge_method=S256&resource=${encodeURIComponent(CUSTOM_MCP_RESOURCE)}&state=xyz`,
      headers: OAUTH_HEADERS
    });
    expect(authorize.statusCode).toBe(303);
    const consentUrl = new URL(authorize.headers.location as string);
    expect(consentUrl.pathname).toBe("/oauth/custom-consent");
    const interactionId = consentUrl.searchParams.get("interaction")!;

    const inspect = await app.inject({
      method: "GET",
      url: `/v1/mcp/oauth/interaction/${interactionId}`,
      headers: sessionHeaders
    });
    expect(inspect.statusCode).toBe(200);
    expect(inspect.json().interaction).toMatchObject({
      client_name: "Gemini Web",
      redirect_host: "gemini.google.com",
      organization_name: "Acme Org",
      authentication_required: false
    });

    const approve = await app.inject({
      method: "POST",
      url: `/v1/mcp/oauth/interaction/${interactionId}`,
      headers: sessionHeaders,
      payload: {
        decision: "allow",
        scopes: ["debugbundle:projects:read", "debugbundle:incidents:read"],
        project_ids: [PROJECT_A]
      }
    });
    expect(approve.statusCode).toBe(200);
    const callbackUrl = new URL(approve.json().redirect_url as string);
    expect(callbackUrl.searchParams.get("state")).toBe("xyz");
    expect(callbackUrl.searchParams.get("iss")).toBe(CUSTOM_MCP_ISSUER);
    const code = callbackUrl.searchParams.get("code")!;

    const badPkce = await app.inject({
      method: "POST",
      url: "/custom-oauth/token",
      headers: { ...OAUTH_HEADERS, "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        redirect_uri: "https://gemini.google.com/mcp/callback",
        code,
        code_verifier: "w".repeat(64)
      }).toString()
    });
    expect(badPkce.statusCode).toBe(400);

    // Re-authorize cleanly for a valid token exchange
    const authorize2 = await app.inject({
      method: "GET",
      url: `/custom-oauth/authorize?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent("https://gemini.google.com/mcp/callback")}&response_type=code&code_challenge=${challenge}&code_challenge_method=S256`,
      headers: OAUTH_HEADERS
    });
    const interactionId2 = new URL(authorize2.headers.location as string).searchParams.get(
      "interaction"
    )!;
    const approve2 = await app.inject({
      method: "POST",
      url: `/v1/mcp/oauth/interaction/${interactionId2}`,
      headers: sessionHeaders,
      payload: {
        decision: "allow",
        scopes: [...CUSTOM_MCP_SCOPES],
        project_ids: [PROJECT_A]
      }
    });
    const code2 = new URL(approve2.json().redirect_url as string).searchParams.get("code")!;

    const tokenRes = await app.inject({
      method: "POST",
      url: "/custom-oauth/token",
      headers: { ...OAUTH_HEADERS, "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        redirect_uri: "https://gemini.google.com/mcp/callback",
        code: code2,
        code_verifier: verifier
      }).toString()
    });
    expect(tokenRes.statusCode).toBe(200);
    const tokens = tokenRes.json<{ access_token: string; refresh_token: string }>();
    expect(tokens.access_token).toMatch(/^dbundle_oauth_/);
    expect(tokens.refresh_token).toMatch(/^dbundle_ort_/);

    const verified = await store.verifyAccessToken(tokens.access_token);
    expect(verified?.projectIds).toEqual([PROJECT_A]);

    const refreshed = await app.inject({
      method: "POST",
      url: "/custom-oauth/token",
      headers: { ...OAUTH_HEADERS, "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: clientId,
        refresh_token: tokens.refresh_token
      }).toString()
    });
    expect(refreshed.statusCode).toBe(200);
    expect(refreshed.json().access_token).toMatch(/^dbundle_oauth_/);

    const revoked = await app.inject({
      method: "POST",
      url: "/custom-oauth/revoke",
      headers: { ...OAUTH_HEADERS, "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({
        client_id: clientId,
        token: tokens.refresh_token
      }).toString()
    });
    expect(revoked.statusCode).toBe(200);
    expect(await store.verifyAccessToken(tokens.access_token)).toBeUndefined();
  });

  it("supports confidential manual OAuth clients with Basic/Post auth and enforces owner isolation", async () => {
    const { app } = createHarness(USER_ID);
    const sessionHeaders = {
      cookie: `${SESSION_COOKIE_NAME}=${SESSION_TOKEN}`,
      "x-csrf-token": buildCsrfToken(SESSION_TOKEN)
    };

    const created = await app.inject({
      method: "POST",
      url: "/v1/mcp/oauth-clients",
      headers: sessionHeaders,
      payload: {
        client_name: "Gemini Manual",
        redirect_uri: "https://gemini.google.com/oauth2/callback"
      }
    });
    expect(created.statusCode).toBe(201);
    const { client, client_secret: clientSecret } = created.json<{
      client: { client_id: string };
      client_secret: string;
    }>();
    expect(client.client_id).toMatch(/^dbundle_oc_/);
    expect(clientSecret).toMatch(/^dbundle_ocs_/);

    const verifier = "z".repeat(64);
    const challenge = createHash("sha256").update(verifier, "ascii").digest("base64url");
    const authz = await app.inject({
      method: "GET",
      url: `/custom-oauth/authorize?client_id=${encodeURIComponent(client.client_id)}&redirect_uri=${encodeURIComponent("https://gemini.google.com/oauth2/callback")}&response_type=code&code_challenge=${challenge}&code_challenge_method=S256`,
      headers: OAUTH_HEADERS
    });
    const interactionId = new URL(authz.headers.location as string).searchParams.get(
      "interaction"
    )!;
    const approved = await app.inject({
      method: "POST",
      url: `/v1/mcp/oauth/interaction/${interactionId}`,
      headers: sessionHeaders,
      payload: { decision: "allow" }
    });
    const code = new URL(approved.json().redirect_url as string).searchParams.get("code")!;

    // Wrong secret rejected with 401
    const badSecret = await app.inject({
      method: "POST",
      url: "/custom-oauth/token",
      headers: { ...OAUTH_HEADERS, "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: client.client_id,
        client_secret: "wrong",
        redirect_uri: "https://gemini.google.com/oauth2/callback",
        code,
        code_verifier: verifier
      }).toString()
    });
    expect(badSecret.statusCode).toBe(401);

    // Valid HTTP Basic succeeds
    const basic = Buffer.from(`${client.client_id}:${clientSecret}`).toString("base64");
    const ok = await app.inject({
      method: "POST",
      url: "/custom-oauth/token",
      headers: {
        ...OAUTH_HEADERS,
        authorization: `Basic ${basic}`,
        "content-type": "application/x-www-form-urlencoded"
      },
      payload: new URLSearchParams({
        grant_type: "authorization_code",
        redirect_uri: "https://gemini.google.com/oauth2/callback",
        code,
        code_verifier: verifier
      }).toString()
    });
    expect(ok.statusCode).toBe(200);

    // Another user cannot inspect or approve a manual client's interaction
    const otherHarness = createHarness(OTHER_USER_ID);
    const otherManual = await otherHarness.store.createManualClient({
      ownerUserId: USER_ID,
      organizationId: ORG_ID,
      clientName: "Owner Client",
      redirectUri: "https://gemini.google.com/cb"
    });
    const otherInt = await otherHarness.store.createInteraction({
      clientId: otherManual.client.clientId,
      redirectUri: "https://gemini.google.com/cb",
      scopes: ["debugbundle:projects:read"],
      codeChallenge: challenge,
      state: null
    });
    const blocked = await otherHarness.app.inject({
      method: "GET",
      url: `/v1/mcp/oauth/interaction/${otherInt.interactionId}`,
      headers: sessionHeaders
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().error).toBe("custom_oauth_client_owner_mismatch");

    // Delete manual client succeeds
    const deleted = await app.inject({
      method: "DELETE",
      url: `/v1/mcp/oauth-clients/${client.client_id}`,
      headers: sessionHeaders
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toEqual({ deleted: true });
  });

  it("rejects open redirects on unregistered redirect_uri and unsafe DCR metadata", async () => {
    const { app } = createHarness();
    const badDcr = await app.inject({
      method: "POST",
      url: "/custom-oauth/register",
      headers: OAUTH_HEADERS,
      payload: {
        client_name: "SSRF Attempt",
        redirect_uris: ["https://169.254.169.254/callback"]
      }
    });
    expect(badDcr.statusCode).toBe(400);

    const badAuthorize = await app.inject({
      method: "GET",
      url: "/custom-oauth/authorize?client_id=unknown&redirect_uri=https://evil.example/cb&response_type=code",
      headers: OAUTH_HEADERS
    });
    expect(badAuthorize.statusCode).toBe(400);
    expect(badAuthorize.headers.location).toBeUndefined();

    // Confidential DCR (e.g., cloud MCP backend requesting client_secret_post) issues one-time secret
    const confidentialDcr = await app.inject({
      method: "POST",
      url: "/custom-oauth/register",
      headers: OAUTH_HEADERS,
      payload: {
        client_name: "Cloud Backend Connector",
        redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
        token_endpoint_auth_method: "client_secret_post"
      }
    });
    expect(confidentialDcr.statusCode).toBe(201);
    expect(confidentialDcr.json()).toMatchObject({
      token_endpoint_auth_method: "client_secret_post",
      client_secret_expires_at: 0
    });
    expect(confidentialDcr.json().client_secret).toMatch(/^dbundle_ocs_/);
  });

  it("multiplexes unified /oauth/* discovery, DCR, authorize, token, and revoke alongside real oidc-provider while preserving OpenAI CIMD", async () => {
    const pair = await generateKeyPair("RS256", { extractable: true });
    const privateJwk = await exportJWK(pair.privateKey);
    const provider = createOpenAiOidcProvider({
      adapter: class {
        async upsert() {}
        async find() {
          return undefined;
        }
        async findByUserCode() {
          return undefined;
        }
        async findByUid() {
          return undefined;
        }
        async consume() {}
        async destroy() {}
        async revokeByGrantId() {}
      },
      cimdCache: {
        getOpenAiCimdResponse: vi.fn(async () => undefined),
        setOpenAiCimdResponse: vi.fn(async () => undefined)
      },
      jwks: { keys: [{ ...privateJwk, kid: "unified-test-key", alg: "RS256", use: "sig" }] },
      cookieKeys: [
        "unified-cookie-key-primary-at-least-32-chars",
        "unified-cookie-key-previous-at-least-32-chars"
      ],
      findVerifiedAccount: vi.fn(),
      claimClientAssertionJti: vi.fn(async () => true),
      resolveGrantClaims: vi.fn()
    });

    const app = Fastify();
    apps.push(app);
    const store = createInMemoryCustomOAuthStore();
    const dependencies = {
      webAuth: {
        resolveSessionByToken: vi.fn(async (token: string) =>
          token === SESSION_TOKEN
            ? {
                user_id: USER_ID,
                organization_id: ORG_ID,
                email: "owner@example.com",
                email_verified_at: new Date().toISOString(),
                role: "owner" as const
              }
            : null
        )
      },
      projectManagement: {
        listProjectsForUser: vi.fn(async () => [
          {
            project_id: PROJECT_A,
            organization_id: ORG_ID,
            name: "Checkout API",
            color_tag: "blue",
            shared_access_suspended: false
          }
        ]),
        resolveProjectAccessForUser: vi.fn(async () => ({
          project_id: PROJECT_A,
          organization_id: ORG_ID,
          shared_access_suspended: false
        }))
      }
    } as unknown as ApiDependencies;

    const unifiedCustomOAuth = {
      expectedHost: "api.debugbundle.com",
      store,
      consentUiBaseUrl: "https://app.debugbundle.com"
    };
    registerOpenAiOAuthHttpRoutes(app, {
      expectedHost: "api.debugbundle.com",
      provider,
      unifiedCustomOAuth
    });
    registerCustomMcpManagementRoutes(app, dependencies, {
      customMcpEnabled: true,
      openAiMcpEnabled: true,
      store,
      resolveOrganizationName: async () => "Acme Org"
    });

    const openAiSurfaceHeaders = {
      host: "api.debugbundle.com",
      "x-forwarded-host": "api.debugbundle.com",
      "x-forwarded-proto": "https",
      "x-debugbundle-surface": "openai-oauth"
    };
    const sessionHeaders = {
      cookie: `${SESSION_COOKIE_NAME}=${SESSION_TOKEN}`,
      "x-csrf-token": buildCsrfToken(SESSION_TOKEN)
    };

    // Unified discovery merges OIDC provider metadata with DCR + auth methods
    for (const path of [
      "/.well-known/oauth-authorization-server",
      "/.well-known/openid-configuration"
    ]) {
      const discovery = await app.inject({
        method: "GET",
        url: path,
        headers: openAiSurfaceHeaders
      });
      expect(discovery.statusCode).toBe(200);
      expect(discovery.json()).toMatchObject({
        issuer: OPENAI_MCP_ISSUER,
        authorization_endpoint: `${OPENAI_MCP_ISSUER}/oauth/authorize`,
        token_endpoint: `${OPENAI_MCP_ISSUER}/oauth/token`,
        registration_endpoint: `${OPENAI_MCP_ISSUER}/oauth/register`,
        revocation_endpoint: `${OPENAI_MCP_ISSUER}/oauth/revoke`,
        client_id_metadata_document_supported: true,
        token_endpoint_auth_methods_supported: [
          "private_key_jwt",
          "none",
          "client_secret_post",
          "client_secret_basic"
        ],
        scopes_supported: ["openid", "email", ...CUSTOM_MCP_SCOPES],
        resource_indicators_supported: true
      });
    }

    // /v1/mcp/config returns unified canonical URL
    const cfg = await app.inject({
      method: "GET",
      url: "/v1/mcp/config",
      headers: sessionHeaders
    });
    expect(cfg.statusCode).toBe(200);
    expect(cfg.json().custom_mcp_url).toBe(UNIFIED_MCP_ENDPOINT);

    // DCR -> /oauth/authorize -> consent (iss = https://api.debugbundle.com) -> /oauth/token -> /oauth/revoke
    const reg = await app.inject({
      method: "POST",
      url: "/oauth/register",
      headers: openAiSurfaceHeaders,
      payload: {
        client_name: "Claude Web",
        redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
        token_endpoint_auth_method: "client_secret_basic"
      }
    });
    expect(reg.statusCode).toBe(201);
    const { client_id: clientId, client_secret: clientSecret } = reg.json<{
      client_id: string;
      client_secret: string;
    }>();

    const verifier = "u".repeat(64);
    const challenge = createHash("sha256").update(verifier, "ascii").digest("base64url");
    const authorize = await app.inject({
      method: "GET",
      url: `/oauth/authorize?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent("https://claude.ai/api/mcp/auth_callback")}&response_type=code&code_challenge=${challenge}&code_challenge_method=S256&resource=${encodeURIComponent(UNIFIED_MCP_ENDPOINT)}&state=unified`,
      headers: openAiSurfaceHeaders
    });
    expect(authorize.statusCode).toBe(303);
    const interactionId = new URL(authorize.headers.location as string).searchParams.get(
      "interaction"
    )!;

    const approve = await app.inject({
      method: "POST",
      url: `/v1/mcp/oauth/interaction/${interactionId}`,
      headers: sessionHeaders,
      payload: {
        decision: "allow",
        scopes: ["debugbundle:projects:read"],
        project_ids: [PROJECT_A]
      }
    });
    expect(approve.statusCode).toBe(200);
    const callbackUrl = new URL(approve.json().redirect_url as string);
    expect(callbackUrl.searchParams.get("iss")).toBe(OPENAI_MCP_ISSUER);
    expect(callbackUrl.searchParams.get("state")).toBe("unified");
    const code = callbackUrl.searchParams.get("code")!;

    const basicHeader = `Basic ${Buffer.from(`${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`).toString("base64")}`;
    const tokenRes = await app.inject({
      method: "POST",
      url: "/oauth/token",
      headers: {
        ...openAiSurfaceHeaders,
        authorization: basicHeader,
        "content-type": "application/x-www-form-urlencoded"
      },
      payload: new URLSearchParams({
        grant_type: "authorization_code",
        redirect_uri: "https://claude.ai/api/mcp/auth_callback",
        code,
        code_verifier: verifier,
        resource: UNIFIED_MCP_ENDPOINT
      }).toString()
    });
    expect(tokenRes.statusCode).toBe(200);
    const issued = tokenRes.json<{ access_token: string; refresh_token: string }>();
    expect(issued.access_token).toMatch(/^dbundle_oauth_/);
    expect(await store.verifyAccessToken(issued.access_token)).toBeDefined();

    // OpenAI CIMD token request with client_assertion still routes to oidc-provider (not custom handler)
    const openAiRelay = await app.inject({
      method: "POST",
      url: "/oauth/token",
      headers: {
        ...openAiSurfaceHeaders,
        "content-type": "application/x-www-form-urlencoded"
      },
      payload: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: "https://chatgpt.com/oauth/client.json",
        client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
        client_assertion: "invalid.jwt.assertion",
        code: "not-a-custom-code",
        redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
        code_verifier: verifier
      }).toString()
    });
    expect(openAiRelay.statusCode).toBeGreaterThanOrEqual(400);
    expect(openAiRelay.json().error_description).not.toBe("Client authentication failed.");

    // Revoking custom token at unified /oauth/revoke revokes the custom grant
    const revoke = await app.inject({
      method: "POST",
      url: "/oauth/revoke",
      headers: {
        ...openAiSurfaceHeaders,
        authorization: basicHeader,
        "content-type": "application/x-www-form-urlencoded"
      },
      payload: new URLSearchParams({ token: issued.access_token }).toString()
    });
    expect(revoke.statusCode).toBe(200);
    expect(await store.verifyAccessToken(issued.access_token)).toBeUndefined();
  });
});
