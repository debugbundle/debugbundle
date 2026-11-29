import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  AvailabilityMaintenanceDelegationSchema,
  AvailabilityMaintenanceWindowInputSchema,
  type AvailabilityMaintenanceAction
} from "../../../../packages/shared-types/src/availability-maintenance.js";
import { AvailabilityMaintenanceError } from "../../../../packages/storage/src/availability-maintenance-store.js";
import { enforceRequestRateLimit } from "../api-helpers.js";
import type { ApiDependencies } from "../api-types.js";
import { recordAuditLog, resolveAuditActorType } from "../audit-logging.js";
import { operatorSessionReadiness, resolveOfferOperatorSession } from "../offer-operator-auth.js";

const ROOT = "/v1/operator/availability-maintenance";
type MaintenanceOperator = { user_id: string; organization_id: string; session_id?: string };

async function requireMaintenanceOperator(
  request: FastifyRequest,
  reply: FastifyReply,
  dependencies: ApiDependencies,
  action: AvailabilityMaintenanceAction,
  sessionOnly = false
): Promise<MaintenanceOperator | null> {
  reply.header("Cache-Control", "no-store");
  const operators = dependencies.availabilityMaintenance?.operators;
  let principal: MaintenanceOperator | null = null;
  if (operators !== undefined && request.headers.authorization === undefined) {
    const session = await resolveOfferOperatorSession(request, dependencies);
    if (session && operatorSessionReadiness(session, operators.isAllowed) === "ready")
      principal = session;
  } else if (operators !== undefined && !sessionOnly) {
    const authorization = request.headers.authorization;
    const proof = request.headers["x-debugbundle-operator-authorization"];
    if (
      authorization?.startsWith("Bearer ") &&
      typeof proof === "string" &&
      proof.startsWith("Bearer ")
    ) {
      principal = await operators.authorize({
        bearer_token: authorization.slice(7),
        proof: proof.slice(7),
        action
      });
    }
  }
  if (principal === null) {
    await reply.status(404).send({ error: "not_found" });
    return null;
  }
  return (await enforceRequestRateLimit(request, reply, dependencies, {
    bucket: action === "read" ? "management-read" : "management-write",
    subject: `availability-maintenance:${principal.user_id}`
  }))
    ? principal
    : null;
}

export function registerAvailabilityMaintenanceRoutes(
  app: FastifyInstance,
  dependencies: ApiDependencies
): void {
  app.get(`${ROOT}/access-status`, async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const operators = dependencies.availabilityMaintenance?.operators;
    if (!operators || request.headers.authorization !== undefined)
      return reply.status(404).send({ error: "not_found" });
    const status = operatorSessionReadiness(
      await resolveOfferOperatorSession(request, dependencies),
      operators.isAllowed
    );
    return status === "not_found"
      ? reply.status(404).send({ error: "not_found" })
      : reply.send({ status });
  });

  app.get(ROOT, async (request, reply) => {
    if (!(await requireMaintenanceOperator(request, reply, dependencies, "read"))) return;
    const query = z
      .object({ limit: z.coerce.number().int().min(1).max(100).default(25) })
      .strict()
      .safeParse(request.query);
    if (!query.success) return reply.status(400).send({ error: "invalid_query" });
    return reply.send({
      windows: await dependencies.availabilityMaintenance!.store.list(query.data.limit)
    });
  });

  app.post(ROOT, async (request, reply) => {
    const operator = await requireMaintenanceOperator(request, reply, dependencies, "manage");
    if (!operator) return;
    const parsed = AvailabilityMaintenanceWindowInputSchema.safeParse(request.body);
    if (!parsed.success) return reply.status(400).send({ error: "invalid_window" });
    try {
      const window = await dependencies.availabilityMaintenance!.store.start({
        ...parsed.data,
        actor_user_id: operator.user_id
      });
      await audit(request, dependencies, operator, "start", window.id);
      return reply.status(201).send({ window });
    } catch (error) {
      if (!(error instanceof AvailabilityMaintenanceError)) throw error;
      return reply.status(error.code === "invalid_window" ? 400 : 409).send({ error: error.code });
    }
  });

  app.post(`${ROOT}/:id/end`, async (request, reply) => {
    const operator = await requireMaintenanceOperator(request, reply, dependencies, "manage");
    if (!operator) return;
    const parsed = z.object({ id: z.uuid() }).safeParse(request.params);
    if (!parsed.success) return reply.status(400).send({ error: "invalid_window" });
    try {
      const window = await dependencies.availabilityMaintenance!.store.end({
        id: parsed.data.id,
        actor_user_id: operator.user_id
      });
      await audit(request, dependencies, operator, "end", window.id);
      return reply.send({ window });
    } catch (error) {
      if (!(error instanceof AvailabilityMaintenanceError)) throw error;
      return reply.status(409).send({ error: error.code });
    }
  });

  app.post(`${ROOT}/delegations`, async (request, reply) => {
    const operator = await requireMaintenanceOperator(request, reply, dependencies, "manage", true);
    if (!operator) return;
    if (!operator.session_id) return reply.status(404).send({ error: "not_found" });
    const parsed = AvailabilityMaintenanceDelegationSchema.safeParse(request.body);
    if (!parsed.success) return reply.status(400).send({ error: "invalid_delegation" });
    try {
      const grant = await dependencies.availabilityMaintenance!.operators.issue({
        ...parsed.data,
        user_id: operator.user_id,
        session_id: operator.session_id
      });
      await audit(request, dependencies, operator, "delegate", null);
      return reply.status(201).send(grant);
    } catch (error) {
      if (
        !(error instanceof Error) ||
        error.message !== "availability_maintenance_operator_authorization_required"
      )
        throw error;
      return reply.status(404).send({ error: "not_found" });
    }
  });

  app.post(`${ROOT}/delegations/revoke`, async (request, reply) => {
    const operator = await requireMaintenanceOperator(request, reply, dependencies, "manage", true);
    if (!operator) return;
    const parsed = z
      .object({ proof: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
      .strict()
      .safeParse(request.body);
    if (!parsed.success) return reply.status(400).send({ error: "invalid_delegation" });
    await dependencies.availabilityMaintenance!.operators.revoke({
      user_id: operator.user_id,
      proof: parsed.data.proof
    });
    await audit(request, dependencies, operator, "revoke", null);
    return reply.status(204).send();
  });
}

async function audit(
  request: FastifyRequest,
  dependencies: ApiDependencies,
  operator: MaintenanceOperator,
  action: string,
  targetId: string | null
): Promise<void> {
  await recordAuditLog(dependencies.auditLogging, {
    organization_id: operator.organization_id,
    actor_user_id: operator.user_id,
    actor_type: resolveAuditActorType(request.headers),
    action: `availability_maintenance.${action}`,
    target_type: "availability_maintenance",
    target_id: targetId,
    status: "success",
    ip_address: request.ip,
    metadata: {}
  });
}
