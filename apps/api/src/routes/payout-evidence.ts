import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  ALLOWED_PAYOUT_EVIDENCE_CONTENT_TYPES,
  MAX_PAYOUT_EVIDENCE_BYTES
} from "../../../../packages/referrals/src/payout-evidence-contracts.js";
import { PayoutPreferenceError } from "../../../../packages/referrals/src/payout-preferences.js";
import type { ApiDependencies } from "../api-types.js";
import { requireRateLimitedMemberAuth } from "../api-helpers.js";
import { recordAuditLog, resolveAuditActorType } from "../audit-logging.js";

const BatchParamsSchema = z.object({ batch_id: z.uuid() }).strict();
const EvidenceParamsSchema = z.object({ batch_id: z.uuid(), evidence_id: z.uuid() }).strict();
const UploadQuerySchema = z.object({ filename: z.string().max(200).optional() }).strict();

function mapEvidenceError(error: unknown): { status: number; code: string } {
  if (error instanceof PayoutPreferenceError) {
    if (error.code === "payout_operator_required") return { status: 403, code: error.code };
    if (error.code === "payout_not_found") return { status: 404, code: error.code };
    if (error.code.endsWith("unavailable")) return { status: 503, code: error.code };
    return { status: 409, code: error.code };
  }
  if (error instanceof Error) {
    switch (error.message) {
      case "payout_not_found":
      case "payout_evidence_not_found":
        return { status: 404, code: error.message };
      case "payout_evidence_too_large":
        return { status: 413, code: error.message };
      case "payout_evidence_invalid":
      case "payout_evidence_unsupported_type":
        return { status: 400, code: error.message };
      case "payout_cancelled":
      case "payout_evidence_limit_reached":
      case "payout_evidence_immutable":
        return { status: 409, code: error.message };
      case "payout_evidence_corrupted":
      case "payout_evidence_unavailable":
        return { status: 503, code: error.message };
    }
  }
  return { status: 503, code: "payout_evidence_unavailable" };
}

