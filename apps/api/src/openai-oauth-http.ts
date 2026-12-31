import { createReviewerExpirySchedule } from "../../../packages/auth/src/reviewer-expiry.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { PassThrough } from "node:stream";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type Provider from "oidc-provider";
import { z } from "zod";
import {
  OPENAI_HOSTED_MCP_SCOPES,
  OPENAI_MCP_ISSUER
} from "../../../packages/auth/src/openai-oauth-constants.js";
import {
  UNIFIED_MCP_ENDPOINT,
  mergeUnifiedAuthorizationServerMetadata
} from "../../../packages/auth/src/index.js";
import type { OpenAiOAuthStore } from "../../../packages/storage/src/index.js";

import {
  createCustomOAuthHandlers,
  shouldDispatchUnifiedCustomOAuth,
  type CustomOAuthHttpOptions
} from "./custom-oauth-http.js";

import type { OpenAiConsentAuthorization, OpenAiConsentSession } from "./openai-consent-access.js";
import type { OpenAiReviewerAuthorization } from "./openai-reviewer-access.js";
import {
  claimOpenAiRateLimits,
  pseudonymousOpenAiSubject,
  type OpenAiRequestRateLimiter
} from "./openai-rate-limits.js";
import {
  reportOpenAiOperationalSignal,
  type OpenAiOAuthAdmission,
  type OpenAiOAuthEndpoint,
  type OpenAiOperationalMonitor
} from "./openai-operational-monitoring.js";

export interface OpenAiOAuthHttpOptions {
  expectedHost: string;
  provider: Provider;
  rateLimiter?: OpenAiRequestRateLimiter;
  reviewerAccess?: OpenAiReviewerAuthorization;
  reviewerCredentialExpiresAt?: string;
  consentAccess?: OpenAiConsentAuthorization;
  consentUiBaseUrl?: string;
  connectionStore?: Pick<OpenAiOAuthStore, "listConnectionsForUser" | "revokeConnectionForUser">;
  maxConcurrentRequests?: number;
  operationalMonitor?: OpenAiOperationalMonitor;
  unifiedCustomOAuth?: CustomOAuthHttpOptions;
}

export interface OpenAiOAuthHttpDependencies {
  resolveBrowserSession(
    cookieHeader: string | undefined
  ): Promise<OpenAiConsentSession | undefined>;
}

const ReviewerAccessBodySchema = z.object({ credential: z.string().min(32).max(512) }).strict();
const ConsentDecisionBodySchema = z
  .object({
    decision: z.enum(["allow", "deny"]),
    product_scopes: z.array(z.enum(OPENAI_HOSTED_MCP_SCOPES)).max(OPENAI_HOSTED_MCP_SCOPES.length)
  })
  .strict();
const InteractionParamsSchema = z
  .object({
    uid: z
      .string()
      .min(8)
      .max(256)
      .regex(/^[A-Za-z0-9_-]+$/)
  })
  .strict();

function requireCanonicalApiHost(
  request: FastifyRequest,
  reply: FastifyReply,
  expectedHost: string
): boolean {
  const forwardedHost = request.headers["x-forwarded-host"];
  const forwardedProto = request.headers["x-forwarded-proto"];
  if (
    request.headers.host !== expectedHost ||
    forwardedHost !== expectedHost ||
    forwardedProto !== "https" ||
    request.headers["x-debugbundle-surface"] !== "openai-oauth" ||
    request.headers.forwarded !== undefined
  ) {
    void reply.status(421).send({ error: "canonical_host_required" });
    return false;
  }
  return true;
}

