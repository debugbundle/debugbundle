import { getTierCapabilities, type TierName } from "../../shared-types/src/index.js";
import {
  organizationAdmissionCountSql,
  ORGANIZATION_PERSON_LIMIT
} from "./organization-person-cap.js";
import { projectActorRoleSql } from "./project-read-scope.js";
import { runInTransaction } from "./transaction.js";
import { mapProjectInviteRow } from "./metadata-project-shared.js";
import type { ProjectInviteRecord, Queryable } from "./types.js";

export interface ResendProjectInviteInput {
  project_id: string;
  user_id: string;
  invite_id: string;
  invite_token_hash: string;
  include_organization_grants?: boolean;
}

export type ResendProjectInviteResult =
  | { kind: "rotated"; invite: ProjectInviteRecord }
  | { kind: "cooldown"; retry_after_seconds: number }
  | {
      kind:
        | "not_found"
        | "forbidden"
        | "unverified"
        | "upgrade_required"
        | "collaborator_limit_reached"
        | "member_exists";
    };

export async function resendProjectInvite(
  db: Queryable,
  input: ResendProjectInviteInput
): Promise<ResendProjectInviteResult> {
  return runInTransaction(db, async (tx) => {
    // Follow the invitation acceptance lock order, so the old hash can be
    // consumed only before rotation has committed.
    const billing = await tx.query<{ id: string; plan: TierName }>(
      `SELECT o.id, o.plan FROM projects p JOIN organizations o ON o.id=p.organization_id
       WHERE p.id=$1::uuid AND o.suspended_at IS NULL FOR UPDATE OF o`,
      [input.project_id]
    );
    const organization = billing.rows[0];
    if (!organization) return { kind: "not_found" };
    await tx.query("SELECT debugbundle_begin_project_rule_write($1::uuid)", [input.project_id]);
    const actor = await tx.query<{ role: string | null; verified: boolean }>(
      `SELECT ${projectActorRoleSql("p.id", "$2::uuid", input)} AS role,
              (u.email_verified_at IS NOT NULL) AS verified
       FROM projects p JOIN users u ON u.id=$2::uuid
       WHERE p.id=$1::uuid AND p.organization_id=$3::uuid`,
      [input.project_id, input.user_id, organization.id]
    );
    const caller = actor.rows[0];
    if (caller?.role !== "owner" && caller?.role !== "admin") return { kind: "forbidden" };
    if (!caller.verified) return { kind: "unverified" };
    const capabilities = getTierCapabilities(organization.plan);
    if (!capabilities.member_invites || !capabilities.shared_dashboards)
      return { kind: "upgrade_required" };

    const pending = await tx.query<{ email: string; wait_seconds: number }>(
      `SELECT email, GREATEST(0, CEIL(EXTRACT(EPOCH FROM
          (COALESCE(last_resent_at,created_at) + interval '60 seconds' - statement_timestamp()))))::int AS wait_seconds
       FROM project_invites
       WHERE project_id=$1::uuid AND id=$2::uuid AND accepted_at IS NULL AND canceled_at IS NULL
         AND expires_at > statement_timestamp()
       FOR UPDATE`,
      [input.project_id, input.invite_id]
    );
    const invite = pending.rows[0];
    if (!invite) return { kind: "not_found" };
    if (invite.wait_seconds > 0)
      return { kind: "cooldown", retry_after_seconds: invite.wait_seconds };

    const eligible = await tx.query<{ existing_member: boolean }>(
      `SELECT EXISTS(SELECT 1 FROM projects p JOIN users u
        ON (u.id=p.owner_user_id OR EXISTS(SELECT 1 FROM project_members m
          WHERE m.project_id=p.id AND m.user_id=u.id))
        WHERE p.id=$1::uuid AND lower(u.email)=$2::text) AS existing_member`,
      [input.project_id, invite.email]
    );
    if (eligible.rows[0]?.existing_member) return { kind: "member_exists" };
    const admission = await tx.query<{ people: number }>(
      organizationAdmissionCountSql("$1::uuid", "$2::text"),
      [organization.id, invite.email]
    );
    if ((admission.rows[0]?.people ?? ORGANIZATION_PERSON_LIMIT + 1) > ORGANIZATION_PERSON_LIMIT)
      return { kind: "collaborator_limit_reached" };

    const updated = await tx.query<ProjectInviteRecord & Record<string, unknown>>(
      `UPDATE project_invites SET
         invite_token_hash=$3, last_resent_at=statement_timestamp(),
         expires_at=statement_timestamp()+interval '7 days'
       WHERE project_id=$1::uuid AND id=$2::uuid AND expires_at > statement_timestamp()
       RETURNING id AS invite_id,project_id,email,role,invited_by_user_id,
         accepted_at::text,canceled_at::text,expires_at::text,created_at::text`,
      [input.project_id, input.invite_id, input.invite_token_hash]
    );
    return updated.rows[0]
      ? { kind: "rotated", invite: mapProjectInviteRow(updated.rows[0]) }
      : { kind: "not_found" };
  });
}
