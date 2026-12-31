import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";

import {
  CUSTOM_MCP_ISSUER,
  CUSTOM_MCP_RESOURCE,
  buildCustomOAuthAuthorizationServerMetadata,
  isAllowedCustomMcpResource,
  isCustomOAuthClientId,
  isCustomOAuthToken,
  isValidPkceChallenge,
  normalizeCustomMcpResource,
  parseRequestedCustomScopes,
  validateCustomOAuthRedirectUri,
  verifyCustomOAuthSecret
} from "../../../packages/auth/src/index.js";
import type {
  CustomMcpOAuthStore,
  CustomOAuthClientRecord
} from "../../../packages/storage/src/index.js";
import {
  claimOpenAiRateLimits,
  pseudonymousOpenAiSubject,
  type OpenAiRequestRateLimiter
} from "./openai-rate-limits.js";

export interface CustomOAuthHttpOptions {
  expectedHost: string;
  store: CustomMcpOAuthStore;
  consentUiBaseUrl: string;
  rateLimiter?: OpenAiRequestRateLimiter;
}

export interface CustomOAuthSurfaceProfile {
  issuer: string;
  defaultResource: string;
  requiredSurface: "custom-oauth" | "openai-oauth";
}

export interface CustomOAuthHandlers {
  handleRegister: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
  handleAuthorize: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
  handleToken: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
  handleRevoke: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
}

const DEFAULT_CUSTOM_OAUTH_PROFILE: CustomOAuthSurfaceProfile = {
  issuer: CUSTOM_MCP_ISSUER,
  defaultResource: CUSTOM_MCP_RESOURCE,
  requiredSurface: "custom-oauth"
};

const DynamicClientRegistrationSchema = z
  .object({
    client_name: z.string().trim().min(1).max(120).optional(),
    redirect_uris: z.array(z.string().min(1).max(500)).min(1).max(5),
    grant_types: z.array(z.string()).max(10).optional(),
    response_types: z.array(z.string()).max(5).optional(),
    token_endpoint_auth_method: z.string().max(64).optional(),
    scope: z.string().max(1024).optional()
  })
  .passthrough();

function requireCanonicalOAuthHost(
  request: FastifyRequest,
  reply: FastifyReply,
  expectedHost: string,
  requiredSurface: "custom-oauth" | "openai-oauth"
): boolean {
  if (
    request.headers.host !== expectedHost ||
    request.headers["x-forwarded-host"] !== expectedHost ||
    request.headers["x-forwarded-proto"] !== "https" ||
    request.headers["x-debugbundle-surface"] !== requiredSurface ||
    request.headers.forwarded !== undefined
  ) {
    void reply.status(421).send({ error: "canonical_host_required" });
    return false;
  }
  return true;
}

export function shouldDispatchUnifiedCustomOAuth(
  request: FastifyRequest,
  pathname: string,
  form: URLSearchParams
): boolean {
  if (pathname === "/oauth/authorize") {
    const query = request.query as Record<string, unknown>;
    return typeof query["client_id"] === "string" && isCustomOAuthClientId(query["client_id"]);
  }
  if (form.has("client_assertion") || form.has("client_assertion_type")) {
    return false;
  }
  const basic = parseBasicClientCredentials(request.headers.authorization);
  const basicClientId = basic !== null && basic !== "malformed" ? basic.clientId : null;
  const formClientId = form.get("client_id");
  if (pathname === "/oauth/token") {
    return (
      isCustomOAuthClientId(basicClientId) ||
      isCustomOAuthClientId(formClientId) ||
      isCustomOAuthToken(form.get("code")) ||
      isCustomOAuthToken(form.get("refresh_token"))
    );
  }
  if (pathname === "/oauth/revoke") {
    return (
      isCustomOAuthToken(form.get("token")) ||
      isCustomOAuthClientId(basicClientId) ||
      isCustomOAuthClientId(formClientId)
    );
  }
  return false;
}

function parseFormBody(body: unknown): URLSearchParams {
  if (Buffer.isBuffer(body)) {
    return new URLSearchParams(body.toString("utf8"));
  }
  if (typeof body === "string") {
    return new URLSearchParams(body);
  }
  if (typeof body === "object" && body !== null && !Array.isArray(body)) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
      if (typeof value === "string") {
        params.set(key, value);
      }
    }
    return params;
  }
  return new URLSearchParams();
}

