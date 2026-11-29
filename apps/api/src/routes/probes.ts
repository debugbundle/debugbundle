import {
  ProjectProbeAllowanceError,
  type ProbeMonthlyAllowance
} from "../../../../packages/storage/src/project-probe-errors.js";
import type { FastifyInstance, FastifyReply } from "fastify";

import {
  queueAllowanceLimitReachedNotification,
  queueAllowanceThresholdNotifications
} from "../../../../packages/storage/src/index.js";
import { getTierCapabilities } from "../../../../packages/shared-types/src/index.js";
import type { ApiDependencies } from "../api-types.js";
import { requireRateLimitedProjectAccess } from "../api-helpers.js";
import {
  ProjectParamsSchema,
  ProbeActivateBodySchema,
  ProbeDeactivateBodySchema
} from "../schemas.js";

function toRetryAfterSeconds(retryAfterMs: number): string {
  return String(Math.max(1, Math.ceil(retryAfterMs / 1_000)));
}

function getQuotaRetryAfterMs(resetAt: string, now: Date): number {
  return Math.max(1_000, new Date(resetAt).getTime() - now.getTime());
}

export function registerProbeRoutes(app: FastifyInstance, dependencies: ApiDependencies): void {
  app.post("/v1/projects/:id/probes/activate", async (request, reply) => {
    const parsedParams = ProjectParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({ error: "invalid_project_id" });
    }
    const auth = await requireRateLimitedProjectAccess(request, reply, dependencies, {
      bucket: "management-write",
      allowLegacyMutation: true,
      projectId: parsedParams.data.id
    });
    if (auth === null) {
      return;
    }
    if (dependencies.probeManagement === undefined) {
      return reply.status(404).send({ error: "project_not_found" });
    }
    const parsedBody = ProbeActivateBodySchema.safeParse(request.body);
    if (!parsedBody.success) {
      return reply.status(400).send({ error: "invalid_payload" });
    }

    const now = new Date();
    const projectId = parsedParams.data.id;
    let previousRemoteActivationUsed: number | null = null;
    let remoteActivationLimit: number | null = null;
    let usageWindowStartsAt: string | null = null;
    let usageWindowEndsAt: string | null = null;
    async function rejectQuota(allowance: ProbeMonthlyAllowance): Promise<FastifyReply> {
      if (dependencies.operationalEmailDelivery !== undefined) {
        await queueAllowanceLimitReachedNotification({
          store: dependencies.operationalEmailDelivery,
          project_id: projectId,
          meter: "monthly_remote_activations",
          used: allowance.used,
          limit: allowance.limit,
          usage_window_starts_at: allowance.starts_at,
          usage_window_ends_at: allowance.ends_at
        });
      }
      const retryAfterMs = getQuotaRetryAfterMs(allowance.ends_at, now);
      return reply.header("Retry-After", toRetryAfterSeconds(retryAfterMs)).status(429).send({
        error: "monthly_quota_exceeded",
        retry_after_ms: retryAfterMs
      });
    }
    if (!dependencies.atomicMonthlyProbeAdmission && dependencies.billingManagement !== undefined) {
      const billingSummary = await dependencies.billingManagement.getBillingSummaryForOrganization({
        organization_id: auth.access.organization_id,
        now: now.toISOString()
      });

      if (billingSummary !== null && !getTierCapabilities(billingSummary.plan).remote_probes) {
        return reply.status(403).send({ error: "upgrade_required" });
      }

      const allowance = billingSummary?.allowances.monthly_remote_activations;
      if (
        billingSummary !== null &&
        allowance !== undefined &&
        allowance.used + 1 > allowance.limit
      ) {
        return rejectQuota({ ...allowance, ...billingSummary.usage_window });
      }

      if (billingSummary !== null && allowance !== undefined) {
        previousRemoteActivationUsed = allowance.used;
        remoteActivationLimit = allowance.limit;
        usageWindowStartsAt = billingSummary.usage_window.starts_at;
        usageWindowEndsAt = billingSummary.usage_window.ends_at;
      }
    }

    const nowMs = now.getTime();
    const triggerTtlSeconds = parsedBody.data.trigger_ttl_seconds ?? parsedBody.data.ttl_seconds;
    const created = await dependencies.probeManagement
      .createProbeActivationForProjectInOrganization({
        organization_id: auth.access.organization_id,
        project_id: parsedParams.data.id,
        ...(dependencies.atomicMonthlyProbeAdmission
          ? { enforce_monthly_allowance: true as const }
          : {}),
        created_by_member_id: auth.member.member_id,
        label_pattern: parsedBody.data.label_pattern,
        service: parsedBody.data.service,
        ...(parsedBody.data.sdk_project_id
          ? { sdk_project_id: parsedBody.data.sdk_project_id }
          : {}),
        ...(parsedBody.data.sdk_token_id ? { sdk_token_id: parsedBody.data.sdk_token_id } : {}),
        ...(parsedBody.data.sdk_service ? { sdk_service: parsedBody.data.sdk_service } : {}),
        environment: parsedBody.data.environment,
        expires_at: new Date(nowMs + parsedBody.data.ttl_seconds * 1000).toISOString(),
        trigger_expires_at: new Date(nowMs + triggerTtlSeconds * 1000).toISOString()
      })
      .catch(async (error: unknown) => {
        if (!(error instanceof ProjectProbeAllowanceError)) throw error;
        await rejectQuota(error.allowance);
        return null;
      });

    if (reply.sent) return;
    if (created === null) {
      return reply.status(404).send({ error: "project_not_found" });
    }
    if (!getTierCapabilities(created.organization_plan).remote_probes) {
      return reply.status(403).send({ error: "upgrade_required" });
    }
    if (created.concurrent_limit_exceeded) {
      return reply.status(409).send({ error: "concurrent_activation_limit" });
    }

    if (created.monthly_allowance) {
      previousRemoteActivationUsed = created.monthly_allowance.used;
      remoteActivationLimit = created.monthly_allowance.limit;
      usageWindowStartsAt = created.monthly_allowance.starts_at;
      usageWindowEndsAt = created.monthly_allowance.ends_at;
    }
    if (dependencies.cdnPurge !== undefined) {
      await dependencies.cdnPurge(parsedParams.data.id);
    }

    if (
      previousRemoteActivationUsed !== null &&
      remoteActivationLimit !== null &&
      dependencies.operationalEmailDelivery !== undefined
    ) {
      await queueAllowanceThresholdNotifications({
        store: dependencies.operationalEmailDelivery,
        project_id: parsedParams.data.id,
        meter: "monthly_remote_activations",
        previous_used: previousRemoteActivationUsed,
        next_used: previousRemoteActivationUsed + 1,
        limit: remoteActivationLimit,
        usage_window_starts_at: usageWindowStartsAt,
        usage_window_ends_at: usageWindowEndsAt
      });
    }

    return reply.status(201).send({
      activation: created.activation,
      trigger_token: created.trigger_token,
      ...((parsedBody.data.sdk_project_id ||
        parsedBody.data.sdk_token_id ||
        parsedBody.data.sdk_service) &&
      created.runtime_project_id
        ? {
            runtime_project_id: created.runtime_project_id,
            runtime_scope_origin_ids: created.runtime_scope_origin_ids,
            runtime_service: created.runtime_service
          }
        : {})
    });
  });

  app.get("/v1/projects/:id/probes", async (request, reply) => {
    const parsedParams = ProjectParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({ error: "invalid_project_id" });
    }
    const auth = await requireRateLimitedProjectAccess(request, reply, dependencies, {
      bucket: "management-read",
      projectId: parsedParams.data.id
    });
    if (auth === null) {
      return;
    }
    if (dependencies.probeManagement === undefined) {
      return reply.status(404).send({ error: "project_not_found" });
    }

    const listed = await dependencies.probeManagement.listActiveProbesForProjectInOrganization({
      organization_id: auth.access.organization_id,
      project_id: parsedParams.data.id,
      now: new Date().toISOString()
    });

    if (listed === null) {
      return reply.status(404).send({ error: "project_not_found" });
    }

    return reply.status(200).send({ activations: listed.activations });
  });

  app.post("/v1/projects/:id/probes/deactivate", async (request, reply) => {
    const parsedParams = ProjectParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({ error: "invalid_project_id" });
    }
    const auth = await requireRateLimitedProjectAccess(request, reply, dependencies, {
      bucket: "management-write",
      allowLegacyMutation: true,
      projectId: parsedParams.data.id
    });
    if (auth === null) {
      return;
    }
    if (dependencies.probeManagement === undefined) {
      return reply.status(404).send({ error: "project_not_found" });
    }
    const parsedBody = ProbeDeactivateBodySchema.safeParse(request.body);
    if (!parsedBody.success) {
      return reply.status(400).send({ error: "invalid_payload" });
    }

    const deactivated =
      await dependencies.probeManagement.deactivateProbeActivationForProjectInOrganization({
        organization_id: auth.access.organization_id,
        project_id: parsedParams.data.id,
        activation_id: parsedBody.data.activation_id,
        actor_user_id: auth.member.member_id,
        deactivated_at: new Date().toISOString()
      });

    if (deactivated === null) {
      return reply.status(404).send({ error: "activation_not_found" });
    }
    if (dependencies.cdnPurge !== undefined) {
      await dependencies.cdnPurge(parsedParams.data.id);
    }

    return reply.status(200).send({ deactivated: deactivated.deactivated });
  });
}
