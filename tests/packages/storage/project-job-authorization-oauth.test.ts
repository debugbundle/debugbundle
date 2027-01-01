import { describe, expect, it, vi } from "vitest";

import {
  ProjectJobInitiatorSchema,
  isProjectJobInitiatorAuthorized
} from "../../../packages/storage/src/project-job-authorization.js";
import type { Queryable } from "../../../packages/storage/src/types.js";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const ORG_ID = "22222222-2222-4222-8222-222222222222";
const GRANT_ID = "33333333-3333-4333-8333-333333333333";
const PROJECT_A = "44444444-4444-4444-8444-444444444444";
const PROJECT_B = "55555555-5555-4555-8555-555555555555";

function mockDb(options: {
  grantRow?: { scopes: string[]; project_ids: string[] | null };
  projectRow?: {
    canonical_project_id: string;
    organization_id: string;
    role: string | null;
    origins_valid: boolean;
  };
}): Queryable {
  return {
    query: vi.fn(async (sql: string) => {
      if (sql.includes("FROM custom_oauth_grants")) {
        return { rows: options.grantRow === undefined ? [] : [options.grantRow] };
      }
      if (sql.includes("FROM projects p")) {
        return { rows: options.projectRow === undefined ? [] : [options.projectRow] };
      }
      return { rows: [] };
    }) as Queryable["query"]
  };
}

describe("ProjectJobInitiator custom_oauth authorization", () => {
  const initiator = {
    version: 1 as const,
    kind: "custom_oauth" as const,
    user_id: USER_ID,
    grant_id: GRANT_ID,
    organization_id: ORG_ID
  };

  it("parses custom_oauth initiators and fails closed when revoked, read-only on write, or outside project subset", async () => {
    expect(ProjectJobInitiatorSchema.safeParse(initiator).success).toBe(true);

    // Revoked / missing grant fails closed
    await expect(
      isProjectJobInitiatorAuthorized(
        mockDb({
          projectRow: {
            canonical_project_id: PROJECT_A,
            organization_id: ORG_ID,
            role: "owner",
            origins_valid: true
          }
        }),
        { project_id: PROJECT_A, origin_project_ids: [PROJECT_A], initiator, action: "write" }
      )
    ).resolves.toBe(false);

    // Read-only grant cannot pass write or manage_settings checks
    await expect(
      isProjectJobInitiatorAuthorized(
        mockDb({
          grantRow: {
            scopes: ["debugbundle:projects:read", "debugbundle:incidents:read"],
            project_ids: null
          },
          projectRow: {
            canonical_project_id: PROJECT_A,
            organization_id: ORG_ID,
            role: "owner",
            origins_valid: true
          }
        }),
        { project_id: PROJECT_A, origin_project_ids: [PROJECT_A], initiator, action: "write" }
      )
    ).resolves.toBe(false);

    // Project outside grant's consented project subset fails closed
    await expect(
      isProjectJobInitiatorAuthorized(
        mockDb({
          grantRow: { scopes: ["debugbundle:incidents:write"], project_ids: [PROJECT_A] },
          projectRow: {
            canonical_project_id: PROJECT_B,
            organization_id: ORG_ID,
            role: "owner",
            origins_valid: true
          }
        }),
        { project_id: PROJECT_B, origin_project_ids: [PROJECT_B], initiator, action: "write" }
      )
    ).resolves.toBe(false);

    // Viewer role fails write even with write scope
    await expect(
      isProjectJobInitiatorAuthorized(
        mockDb({
          grantRow: { scopes: ["debugbundle:incidents:write"], project_ids: null },
          projectRow: {
            canonical_project_id: PROJECT_A,
            organization_id: ORG_ID,
            role: "viewer",
            origins_valid: true
          }
        }),
        { project_id: PROJECT_A, origin_project_ids: [PROJECT_A], initiator, action: "write" }
      )
    ).resolves.toBe(false);

    // Grant with only incidents:write (no reports:write) fails closed for manage_settings
    await expect(
      isProjectJobInitiatorAuthorized(
        mockDb({
          grantRow: { scopes: ["debugbundle:incidents:write"], project_ids: null },
          projectRow: {
            canonical_project_id: PROJECT_A,
            organization_id: ORG_ID,
            role: "owner",
            origins_valid: true
          }
        }),
        {
          project_id: PROJECT_A,
          origin_project_ids: [PROJECT_A],
          initiator,
          action: "manage_settings"
        }
      )
    ).resolves.toBe(false);

    // Project-scoped grant with reports:write fails closed for org-wide manage_settings
    await expect(
      isProjectJobInitiatorAuthorized(
        mockDb({
          grantRow: { scopes: ["debugbundle:reports:write"], project_ids: [PROJECT_A] },
          projectRow: {
            canonical_project_id: PROJECT_A,
            organization_id: ORG_ID,
            role: "owner",
            origins_valid: true
          }
        }),
        {
          project_id: PROJECT_A,
          origin_project_ids: [PROJECT_A],
          initiator,
          action: "manage_settings"
        }
      )
    ).resolves.toBe(false);

    // Active write grant + authorized project + member/admin/owner role succeeds
    await expect(
      isProjectJobInitiatorAuthorized(
        mockDb({
          grantRow: { scopes: ["debugbundle:reports:write"], project_ids: null },
          projectRow: {
            canonical_project_id: PROJECT_A,
            organization_id: ORG_ID,
            role: "admin",
            origins_valid: true
          }
        }),
        {
          project_id: PROJECT_A,
          origin_project_ids: [PROJECT_A],
          initiator,
          action: "manage_settings"
        }
      )
    ).resolves.toBe(true);
  });
});
