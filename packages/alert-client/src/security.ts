import { z } from "zod";
import {
  SecurityReadSchema,
  SecurityChangeSchema,
  SecurityOverviewSchema,
  SecuritySummarySchema,
  SecuritySourcesSchema,
  parseSecurityDetail,
  SecurityPreviewSchema,
  type SecurityResultSchema
} from "../../shared-types/src/security-events.js";

export const SecurityAutomationSchema = z.union([SecurityReadSchema, SecurityChangeSchema]);

type Client = {
  request(input: {
    method: "POST";
    path: string;
    bearerToken: string;
    body: unknown;
  }): Promise<{ status: number; body: unknown }>;
};

function readApiErrorCode(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const code = (body as Record<string, unknown>)["error"];
  return typeof code === "string" && code.length > 0 ? code : null;
}

function formatSecurityFailure(status: number, body: unknown): string {
  const code = readApiErrorCode(body);
  if (status === 400 && code === "invalid_snooze_until") {
    return "Invalid snoozed_until timestamp: provide a valid future ISO 8601 UTC timestamp.";
  }
  if (status === 403) {
    if (code === "verified_security_admin_required") {
      return "Verified project owner or administrator with project-scoped project:admin access required.";
    }
    if (code === "canonical_project_required") {
      return "Security operations are available only on the canonical project.";
    }
    return "Insufficient permissions for this security operation.";
  }
  if (status === 404 && code === "finding_not_found") {
    return "Security finding not found or outside the 30-day retention window.";
  }
  if (status === 409 && code === "source_unavailable") {
    return "Security source is unavailable, already revoked, or at the active source limit.";
  }
  return code
    ? `Security request failed (${status}: ${code}).`
    : `Security request failed (${status}).`;
}

export async function securityRequest(
  client: Client,
  input: { projectId: string; bearerToken: string; operation: unknown }
): Promise<z.infer<typeof SecurityResultSchema>> {
  const parsed = SecurityAutomationSchema.safeParse(input.operation);
  if (!parsed.success || !z.string().guid().safeParse(input.projectId).success)
    throw Error(
      "Invalid security operation or project. Create and rotate secrets in Project Security."
    );
  const response = await client.request({
    method: "POST",
    path: "/v1/projects/" + input.projectId + "/security",
    bearerToken: input.bearerToken,
    body: parsed.data
  });
  if (response.status !== 200) {
    throw Error(formatSecurityFailure(response.status, response.body));
  }
  const op = parsed.data;
  if (op.op === "detail") return parseSecurityDetail(response.body, op.id);
  const reads = {
    list: SecurityOverviewSchema,
    preview: SecurityPreviewSchema,
    summary: SecuritySummarySchema,
    sources: SecuritySourcesSchema
  };
  const schema =
    op.op === "list" || op.op === "preview" || op.op === "sources" || op.op === "summary"
      ? reads[op.op]
      : z.object({ ok: z.literal(true), updated: z.number().int().nonnegative().optional() });
  const result = schema.safeParse(response.body);
  if (!result.success) throw Error("Invalid security result.");
  return result.data;
}
