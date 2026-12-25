import { IncidentTrendsQuerySchema } from "../../../../packages/shared-types/src/incident-trends.js";
import { memberReadScope, memberJobRequest } from "../member-access-scope.js";
import type { ProjectJobInitiator } from "../../../../packages/storage/src/project-job-authorization.js";
import type { FastifyInstance, FastifyReply } from "fastify";
import { projectEvidenceView } from "../../../../packages/storage/src/project-evidence-projection.js";

import { sanitizeTelemetry } from "../../../../packages/redaction/src/index.js";

import {
  buildBundleObjectKey,
  buildIncidentContextRecord,
  buildReproductionObjectKey,
  type IncidentContextArtifactRecord,
  type ResolveMemberResult,
  type IncidentRetrievalRecord
} from "../../../../packages/storage/src/index.js";
import { readSanitizedArtifactAsync } from "../../../../packages/storage/src/artifact-privacy.js";
import { buildCompactAgentBrief } from "../../../../packages/bundle-engine/src/enrichment.js";
import { TELEMETRY_PRIVACY_POLICY_VERSION } from "../../../../packages/redaction/src/index.js";
import { tokenAllowsProject } from "../../../../packages/auth/src/project-authorization.js";
import type { ApiDependencies } from "../api-types.js";
import {
  isObjectNotFoundError,
  parseIncidentsCursor,
  parseLogsCursor,
  requireRateLimitedMemberAuth,
  serializeCursorTimestamp
} from "../api-helpers.js";
import {
  BulkIncidentMutationBodySchema,
  IncidentParamsSchema,
  IncidentsQuerySchema,
  LogsQuerySchema
} from "../schemas.js";

function sendSafeIncidentResponse(reply: FastifyReply, value: unknown): FastifyReply {
  const result = sanitizeTelemetry(value, { maxTotalBytes: 512 * 1024 });
  return result.ok
    ? reply.status(200).send(result.value)
    : reply.status(503).send({ error: "privacy_projection_unavailable" });
}

async function readBundleArtifactForIncident(input: {
  initiating_authority?: ProjectJobInitiator;
  dependencies: ApiDependencies;
  organizationId: string;
  incidentId: string;
  projectId: string;
}): Promise<IncidentContextArtifactRecord> {
  const key = buildBundleObjectKey(input.projectId, input.incidentId);

  try {
    const compressed = await input.dependencies.objectStoreReader.getObject({ key });
    const body = await readSanitizedArtifactAsync(compressed);
    return body === null
      ? { status: "failed", reason: "bundle_artifact_unavailable" }
      : { status: "ready", body };
  } catch (error) {
    if (isObjectNotFoundError(error)) {
      const failureReason =
        await input.dependencies.incidentRetrieval.getBundleFailureReasonForOrganization?.({
          organization_id: input.organizationId,
          incident_id: input.incidentId
        });

      if (failureReason === "monthly_quota_exceeded") {
        return {
          status: "failed",
          reason: failureReason
        };
      }

      if (input.dependencies.bundleRegeneration !== undefined) {
        const regenerationQueued = await input.dependencies.bundleRegeneration.requestRegeneration({
          ...(input.initiating_authority === undefined
            ? {}
            : { initiating_authority: input.initiating_authority }),
          organization_id: input.organizationId,
          project_id: input.projectId,
          incident_id: input.incidentId
        });

        if (!regenerationQueued) {
          return {
            status: "failed",
            reason: "bundle_source_unavailable"
          };
        }
      }

      return {
        status: "pending"
      };
    }

    return {
      status: "failed",
      reason: "bundle_artifact_unavailable"
    };
  }
}

