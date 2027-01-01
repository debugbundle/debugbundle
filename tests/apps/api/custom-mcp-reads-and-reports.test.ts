import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";

import type { ApiDependencies } from "../../../apps/api/src/api-types.js";
import {
  auditActorTypeFor,
  auditCustomMcpAction,
  buildCustomJobInitiator,
  buildUrlHostMetadata,
  isPlainObject,
  isProjectConsolidated,
  optBool,
  optNum,
  optStr,
  requireCustomJobInitiator,
  requireCustomProjectAccess,
  str,
  type CustomMcpOperationsDeps
} from "../../../apps/api/src/custom-mcp-ops-context.js";
import { createCustomMcpInsightReadOperations } from "../../../apps/api/src/custom-mcp-read-insights.js";
import { createCustomMcpReadOperations } from "../../../apps/api/src/custom-mcp-read-operations.js";
import { createCustomMcpReportWriteOperations } from "../../../apps/api/src/custom-mcp-write-reports.js";
import {
  CustomMcpToolError,
  type OpenAiMcpPrincipal
} from "../../../packages/mcp-core/src/index.js";
import { SmartReportError } from "../../../packages/smart-reports/src/report-errors.js";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const ORG_ID = "22222222-2222-4222-8222-222222222222";
const PROJECT_A = "33333333-3333-4333-8333-333333333333";
const PROJECT_B = "44444444-4444-4444-8444-444444444444";
const INCIDENT_A = "55555555-5555-4555-8555-555555555551";
const FINDING_A = "66666666-6666-4666-8666-666666666661";
const WEBHOOK_A = "77777777-7777-4777-8777-777777777771";
const GROUP_A = "88888888-8888-4888-8888-888888888881";
const REPORT_DEF_A = "99999999-9999-4999-8999-999999999991";
const REPORT_RUN_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const REQ_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const GRANT_ID = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const TOKEN_ID = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";

function makePrincipal(overrides?: Partial<OpenAiMcpPrincipal>): OpenAiMcpPrincipal {
  return {
    authKind: "custom_oauth",
    grantId: GRANT_ID,
    userId: USER_ID,
    organizationId: ORG_ID,
    scopes: [],
    allowedProjectIds: null,
    ...overrides
  };
}

function makeMemberPrincipal(): OpenAiMcpPrincipal {
  return {
    authKind: "member_token",
    grantId: TOKEN_ID,
    userId: USER_ID,
    organizationId: ORG_ID,
    scopes: [],
    allowedProjectIds: null
  };
}

function makeAccess(overrides?: Record<string, unknown>) {
  return {
    project_id: PROJECT_A,
    canonical_project_id: PROJECT_A,
    project_name: "Checkout API",
    organization_id: ORG_ID,
    organization_plan: "business" as const,
    owner_user_id: USER_ID,
    owner_email: "owner@example.com",
    effective_role: "owner" as const,
    relationship: "owned" as const,
    sharing_state: "private" as const,
    shared_access_suspended: false,
    origin_project_ids: [PROJECT_A],
    ...overrides
  };
}

