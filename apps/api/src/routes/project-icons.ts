import type { FastifyInstance } from "fastify";
import {
  ALLOWED_PROJECT_ICON_UPLOAD_CONTENT_TYPES,
  MAX_PROJECT_ICON_UPLOAD_BYTES
} from "../../../../packages/shared-types/src/index.js";
import {
  fetchAndSaveProjectFavicon,
  removeProjectIcon,
  saveCustomProjectIcon,
  type ProjectIconMetadataStore
} from "../../../../packages/storage/src/index.js";
import type { ApiDependencies } from "../api-types.js";
import { isSharedProjectAccessSuspended, requireRateLimitedMemberAuth } from "../api-helpers.js";
import { recordAuditLog, resolveAuditActorType } from "../audit-logging.js";
import { memberReadScope } from "../member-access-scope.js";
import { rejectConsolidatedProjectWrite } from "../project-consolidation-http.js";
import { ProjectParamsSchema } from "../schemas.js";

function resolveIconStore(
  projectManagement: ApiDependencies["projectManagement"]
): ProjectIconMetadataStore | null {
  if (
    projectManagement?.getProjectIconMetadata === undefined ||
    projectManagement.saveProjectIconMetadata === undefined ||
    projectManagement.clearProjectIconMetadata === undefined
  ) {
    return null;
  }

  return {
    getProjectIconMetadata: projectManagement.getProjectIconMetadata,
    saveProjectIconMetadata: projectManagement.saveProjectIconMetadata,
    clearProjectIconMetadata: projectManagement.clearProjectIconMetadata
  };
}

export function triggerBackgroundProjectFaviconFetch(
  dependencies: ApiDependencies,
  input: { projectId: string; websiteUrl: string }
): void {
  const iconStore = resolveIconStore(dependencies.projectManagement);
  if (iconStore === null || dependencies.objectStoreWriter === undefined) return;

  void fetchAndSaveProjectFavicon({
    project_id: input.projectId,
    website_url: input.websiteUrl,
    store: iconStore,
    objectStoreWriter: dependencies.objectStoreWriter,
    replaceCustom: false,
    ...(dependencies.projectIconFetchOptions === undefined
      ? {}
      : { fetchOptions: dependencies.projectIconFetchOptions })
  }).catch(() => undefined);
}

async function reloadProjectRecord(
  dependencies: ApiDependencies,
  member: NonNullable<Awaited<ReturnType<typeof requireRateLimitedMemberAuth>>>,
  projectId: string
): Promise<unknown> {
  const projectManagement = dependencies.projectManagement;
  if (projectManagement?.listProjectsForUser === undefined) return null;
  const rows = await projectManagement.listProjectsForUser({
    ...memberReadScope(member),
    user_id: member.member_id,
    now: new Date().toISOString(),
    limit: 1,
    project_id: projectId
  });
  return rows[0] ?? null;
}

