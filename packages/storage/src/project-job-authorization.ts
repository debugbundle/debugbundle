import { z } from "zod";
import {
  canPerformProjectAction,
  tokenAllowsProject
} from "../../auth/src/project-authorization.js";
import { isCustomMcpWriteScope } from "../../auth/src/custom-mcp-oauth.js";
import {
  isSelfHostMode,
  MemberTokenPolicySchema,
  ProjectRoleSchema
} from "../../shared-types/src/index.js";
import type { Queryable } from "./types.js";
export const PROJECT_JOB_AUTHORITY_PROTOCOL = "project-initiator-v1";

export const ProjectJobInitiatorSchema = z.discriminatedUnion("kind", [
  z
    .object({ version: z.literal(1), kind: z.literal("browser_session"), user_id: z.uuid() })
    .strict(),
  z
    .object({
      version: z.literal(1),
      kind: z.literal("member_token"),
      user_id: z.uuid(),
      token_id: z.uuid()
    })
    .strict(),
  z
    .object({
      version: z.literal(1),
      kind: z.literal("custom_oauth"),
      user_id: z.uuid(),
      grant_id: z.uuid(),
      organization_id: z.uuid()
    })
    .strict()
]);
export type ProjectJobInitiator = z.infer<typeof ProjectJobInitiatorSchema>;
export interface ProjectJobRequestAuthority {
  initiating_authority?: ProjectJobInitiator;
  scope_origin_ids?: string[];
}
export type ProjectJobAction = "read" | "write" | "manage_settings";
export interface ProjectJobAuthorization {
  isAuthorized(input: {
    project_id: string;
    origin_project_ids: string[];
    initiator: unknown;
    action?: ProjectJobAction;
    require_current_full_scope?: boolean;
  }): Promise<boolean>;
}

export async function captureProjectJobAuthority(
  db: Queryable,
  input: { project_id: string; initiator: ProjectJobInitiator; action?: ProjectJobAction }
): Promise<ProjectJobRequestAuthority | null> {
  const result = await db.query<{ origins: string[] }>(
    "SELECT debugbundle_project_origins(debugbundle_canonical_project($1::uuid))::text[] AS origins",
    [input.project_id]
  );
  const origins = result.rows[0]?.origins;
  if (
    origins === undefined ||
    !(await isProjectJobInitiatorAuthorized(db, {
      project_id: input.project_id,
      origin_project_ids: origins,
      initiator: input.initiator,
      action: input.action ?? "read",
      require_current_full_scope: true
    }))
  )
    return null;
  return { initiating_authority: input.initiator, scope_origin_ids: origins };
}

/** New user-initiated work keeps the credential identity, never its secret.
 * Old persisted jobs without an initiator retain their existing execution path. */
export async function isProjectJobInitiatorAuthorized(
  db: Queryable,
  input: {
    project_id: string;
    origin_project_ids: string[];
    initiator: unknown;
    action?: ProjectJobAction;
    require_current_full_scope?: boolean;
  }
): Promise<boolean> {
  const parsed = ProjectJobInitiatorSchema.safeParse(input.initiator);
  const origins = z.array(z.uuid()).min(1).max(1000).safeParse(input.origin_project_ids);
  if (!parsed.success || !origins.success || !z.uuid().safeParse(input.project_id).success)
    return false;
  const initiator = parsed.data;
  const action = input.action ?? "write";
  let policy: z.infer<typeof MemberTokenPolicySchema> | undefined;
  let inherited = initiator.kind === "browser_session" || initiator.kind === "custom_oauth";
  let oauthProjectIds: string[] | null | undefined;
  if (initiator.kind === "custom_oauth") {
    const grant = await db.query<{ scopes: string[]; project_ids: string[] | null }>(
      `SELECT g.scopes, g.project_ids::text[] AS project_ids
      FROM custom_oauth_grants g
      JOIN custom_oauth_clients cl ON cl.id = g.client_id
      JOIN organization_members om
        ON om.organization_id = g.organization_id AND om.user_id = g.user_id
      JOIN organizations o ON o.id = g.organization_id
      WHERE g.id = $1::uuid
        AND g.user_id = $2::uuid
        AND g.organization_id = $3::uuid
        AND g.revoked_at IS NULL
        AND g.expires_at > now()
        AND cl.revoked_at IS NULL
        AND om.suspended_at IS NULL
        AND o.suspended_at IS NULL
      LIMIT 1`,
      [initiator.grant_id, initiator.user_id, initiator.organization_id]
    );
    const activeGrant = grant.rows[0];
    if (activeGrant === undefined) return false;
    if (action === "manage_settings") {
      if (
        !activeGrant.scopes.includes("debugbundle:reports:write") ||
        activeGrant.project_ids !== null
      ) {
        return false;
      }
    } else if (
      action === "write" &&
      !activeGrant.scopes.some((scope) => isCustomMcpWriteScope(scope))
    ) {
      return false;
    }
    oauthProjectIds = activeGrant.project_ids;
  }
  if (initiator.kind === "member_token") {
    const token = await db.query<{ scope_policy: unknown }>(
      `SELECT mt.scope_policy FROM member_tokens mt
      JOIN organization_members om ON om.organization_id=mt.organization_id AND om.user_id=mt.user_id
      JOIN organizations issuing_org ON issuing_org.id=mt.organization_id
      WHERE mt.id=$1::uuid AND mt.user_id=$2::uuid AND mt.revoked_at IS NULL
        AND (mt.expires_at IS NULL OR mt.expires_at>now())
        AND om.suspended_at IS NULL AND issuing_org.suspended_at IS NULL`,
      [initiator.token_id, initiator.user_id]
    );
    if (token.rows[0] === undefined) return false;
    const stored = token.rows[0].scope_policy;
    if (stored !== null) {
      const value = MemberTokenPolicySchema.safeParse(stored);
      if (!value.success) return false;
      policy = value.data;
      inherited = true;
    }
  }
  const result = await db.query<{
    canonical_project_id: string;
    organization_id: string;
    role: string | null;
    origins_valid: boolean;
  }>(
    `SELECT p.id::text AS canonical_project_id, p.organization_id,
    debugbundle_project_actor_role(p.id,$2::uuid,$3::boolean,$4::boolean) AS role,
    ($5::uuid[] <@ debugbundle_project_origins(p.id) AND (NOT $6::boolean OR debugbundle_project_origins(p.id) <@ $5::uuid[])) AS origins_valid
    FROM projects p JOIN organizations o ON o.id=p.organization_id
    WHERE p.id=debugbundle_canonical_project($1::uuid) AND o.suspended_at IS NULL`,
    [
      input.project_id,
      initiator.user_id,
      inherited,
      isSelfHostMode(),
      input.origin_project_ids,
      input.require_current_full_scope ?? false
    ]
  );
  const row = result.rows[0];
  if (row === undefined || !row.origins_valid) return false;
  if (initiator.kind === "custom_oauth") {
    if (row.organization_id !== initiator.organization_id) return false;
    if (
      oauthProjectIds !== undefined &&
      oauthProjectIds !== null &&
      !oauthProjectIds.includes(row.canonical_project_id)
    ) {
      return false;
    }
  }
  const role = ProjectRoleSchema.safeParse(row.role);
  return (
    role.success &&
    canPerformProjectAction(role.data, action) &&
    tokenAllowsProject(policy, {
      project_id: input.project_id,
      organization_id: row.organization_id,
      origin_project_ids: input.origin_project_ids,
      action
    })
  );
}
