import { AlertCoverageQuerySchema } from "../../../../packages/shared-types/src/alert-coverage.js";
import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";

import { getTierCapabilities } from "../../../../packages/shared-types/src/index.js";
import { assertAlertOutboundTarget } from "../../../../packages/storage/src/alert-outbound-guard.js";
import type { ApiDependencies } from "../api-types.js";
import { recordAuditLog, resolveAuditActorType } from "../audit-logging.js";
import { requireRateLimitedProjectAccess } from "../api-helpers.js";
import {
  AlertParamsSchema,
  AlertsQuerySchema,
  CreateAlertBodySchema,
  ProjectScopedQuerySchema,
  ProjectParamsSchema,
  UpdateAlertBodySchema
} from "../schemas.js";

async function ensureScopedSlackDestination(
  dependencies: ApiDependencies,
  input: {
    organization_id: string;
    channel?: "email" | "slack" | "discord" | "webhook";
    config?: Record<string, unknown>;
  }
): Promise<"ok" | "upgrade_required" | "slack_destination_not_found"> {
  if (input.channel !== "slack") {
    return "ok";
  }

  const slackDestinationId = input.config?.["slack_destination_id"];
  if (typeof slackDestinationId !== "string") {
    return "ok";
  }

  if (dependencies.slackManagement === undefined || dependencies.billingManagement === undefined) {
    return "slack_destination_not_found";
  }

  const summary = await dependencies.billingManagement.getBillingSummaryForOrganization({
    organization_id: input.organization_id,
    now: new Date().toISOString()
  });
  if (summary === null || !getTierCapabilities(summary.plan).slack_integration) {
    return "upgrade_required";
  }

  const destination = await dependencies.slackManagement.getSlackDestinationForOrganization({
    organization_id: input.organization_id,
    slack_destination_id: slackDestinationId
  });

  return destination === null ? "slack_destination_not_found" : "ok";
}

function hasBlockedAlertTarget(
  channel: "email" | "slack" | "discord" | "webhook" | undefined,
  config: Record<string, unknown> | null | undefined
): boolean {
  if (config === null || config === undefined) return false;
  const target =
    channel === "webhook"
      ? config["target_url"]
      : channel === "discord" || channel === "slack"
        ? config["webhook_url"]
        : undefined;
  if (typeof target !== "string") return false;
  try {
    assertAlertOutboundTarget(target);
    return false;
  } catch {
    return true;
  }
}

function createAlertSigningSecret(): string {
  return `dbundle_asec_${randomBytes(32).toString("base64url")}`;
}

