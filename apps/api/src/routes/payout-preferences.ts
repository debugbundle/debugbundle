import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { PAYOUT_OPERATIONS } from "../../../../packages/referral-client/src/payout-operations.js";
import { PayoutPreferenceError } from "../../../../packages/referrals/src/payout-preferences.js";
import { ProgrammeError } from "../../../../packages/referrals/src/programme-policy.js";
import type { ApiDependencies } from "../api-types.js";
import { requireRateLimitedMemberAuth } from "../api-helpers.js";
import { recordAuditLog } from "../audit-logging.js";
import { registerPayoutEvidenceRoutes } from "./payout-evidence.js";

const AUDITED_OPERATIONS = new Set([
  "save_payout_preferences",
  "prepare_payout",
  "payout_instructions",
  "record_payout",
  "cancel_payout",
  "resend_payout_email",
  "dismiss_reconciliation_hold"
]);

const CONFLICT_CODES = new Set([
  "no_available_commission",
  "payout_already_claimed",
  "payout_claim_conflict",
  "payout_claim_too_large",
  "payout_already_paid",
  "payout_cancelled",
  "payout_reference_conflict",
  "payout_evidence_required",
  "payout_cancel_conflict",
  "payout_uncertain_cancel_confirmation_required",
  "payout_email_uncertain",
  "payout_email_already_sent",
  "payout_recipient_unavailable",
  "reconciliation_event_not_dismissible"
]);

const NOT_FOUND_CODES = new Set([
  "payout_programme_not_owned",
  "payout_not_found",
  "payout_email_not_found",
  "reconciliation_event_not_found"
]);

function coerceGetQuery(
  query: Record<string, unknown>,
  params: Record<string, unknown>
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...query, ...params };
  if (typeof merged["limit"] === "string" && /^[0-9]+$/.test(merged["limit"])) {
    merged["limit"] = Number(merged["limit"]);
  }
  if (merged["ready_only"] === "true") merged["ready_only"] = true;
  else if (merged["ready_only"] === "false") merged["ready_only"] = false;
  return merged;
}

