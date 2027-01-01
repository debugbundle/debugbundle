import {
  canPerformProjectAction,
  tokenAllowsProject,
  type ProjectAction
} from "../../../packages/auth/src/index.js";
import {
  CustomMcpToolError,
  type OpenAiMcpPrincipal
} from "../../../packages/mcp-core/src/index.js";
import type { MemberTokenPolicy } from "../../../packages/shared-types/src/index.js";
import type { ProjectJobInitiator } from "../../../packages/storage/src/project-job-authorization.js";
import type {
  AuditLogActorType,
  ProjectAccessRecord
} from "../../../packages/storage/src/index.js";

import type { ApiDependencies } from "./api-types.js";
import { recordAuditLog } from "./audit-logging.js";

export interface CustomMcpRequestContext {
  ipAddress: string | null;
  memberTokenId?: string;
  memberTokenPolicy?: MemberTokenPolicy;
  memberRole?: "owner" | "admin" | "member";
  memberEmail?: string;
}

export interface CustomMcpOperationsDeps {
  dependencies: ApiDependencies;
  dashboardBaseUrl: string;
  requestContext: CustomMcpRequestContext;
}

export function str(input: Record<string, unknown>, key: string): string {
  const value = input[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new CustomMcpToolError("custom_mcp_invalid_input", `Missing required field: ${key}`);
  }
  return value;
}

export function optStr(input: Record<string, unknown>, key: string): string | undefined {
  const value = input[key];
  return typeof value === "string" ? value : undefined;
}

export function optNum(input: Record<string, unknown>, key: string): number | undefined {
  const value = input[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function optBool(input: Record<string, unknown>, key: string): boolean | undefined {
  const value = input[key];
  return typeof value === "boolean" ? value : undefined;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isProjectConsolidated(access: ProjectAccessRecord, projectId: string): boolean {
  return (access.canonical_project_id ?? projectId) !== projectId;
}

export async function requireCustomProjectAccess(
  deps: CustomMcpOperationsDeps,
  principal: OpenAiMcpPrincipal,
  projectId: string,
  action: ProjectAction,
  options?: { allowConsolidatedWrite?: boolean; requireCanonicalProject?: boolean }
): Promise<ProjectAccessRecord> {
  if (
    principal.allowedProjectIds !== undefined &&
    principal.allowedProjectIds !== null &&
    !principal.allowedProjectIds.includes(projectId)
  ) {
    throw new CustomMcpToolError("custom_mcp_project_not_found");
  }

  const projectManagement = deps.dependencies.projectManagement;
  if (projectManagement?.resolveProjectAccessForUser === undefined) {
    throw new CustomMcpToolError("custom_mcp_unavailable", "Project access service unavailable.");
  }

  const access = await projectManagement.resolveProjectAccessForUser({
    user_id: principal.userId,
    project_id: projectId,
    include_organization_grants: true
  });
  if (
    access === null ||
    access.organization_id !== principal.organizationId ||
    access.shared_access_suspended === true
  ) {
    throw new CustomMcpToolError("custom_mcp_project_not_found");
  }

  if (
    deps.requestContext.memberTokenPolicy !== undefined &&
    !tokenAllowsProject(deps.requestContext.memberTokenPolicy, {
      project_id: projectId,
      organization_id: access.organization_id,
      origin_project_ids: access.origin_project_ids ?? [projectId],
      action
    })
  ) {
    throw new CustomMcpToolError(
      action === "read" ? "custom_mcp_project_not_found" : "custom_mcp_forbidden",
      "Token policy does not permit this action on the requested project."
    );
  }

  if (!canPerformProjectAction(access.effective_role, action)) {
    throw new CustomMcpToolError(
      "custom_mcp_forbidden",
      `Your project role (${access.effective_role}) cannot perform ${action}.`
    );
  }

  if (
    options?.requireCanonicalProject === true &&
    (isProjectConsolidated(access, projectId) ||
      !(access.origin_project_ids ?? [projectId]).includes(projectId))
  ) {
    throw new CustomMcpToolError(
      "custom_mcp_canonical_project_required",
      "This operation must target the canonical project."
    );
  }

  if (
    action !== "read" &&
    options?.allowConsolidatedWrite !== true &&
    isProjectConsolidated(access, projectId)
  ) {
    throw new CustomMcpToolError(
      "custom_mcp_consolidated_project_read_only",
      "This project was consolidated into another project and is read-only."
    );
  }

  return access;
}

export function buildCustomJobInitiator(
  deps: CustomMcpOperationsDeps,
  principal: OpenAiMcpPrincipal
): ProjectJobInitiator | undefined {
  if (principal.authKind === "custom_oauth") {
    return {
      version: 1,
      kind: "custom_oauth",
      user_id: principal.userId,
      grant_id: principal.grantId,
      organization_id: principal.organizationId
    };
  }
  if (principal.authKind === "member_token" && deps.requestContext.memberTokenId !== undefined) {
    return {
      version: 1,
      kind: "member_token",
      user_id: principal.userId,
      token_id: deps.requestContext.memberTokenId
    };
  }
  return undefined;
}

export function requireCustomJobInitiator(
  deps: CustomMcpOperationsDeps,
  principal: OpenAiMcpPrincipal
): ProjectJobInitiator {
  const initiator = buildCustomJobInitiator(deps, principal);
  if (initiator === undefined) {
    throw new CustomMcpToolError(
      "custom_mcp_forbidden",
      "This credential cannot initiate durable organization jobs."
    );
  }
  return initiator;
}

export function auditActorTypeFor(principal: OpenAiMcpPrincipal): AuditLogActorType {
  return principal.authKind === "custom_oauth" ? "custom_oauth" : "member_token";
}

export async function auditCustomMcpAction(
  deps: CustomMcpOperationsDeps,
  principal: OpenAiMcpPrincipal,
  input: {
    organizationId: string;
    action: string;
    targetType: string;
    targetId: string | null;
    status: "success" | "failure";
    tool: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await recordAuditLog(deps.dependencies.auditLogging, {
    organization_id: input.organizationId,
    actor_user_id: principal.userId,
    actor_type: auditActorTypeFor(principal),
    action: input.action,
    target_type: input.targetType,
    target_id: input.targetId,
    status: input.status,
    ip_address: deps.requestContext.ipAddress,
    metadata: {
      via: "custom_mcp",
      tool: input.tool,
      grant_id: principal.grantId,
      ...(input.metadata ?? {})
    }
  });
}

export function buildUrlHostMetadata(url: string): Record<string, string> {
  try {
    const parsed = new URL(url);
    return { url_host: parsed.host, url_path: parsed.pathname };
  } catch {
    return {};
  }
}
