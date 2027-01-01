import type { IncomingMessage } from "node:http";

import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import {
  AGENT_TOKEN_PREFIX,
  CUSTOM_MCP_READ_SCOPES,
  CUSTOM_MCP_RESOURCE,
  CUSTOM_MCP_RESOURCE_METADATA_URL,
  CUSTOM_MCP_SCOPES,
  CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX,
  MEMBER_TOKEN_PREFIX,
  buildCustomMcpProtectedResourceMetadata,
  customMcpBearerChallenge,
  isCustomMcpOrgWideScope,
  requireMemberToken,
  validateAgentToken
} from "../../../packages/auth/src/index.js";
import { createOpenAiAdmissionGate } from "../../../packages/mcp-core/src/openai-admission.js";
import {
  AGENT_READ_HOSTED_TOOL_NAMES,
  CUSTOM_ALL_HOSTED_TOOL_NAMES,
  createCustomHostedMcpServer,
  isCustomExtendedArtifactTool,
  isCustomExtendedWriteTool,
  parseOpenAiToolInput,
  projectOpenAiToolOutput,
  type CustomHostedAgentOperations,
  type OpenAiHostedOperations,
  type OpenAiToolName
} from "../../../packages/mcp-core/src/index.js";
import { sanitizeTelemetry } from "../../../packages/redaction/src/index.js";
import type { MemberTokenPolicy } from "../../../packages/shared-types/src/index.js";
import type {
  CustomMcpOAuthStore,
  ResolveMemberResult
} from "../../../packages/storage/src/index.js";

import type { ApiDependencies } from "./api-types.js";
import { createCustomMcpExtendedOperations } from "./custom-mcp-extended-operations.js";
import {
  createOpenAiHostedOperations,
  type OpenAiHostedReadDependencies
} from "./openai-mcp-operations.js";
import { openAiResponseSizeBucket } from "./openai-mcp-http.js";
import {
  claimOpenAiRateLimits,
  pseudonymousOpenAiSubject,
  type OpenAiMcpAdmissionCoordinator
} from "./openai-rate-limits.js";

export interface CustomMcpHttpOptions {
  expectedHost: string;
  oauthStore: Pick<CustomMcpOAuthStore, "verifyAccessToken">;
  operations: OpenAiHostedOperations;
  hostedReadDependencies: OpenAiHostedReadDependencies;
  dashboardBaseUrl: string;
  rateLimiter: OpenAiMcpAdmissionCoordinator;
  maxConcurrentRequests?: number;
  maxConcurrentRequestsPerGrant?: number;
  operationTimeoutMs?: number;
}

const KNOWN_TOOL_NAMES = new Set<string>([
  ...CUSTOM_ALL_HOSTED_TOOL_NAMES,
  ...AGENT_READ_HOSTED_TOOL_NAMES
]);
const ARTIFACT_TOOL_NAMES = new Set<string>([
  "get_incident_context",
  "get_bundle",
  "get_reproduction",
  "get_improvement_bundle",
  "get_report_content",
  "agent_get_incident_context",
  "agent_get_bundle"
]);

export interface CustomMcpSurfaceProfile {
  requiredSurface: "custom-mcp" | "openai-mcp";
  challengeMetadataUrl: string;
  resourceUrl: string;
}

const DEFAULT_CUSTOM_MCP_SURFACE_PROFILE: CustomMcpSurfaceProfile = {
  requiredSurface: "custom-mcp",
  challengeMetadataUrl: CUSTOM_MCP_RESOURCE_METADATA_URL,
  resourceUrl: CUSTOM_MCP_RESOURCE
};

export function isCustomMcpBearerToken(token: string): boolean {
  return (
    token.startsWith(CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX) ||
    token.startsWith(MEMBER_TOKEN_PREFIX) ||
    token.startsWith(AGENT_TOKEN_PREFIX)
  );
}