function createDeps(overrides?: {
  access?: ReturnType<typeof makeAccess> | null;
  deps?: Record<string, unknown>;
  requestContext?: Partial<CustomMcpOperationsDeps["requestContext"]>;
}): { deps: CustomMcpOperationsDeps; auditRecords: Array<Record<string, unknown>> } {
  const auditRecords: Array<Record<string, unknown>> = [];
  const accessRecord = overrides?.access === undefined ? makeAccess() : overrides.access;

  const baseDependencies = {
    projectManagement: {
      resolveProjectAccessForUser: vi.fn(async () => accessRecord)
    },
    auditLogging: {
      createAuditLog: vi.fn(async (entry: Record<string, unknown>) => {
        auditRecords.push(entry);
      })
    },
    incidentRetrieval: {
      getIncidentForOrganization: vi.fn(async ({ incident_id }: { incident_id: string }) =>
        incident_id === INCIDENT_A
          ? {
              incident_id: INCIDENT_A,
              project_id: PROJECT_A,
              organization_id: ORG_ID
            }
          : null
      ),
      listIncidentLogsForOrganization: vi.fn(async () => [
        {
          event_id: "evt_1",
          occurred_at: "2026-12-30T10:00:00.000Z",
          level: "error",
          message: "timeout"
        }
      ]),
      readTrends: vi.fn(async () => ({ buckets: [{ date: "2026-12-30", count: 3 }] }))
    },
    security: {
      summary: vi.fn(async () => ({ open: 1, resolved: 0 })),
      findings: vi.fn(async (_projectId: string, opts: Record<string, unknown>) => {
        const readCoverage = opts["readCoverage"] as (() => Promise<unknown>) | undefined;
        if (readCoverage) {
          await readCoverage();
        }
        if (opts["id"] === "missing") {
          return { findings: [], total_count: 0, more: false };
        }
        return {
          findings: [{ id: FINDING_A, status: "open", category: "auth.sign_in_failed" }],
          total_count: 1,
          more: false
        };
      }),
      sources: vi.fn(async () => [{ source: "framework", active: true }])
    },
    capturePolicyManagement: {
      getCapturePolicyForProject: vi.fn(async () => ({
        project_id: PROJECT_A,
        preset: "balanced",
        capture_logs: true,
        capture_request_events: "all",
        capture_breadcrumbs: true,
        capture_probe_events: true,
        immediate_client_error_statuses: [404],
        immediate_client_error_path_rules: [
          { status_code: 404, path_pattern: "/api/checkout", methods: ["POST"] }
        ],
        noise_shield: null
      })),
      listRequestRouteEvidence: vi.fn(async () => [
        { method: "POST", route: "/api/checkout", count_404: 5 }
      ])
    },
    captureRuleManagement: {
      listActiveCaptureRulesForProject: vi.fn(async () => [{ id: "rule_1" }]),
      listCaptureRulesForProject: vi.fn(async () => [{ id: "rule_1", enabled: true }])
    },
    noiseShieldStore: {
      getNoiseShieldStats: vi.fn(async () => ({ suppressed: 4, window_days: 7 }))
    },
    alertManagement: {
      listAlertsForOrganization: vi.fn(async () => [{ id: "alert_1", channel: "email" }])
    },
    slackManagement: {
      listSlackDestinationsForProjectInOrganization: vi.fn(async () => [
        {
          slack_destination_id: "slack_1",
          slack_team_id: "T1",
          slack_team_name: "Acme",
          slack_channel_id: "C1",
          slack_channel_name: "#ops",
          created_at: "2026-12-01T00:00:00.000Z",
          secret_token: "must-not-leak"
        }
      ])
    },
    readAlertCoverage: vi.fn(async () => ({ covered: true, matching_rules: 1 })),
    alertGroupInspection: {
      getGroupForOrganization: vi.fn(async ({ group_id }: { group_id: string }) =>
        group_id === GROUP_A
          ? {
              group: { id: GROUP_A, kind: "direct" },
              members: [{ incident_id: INCIDENT_A }],
              next_cursor: { created_at: "2026-12-30T10:00:00.000Z", id: GROUP_A }
            }
          : null
      ),
      listGroupsForOrganization: vi.fn(async () => ({
        groups: [{ id: GROUP_A, kind: "direct" }],
        next_cursor: null
      }))
    },
    webhookManagement: {
      getWebhookForOrganization: vi.fn(async ({ webhook_id }: { webhook_id: string }) =>
        webhook_id === WEBHOOK_A
          ? { webhook_id: WEBHOOK_A, target_url: "https://hooks.example.com/wh" }
          : null
      ),
      listWebhooksForOrganization: vi.fn(async () => [
        { webhook_id: WEBHOOK_A, target_url: "https://hooks.example.com/wh" }
      ])
    },
    webhookDelivery: {
      listDeliveriesForWebhookInOrganization: vi.fn(async () => ({
        deliveries: [{ delivery_id: "del_1", status: "delivered" }]
      }))
    },
    githubManagement: {
      getInstallationForOrganization: vi.fn(async () => ({ installation_id: 42 })),
      getProjectRepoForOrganization: vi.fn(async () => ({ repo: "acme/checkout" })),
      listProjectRulesForOrganization: vi.fn(async () => [{ id: "gh_rule_1" }]),
      listProjectDeliveriesForOrganization: vi.fn(async () => [{ id: "gh_del_1" }])
    },
    probeManagement: {
      listActiveProbesForProjectInOrganization: vi.fn(async () => ({
        activations: [{ id: "probe_1", label: "checkout.tax" }]
      }))
    },
    publicStatusBaseUrl: "https://status.debugbundle.com",
    publicStatusPages: {
      getSettings: vi.fn(async () => ({
        public_id: "0123456789abcdef01234567",
        settings: {
          title: "Checkout Status",
          enabled: true,
          projects: [{ project_id: PROJECT_A, check_ids: ["chk_1"] }]
        }
      })),
      preview: vi.fn(async () => ({ overall_status: "operational" })),
      listOptions: vi.fn(async () => ({ projects: [{ project_id: PROJECT_A }] }))
    },
    improvementSettingsManagement: {
      getImprovementSettingsForProject: vi.fn(async () => ({
        automated_improvement_bundles_enabled: true,
        improvement_bundle_sensitivity: "high_confidence" as const
      }))
    },
    improvementReviewsEnabled: true,
    improvementReviews: {
      store: {
        get: vi.fn(async () => ({ id: "rev_1", status: "ready" })),
        bundle: vi.fn(async () => ({ summary: "ok" })),
        plan: vi.fn(async () => ({ actions: [] })),
        list: vi.fn(async () => ({ items: [{ id: "rev_1" }], next_cursor: null }))
      },
      settings: {
        get: vi.fn(async () => ({ version: 1, enabled: true })),
        replace: vi.fn(async () => ({ version: 2, enabled: true }))
      },
      allowance: vi.fn(async () => ({ remaining: 10 }))
    },
    analyticsSettingsManagement: {
      getAnalyticsSettingsForProject: vi.fn(async () => ({ enabled: true }))
    },
    analyticsSavedFunnels: {
      listSavedFunnelsForProject: vi.fn(async () => [{ id: "fun_1", name: "Checkout" }])
    },
    analyticsOpportunities: {
      getAnalyticsOpportunityForProject: vi.fn(
        async ({ opportunity_id }: { opportunity_id: string }) =>
          opportunity_id === "opp_1" ? { id: "opp_1", status: "open" } : null
      ),
      listAnalyticsOpportunitiesForProject: vi.fn(async () => ({
        opportunities: [{ id: "opp_1", status: "open" }],
        next_cursor: null
      }))
    },
    analyticsBundles: {
      getAnalyticsBundleGenerationForProject: vi.fn(
        async ({ generation_id }: { generation_id: string }) =>
          generation_id === "gen_1"
            ? {
                id: "gen_1",
                project_id: PROJECT_A,
                organization_id: ORG_ID,
                status: "completed",
                object_key: "analytics/gen_1.json.gz",
                window: "7d",
                period_starts_at: "2026-12-23T00:00:00.000Z",
                period_ends_at: "2026-12-30T00:00:00.000Z",
                created_at: "2026-12-30T00:00:00.000Z",
                completed_at: "2026-12-30T00:01:00.000Z",
                failed_at: null,
                failure_reason: null,
                route_filter: null,
                environment: null,
                artifact_bytes: 128,
                schema_version: "2026-03-01",
                summary: { total_sessions: 10 }
              }
            : null
      ),
      listAnalyticsBundleGenerationsForProject: vi.fn(async () => ({
        bundles: [
          {
            id: "gen_1",
            project_id: PROJECT_A,
            organization_id: ORG_ID,
            status: "completed",
            object_key: "analytics/gen_1.json.gz",
            window: "7d",
            period_starts_at: "2026-12-23T00:00:00.000Z",
            period_ends_at: "2026-12-30T00:00:00.000Z",
            created_at: "2026-12-30T00:00:00.000Z",
            completed_at: "2026-12-30T00:01:00.000Z",
            failed_at: null,
            failure_reason: null,
            route_filter: null,
            environment: null,
            artifact_bytes: 128,
            schema_version: "2026-03-01",
            summary: { total_sessions: 10 }
          }
        ],
        next_cursor: null
      }))
    },
    objectStoreReader: {
      getObject: vi.fn(async () => gzipSync(Buffer.from(JSON.stringify({ sessions: 10 }))))
    },
    reportGenerationEnabled: true,
    reportDefinitions: {
      get: vi.fn(async ({ id }: { id: string }) =>
        id === REPORT_DEF_A ? { id: REPORT_DEF_A, name: "Weekly Ops", version: 1 } : null
      ),
      list: vi.fn(async () => [{ id: REPORT_DEF_A, name: "Weekly Ops", version: 1 }]),
      create: vi.fn(async () => ({ id: REPORT_DEF_A, name: "Weekly Ops", version: 1 })),
      replace: vi.fn(async () => ({ id: REPORT_DEF_A, name: "Weekly Ops v2", version: 2 })),
      remove: vi.fn(async ({ id }: { id: string }) => id === REPORT_DEF_A)
    },
    reportAllowance: {
      read: vi.fn(async () => ({ remaining: 5 }))
    },
    reportRuns: {
      admission: {
        admit: vi.fn(async (cmd: Record<string, unknown>) => ({
          id: REPORT_RUN_A,
          kind: cmd["kind"],
          status: "queued"
        }))
      },
      management: {
        cancel: vi.fn(async () => ({ id: REPORT_RUN_A, status: "cancelled" })),
        remove: vi.fn(async () => undefined)
      }
    },
    ...(overrides?.deps ?? {})
  } as unknown as ApiDependencies;

  return {
    auditRecords,
    deps: {
      dependencies: baseDependencies,
      dashboardBaseUrl: "https://app.debugbundle.com",
      requestContext: {
        ipAddress: "127.0.0.1",
        memberEmail: "owner@example.com",
        ...(overrides?.requestContext ?? {})
      }
    }
  };
}

