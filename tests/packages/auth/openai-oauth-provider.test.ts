import { exportJWK, generateKeyPair } from "jose";
import { errors } from "oidc-provider";
import { describe, expect, it, vi } from "vitest";

import {
  OPENAI_ACCESS_TOKEN_TTL_SECONDS,
  OPENAI_AUTHORIZATION_CODE_TTL_SECONDS,
  OPENAI_CIMD_CLIENT_ID,
  OPENAI_HOSTED_MCP_SCOPES,
  OPENAI_MCP_ISSUER,
  OPENAI_MCP_RESOURCE,
  OPENAI_OIDC_SCOPES,
  OPENAI_PRODUCTION_REDIRECT_URI,
  OPENAI_REFRESH_TOKEN_ROTATION_THRESHOLD_PERCENT,
  OPENAI_REFRESH_TOKEN_TTL_SECONDS,
  OPENAI_REVIEWER_GRANT_TTL_SECONDS,
  buildOpenAiAuthorizationServerMetadata,
  buildOpenAiOidcConfiguration,
  buildOpenAiProtectedResourceMetadata,
  createOpenAiOidcProvider,
  isAllowedOpenAiCimdClient,
  isAllowedOpenAiCimdFetchUrl,
  resolveOpenAiAccount
} from "../../../packages/auth/src/index.js";

