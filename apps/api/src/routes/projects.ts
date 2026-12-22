import { memberReadScope } from "../member-access-scope.js";
import type { FastifyInstance } from "fastify";
import { rejectConsolidatedProjectWrite } from "../project-consolidation-http.js";
import {
  registerProjectIconRoutes,
  triggerBackgroundProjectFaviconFetch
} from "./project-icons.js";

import type { ApiDependencies } from "../api-types.js";
import { isSharedProjectAccessSuspended, requireRateLimitedMemberAuth } from "../api-helpers.js";
import {
  CreateProjectBodySchema,
  ProjectParamsSchema,
  ProjectsQuerySchema,
  UpdateProjectBodySchema
} from "../schemas.js";

export function registerProjectRoutes(app: FastifyInstance, dependencies: ApiDependencies): void {
  app.get("/v1/projects", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "management-read"
    );
    if (member === null) {
      return;
    }
    const projectManagement = dependencies.projectManagement;
    if (projectManagement === undefined || projectManagement.listProjectsForUser === undefined) {
      return reply.status(404).send({ error: "projects_not_available" });
    }

    const parsedQuery = ProjectsQuerySchema.safeParse(request.query);
    if (!parsedQuery.success) {
      return reply.status(400).send({ error: "invalid_query" });
    }

    const projects = await projectManagement.listProjectsForUser({
      ...memberReadScope(member),
      user_id: member.member_id,
      now: new Date().toISOString(),
      limit: parsedQuery.data.limit,
      ...(parsedQuery.data.project_id === undefined
        ? {}
        : { project_id: parsedQuery.data.project_id })
    });

    return reply.status(200).send({ projects });
  });

  app.post("/v1/projects", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "management-write"
    );
    if (member === null) {
      return;
    }
    const projectManagement = dependencies.projectManagement;
    if (projectManagement === undefined || projectManagement.createProjectForUser === undefined) {
      return reply.status(404).send({ error: "projects_not_available" });
    }
    if (
      member.role !== "owner" &&
      !(member.role === "admin" && memberReadScope(member).include_organization_grants === true)
    ) {
      return reply.status(403).send({ error: "forbidden" });
    }

    const parsedBody = CreateProjectBodySchema.safeParse(request.body);
    if (!parsedBody.success) {
      return reply.status(400).send({ error: "invalid_payload" });
    }

    const project = await projectManagement.createProjectForUser({
      ...memberReadScope(member),
      user_id: member.member_id,
      organization_id: member.organization_id,
      name: parsedBody.data.name,
      slug: parsedBody.data.slug,
      environment_default: parsedBody.data.environment_default,
      color_tag: parsedBody.data.color_tag,
      ...(parsedBody.data.website_url === undefined
        ? {}
        : { website_url: parsedBody.data.website_url }),
      weekly_report_timezone: parsedBody.data.weekly_report_timezone
    });

    if (project === null) {
      return reply.status(409).send({ error: "project_slug_taken" });
    }

    if (project.website_url) {
      triggerBackgroundProjectFaviconFetch(dependencies, {
        projectId: project.project_id,
        websiteUrl: project.website_url
      });
    }

    return reply.status(201).send({ project });
  });

  app.patch("/v1/projects/:id", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "management-write"
    );
    if (member === null) {
      return;
    }
    const projectManagement = dependencies.projectManagement;
    if (
      projectManagement === undefined ||
      projectManagement.resolveProjectAccessForUser === undefined ||
      projectManagement.updateProjectForUser === undefined
    ) {
      return reply.status(404).send({ error: "projects_not_available" });
    }

    const parsedParams = ProjectParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({ error: "invalid_project_id" });
    }

    const parsedBody = UpdateProjectBodySchema.safeParse(request.body);
    if (!parsedBody.success) {
      return reply.status(400).send({ error: "invalid_payload" });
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

    const project = await projectManagement.updateProjectForUser({
      ...memberReadScope(member),
      user_id: member.member_id,
      project_id: parsedParams.data.id,
      ...(parsedBody.data.name === undefined ? {} : { name: parsedBody.data.name }),
      ...(parsedBody.data.slug === undefined ? {} : { slug: parsedBody.data.slug }),
      ...(parsedBody.data.environment_default === undefined
        ? {}
        : { environment_default: parsedBody.data.environment_default }),
      ...(parsedBody.data.color_tag === undefined ? {} : { color_tag: parsedBody.data.color_tag }),
      ...(parsedBody.data.website_url === undefined
        ? {}
        : { website_url: parsedBody.data.website_url })
    });

    if (project === "slug_taken") {
      return reply.status(409).send({ error: "project_slug_taken" });
    }

    if (project === null) {
      return reply.status(404).send({ error: "project_not_found" });
    }

    if (parsedBody.data.website_url !== undefined && project.website_url) {
      triggerBackgroundProjectFaviconFetch(dependencies, {
        projectId: project.project_id,
        websiteUrl: project.website_url
      });
    }

    return reply.status(200).send({ project });
  });

  app.delete("/v1/projects/:id", async (request, reply) => {
    const member = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "management-write"
    );
    if (member === null) {
      return;
    }
    const projectManagement = dependencies.projectManagement;
    if (
      projectManagement === undefined ||
      projectManagement.resolveProjectAccessForUser === undefined ||
      projectManagement.deleteProjectForUser === undefined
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
    if (access.effective_role !== "owner") {
      return reply.status(403).send({ error: "forbidden" });
    }
    if (rejectConsolidatedProjectWrite(reply, access)) return;

    const project = await projectManagement.deleteProjectForUser({
      ...memberReadScope(member),
      user_id: member.member_id,
      project_id: parsedParams.data.id
    });

    if (project === null) {
      return reply.status(404).send({ error: "project_not_found" });
    }

    return reply.status(200).send({ project });
  });

  registerProjectIconRoutes(app, dependencies);
}