async function readReproductionArtifactForIncident(input: {
  dependencies: ApiDependencies;
  incidentId: string;
  projectId: string;
}): Promise<IncidentContextArtifactRecord> {
  const key = buildReproductionObjectKey(input.projectId, input.incidentId);

  try {
    const compressed = await input.dependencies.objectStoreReader.getObject({ key });
    const body = await readSanitizedArtifactAsync(compressed);
    return body === null
      ? { status: "failed", reason: "reproduction_artifact_unavailable" }
      : { status: "ready", body };
  } catch (error) {
    if (isObjectNotFoundError(error)) {
      return {
        status: "pending"
      };
    }

    return {
      status: "failed",
      reason: "reproduction_artifact_unavailable"
    };
  }
}

async function resolveProjectOrganizationId(input: {
  dependencies: ApiDependencies;
  member: ResolveMemberResult;
  fallbackOrganizationId: string;
  projectId: string;
}): Promise<string | null> {
  const access = await input.dependencies.projectManagement?.resolveProjectAccessForUser?.({
    user_id: input.member.member_id,
    ...memberReadScope(input.member),
    project_id: input.projectId
  });

  if (
    input.member.token_policy !== undefined &&
    (access == null ||
      !tokenAllowsProject(input.member.token_policy, {
        project_id: input.projectId,
        organization_id: access.organization_id,
        origin_project_ids: access.origin_project_ids ?? [input.projectId],
        action: "read"
      }))
  )
    return null;
  return access?.organization_id ?? input.fallbackOrganizationId;
}

function dedupeIncidentIds(incidentIds: string[]): string[] {
  return [...new Set(incidentIds)];
}

async function resolveBulkIncidentOrganizationGroups(input: {
  dependencies: ApiDependencies;
  member: ResolveMemberResult;
  incidentIds: string[];
}): Promise<{ incidents: IncidentRetrievalRecord[]; groups: Map<string, string[]> } | null> {
  const incidents = await Promise.all(
    input.incidentIds.map((incidentId) =>
      input.dependencies.incidentRetrieval.getIncidentForOrganization({
        organization_id: input.member.organization_id,
        incident_id: incidentId,
        ...memberReadScope(input.member),
        user_id: input.member.member_id
      })
    )
  );

  if (incidents.some((incident) => incident === null)) {
    return null;
  }

  const resolvedIncidents = incidents as IncidentRetrievalRecord[];
  const organizationIds = await Promise.all(
    resolvedIncidents.map((incident) =>
      resolveProjectOrganizationId({
        dependencies: input.dependencies,
        member: input.member,
        fallbackOrganizationId: input.member.organization_id,
        projectId: incident.project_id
      })
    )
  );

  const groups = new Map<string, string[]>();
  for (const [index, organizationId] of organizationIds.entries()) {
    if (organizationId === null) return null;
    const incidentId = resolvedIncidents[index]!.incident_id;
    const current = groups.get(organizationId);
    if (current === undefined) {
      groups.set(organizationId, [incidentId]);
    } else {
      current.push(incidentId);
    }
  }

  return { incidents: resolvedIncidents, groups };
}