function parseBasicClientCredentials(
  authorizationHeader: string | undefined
): { clientId: string; clientSecret: string } | "malformed" | null {
  if (authorizationHeader === undefined) {
    return null;
  }
  const match = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(authorizationHeader.trim());
  if (match === null) {
    return "malformed";
  }
  const decoded = Buffer.from(match[1]!, "base64").toString("utf8");
  const separator = decoded.indexOf(":");
  if (separator <= 0) {
    return "malformed";
  }
  try {
    const clientId = decodeURIComponent(decoded.slice(0, separator).replace(/\+/g, "%20"));
    const clientSecret = decodeURIComponent(decoded.slice(separator + 1).replace(/\+/g, "%20"));
    if (clientId.length === 0) {
      return "malformed";
    }
    return { clientId, clientSecret };
  } catch {
    return "malformed";
  }
}

function buildErrorRedirect(
  redirectUri: string,
  error: string,
  errorDescription: string,
  state: string | null,
  issuer: string
): string {
  const destination = new URL(redirectUri);
  destination.searchParams.set("error", error);
  destination.searchParams.set("error_description", errorDescription);
  if (state !== null && state.length > 0) {
    destination.searchParams.set("state", state);
  }
  destination.searchParams.set("iss", issuer);
  return destination.toString();
}

async function authenticateClient(input: {
  request: FastifyRequest;
  form: URLSearchParams;
  store: CustomMcpOAuthStore;
  allowUnauthenticated: boolean;
}): Promise<
  | { ok: true; client: CustomOAuthClientRecord | null; usedBasicAuth: boolean }
  | { ok: false; usedBasicAuth: boolean }
> {
  const basic = parseBasicClientCredentials(input.request.headers.authorization);
  if (basic === "malformed") {
    return { ok: false, usedBasicAuth: true };
  }
  const usedBasicAuth = basic !== null;
  const formClientId = input.form.get("client_id");
  const formClientSecret = input.form.get("client_secret");
  if (basic !== null && formClientId !== null && formClientId !== basic.clientId) {
    return { ok: false, usedBasicAuth };
  }
  const clientId = basic?.clientId ?? formClientId;
  const clientSecret = basic?.clientSecret ?? formClientSecret;
  if (clientId === null || clientId.length === 0) {
    return input.allowUnauthenticated
      ? { ok: true, client: null, usedBasicAuth }
      : { ok: false, usedBasicAuth };
  }

  const client = await input.store.findClientById(clientId);
  if (client === undefined) {
    return { ok: false, usedBasicAuth };
  }
  if (client.clientSecretHash !== null) {
    if (
      clientSecret === null ||
      clientSecret.length === 0 ||
      !verifyCustomOAuthSecret(clientSecret, client.clientSecretHash)
    ) {
      return { ok: false, usedBasicAuth };
    }
  }
  return { ok: true, client, usedBasicAuth };
}