function requireCanonicalCustomMcpHost(
  request: FastifyRequest,
  reply: FastifyReply,
  expectedHost: string,
  requiredSurface: "custom-mcp" | "openai-mcp" = "custom-mcp"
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

function readBearerToken(header: string | undefined): string | undefined {
  const match = /^Bearer ([^\s,]+)$/i.exec(header ?? "");
  return match?.[1];
}

function sendCustomBearerChallenge(
  reply: FastifyReply,
  metadataUrl: string = CUSTOM_MCP_RESOURCE_METADATA_URL
): FastifyReply {
  const challenge = customMcpBearerChallenge(undefined, undefined, metadataUrl);
  return reply
    .header("WWW-Authenticate", challenge)
    .status(401)
    .send({
      error: "invalid_access_token",
      _meta: {
        "mcp/www_authenticate": [customMcpBearerChallenge("invalid_token", undefined, metadataUrl)]
      }
    });
}

function readToolName(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return undefined;
  }
  const record = body as Record<string, unknown>;
  if (record["method"] !== "tools/call") {
    return undefined;
  }
  const params = record["params"];
  if (typeof params !== "object" || params === null || Array.isArray(params)) {
    return undefined;
  }
  const name = (params as Record<string, unknown>)["name"];
  return typeof name === "string" && KNOWN_TOOL_NAMES.has(name) ? name : undefined;
}

function readMcpMethod(body: unknown): string {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return "invalid";
  }
  const method = (body as Record<string, unknown>)["method"];
  return typeof method === "string" &&
    ["initialize", "notifications/initialized", "ping", "tools/list", "tools/call"].includes(method)
    ? method
    : "other";
}

function createAgentReadOperations(input: {
  hostedReadDependencies: OpenAiHostedReadDependencies;
  dashboardBaseUrl: string;
  originProjectIds: string[];
}): CustomHostedAgentOperations {
  const hostedOps = createOpenAiHostedOperations({
    dependencies: input.hostedReadDependencies,
    originProjectIds: input.originProjectIds,
    dashboardBaseUrl: input.dashboardBaseUrl
  });

  async function runMappedTool(
    toolName: OpenAiToolName,
    request: {
      principal: { userId: string; organizationId: string; grantId: string };
      input: Record<string, unknown>;
    }
  ): Promise<Record<string, unknown>> {
    const operation = hostedOps[toolName];
    if (operation === undefined) {
      throw new Error("custom_mcp_agent_operation_unavailable");
    }
    const projectId =
      typeof request.input["projectId"] === "string" ? request.input["projectId"] : "";
    const rawCursor =
      typeof request.input["cursor"] === "string" ? request.input["cursor"] : undefined;
    if (
      rawCursor !== undefined &&
      (!rawCursor.startsWith(`${projectId}.`) ||
        !/^[A-Za-z0-9_-]{1,1900}$/.test(rawCursor.slice(projectId.length + 1)))
    ) {
      throw new Error("custom_mcp_invalid_cursor");
    }
    const parsedInput = parseOpenAiToolInput(toolName, {
      ...request.input,
      ...(rawCursor === undefined ? {} : { cursor: rawCursor.slice(projectId.length + 1) })
    });
    const rawOutput = await operation({
      principal: {
        userId: request.principal.userId,
        organizationId: request.principal.organizationId,
        grantId: request.principal.grantId,
        scopes: [],
        allowedProjectIds: [projectId],
        authKind: "agent_token"
      },
      input: parsedInput
    });
    const projected = projectOpenAiToolOutput(toolName, rawOutput) as Record<string, unknown>;
    if (toolName === "list_incidents" && typeof projected["next_cursor"] === "string") {
      return { ...projected, next_cursor: `${projectId}.${projected["next_cursor"]}` };
    }
    return projected;
  }

  return {
    async agent_project_summary({ principal, input: toolInput }) {
      const projectId = typeof toolInput["projectId"] === "string" ? toolInput["projectId"] : "";
      const access =
        await input.hostedReadDependencies.projectManagement.resolveProjectAccessForUser?.({
          user_id: principal.userId,
          project_id: projectId
        });
      if (
        access === undefined ||
        access === null ||
        access.organization_id !== principal.organizationId ||
        access.shared_access_suspended === true
      ) {
        throw new Error("custom_mcp_project_not_found");
      }
      const safe = sanitizeTelemetry({
        project_id: projectId,
        name: access.project_name ?? "Project"
      });
      if (!safe.ok) {
        throw new Error("custom_mcp_agent_summary_unavailable");
      }
      return { project: safe.value };
    },
    agent_list_incidents: (req) => runMappedTool("list_incidents", req),
    agent_get_incident: (req) => runMappedTool("get_incident", req),
    agent_get_incident_context: (req) => runMappedTool("get_incident_context", req),
    agent_get_bundle: (req) => runMappedTool("get_bundle", req)
  };
}