describe("custom-mcp-ops-context helpers and access guards", () => {
  it("parses primitive inputs, job initiators, audit records, and URL host metadata", async () => {
    expect(str({ a: "ok" }, "a")).toBe("ok");
    expect(() => str({ a: "" }, "a")).toThrow(CustomMcpToolError);
    expect(optStr({ a: "x", b: 1 }, "a")).toBe("x");
    expect(optStr({ a: "x", b: 1 }, "b")).toBeUndefined();
    expect(optNum({ n: 42, bad: Number.NaN }, "n")).toBe(42);
    expect(optNum({ n: 42, bad: Number.NaN }, "bad")).toBeUndefined();
    expect(optBool({ flag: true, other: "yes" }, "flag")).toBe(true);
    expect(optBool({ flag: true, other: "yes" }, "other")).toBeUndefined();
    expect(isPlainObject({ k: 1 })).toBe(true);
    expect(isPlainObject([1, 2])).toBe(false);
    expect(isPlainObject(null)).toBe(false);
    expect(isProjectConsolidated(makeAccess({ canonical_project_id: PROJECT_B }), PROJECT_A)).toBe(
      true
    );

    const { deps, auditRecords } = createDeps({ requestContext: { memberTokenId: TOKEN_ID } });
    const oauthPrincipal = makePrincipal();
    const memberPrincipal = makeMemberPrincipal();
    const noIdMember = makeMemberPrincipal();

    expect(buildCustomJobInitiator(deps, oauthPrincipal)).toMatchObject({
      kind: "custom_oauth",
      grant_id: GRANT_ID
    });
    expect(buildCustomJobInitiator(deps, memberPrincipal)).toMatchObject({
      kind: "member_token",
      token_id: TOKEN_ID
    });
    const noTokenDeps = createDeps();
    expect(buildCustomJobInitiator(noTokenDeps.deps, noIdMember)).toBeUndefined();
    expect(() => requireCustomJobInitiator(noTokenDeps.deps, noIdMember)).toThrow(
      CustomMcpToolError
    );

    expect(auditActorTypeFor(oauthPrincipal)).toBe("custom_oauth");
    expect(auditActorTypeFor(memberPrincipal)).toBe("member_token");

    await auditCustomMcpAction(deps, oauthPrincipal, {
      organizationId: ORG_ID,
      action: "test.action",
      targetType: "project",
      targetId: PROJECT_A,
      status: "success",
      tool: "manage_project",
      metadata: { extra: 1 }
    });
    expect(auditRecords).toHaveLength(1);
    expect(auditRecords[0]?.["action"]).toBe("test.action");

    expect(buildUrlHostMetadata("https://hooks.example.com/a/b?secret=1")).toEqual({
      url_host: "hooks.example.com",
      url_path: "/a/b"
    });
    expect(buildUrlHostMetadata("not a url")).toEqual({});
  });

  it("enforces project scoping, token policy, canonical project, and consolidated write guards", async () => {
    const principal = makePrincipal({ allowedProjectIds: [PROJECT_B] });
    const { deps } = createDeps();
    await expect(requireCustomProjectAccess(deps, principal, PROJECT_A, "read")).rejects.toThrow(
      CustomMcpToolError
    );

    const unavailable = createDeps({ deps: { projectManagement: undefined } });
    await expect(
      requireCustomProjectAccess(unavailable.deps, makePrincipal(), PROJECT_A, "read")
    ).rejects.toThrow("Project access service unavailable.");

    const suspended = createDeps({ access: makeAccess({ shared_access_suspended: true }) });
    await expect(
      requireCustomProjectAccess(suspended.deps, makePrincipal(), PROJECT_A, "read")
    ).rejects.toThrow(CustomMcpToolError);

    const policyBlocked = createDeps({
      requestContext: {
        memberTokenPolicy: {
          version: 2,
          scope: "project_only",
          project_ids: [PROJECT_B],
          permissions: ["read"]
        } as never
      }
    });
    await expect(
      requireCustomProjectAccess(policyBlocked.deps, makePrincipal(), PROJECT_A, "read")
    ).rejects.toThrow(CustomMcpToolError);
    await expect(
      requireCustomProjectAccess(policyBlocked.deps, makePrincipal(), PROJECT_A, "write")
    ).rejects.toThrow(CustomMcpToolError);

    const viewer = createDeps({ access: makeAccess({ effective_role: "viewer" }) });
    await expect(
      requireCustomProjectAccess(viewer.deps, makePrincipal(), PROJECT_A, "write")
    ).rejects.toThrow(CustomMcpToolError);

    const consolidated = createDeps({
      access: makeAccess({ canonical_project_id: PROJECT_B, origin_project_ids: [PROJECT_B] })
    });
    await expect(
      requireCustomProjectAccess(consolidated.deps, makePrincipal(), PROJECT_A, "read", {
        requireCanonicalProject: true
      })
    ).rejects.toThrow(CustomMcpToolError);
    await expect(
      requireCustomProjectAccess(consolidated.deps, makePrincipal(), PROJECT_A, "write")
    ).rejects.toThrow(CustomMcpToolError);
  });
});