describe("OpenAI OAuth/OIDC provider profile", () => {
  it("publishes exact, mutually consistent issuer/resource metadata", () => {
    expect(buildOpenAiProtectedResourceMetadata()).toEqual({
      resource: OPENAI_MCP_RESOURCE,
      authorization_servers: [OPENAI_MCP_ISSUER],
      scopes_supported: [
        "debugbundle:projects:read",
        "debugbundle:incidents:read",
        "debugbundle:artifacts:read",
        "debugbundle:improvements:read",
        "debugbundle:analytics:read",
        "debugbundle:health:read",
        "debugbundle:reports:read"
      ],
      resource_documentation: "https://debugbundle.com/docs/mcp/openai-plugin"
    });

    expect(buildOpenAiAuthorizationServerMetadata()).toMatchObject({
      issuer: OPENAI_MCP_ISSUER,
      authorization_endpoint: `${OPENAI_MCP_ISSUER}/oauth/authorize`,
      token_endpoint: `${OPENAI_MCP_ISSUER}/oauth/token`,
      revocation_endpoint: `${OPENAI_MCP_ISSUER}/oauth/revoke`,
      userinfo_endpoint: `${OPENAI_MCP_ISSUER}/oauth/userinfo`,
      jwks_uri: `${OPENAI_MCP_ISSUER}/oauth/jwks.json`,
      authorization_response_iss_parameter_supported: true,
      client_id_metadata_document_supported: true,
      token_endpoint_auth_methods_supported: ["private_key_jwt"],
      code_challenge_methods_supported: ["S256"]
    });
  });

  it("configures the maintained provider for exact lifetimes, PKCE, CIMD, OIDC, and one resource", async () => {
    const claimClientAssertionJti = vi.fn(async () => true);
    const configuration = buildOpenAiOidcConfiguration({
      adapter: vi.fn(),
      cimdCache: {
        getOpenAiCimdResponse: vi.fn(),
        setOpenAiCimdResponse: vi.fn()
      },
      jwks: { keys: [{ kty: "RSA", kid: "test", n: "n", e: "AQAB", d: "d" }] },
      cookieKeys: ["test-cookie-key-at-least-thirty-two-bytes"],
      findVerifiedAccount: vi.fn(),
      claimClientAssertionJti,
      resolveGrantClaims: vi.fn()
    });

    expect(OPENAI_REFRESH_TOKEN_TTL_SECONDS).toBe(90 * 24 * 60 * 60);
    expect(OPENAI_REVIEWER_GRANT_TTL_SECONDS).toBe(30 * 24 * 60 * 60);
    expect(OPENAI_REFRESH_TOKEN_ROTATION_THRESHOLD_PERCENT).toBe(33);
    expect(configuration.ttl).toMatchObject({
      AuthorizationCode: OPENAI_AUTHORIZATION_CODE_TTL_SECONDS,
      AccessToken: OPENAI_ACCESS_TOKEN_TTL_SECONDS,
      RefreshToken: OPENAI_REFRESH_TOKEN_TTL_SECONDS,
      Grant: OPENAI_REFRESH_TOKEN_TTL_SECONDS
    });
    expect(configuration.pkce.required()).toBe(true);
    expect(configuration.expiresWithSession()).toBe(false);
    expect(configuration.features.clientIdMetadataDocument).toMatchObject({
      enabled: true,
      ack: "draft-02"
    });
    expect(configuration.features.registration).toEqual({ enabled: false });
    expect(configuration.features.devInteractions).toEqual({ enabled: false });
    expect(configuration.formats).toEqual({ AccessToken: "jwt" });
    expect(configuration.scopes).toEqual(OPENAI_OIDC_SCOPES);
    expect(
      configuration.features.resourceIndicators.getResourceServerInfo({}, OPENAI_MCP_RESOURCE)
    ).toMatchObject({ scope: OPENAI_HOSTED_MCP_SCOPES.join(" ") });
    for (const disallowedResource of [`${OPENAI_MCP_RESOURCE}/mcp`, "https://evil.example"]) {
      let thrown: unknown;
      try {
        configuration.features.resourceIndicators.getResourceServerInfo({}, disallowedResource);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(errors.InvalidTarget);
      expect((thrown as { statusCode?: number; expose?: boolean }).statusCode).toBe(400);
      expect((thrown as { statusCode?: number; expose?: boolean }).expose).toBe(true);
    }
    expect(configuration.routes.authorization).toBe("/oauth/authorize");
    const policy = configuration.interactions.policy;
    expect(policy.map((prompt) => prompt.name)).toEqual(["login"]);
    expect(policy[0]?.checks.map((check) => check.reason)).toEqual(
      expect.arrayContaining(["no_session", "op_scopes_missing", "rs_scopes_missing"])
    );
    for (const reason of ["op_scopes_missing", "op_claims_missing", "rs_scopes_missing"]) {
      const check = policy[0]?.checks.find((candidate) => candidate.reason === reason);
      expect(check).toBeDefined();
      await expect(Promise.resolve().then(() => check?.check({ oidc: {} }))).resolves.toBe(true);
      await expect(
        Promise.resolve().then(() =>
          check?.check({
            oidc: {
              grant: {
                getOIDCScopeEncountered: () => OPENAI_OIDC_SCOPES.join(" "),
                getOIDCClaimsEncountered: () => [],
                getResourceScopeEncountered: () => OPENAI_HOSTED_MCP_SCOPES.join(" ")
              },
              requestParamOIDCScopes: OPENAI_OIDC_SCOPES,
              requestParamClaims: [],
              resourceServers: {
                [OPENAI_MCP_RESOURCE]: { scopes: new Set(OPENAI_HOSTED_MCP_SCOPES) }
              },
              requestParamScopes: OPENAI_HOSTED_MCP_SCOPES
            }
          })
        )
      ).resolves.toBe(false);
    }
    await expect(
      configuration.features.clientIdMetadataDocument.allowClient(
        {},
        {
          client_id: 42,
          redirect_uris: [OPENAI_PRODUCTION_REDIRECT_URI, 42],
          token_endpoint_auth_method: null
        }
      )
    ).resolves.toBe(false);
    await expect(
      configuration.features.clientIdMetadataDocument.allowClient(
        {},
        {
          clientId: OPENAI_CIMD_CLIENT_ID,
          redirectUris: [OPENAI_PRODUCTION_REDIRECT_URI],
          tokenEndpointAuthMethod: "private_key_jwt",
          jwksUri: "https://chatgpt.com/oauth/jwks.json",
          tokenEndpointAuthSigningAlg: "RS256"
        }
      )
    ).resolves.toBe(true);

    const now = Math.floor(Date.now() / 1_000);
    await expect(
      configuration.assertJwtClientAuthClaimsAndHeader(
        {},
        {
          iss: OPENAI_CIMD_CLIENT_ID,
          sub: OPENAI_CIMD_CLIENT_ID,
          aud: "https://api.debugbundle.com/oauth/token",
          iat: now,
          exp: now + 300,
          jti: "assertion-jti"
        },
        { alg: "RS256", kid: "openai-key" },
        { clientId: OPENAI_CIMD_CLIENT_ID }
      )
    ).resolves.toBeUndefined();
    expect(claimClientAssertionJti).toHaveBeenCalledWith({
      issuer: OPENAI_CIMD_CLIENT_ID,
      jti: "assertion-jti",
      expiresAt: now + 315
    });
  });

  it.each([
    { field: "iss", value: "https://attacker.example/client.json" },
    { field: "sub", value: "https://attacker.example/client.json" },
    { field: "aud", value: "https://api.debugbundle.com" },
    { field: "exp", value: null },
    { field: "kid", value: "" }
  ])("rejects non-exact private_key_jwt assertion field $field", async ({ field, value }) => {
    const now = Math.floor(Date.now() / 1_000);
    const configuration = buildOpenAiOidcConfiguration({
      adapter: vi.fn(),
      cimdCache: {
        getOpenAiCimdResponse: vi.fn(),
        setOpenAiCimdResponse: vi.fn()
      },
      jwks: { keys: [{ kty: "RSA", kid: "test", n: "n", e: "AQAB", d: "d" }] },
      cookieKeys: ["test-cookie-key-at-least-thirty-two-bytes"],
      findVerifiedAccount: vi.fn(),
      claimClientAssertionJti: vi.fn(async () => true),
      resolveGrantClaims: vi.fn()
    });
    const claims: Record<string, unknown> = {
      iss: OPENAI_CIMD_CLIENT_ID,
      sub: OPENAI_CIMD_CLIENT_ID,
      aud: "https://api.debugbundle.com/oauth/token",
      iat: now,
      exp: now + 300,
      jti: "assertion-jti"
    };
    const header: Record<string, unknown> = { alg: "RS256", kid: "openai-key" };
    (field === "kid" ? header : claims)[field] = field === "exp" ? now + 301 : value;

    await expect(
      configuration.assertJwtClientAuthClaimsAndHeader({}, claims, header, {
        clientId: OPENAI_CIMD_CLIENT_ID
      })
    ).rejects.toThrow("invalid_client");
  });

  it("rejects a replayed client assertion through the external atomic jti store", async () => {
    const now = Math.floor(Date.now() / 1_000);
    const configuration = buildOpenAiOidcConfiguration({
      adapter: vi.fn(),
      cimdCache: {
        getOpenAiCimdResponse: vi.fn(),
        setOpenAiCimdResponse: vi.fn()
      },
      jwks: { keys: [{ kty: "RSA", kid: "test", n: "n", e: "AQAB", d: "d" }] },
      cookieKeys: ["test-cookie-key-at-least-thirty-two-bytes"],
      findVerifiedAccount: vi.fn(),
      claimClientAssertionJti: vi.fn(async () => false),
      resolveGrantClaims: vi.fn()
    });

    await expect(
      configuration.assertJwtClientAuthClaimsAndHeader(
        {},
        {
          iss: OPENAI_CIMD_CLIENT_ID,
          sub: OPENAI_CIMD_CLIENT_ID,
          aud: "https://api.debugbundle.com/oauth/token",
          iat: now,
          exp: now + 300,
          jti: "replayed-jti"
        },
        { alg: "RS256", kid: "openai-key" },
        { clientId: OPENAI_CIMD_CLIENT_ID }
      )
    ).rejects.toThrow("invalid_client");
  });

  it("allows only the exact OpenAI CIMD client shape", () => {
    expect(isAllowedOpenAiCimdFetchUrl(OPENAI_CIMD_CLIENT_ID)).toBe(true);
    expect(isAllowedOpenAiCimdFetchUrl("https://attacker.example/client.json")).toBe(false);
    expect(
      isAllowedOpenAiCimdClient({
        clientId: OPENAI_CIMD_CLIENT_ID,
        redirectUris: [OPENAI_PRODUCTION_REDIRECT_URI],
        clientAuthMethod: "private_key_jwt"
      })
    ).toBe(true);
    expect(
      isAllowedOpenAiCimdClient({
        clientId: OPENAI_CIMD_CLIENT_ID,
        redirectUris: ["https://attacker.example/callback"],
        clientAuthMethod: "private_key_jwt"
      })
    ).toBe(false);
    expect(
      isAllowedOpenAiCimdClient({
        clientId: "https://attacker.example/client.json",
        redirectUris: [OPENAI_PRODUCTION_REDIRECT_URI],
        clientAuthMethod: "private_key_jwt"
      })
    ).toBe(false);
  });

  it("returns only verified minimal UserInfo claims", async () => {
    const account = await resolveOpenAiAccount("user_1", async () => ({
      userId: "user_1",
      email: " Member@Example.com ",
      emailVerified: true
    }));

    await expect(account?.claims()).resolves.toEqual({
      sub: "user_1",
      email: "member@example.com",
      email_verified: true
    });
    await expect(
      resolveOpenAiAccount("user_2", async () => ({
        userId: "user_2",
        email: "member@example.com",
        emailVerified: false
      }))
    ).resolves.toBeUndefined();
  });

  it("rotates confidential-client refresh tokens on threshold, past one year, and to self-heal shorter legacy grants", () => {
    const configuration = buildOpenAiOidcConfiguration({
      adapter: vi.fn(),
      cimdCache: {
        getOpenAiCimdResponse: vi.fn(),
        setOpenAiCimdResponse: vi.fn()
      },
      jwks: { keys: [{ kty: "RSA", kid: "test", n: "n", e: "AQAB", d: "d" }] },
      cookieKeys: ["test-cookie-key-at-least-thirty-two-bytes"],
      findVerifiedAccount: vi.fn(),
      claimClientAssertionJti: vi.fn(async () => true),
      resolveGrantClaims: vi.fn(),
      nonSlidingAccountIds: new Set(["reviewer-user"])
    });

    const baseCtx = (input: {
      accountId: string;
      ttlPassed: number;
      refreshExp: number;
      grantExp: number;
    }) => ({
      oidc: {
        entities: {
          RefreshToken: {
            accountId: input.accountId,
            exp: input.refreshExp,
            ttlPercentagePassed: () => input.ttlPassed
          },
          Grant: {
            exp: input.grantExp
          }
        }
      }
    });

    // Below rotation threshold with aligned grant -> reuse without rotating.
    expect(
      configuration.rotateRefreshToken(
        baseCtx({ accountId: "user-1", ttlPassed: 32, refreshExp: 2_000, grantExp: 2_000 })
      )
    ).toBe(false);

    // At or above rotation threshold -> rotate (regardless of totalLifetime).
    expect(
      configuration.rotateRefreshToken(
        baseCtx({ accountId: "user-1", ttlPassed: 33, refreshExp: 2_000, grantExp: 2_000 })
      )
    ).toBe(true);

    // Self-heal pre-existing grant whose expiry trails the current refresh token.
    expect(
      configuration.rotateRefreshToken(
        baseCtx({ accountId: "user-1", ttlPassed: 5, refreshExp: 2_000, grantExp: 1_500 })
      )
    ).toBe(true);

    // Non-sliding reviewer grant does not self-heal ahead of rotation threshold.
    expect(
      configuration.rotateRefreshToken(
        baseCtx({ accountId: "reviewer-user", ttlPassed: 5, refreshExp: 2_000, grantExp: 1_500 })
      )
    ).toBe(false);
  });

  it("constructs the pinned provider with a production adapter and rotating cookie keys", async () => {
    const pair = await generateKeyPair("RS256", { extractable: true });
    const privateJwk = await exportJWK(pair.privateKey);
    class TestAdapter {
      constructor(model: string) {
        void model;
      }
    }

    const provider = createOpenAiOidcProvider({
      adapter: TestAdapter,
      cimdCache: {
        getOpenAiCimdResponse: vi.fn(),
        setOpenAiCimdResponse: vi.fn()
      },
      jwks: { keys: [{ ...privateJwk, kid: "provider-key", alg: "RS256", use: "sig" }] },
      cookieKeys: [
        "new-cookie-key-at-least-thirty-two-bytes",
        "old-cookie-key-at-least-thirty-two-bytes"
      ],
      findVerifiedAccount: vi.fn(),
      claimClientAssertionJti: vi.fn(async () => true),
      resolveGrantClaims: vi.fn()
    });

    expect(provider.callback()).toEqual(expect.any(Function));
  });
});