function captureProviderDiscovery(
  provider: Provider,
  request: IncomingMessage
): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const headers = new Map<string, string | number | readonly string[]>();
    const capture = new PassThrough();
    let statusCode = 200;
    let headersSent = false;
    let settled = false;
    const finish = (): void => {
      if (!settled) {
        settled = true;
        resolve({ statusCode, body: Buffer.concat(chunks).toString("utf8") });
      }
    };
    capture.on("data", (chunk: Buffer | string) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    capture.once("finish", finish);
    capture.once("end", finish);
    capture.once("error", (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
    Object.defineProperties(capture, {
      statusCode: {
        get: () => statusCode,
        set: (value: number) => {
          statusCode = value;
        }
      },
      statusMessage: { value: "", writable: true },
      headersSent: { get: () => headersSent },
      setHeader: {
        value: (name: string, value: string | number | readonly string[]) => {
          headers.set(name.toLowerCase(), value);
        }
      },
      getHeader: { value: (name: string) => headers.get(name.toLowerCase()) },
      getHeaders: { value: () => Object.fromEntries(headers.entries()) },
      getHeaderNames: { value: () => [...headers.keys()] },
      hasHeader: { value: (name: string) => headers.has(name.toLowerCase()) },
      removeHeader: { value: (name: string) => headers.delete(name.toLowerCase()) },
      flushHeaders: {
        value: () => {
          headersSent = true;
        }
      },
      writeHead: {
        value: (
          code: number,
          reasonOrHeaders?: string | Record<string, string | number | readonly string[]>,
          maybeHeaders?: Record<string, string | number | readonly string[]>
        ) => {
          statusCode = code;
          headersSent = true;
          const headerObj = typeof reasonOrHeaders === "object" ? reasonOrHeaders : maybeHeaders;
          if (headerObj !== undefined) {
            for (const [key, value] of Object.entries(headerObj)) {
              headers.set(key.toLowerCase(), value);
            }
          }
          return capture;
        }
      }
    });
    try {
      provider.callback()(request, capture as unknown as ServerResponse);
    } catch (error) {
      if (!settled) {
        settled = true;
        reject(error instanceof Error ? error : new Error("oauth_provider_request_failed"));
      }
    }
  });
}

function relayProviderRequest(
  provider: Provider,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const complete = (): void => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    response.once("finish", complete);
    response.once("close", complete);
    try {
      provider.callback()(request, response);
    } catch (error) {
      reject(error instanceof Error ? error : new Error("oauth_provider_request_failed"));
    }
  });
}

function buildProviderRequest(request: FastifyRequest): IncomingMessage {
  if (!Buffer.isBuffer(request.body)) {
    return request.raw;
  }

  const relay = new PassThrough();
  Object.defineProperties(relay, {
    headers: { value: request.headers },
    rawHeaders: { value: request.raw.rawHeaders },
    method: { value: request.method },
    url: { value: request.raw.url },
    httpVersion: { value: request.raw.httpVersion },
    httpVersionMajor: { value: request.raw.httpVersionMajor },
    httpVersionMinor: { value: request.raw.httpVersionMinor },
    socket: { value: request.raw.socket }
  });
  relay.end(request.body);
  return relay as unknown as IncomingMessage;
}

function parseOAuthForm(request: FastifyRequest): URLSearchParams {
  return new URLSearchParams(Buffer.isBuffer(request.body) ? request.body.toString("utf8") : "");
}

function oauthEndpoint(request: FastifyRequest): OpenAiOAuthEndpoint {
  const pathname = new URL(request.raw.url ?? "/", "https://api.debugbundle.com").pathname;
  const known = new Set<string>([
    "/.well-known/oauth-authorization-server",
    "/.well-known/openid-configuration",
    "/oauth/authorize",
    "/oauth/token",
    "/oauth/revoke",
    "/oauth/userinfo",
    "/oauth/jwks.json",
    "/oauth/reviewer/access"
  ]);
  return known.has(pathname)
    ? (pathname as OpenAiOAuthEndpoint)
    : pathname.startsWith("/oauth/interaction/")
      ? pathname.endsWith("/reviewer")
        ? "/oauth/interaction/:uid/reviewer"
        : "/oauth/interaction/:uid"
      : "/oauth/other";
}

function oauthClientKey(request: FastifyRequest): string | undefined {
  const url = new URL(request.raw.url ?? "/", "https://api.debugbundle.com");
  const form = parseOAuthForm(request);
  const clientId = url.searchParams.get("client_id") ?? form.get("client_id");
  return clientId === null ? undefined : pseudonymousOpenAiSubject("client", clientId);
}

