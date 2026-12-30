import type { FastifyInstance } from "fastify";
import { hashToken, readBearerToken } from "../../../../packages/auth/src/index.js";
import { requestSecurityCoverage } from "../../../../packages/shared-types/src/request-security.js";
import { previewSecurityWatch } from "../../../../packages/event-normalizer/src/security-watch.js";
import {
  getDefaultPreset,
  PRESET_DEFAULTS,
  resolvePolicy,
  type CaptureRule,
  type ResolvedCapturePolicy
} from "../../../../packages/shared-types/src/index.js";
import {
  SecurityAdminChangeSchema,
  SecurityBatchSchema,
  SecurityOperationSchema,
  SecurityPreviewSchema,
  SecurityReadSchema,
  SecurityRouteScopeSchema,
  type SecurityPreview,
  type SecurityWatch
} from "../../../../packages/shared-types/src/security-events.js";
import type { ApiDependencies } from "../api-types.js";
import { enforceRequestRateLimit, requireRateLimitedProjectAccess } from "../api-helpers.js";
import { recordAuditLog, resolveAuditActorType } from "../audit-logging.js";
import { SECURITY_EVENTS_BODY_LIMIT_BYTES } from "../http-limits.js";
import { ProjectParamsSchema } from "../schemas.js";

const MAX_SNOOZE_MS = 365 * 24 * 60 * 60 * 1000;