/** Scoped binary upload, removal and authenticated download for proof-of-payment receipts. */
export function registerPayoutEvidenceRoutes(
  app: FastifyInstance,
  dependencies: ApiDependencies
): void {
  void app.register((scope, _opts, registerDone) => {
    // Magic bytes are authoritative in payout-evidence-store.ts; accept
    // application/octet-stream and image/jpg here so browsers that omit
    // File.type do not fail with 415 before binary validation runs.
    // Hosted MCP registers a root 1-byte application/octet-stream parser for
    // /mcp and /custom; remove the inherited parser within this encapsulated
    // plugin scope so Fastify does not throw FST_ERR_CTP_ALREADY_PRESENT while
    // keeping the root MCP parser intact.
    if (scope.hasContentTypeParser("application/octet-stream")) {
      scope.removeContentTypeParser("application/octet-stream");
    }
    scope.addContentTypeParser(
      [...ALLOWED_PAYOUT_EVIDENCE_CONTENT_TYPES, "application/octet-stream", "image/jpg"],
      { parseAs: "buffer", bodyLimit: MAX_PAYOUT_EVIDENCE_BYTES },
      (_request, body, done) => {
        done(null, body);
      }
    );

    scope.post(
      "/v2/referrals/payouts/:batch_id/evidence",
      { bodyLimit: MAX_PAYOUT_EVIDENCE_BYTES },
      async (request, reply) => {
        reply.header("Cache-Control", "private, no-store");
        const actor = await requireRateLimitedMemberAuth(
          request,
          reply,
          dependencies,
          "management-write"
        );
        if (!actor) return;
        const service = dependencies.payoutPreferences;
        if (!service) return reply.status(503).send({ error: "payout_evidence_unavailable" });
        const params = BatchParamsSchema.safeParse(request.params);
        const query = UploadQuerySchema.safeParse(request.query ?? {});
        if (!params.success || !query.success) {
          return reply.status(400).send({ error: "invalid_payload" });
        }
        if (!Buffer.isBuffer(request.body)) {
          return reply.status(400).send({ error: "payout_evidence_invalid" });
        }
        const headerFilename =
          typeof request.headers["x-evidence-filename"] === "string"
            ? request.headers["x-evidence-filename"]
            : undefined;
        let success = false;
        let evidenceId: string | null = null;
        try {
          const evidence = await service.uploadEvidence(actor.member_id, {
            batch_id: params.data.batch_id,
            buffer: request.body,
            filename: query.data.filename ?? headerFilename
          });
          success = true;
          evidenceId = evidence.evidence_id;
          return reply.status(200).send({ evidence });
        } catch (error) {
          const mapped = mapEvidenceError(error);
          return reply.status(mapped.status).send({ error: mapped.code });
        } finally {
          await recordAuditLog(dependencies.auditLogging, {
            organization_id: actor.organization_id,
            actor_user_id: actor.member_id,
            actor_type: resolveAuditActorType(request.headers),
            action: "referral.payout_evidence_upload",
            target_type: "referral_payout",
            target_id: params.data.batch_id,
            status: success ? "success" : "failure",
            ip_address: request.ip,
            metadata: evidenceId ? { evidence_id: evidenceId } : {}
          });
        }
      }
    );

    registerDone();
  });

  app.delete("/v2/referrals/payouts/:batch_id/evidence/:evidence_id", async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const actor = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "management-write"
    );
    if (!actor) return;
    const service = dependencies.payoutPreferences;
    if (!service) return reply.status(503).send({ error: "payout_evidence_unavailable" });
    const params = EvidenceParamsSchema.safeParse(request.params);
    if (!params.success) return reply.status(400).send({ error: "invalid_payload" });
    let success = false;
    try {
      const result = await service.removeEvidence(
        actor.member_id,
        params.data.batch_id,
        params.data.evidence_id
      );
      success = true;
      return reply.status(200).send(result);
    } catch (error) {
      const mapped = mapEvidenceError(error);
      return reply.status(mapped.status).send({ error: mapped.code });
    } finally {
      await recordAuditLog(dependencies.auditLogging, {
        organization_id: actor.organization_id,
        actor_user_id: actor.member_id,
        actor_type: resolveAuditActorType(request.headers),
        action: "referral.payout_evidence_remove",
        target_type: "referral_payout",
        target_id: params.data.batch_id,
        status: success ? "success" : "failure",
        ip_address: request.ip,
        metadata: { evidence_id: params.data.evidence_id }
      });
    }
  });

  app.get("/v2/referrals/payouts/:batch_id/evidence/:evidence_id", async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const actor = await requireRateLimitedMemberAuth(
      request,
      reply,
      dependencies,
      "management-read"
    );
    if (!actor) return;
    const service = dependencies.payoutPreferences;
    if (!service) return reply.status(503).send({ error: "payout_evidence_unavailable" });
    const params = EvidenceParamsSchema.safeParse(request.params);
    if (!params.success) return reply.status(400).send({ error: "invalid_payload" });
    let success = false;
    try {
      const downloaded = await service.downloadEvidence(
        actor.member_id,
        params.data.batch_id,
        params.data.evidence_id
      );
      success = true;
      reply.header("Content-Type", downloaded.evidence.content_type);
      reply.header("Content-Disposition", `attachment; filename="${downloaded.evidence.filename}"`);
      reply.header("X-Content-Type-Options", "nosniff");
      reply.header("Content-Security-Policy", "default-src 'none'; sandbox");
      reply.header("Cache-Control", "private, no-store");
      return reply.status(200).send(downloaded.body);
    } catch (error) {
      const mapped = mapEvidenceError(error);
      return reply.status(mapped.status).send({ error: mapped.code });
    } finally {
      await recordAuditLog(dependencies.auditLogging, {
        organization_id: actor.organization_id,
        actor_user_id: actor.member_id,
        actor_type: resolveAuditActorType(request.headers),
        action: "referral.payout_evidence_download",
        target_type: "referral_payout",
        target_id: params.data.batch_id,
        status: success ? "success" : "failure",
        ip_address: request.ip,
        metadata: { evidence_id: params.data.evidence_id }
      });
    }
  });
}