describe("custom-mcp-read-operations full coverage", () => {
  it("executes all 11 operational read tools and handles error/edge cases cleanly", async () => {
    const principal = makePrincipal();
    const { deps } = createDeps();
    const ops = createCustomMcpReadOperations(deps);

    // 1. list_incident_logs
    const logsResult = await ops.list_incident_logs({
      principal,
      input: { incidentId: INCIDENT_A, level: "error", limit: 1 }
    });
    expect(logsResult["incident_id"]).toBe(INCIDENT_A);
    expect(logsResult["next_cursor"]).toBe("2026-12-30T10:00:00.000Z|evt_1");
    await expect(
      ops.list_incident_logs({ principal, input: { incidentId: INCIDENT_A, cursor: "bad" } })
    ).rejects.toThrow(CustomMcpToolError);
    await expect(
      ops.list_incident_logs({ principal, input: { incidentId: "missing" } })
    ).rejects.toThrow(CustomMcpToolError);

    // 2. get_incident_trends
    const trends = await ops.get_incident_trends({
      principal: makePrincipal({ allowedProjectIds: [PROJECT_A] }),
      input: { projectId: PROJECT_A, timezone: "Europe/Berlin" }
    });
    expect(trends["trends"]).toBeDefined();
    await expect(
      ops.get_incident_trends({ principal, input: { timezone: "Not/A_Zone" } })
    ).rejects.toThrow("Invalid IANA timezone.");

    // 3 & 4. list_security_findings + get_security_finding
    const secList = await ops.list_security_findings({
      principal,
      input: { projectId: PROJECT_A, status: "open", limit: 10, offset: 0 }
    });
    expect(secList["total_count"]).toBe(1);
    expect(secList["request_coverage"]).toBeDefined();

    const secOne = await ops.get_security_finding({
      principal,
      input: { projectId: PROJECT_A, findingId: FINDING_A }
    });
    expect((secOne["finding"] as Record<string, unknown>)["id"]).toBe(FINDING_A);
    await expect(
      ops.get_security_finding({ principal, input: { projectId: PROJECT_A, findingId: "missing" } })
    ).rejects.toThrow(CustomMcpToolError);

    // 5. get_capture_settings (with 404 suggestions in all_requests + limited mode + fallback null policy)
    const cap = await ops.get_capture_settings({
      principal,
      input: { projectId: PROJECT_A, include404Suggestions: true }
    });
    expect(cap["access_mode"]).toBe("manage");
    expect(cap["route_404_suggestions"]).toMatchObject({ coverage: "all_requests" });

    const capLimited = createDeps({
      access: makeAccess({ effective_role: "viewer" }),
      deps: {
        capturePolicyManagement: {
          getCapturePolicyForProject: vi.fn(async () => null),
          listRequestRouteEvidence: vi.fn(async () => [])
        }
      }
    });
    const limitedRes = await createCustomMcpReadOperations(capLimited.deps).get_capture_settings({
      principal,
      input: { projectId: PROJECT_A, include404Suggestions: true }
    });
    expect(limitedRes["access_mode"]).toBe("preview");
    expect(limitedRes["route_404_suggestions"]).toMatchObject({ coverage: "limited" });

    // 6. list_alerts (with slack destination redaction + coverage)
    const alerts = await ops.list_alerts({
      principal,
      input: {
        projectId: PROJECT_A,
        coverageService: "checkout",
        coverageEnvironment: "production",
        coverageSeverity: "critical"
      }
    });
    expect((alerts["slack_destinations"] as Array<Record<string, unknown>>)[0]).not.toHaveProperty(
      "secret_token"
    );
    expect(alerts["coverage"]).toEqual({ covered: true, matching_rules: 1 });

    // 7. list_alert_groups (list + single + cursor decode/encode + errors)
    const groupsList = await ops.list_alert_groups({
      principal,
      input: { projectId: PROJECT_A }
    });
    expect(groupsList["groups"]).toHaveLength(1);
    const validCursor = Buffer.from(
      JSON.stringify({ created_at: "2026-12-30T10:00:00.000Z", id: GROUP_A })
    ).toString("base64url");
    const groupDetail = await ops.list_alert_groups({
      principal,
      input: { projectId: PROJECT_A, groupId: GROUP_A, kind: "direct", cursor: validCursor }
    });
    expect(groupDetail["next_cursor"]).toBeTypeOf("string");
    await expect(
      ops.list_alert_groups({ principal, input: { projectId: PROJECT_A, groupId: GROUP_A } })
    ).rejects.toThrow(CustomMcpToolError);
    await expect(
      ops.list_alert_groups({
        principal,
        input: { projectId: PROJECT_A, groupId: "missing", kind: "direct" }
      })
    ).rejects.toThrow(CustomMcpToolError);
    await expect(
      ops.list_alert_groups({ principal, input: { projectId: PROJECT_A, cursor: "not-json" } })
    ).rejects.toThrow(CustomMcpToolError);

    // 8. list_webhooks (list + single + not found)
    const hooks = await ops.list_webhooks({
      principal,
      input: { projectId: PROJECT_A }
    });
    expect(hooks["webhooks"]).toHaveLength(1);
    const hookDetail = await ops.list_webhooks({
      principal,
      input: { projectId: PROJECT_A, webhookId: WEBHOOK_A }
    });
    expect(hookDetail["deliveries"]).toEqual([{ delivery_id: "del_1", status: "delivered" }]);
    await expect(
      ops.list_webhooks({ principal, input: { projectId: PROJECT_A, webhookId: "missing" } })
    ).rejects.toThrow(CustomMcpToolError);

    // 9. get_github_automation
    const gh = await ops.get_github_automation({
      principal,
      input: { projectId: PROJECT_A, deliveryStatus: "delivered" }
    });
    expect(gh["repo"]).toEqual({ repo: "acme/checkout" });

    // 10. list_probes
    const probes = await ops.list_probes({
      principal,
      input: { projectId: PROJECT_A }
    });
    expect(probes["activations"]).toHaveLength(1);

    // 11. get_public_status_page (owner manage + preview/options, and non-owner preview)
    const statusOwner = await ops.get_public_status_page({
      principal,
      input: { projectId: PROJECT_A, includePreview: true, includeOptions: true }
    });
    expect(statusOwner["access_mode"]).toBe("manage");
    expect(statusOwner["public_url"]).toBe(
      "https://status.debugbundle.com/0123456789abcdef01234567"
    );
    expect(statusOwner["preview"]).toEqual({ overall_status: "operational" });
    expect(statusOwner["options"]).toEqual({ projects: [{ project_id: PROJECT_A }] });

    const nonOwner = createDeps({ access: makeAccess({ effective_role: "admin" }) });
    const statusPreview = await createCustomMcpReadOperations(nonOwner.deps).get_public_status_page(
      {
        principal,
        input: { projectId: PROJECT_A, includePreview: true, includeOptions: true }
      }
    );
    expect(statusPreview["access_mode"]).toBe("preview");
    expect(statusPreview["preview"]).toBeUndefined();

    // Unavailable services fail closed
    const missingServices = createDeps({
      deps: {
        incidentRetrieval: { readTrends: undefined },
        security: undefined,
        alertGroupInspection: undefined,
        webhookManagement: undefined,
        githubManagement: undefined,
        publicStatusPages: undefined
      }
    });
    const missingOps = createCustomMcpReadOperations(missingServices.deps);
    await expect(missingOps.get_incident_trends({ principal, input: {} })).rejects.toThrow(
      CustomMcpToolError
    );
    await expect(
      missingOps.list_security_findings({ principal, input: { projectId: PROJECT_A } })
    ).rejects.toThrow(CustomMcpToolError);
    await expect(
      missingOps.get_security_finding({
        principal,
        input: { projectId: PROJECT_A, findingId: FINDING_A }
      })
    ).rejects.toThrow(CustomMcpToolError);
    expect(
      await missingOps.list_alert_groups({ principal, input: { projectId: PROJECT_A } })
    ).toEqual({ project_id: PROJECT_A, groups: [], next_cursor: null });
    expect(await missingOps.list_webhooks({ principal, input: { projectId: PROJECT_A } })).toEqual({
      project_id: PROJECT_A,
      webhooks: []
    });
    await expect(
      missingOps.get_github_automation({ principal, input: { projectId: PROJECT_A } })
    ).rejects.toThrow(CustomMcpToolError);
    await expect(
      missingOps.get_public_status_page({ principal, input: { projectId: PROJECT_A } })
    ).rejects.toThrow(CustomMcpToolError);
  });
});