interface ResolvedCustomMcpAuth {
  authInfo: AuthInfo;
  mode: "oauth_or_member" | "agent_read";
  userId: string;
  grantId: string;
  clientId: string;
  agentOriginProjectIds?: string[];
  memberTokenId?: string;
  memberTokenPolicy?: MemberTokenPolicy;
  memberRole?: "owner" | "admin" | "member";
  memberEmail?: string;
}

async function resolveCustomMcpBearer(
  token: string,
  options: CustomMcpHttpOptions,
  dependencies: ApiDependencies,
  resourceUrl: string
): Promise<ResolvedCustomMcpAuth | null> {
  if (token.startsWith(CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX)) {
    const verified = await options.oauthStore.verifyAccessToken(token);
    if (verified === undefined) {
      return null;
    }
    return {
      mode: "oauth_or_member",
      userId: verified.userId,
      grantId: verified.grantId,
      clientId: verified.clientId,
      ...(verified.organizationRole === undefined ? {} : { memberRole: verified.organizationRole }),
      authInfo: {
        token,
        clientId: verified.clientId,
        scopes: verified.scopes,
        expiresAt: verified.expiresAt,
        resource: new URL(resourceUrl),
        extra: {
          userId: verified.userId,
          organizationId: verified.organizationId,
          grantId: verified.grantId,
          allowedProjectIds: verified.projectIds,
          authKind: "custom_oauth"
        }
      }
    };
  }

  if (token.startsWith(MEMBER_TOKEN_PREFIX)) {
    let resolvedMember: ResolveMemberResult | null = null;
    const result = await requireMemberToken({
      authorizationHeader: `Bearer ${token}`,
      resolveByTokenHash: async (hash) => {
        resolvedMember = await dependencies.memberAuth.resolveMemberByTokenHash(hash);
        return resolvedMember;
      }
    });
    if (!result.ok) {
      return null;
    }
    const member = result.context;
    const memberDetails = resolvedMember as ResolveMemberResult | null;
    const policy = member.token_policy;
    let allowedProjectIds: string[] | null = null;
    let organizationId = member.organization_id;
    let scopes: string[];
    if (policy !== undefined) {
      const canRead =
        policy.permissions.includes("project:read") ||
        policy.permissions.includes("project:write") ||
        policy.permissions.includes("project:admin");
      if (!canRead) {
        return null;
      }
      const canWrite =
        policy.permissions.includes("project:write") ||
        policy.permissions.includes("project:admin");
      if (policy.mode === "projects") {
        allowedProjectIds = policy.projects.map((project) => project.project_id);
      } else {
        organizationId = policy.organization_id;
      }
      const candidate = canWrite ? [...CUSTOM_MCP_SCOPES] : [...CUSTOM_MCP_READ_SCOPES];
      scopes =
        allowedProjectIds === null
          ? candidate
          : candidate.filter((scope) => !isCustomMcpOrgWideScope(scope));
    } else {
      scopes = [...CUSTOM_MCP_SCOPES];
    }
    const grantId = member.token_id ?? member.member_id;
    return {
      mode: "oauth_or_member",
      userId: member.member_id,
      grantId,
      clientId: "member_bearer_token",
      ...(member.token_id === undefined ? {} : { memberTokenId: member.token_id }),
      ...(policy === undefined ? {} : { memberTokenPolicy: policy }),
      ...(memberDetails?.role === undefined ? {} : { memberRole: memberDetails.role }),
      ...(memberDetails?.email === undefined ? {} : { memberEmail: memberDetails.email }),
      authInfo: {
        token,
        clientId: "member_bearer_token",
        scopes,
        resource: new URL(resourceUrl),
        extra: {
          userId: member.member_id,
          organizationId,
          grantId,
          allowedProjectIds,
          authKind: "member_token"
        }
      }
    };
  }

  if (token.startsWith(AGENT_TOKEN_PREFIX) && dependencies.agentTokens !== undefined) {
    const auth = await validateAgentToken(token, (hash) =>
      dependencies.agentTokens!.resolveByTokenHash(hash)
    );
    if (!auth.ok) {
      return null;
    }
    const access =
      await options.hostedReadDependencies.projectManagement.resolveProjectAccessForUser?.({
        user_id: auth.context.user_id,
        project_id: auth.context.project_id
      });
    if (
      access === undefined ||
      access === null ||
      access.organization_id !== auth.context.organization_id ||
      access.shared_access_suspended === true ||
      access.project_id !== auth.context.project_id
    ) {
      return null;
    }
    return {
      mode: "agent_read",
      userId: auth.context.user_id,
      grantId: auth.context.token_id,
      clientId: "agent_evidence_token",
      agentOriginProjectIds: auth.context.scope_origin_ids ?? [auth.context.project_id],
      authInfo: {
        token,
        clientId: "agent_evidence_token",
        scopes: [],
        resource: new URL(resourceUrl),
        extra: {
          userId: auth.context.user_id,
          organizationId: auth.context.organization_id,
          grantId: auth.context.token_id,
          allowedProjectIds: [auth.context.project_id],
          authKind: "agent_token"
        }
      }
    };
  }

  return null;
}

