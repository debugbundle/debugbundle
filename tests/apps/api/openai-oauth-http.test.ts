import { PassThrough } from "node:stream";

import Fastify, { type FastifyBaseLogger, type FastifyInstance } from "fastify";
import { exportJWK, generateKeyPair } from "jose";
import type Provider from "oidc-provider";
import pino from "pino";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createOpenAiOidcProvider } from "../../../packages/auth/src/index.js";
import { createOpenAiConsentAuthorization } from "../../../apps/api/src/openai-consent-access.js";
import { registerOpenAiOAuthHttpRoutes } from "../../../apps/api/src/openai-oauth-http.js";
import type { OpenAiOperationalMonitor } from "../../../apps/api/src/openai-operational-monitoring.js";

let provider: Provider;
const apps: FastifyInstance[] = [];
const CANONICAL_HEADERS = {
  host: "api.debugbundle.com",
  "x-forwarded-host": "api.debugbundle.com",
  "x-forwarded-proto": "https",
  "x-debugbundle-surface": "openai-oauth"
};

beforeAll(async () => {
  const pair = await generateKeyPair("RS256", { extractable: true });
  const privateJwk = await exportJWK(pair.privateKey);
  class TestAdapter {
    constructor(model: string) {
      void model;
    }
  }
  provider = createOpenAiOidcProvider({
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
});

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

function createApp(): FastifyInstance {
  const app = Fastify();
  apps.push(app);
  registerOpenAiOAuthHttpRoutes(app, {
    expectedHost: "api.debugbundle.com",
    provider
  });
  return app;
}

function captureLogger(): { logger: FastifyBaseLogger; read: () => string } {
  const stream = new PassThrough();
  let output = "";
  stream.on("data", (chunk: Buffer) => {
    output += chunk.toString("utf8");
  });
  return {
    logger: pino({ level: "info" }, stream) as FastifyBaseLogger,
    read: () => output
  };
}

function createInMemoryProviderAdapter() {
  const rows = new Map<string, { payload: Record<string, unknown>; expiresAt: number }>();
  const activeGrantIds = new Set<string>();
  class InMemoryProviderAdapter {
    public constructor(private readonly model: string) {}

    public async upsert(
      id: string,
      payload: Record<string, unknown>,
      expiresIn: number
    ): Promise<void> {
      rows.set(`${this.model}:${id}`, {
        payload: { ...payload },
        expiresAt: Date.now() + expiresIn * 1_000
      });
    }

    public async find(id: string): Promise<Record<string, unknown> | undefined> {
      if (this.model === "Grant" && !activeGrantIds.has(id)) {
        return undefined;
      }
      const row = rows.get(`${this.model}:${id}`);
      return row !== undefined && row.expiresAt > Date.now() ? { ...row.payload } : undefined;
    }

    public async findByUid(uid: string): Promise<Record<string, unknown> | undefined> {
      return [...rows.entries()]
        .filter(([key, row]) => key.startsWith(`${this.model}:`) && row.expiresAt > Date.now())
        .map(([, row]) => row.payload)
        .find((payload) => payload["uid"] === uid);
    }

    public async findByUserCode(userCode: string): Promise<Record<string, unknown> | undefined> {
      return [...rows.entries()]
        .filter(([key, row]) => key.startsWith(`${this.model}:`) && row.expiresAt > Date.now())
        .map(([, row]) => row.payload)
        .find((payload) => payload["userCode"] === userCode);
    }

    public async destroy(id: string): Promise<void> {
      rows.delete(`${this.model}:${id}`);
    }

    public async consume(id: string): Promise<void> {
      const row = rows.get(`${this.model}:${id}`);
      if (row !== undefined) {
        row.payload = { ...row.payload, consumed: Math.floor(Date.now() / 1_000) };
      }
    }

    public async revokeByGrantId(grantId: string): Promise<void> {
      for (const [key, row] of rows.entries()) {
        if (
          key.startsWith(`${this.model}:`) &&
          (key === `Grant:${grantId}` || row.payload["grantId"] === grantId)
        ) {
          rows.delete(key);
        }
      }
    }
  }
  return {
    Adapter: InMemoryProviderAdapter,
    activateGrant(grantId: string): void {
      activeGrantIds.add(grantId);
    },
    revokeNormalizedGrantKeepingLegacyProviderArtifact(grantId: string): void {
      activeGrantIds.delete(grantId);
      for (const [key, row] of rows.entries()) {
        if (row.payload["grantId"] === grantId) {
          rows.delete(key);
        }
      }
    }
  };
}

function retainResponseCookies(
  jar: Map<string, string>,
  header: string | string[] | undefined
): void {
  for (const value of header === undefined ? [] : Array.isArray(header) ? header : [header]) {
    const pair = value.split(";", 1)[0];
    if (pair === undefined) {
      continue;
    }
    const separator = pair.indexOf("=");
    if (separator < 1) {
      continue;
    }
    const name = pair.slice(0, separator);
    const cookieValue = pair.slice(separator + 1);
    if (cookieValue.length === 0) {
      jar.delete(name);
    } else {
      jar.set(name, cookieValue);
    }
  }
}

function requestCookies(jar: Map<string, string>): string {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

describe("OpenAI OAuth HTTP boundary", () => {
  it("starts authorization with OpenAI's current CIMD client document", async () => {
    const pair = await generateKeyPair("RS256", { extractable: true });
    const privateJwk = await exportJWK(pair.privateKey);
    const currentOpenAiClientDocument = {
      client_id: "https://chatgpt.com/oauth/client.json",
      client_uri: "https://chatgpt.com/",
      redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
      token_endpoint_auth_method: "private_key_jwt",
      token_endpoint_auth_methods_supported: ["none", "private_key_jwt"],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      client_name: "ChatGPT",
      logo_uri: "https://persistent.oaistatic.com/sonic/misc/openai-logo.png",
      token_endpoint_auth_signing_alg: "RS256",
      jwks_uri: "https://chatgpt.com/oauth/jwks.json"
    };
    const memory = createInMemoryProviderAdapter();
    const authorizationProvider = createOpenAiOidcProvider({
      adapter: memory.Adapter,
      cimdCache: {
        getOpenAiCimdResponse: vi.fn(async () => undefined),
        setOpenAiCimdResponse: vi.fn(async () => undefined)
      },
      jwks: { keys: [{ ...privateJwk, kid: "provider-key", alg: "RS256", use: "sig" }] },
      cookieKeys: [
        "new-cookie-key-at-least-thirty-two-bytes",
        "old-cookie-key-at-least-thirty-two-bytes"
      ],
      findVerifiedAccount: vi.fn(),
      claimClientAssertionJti: vi.fn(async () => true),
      resolveGrantClaims: vi.fn(),
      fetchImpl: vi.fn(async (input: string | URL | Request) => {
        const requestedUrl =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        expect(requestedUrl).toBe("https://chatgpt.com/oauth/client.json");
        return new Response(JSON.stringify(currentOpenAiClientDocument), {
          status: 200,
          headers: { "content-type": "application/json" }
        });
      }) as typeof fetch
    });
    const app = Fastify();
    apps.push(app);
    registerOpenAiOAuthHttpRoutes(app, {
      expectedHost: "api.debugbundle.com",
      provider: authorizationProvider
    });
    const query = new URLSearchParams({
      client_id: "https://chatgpt.com/oauth/client.json",
      response_type: "code",
      redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
      scope:
        "openid email debugbundle:projects:read debugbundle:incidents:read debugbundle:artifacts:read debugbundle:improvements:read debugbundle:analytics:read debugbundle:health:read",
      resource: "https://mcp.debugbundle.com",
      code_challenge: "a".repeat(43),
      code_challenge_method: "S256",
      state: "public-regression-state"
    });

    const response = await app.inject({
      method: "GET",
      url: `/oauth/authorize?${query.toString()}`,
      headers: CANONICAL_HEADERS
    });

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toMatch(/^\/oauth\/interaction\/[A-Za-z0-9_-]+$/);
  });

  it.each([false, true])(
    "starts a fresh authorization after an existing provider grant is revoked (reports requested: %s)",
    async (includeReports) => {
      const pair = await generateKeyPair("RS256", { extractable: true });
      const privateJwk = await exportJWK(pair.privateKey);
      const memory = createInMemoryProviderAdapter();
      const authorizationProvider = createOpenAiOidcProvider({
        adapter: memory.Adapter,
        cimdCache: {
          getOpenAiCimdResponse: vi.fn(async () => undefined),
          setOpenAiCimdResponse: vi.fn(async () => undefined)
        },
        jwks: { keys: [{ ...privateJwk, kid: "provider-key", alg: "RS256", use: "sig" }] },
        cookieKeys: [
          "new-cookie-key-at-least-thirty-two-bytes",
          "old-cookie-key-at-least-thirty-two-bytes"
        ],
        findVerifiedAccount: vi.fn(async () => ({
          userId: "11111111-1111-4111-8111-111111111111",
          email: "member@example.test",
          emailVerified: true
        })),
        claimClientAssertionJti: vi.fn(async () => true),
        resolveGrantClaims: vi.fn(),
        fetchImpl: vi.fn(
          async () =>
            new Response(
              JSON.stringify({
                client_id: "https://chatgpt.com/oauth/client.json",
                redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
                token_endpoint_auth_method: "private_key_jwt",
                grant_types: ["authorization_code", "refresh_token"],
                response_types: ["code"],
                client_name: "ChatGPT",
                token_endpoint_auth_signing_alg: "RS256",
                jwks_uri: "https://chatgpt.com/oauth/jwks.json"
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            )
        ) as typeof fetch
      });
      let providerGrantId = "";
      const consentAccess = createOpenAiConsentAuthorization({
        provider: authorizationProvider,
        oauthStore: {
          createGrant: vi.fn(async (input: { providerGrantId: string }) => {
            providerGrantId = input.providerGrantId;
            memory.activateGrant(input.providerGrantId);
            return "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
          }),
          revokeGrant: vi.fn(async () => undefined),
          revokeGrantByProviderId: vi.fn(async () => true)
        },
        resolveOrganizationName: vi.fn(async () => "Acme Engineering"),
        reviewerAccessAvailable: true
      });
      const app = Fastify();
      apps.push(app);
      registerOpenAiOAuthHttpRoutes(
        app,
        {
          expectedHost: "api.debugbundle.com",
          provider: authorizationProvider,
          consentAccess,
          consentUiBaseUrl: "https://app.debugbundle.com"
        },
        {
          resolveBrowserSession: vi.fn(async () => ({
            userId: "11111111-1111-4111-8111-111111111111",
            organizationId: "22222222-2222-4222-8222-222222222222",
            emailVerified: true
          }))
        }
      );
      const requestedProductScopes = [
        "debugbundle:projects:read",
        "debugbundle:incidents:read",
        "debugbundle:artifacts:read",
        "debugbundle:improvements:read",
        "debugbundle:analytics:read",
        "debugbundle:health:read",
        ...(includeReports ? ["debugbundle:reports:read"] : [])
      ];
      const authorizationQuery = new URLSearchParams({
        client_id: "https://chatgpt.com/oauth/client.json",
        response_type: "code",
        redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
        scope: ["openid", "email", ...requestedProductScopes].join(" "),
        resource: "https://mcp.debugbundle.com",
        code_challenge: "a".repeat(43),
        code_challenge_method: "S256",
        state: "public-regression-state"
      });
      const jar = new Map<string, string>();
      const firstAuthorization = await app.inject({
        method: "GET",
        url: `/oauth/authorize?${authorizationQuery.toString()}`,
        headers: CANONICAL_HEADERS
      });
      expect(firstAuthorization.statusCode).toBe(303);
      retainResponseCookies(jar, firstAuthorization.headers["set-cookie"]);
      const interactionPath = firstAuthorization.headers.location;
      expect(interactionPath).toMatch(/^\/oauth\/interaction\/[A-Za-z0-9_-]+$/);
      const interactionId = interactionPath?.split("/").at(-1);
      expect(interactionId).toBeDefined();

      const decision = await app.inject({
        method: "POST",
        url: interactionPath!,
        headers: {
          ...CANONICAL_HEADERS,
          cookie: `${requestCookies(jar)}; dbundle_session=local-test-session`
        },
        payload: {
          decision: "allow",
          product_scopes: requestedProductScopes
        }
      });
      expect(decision.statusCode).toBe(200);
      retainResponseCookies(jar, decision.headers["set-cookie"]);
      const continueUrl = new URL(decision.json<{ continue_url: string }>().continue_url);
      const completed = await app.inject({
        method: "GET",
        url: `${continueUrl.pathname}${continueUrl.search}`,
        headers: { ...CANONICAL_HEADERS, cookie: requestCookies(jar) }
      });
      expect(completed.statusCode).toBe(303);
      retainResponseCookies(jar, completed.headers["set-cookie"]);
      expect(providerGrantId).not.toBe("");
      memory.revokeNormalizedGrantKeepingLegacyProviderArtifact(providerGrantId);

      const secondAuthorization = await app.inject({
        method: "GET",
        url: `/oauth/authorize?${authorizationQuery.toString()}`,
        headers: { ...CANONICAL_HEADERS, cookie: requestCookies(jar) }
      });

      expect(secondAuthorization.statusCode).toBe(303);
      expect(secondAuthorization.headers.location).toMatch(
        /^\/oauth\/interaction\/[A-Za-z0-9_-]+$/
      );
    }
  );

  it("redirects browser interactions to the approved UI and keeps JSON decisions on the API origin", async () => {
    const describeInteraction = vi.fn(async () => ({
      interaction_id: "interaction_123",
      client_name: "ChatGPT and Codex" as const,
      publisher: "OpenAI" as const,
      organization_name: "Acme Engineering",
      identity_scopes: ["openid", "email"] as ["openid", "email"],
      product_scopes: ["debugbundle:projects:read"],
      reviewer_access_available: true
    }));
    const complete = vi.fn(async () => ({
      continueUrl: "https://api.debugbundle.com/oauth/authorize/resume"
    }));
    const resolveBrowserSession = vi.fn(async () => ({
      userId: "user_1",
      organizationId: "org_1",
      emailVerified: true
    }));
    const app = Fastify();
    apps.push(app);
    registerOpenAiOAuthHttpRoutes(
      app,
      {
        expectedHost: "api.debugbundle.com",
        provider,
        consentUiBaseUrl: "https://app.debugbundle.com",
        consentAccess: { describe: describeInteraction, complete }
      },
      { resolveBrowserSession }
    );

    const browser = await app.inject({
      method: "GET",
      url: "/oauth/interaction/interaction_123",
      headers: CANONICAL_HEADERS
    });
    expect(browser.statusCode).toBe(303);
    expect(browser.headers.location).toBe(
      "https://app.debugbundle.com/oauth/consent?interaction=interaction_123"
    );
    expect(describeInteraction).not.toHaveBeenCalled();

    const interaction = await app.inject({
      method: "GET",
      url: "/oauth/interaction/interaction_123",
      headers: {
        ...CANONICAL_HEADERS,
        accept: "application/json",
        cookie: "dbundle_session=secret"
      }
    });
    expect(interaction.statusCode).toBe(200);
    expect(interaction.headers["cache-control"]).toBe("no-store");
    expect(interaction.json()).toMatchObject({
      interaction: { interaction_id: "interaction_123", organization_name: "Acme Engineering" }
    });
    expect(resolveBrowserSession).toHaveBeenCalledWith("dbundle_session=secret");
    expect(describeInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        session: { userId: "user_1", organizationId: "org_1", emailVerified: true }
      })
    );

    const decision = await app.inject({
      method: "POST",
      url: "/oauth/interaction/interaction_123",
      headers: { ...CANONICAL_HEADERS, cookie: "dbundle_session=secret" },
      payload: {
        decision: "allow",
        product_scopes: ["debugbundle:projects:read"]
      }
    });
    expect(decision.statusCode).toBe(200);
    expect(decision.json()).toEqual({
      continue_url: "https://api.debugbundle.com/oauth/authorize/resume"
    });
    expect(complete).toHaveBeenCalledWith(
      expect.objectContaining({
        interactionId: "interaction_123",
        decision: "allow",
        productScopes: ["debugbundle:projects:read"],
        session: { userId: "user_1", organizationId: "org_1", emailVerified: true }
      })
    );
  });

  it("rate-limits consent interactions with bounded retry guidance", async () => {
    const claimRequest = vi.fn().mockResolvedValue({
      allowed: false,
      retry_after_ms: 4_200
    });
    const app = Fastify();
    apps.push(app);
    registerOpenAiOAuthHttpRoutes(
      app,
      {
        expectedHost: "api.debugbundle.com",
        provider,
        consentUiBaseUrl: "https://app.debugbundle.com",
        consentAccess: {
          describe: vi.fn(),
          complete: vi.fn()
        },
        rateLimiter: { claimRequest }
      },
      { resolveBrowserSession: vi.fn() }
    );

    const response = await app.inject({
      method: "GET",
      url: "/oauth/interaction/interaction_123",
      headers: CANONICAL_HEADERS
    });
    expect(response.statusCode).toBe(429);
    expect(response.headers["retry-after"]).toBe("5");
    expect(response.json()).toEqual({ error: "oauth_rate_limited" });
    expect(claimRequest).toHaveBeenCalledWith(
      expect.objectContaining({ bucket: "openai-oauth-consent-ip", limit: 10 })
    );
  });

  it("warns when the bounded reviewer credential is near expiry", async () => {
    const capture = captureLogger();
    const operationalMonitor = vi.fn();
    const app = Fastify({ loggerInstance: capture.logger });
    apps.push(app);
    registerOpenAiOAuthHttpRoutes(app, {
      expectedHost: "api.debugbundle.com",
      provider,
      operationalMonitor,
      reviewerCredentialExpiresAt: new Date(Date.now() + 10 * 24 * 60 * 60 * 1_000).toISOString()
    });

    await app.ready();
    await new Promise<void>((resolve) => setImmediate(resolve));

    const logs = capture.read();
    expect(logs).toContain("openai_reviewer_credential_expiring");
    expect(logs).toContain('"expired":false');
    expect(operationalMonitor).toHaveBeenCalledWith(
      expect.objectContaining({
        category: "reviewer_credential_expiring",
        milestone: "fourteen_days",
        expired: false
      })
    );
  });

  it("reports the next reviewer milestones without repeating a daily countdown", async () => {
    const day = 86_400_000;
    const expiry = new Date("2026-12-23T07:53:34.795Z").getTime();
    vi.useFakeTimers({
      toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"]
    });
    try {
      vi.setSystemTime(expiry - 8 * day);
      const monitor = vi.fn<OpenAiOperationalMonitor>();
      const app = Fastify();
      apps.push(app);
      registerOpenAiOAuthHttpRoutes(app, {
        expectedHost: "api.debugbundle.com",
        provider,
        operationalMonitor: monitor,
        reviewerCredentialExpiresAt: new Date(expiry).toISOString()
      });
      await app.ready();
      await vi.advanceTimersByTimeAsync(8 * day);
      expect(
        monitor.mock.calls.map(([signal]) =>
          signal.category === "reviewer_credential_expiring" ? signal.milestone : signal.category
        )
      ).toEqual(["fourteen_days", "seven_days", "one_day", "expired"]);
      await vi.advanceTimersByTimeAsync(day);
      expect(monitor).toHaveBeenCalledTimes(4);
      await app.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps reviewer access POST-only and relays only the bounded body credential", async () => {
    const complete = vi.fn(async () => ({
      continueUrl: "https://api.debugbundle.com/oauth/authorize/resume"
    }));
    const app = Fastify();
    apps.push(app);
    registerOpenAiOAuthHttpRoutes(app, {
      expectedHost: "api.debugbundle.com",
      provider,
      reviewerAccess: { complete }
    });

    const get = await app.inject({
      method: "GET",
      url: "/oauth/interaction/reviewer-flow/reviewer",
      headers: CANONICAL_HEADERS
    });
    expect(get.statusCode).toBe(405);
    expect(get.headers.allow).toBe("POST");

    const credential = "reviewer-credential-at-least-thirty-two-characters";
    const post = await app.inject({
      method: "POST",
      url: "/oauth/interaction/reviewer-flow/reviewer",
      headers: CANONICAL_HEADERS,
      payload: { credential }
    });
    expect(post.statusCode).toBe(200);
    expect(post.json()).toEqual({
      continue_url: "https://api.debugbundle.com/oauth/authorize/resume"
    });
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({ credential }));

    const queryCredential = await app.inject({
      method: "POST",
      url: `/oauth/interaction/reviewer-flow/reviewer?credential=${credential}`,
      headers: CANONICAL_HEADERS,
      payload: {}
    });
    expect(queryCredential.statusCode).toBe(400);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("serves provider discovery with exact RFC 9207, PKCE, and client-auth metadata", async () => {
    const app = createApp();
    const response = await app.inject({
      method: "GET",
      url: "/.well-known/oauth-authorization-server",
      headers: CANONICAL_HEADERS
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      issuer: "https://api.debugbundle.com",
      authorization_endpoint: "https://api.debugbundle.com/oauth/authorize",
      token_endpoint: "https://api.debugbundle.com/oauth/token",
      revocation_endpoint: "https://api.debugbundle.com/oauth/revoke",
      userinfo_endpoint: "https://api.debugbundle.com/oauth/userinfo",
      jwks_uri: "https://api.debugbundle.com/oauth/jwks.json",
      authorization_response_iss_parameter_supported: true,
      client_id_metadata_document_supported: true,
      token_endpoint_auth_methods_supported: ["private_key_jwt"],
      code_challenge_methods_supported: ["S256"],
      scopes_supported: ["openid", "email"]
    });
  });

  it("isolates the API host and fails closed when consent composition is unavailable", async () => {
    const app = createApp();
    const wrongHost = await app.inject({
      method: "GET",
      url: "/.well-known/oauth-authorization-server",
      headers: { ...CANONICAL_HEADERS, host: "mcp.debugbundle.test" }
    });
    expect(wrongHost.statusCode).toBe(421);

    const interaction = await app.inject({
      method: "GET",
      url: "/oauth/interaction/reviewer-flow",
      headers: CANONICAL_HEADERS
    });
    expect(interaction.statusCode).toBe(503);
    expect(interaction.json()).toEqual({ error: "oauth_consent_unavailable" });
  });

  it("relays bounded form posts to the provider without exposing protocol errors", async () => {
    const app = createApp();
    const response = await app.inject({
      method: "POST",
      url: "/oauth/token",
      headers: {
        ...CANONICAL_HEADERS,
        "content-type": "application/x-www-form-urlencoded"
      },
      payload: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: "https://chatgpt.com/oauth/client.json",
        code: "not-a-real-code",
        redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
        code_verifier: "a".repeat(64)
      }).toString()
    });

    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    expect(response.statusCode).toBeLessThanOrEqual(500);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body).not.toContain("not-a-real-code");
  });

  it("logs only bounded OAuth metadata and never codes, verifiers, assertions, or reviewer credentials", async () => {
    const capture = captureLogger();
    const operationalMonitor = vi.fn();
    const app = Fastify({ loggerInstance: capture.logger });
    apps.push(app);
    registerOpenAiOAuthHttpRoutes(app, {
      expectedHost: "api.debugbundle.com",
      provider,
      operationalMonitor,
      reviewerAccess: {
        complete: vi.fn(async () => {
          throw new Error("reviewer secret rejection detail");
        })
      }
    });

    const code = "oauth-code-secret-that-must-never-be-logged";
    const verifier = "oauth-verifier-secret-that-must-never-be-logged";
    const assertion = "oauth-client-assertion-that-must-never-be-logged";
    await app.inject({
      method: "POST",
      url: "/oauth/token",
      headers: {
        ...CANONICAL_HEADERS,
        "content-type": "application/x-www-form-urlencoded"
      },
      payload: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: "https://chatgpt.com/oauth/client.json",
        code,
        code_verifier: verifier,
        client_assertion: assertion,
        redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect"
      }).toString()
    });

    const reviewerCredential = "reviewer-credential-that-must-never-be-logged";
    await app.inject({
      method: "POST",
      url: "/oauth/interaction/reviewer-flow/reviewer",
      headers: CANONICAL_HEADERS,
      payload: { credential: reviewerCredential }
    });
    await new Promise<void>((resolve) => setImmediate(resolve));

    const logs = capture.read();
    expect(logs).toContain("openai_oauth_request");
    expect(logs).toContain('"endpoint":"/oauth/token"');
    expect(logs).toContain('"endpoint":"/oauth/interaction/:uid/reviewer"');
    expect(logs).not.toContain(code);
    expect(logs).not.toContain(verifier);
    expect(logs).not.toContain(assertion);
    expect(logs).not.toContain(reviewerCredential);
    expect(logs).not.toContain("reviewer secret rejection detail");
    expect(operationalMonitor).not.toHaveBeenCalled();
  });

  it("reports 5xx OAuth failures and admission pressure without alerting on routine 4xx traffic", async () => {
    const capture = captureLogger();
    const operationalMonitor = vi.fn();
    const app = Fastify({ loggerInstance: capture.logger });
    apps.push(app);
    registerOpenAiOAuthHttpRoutes(app, {
      expectedHost: "api.debugbundle.com",
      provider,
      operationalMonitor
    });

    const authorize400 = await app.inject({
      method: "GET",
      url: "/oauth/authorize",
      headers: CANONICAL_HEADERS
    });
    const userinfo401 = await app.inject({
      method: "GET",
      url: "/oauth/userinfo",
      headers: CANONICAL_HEADERS
    });
    const other404 = await app.inject({
      method: "GET",
      url: "/oauth/nonexistent",
      headers: CANONICAL_HEADERS
    });
    expect(authorize400.statusCode).toBeGreaterThanOrEqual(400);
    expect(authorize400.statusCode).toBeLessThan(500);
    expect(userinfo401.statusCode).toBe(401);
    expect(other404.statusCode).toBeGreaterThanOrEqual(400);
    expect(other404.statusCode).toBeLessThan(500);
    expect(operationalMonitor).not.toHaveBeenCalled();

    const logs = capture.read();
    expect(logs).toContain('"endpoint":"/oauth/authorize"');
    expect(logs).toContain('"endpoint":"/oauth/userinfo"');
    expect(logs).toContain('"endpoint":"/oauth/other"');

    // Rate-limited (429) and capacity-rejected (503) emit admission-pressure signals.
    const rateLimitedMonitor = vi.fn();
    const rateLimitedApp = Fastify();
    apps.push(rateLimitedApp);
    registerOpenAiOAuthHttpRoutes(rateLimitedApp, {
      expectedHost: "api.debugbundle.com",
      provider,
      operationalMonitor: rateLimitedMonitor,
      rateLimiter: {
        claimRequest: vi.fn(async () => ({
          allowed: false,
          retry_after_ms: 12_000
        }))
      }
    });
    const limited = await rateLimitedApp.inject({
      method: "POST",
      url: "/oauth/token",
      headers: CANONICAL_HEADERS
    });
    expect(limited.statusCode).toBe(429);
    expect(rateLimitedMonitor).toHaveBeenCalledWith({
      category: "oauth_admission_rejected",
      endpoint: "/oauth/token",
      status: 429,
      admission: "rate_limited"
    });

    const capacityMonitor = vi.fn();
    const capacityApp = Fastify();
    apps.push(capacityApp);
    registerOpenAiOAuthHttpRoutes(capacityApp, {
      expectedHost: "api.debugbundle.com",
      provider,
      maxConcurrentRequests: 0,
      operationalMonitor: capacityMonitor
    });
    const capacity = await capacityApp.inject({
      method: "POST",
      url: "/oauth/token",
      headers: CANONICAL_HEADERS
    });
    expect(capacity.statusCode).toBe(503);
    expect(capacityMonitor).toHaveBeenCalledWith({
      category: "oauth_admission_rejected",
      endpoint: "/oauth/token",
      status: 503,
      admission: "capacity_rejected"
    });

    // Coordination outage (503) and provider throw (500) still emit oauth_request_failure immediately.
    const coordinationMonitor = vi.fn();
    const coordinationApp = Fastify();
    apps.push(coordinationApp);
    registerOpenAiOAuthHttpRoutes(coordinationApp, {
      expectedHost: "api.debugbundle.com",
      provider,
      operationalMonitor: coordinationMonitor,
      rateLimiter: {
        claimRequest: vi.fn(async () => {
          throw new Error("redis unavailable");
        })
      }
    });
    const secretCode = "oauth-code-never-in-operational-signal";
    const coordination = await coordinationApp.inject({
      method: "POST",
      url: "/oauth/token",
      headers: {
        ...CANONICAL_HEADERS,
        "content-type": "application/x-www-form-urlencoded"
      },
      payload: new URLSearchParams({ code: secretCode }).toString()
    });
    expect(coordination.statusCode).toBe(503);
    expect(coordinationMonitor).toHaveBeenCalledWith({
      category: "oauth_request_failure",
      endpoint: "/oauth/token",
      status: 503,
      admission: "coordination_unavailable"
    });
    expect(JSON.stringify(coordinationMonitor.mock.calls)).not.toContain(secretCode);

    const providerErrorMonitor = vi.fn();
    const providerErrorApp = Fastify();
    apps.push(providerErrorApp);
    registerOpenAiOAuthHttpRoutes(providerErrorApp, {
      expectedHost: "api.debugbundle.com",
      provider: {
        callback: () => () => {
          throw new Error("unexpected provider failure");
        }
      } as unknown as Provider,
      operationalMonitor: providerErrorMonitor
    });
    const providerError = await providerErrorApp.inject({
      method: "POST",
      url: "/oauth/token",
      headers: CANONICAL_HEADERS
    });
    expect(providerError.statusCode).toBe(500);
    expect(providerErrorMonitor).toHaveBeenCalledWith({
      category: "oauth_request_failure",
      endpoint: "/oauth/token",
      status: 500,
      admission: "allowed"
    });
  });

  it("returns 400 oauth_interaction_invalid instead of 503 when an interaction cookie is missing or expired", async () => {
    const app = Fastify();
    apps.push(app);
    registerOpenAiOAuthHttpRoutes(
      app,
      {
        expectedHost: "api.debugbundle.com",
        provider,
        consentUiBaseUrl: "https://app.debugbundle.com",
        consentAccess: createOpenAiConsentAuthorization({
          provider,
          oauthStore: {
            createGrant: vi.fn(async () => "grant_1"),
            revokeGrant: vi.fn(async () => undefined),
            revokeGrantByProviderId: vi.fn(async () => false)
          },
          resolveOrganizationName: vi.fn(async () => "Acme Engineering")
        })
      },
      {
        resolveBrowserSession: vi.fn(async () => undefined)
      }
    );

    const described = await app.inject({
      method: "GET",
      url: "/oauth/interaction/missing-or-expired-interaction",
      headers: {
        ...CANONICAL_HEADERS,
        accept: "application/json"
      }
    });
    expect(described.statusCode).toBe(400);
    expect(described.json()).toEqual({ error: "oauth_interaction_invalid" });

    const completed = await app.inject({
      method: "POST",
      url: "/oauth/interaction/missing-or-expired-interaction",
      headers: CANONICAL_HEADERS,
      payload: { decision: "deny", product_scopes: [] }
    });
    expect(completed.statusCode).toBe(400);
    expect(completed.json()).toEqual({ error: "oauth_interaction_invalid" });
  });

  it("returns invalid_target instead of HTTP 500 when /oauth/authorize receives a disallowed resource", async () => {
    const pair = await generateKeyPair("RS256", { extractable: true });
    const privateJwk = await exportJWK(pair.privateKey);
    const memory = createInMemoryProviderAdapter();
    const monitor = vi.fn();
    const authorizationProvider = createOpenAiOidcProvider({
      adapter: memory.Adapter,
      cimdCache: {
        getOpenAiCimdResponse: vi.fn(async () => undefined),
        setOpenAiCimdResponse: vi.fn(async () => undefined)
      },
      jwks: { keys: [{ ...privateJwk, kid: "provider-key", alg: "RS256", use: "sig" }] },
      cookieKeys: [
        "new-cookie-key-at-least-thirty-two-bytes",
        "old-cookie-key-at-least-thirty-two-bytes"
      ],
      findVerifiedAccount: vi.fn(),
      claimClientAssertionJti: vi.fn(async () => true),
      resolveGrantClaims: vi.fn(),
      fetchImpl: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              client_id: "https://chatgpt.com/oauth/client.json",
              redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
              token_endpoint_auth_method: "private_key_jwt",
              grant_types: ["authorization_code", "refresh_token"],
              response_types: ["code"],
              client_name: "ChatGPT",
              token_endpoint_auth_signing_alg: "RS256",
              jwks_uri: "https://chatgpt.com/oauth/jwks.json"
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          )
      ) as typeof fetch
    });
    const app = Fastify();
    apps.push(app);
    registerOpenAiOAuthHttpRoutes(app, {
      expectedHost: "api.debugbundle.com",
      provider: authorizationProvider,
      operationalMonitor: monitor
    });
    const query = new URLSearchParams({
      client_id: "https://chatgpt.com/oauth/client.json",
      response_type: "code",
      redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
      scope: "openid email debugbundle:projects:read",
      resource: "https://mcp.debugbundle.com/mcp",
      code_challenge: "a".repeat(43),
      code_challenge_method: "S256",
      state: "disallowed-resource-state"
    });
    const response = await app.inject({
      method: "GET",
      url: `/oauth/authorize?${query.toString()}`,
      headers: CANONICAL_HEADERS
    });
    expect(response.statusCode).toBe(303);
    const redirected = new URL(response.headers.location!);
    expect(`${redirected.origin}${redirected.pathname}`).toBe(
      "https://chatgpt.com/connector_platform_oauth_redirect"
    );
    expect(redirected.searchParams.get("error")).toBe("invalid_target");
    expect(redirected.searchParams.get("state")).toBe("disallowed-resource-state");
    expect(monitor).not.toHaveBeenCalled();
  });
});
