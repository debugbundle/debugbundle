import type { FastifyInstance } from "fastify";
import { z } from "zod";

import {
  CUSTOM_MCP_READ_SCOPES,
  CUSTOM_MCP_RESOURCE,
  CUSTOM_MCP_SCOPES,
  CUSTOM_MCP_WRITE_SCOPES,
  UNIFIED_MCP_ENDPOINT,
  isCustomMcpOrgWideScope,
  isCustomMcpWriteScope,
  validateCustomOAuthRedirectUri
} from "../../../../packages/auth/src/index.js";
import type { CustomMcpOAuthStore } from "../../../../packages/storage/src/index.js";

import { enforceRequestRateLimit, resolveBrowserSession } from "../api-helpers.js";
import type { ApiDependencies } from "../api-types.js";
import { recordAuditLog } from "../audit-logging.js";

const RevokeConnectionBodySchema = z.object({ grant_id: z.string().guid() }).strict();
const CreateOAuthClientBodySchema = z
  .object({
    client_name: z.string().trim().min(1).max(120),
    redirect_uri: z.string().trim().min(1).max(500)
  })
  .strict();
const ClientIdParamsSchema = z
  .object({
    clientId: z
      .string()
      .min(8)
      .max(128)
      .regex(/^[A-Za-z0-9_-]+$/)
  })
  .strict();
const InteractionIdParamsSchema = z
  .object({
    interactionId: z
      .string()
      .min(16)
      .max(256)
      .regex(/^[A-Za-z0-9_-]+$/)
  })
  .strict();
const InteractionDecisionBodySchema = z
  .object({
    decision: z.enum(["allow", "deny"]),
    scopes: z.array(z.enum(CUSTOM_MCP_SCOPES)).max(CUSTOM_MCP_SCOPES.length).optional(),
    project_ids: z.array(z.string().guid()).min(1).max(100).nullable().optional()
  })
  .strict();

export interface CustomMcpManagementConfig {
  customMcpEnabled: boolean;
  openAiMcpEnabled: boolean;
  canonicalMcpUrl?: string;
  store?: CustomMcpOAuthStore;
  resolveOrganizationName?: (input: {
    userId: string;
    organizationId: string;
  }) => Promise<string | undefined>;
}

function redirectHostOf(uri: string): string {
  try {
    return new URL(uri).host;
  } catch {
    return "";
  }
}