export function createCustomOAuthHandlers(
  options: CustomOAuthHttpOptions,
  profile: CustomOAuthSurfaceProfile = DEFAULT_CUSTOM_OAUTH_PROFILE
): CustomOAuthHandlers {
  async function enforceRateLimit(
    request: FastifyRequest,
    reply: FastifyReply,
    claims: Array<{ bucket: string; subject: string; limit: number }>
  ): Promise<boolean> {
    try {
      const rate = await claimOpenAiRateLimits({
        limiter: options.rateLimiter,
        ip: request.ip,
        claims
      });
      if (rate.allowed) {
        return true;
      }
      await reply
        .header("Retry-After", String(rate.retryAfterSeconds))
        .status(429)
        .send({ error: "temporarily_unavailable", error_description: "Rate limit exceeded." });
      return false;
    } catch {
      await reply
        .status(503)
        .send({ error: "temporarily_unavailable", error_description: "Coordination unavailable." });
      return false;
    }
  }

  return {
    async handleRegister(request, reply) {
      if (
        !requireCanonicalOAuthHost(request, reply, options.expectedHost, profile.requiredSurface)
      ) {
        return;
      }
      if (
        !(await enforceRateLimit(request, reply, [
          {
            bucket: "custom-oauth-register-ip",
            subject: pseudonymousOpenAiSubject("ip", request.ip),
            limit: 30
          },
          { bucket: "custom-oauth-register-global", subject: "global", limit: 200 }
        ]))
      ) {
        return;
      }

      const parsed = DynamicClientRegistrationSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: "invalid_client_metadata",
          error_description: "Client registration metadata is invalid."
        });
      }

      const validatedRedirects: string[] = [];
      for (const rawUri of parsed.data.redirect_uris) {
        const validated = validateCustomOAuthRedirectUri(rawUri);
        if (validated === null) {
          return reply.status(400).send({
            error: "invalid_redirect_uri",
            error_description:
              "Redirect URIs must use public HTTPS or RFC 8252 loopback HTTP without fragments."
          });
        }
        if (!validatedRedirects.includes(validated)) {
          validatedRedirects.push(validated);
        }
      }

      const requestedAuthMethod = parsed.data.token_endpoint_auth_method ?? "none";
      if (
        requestedAuthMethod !== "none" &&
        requestedAuthMethod !== "client_secret_post" &&
        requestedAuthMethod !== "client_secret_basic"
      ) {
        return reply.status(400).send({
          error: "invalid_client_metadata",
          error_description:
            "Supported token_endpoint_auth_method values are none, client_secret_post, and client_secret_basic."
        });
      }
      if (parsed.data.grant_types !== undefined) {
        const allowedGrants = new Set(["authorization_code", "refresh_token"]);
        if (
          !parsed.data.grant_types.includes("authorization_code") ||
          parsed.data.grant_types.some((grant) => !allowedGrants.has(grant))
        ) {
          return reply.status(400).send({
            error: "invalid_client_metadata",
            error_description: "Unsupported grant_types requested."
          });
        }
      }
      if (
        parsed.data.response_types !== undefined &&
        (parsed.data.response_types.length === 0 ||
          parsed.data.response_types.some((responseType) => responseType !== "code"))
      ) {
        return reply.status(400).send({
          error: "invalid_client_metadata",
          error_description: "Only response_types ['code'] is supported."
        });
      }

      const { client, clientSecret } = await options.store.createDynamicClient({
        clientName: parsed.data.client_name ?? "MCP Client",
        redirectUris: validatedRedirects,
        tokenEndpointAuthMethod: requestedAuthMethod
      });

      request.log.info(
        {
          event: "custom_oauth_client_registered",
          request_id: request.id,
          client_key: pseudonymousOpenAiSubject("client", client.clientId),
          redirect_count: client.redirectUris.length,
          auth_method: client.tokenEndpointAuthMethod
        },
        "custom_oauth_client_registered"
      );

      return reply
        .header("Cache-Control", "no-store")
        .header("Pragma", "no-cache")
        .status(201)
        .send({
          client_id: client.clientId,
          ...(clientSecret === null
            ? {}
            : { client_secret: clientSecret, client_secret_expires_at: 0 }),
          client_id_issued_at: Math.floor(Date.parse(client.createdAt) / 1_000),
          client_name: client.clientName,
          redirect_uris: client.redirectUris,
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          token_endpoint_auth_method: client.tokenEndpointAuthMethod
        });
    },

    async handleAuthorize(request, reply) {
      if (
        !requireCanonicalOAuthHost(request, reply, options.expectedHost, profile.requiredSurface)
      ) {
        return;
      }
      if (
        !(await enforceRateLimit(request, reply, [
          {
            bucket: "custom-oauth-authorize-ip",
            subject: pseudonymousOpenAiSubject("ip", request.ip),
            limit: 60
          },
          { bucket: "custom-oauth-authorize-global", subject: "global", limit: 1_000 }
        ]))
      ) {
        return;
      }

      const query = request.query as Record<string, unknown>;
      const readParam = (key: string): string | undefined =>
        typeof query[key] === "string" ? query[key] : undefined;

      const clientId = readParam("client_id");
      const redirectUri = readParam("redirect_uri");
      const state = readParam("state") ?? null;
      if (clientId === undefined || redirectUri === undefined) {
        return reply.status(400).send({
          error: "invalid_request",
          error_description: "client_id and redirect_uri are required."
        });
      }
      const client = await options.store.findClientById(clientId);
      if (client === undefined || !client.redirectUris.includes(redirectUri)) {
        return reply.status(400).send({
          error: "invalid_request",
          error_description: "Client or redirect_uri is not registered."
        });
      }

      const responseType = readParam("response_type");
      if (responseType !== "code") {
        return reply
          .header("Cache-Control", "no-store")
          .redirect(
            buildErrorRedirect(
              redirectUri,
              "unsupported_response_type",
              "Only response_type=code is supported.",
              state,
              profile.issuer
            ),
            303
          );
      }

      const codeChallengeMethod = readParam("code_challenge_method");
      const codeChallenge = readParam("code_challenge");
      if (
        codeChallengeMethod !== "S256" ||
        codeChallenge === undefined ||
        !isValidPkceChallenge(codeChallenge)
      ) {
        return reply
          .header("Cache-Control", "no-store")
          .redirect(
            buildErrorRedirect(
              redirectUri,
              "invalid_request",
              "PKCE S256 code_challenge is required.",
              state,
              profile.issuer
            ),
            303
          );
      }

      const normalizedResource = normalizeCustomMcpResource(
        readParam("resource"),
        profile.defaultResource
      );
      if (normalizedResource === null) {
        return reply
          .header("Cache-Control", "no-store")
          .redirect(
            buildErrorRedirect(
              redirectUri,
              "invalid_target",
              "Requested resource does not match the DebugBundle MCP endpoint.",
              state,
              profile.issuer
            ),
            303
          );
      }

      const scopes = parseRequestedCustomScopes(readParam("scope"));
      if (scopes === null) {
        return reply
          .header("Cache-Control", "no-store")
          .redirect(
            buildErrorRedirect(
              redirectUri,
              "invalid_scope",
              "One or more requested scopes are not supported.",
              state,
              profile.issuer
            ),
            303
          );
      }

      const interaction = await options.store.createInteraction({
        clientId: client.clientId,
        redirectUri,
        issuer: profile.issuer,
        resource: normalizedResource,
        scopes,
        codeChallenge,
        state: state !== null && state.length <= 1024 ? state : null
      });

      const destination = new URL("/oauth/custom-consent", options.consentUiBaseUrl);
      destination.searchParams.set("interaction", interaction.interactionId);
      return reply.header("Cache-Control", "no-store").redirect(destination.toString(), 303);
    },

    async handleToken(request, reply) {
      if (
        !requireCanonicalOAuthHost(request, reply, options.expectedHost, profile.requiredSurface)
      ) {
        return;
      }
      const form = parseFormBody(request.body);
      const credentialForLimit = form.get("code") ?? form.get("refresh_token") ?? "missing";
      if (
        !(await enforceRateLimit(request, reply, [
          {
            bucket: "custom-oauth-token-ip",
            subject: pseudonymousOpenAiSubject("ip", request.ip),
            limit: 60
          },
          {
            bucket: "custom-oauth-token-credential",
            subject: pseudonymousOpenAiSubject("credential", credentialForLimit),
            limit: 10
          },
          { bucket: "custom-oauth-token-global", subject: "global", limit: 2_000 }
        ]))
      ) {
        return;
      }

      const auth = await authenticateClient({
        request,
        form,
        store: options.store,
        allowUnauthenticated: false
      });
      if (!auth.ok || auth.client === null) {
        if (auth.usedBasicAuth) {
          reply.header("WWW-Authenticate", 'Basic realm="debugbundle-oauth"');
        }
        return reply
          .header("Cache-Control", "no-store")
          .header("Pragma", "no-cache")
          .status(401)
          .send({ error: "invalid_client", error_description: "Client authentication failed." });
      }

      const resource = form.get("resource") ?? undefined;
      if (!isAllowedCustomMcpResource(resource)) {
        return reply
          .header("Cache-Control", "no-store")
          .header("Pragma", "no-cache")
          .status(400)
          .send({
            error: "invalid_target",
            error_description: "Requested resource does not match the DebugBundle MCP endpoint."
          });
      }

      const grantType = form.get("grant_type");
      if (grantType === "authorization_code") {
        const code = form.get("code");
        const redirectUri = form.get("redirect_uri");
        const codeVerifier = form.get("code_verifier");
        if (
          code === null ||
          redirectUri === null ||
          codeVerifier === null ||
          code.length === 0 ||
          redirectUri.length === 0 ||
          codeVerifier.length === 0
        ) {
          return reply
            .header("Cache-Control", "no-store")
            .header("Pragma", "no-cache")
            .status(400)
            .send({
              error: "invalid_request",
              error_description: "code, redirect_uri, and code_verifier are required."
            });
        }
        const issued = await options.store.exchangeAuthorizationCode({
          code,
          clientId: auth.client.clientId,
          redirectUri,
          codeVerifier
        });
        if (issued === undefined) {
          return reply
            .header("Cache-Control", "no-store")
            .header("Pragma", "no-cache")
            .status(400)
            .send({
              error: "invalid_grant",
              error_description: "Authorization code is invalid, expired, or already used."
            });
        }
        return reply
          .header("Cache-Control", "no-store")
          .header("Pragma", "no-cache")
          .send({
            access_token: issued.accessToken,
            token_type: "Bearer",
            expires_in: issued.expiresIn,
            refresh_token: issued.refreshToken,
            scope: issued.scopes.join(" ")
          });
      }

      if (grantType === "refresh_token") {
        const refreshToken = form.get("refresh_token");
        if (refreshToken === null || refreshToken.length === 0) {
          return reply
            .header("Cache-Control", "no-store")
            .header("Pragma", "no-cache")
            .status(400)
            .send({
              error: "invalid_request",
              error_description: "refresh_token is required."
            });
        }
        const refreshed = await options.store.refreshTokens({
          refreshToken,
          clientId: auth.client.clientId
        });
        if (refreshed === undefined) {
          return reply
            .header("Cache-Control", "no-store")
            .header("Pragma", "no-cache")
            .status(400)
            .send({
              error: "invalid_grant",
              error_description: "Refresh token is invalid, expired, or revoked."
            });
        }
        return reply
          .header("Cache-Control", "no-store")
          .header("Pragma", "no-cache")
          .send({
            access_token: refreshed.accessToken,
            token_type: "Bearer",
            expires_in: refreshed.expiresIn,
            refresh_token: refreshed.refreshToken,
            scope: refreshed.scopes.join(" ")
          });
      }

      return reply
        .header("Cache-Control", "no-store")
        .header("Pragma", "no-cache")
        .status(400)
        .send({
          error: "unsupported_grant_type",
          error_description: "Supported grant types are authorization_code and refresh_token."
        });
    },

    async handleRevoke(request, reply) {
      if (
        !requireCanonicalOAuthHost(request, reply, options.expectedHost, profile.requiredSurface)
      ) {
        return;
      }
      if (
        !(await enforceRateLimit(request, reply, [
          {
            bucket: "custom-oauth-revoke-ip",
            subject: pseudonymousOpenAiSubject("ip", request.ip),
            limit: 60
          },
          { bucket: "custom-oauth-revoke-global", subject: "global", limit: 1_000 }
        ]))
      ) {
        return;
      }

      const form = parseFormBody(request.body);
      const auth = await authenticateClient({
        request,
        form,
        store: options.store,
        allowUnauthenticated: true
      });
      if (!auth.ok) {
        if (auth.usedBasicAuth) {
          reply.header("WWW-Authenticate", 'Basic realm="debugbundle-oauth"');
        }
        return reply
          .header("Cache-Control", "no-store")
          .status(401)
          .send({ error: "invalid_client" });
      }

      const token = form.get("token");
      if (token !== null && token.length > 0) {
        await options.store.revokeToken({
          token,
          ...(auth.client === null ? {} : { clientId: auth.client.clientId })
        });
      }
      return reply.header("Cache-Control", "no-store").status(200).send({});
    }
  };
}