export function registerSecurityRoutes(app: FastifyInstance, deps: ApiDependencies): void {
  app.post(
    "/v1/security/events",
    { bodyLimit: SECURITY_EVENTS_BODY_LIMIT_BYTES },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      if (request.headers.origin || request.headers.cookie || request.headers["sec-fetch-site"])
        return reply.code(403).send({ error: "server_only" });
      const token = readBearerToken(request.headers.authorization);
      if (!token || !/^dbundle_sec_[a-f0-9]{64}$/.test(token))
        return reply.code(401).send({ error: "invalid_security_source" });
      if (
        !(await enforceRequestRateLimit(request, reply, deps, {
          bucket: "retrieval-read",
          subject: "security:" + request.ip
        }))
      )
        return;
      const parsed = SecurityBatchSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_security_batch" });
      if (!deps.security) return reply.code(503).send({ error: "security_unavailable" });
      const results = await deps.security.admit(token, parsed.data.events);
      if (!results) return reply.code(401).send({ error: "invalid_security_source" });
      return reply.code(202).send({ results });
    }
  );

  app.post("/v1/projects/:id/security", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const params = ProjectParamsSchema.safeParse(request.params);
    const body = SecurityOperationSchema.safeParse(request.body);
    if (!params.success || !body.success)
      return reply.code(400).send({ error: "invalid_security_operation" });

    const project = params.data.id;
    const op = body.data;
    const isRead = SecurityReadSchema.safeParse(op).success;
    const isAdminOp =
      op.op === "create" || op.op === "rotate" || SecurityAdminChangeSchema.safeParse(op).success;

    const auth = await requireRateLimitedProjectAccess(request, reply, deps, {
      projectId: project,
      bucket: isRead ? "management-read" : "management-write"
    });
    if (!auth) return;

    const { access, member } = auth;
    const store = deps.security;
    const user = member.member_id;
    if (!store) return reply.code(503).send({ error: "security_unavailable" });

    // Security sources and findings stay bound to the canonical project.
    const isCanonicalProject =
      (access.canonical_project_id ?? project) === project &&
      (access.origin_project_ids ?? [project]).includes(project);
    if (!isCanonicalProject) {
      return reply.code(403).send({ error: "canonical_project_required" });
    }

    // Source credential & monitoring-state management remains verified owner/admin only.
    // Credential issuance and rotation require an interactive browser session.
    if (isAdminOp) {
      const policy = member.token_policy;
      const interactive = member.credential_kind === "browser_session";
      const scopedAdminToken =
        policy?.mode === "projects" &&
        policy.permissions.includes("project:admin") &&
        policy.projects.some(
          (p) => p.project_id === project && p.origin_project_ids.includes(project)
        );
      if (
        !["owner", "admin"].includes(access.effective_role) ||
        (!interactive && (!scopedAdminToken || op.op === "create" || op.op === "rotate")) ||
        !(await store.verified(user))
      ) {
        return reply.code(403).send({ error: "verified_security_admin_required" });
      }
    }

    if (op.op === "summary") return reply.send(await store.summary(project));
    if (op.op === "sources") return reply.send({ sources: await store.sources(project) });

    const organization_id = access.organization_id;
    type CaptureSettings = { resolved: ResolvedCapturePolicy; rules: readonly CaptureRule[] };
    const loadSettings = async (): Promise<CaptureSettings | null> => {
      if (!deps.capturePolicyManagement || !deps.captureRuleManagement) return null;
      const stored = await deps.capturePolicyManagement.getCapturePolicyForProject({
        organization_id,
        project_id: project
      });
      const preset = getDefaultPreset(access.organization_plan);
      const resolved = stored ? resolvePolicy(stored) : { preset, ...PRESET_DEFAULTS[preset] };
      const rules = await deps.captureRuleManagement.listActiveCaptureRulesForProject({
        project_id: project,
        now: new Date().toISOString()
      });
      return { resolved, rules };
    };
    type Coverage = ReturnType<typeof requestSecurityCoverage> | null;
    const coverageFor = (capture: CaptureSettings | null): Coverage =>
      capture ? requestSecurityCoverage(capture.resolved, capture.rules.length > 0) : null;

    const preview = async (scope: SecurityWatch): Promise<SecurityPreview | null> => {
      const capture = await loadSettings();
      if (!capture) return null;
      const evaluation = previewSecurityWatch(project, scope, capture.resolved, capture.rules);
      const coverage =
        (await deps.readAlertCoverage?.({
          project_id: project,
          organization_id,
          service: scope.service,
          environment: scope.environment,
          severity: "high",
          original_service_only: true,
          ...(member.email ? { viewer_email: member.email } : {})
        })) ?? null;
      const incident_status = await store.incidentStatus(
        project,
        scope,
        evaluation.fingerprint.value
      );
      return SecurityPreviewSchema.parse({
        ...evaluation,
        incident_status,
        coverage,
        preview_id: hashToken(
          JSON.stringify({
            project,
            scope: SecurityRouteScopeSchema.parse(scope),
            evaluation,
            coverage
          })
        )
      });
    };

    if (op.op === "list") {
      // A policy outage must leave finding triage and source visibility available.
      const settingsPromise = loadSettings().catch(() => null);
      const [page, sources, capture] = await Promise.all([
        store.findings(project, {
          status: op.status ?? "all",
          limit: op.limit ?? 20,
          offset: op.offset ?? 0
        }),
        store.sources(project),
        settingsPromise
      ]);
      return reply.send({
        request_coverage: coverageFor(capture),
        sources,
        findings: page.findings,
        total_count: page.total_count,
        more: page.more
      });
    }

    if (op.op === "detail") {
      const readCoverage = async (): Promise<Coverage> =>
        coverageFor(await loadSettings().catch(() => null));
      const page = await store.findings(project, { id: op.id, readCoverage });
      const record = page.findings[0];
      return record ? reply.send(record) : reply.code(404).send({ error: "finding_not_found" });
    }

    if (op.op === "preview") {
      const current = await preview(op.scope);
      if (!current) return reply.code(503).send({ error: "preview_unavailable" });
      return reply.send(current);
    }

    let responsePayload: Record<string, unknown>;
    let auditMetadata: Record<string, unknown> = {};

    switch (op.op) {
      case "create": {
        const created = await store.create(project, {
          service: op.service,
          environment: op.environment
        });
        if (!created) return reply.code(409).send({ error: "source_unavailable" });
        responsePayload = created;
        auditMetadata = {
          resource_id: created.id,
          service: op.service,
          environment: op.environment
        };
        break;
      }
      case "rotate": {
        const rotated = await store.rotate(project, op.id);
        if (!rotated) return reply.code(409).send({ error: "source_unavailable" });
        responsePayload = rotated;
        auditMetadata = { resource_id: op.id };
        break;
      }
      case "revoke": {
        const ok = await store.revoke(project, op.id);
        if (!ok) return reply.code(409).send({ error: "source_unavailable" });
        responsePayload = { ok: true };
        auditMetadata = { resource_id: op.id };
        break;
      }
      case "configure": {
        const ok = await store.configure(project, op.id, op.enabled);
        if (!ok) return reply.code(409).send({ error: "source_unavailable" });
        responsePayload = { ok: true };
        auditMetadata = { resource_id: op.id, enabled: op.enabled };
        break;
      }
      case "resolve": {
        const res = await store.resolve(project, [op.id], user);
        if (res.matched === 0) return reply.code(404).send({ error: "finding_not_found" });
        responsePayload = { ok: true, updated: res.updated };
        auditMetadata = { resource_id: op.id, updated: res.updated };
        break;
      }
      case "resolve_many": {
        const res = await store.resolve(project, op.ids, user);
        responsePayload = { ok: true, updated: res.updated };
        auditMetadata = { count: op.ids.length, updated: res.updated };
        break;
      }
      case "reopen": {
        const res = await store.reopen(project, [op.id]);
        if (res.matched === 0) return reply.code(404).send({ error: "finding_not_found" });
        responsePayload = { ok: true, updated: res.updated };
        auditMetadata = { resource_id: op.id, updated: res.updated };
        break;
      }
      case "reopen_many": {
        const res = await store.reopen(project, op.ids);
        responsePayload = { ok: true, updated: res.updated };
        auditMetadata = { count: op.ids.length, updated: res.updated };
        break;
      }
      case "expect": {
        const ok = await store.expect(project, op.id, user);
        if (!ok) return reply.code(404).send({ error: "finding_not_found" });
        responsePayload = { ok: true };
        auditMetadata = { resource_id: op.id };
        break;
      }
      case "snooze": {
        const targetMs = Date.parse(op.snoozed_until);
        const nowMs = Date.now();
        if (!Number.isFinite(targetMs) || targetMs <= nowMs || targetMs - nowMs > MAX_SNOOZE_MS) {
          return reply.code(400).send({ error: "invalid_snooze_until" });
        }
        const ok = await store.snooze(project, op.id, op.snoozed_until);
        if (!ok) return reply.code(404).send({ error: "finding_not_found" });
        responsePayload = { ok: true };
        auditMetadata = { resource_id: op.id, snoozed_until: op.snoozed_until };
        break;
      }
    }

    await recordAuditLog(deps.auditLogging, {
      organization_id,
      actor_user_id: user,
      actor_type: resolveAuditActorType(request.headers),
      action: "security." + op.op,
      target_type: "project",
      target_id: project,
      status: "success",
      ip_address: request.ip,
      metadata: auditMetadata
    });
    return reply.send(responsePayload);
  });
}