describe("custom-mcp-read-insights full coverage", () => {
  it("handles improvement reviews, analytics insights, and report definitions", async () => {
    const principal = makePrincipal();
    const { deps } = createDeps();
    const ops = createCustomMcpInsightReadOperations(deps);

    // 1. list_improvement_reviews: project mode, org list, single review with plan, project-scoped rejection, SmartReportError
    const projImp = await ops.list_improvement_reviews({
      principal,
      input: { projectId: PROJECT_A }
    });
    expect(projImp["access_mode"]).toBe("manage");

    const orgList = await ops.list_improvement_reviews({
      principal,
      input: { limit: 10, cursor: "cur_1" }
    });
    expect(orgList["reviews"]).toHaveLength(1);

    const singleRev = await ops.list_improvement_reviews({
      principal,
      input: { reviewId: "rev_1", includePlan: true }
    });
    expect(singleRev["plan"]).toEqual({ actions: [] });

    await expect(
      ops.list_improvement_reviews({
        principal: makePrincipal({ allowedProjectIds: [PROJECT_A] }),
        input: {}
      })
    ).rejects.toThrow(CustomMcpToolError);

    // 2. list_analytics_insights: overview, opportunities, bundles, single opp, single generation + gzip decode, invalid status
    const overview = await ops.list_analytics_insights({
      principal,
      input: { projectId: PROJECT_A, view: "overview", status: "open" }
    });
    expect(overview["analytics_available"]).toBe(true);
    expect(overview["opportunities"]).toHaveLength(1);
    expect(overview["bundles"]).toHaveLength(1);

    const singleOpp = await ops.list_analytics_insights({
      principal,
      input: { projectId: PROJECT_A, opportunityId: "opp_1" }
    });
    expect(singleOpp["opportunity"]).toEqual({ id: "opp_1", status: "open" });

    await expect(
      ops.list_analytics_insights({
        principal,
        input: { projectId: PROJECT_A, opportunityId: "missing" }
      })
    ).rejects.toThrow("Analytics opportunity not found.");

    const singleGen = await ops.list_analytics_insights({
      principal,
      input: { projectId: PROJECT_A, generationId: "gen_1" }
    });
    expect(singleGen["bundle"]).toEqual({ sessions: 10 });

    await expect(
      ops.list_analytics_insights({
        principal,
        input: { projectId: PROJECT_A, generationId: "missing" }
      })
    ).rejects.toThrow("Analytics bundle not found.");

    await expect(
      ops.list_analytics_insights({
        principal,
        input: { projectId: PROJECT_A, view: "opportunities", status: "bogus" }
      })
    ).rejects.toThrow("Unsupported status filter.");

    // 3. list_report_definitions: list, single with allowance, not found, SmartReportError mapping
    const defs = await ops.list_report_definitions({ principal, input: {} });
    expect(defs["definitions"]).toHaveLength(1);

    const defOne = await ops.list_report_definitions({
      principal,
      input: { definitionId: REPORT_DEF_A }
    });
    expect(defOne["allowance"]).toEqual({ remaining: 5 });

    await expect(
      ops.list_report_definitions({ principal, input: { definitionId: "missing" } })
    ).rejects.toThrow("Report definition not found.");

    const errDeps = createDeps({
      deps: {
        reportDefinitions: {
          list: vi.fn(async () => {
            throw new SmartReportError("upgrade_required");
          })
        },
        improvementReviews: undefined,
        analyticsOpportunities: undefined,
        analyticsBundles: undefined
      }
    });
    const errOps = createCustomMcpInsightReadOperations(errDeps.deps);
    await expect(errOps.list_report_definitions({ principal, input: {} })).rejects.toThrow(
      CustomMcpToolError
    );
    await expect(errOps.list_improvement_reviews({ principal, input: {} })).rejects.toThrow(
      CustomMcpToolError
    );
    await expect(
      errOps.list_analytics_insights({
        principal,
        input: { projectId: PROJECT_A, opportunityId: "opp_1" }
      })
    ).rejects.toThrow(CustomMcpToolError);
    await expect(
      errOps.list_analytics_insights({
        principal,
        input: { projectId: PROJECT_A, generationId: "gen_1" }
      })
    ).rejects.toThrow(CustomMcpToolError);
  });
});

