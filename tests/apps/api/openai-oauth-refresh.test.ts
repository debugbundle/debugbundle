import { createHash, randomUUID } from "node:crypto";

import Fastify, { type FastifyInstance } from "fastify";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  OPENAI_CIMD_CLIENT_ID,
  OPENAI_MCP_RESOURCE,
  OPENAI_PRODUCTION_REDIRECT_URI,
  OPENAI_REFRESH_TOKEN_TTL_SECONDS,
  OPENAI_REVIEWER_GRANT_TTL_SECONDS,
  createOpenAiAccessTokenVerifier,
  createOpenAiOidcProvider
} from "../../../packages/auth/src/index.js";
import { createOpenAiConsentAuthorization } from "../../../apps/api/src/openai-consent-access.js";
import { registerOpenAiOAuthHttpRoutes } from "../../../apps/api/src/openai-oauth-http.js";

const CANONICAL_HEADERS = {
  host: "api.debugbundle.com",
  "x-forwarded-host": "api.debugbundle.com",
  "x-forwarded-proto": "https",
  "x-debugbundle-surface": "openai-oauth"
};
const DAY_MS = 24 * 60 * 60 * 1_000;
const USER_ID = "11111111-1111-4111-8111-111111111111";
const ORG_ID = "22222222-2222-4222-8222-222222222222";
const apps: FastifyInstance[] = [];

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

function retainCookies(jar: Map<string, string>, header: string | string[] | undefined): void {
  for (const value of header === undefined ? [] : Array.isArray(header) ? header : [header]) {
    const pair = value.split(";", 1)[0];
    if (!pair) continue;
    const sep = pair.indexOf("=");
    if (sep < 1) continue;
    const name = pair.slice(0, sep);
    const val = pair.slice(sep + 1);
    if (val.length === 0) jar.delete(name);
    else jar.set(name, val);
  }
}