export function registerCustomOAuthHttpRoutes(
  app: FastifyInstance,
  options: CustomOAuthHttpOptions
): void {
  if (!app.hasContentTypeParser("application/x-www-form-urlencoded")) {
    app.addContentTypeParser("application/x-www-form-urlencoded", (_request, payload, done) => {
      const chunks: Buffer[] = [];
      payload.on("data", (chunk: Buffer | string) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      payload.once("end", () => done(null, Buffer.concat(chunks)));
      payload.once("error", done);
    });
  }

  const handlers = createCustomOAuthHandlers(options, DEFAULT_CUSTOM_OAUTH_PROFILE);

  const sendDiscoveryMetadata = async (
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> => {
    if (
      !requireCanonicalOAuthHost(
        request,
        reply,
        options.expectedHost,
        DEFAULT_CUSTOM_OAUTH_PROFILE.requiredSurface
      )
    ) {
      return;
    }
    await reply
      .header("Cache-Control", "public, max-age=300")
      .send(buildCustomOAuthAuthorizationServerMetadata());
  };

  app.get("/.well-known/oauth-authorization-server/custom-oauth", sendDiscoveryMetadata);
  app.get("/.well-known/openid-configuration/custom-oauth", sendDiscoveryMetadata);
  app.get("/custom-oauth/.well-known/openid-configuration", sendDiscoveryMetadata);

  app.post("/custom-oauth/register", handlers.handleRegister);
  app.get("/custom-oauth/authorize", handlers.handleAuthorize);
  app.post("/custom-oauth/token", handlers.handleToken);
  app.post("/custom-oauth/revoke", handlers.handleRevoke);
}