describe("custom-mcp-write-reports full coverage", () => {
  it("executes all 7 manage_reports actions, audit logs, and error/feature-flag guards", async () => {
    const principal = makePrincipal();
    const { deps, auditRecords } = createDeps();
    const { manage_reports } = createCustomMcpReportWriteOperations(deps);

    const period = {
      kind: "weekly",
      starts_at: "2026-12-21T00:00:00.000Z",
      ends_at: "2026-12-28T00:00:00.000Z",
      duration_days: 7
    };

    // 1. generate_run (manual + regeneration)
    const run1 = await manage_reports({
      principal,
      input: {
        action: "generate_run",
        payload: {
          request_id: REQ_ID,
          definition_id: REPORT_DEF_A,
          expected_version: 1,
          period
        }
      }
    });
    expect(run1["run"]).toMatchObject({ id: REPORT_RUN_A, kind: "manual" });

    const run2 = await manage_reports({
      principal,
      input: {
        action: "generate_run",
        payload: {
          request_id: REQ_ID,
          definition_id: REPORT_DEF_A,
          expected_version: 1,
          period,
          regenerate_from_run_id: REPORT_RUN_A
        }
      }
    });
    expect(run2["run"]).toMatchObject({ kind: "regeneration" });

    // 2. cancel_run & 3. delete_run
    expect(
      await manage_reports({
        principal,
        input: { action: "cancel_run", runId: REPORT_RUN_A }
      })
    ).toEqual({ run: { id: REPORT_RUN_A, status: "cancelled" } });

    expect(
      await manage_reports({
        principal,
        input: { action: "delete_run", runId: REPORT_RUN_A }
      })
    ).toEqual({ deleted: true, run_id: REPORT_RUN_A });

    // 4. create_definition (wrapped definition + flat payload invalid check)
    const created = await manage_reports({
      principal,
      input: {
        action: "create_definition",
        payload: {
          request_id: REQ_ID,
          definition: {
            name: "Weekly Ops",
            cadence: "weekly",
            project_ids: [PROJECT_A],
            privacy_mode: "restricted",
            source_collection_consent: false,
            schedule: null,
            enabled: false
          }
        }
      }
    });
    expect(created["definition"]).toMatchObject({ id: REPORT_DEF_A });

    // 5. update_definition
    const updated = await manage_reports({
      principal,
      input: {
        action: "update_definition",
        definitionId: REPORT_DEF_A,
        payload: {
          expected_version: 1,
          name: "Weekly Ops v2",
          cadence: "weekly",
          project_ids: [PROJECT_A],
          privacy_mode: "restricted",
          source_collection_consent: false,
          schedule: null,
          enabled: false
        }
      }
    });
    expect(updated["definition"]).toMatchObject({ version: 2 });

    // 6. delete_definition (missing expectedVersion + not found + success)
    await expect(
      manage_reports({
        principal,
        input: { action: "delete_definition", definitionId: REPORT_DEF_A }
      })
    ).rejects.toThrow("expectedVersion is required");
    await expect(
      manage_reports({
        principal,
        input: { action: "delete_definition", definitionId: "missing", expectedVersion: 1 }
      })
    ).rejects.toThrow(CustomMcpToolError);
    expect(
      await manage_reports({
        principal,
        input: { action: "delete_definition", definitionId: REPORT_DEF_A, expectedVersion: 2 }
      })
    ).toEqual({ deleted: true, definition_id: REPORT_DEF_A });

    // 7. update_improvement_review_settings
    const reviewSettings = await manage_reports({
      principal,
      input: {
        action: "update_improvement_review_settings",
        payload: {
          expected_version: 1,
          enabled: true,
          project_ids: [PROJECT_A],
          privacy_mode: "restricted",
          source_consent: true
        }
      }
    });
    expect(reviewSettings["settings"]).toEqual({ version: 2, enabled: true });

    expect(auditRecords).toHaveLength(8);

    // Unsupported action & disabled feature flags & SmartReportError mapping
    await expect(manage_reports({ principal, input: { action: "unknown" } })).rejects.toThrow(
      CustomMcpToolError
    );

    const disabled = createDeps({
      deps: {
        reportGenerationEnabled: false,
        improvementReviewsEnabled: false,
        reportRuns: {
          admission: { admit: vi.fn() },
          management: {
            cancel: vi.fn(async () => {
              throw new SmartReportError("report_request_conflict");
            }),
            remove: vi.fn()
          }
        }
      }
    });
    const disabledManage = createCustomMcpReportWriteOperations(disabled.deps).manage_reports;
    await expect(
      disabledManage({ principal, input: { action: "generate_run", payload: {} } })
    ).rejects.toThrow(CustomMcpToolError);
    await expect(
      disabledManage({ principal, input: { action: "create_definition", payload: {} } })
    ).rejects.toThrow(CustomMcpToolError);
    await expect(
      disabledManage({
        principal,
        input: {
          action: "update_improvement_review_settings",
          payload: {
            expected_version: 1,
            enabled: true,
            project_ids: [PROJECT_A],
            privacy_mode: "restricted",
            source_consent: true
          }
        }
      })
    ).rejects.toThrow("Weekly improvement reviews are disabled.");
    await expect(
      disabledManage({ principal, input: { action: "cancel_run", runId: REPORT_RUN_A } })
    ).rejects.toThrow(CustomMcpToolError);
  });
});