function cookieHeader(jar: Map<string, string>): string {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

function createSlidingInMemoryAdapter(nonSlidingAccountIds: ReadonlySet<string> = new Set()) {
  const rows = new Map<string, { payload: Record<string, unknown>; expiresAtMs: number }>();
  const grants = new Map<
    string,
    {
      id: string;
      providerGrantId: string;
      userId: string;
      organizationId: string;
      expiresAtMs: number;
      revoked: boolean;
    }
  >();

  class Adapter {
    public constructor(private readonly model: string) {}

    public async upsert(
      id: string,
      payload: Record<string, unknown>,
      expiresIn: number
    ): Promise<void> {
      const nowMs = Date.now();
      rows.set(`${this.model}:${id}`, {
        payload: { ...payload },
        expiresAtMs: nowMs + expiresIn * 1_000
      });
      if (this.model === "RefreshToken") {
        const rotations = typeof payload["rotations"] === "number" ? payload["rotations"] : 0;
        const providerGrantId =
          typeof payload["grantId"] === "string" ? payload["grantId"] : undefined;
        const accountId =
          typeof payload["accountId"] === "string" ? payload["accountId"] : undefined;
        if (
          rotations > 0 &&
          providerGrantId !== undefined &&
          (accountId === undefined || !nonSlidingAccountIds.has(accountId))
        ) {
          const grantRecord = [...grants.values()].find(
            (g) => g.providerGrantId === providerGrantId && !g.revoked && g.expiresAtMs > nowMs
          );
          if (grantRecord !== undefined) {
            grantRecord.expiresAtMs = Math.max(grantRecord.expiresAtMs, nowMs + expiresIn * 1_000);
          }
          const providerGrant = rows.get(`Grant:${providerGrantId}`);
          if (providerGrant !== undefined && providerGrant.expiresAtMs > nowMs) {
            const currentExp =
              typeof providerGrant.payload["exp"] === "number" ? providerGrant.payload["exp"] : 0;
            const nextExp = Math.max(currentExp, Math.ceil(nowMs / 1_000) + Math.ceil(expiresIn));
            providerGrant.payload = { ...providerGrant.payload, exp: nextExp };
            providerGrant.expiresAtMs = Math.max(
              providerGrant.expiresAtMs,
              nowMs + expiresIn * 1_000
            );
          }
        }
      }
    }

    public async find(id: string): Promise<Record<string, unknown> | undefined> {
      const nowMs = Date.now();
      if (this.model === "Grant") {
        const grantRecord = [...grants.values()].find(
          (g) => g.providerGrantId === id && !g.revoked && g.expiresAtMs > nowMs
        );
        if (!grantRecord) return undefined;
      }
      const row = rows.get(`${this.model}:${id}`);
      return row !== undefined && row.expiresAtMs > nowMs ? { ...row.payload } : undefined;
    }

    public async findByUid(uid: string): Promise<Record<string, unknown> | undefined> {
      const nowMs = Date.now();
      return [...rows.entries()]
        .filter(([k, r]) => k.startsWith(`${this.model}:`) && r.expiresAtMs > nowMs)
        .map(([, r]) => r.payload)
        .find((p) => p["uid"] === uid);
    }

    public async findByUserCode(): Promise<Record<string, unknown> | undefined> {
      return undefined;
    }

    public async destroy(id: string): Promise<void> {
      rows.delete(`${this.model}:${id}`);
    }

    public async consume(id: string): Promise<void> {
      const row = rows.get(`${this.model}:${id}`);
      if (row) {
        row.payload = { ...row.payload, consumed: Math.floor(Date.now() / 1_000) };
      }
    }

    public async revokeByGrantId(grantId: string): Promise<void> {
      for (const grant of grants.values()) {
        if (grant.providerGrantId === grantId) {
          grant.revoked = true;
        }
      }
      for (const [k, r] of rows.entries()) {
        if (k === `Grant:${grantId}` || r.payload["grantId"] === grantId) {
          rows.delete(k);
        }
      }
    }
  }

  return {
    Adapter,
    grants,
    rows,
    createGrant(input: {
      providerGrantId: string;
      userId: string;
      organizationId: string;
      expiresAt: string;
    }): string {
      const id = randomUUID();
      grants.set(id, {
        id,
        providerGrantId: input.providerGrantId,
        userId: input.userId,
        organizationId: input.organizationId,
        expiresAtMs: Date.parse(input.expiresAt),
        revoked: false
      });
      return id;
    },
    resolveGrantClaims(providerGrantId: string) {
      const nowMs = Date.now();
      const g = [...grants.values()].find(
        (entry) =>
          entry.providerGrantId === providerGrantId && !entry.revoked && entry.expiresAtMs > nowMs
      );
      return g ? { grantId: g.id, organizationId: g.organizationId } : undefined;
    },
    isGrantActive(grantId: string): boolean {
      const g = grants.get(grantId);
      return g !== undefined && !g.revoked && g.expiresAtMs > Date.now();
    }
  };
}

async function createRefreshHarness(options: { nonSlidingAccountIds?: ReadonlySet<string> } = {}) {
  const serverKeyPair = await generateKeyPair("RS256", { extractable: true });
  const serverPrivateJwk = {
    ...(await exportJWK(serverKeyPair.privateKey)),
    kid: "server-key",
    alg: "RS256",
    use: "sig"
  };
  const clientKeyPair = await generateKeyPair("RS256", { extractable: true });
  const clientPublicJwk = {
    ...(await exportJWK(clientKeyPair.publicKey)),
    kid: "openai-client-key",
    alg: "RS256",
    use: "sig"
  };
  const nonSliding = options.nonSlidingAccountIds ?? new Set<string>();
  const memory = createSlidingInMemoryAdapter(nonSliding);
  const usedJtis = new Set<string>();
  const provider = createOpenAiOidcProvider({
    adapter: memory.Adapter,
    cimdCache: {
      getOpenAiCimdResponse: vi.fn(async () => undefined),
      setOpenAiCimdResponse: vi.fn(async () => undefined)
    },
    jwks: { keys: [serverPrivateJwk] },
    cookieKeys: [
      "new-cookie-key-at-least-thirty-two-bytes",
      "old-cookie-key-at-least-thirty-two-bytes"
    ],
    findVerifiedAccount: async () => ({
      userId: USER_ID,
      email: "owner@example.test",
      emailVerified: true
    }),
    claimClientAssertionJti: async ({ jti }) => {
      if (usedJtis.has(jti)) return false;
      usedJtis.add(jti);
      return true;
    },
    resolveGrantClaims: async (providerGrantId) => memory.resolveGrantClaims(providerGrantId),
    nonSlidingAccountIds: nonSliding,
    fetchImpl: (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url === OPENAI_CIMD_CLIENT_ID) {
        return new Response(
          JSON.stringify({
            client_id: OPENAI_CIMD_CLIENT_ID,
            redirect_uris: [OPENAI_PRODUCTION_REDIRECT_URI],
            token_endpoint_auth_method: "private_key_jwt",
            grant_types: ["authorization_code", "refresh_token"],
            response_types: ["code"],
            token_endpoint_auth_signing_alg: "RS256",
            jwks_uri: "https://chatgpt.com/oauth/jwks.json"
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url === "https://chatgpt.com/oauth/jwks.json") {
        return new Response(JSON.stringify({ keys: [clientPublicJwk] }), {
          status: 200,
          headers: { "content-type": "application/json" }
        });
      }
      throw new Error(`unexpected fetch: ${url}`);
    }) as typeof fetch
  });

  const consentAccess = createOpenAiConsentAuthorization({
    provider,
    oauthStore: {
      createGrant: async (input) => memory.createGrant(input),
      revokeGrant: async () => undefined,
      revokeGrantByProviderId: async () => false
    },
    resolveOrganizationName: async () => "Acme Engineering"
  });
  const app = Fastify();
  apps.push(app);
  registerOpenAiOAuthHttpRoutes(
    app,
    {
      expectedHost: "api.debugbundle.com",
      provider,
      consentAccess,
      consentUiBaseUrl: "https://app.debugbundle.com"
    },
    {
      resolveBrowserSession: async () => ({
        userId: USER_ID,
        organizationId: ORG_ID,
        emailVerified: true
      })
    }
  );
  const verifier = createOpenAiAccessTokenVerifier({
    jwks: { keys: [serverPrivateJwk] },
    isGrantActive: async (input) => memory.isGrantActive(input.grantId)
  });

  async function signClientAssertion(): Promise<string> {
    const now = Math.floor(Date.now() / 1_000);
    return new SignJWT({})
      .setProtectedHeader({ alg: "RS256", kid: "openai-client-key" })
      .setIssuer(OPENAI_CIMD_CLIENT_ID)
      .setSubject(OPENAI_CIMD_CLIENT_ID)
      .setAudience("https://api.debugbundle.com/oauth/token")
      .setIssuedAt(now)
      .setExpirationTime(now + 60)
      .setJti(randomUUID())
      .sign(clientKeyPair.privateKey);
  }

  async function authorizeAndExchange(): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    const codeVerifier = "v".repeat(64);
    const jar = new Map<string, string>();
    const authRes = await app.inject({
      method: "GET",
      url: `/oauth/authorize?${new URLSearchParams({
        client_id: OPENAI_CIMD_CLIENT_ID,
        response_type: "code",
        redirect_uri: OPENAI_PRODUCTION_REDIRECT_URI,
        scope: "openid email debugbundle:projects:read",
        resource: OPENAI_MCP_RESOURCE,
        code_challenge: pkceChallenge(codeVerifier),
        code_challenge_method: "S256",
        state: "state-1"
      }).toString()}`,
      headers: CANONICAL_HEADERS
    });
    expect(authRes.statusCode).toBe(303);
    retainCookies(jar, authRes.headers["set-cookie"]);

    const decisionRes = await app.inject({
      method: "POST",
      url: authRes.headers.location!,
      headers: { ...CANONICAL_HEADERS, cookie: cookieHeader(jar) },
      payload: { decision: "allow", product_scopes: ["debugbundle:projects:read"] }
    });
    expect(decisionRes.statusCode).toBe(200);
    retainCookies(jar, decisionRes.headers["set-cookie"]);

    const continueUrl = new URL(decisionRes.json<{ continue_url: string }>().continue_url);
    const resumeRes = await app.inject({
      method: "GET",
      url: `${continueUrl.pathname}${continueUrl.search}`,
      headers: { ...CANONICAL_HEADERS, cookie: cookieHeader(jar) }
    });
    expect(resumeRes.statusCode).toBe(303);
    const callbackUrl = new URL(resumeRes.headers.location!);
    const code = callbackUrl.searchParams.get("code")!;
    expect(code).toBeTruthy();

    const tokenRes = await app.inject({
      method: "POST",
      url: "/oauth/token",
      headers: {
        ...CANONICAL_HEADERS,
        "content-type": "application/x-www-form-urlencoded"
      },
      payload: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: OPENAI_CIMD_CLIENT_ID,
        code,
        redirect_uri: OPENAI_PRODUCTION_REDIRECT_URI,
        code_verifier: codeVerifier,
        client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
        client_assertion: await signClientAssertion()
      }).toString()
    });
    expect(tokenRes.statusCode).toBe(200);
    const body = tokenRes.json<{ access_token: string; refresh_token: string }>();
    return { accessToken: body.access_token, refreshToken: body.refresh_token };
  }

  async function refresh(refreshToken: string) {
    return app.inject({
      method: "POST",
      url: "/oauth/token",
      headers: {
        ...CANONICAL_HEADERS,
        "content-type": "application/x-www-form-urlencoded"
      },
      payload: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: OPENAI_CIMD_CLIENT_ID,
        refresh_token: refreshToken,
        resource: OPENAI_MCP_RESOURCE,
        client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
        client_assertion: await signClientAssertion()
      }).toString()
    });
  }

  return { app, memory, verifier, authorizeAndExchange, refresh };
}