export function registerAlertRoutes(app: FastifyInstance, dependencies: ApiDependencies): void {
  app.get("/v1/projects/:id/alert-coverage", async (request, reply) => {
    const params = ProjectParamsSchema.safeParse(request.params);
    const query = AlertCoverageQuerySchema.safeParse(request.query);
    if (
      !params.success ||
      !query.success ||
      (query.data.service === "" && query.data.availability !== "true")
    )
      return reply.status(400).send({ error: "invalid_query" });
    const auth = await requireRateLimitedProjectAccess(request, reply, dependencies, {
      bucket: "management-read",
      projectId: params.data.id
    });
    if (auth === null) return;
    if (dependencies.readAlertCoverage === undefined)
      return reply.status(404).send({ error: "alert_coverage_unavailable" });
    const coverage = await dependencies.readAlertCoverage({
      ...query.data,
      project_id: params.data.id,
      organization_id: auth.access.organization_id,
      ...(typeof auth.member.email === "string" ? { viewer_email: auth.member.email } : {})
    });
    return reply.header("Cache-Control", "no-store").send({ coverage });
  });

  app.get("/v1/alerts", async (request, reply) => {
    const parsedQuery = AlertsQuerySchema.safeParse(request.query);
    if (!parsedQuery.success) {
      return reply.status(400).send({ error: "invalid_query" });
    }

    const auth = await requireRateLimitedProjectAccess(request, reply, dependencies, {
      bucket: "management-read",
      projectId: parsedQuery.data.project_id
    });
    if (auth === null) {
      return;
    }
    if (dependencies.alertManagement === undefined) {
      return reply.status(404).send({ error: "project_not_found" });
    }

    const alerts = await dependencies.alertManagement.listAlertsForOrganization({
      organization_id: auth.access.organization_id,
      project_id: parsedQuery.data.project_id,
      limit: parsedQuery.data.limit,
      ...(parsedQuery.data.include_scope === true ? { include_scope: true } : {})
    });

    if (alerts === null) {
      return reply.status(404).send({ error: "project_not_found" });
    }

    // Installed strict clients must opt in before a new response field appears.
    const records = alerts.map((alert) => {
      const record = { ...alert };
      if (parsedQuery.data.include_scope !== true) delete record.scope;
      if (parsedQuery.data.include_environments !== "true") delete record.environments;
      return record;
    });
    return reply.status(200).send({ alerts: records });
  });

  app.post("/v1/alerts", async (request, reply) => {
    const parsedBody = CreateAlertBodySchema.safeParse(request.body);
    if (!parsedBody.success) {
      return reply.status(400).send({ error: "invalid_payload" });
    }
    const auth = await requireRateLimitedProjectAccess(request, reply, dependencies, {
      bucket: "management-write",
      projectId: parsedBody.data.project_id
    });
    if (auth === null) {
      return;
    }
    if (dependencies.alertManagement === undefined) {
      return reply.status(404).send({ error: "project_not_found" });
    }
    if (hasBlockedAlertTarget(parsedBody.data.channel, parsedBody.data.config)) {
      return reply.status(400).send({ error: "alert_target_blocked" });
    }
    const scopedSlackDestination = await ensureScopedSlackDestination(dependencies, {
      organization_id: auth.access.organization_id,
      channel: parsedBody.data.channel,
      config: parsedBody.data.config
    });
    if (scopedSlackDestination === "upgrade_required") {
      return reply.status(403).send({ error: "upgrade_required" });
    }
    if (scopedSlackDestination === "slack_destination_not_found") {
      return reply.status(404).send({ error: "slack_destination_not_found" });
    }

    const alertInput: {
      organization_id: string;
      project_id: string;
      created_by_user_id: string;
      environments?: string[];
      service_id?: string;
      channel: "email" | "slack" | "discord" | "webhook";
      condition_type:
        | "new_incident"
        | "incident_regressed"
        | "error_spike"
        | "severity_threshold"
        | "regression_after_deploy"
        | "security_finding";
      severity_min?: "low" | "medium" | "high" | "critical";
      severity_lifecycle_scope?: "new_incident" | "incident_regressed" | "both" | null;
      cooldown_seconds: number;
      config: Record<string, unknown>;
      signing_secret?: string;
      is_enabled: boolean;
    } = {
      organization_id: auth.access.organization_id,
      project_id: parsedBody.data.project_id,
      created_by_user_id: auth.member.member_id,
      channel: parsedBody.data.channel,
      condition_type: parsedBody.data.condition_type,
      cooldown_seconds: parsedBody.data.cooldown_seconds,
      config: parsedBody.data.config,
      is_enabled: parsedBody.data.is_enabled
    };
    // Old strict v1 management clients cannot parse a new response field. They
    // retain their response/body shape; storage still provisions a signing key.
    const signingSecret =
      parsedBody.data.channel === "webhook" && parsedBody.data.signing === "hmac_sha256_v1"
        ? createAlertSigningSecret()
        : null;
    if (signingSecret !== null) alertInput.signing_secret = signingSecret;

    if (parsedBody.data.service_id !== undefined) {
      alertInput.service_id = parsedBody.data.service_id;
    }
    if (parsedBody.data.severity_min !== undefined) {
      alertInput.severity_min = parsedBody.data.severity_min;
    }
    if (parsedBody.data.severity_lifecycle_scope !== undefined) {
      alertInput.severity_lifecycle_scope = parsedBody.data.severity_lifecycle_scope;
    } else if (parsedBody.data.condition_type === "severity_threshold") {
      alertInput.severity_lifecycle_scope = "both";
    }

    if (parsedBody.data.environments !== undefined) {
      if (
        parsedBody.data.environments.length > 0 &&
        dependencies.alertEnvironmentWritesEnabled === false
      )
        return reply.status(503).send({ error: "alert_environment_writes_disabled" });
      alertInput.environments = [...new Set(parsedBody.data.environments)];
    }
    const alert = await dependencies.alertManagement.createAlertForOrganization(alertInput);
    if (alert === null) {
      await recordAuditLog(dependencies.auditLogging, {
        organization_id: auth.access.organization_id,
        actor_user_id: auth.member.member_id,
        actor_type: resolveAuditActorType(request.headers),
        action: "alert.create",
        target_type: "alert",
        target_id: null,
        status: "failure",
        ip_address: request.ip,
        metadata: {
          project_id: parsedBody.data.project_id,
          channel: parsedBody.data.channel,
          condition_type: parsedBody.data.condition_type,
          is_enabled: parsedBody.data.is_enabled,
          reason: "project_not_found"
        }
      });

      return reply.status(404).send({ error: "project_not_found" });
    }

    await recordAuditLog(dependencies.auditLogging, {
      organization_id: auth.access.organization_id,
      actor_user_id: auth.member.member_id,
      actor_type: resolveAuditActorType(request.headers),
      action: "alert.create",
      target_type: "alert",
      target_id: alert.alert_id,
      status: "success",
      ip_address: request.ip,
      metadata: {
        project_id: alert.project_id,
        channel: alert.channel,
        condition_type: alert.condition_type,
        is_enabled: alert.is_enabled
      }
    });

    if (alertInput.environments === undefined) delete alert.environments;
    return reply.status(201).send({
      alert: signingSecret === null ? alert : { ...alert, signing_secret: signingSecret }
    });
  });

  app.patch("/v1/alerts/:id", async (request, reply) => {
    const parsedParams = AlertParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({ error: "invalid_alert_id" });
    }
    const parsedQuery = ProjectScopedQuerySchema.safeParse(request.query);
    if (!parsedQuery.success) {
      return reply.status(400).send({ error: "invalid_query" });
    }

    const parsedBody = UpdateAlertBodySchema.safeParse(request.body);
    if (!parsedBody.success) {
      return reply.status(400).send({ error: "invalid_payload" });
    }
    const auth = await requireRateLimitedProjectAccess(request, reply, dependencies, {
      bucket: "management-write",
      projectId: parsedQuery.data.project_id
    });
    if (auth === null) {
      return;
    }
    if (dependencies.alertManagement === undefined) {
      return reply.status(404).send({ error: "alert_not_found" });
    }

    const updateConfig =
      "config" in parsedBody.data && parsedBody.data.config !== undefined
        ? (parsedBody.data.config as Record<string, unknown> | null)
        : undefined;
    if (hasBlockedAlertTarget(parsedBody.data.channel, updateConfig)) {
      return reply.status(400).send({ error: "alert_target_blocked" });
    }
    const scopedSlackDestination = await ensureScopedSlackDestination(dependencies, {
      organization_id: auth.access.organization_id,
      ...(parsedBody.data.channel === undefined ? {} : { channel: parsedBody.data.channel }),
      ...(updateConfig === undefined || updateConfig === null ? {} : { config: updateConfig })
    });
    if (scopedSlackDestination === "upgrade_required") {
      return reply.status(403).send({ error: "upgrade_required" });
    }
    if (scopedSlackDestination === "slack_destination_not_found") {
      return reply.status(404).send({ error: "slack_destination_not_found" });
    }

    const updateInput: {
      project_scope?: "current_project";
      organization_id: string;
      alert_id: string;
      project_id: string;
      actor_user_id: string;
      actor_role: "owner" | "admin" | "member" | "viewer";
      environments?: string[];
      service_id?: string | null;
      channel?: "email" | "slack" | "discord" | "webhook";
      condition_type?:
        | "new_incident"
        | "incident_regressed"
        | "error_spike"
        | "severity_threshold"
        | "regression_after_deploy"
        | "security_finding";
      severity_min?: "low" | "medium" | "high" | "critical" | null;
      severity_lifecycle_scope?: "new_incident" | "incident_regressed" | "both" | null;
      cooldown_seconds?: number;
      config?: Record<string, unknown> | null;
      signing_secret?: string;
      is_enabled?: boolean;
    } = {
      organization_id: auth.access.organization_id,
      alert_id: parsedParams.data.id,
      project_id: parsedQuery.data.project_id,
      actor_user_id: auth.member.member_id,
      actor_role: auth.access.effective_role
    };

    if (parsedBody.data.project_scope) updateInput.project_scope = parsedBody.data.project_scope;

    if (Object.prototype.hasOwnProperty.call(parsedBody.data, "service_id")) {
      const serviceId = parsedBody.data.service_id;
      if (serviceId !== undefined) {
        updateInput.service_id = serviceId;
      }
    }
    if (parsedBody.data.channel !== undefined) {
      updateInput.channel = parsedBody.data.channel;
    }
    if (parsedBody.data.condition_type !== undefined) {
      updateInput.condition_type = parsedBody.data.condition_type;
    }
    if (Object.prototype.hasOwnProperty.call(parsedBody.data, "severity_min")) {
      const severityMin = parsedBody.data.severity_min;
      if (severityMin !== undefined) {
        updateInput.severity_min = severityMin;
      }
    }
    if (Object.prototype.hasOwnProperty.call(parsedBody.data, "severity_lifecycle_scope")) {
      const severityLifecycleScope = parsedBody.data.severity_lifecycle_scope;
      if (severityLifecycleScope !== undefined) {
        updateInput.severity_lifecycle_scope = severityLifecycleScope;
      }
    }
    if (parsedBody.data.cooldown_seconds !== undefined) {
      updateInput.cooldown_seconds = parsedBody.data.cooldown_seconds;
    }
    if ("config" in parsedBody.data) {
      const { config } = parsedBody.data;
      if (config !== undefined) {
        updateInput.config = config;
      }
    }
    const rotatedSigningSecret =
      "rotate_signing_secret" in parsedBody.data && parsedBody.data.rotate_signing_secret === true
        ? createAlertSigningSecret()
        : null;
    if (rotatedSigningSecret !== null) updateInput.signing_secret = rotatedSigningSecret;
    if (parsedBody.data.is_enabled !== undefined) {
      updateInput.is_enabled = parsedBody.data.is_enabled;
    }

    if (parsedBody.data.environments !== undefined) {
      if (
        parsedBody.data.environments.length > 0 &&
        dependencies.alertEnvironmentWritesEnabled === false
      )
        return reply.status(503).send({ error: "alert_environment_writes_disabled" });
      updateInput.environments = [...new Set(parsedBody.data.environments)];
    }
    const alert = await dependencies.alertManagement.updateAlertForOrganization(updateInput);
    if (alert === null) {
      await recordAuditLog(dependencies.auditLogging, {
        organization_id: auth.access.organization_id,
        actor_user_id: auth.member.member_id,
        actor_type: resolveAuditActorType(request.headers),
        action: "alert.update",
        target_type: "alert",
        target_id: parsedParams.data.id,
        status: "failure",
        ip_address: request.ip,
        metadata: {
          update_keys: Object.keys(parsedBody.data),
          reason: "alert_not_found"
        }
      });

      return reply.status(404).send({ error: "alert_not_found" });
    }

    await recordAuditLog(dependencies.auditLogging, {
      organization_id: auth.access.organization_id,
      actor_user_id: auth.member.member_id,
      actor_type: resolveAuditActorType(request.headers),
      action: "alert.update",
      target_type: "alert",
      target_id: alert.alert_id,
      status: "success",
      ip_address: request.ip,
      metadata: {
        update_keys: Object.keys(parsedBody.data),
        channel: alert.channel,
        condition_type: alert.condition_type,
        is_enabled: alert.is_enabled
      }
    });

    if (updateInput.environments === undefined) delete alert.environments;
    return reply.status(200).send({
      alert:
        rotatedSigningSecret === null ? alert : { ...alert, signing_secret: rotatedSigningSecret }
    });
  });

  app.delete("/v1/alerts/:id", async (request, reply) => {
    const parsedParams = AlertParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({ error: "invalid_alert_id" });
    }
    const parsedQuery = ProjectScopedQuerySchema.safeParse(request.query);
    if (!parsedQuery.success) {
      return reply.status(400).send({ error: "invalid_query" });
    }
    const auth = await requireRateLimitedProjectAccess(request, reply, dependencies, {
      bucket: "management-write",
      projectId: parsedQuery.data.project_id
    });
    if (auth === null) {
      return;
    }
    if (dependencies.alertManagement === undefined) {
      return reply.status(404).send({ error: "alert_not_found" });
    }

    const deleted = await dependencies.alertManagement.deleteAlertForOrganization({
      organization_id: auth.access.organization_id,
      project_id: parsedQuery.data.project_id,
      alert_id: parsedParams.data.id,
      actor_user_id: auth.member.member_id,
      actor_role: auth.access.effective_role
    });
    if (deleted === null) {
      await recordAuditLog(dependencies.auditLogging, {
        organization_id: auth.access.organization_id,
        actor_user_id: auth.member.member_id,
        actor_type: resolveAuditActorType(request.headers),
        action: "alert.delete",
        target_type: "alert",
        target_id: parsedParams.data.id,
        status: "failure",
        ip_address: request.ip,
        metadata: {
          reason: "alert_not_found"
        }
      });

      return reply.status(404).send({ error: "alert_not_found" });
    }

    await recordAuditLog(dependencies.auditLogging, {
      organization_id: auth.access.organization_id,
      actor_user_id: auth.member.member_id,
      actor_type: resolveAuditActorType(request.headers),
      action: "alert.delete",
      target_type: "alert",
      target_id: parsedParams.data.id,
      status: "success",
      ip_address: request.ip,
      metadata: {}
    });

    return reply.status(204).send();
  });
}