type OpenAiOAuthTelemetryInput = {
  outcome: "success" | "failure";
  status: number;
  durationMs: number;
  admission: OpenAiOAuthAdmission;
  clientKey?: string;
};

function logOAuthRequest(
  request: FastifyRequest,
  input: OpenAiOAuthTelemetryInput,
  monitor?: OpenAiOperationalMonitor
): void {
  const endpoint = oauthEndpoint(request);
  request.log.info(
    {
      event: "openai_oauth_request",
      request_id: request.id,
      endpoint,
      ...(input.clientKey === undefined ? {} : { client_key: input.clientKey }),
      outcome: input.outcome,
      status: input.status,
      duration_ms: Math.max(0, Math.round(input.durationMs)),
      admission: input.admission
    },
    "openai_oauth_request"
  );
  if (input.outcome !== "failure") {
    return;
  }
  if (input.admission === "capacity_rejected" || input.admission === "rate_limited") {
    reportOpenAiOperationalSignal(monitor, {
      category: "oauth_admission_rejected",
      endpoint,
      status: input.status,
      admission: input.admission
    });
    return;
  }
  // Routine client 4xx responses (invalid params, expired tokens, unauthenticated
  // userinfo probes, unknown /oauth/* paths, wrong host) stay in structured logs
  // without opening high-severity operational incidents.
  if (input.status < 500) {
    return;
  }
  reportOpenAiOperationalSignal(monitor, {
    category: "oauth_request_failure",
    endpoint,
    status: input.status,
    admission: input.admission
  });
}

function registerReviewerExpiryMonitor(
  app: FastifyInstance,
  expiresAt: string,
  monitor?: OpenAiOperationalMonitor
): void {
  const schedule = createReviewerExpirySchedule(expiresAt);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const emit = (): void => {
    const now = Date.now();
    const { reminder, nextAt } = schedule(now);
    if (reminder) {
      app.log[reminder.expired ? "error" : "warn"](
        {
          event: "openai_reviewer_credential_expiring",
          remaining_days: reminder.remainingDays,
          milestone: reminder.milestone,
          expired: reminder.expired
        },
        "openai_reviewer_credential_expiring"
      );
      reportOpenAiOperationalSignal(monitor, {
        category: "reviewer_credential_expiring",
        ...reminder
      });
    }
    if (nextAt !== undefined) {
      // Recheck long waits periodically to tolerate wall-clock adjustments.
      timer = setTimeout(emit, Math.min(nextAt - now, 6 * 60 * 60 * 1_000));
      timer.unref();
    }
  };
  app.addHook("onReady", () => emit());
  app.addHook("onClose", () => clearTimeout(timer));
}

function oauthRateLimitClaims(request: FastifyRequest): Array<{
  bucket: string;
  subject: string;
  limit: number;
}> {
  const url = new URL(request.raw.url ?? "/", "https://api.debugbundle.com");
  const claims = [
    {
      bucket: "openai-oauth-ip",
      subject: pseudonymousOpenAiSubject("ip", request.ip),
      limit: 120
    },
    { bucket: "openai-oauth-global", subject: "global", limit: 2_000 }
  ];
  if (url.pathname === "/oauth/authorize") {
    const clientId = url.searchParams.get("client_id") ?? "missing";
    const session = request.headers.cookie ?? request.ip;
    claims.push({
      bucket: "openai-oauth-authorize-session-client",
      subject: pseudonymousOpenAiSubject("authorize", `${session}:${clientId}`),
      limit: 30
    });
  }
  if (url.pathname === "/oauth/token") {
    const form = parseOAuthForm(request);
    const clientId = form.get("client_id") ?? "missing";
    const credentialKey = form.get("code") ?? form.get("refresh_token") ?? "missing";
    claims.push(
      {
        bucket: "openai-oauth-token-client",
        subject: pseudonymousOpenAiSubject("client", clientId),
        limit: 30
      },
      {
        bucket: "openai-oauth-token-credential",
        subject: pseudonymousOpenAiSubject("credential", credentialKey),
        limit: 5
      }
    );
  }
  return claims;
}