describe("OpenAI OAuth sliding grant and refresh lifecycle", () => {
  it("keeps an active connection alive past 90 days and past 1 year via sliding refresh rotation, while expiring idle connections and revoking on reuse", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const startMs = Date.parse("2026-01-01T00:00:00.000Z");
    vi.setSystemTime(startMs);

    const harness = await createRefreshHarness();
    let { accessToken, refreshToken } = await harness.authorizeAndExchange();
    await expect(harness.verifier.verifyAccessToken(accessToken)).resolves.toMatchObject({
      clientId: OPENAI_CIMD_CLIENT_ID
    });

    // Simulate active use every 35 days for 420 days (> 90-day initial TTL and > 365-day cliff).
    let previousRefreshToken = refreshToken;
    let rotatedCount = 0;
    for (let step = 1; step <= 12; step += 1) {
      vi.setSystemTime(startMs + step * 35 * DAY_MS);
      const res = await harness.refresh(refreshToken);
      expect(res.statusCode).toBe(200);
      const body = res.json<{ access_token: string; refresh_token?: string }>();
      expect(body.refresh_token).toBeDefined();
      expect(body.refresh_token).not.toBe(refreshToken);
      previousRefreshToken = refreshToken;
      refreshToken = body.refresh_token!;
      accessToken = body.access_token;
      rotatedCount += 1;
      await expect(harness.verifier.verifyAccessToken(accessToken)).resolves.toMatchObject({
        clientId: OPENAI_CIMD_CLIENT_ID
      });
    }
    expect(rotatedCount).toBe(12);

    // Replaying the previous rotated refresh token must fail closed and revoke the grant.
    const replay = await harness.refresh(previousRefreshToken);
    expect(replay.statusCode).toBe(400);
    await expect(harness.verifier.verifyAccessToken(accessToken)).rejects.toThrow(
      "openai_access_token_invalid"
    );
    const afterReuse = await harness.refresh(refreshToken);
    expect(afterReuse.statusCode).toBe(400);
  });

  it("expires an idle grant after the 90-day inactivity window", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const startMs = Date.parse("2026-01-01T00:00:00.000Z");
    vi.setSystemTime(startMs);

    const harness = await createRefreshHarness();
    const { refreshToken } = await harness.authorizeAndExchange();

    vi.setSystemTime(startMs + OPENAI_REFRESH_TOKEN_TTL_SECONDS * 1_000 + 60_000);
    const res = await harness.refresh(refreshToken);
    expect(res.statusCode).toBe(400);
  });

  it("self-heals an existing grant whose expiry trails its current refresh token", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const startMs = Date.parse("2026-01-01T00:00:00.000Z");
    vi.setSystemTime(startMs);

    const harness = await createRefreshHarness();
    const { refreshToken } = await harness.authorizeAndExchange();

    // Simulate a legacy pre-fix grant expiring in 5 days while refresh token has 25 days left.
    const [grant] = [...harness.memory.grants.values()];
    expect(grant).toBeDefined();
    const legacyGrantExpiryMs = startMs + 5 * DAY_MS;
    grant!.expiresAtMs = legacyGrantExpiryMs;
    const providerGrantRow = harness.memory.rows.get(`Grant:${grant!.providerGrantId}`);
    expect(providerGrantRow).toBeDefined();
    providerGrantRow!.expiresAtMs = legacyGrantExpiryMs;
    providerGrantRow!.payload = {
      ...providerGrantRow!.payload,
      exp: Math.floor(legacyGrantExpiryMs / 1_000)
    };

    // Refresh on Day 2 (well below 33% threshold): must self-heal by rotating and extending grant.
    vi.setSystemTime(startMs + 2 * DAY_MS);
    const healed = await harness.refresh(refreshToken);
    expect(healed.statusCode).toBe(200);
    const healedBody = healed.json<{ refresh_token?: string }>();
    expect(healedBody.refresh_token).toBeDefined();
    expect(healedBody.refresh_token).not.toBe(refreshToken);
    expect(grant!.expiresAtMs).toBeGreaterThan(startMs + 85 * DAY_MS);

    // Day 10 (past old 5-day cliff) still works seamlessly.
    vi.setSystemTime(startMs + 10 * DAY_MS);
    const later = await harness.refresh(healedBody.refresh_token!);
    expect(later.statusCode).toBe(200);
  });

  it("keeps non-sliding reviewer grants bounded to their 30-day ceiling", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const startMs = Date.parse("2026-01-01T00:00:00.000Z");
    vi.setSystemTime(startMs);

    const harness = await createRefreshHarness({
      nonSlidingAccountIds: new Set([USER_ID])
    });
    const { refreshToken } = await harness.authorizeAndExchange();
    const [grant] = [...harness.memory.grants.values()];
    grant!.expiresAtMs = startMs + OPENAI_REVIEWER_GRANT_TTL_SECONDS * 1_000;

    // Day 20 works, Day 31 fails closed even after prior activity.
    vi.setSystemTime(startMs + 20 * DAY_MS);
    expect((await harness.refresh(refreshToken)).statusCode).toBe(200);

    vi.setSystemTime(startMs + 31 * DAY_MS);
    expect((await harness.refresh(refreshToken)).statusCode).toBe(400);
  });
});