export function registerIncidentRoutes(app: FastifyInstance, dependencies: ApiDependencies): void {
  app.get("/v1/incidents/trends", async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "retrieval-read"
    );
    if (!member) return;
    const query = IncidentTrendsQuerySchema.safeParse(request.query);
    if (!query.success) return reply.status(400).send({ error: "invalid_query" });
    let timezone: string;
    try {
      timezone = new Intl.DateTimeFormat("en", { timeZone: query.data.timezone }).resolvedOptions()
        .timeZone;
    } catch {
      return reply.status(400).send({ error: "invalid_query" });
    }
    if (!dependencies.incidentRetrieval.readTrends)
      return reply.status(503).send({ error: "incident_trends_unavailable" });
    return reply.send(
      await dependencies.incidentRetrieval.readTrends({
        user_id: member.member_id,
        ...memberReadScope(member),
        ...(query.data.project_id ? { project_id: query.data.project_id } : {}),
        timezone
      })
    );
  });
  app.get("/v1/incidents", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "retrieval-read"
    );
    if (member === null) {
      return;
    }

    const parsedQuery = IncidentsQuerySchema.safeParse(request.query);
    if (!parsedQuery.success) {
      return reply.status(400).send({
        error: "invalid_query"
      });
    }

    const parsedCursor = parseIncidentsCursor(parsedQuery.data.cursor);
    if (parsedQuery.data.cursor !== undefined && parsedCursor === null) {
      return reply.status(400).send({
        error: "invalid_query"
      });
    }

    const incidentsRequest: {
      organization_id: string;
      user_id?: string;
      project_id?: string;
      environment?: string;
      service?: string;
      status?: "active" | "open" | "resolved" | "regressed";
      severity?: "low" | "medium" | "high" | "critical";
      first_seen_after?: string;
      attention_after?: string;
      cursor?: { last_seen_at: string; incident_id: string };
      limit: number;
    } = {
      organization_id: member.organization_id,
      ...memberReadScope(member),
      user_id: member.member_id,
      limit: parsedQuery.data.limit
    };

    if (parsedQuery.data.project_id !== undefined) {
      incidentsRequest.project_id = parsedQuery.data.project_id;
    }
    if (parsedQuery.data.environment !== undefined) {
      incidentsRequest.environment = parsedQuery.data.environment;
    }
    if (parsedQuery.data.service !== undefined) {
      incidentsRequest.service = parsedQuery.data.service;
    }
    if (parsedQuery.data.status !== undefined) {
      incidentsRequest.status = parsedQuery.data.status;
    }
    if (parsedQuery.data.severity !== undefined) {
      incidentsRequest.severity = parsedQuery.data.severity;
    }
    if (parsedQuery.data.first_seen_after !== undefined) {
      incidentsRequest.first_seen_after = parsedQuery.data.first_seen_after;
    }
    if (parsedQuery.data.attention_after !== undefined) {
      incidentsRequest.attention_after = parsedQuery.data.attention_after;
    }
    if (parsedCursor !== null) {
      incidentsRequest.cursor = parsedCursor;
    }

    const incidents =
      await dependencies.incidentRetrieval.listIncidentsForOrganization(incidentsRequest);
    const totalCount =
      parsedCursor === null
        ? await dependencies.incidentRetrieval.countIncidentsForOrganization?.(incidentsRequest)
        : undefined;

    const nextCursorRecord =
      incidents.length >= parsedQuery.data.limit ? incidents.at(-1) : undefined;
    const nextCursor =
      nextCursorRecord === undefined
        ? null
        : `${serializeCursorTimestamp(nextCursorRecord.last_seen_at)}|${nextCursorRecord.incident_id}`;

    return sendSafeIncidentResponse(reply, {
      incidents: incidents.map((incident) =>
        projectEvidenceView(incident, parsedQuery.data.project_id)
      ),
      next_cursor: nextCursor,
      ...(totalCount === undefined
        ? {}
        : {
            total_pages: Math.max(1, Math.ceil(totalCount / parsedQuery.data.limit)),
            ...(parsedQuery.data.include_total_count === "true" ? { total_count: totalCount } : {})
          })
    });
  });

  app.post("/v1/incidents/resolve", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "retrieval-write"
    );
    if (member === null) {
      return;
    }

    if (dependencies.incidentRetrieval.resolveIncidentsForOrganization === undefined) {
      return reply.status(500).send({
        error: "incident_resolution_unavailable"
      });
    }

    const parsedBody = BulkIncidentMutationBodySchema.safeParse(request.body);
    if (!parsedBody.success) {
      return reply.status(400).send({
        error: "invalid_body"
      });
    }

    const incidentIds = dedupeIncidentIds(parsedBody.data.incident_ids);
    const targets = await resolveBulkIncidentOrganizationGroups({
      dependencies,
      member,
      incidentIds
    });
    if (targets === null) {
      return reply.status(404).send({
        error: "incident_not_found"
      });
    }

    const resolvedAt = new Date().toISOString();
    const incidentsById = new Map<string, IncidentRetrievalRecord>();
    for (const [organizationId, groupedIncidentIds] of targets.groups.entries()) {
      const incidents = await dependencies.incidentRetrieval.resolveIncidentsForOrganization({
        organization_id: organizationId,
        incident_ids: groupedIncidentIds,
        ...memberReadScope(member),
        user_id: member.member_id,
        resolved_by_member_id: member.member_id,
        resolved_at: resolvedAt
      });
      for (const incident of incidents) {
        incidentsById.set(incident.incident_id, incident);
      }
    }

    if (incidentsById.size !== incidentIds.length) {
      return reply.status(404).send({
        error: "incident_not_found"
      });
    }

    return sendSafeIncidentResponse(reply, {
      incidents: incidentIds.map((incidentId) =>
        projectEvidenceView(incidentsById.get(incidentId)!)
      )
    });
  });

  app.post("/v1/incidents/reopen", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "retrieval-write"
    );
    if (member === null) {
      return;
    }

    if (dependencies.incidentRetrieval.reopenIncidentsForOrganization === undefined) {
      return reply.status(500).send({
        error: "incident_reopen_unavailable"
      });
    }

    const parsedBody = BulkIncidentMutationBodySchema.safeParse(request.body);
    if (!parsedBody.success) {
      return reply.status(400).send({
        error: "invalid_body"
      });
    }

    const incidentIds = dedupeIncidentIds(parsedBody.data.incident_ids);
    const targets = await resolveBulkIncidentOrganizationGroups({
      dependencies,
      member,
      incidentIds
    });
    if (targets === null) {
      return reply.status(404).send({
        error: "incident_not_found"
      });
    }

    const incidentsById = new Map<string, IncidentRetrievalRecord>();
    for (const [organizationId, groupedIncidentIds] of targets.groups.entries()) {
      const incidents = await dependencies.incidentRetrieval.reopenIncidentsForOrganization({
        organization_id: organizationId,
        incident_ids: groupedIncidentIds,
        ...memberReadScope(member),
        user_id: member.member_id
      });
      for (const incident of incidents) {
        incidentsById.set(incident.incident_id, incident);
      }
    }

    if (incidentsById.size !== incidentIds.length) {
      return reply.status(404).send({
        error: "incident_not_found"
      });
    }

    return sendSafeIncidentResponse(reply, {
      incidents: incidentIds.map((incidentId) =>
        projectEvidenceView(incidentsById.get(incidentId)!)
      )
    });
  });

  app.get("/v1/incidents/:id", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "retrieval-read"
    );
    if (member === null) {
      return;
    }

    const parsedParams = IncidentParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({
        error: "invalid_incident_id"
      });
    }

    const incident = await dependencies.incidentRetrieval.getIncidentForOrganization({
      organization_id: member.organization_id,
      incident_id: parsedParams.data.id,
      ...memberReadScope(member),
      user_id: member.member_id
    });

    if (incident === null) {
      return reply.status(404).send({
        error: "incident_not_found"
      });
    }

    return sendSafeIncidentResponse(reply, {
      incident: projectEvidenceView(incident)
    });
  });

  app.get("/v1/incidents/:id/context", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "retrieval-read"
    );
    if (member === null) {
      return;
    }

    const parsedParams = IncidentParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({
        error: "invalid_incident_id"
      });
    }

    const incident = await dependencies.incidentRetrieval.getIncidentForOrganization({
      organization_id: member.organization_id,
      incident_id: parsedParams.data.id,
      ...memberReadScope(member),
      user_id: member.member_id
    });

    if (incident === null) {
      return reply.status(404).send({
        error: "incident_not_found"
      });
    }

    const projectOrganizationId = await resolveProjectOrganizationId({
      dependencies,
      member: member,
      fallbackOrganizationId: member.organization_id,
      projectId: incident.project_id
    });
    if (projectOrganizationId === null)
      return reply.status(404).send({ error: "incident_not_found" });

    const [bundle, loadedReproduction, logs] = await Promise.all([
      readBundleArtifactForIncident({
        ...memberJobRequest(member),
        dependencies,
        organizationId: projectOrganizationId,
        incidentId: incident.incident_id,
        projectId: incident.project_id
      }),
      readReproductionArtifactForIncident({
        dependencies,
        incidentId: incident.incident_id,
        projectId: incident.project_id
      }),
      dependencies.incidentRetrieval.listIncidentLogsForOrganization({
        organization_id: member.organization_id,
        ...memberReadScope(member),
        user_id: member.member_id,
        incident_id: incident.incident_id,
        limit: 20
      })
    ]);

    // When the separate reproduction artifact is not yet present but the bundle already
    // embeds deterministic reproduction guidance, surface it directly as ready.
    const embeddedRepro =
      loadedReproduction.status === "pending" &&
      bundle.status === "ready" &&
      bundle.body !== null &&
      typeof bundle.body === "object" &&
      "reproduction" in bundle.body &&
      (bundle.body as Record<string, unknown>)["reproduction"] !== null &&
      typeof (bundle.body as Record<string, unknown>)["reproduction"] === "object"
        ? {
            status: "ready" as const,
            body: (bundle.body as Record<string, unknown>)["reproduction"]
          }
        : loadedReproduction;

    const queryObj =
      request.query !== null && typeof request.query === "object"
        ? (request.query as Record<string, unknown>)
        : {};
    const compactRequested = queryObj["compact"] === "true" || queryObj["compact"] === "1";

    if (compactRequested && bundle.status === "ready" && bundle.body !== null && typeof bundle.body === "object") {
      const brief = buildCompactAgentBrief(bundle.body as Parameters<typeof buildCompactAgentBrief>[0]);
      return sendSafeIncidentResponse(reply, {
        compact: true,
        incident: projectEvidenceView(incident),
        brief,
        reproduction: embeddedRepro
      });
    }

    const record = buildIncidentContextRecord({
      incident: projectEvidenceView(incident),
      bundle,
      reproduction: embeddedRepro,
      logs: {
        logs,
        next_cursor: null
      }
    });

    // bundle.body and reproduction.body already passed readSanitizedArtifactAsync;
    // sanitize only the remaining outer metadata fields to avoid double traversal.
    const { bundle: bundleArtifact, reproduction: reproArtifact, ...outerFields } = record;
    const sanitizedOuter = sanitizeTelemetry(outerFields, { maxTotalBytes: 256 * 1024 });
    if (!sanitizedOuter.ok || sanitizedOuter.value === null || typeof sanitizedOuter.value !== "object") {
      return reply.status(503).send({ error: "privacy_projection_unavailable" });
    }
    return reply.status(200).send({
      ...(sanitizedOuter.value as Record<string, unknown>),
      bundle: bundleArtifact,
      reproduction: reproArtifact
    });
  });

  app.post("/v1/incidents/:id/resolve", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "retrieval-write"
    );
    if (member === null) {
      return;
    }

    if (dependencies.incidentRetrieval.resolveIncidentForOrganization === undefined) {
      return reply.status(500).send({
        error: "incident_resolution_unavailable"
      });
    }

    const parsedParams = IncidentParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({
        error: "invalid_incident_id"
      });
    }

    const existingIncident = await dependencies.incidentRetrieval.getIncidentForOrganization({
      organization_id: member.organization_id,
      incident_id: parsedParams.data.id,
      ...memberReadScope(member),
      user_id: member.member_id
    });

    if (existingIncident === null) {
      return reply.status(404).send({
        error: "incident_not_found"
      });
    }

    const projectOrganizationId = await resolveProjectOrganizationId({
      dependencies,
      member: member,
      fallbackOrganizationId: member.organization_id,
      projectId: existingIncident.project_id
    });
    if (projectOrganizationId === null)
      return reply.status(404).send({ error: "incident_not_found" });

    const incident = await dependencies.incidentRetrieval.resolveIncidentForOrganization({
      organization_id: projectOrganizationId,
      incident_id: parsedParams.data.id,
      ...memberReadScope(member),
      user_id: member.member_id,
      resolved_by_member_id: member.member_id,
      resolved_at: new Date().toISOString()
    });

    if (incident === null) {
      return reply.status(404).send({
        error: "incident_not_found"
      });
    }

    return sendSafeIncidentResponse(reply, {
      incident: projectEvidenceView(incident)
    });
  });

  app.post("/v1/incidents/:id/reopen", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "retrieval-write"
    );
    if (member === null) {
      return;
    }

    if (dependencies.incidentRetrieval.reopenIncidentForOrganization === undefined) {
      return reply.status(500).send({
        error: "incident_reopen_unavailable"
      });
    }

    const parsedParams = IncidentParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({
        error: "invalid_incident_id"
      });
    }

    const existingIncident = await dependencies.incidentRetrieval.getIncidentForOrganization({
      organization_id: member.organization_id,
      incident_id: parsedParams.data.id,
      ...memberReadScope(member),
      user_id: member.member_id
    });

    if (existingIncident === null) {
      return reply.status(404).send({
        error: "incident_not_found"
      });
    }

    const projectOrganizationId = await resolveProjectOrganizationId({
      dependencies,
      member: member,
      fallbackOrganizationId: member.organization_id,
      projectId: existingIncident.project_id
    });
    if (projectOrganizationId === null)
      return reply.status(404).send({ error: "incident_not_found" });

    const incident = await dependencies.incidentRetrieval.reopenIncidentForOrganization({
      organization_id: projectOrganizationId,
      incident_id: parsedParams.data.id,
      ...memberReadScope(member),
      user_id: member.member_id
    });

    if (incident === null) {
      return reply.status(404).send({
        error: "incident_not_found"
      });
    }

    return sendSafeIncidentResponse(reply, {
      incident: projectEvidenceView(incident)
    });
  });

  app.get("/v1/incidents/:id/bundle", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "retrieval-read"
    );
    if (member === null) {
      return;
    }

    const parsedParams = IncidentParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({
        error: "invalid_incident_id"
      });
    }

    const incident = await dependencies.incidentRetrieval.getIncidentForOrganization({
      organization_id: member.organization_id,
      incident_id: parsedParams.data.id,
      ...memberReadScope(member),
      user_id: member.member_id
    });

    if (incident === null) {
      return reply.status(404).send({
        error: "incident_not_found"
      });
    }

    const projectOrganizationId = await resolveProjectOrganizationId({
      dependencies,
      member: member,
      fallbackOrganizationId: member.organization_id,
      projectId: incident.project_id
    });
    if (projectOrganizationId === null)
      return reply.status(404).send({ error: "incident_not_found" });

    const key = buildBundleObjectKey(incident.project_id, incident.incident_id);

    let compressed: Buffer;
    try {
      compressed = await dependencies.objectStoreReader.getObject({ key });
    } catch (error) {
      if (isObjectNotFoundError(error)) {
        const failureReason =
          await dependencies.incidentRetrieval.getBundleFailureReasonForOrganization?.({
            organization_id: projectOrganizationId,
            incident_id: parsedParams.data.id
          });

        // Non-retryable: quota exceeded is a billing-level block.
        if (failureReason === "monthly_quota_exceeded") {
          return reply.status(200).send({
            status: "failed",
            reason: failureReason
          });
        }

        // Attempt auto-regeneration: the events still exist, so re-enqueue a build.
        if (dependencies.bundleRegeneration !== undefined) {
          const regenerationQueued = await dependencies.bundleRegeneration.requestRegeneration({
            ...memberJobRequest(member),
            organization_id: projectOrganizationId,
            project_id: incident.project_id,
            incident_id: incident.incident_id
          });

          if (!regenerationQueued) {
            return reply.status(200).send({
              status: "failed",
              reason: "bundle_source_unavailable"
            });
          }
        }

        return reply.status(200).send({
          status: "pending"
        });
      }

      return reply.status(200).send({
        status: "failed",
        reason: "bundle_artifact_unavailable"
      });
    }

    try {
      const parsedBundle = await readSanitizedArtifactAsync(compressed);
      if (parsedBundle === null) throw new Error("bundle_artifact_invalid");
      return reply
        .header("x-debugbundle-privacy-policy", TELEMETRY_PRIVACY_POLICY_VERSION)
        .status(200)
        .send(parsedBundle);
    } catch {
      return reply.status(200).send({
        status: "failed",
        reason: "bundle_artifact_invalid"
      });
    }
  });

  app.get("/v1/incidents/:id/reproduction", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "retrieval-read"
    );
    if (member === null) {
      return;
    }

    const parsedParams = IncidentParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({
        error: "invalid_incident_id"
      });
    }

    const incident = await dependencies.incidentRetrieval.getIncidentForOrganization({
      organization_id: member.organization_id,
      incident_id: parsedParams.data.id,
      ...memberReadScope(member),
      user_id: member.member_id
    });

    if (incident === null) {
      return reply.status(404).send({
        error: "incident_not_found"
      });
    }

    if (
      member.token_policy !== undefined &&
      (await resolveProjectOrganizationId({
        dependencies,
        member,
        fallbackOrganizationId: member.organization_id,
        projectId: incident.project_id
      })) === null
    )
      return reply.status(404).send({ error: "incident_not_found" });
    const key = buildReproductionObjectKey(incident.project_id, incident.incident_id);

    try {
      const body = await dependencies.objectStoreReader.getObject({ key });
      const parsedReproduction = await readSanitizedArtifactAsync(body);
      if (parsedReproduction === null) throw new Error("reproduction_artifact_unavailable");
      return reply
        .header("x-debugbundle-privacy-policy", TELEMETRY_PRIVACY_POLICY_VERSION)
        .status(200)
        .send(parsedReproduction);
    } catch (error) {
      if (isObjectNotFoundError(error)) {
        return reply.status(200).send({
          status: "pending"
        });
      }

      return reply.status(404).send({
        error: "reproduction_not_found"
      });
    }
  });

  app.get("/v1/logs", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "retrieval-read"
    );
    if (member === null) {
      return;
    }

    const parsedQuery = LogsQuerySchema.safeParse(request.query);
    if (!parsedQuery.success) {
      return reply.status(400).send({
        error: "invalid_query"
      });
    }

    const parsedCursor = parseLogsCursor(parsedQuery.data.cursor);
    if (parsedQuery.data.cursor !== undefined && parsedCursor === null) {
      return reply.status(400).send({
        error: "invalid_query"
      });
    }

    const logsRequest: {
      organization_id: string;
      user_id?: string;
      incident_id: string;
      limit: number;
      level?: string;
      cursor?: { occurred_at: string; event_id: string };
    } = {
      organization_id: member.organization_id,
      ...memberReadScope(member),
      user_id: member.member_id,
      incident_id: parsedQuery.data.incident_id,
      limit: parsedQuery.data.limit
    };

    if (parsedQuery.data.level !== undefined) {
      logsRequest.level = parsedQuery.data.level;
    }
    if (parsedCursor !== null) {
      logsRequest.cursor = parsedCursor;
    }

    const logs = await dependencies.incidentRetrieval.listIncidentLogsForOrganization(logsRequest);

    const nextCursorRecord = logs.length >= parsedQuery.data.limit ? logs.at(-1) : undefined;
    const nextCursor =
      nextCursorRecord === undefined
        ? null
        : `${serializeCursorTimestamp(nextCursorRecord.occurred_at)}|${nextCursorRecord.event_id}`;

    return sendSafeIncidentResponse(reply, {
      logs,
      next_cursor: nextCursor
    });
  });
}