export function registerProjectIconRoutes(
  app: FastifyInstance,
  dependencies: ApiDependencies
): void {
  app.get("/v1/projects/:id/icon", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "management-read"
    );
    if (member === null) return;

    const projectManagement = dependencies.projectManagement;
    const iconStore = resolveIconStore(projectManagement);
    if (
      projectManagement === undefined ||
      projectManagement.resolveProjectAccessForUser === undefined ||
      iconStore === null
    ) {
      return reply.status(404).send({ error: "projects_not_available" });
    }

    const parsedParams = ProjectParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({ error: "invalid_project_id" });
    }

    const access = await projectManagement.resolveProjectAccessForUser({
      ...memberReadScope(member),
      user_id: member.member_id,
      project_id: parsedParams.data.id
    });
    if (access === null) {
      return reply.status(404).send({ error: "project_not_found" });
    }
    if (isSharedProjectAccessSuspended(access)) {
      return reply.status(403).send({ error: "shared_access_suspended" });
    }

    const canonicalProjectId = access.canonical_project_id ?? access.project_id;
    let metadata = await iconStore.getProjectIconMetadata(canonicalProjectId);
    if (metadata === null) {
      return reply.status(404).send({ error: "project_not_found" });
    }

    // Lazy one-time fetch when a project has a website_url whose favicon has not been attempted yet.
    if (
      metadata.icon_object_key === null &&
      metadata.website_url !== null &&
      metadata.icon_updated_at === null &&
      dependencies.objectStoreWriter !== undefined
    ) {
      const fetched = await fetchAndSaveProjectFavicon({
        project_id: canonicalProjectId,
        website_url: metadata.website_url,
        store: iconStore,
        objectStoreWriter: dependencies.objectStoreWriter,
        replaceCustom: false,
        ...(dependencies.projectIconFetchOptions === undefined
          ? {}
          : { fetchOptions: dependencies.projectIconFetchOptions })
      });
      if (fetched.metadata !== null) {
        metadata = fetched.metadata;
      }
    }

    if (metadata.icon_object_key === null || metadata.icon_content_type === null) {
      reply.header("Cache-Control", "private, no-store");
      return reply.status(404).send({ error: "icon_not_found" });
    }

    let body = await dependencies.objectStoreReader
      .getObject({
        key: metadata.icon_object_key,
        maxBytes: MAX_PROJECT_ICON_UPLOAD_BYTES
      })
      .catch(() => null);

    // Self-heal once if an auto-fetched favicon object is missing from object storage.
    if (
      body === null &&
      metadata.icon_source === "favicon" &&
      metadata.website_url !== null &&
      dependencies.objectStoreWriter !== undefined
    ) {
      const refreshed = await fetchAndSaveProjectFavicon({
        project_id: canonicalProjectId,
        website_url: metadata.website_url,
        store: iconStore,
        objectStoreWriter: dependencies.objectStoreWriter,
        replaceCustom: false,
        ...(dependencies.projectIconFetchOptions === undefined
          ? {}
          : { fetchOptions: dependencies.projectIconFetchOptions })
      });
      if (
        refreshed.saved &&
        refreshed.metadata?.icon_object_key !== null &&
        refreshed.metadata?.icon_object_key !== undefined &&
        refreshed.metadata.icon_content_type !== null
      ) {
        metadata = refreshed.metadata;
        body = await dependencies.objectStoreReader
          .getObject({
            key: metadata.icon_object_key!,
            maxBytes: MAX_PROJECT_ICON_UPLOAD_BYTES
          })
          .catch(() => null);
      }
    }

    if (body === null || metadata.icon_content_type === null) {
      reply.header("Cache-Control", "private, no-store");
      return reply.status(404).send({ error: "icon_not_found" });
    }

    reply.header("Content-Type", metadata.icon_content_type);
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Content-Security-Policy", "default-src 'none'; sandbox");
    reply.header("Cache-Control", "private, max-age=86400");
    return reply.status(200).send(body);
  });

  // Scoped binary content-type parser applies ONLY to the project icon upload route (SEC-02).
  void app.register((scope, _opts, registerDone) => {
    scope.addContentTypeParser(
      [...ALLOWED_PROJECT_ICON_UPLOAD_CONTENT_TYPES],
      { parseAs: "buffer", bodyLimit: MAX_PROJECT_ICON_UPLOAD_BYTES },
      (_request, body, done) => {
        done(null, body);
      }
    );

    scope.post(
      "/v1/projects/:id/icon",
      { bodyLimit: MAX_PROJECT_ICON_UPLOAD_BYTES },
      async (request, reply) => {
        const member = await requireRateLimitedMemberAuth(
          request,
          reply,
          dependencies,
          "management-write"
        );
        if (member === null) return;

        const projectManagement = dependencies.projectManagement;
        const iconStore = resolveIconStore(projectManagement);
        if (
          projectManagement === undefined ||
          projectManagement.resolveProjectAccessForUser === undefined ||
          iconStore === null ||
          dependencies.objectStoreWriter === undefined
        ) {
          return reply.status(404).send({ error: "projects_not_available" });
        }

        const parsedParams = ProjectParamsSchema.safeParse(request.params);
        if (!parsedParams.success) {
          return reply.status(400).send({ error: "invalid_project_id" });
        }

        const access = await projectManagement.resolveProjectAccessForUser({
          ...memberReadScope(member),
          user_id: member.member_id,
          project_id: parsedParams.data.id
        });
        if (access === null) {
          return reply.status(404).send({ error: "project_not_found" });
        }
        if (isSharedProjectAccessSuspended(access)) {
          return reply.status(403).send({ error: "shared_access_suspended" });
        }
        if (access.effective_role !== "owner" && access.effective_role !== "admin") {
          return reply.status(403).send({ error: "forbidden" });
        }
        if (rejectConsolidatedProjectWrite(reply, access)) return;

        if (!Buffer.isBuffer(request.body)) {
          return reply.status(400).send({ error: "invalid_image" });
        }

        const saved = await saveCustomProjectIcon({
          project_id: access.project_id,
          buffer: request.body,
          contentTypeHint:
            typeof request.headers["content-type"] === "string"
              ? request.headers["content-type"]
              : null,
          store: iconStore,
          objectStoreWriter: dependencies.objectStoreWriter
        });

        if (!saved.ok) {
          if (saved.error === "project_not_found") {
            return reply.status(404).send({ error: "project_not_found" });
          }
          if (saved.error === "too_large") {
            return reply.status(413).send({ error: "image_too_large" });
          }
          return reply.status(400).send({ error: saved.error });
        }

        await recordAuditLog(dependencies.auditLogging, {
          organization_id: access.organization_id,
          actor_type: resolveAuditActorType(request.headers),
          actor_user_id: member.member_id,
          action: "project.icon_uploaded",
          target_type: "project",
          target_id: access.project_id,
          status: "success",
          ip_address: request.ip ?? null,
          metadata: {
            content_type: saved.metadata.icon_content_type,
            source: "custom"
          }
        });

        const project = await reloadProjectRecord(dependencies, member, access.project_id);
        if (project === null) {
          return reply.status(404).send({ error: "project_not_found" });
        }

        return reply.status(200).send({ project });
      }
    );

    registerDone();
  });

  app.post("/v1/projects/:id/icon/refresh", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "management-write"
    );
    if (member === null) return;

    const projectManagement = dependencies.projectManagement;
    const iconStore = resolveIconStore(projectManagement);
    if (
      projectManagement === undefined ||
      projectManagement.resolveProjectAccessForUser === undefined ||
      iconStore === null ||
      dependencies.objectStoreWriter === undefined
    ) {
      return reply.status(404).send({ error: "projects_not_available" });
    }

    const parsedParams = ProjectParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({ error: "invalid_project_id" });
    }

    const access = await projectManagement.resolveProjectAccessForUser({
      ...memberReadScope(member),
      user_id: member.member_id,
      project_id: parsedParams.data.id
    });
    if (access === null) {
      return reply.status(404).send({ error: "project_not_found" });
    }
    if (isSharedProjectAccessSuspended(access)) {
      return reply.status(403).send({ error: "shared_access_suspended" });
    }
    if (access.effective_role !== "owner" && access.effective_role !== "admin") {
      return reply.status(403).send({ error: "forbidden" });
    }
    if (rejectConsolidatedProjectWrite(reply, access)) return;

    const metadata = await iconStore.getProjectIconMetadata(access.project_id);
    if (metadata === null) {
      return reply.status(404).send({ error: "project_not_found" });
    }
    if (metadata.website_url === null) {
      return reply.status(400).send({ error: "website_url_required" });
    }

    const result = await fetchAndSaveProjectFavicon({
      project_id: access.project_id,
      website_url: metadata.website_url,
      store: iconStore,
      objectStoreWriter: dependencies.objectStoreWriter,
      replaceCustom: true,
      preserveExistingOnMiss: true,
      ...(dependencies.projectIconFetchOptions === undefined
        ? {}
        : { fetchOptions: dependencies.projectIconFetchOptions })
    });

    await recordAuditLog(dependencies.auditLogging, {
      organization_id: access.organization_id,
      actor_type: resolveAuditActorType(request.headers),
      actor_user_id: member.member_id,
      action: "project.icon_refreshed",
      target_type: "project",
      target_id: access.project_id,
      status: result.saved ? "success" : "failure",
      ip_address: request.ip ?? null,
      metadata: { saved: result.saved }
    });

    const project = await reloadProjectRecord(dependencies, member, access.project_id);
    if (project === null) {
      return reply.status(404).send({ error: "project_not_found" });
    }

    return reply.status(200).send({ saved: result.saved, project });
  });

  app.delete("/v1/projects/:id/icon", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "management-write"
    );
    if (member === null) return;

    const projectManagement = dependencies.projectManagement;
    const iconStore = resolveIconStore(projectManagement);
    if (
      projectManagement === undefined ||
      projectManagement.resolveProjectAccessForUser === undefined ||
      iconStore === null ||
      dependencies.objectStoreWriter === undefined
    ) {
      return reply.status(404).send({ error: "projects_not_available" });
    }

    const parsedParams = ProjectParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({ error: "invalid_project_id" });
    }

    const access = await projectManagement.resolveProjectAccessForUser({
      ...memberReadScope(member),
      user_id: member.member_id,
      project_id: parsedParams.data.id
    });
    if (access === null) {
      return reply.status(404).send({ error: "project_not_found" });
    }
    if (isSharedProjectAccessSuspended(access)) {
      return reply.status(403).send({ error: "shared_access_suspended" });
    }
    if (access.effective_role !== "owner" && access.effective_role !== "admin") {
      return reply.status(403).send({ error: "forbidden" });
    }
    if (rejectConsolidatedProjectWrite(reply, access)) return;

    const removed = await removeProjectIcon({
      project_id: access.project_id,
      store: iconStore,
      objectStoreWriter: dependencies.objectStoreWriter
    });
    if (removed === null) {
      return reply.status(404).send({ error: "project_not_found" });
    }

    await recordAuditLog(dependencies.auditLogging, {
      organization_id: access.organization_id,
      actor_type: resolveAuditActorType(request.headers),
      actor_user_id: member.member_id,
      action: "project.icon_removed",
      target_type: "project",
      target_id: access.project_id,
      status: "success",
      ip_address: request.ip ?? null
    });

    const project = await reloadProjectRecord(dependencies, member, access.project_id);
    if (project === null) {
      return reply.status(404).send({ error: "project_not_found" });
    }

    return reply.status(200).send({ project });
  });
}