export function registerPayoutPreferenceRoutes(
  app: FastifyInstance,
  dependencies: ApiDependencies
): void {
  registerPayoutEvidenceRoutes(app, dependencies);

  for (const [name, operation] of Object.entries(PAYOUT_OPERATIONS))
    app.route({
      method: operation.method,
      url: operation.path,
      async handler(request, reply) {
        reply.header("Cache-Control", "private, no-store");
        const actor = await requireRateLimitedMemberAuth(
          request,
          reply,
          dependencies,
          operation.method === "GET" ? "management-read" : "management-write"
        );
        if (!actor) return;
        const service = dependencies.payoutPreferences;
        if (!service) return reply.status(503).send({ error: "payout_preferences_unavailable" });
        const raw =
          operation.method === "GET"
            ? coerceGetQuery(
                (request.query ?? {}) as Record<string, unknown>,
                (request.params ?? {}) as Record<string, unknown>
              )
            : request.body !== null &&
                typeof request.body === "object" &&
                !Array.isArray(request.body)
              ? {
                  ...(request.body as Record<string, unknown>),
                  ...((request.params ?? {}) as Record<string, unknown>)
                }
              : request.body;
        const parsed = operation.input.safeParse(raw);
        if (!parsed.success) return reply.status(400).send({ error: "invalid_payload" });
        let success = false;
        let auditTargetId: string | null = null;
        let auditMetadata: Record<string, unknown> = {};
        try {
          const input = parsed.data as Record<string, unknown>;
          if (typeof input["batch_id"] === "string") auditTargetId = input["batch_id"];
          else if (typeof input["claim_id"] === "string") auditTargetId = input["claim_id"];
          else if (typeof input["programme_id"] === "string") auditTargetId = input["programme_id"];
          else if (typeof input["event_id"] === "string") auditTargetId = input["event_id"];
          if (typeof input["partner_id"] === "string") {
            auditMetadata = { partner_id: input["partner_id"] };
          }
          let result: unknown;
          switch (name) {
            case "payout_policy":
              result = service.policy();
              break;
            case "payout_preferences":
              result = {
                user_id: actor.member_id,
                programmes: await service.list(actor.member_id)
              };
              break;
            case "save_payout_preferences":
              result = { preference: await service.save(actor.member_id, parsed.data) };
              break;
            case "payout_balances":
              result = {
                programmes: await service.balances(actor.member_id, String(input["partner_id"]))
              };
              break;
            case "prepare_payout":
              result = { payout: await service.prepare(actor.member_id, parsed.data) };
              break;
            case "payout_instructions":
              result = {
                instructions: await service.instructions(actor.member_id, String(input["batch_id"]))
              };
              break;
            case "earnings_breakdown":
              result = await service.earningsBreakdown(actor.member_id);
              break;
            case "list_payouts":
              result = {
                payouts: await service.listCreatorPayouts(actor.member_id, {
                  limit: Number(input["limit"]),
                  ...(typeof input["before"] === "string" ? { before: input["before"] } : {})
                })
              };
              break;
            case "operator_partners":
              result = {
                partners: await service.operatorPartners(actor.member_id, {
                  limit: Number(input["limit"]),
                  ...(typeof input["before"] === "string" ? { before: input["before"] } : {}),
                  ...(typeof input["ready_only"] === "boolean"
                    ? { ready_only: input["ready_only"] }
                    : {})
                })
              };
              break;
            case "operator_payouts":
              result = {
                payouts: await service.operatorPayouts(actor.member_id, {
                  limit: Number(input["limit"]),
                  ...(typeof input["before"] === "string" ? { before: input["before"] } : {}),
                  ...(typeof input["partner_id"] === "string"
                    ? { partner_id: input["partner_id"] }
                    : {}),
                  ...(typeof input["status"] === "string"
                    ? {
                        status: input["status"] as "claimed" | "uncertain" | "paid" | "cancelled"
                      }
                    : {})
                })
              };
              break;
            case "record_payout":
              result = { payout: await service.recordPaymentV2(actor.member_id, parsed.data) };
              break;
            case "cancel_payout":
              result = { payout: await service.cancelPayout(actor.member_id, parsed.data) };
              break;
            case "resend_payout_email":
              result = {
                delivery: await service.resendPayoutEmail(
                  actor.member_id,
                  String(input["batch_id"])
                )
              };
              break;
            case "operator_holds":
              result = await service.operatorHolds(actor.member_id, Number(input["limit"]));
              break;
            case "dismiss_reconciliation_hold":
              result = await service.dismissReconciliationHold(actor.member_id, {
                event_id: String(input["event_id"]),
                reason: String(input["reason"])
              });
              break;
            default:
              return reply.status(404).send({ error: "not_found" });
          }
          const response = operation.response.parse(result);
          success = true;
          return reply.send(response);
        } catch (error) {
          if (error instanceof ProgrammeError && error.code === "operator_authorization_required")
            return reply.status(403).send({ error: "verified_user_required" });
          if (error instanceof PayoutPreferenceError)
            return reply
              .status(
                error.code === "payout_operator_required"
                  ? 403
                  : NOT_FOUND_CODES.has(error.code)
                    ? 404
                    : error.code.endsWith("unavailable")
                      ? 503
                      : 409
              )
              .send({ error: error.code });
          if (error instanceof z.ZodError) {
            if (name === "record_payout") {
              return reply.status(400).send({ error: "invalid_payload" });
            }
            return reply.status(503).send({ error: "payout_preferences_unavailable" });
          }
          if (error instanceof Error && NOT_FOUND_CODES.has(error.message)) {
            return reply.status(404).send({ error: error.message });
          }
          const code =
            error instanceof Error && CONFLICT_CODES.has(error.message)
              ? error.message
              : "payout_preferences_unavailable";
          return reply
            .status(code === "payout_preferences_unavailable" ? 503 : 409)
            .send({ error: code });
        } finally {
          if (AUDITED_OPERATIONS.has(name))
            await recordAuditLog(dependencies.auditLogging, {
              organization_id: actor.organization_id,
              actor_user_id: actor.member_id,
              actor_type: request.headers.authorization ? "member_token" : "browser_session",
              action: `referral.${name}`,
              target_type: "referral_payout",
              target_id: auditTargetId,
              status: success ? "success" : "failure",
              ip_address: request.ip,
              metadata: auditMetadata
            });
        }
      }
    });
}