export function registerCustomMcpManagementRoutes(
  app: FastifyInstance,
  dependencies: ApiDependencies,
  config: CustomMcpManagementConfig
): void {
  app.get("/v1/mcp/config", async (request, reply) => {
    const session = await resolveBrowserSession(request.headers.cookie, dependencies);
    if (session === null) {
      return reply.status(401).send({ error: "invalid_session" });
    }
    reply.header("Cache-Control", "no-store");
    const canonicalUrl =
      config.canonicalMcpUrl ??
      (config.openAiMcpEnabled && config.customMcpEnabled
        ? UNIFIED_MCP_ENDPOINT
        : CUSTOM_MCP_RESOURCE);
    return reply.send({
      custom_mcp_enabled: config.customMcpEnabled,
      custom_mcp_url: canonicalUrl,
      openai_mcp_enabled: config.openAiMcpEnabled,
      openai_mcp_url: UNIFIED_MCP_ENDPOINT
    });
  });

  const store = config.store;
  if (store === undefined) {
    return;
  }

  app.get("/v1/mcp/connections", async (request, reply) => {
    const session = await resolveBrowserSession(request.headers.cookie, dependencies);
    if (session === null) {
      return reply.status(401).send({ error: "invalid_session" });
    }
    const now = Date.now();
    const connections = await store.listConnectionsForUser({
      userId: session.user_id,
      organizationId: session.organization_id
    });
    reply.header("Cache-Control", "no-store");
    return reply.send({
      connections: connections.map((connection) => ({
        grant_id: connection.grantId,
        client_id: connection.clientId,
        client_name: connection.clientName,
        client_type: connection.clientType,
        organization_name: connection.organizationName,
        product_scopes: connection.scopes,
        project_ids: connection.projectIds,
        consented_at: connection.consentedAt,
        expires_at: connection.expiresAt,
        revoked_at: connection.revokedAt,
        status:
          connection.revokedAt !== null
            ? "revoked"
            : new Date(connection.expiresAt).getTime() <= now
              ? "expired"
              : "active"
      }))
    });
  });

  app.post("/v1/mcp/connections/revoke", async (request, reply) => {
    const session = await resolveBrowserSession(request.headers.cookie, dependencies);
    if (session === null) {
      return reply.status(401).send({ error: "invalid_session" });
    }
    const parsed = RevokeConnectionBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "invalid_payload" });
    }
    const revoked = await store.revokeConnectionForUser({
      grantId: parsed.data.grant_id,
      userId: session.user_id,
      organizationId: session.organization_id
    });
    if (!revoked) {
      return reply.status(404).send({ error: "custom_mcp_connection_not_found" });
    }
    await recordAuditLog(dependencies.auditLogging, {
      organization_id: session.organization_id,
      actor_user_id: session.user_id,
      actor_type: "browser_session",
      action: "custom_mcp_connection.revoked",
      target_type: "custom_oauth_grant",
      target_id: parsed.data.grant_id,
      status: "success",
      ip_address: request.ip,
      metadata: { reason: "user_revoked" }
    });
    reply.header("Cache-Control", "no-store");
    return reply.send({ revoked: true });
  });

  app.get("/v1/mcp/oauth-clients", async (request, reply) => {
    const session = await resolveBrowserSession(request.headers.cookie, dependencies);
    if (session === null) {
      return reply.status(401).send({ error: "invalid_session" });
    }
    const clients = await store.listManualClientsForUser({
      userId: session.user_id,
      organizationId: session.organization_id
    });
    reply.header("Cache-Control", "no-store");
    return reply.send({
      clients: clients.map((client) => ({
        client_id: client.clientId,
        client_name: client.clientName,
        redirect_uris: client.redirectUris,
        created_at: client.createdAt
      }))
    });
  });

  app.post("/v1/mcp/oauth-clients", async (request, reply) => {
    const session = await resolveBrowserSession(request.headers.cookie, dependencies);
    if (session === null) {
      return reply.status(401).send({ error: "invalid_session" });
    }
    if (
      !(await enforceRequestRateLimit(request, reply, dependencies, {
        bucket: "management-write",
        subject: `member:${session.user_id}`
      }))
    ) {
      return;
    }
    const parsed = CreateOAuthClientBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "invalid_payload" });
    }
    const validatedRedirectUri = validateCustomOAuthRedirectUri(parsed.data.redirect_uri);
    if (validatedRedirectUri === null) {
      return reply.status(400).send({
        error: "invalid_redirect_uri",
        message: "Callback URL must be a valid public HTTPS URL (or localhost HTTP for CLI)."
      });
    }
    try {
      const created = await store.createManualClient({
        ownerUserId: session.user_id,
        organizationId: session.organization_id,
        clientName: parsed.data.client_name,
        redirectUri: validatedRedirectUri
      });
      await recordAuditLog(dependencies.auditLogging, {
        organization_id: session.organization_id,
        actor_user_id: session.user_id,
        actor_type: "browser_session",
        action: "custom_mcp_oauth_client.created",
        target_type: "custom_oauth_client",
        target_id: created.client.clientId,
        status: "success",
        ip_address: request.ip,
        metadata: { redirect_host: redirectHostOf(validatedRedirectUri) }
      });
      return reply
        .header("Cache-Control", "no-store")
        .status(201)
        .send({
          client: {
            client_id: created.client.clientId,
            client_name: created.client.clientName,
            redirect_uris: created.client.redirectUris,
            created_at: created.client.createdAt
          },
          client_secret: created.clientSecret
        });
    } catch (error) {
      if (error instanceof Error && error.message === "custom_oauth_client_limit_reached") {
        return reply.status(409).send({ error: "custom_oauth_client_limit_reached" });
      }
      throw error;
    }
  });

  app.delete("/v1/mcp/oauth-clients/:clientId", async (request, reply) => {
    const session = await resolveBrowserSession(request.headers.cookie, dependencies);
    if (session === null) {
      return reply.status(401).send({ error: "invalid_session" });
    }
    const params = ClientIdParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(400).send({ error: "invalid_client_id" });
    }
    const deleted = await store.deleteManualClientForUser({
      clientId: params.data.clientId,
      userId: session.user_id,
      organizationId: session.organization_id
    });
    if (!deleted) {
      return reply.status(404).send({ error: "custom_mcp_oauth_client_not_found" });
    }
    await recordAuditLog(dependencies.auditLogging, {
      organization_id: session.organization_id,
      actor_user_id: session.user_id,
      actor_type: "browser_session",
      action: "custom_mcp_oauth_client.deleted",
      target_type: "custom_oauth_client",
      target_id: params.data.clientId,
      status: "success",
      ip_address: request.ip,
      metadata: { reason: "user_deleted" }
    });
    reply.header("Cache-Control", "no-store");
    return reply.send({ deleted: true });
  });

  app.get("/v1/mcp/oauth/interaction/:interactionId", async (request, reply) => {
    if (
      !(await enforceRequestRateLimit(request, reply, dependencies, {
        bucket: "management-read",
        subject: `custom-oauth-interaction:${request.ip}`
      }))
    ) {
      return;
    }
    const params = InteractionIdParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(400).send({ error: "custom_oauth_interaction_invalid" });
    }
    const interaction = await store.findInteraction(params.data.interactionId);
    if (interaction === undefined) {
      return reply.status(404).send({ error: "custom_oauth_interaction_invalid" });
    }
    const session = await resolveBrowserSession(request.headers.cookie, dependencies);
    reply.header("Cache-Control", "no-store");
    if (session === null) {
      return reply.send({
        interaction: {
          interaction_id: params.data.interactionId,
          client_name: interaction.clientName,
          client_type: interaction.clientType,
          redirect_host: redirectHostOf(interaction.redirectUri),
          requested_scopes: interaction.scopes,
          available_scopes: {
            read: [...CUSTOM_MCP_READ_SCOPES],
            write: [...CUSTOM_MCP_WRITE_SCOPES]
          },
          expires_at: interaction.expiresAt,
          authentication_required: true
        }
      });
    }
    if (session.email_verified_at === null) {
      return reply.status(403).send({ error: "email_verification_required" });
    }
    if (
      interaction.clientType === "manual" &&
      (interaction.clientOwnerUserId !== session.user_id ||
        interaction.clientOrganizationId !== session.organization_id)
    ) {
      return reply.status(403).send({ error: "custom_oauth_client_owner_mismatch" });
    }
    const organizationName =
      (await config.resolveOrganizationName?.({
        userId: session.user_id,
        organizationId: session.organization_id
      })) ?? "Current organization";
    const listedProjects =
      (await dependencies.projectManagement?.listProjectsForUser?.({
        user_id: session.user_id,
        now: new Date().toISOString(),
        limit: 200,
        include_organization_grants: true
      })) ?? [];
    const projects = listedProjects
      .filter(
        (project) =>
          project.organization_id === session.organization_id &&
          project.shared_access_suspended !== true
      )
      .map((project) => ({
        project_id: project.project_id,
        name: project.name,
        color_tag: project.color_tag ?? null
      }));

    return reply.send({
      interaction: {
        interaction_id: params.data.interactionId,
        client_name: interaction.clientName,
        client_type: interaction.clientType,
        redirect_host: redirectHostOf(interaction.redirectUri),
        organization_name: organizationName,
        requested_scopes: interaction.scopes,
        available_scopes: {
          read: [...CUSTOM_MCP_READ_SCOPES],
          write: [...CUSTOM_MCP_WRITE_SCOPES]
        },
        projects,
        expires_at: interaction.expiresAt,
        authentication_required: false
      }
    });
  });

  app.post("/v1/mcp/oauth/interaction/:interactionId", async (request, reply) => {
    const session = await resolveBrowserSession(request.headers.cookie, dependencies);
    if (session === null) {
      return reply.status(401).send({ error: "invalid_session" });
    }
    if (
      !(await enforceRequestRateLimit(request, reply, dependencies, {
        bucket: "management-write",
        subject: `member:${session.user_id}`
      }))
    ) {
      return;
    }
    const params = InteractionIdParamsSchema.safeParse(request.params);
    const body = InteractionDecisionBodySchema.safeParse(request.body);
    if (!params.success || !body.success) {
      return reply.status(400).send({ error: "invalid_payload" });
    }

    if (body.data.decision === "deny") {
      const denied = await store.consumeInteractionAndDeny(params.data.interactionId);
      if (denied === undefined) {
        return reply.status(404).send({ error: "custom_oauth_interaction_invalid" });
      }
      const redirectUrl = new URL(denied.redirectUri);
      redirectUrl.searchParams.set("error", "access_denied");
      redirectUrl.searchParams.set(
        "error_description",
        "The user denied the authorization request."
      );
      if (denied.state !== null && denied.state.length > 0) {
        redirectUrl.searchParams.set("state", denied.state);
      }
      redirectUrl.searchParams.set("iss", denied.issuer);
      reply.header("Cache-Control", "no-store");
      return reply.send({ redirect_url: redirectUrl.toString() });
    }

    if (session.email_verified_at === null) {
      return reply.status(403).send({ error: "email_verification_required" });
    }
    const interaction = await store.findInteraction(params.data.interactionId);
    if (interaction === undefined) {
      return reply.status(404).send({ error: "custom_oauth_interaction_invalid" });
    }
    if (
      interaction.clientType === "manual" &&
      (interaction.clientOwnerUserId !== session.user_id ||
        interaction.clientOrganizationId !== session.organization_id)
    ) {
      return reply.status(403).send({ error: "custom_oauth_client_owner_mismatch" });
    }

    let approvedProjectIds: string[] | null = null;
    if (body.data.project_ids !== undefined && body.data.project_ids !== null) {
      const uniqueIds = [...new Set(body.data.project_ids)];
      const projectManagement = dependencies.projectManagement;
      if (projectManagement?.resolveProjectAccessForUser === undefined) {
        return reply.status(503).send({ error: "project_access_unavailable" });
      }
      for (const projectId of uniqueIds) {
        const access = await projectManagement.resolveProjectAccessForUser({
          user_id: session.user_id,
          project_id: projectId,
          include_organization_grants: true
        });
        if (
          access === null ||
          access.organization_id !== session.organization_id ||
          access.shared_access_suspended === true
        ) {
          return reply.status(403).send({ error: "custom_oauth_project_forbidden" });
        }
      }
      approvedProjectIds = uniqueIds;
    }

    const validScopeSet = new Set<string>(CUSTOM_MCP_SCOPES);
    const chosenScopes = body.data.scopes ?? interaction.scopes;
    const selectedScopes = [...new Set(chosenScopes)].filter(
      (scope) =>
        validScopeSet.has(scope) && (approvedProjectIds === null || !isCustomMcpOrgWideScope(scope))
    );
    if (selectedScopes.length === 0) {
      return reply.status(400).send({ error: "custom_oauth_scopes_invalid" });
    }

    const approved = await store.consumeInteractionAndApprove({
      interactionId: params.data.interactionId,
      userId: session.user_id,
      organizationId: session.organization_id,
      scopes: selectedScopes,
      projectIds: approvedProjectIds
    });
    if (approved === undefined) {
      return reply.status(404).send({ error: "custom_oauth_interaction_invalid" });
    }

    await recordAuditLog(dependencies.auditLogging, {
      organization_id: session.organization_id,
      actor_user_id: session.user_id,
      actor_type: "browser_session",
      action: "custom_mcp_connection.approved",
      target_type: "custom_oauth_client",
      target_id: interaction.clientId,
      status: "success",
      ip_address: request.ip,
      metadata: {
        client_type: interaction.clientType,
        scope_count: selectedScopes.length,
        write_scope_count: selectedScopes.filter((scope) => isCustomMcpWriteScope(scope)).length,
        project_scoped: approvedProjectIds !== null
      }
    });

    const redirectUrl = new URL(approved.redirectUri);
    redirectUrl.searchParams.set("code", approved.code);
    if (approved.state !== null && approved.state.length > 0) {
      redirectUrl.searchParams.set("state", approved.state);
    }
    redirectUrl.searchParams.set("iss", approved.issuer);
    reply.header("Cache-Control", "no-store");
    return reply.send({ redirect_url: redirectUrl.toString() });
  });
}