export function createCustomMcpPostHandler(
  app: FastifyInstance,
  dependencies: ApiDependencies,
  options: CustomMcpHttpOptions,
  profile: CustomMcpSurfaceProfile = DEFAULT_CUSTOM_MCP_SURFACE_PROFILE
): (request: FastifyRequest, reply: FastifyReply) => Promise<unknown> {
  const maxConcurrentRequests = options.maxConcurrentRequests ?? 2;
  const maxConcurrentRequestsPerGrant = options.maxConcurrentRequestsPerGrant ?? 2;
  const operationTimeoutMs = options.operationTimeoutMs ?? 24_000;
  const concurrencyLeaseMs = Math.max(60_000, operationTimeoutMs * 2);
  const admissionGate = createOpenAiAdmissionGate({
    concurrency: maxConcurrentRequests,
    perGrant: maxConcurrentRequestsPerGrant
  });
  app.addHook("onClose", (_instance, done) => {
    admissionGate.close();
    done();
  });

  return async (request, reply) => {
    const startedAt = performance.now();
    const method = readMcpMethod(request.body);
    const toolName = readToolName(request.body);
    if (
      !requireCanonicalCustomMcpHost(request, reply, options.expectedHost, profile.requiredSurface)
    ) {
      return;
    }

    const token = readBearerToken(request.headers.authorization);
    if (token === undefined) {
      try {
        const rate = await claimOpenAiRateLimits({
          limiter: options.rateLimiter,
          ip: request.ip,
          claims: [
            {
              bucket: "custom-mcp-unauthenticated-ip",
              subject: pseudonymousOpenAiSubject("ip", request.ip),
              limit: 120
            },
            { bucket: "custom-mcp-unauthenticated-global", subject: "global", limit: 2_000 }
          ]
        });
        if (!rate.allowed) {
          return reply
            .header("Retry-After", String(rate.retryAfterSeconds))
            .status(429)
            .send({ error: "custom_mcp_rate_limited" });
        }
      } catch {
        return reply.status(503).send({ error: "custom_mcp_coordination_unavailable" });
      }
      return sendCustomBearerChallenge(reply, profile.challengeMetadataUrl);
    }

    const resolved = await resolveCustomMcpBearer(
      token,
      options,
      dependencies,
      profile.resourceUrl
    );
    if (resolved === null) {
      return sendCustomBearerChallenge(reply, profile.challengeMetadataUrl);
    }

    const isArtifactTool =
      toolName !== undefined &&
      (ARTIFACT_TOOL_NAMES.has(toolName) || isCustomExtendedArtifactTool(toolName));
    const isWriteTool = toolName !== undefined && isCustomExtendedWriteTool(toolName);
    try {
      const claims = [
        {
          bucket: "custom-mcp-authenticated-user",
          subject: pseudonymousOpenAiSubject("user", resolved.userId),
          limit: 60
        },
        {
          bucket: "custom-mcp-authenticated-grant",
          subject: pseudonymousOpenAiSubject("grant", resolved.grantId),
          limit: 60
        },
        { bucket: "custom-mcp-authenticated-global", subject: "global", limit: 2_000 }
      ];
      if (isArtifactTool) {
        claims.push(
          {
            bucket: "custom-mcp-artifact-user",
            subject: pseudonymousOpenAiSubject("user", resolved.userId),
            limit: 20
          },
          {
            bucket: "custom-mcp-artifact-grant",
            subject: pseudonymousOpenAiSubject("grant", resolved.grantId),
            limit: 20
          }
        );
      }
      if (isWriteTool) {
        claims.push(
          {
            bucket: "custom-mcp-write-user",
            subject: pseudonymousOpenAiSubject("user", resolved.userId),
            limit: 30
          },
          {
            bucket: "custom-mcp-write-grant",
            subject: pseudonymousOpenAiSubject("grant", resolved.grantId),
            limit: 30
          }
        );
      }
      const rate = await claimOpenAiRateLimits({
        limiter: options.rateLimiter,
        ip: request.ip,
        claims
      });
      if (!rate.allowed) {
        return reply
          .header("Retry-After", String(rate.retryAfterSeconds))
          .status(429)
          .send({ error: "custom_mcp_rate_limited" });
      }
    } catch {
      return reply.status(503).send({ error: "custom_mcp_coordination_unavailable" });
    }

    const admissionAbort = new AbortController();
    const cancelAdmission = (): void => admissionAbort.abort();
    request.raw.once("aborted", cancelAdmission);
    if (request.raw.aborted) admissionAbort.abort();
    const releaseAdmission = await admissionGate.acquire(resolved.grantId, admissionAbort.signal);
    request.raw.removeListener("aborted", cancelAdmission);
    if (releaseAdmission === null) {
      return reply
        .header("Retry-After", "1")
        .status(503)
        .send({ error: "custom_mcp_capacity_unavailable" });
    }

    const grantSubject = pseudonymousOpenAiSubject("grant", resolved.grantId);
    const leases: Array<{ bucket: string; subject: string; leaseId: string }> = [];
    try {
      for (const claim of [
        {
          bucket: "custom-mcp-global-concurrency",
          subject: "global",
          limit: maxConcurrentRequests
        },
        {
          bucket: "custom-mcp-grant-concurrency",
          subject: grantSubject,
          limit: maxConcurrentRequestsPerGrant
        }
      ]) {
        const result = await options.rateLimiter.acquireConcurrency({
          ...claim,
          leaseMs: concurrencyLeaseMs
        });
        if (!result.acquired) {
          await Promise.all(leases.map((lease) => options.rateLimiter.releaseConcurrency(lease)));
          releaseAdmission();
          return reply
            .header("Retry-After", String(Math.max(1, Math.ceil(result.retry_after_ms / 1_000))))
            .status(503)
            .send({ error: "custom_mcp_capacity_unavailable" });
        }
        leases.push({ bucket: claim.bucket, subject: claim.subject, leaseId: result.lease_id });
      }
    } catch {
      await Promise.allSettled(
        leases.map((lease) => options.rateLimiter.releaseConcurrency(lease))
      );
      releaseAdmission();
      return reply.status(503).send({ error: "custom_mcp_coordination_unavailable" });
    }

    let server: ReturnType<typeof createCustomHostedMcpServer> | undefined;
    let transport: StreamableHTTPServerTransport | undefined;
    const rawRequest = request.raw as IncomingMessage & { auth?: AuthInfo };
    rawRequest.auth = resolved.authInfo;
    const socketBytesBefore = reply.raw.socket?.bytesWritten ?? 0;
    let transportFailed = false;
    let toolFailed = false;

    try {
      server = createCustomHostedMcpServer({
        mode: resolved.mode,
        operations: options.operations,
        ...(resolved.mode === "oauth_or_member"
          ? {
              extendedOperations: createCustomMcpExtendedOperations({
                dependencies,
                dashboardBaseUrl: options.dashboardBaseUrl,
                requestContext: {
                  ipAddress: request.ip ?? null,
                  ...(resolved.memberTokenId === undefined
                    ? {}
                    : { memberTokenId: resolved.memberTokenId }),
                  ...(resolved.memberTokenPolicy === undefined
                    ? {}
                    : { memberTokenPolicy: resolved.memberTokenPolicy }),
                  ...(resolved.memberRole === undefined ? {} : { memberRole: resolved.memberRole }),
                  ...(resolved.memberEmail === undefined
                    ? {}
                    : { memberEmail: resolved.memberEmail })
                }
              }),
              grantedScopes: resolved.authInfo.scopes
            }
          : {}),
        challengeMetadataUrl: profile.challengeMetadataUrl,
        ...(resolved.mode === "agent_read"
          ? {
              agentOperations: createAgentReadOperations({
                hostedReadDependencies: options.hostedReadDependencies,
                dashboardBaseUrl: options.dashboardBaseUrl,
                originProjectIds: resolved.agentOriginProjectIds ?? []
              })
            }
          : {}),
        operationTimeoutMs,
        onToolError: () => {
          toolFailed = true;
        }
      });
      transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
      await server.connect(transport as unknown as Parameters<typeof server.connect>[0]);
      reply.hijack();
      await transport.handleRequest(rawRequest, reply.raw, request.body);
    } catch {
      transportFailed = true;
      if (!reply.raw.headersSent) {
        reply.raw.statusCode = 500;
        reply.raw.setHeader("content-type", "application/json; charset=utf-8");
        reply.raw.end(JSON.stringify({ error: "custom_mcp_transport_error" }));
      }
    } finally {
      const responseBytes = Math.max(
        0,
        (reply.raw.socket?.bytesWritten ?? socketBytesBefore) - socketBytesBefore
      );
      const durationMs = performance.now() - startedAt;
      request.log.info(
        {
          event: "custom_mcp_request",
          request_id: request.id,
          method,
          ...(toolName === undefined ? {} : { tool: toolName }),
          auth_kind: resolved.authInfo.extra?.["authKind"],
          grant_key: grantSubject,
          client_key: pseudonymousOpenAiSubject("client", resolved.clientId),
          outcome:
            transportFailed || toolFailed || reply.raw.statusCode >= 500 ? "failure" : "success",
          status: reply.raw.statusCode,
          duration_ms: Math.max(0, Math.round(durationMs)),
          response_size_bucket: openAiResponseSizeBucket(responseBytes)
        },
        "custom_mcp_request"
      );
      await transport?.close().catch(() => undefined);
      await server?.close().catch(() => undefined);
      await Promise.allSettled(
        leases.map((lease) => options.rateLimiter.releaseConcurrency(lease))
      );
      releaseAdmission();
    }
  };
}