export function registerOpenAiOAuthHttpRoutes(
  app: FastifyInstance,
  options: OpenAiOAuthHttpOptions,
  dependencies?: OpenAiOAuthHttpDependencies
): void {
  const maxConcurrentRequests = options.maxConcurrentRequests ?? 16;
  let activeRequests = 0;
  const unifiedHandlers =
    options.unifiedCustomOAuth === undefined
      ? undefined
      : createCustomOAuthHandlers(options.unifiedCustomOAuth, {
          issuer: OPENAI_MCP_ISSUER,
          defaultResource: UNIFIED_MCP_ENDPOINT,
          requiredSurface: "openai-oauth"
        });
  const recordOAuthRequest = (request: FastifyRequest, input: OpenAiOAuthTelemetryInput): void =>
    logOAuthRequest(request, input, options.operationalMonitor);

  if (options.reviewerCredentialExpiresAt !== undefined) {
    registerReviewerExpiryMonitor(
      app,
      options.reviewerCredentialExpiresAt,
      options.operationalMonitor
    );
  }

  async function admitConsentInteraction(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<boolean> {
    try {
      const rate = await claimOpenAiRateLimits({
        limiter: options.rateLimiter,
        ip: request.ip,
        claims: [
          {
            bucket: "openai-oauth-consent-ip",
            subject: pseudonymousOpenAiSubject("ip", request.ip),
            limit: 10
          },
          {
            bucket: "openai-oauth-consent-session-client",
            subject: pseudonymousOpenAiSubject("consent", request.headers.cookie ?? request.ip),
            limit: 30
          },
          { bucket: "openai-oauth-consent-global", subject: "global", limit: 2_000 }
        ]
      });
      if (rate.allowed) {
        return true;
      }
      await reply
        .header("Retry-After", String(rate.retryAfterSeconds))
        .status(429)
        .send({ error: "oauth_rate_limited" });
      return false;
    } catch {
      await reply.status(503).send({ error: "oauth_coordination_unavailable" });
      return false;
    }
  }

  app.addContentTypeParser("application/x-www-form-urlencoded", (request, payload, done) => {
    void request;
    const chunks: Buffer[] = [];
    payload.on("data", (chunk: Buffer | string) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    payload.once("end", () => done(null, Buffer.concat(chunks)));
    payload.once("error", done);
  });

  const relay = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const startedAt = performance.now();
    const clientKey = oauthClientKey(request);
    if (!requireCanonicalApiHost(request, reply, options.expectedHost)) {
      recordOAuthRequest(request, {
        outcome: "failure",
        status: 421,
        durationMs: performance.now() - startedAt,
        admission: "canonical_host_rejected",
        ...(clientKey === undefined ? {} : { clientKey })
      });
      return;
    }
    if (unifiedHandlers !== undefined) {
      const pathname = new URL(request.raw.url ?? "/", "https://api.debugbundle.com").pathname;
      const form = parseOAuthForm(request);
      if (shouldDispatchUnifiedCustomOAuth(request, pathname, form)) {
        if (pathname === "/oauth/authorize") {
          await unifiedHandlers.handleAuthorize(request, reply);
          return;
        }
        if (pathname === "/oauth/token") {
          await unifiedHandlers.handleToken(request, reply);
          return;
        }
        if (pathname === "/oauth/revoke") {
          await unifiedHandlers.handleRevoke(request, reply);
          return;
        }
      }
    }
    try {
      const rate = await claimOpenAiRateLimits({
        limiter: options.rateLimiter,
        ip: request.ip,
        claims: oauthRateLimitClaims(request)
      });
      if (!rate.allowed) {
        recordOAuthRequest(request, {
          outcome: "failure",
          status: 429,
          durationMs: performance.now() - startedAt,
          admission: "rate_limited",
          ...(clientKey === undefined ? {} : { clientKey })
        });
        await reply
          .header("Retry-After", String(rate.retryAfterSeconds))
          .status(429)
          .send({ error: "oauth_rate_limited" });
        return;
      }
    } catch {
      recordOAuthRequest(request, {
        outcome: "failure",
        status: 503,
        durationMs: performance.now() - startedAt,
        admission: "coordination_unavailable",
        ...(clientKey === undefined ? {} : { clientKey })
      });
      await reply.status(503).send({ error: "oauth_coordination_unavailable" });
      return;
    }
    if (activeRequests >= maxConcurrentRequests) {
      recordOAuthRequest(request, {
        outcome: "failure",
        status: 503,
        durationMs: performance.now() - startedAt,
        admission: "capacity_rejected",
        ...(clientKey === undefined ? {} : { clientKey })
      });
      await reply.status(503).send({ error: "oauth_capacity_unavailable" });
      return;
    }
    activeRequests += 1;
    try {
      reply.hijack();
      await relayProviderRequest(options.provider, buildProviderRequest(request), reply.raw);
      recordOAuthRequest(request, {
        outcome: reply.raw.statusCode >= 400 ? "failure" : "success",
        status: reply.raw.statusCode,
        durationMs: performance.now() - startedAt,
        admission: "allowed",
        ...(clientKey === undefined ? {} : { clientKey })
      });
    } catch {
      if (!reply.raw.headersSent) {
        reply.raw.statusCode = 500;
        reply.raw.setHeader("content-type", "application/json; charset=utf-8");
        reply.raw.end(JSON.stringify({ error: "oauth_provider_error" }));
      }
      recordOAuthRequest(request, {
        outcome: "failure",
        status: reply.raw.statusCode >= 500 ? reply.raw.statusCode : 500,
        durationMs: performance.now() - startedAt,
        admission: "allowed",
        ...(clientKey === undefined ? {} : { clientKey })
      });
    } finally {
      activeRequests -= 1;
    }
  };

  const discoveryHandler = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (unifiedHandlers === undefined) {
      await relay(request, reply);
      return;
    }
    const startedAt = performance.now();
    if (!requireCanonicalApiHost(request, reply, options.expectedHost)) {
      recordOAuthRequest(request, {
        outcome: "failure",
        status: 421,
        durationMs: performance.now() - startedAt,
        admission: "canonical_host_rejected"
      });
      return;
    }
    try {
      const rate = await claimOpenAiRateLimits({
        limiter: options.rateLimiter,
        ip: request.ip,
        claims: oauthRateLimitClaims(request)
      });
      if (!rate.allowed) {
        recordOAuthRequest(request, {
          outcome: "failure",
          status: 429,
          durationMs: performance.now() - startedAt,
          admission: "rate_limited"
        });
        await reply
          .header("Retry-After", String(rate.retryAfterSeconds))
          .status(429)
          .send({ error: "oauth_rate_limited" });
        return;
      }
    } catch {
      recordOAuthRequest(request, {
        outcome: "failure",
        status: 503,
        durationMs: performance.now() - startedAt,
        admission: "coordination_unavailable"
      });
      await reply.status(503).send({ error: "oauth_coordination_unavailable" });
      return;
    }
    if (activeRequests >= maxConcurrentRequests) {
      recordOAuthRequest(request, {
        outcome: "failure",
        status: 503,
        durationMs: performance.now() - startedAt,
        admission: "capacity_rejected"
      });
      await reply.status(503).send({ error: "oauth_capacity_unavailable" });
      return;
    }
    activeRequests += 1;
    try {
      const captured = await captureProviderDiscovery(
        options.provider,
        buildProviderRequest(request)
      );
      if (captured.statusCode !== 200) {
        await reply.status(captured.statusCode).send(captured.body);
        recordOAuthRequest(request, {
          outcome: "failure",
          status: captured.statusCode,
          durationMs: performance.now() - startedAt,
          admission: "allowed"
        });
        return;
      }
      const parsed = JSON.parse(captured.body) as Record<string, unknown>;
      await reply
        .header("Cache-Control", "public, max-age=300")
        .send(mergeUnifiedAuthorizationServerMetadata(parsed));
      recordOAuthRequest(request, {
        outcome: "success",
        status: 200,
        durationMs: performance.now() - startedAt,
        admission: "allowed"
      });
    } catch {
      await reply.status(500).send({ error: "oauth_provider_error" });
      recordOAuthRequest(request, {
        outcome: "failure",
        status: 500,
        durationMs: performance.now() - startedAt,
        admission: "allowed"
      });
    } finally {
      activeRequests -= 1;
    }
  };

  app.get("/.well-known/oauth-authorization-server", discoveryHandler);
  app.get("/.well-known/openid-configuration", discoveryHandler);
  if (unifiedHandlers !== undefined) {
    app.post("/oauth/register", unifiedHandlers.handleRegister);
  }

  app.route({
    method: ["GET", "PUT", "PATCH", "DELETE"],
    url: "/oauth/interaction/:uid/reviewer",
    handler: async (request, reply) => {
      if (!requireCanonicalApiHost(request, reply, options.expectedHost)) {
        return;
      }
      if (options.reviewerAccess === undefined) {
        return reply.status(404).send({ error: "not_found" });
      }
      return reply.header("Allow", "POST").status(405).send({ error: "method_not_allowed" });
    }
  });
  app.post("/oauth/interaction/:uid/reviewer", async (request, reply) => {
    const startedAt = performance.now();
    if (!requireCanonicalApiHost(request, reply, options.expectedHost)) {
      recordOAuthRequest(request, {
        outcome: "failure",
        status: 421,
        durationMs: performance.now() - startedAt,
        admission: "canonical_host_rejected"
      });
      return;
    }
    if (options.reviewerAccess === undefined) {
      return reply.status(404).send({ error: "not_found" });
    }
    const params = InteractionParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(400).send({ error: "invalid_payload" });
    }
    const parsed = ReviewerAccessBodySchema.safeParse(request.body);
    if (!parsed.success) {
      recordOAuthRequest(request, {
        outcome: "failure",
        status: 400,
        durationMs: performance.now() - startedAt,
        admission: "invalid_payload"
      });
      return reply.status(400).send({ error: "invalid_payload" });
    }
    try {
      const rate = await claimOpenAiRateLimits({
        limiter: options.rateLimiter,
        ip: request.ip,
        claims: [
          {
            bucket: "openai-reviewer-ip",
            subject: pseudonymousOpenAiSubject("ip", request.ip),
            limit: 10
          },
          {
            bucket: "openai-reviewer-credential",
            subject: pseudonymousOpenAiSubject("reviewer", parsed.data.credential),
            limit: 5
          },
          { bucket: "openai-reviewer-global", subject: "global", limit: 30 }
        ]
      });
      if (!rate.allowed) {
        recordOAuthRequest(request, {
          outcome: "failure",
          status: 429,
          durationMs: performance.now() - startedAt,
          admission: "rate_limited",
          clientKey: pseudonymousOpenAiSubject("reviewer", parsed.data.credential)
        });
        return reply
          .header("Retry-After", String(rate.retryAfterSeconds))
          .status(429)
          .send({ error: "openai_reviewer_rate_limited" });
      }
    } catch {
      recordOAuthRequest(request, {
        outcome: "failure",
        status: 503,
        durationMs: performance.now() - startedAt,
        admission: "coordination_unavailable",
        clientKey: pseudonymousOpenAiSubject("reviewer", parsed.data.credential)
      });
      return reply.status(503).send({ error: "oauth_coordination_unavailable" });
    }

    try {
      const completed = await options.reviewerAccess.complete({
        interactionId: params.data.uid,
        credential: parsed.data.credential,
        request: request.raw,
        response: reply.raw
      });
      await reply.header("Cache-Control", "no-store").send({
        continue_url: completed.continueUrl
      });
      recordOAuthRequest(request, {
        outcome: "success",
        status: 200,
        durationMs: performance.now() - startedAt,
        admission: "allowed",
        clientKey: pseudonymousOpenAiSubject("reviewer", parsed.data.credential)
      });
    } catch {
      await reply.status(401).send({ error: "openai_reviewer_access_denied" });
      recordOAuthRequest(request, {
        outcome: "failure",
        status: 401,
        durationMs: performance.now() - startedAt,
        admission: "credential_rejected",
        clientKey: pseudonymousOpenAiSubject("reviewer", parsed.data.credential)
      });
    }
  });

  app.route({
    method: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    url: "/oauth/reviewer/access",
    handler: async (_request, reply) => reply.status(404).send({ error: "not_found" })
  });

  app.get("/oauth/interaction/:uid", async (request, reply) => {
    if (!requireCanonicalApiHost(request, reply, options.expectedHost)) {
      return;
    }
    if (options.consentAccess === undefined || dependencies === undefined) {
      return reply.status(503).send({ error: "oauth_consent_unavailable" });
    }
    const params = InteractionParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(400).send({ error: "oauth_interaction_invalid" });
    }
    if (!(await admitConsentInteraction(request, reply))) {
      return;
    }
    const accept = request.headers.accept ?? "";
    if (!accept.includes("application/json")) {
      if (options.consentUiBaseUrl === undefined) {
        return reply.status(503).send({ error: "oauth_consent_unavailable" });
      }
      const destination = new URL("/oauth/consent", options.consentUiBaseUrl);
      destination.searchParams.set("interaction", params.data.uid);
      return reply.header("Cache-Control", "no-store").redirect(destination.toString(), 303);
    }
    try {
      const session = await dependencies.resolveBrowserSession(request.headers.cookie);
      const interaction = await options.consentAccess.describe({
        request: request.raw,
        response: reply.raw,
        ...(session === undefined ? {} : { session })
      });
      if (interaction.interaction_id !== params.data.uid) {
        return reply.status(400).send({ error: "oauth_interaction_invalid" });
      }
      return reply.header("Cache-Control", "no-store").send({ interaction });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message === "openai_consent_session_invalid") {
        return reply.status(401).send({ error: "invalid_session" });
      }
      if (
        message === "openai_consent_session_mismatch" ||
        message === "openai_consent_organization_unavailable"
      ) {
        return reply.status(403).send({ error: "oauth_consent_forbidden" });
      }
      if (message === "openai_authorization_interaction_invalid") {
        return reply.status(400).send({ error: "oauth_interaction_invalid" });
      }
      return reply.status(503).send({ error: "oauth_consent_unavailable" });
    }
  });

  app.post("/oauth/interaction/:uid", async (request, reply) => {
    if (!requireCanonicalApiHost(request, reply, options.expectedHost)) {
      return;
    }
    if (options.consentAccess === undefined || dependencies === undefined) {
      return reply.status(503).send({ error: "oauth_consent_unavailable" });
    }
    const params = InteractionParamsSchema.safeParse(request.params);
    const body = ConsentDecisionBodySchema.safeParse(request.body);
    if (!params.success || !body.success) {
      return reply.status(400).send({ error: "invalid_payload" });
    }
    if (!(await admitConsentInteraction(request, reply))) {
      return;
    }
    try {
      const session = await dependencies.resolveBrowserSession(request.headers.cookie);
      const completed = await options.consentAccess.complete({
        interactionId: params.data.uid,
        request: request.raw,
        response: reply.raw,
        ...(session === undefined ? {} : { session }),
        decision: body.data.decision,
        productScopes: body.data.product_scopes
      });
      return reply.header("Cache-Control", "no-store").send({
        continue_url: completed.continueUrl
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message === "openai_consent_session_invalid") {
        return reply.status(401).send({ error: "invalid_session" });
      }
      if (
        message === "openai_consent_session_mismatch" ||
        message === "openai_consent_organization_unavailable"
      ) {
        return reply.status(403).send({ error: "oauth_consent_forbidden" });
      }
      if (
        message === "openai_consent_scopes_invalid" ||
        message === "openai_authorization_interaction_invalid"
      ) {
        return reply.status(400).send({ error: "oauth_interaction_invalid" });
      }
      return reply.status(503).send({ error: "oauth_consent_unavailable" });
    }
  });

  app.route({
    method: ["GET", "POST"],
    url: "/oauth/*",
    handler: relay
  });
}