export function registerCustomMcpHttpRoutes(
  app: FastifyInstance,
  dependencies: ApiDependencies,
  options: CustomMcpHttpOptions
): void {
  const handleCustomPost = createCustomMcpPostHandler(
    app,
    dependencies,
    options,
    DEFAULT_CUSTOM_MCP_SURFACE_PROFILE
  );

  if (!app.hasContentTypeParser("application/octet-stream")) {
    app.addContentTypeParser(
      "application/octet-stream",
      { parseAs: "buffer", bodyLimit: 1 },
      (request, body, done) => {
        if (request.method !== "POST" || request.url !== "/custom" || body.length !== 0) {
          const error = new Error("Unsupported Media Type") as Error & {
            code: string;
            statusCode: number;
          };
          error.code = "FST_ERR_CTP_INVALID_MEDIA_TYPE";
          error.statusCode = 415;
          done(error);
          return;
        }
        done(null, undefined);
      }
    );
  }

  app.get("/.well-known/oauth-protected-resource/custom", async (request, reply) => {
    if (!requireCanonicalCustomMcpHost(request, reply, options.expectedHost)) {
      return;
    }
    return reply
      .header("Cache-Control", "public, max-age=300")
      .send(buildCustomMcpProtectedResourceMetadata());
  });

  app.get("/custom", async (request, reply) => {
    if (!requireCanonicalCustomMcpHost(request, reply, options.expectedHost)) {
      return;
    }
    return reply.header("Allow", "POST").status(405).send({ error: "method_not_allowed" });
  });

  app.delete("/custom", async (request, reply) => {
    if (!requireCanonicalCustomMcpHost(request, reply, options.expectedHost)) {
      return;
    }
    return reply.header("Allow", "POST").status(405).send({ error: "method_not_allowed" });
  });

  app.options("/custom", async (request, reply) => {
    if (!requireCanonicalCustomMcpHost(request, reply, options.expectedHost)) {
      return;
    }
    return reply.header("Allow", "POST, OPTIONS").status(204).send();
  });

  app.post("/custom", handleCustomPost);
}
