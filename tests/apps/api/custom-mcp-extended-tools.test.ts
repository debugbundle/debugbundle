import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AGENT_TOKEN_PREFIX,
  CUSTOM_MCP_READ_SCOPES,
  CUSTOM_MCP_SCOPES,
  CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX,
  MEMBER_TOKEN_PREFIX,
  OPENAI_HOSTED_MCP_SCOPES,
  hashToken
} from "../../../packages/auth/src/index.js";
import {
  CUSTOM_EXTENDED_READ_TOOL_NAMES,
  CUSTOM_EXTENDED_WRITE_TOOL_NAMES,
  OPENAI_TOOL_NAMES
} from "../../../packages/mcp-core/src/index.js";
import {
  createOpenAiHostedOperations,
  type OpenAiHostedReadDependencies
} from "../../../apps/api/src/openai-mcp-operations.js";
import { registerCustomMcpHttpRoutes } from "../../../apps/api/src/custom-mcp-http.js";
import type { ApiDependencies } from "../../../apps/api/src/api-types.js";

const apps: FastifyInstance[] = [];
const CANONICAL_HEADERS = {
  host: "mcp.debugbundle.com",
  "x-forwarded-host": "mcp.debugbundle.com",
  "x-forwarded-proto": "https",
  "x-debugbundle-surface": "custom-mcp"
};
const MCP_ACCEPT = "application/json, text/event-stream";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const ORG_ID = "22222222-2222-4222-8222-222222222222";
const PROJECT_A = "33333333-3333-4333-8333-333333333333";
const PROJECT_B = "44444444-4444-4444-8444-444444444444";
const INCIDENT_A = "55555555-5555-4555-8555-555555555551";
const INCIDENT_B = "55555555-5555-4555-8555-555555555552";
const FINDING_A = "66666666-6666-4666-8666-666666666661";

const TOKEN_READ_ONLY = `${CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX}read_only_all`;
const TOKEN_LEGACY_7 = `${CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX}legacy_7_scopes`;
const TOKEN_FULL_MGMT = `${CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX}full_management_all`;
const TOKEN_FULL_SCOPED_A = `${CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX}full_mgmt_project_a`;
const TOKEN_MEMBER_READ = `${MEMBER_TOKEN_PREFIX}member_read_a`;
const TOKEN_MEMBER_WRITE = `${MEMBER_TOKEN_PREFIX}member_write_a`;
const TOKEN_MEMBER_ADMIN = `${MEMBER_TOKEN_PREFIX}member_admin_a`;
const TOKEN_AGENT = `${AGENT_TOKEN_PREFIX}agent_a`;

type RoleOption = "owner" | "admin" | "member" | "viewer";

function createTestHarness(options?: { effectiveRole?: RoleOption; plan?: string }) {
  const effectiveRole: RoleOption = options?.effectiveRole ?? "owner";
  const plan = options?.plan ?? "business";
  const app = Fastify();
  apps.push(app);

  const auditLogs: Array<Record<string, unknown>> = [];
  const rateLimitBuckets: string[] = [];

  const hostedReadDependencies = {
    projectManagement: {
      listProjectsForUser: vi.fn(async () => [
        {
          project_id: PROJECT_A,
          organization_id: ORG_ID,
          name: "Checkout API",
          color_tag: "blue",
          shared_access_suspended: false
        }
      ]),
      resolveProjectAccessForUser: vi.fn(async ({ project_id }: { project_id: string }) => {
        if (project_id === PROJECT_A || project_id === PROJECT_B) {
          return {
            project_id,
            canonical_project_id: project_id,
            project_name: project_id === PROJECT_A ? "Checkout API" : "Billing Service",
            organization_id: ORG_ID,
            organization_plan: plan,
            owner_user_id: USER_ID,
            effective_role: effectiveRole,
            relationship: "owned" as const,
            shared_access_suspended: false,
            origin_project_ids: [project_id]
          };
        }
        return null;
      })
    },
    incidentRetrieval: {
      listIncidentsForOrganization: vi.fn(async () => []),
      getIncidentForOrganization: vi.fn(async () => null),
      listServicesForOrganization: vi.fn(async () => [])
    },
    improvementManagement: {
      listImprovementsForOrganization: vi.fn(async () => []),
      getImprovementForOrganization: vi.fn(async () => null)
    },
    availabilityCheckManagement: {
      listChecksForProjectInOrganization: vi.fn(async () => []),
      getCheckForProjectInOrganization: vi.fn(async () => null),
      listResultsForCheckInOrganization: vi.fn(async () => []),
      listDailyRollupsForCheckInOrganization: vi.fn(async () => [])
    },
    analyticsMetrics: {} as never,
    objectStoreReader: {
      getObject: vi.fn(async () => Buffer.from("{}"))
    }
  } as unknown as OpenAiHostedReadDependencies;

  const dependencies = {
    projectManagement: {
      resolveProjectAccessForUser:
        hostedReadDependencies.projectManagement.resolveProjectAccessForUser,
      listProjectsForUser: hostedReadDependencies.projectManagement.listProjectsForUser,
      createProjectForUser: vi.fn(async (input: Record<string, unknown>) => ({
        project_id: "88888888-8888-4888-8888-888888888899",
        organization_id: input["organization_id"],
        name: input["name"],
        slug: input["slug"],
        environment_default: input["environment_default"]
      }))
    },
    incidentRetrieval: {
      getIncidentForOrganization: vi.fn(async ({ incident_id }: { incident_id: string }) => {
        if (incident_id === INCIDENT_A) {
          return {
            incident_id: INCIDENT_A,
            project_id: PROJECT_A,
            organization_id: ORG_ID,
            service: "checkout-api",
            environment: "production",
            status: "open",
            severity: "high",
            title: "Payment timeout",
            first_seen_at: "2026-12-30T10:00:00.000Z",
            last_seen_at: "2026-12-30T10:05:00.000Z",
            occurrence_count: 12
          };
        }
        if (incident_id === INCIDENT_B) {
          return {
            incident_id: INCIDENT_B,
            project_id: PROJECT_B,
            organization_id: ORG_ID,
            service: "billing-api",
            environment: "production",
            status: "open",
            severity: "high",
            title: "Invoice failure",
            first_seen_at: "2026-12-30T10:00:00.000Z",
            last_seen_at: "2026-12-30T10:05:00.000Z",
            occurrence_count: 3
          };
        }
        return null;
      }),
      resolveIncidentForOrganization: vi.fn(async ({ incident_id }: { incident_id: string }) => ({
        incident_id,
        project_id: PROJECT_A,
        organization_id: ORG_ID,
        service: "checkout-api",
        environment: "production",
        status: "resolved",
        severity: "high",
        title: "Payment timeout",
        first_seen_at: "2026-12-30T10:00:00.000Z",
        last_seen_at: "2026-12-30T10:05:00.000Z",
        occurrence_count: 12
      })),
      listIncidentLogsForOrganization: vi.fn(async () => [
        {
          event_id: "77777777-7777-4777-8777-777777777771",
          event_type: "log",
          occurred_at: "2026-12-30T10:04:00.000Z",
          is_sampled: false,
          level: "error"
        }
      ])
    },
    security: {
      summary: vi.fn(async () => ({
        open_count: 1,
        high_or_critical_open_count: 1,
        total_count: 1
      })),
      sources: vi.fn(async () => []),
      findings: vi.fn(async () => ({
        findings: [
          {
            id: FINDING_A,
            name: "auth.sign_in_failed",
            severity: "high",
            status: "open",
            service: "checkout-api",
            environment: "production"
          }
        ],
        total_count: 1,
        more: false
      })),
      resolve: vi.fn(async () => ({ matched: 1, updated: 1 })),
      reopen: vi.fn(async () => ({ matched: 1, updated: 1 })),
      expect: vi.fn(async () => true),
      snooze: vi.fn(async () => true)
    },
    capturePolicyManagement: {
      getCapturePolicyForProject: vi.fn(async () => null),
      upsertCapturePolicyForProject: vi.fn(async ({ project_id }: { project_id: string }) => ({
        project_id,
        preset: "investigative",
        capture_logs: "all",
        capture_request_events: "all",
        capture_breadcrumbs: true,
        capture_probe_events: true,
        immediate_client_error_statuses: null,
        immediate_client_error_path_rules: null,
        noise_shield: null,
        updated_at: "2026-12-30T12:00:00.000Z"
      }))
    },
    captureRuleManagement: {
      listCaptureRulesForProject: vi.fn(async () => []),
      listActiveCaptureRulesForProject: vi.fn(async () => [])
    },
    alertManagement: {
      listAlertsForOrganization: vi.fn(async () => []),
      createAlertForOrganization: vi.fn(async (input: Record<string, unknown>) => ({
        alert_id: "88888888-8888-4888-8888-888888888881",
        ...input,
        created_at: "2026-12-30T12:00:00.000Z",
        updated_at: "2026-12-30T12:00:00.000Z"
      }))
    },
    webhookManagement: {
      listWebhooksForOrganization: vi.fn(async () => []),
      getWebhookForOrganization: vi.fn(async ({ webhook_id }: { webhook_id: string }) => ({
        webhook_id,
        project_id: PROJECT_A,
        url: "https://hooks.example.com/debugbundle",
        events: ["bundle.created"],
        filters: {},
        is_enabled: true
      })),
      createWebhookForOrganization: vi.fn(async (input: Record<string, unknown>) => ({
        webhook_id: "88888888-8888-4888-8888-888888888882",
        project_id: input["project_id"],
        url: input["url"],
        events: input["events"],
        filters: input["filters"],
        is_enabled: input["is_enabled"],
        created_at: "2026-12-30T12:00:00.000Z",
        updated_at: "2026-12-30T12:00:00.000Z"
      }))
    },
    webhookDelivery: {
      listDeliveriesForWebhookInOrganization: vi.fn(async () => ({
        deliveries: [{ delivery_id: "88888888-8888-4888-8888-888888888870", status: "delivered" }]
      }))
    },
    probeManagement: {
      listActiveProbesForProjectInOrganization: vi.fn(async () => ({
        organization_plan: plan,
        activations: []
      })),
      createProbeActivationForProjectInOrganization: vi.fn(async () => ({
        organization_plan: plan,
        activation: {
          activation_id: "88888888-8888-4888-8888-888888888883",
          label_pattern: "checkout.*",
          service: "checkout-api",
          environment: "production",
          expires_at: "2026-12-30T12:15:00.000Z",
          trigger_expires_at: "2026-12-30T12:15:00.000Z"
        },
        trigger_token: "dbundle_probe_secret_must_never_leak"
      }))
    },
    publicStatusPages: {
      getSettings: vi.fn(async () => ({
        public_id: "0123456789abcdef01234567",
        settings: {
          title: "Checkout Status",
          enabled: true,
          projects: [{ project_id: PROJECT_A, check_ids: [] }]
        }
      })),
      saveSettings: vi.fn(async (_scope: unknown, settings: unknown) => ({
        public_id: "0123456789abcdef01234567",
        settings
      }))
    },
    availabilityCheckManagement: {
      createCheckForProjectInOrganization: vi.fn(async (input: Record<string, unknown>) => ({
        check_id: "88888888-8888-4888-8888-888888888884",
        url: input["url"] ?? "https://api.example.com/health",
        incident_severity: input["incident_severity"] ?? "high"
      }))
    },
    auditLogging: {
      createAuditLog: vi.fn(async (entry: Record<string, unknown>) => {
        auditLogs.push(entry);
        return entry;
      })
    },
    memberAuth: {
      resolveMemberByTokenHash: vi.fn(async (hash: string) => {
        if (hash === hashToken(TOKEN_MEMBER_READ)) {
          return {
            token_id: "99999999-9999-4999-8999-999999999991",
            member_id: USER_ID,
            organization_id: ORG_ID,
            role: "owner" as const,
            token_policy: {
              version: 1 as const,
              mode: "projects" as const,
              permissions: ["project:read" as const],
              projects: [{ project_id: PROJECT_A, origin_project_ids: [PROJECT_A] }]
            }
          };
        }
        if (hash === hashToken(TOKEN_MEMBER_WRITE)) {
          return {
            token_id: "99999999-9999-4999-8999-999999999992",
            member_id: USER_ID,
            organization_id: ORG_ID,
            role: "owner" as const,
            token_policy: {
              version: 1 as const,
              mode: "projects" as const,
              permissions: ["project:read" as const, "project:write" as const],
              projects: [{ project_id: PROJECT_A, origin_project_ids: [PROJECT_A] }]
            }
          };
        }
        if (hash === hashToken(TOKEN_MEMBER_ADMIN)) {
          return {
            token_id: "99999999-9999-4999-8999-999999999993",
            member_id: USER_ID,
            organization_id: ORG_ID,
            role: "owner" as const,
            token_policy: {
              version: 1 as const,
              mode: "projects" as const,
              permissions: ["project:admin" as const],
              projects: [{ project_id: PROJECT_A, origin_project_ids: [PROJECT_A] }]
            }
          };
        }
        return null;
      })
    },
    agentTokens: {
      resolveByTokenHash: vi.fn(async (hash: string) =>
        hash === hashToken(TOKEN_AGENT)
          ? {
              token_id: "99999999-9999-4999-8999-999999999999",
              user_id: USER_ID,
              organization_id: ORG_ID,
              project_id: PROJECT_A,
              scope: "incident:read-minimized" as const,
              policy_version: "telemetry-privacy-v1" as const,
              expires_at: new Date(Date.now() + 86_400_000).toISOString(),
              revoked_at: null,
              scope_origin_ids: [PROJECT_A]
            }
          : null
      )
    }
  } as unknown as ApiDependencies;

  registerCustomMcpHttpRoutes(app, dependencies, {
    expectedHost: "mcp.debugbundle.com",
    oauthStore: {
      verifyAccessToken: vi.fn(async (token: string) => {
        const base = {
          clientId: "dbundle_oc_antigravity",
          clientName: "Antigravity",
          userId: USER_ID,
          organizationId: ORG_ID,
          organizationRole: effectiveRole === "viewer" ? ("member" as const) : effectiveRole,
          expiresAt: Math.floor(Date.now() / 1000) + 3600
        };
        if (token === TOKEN_READ_ONLY) {
          return {
            ...base,
            grantId: "10000000-0000-4000-8000-000000000001",
            scopes: [...CUSTOM_MCP_READ_SCOPES],
            projectIds: null
          };
        }
        if (token === TOKEN_LEGACY_7) {
          return {
            ...base,
            grantId: "10000000-0000-4000-8000-000000000002",
            scopes: [...OPENAI_HOSTED_MCP_SCOPES],
            projectIds: null
          };
        }
        if (token === TOKEN_FULL_MGMT) {
          return {
            ...base,
            grantId: "10000000-0000-4000-8000-000000000003",
            scopes: [...CUSTOM_MCP_SCOPES],
            projectIds: null
          };
        }
        if (token === TOKEN_FULL_SCOPED_A) {
          return {
            ...base,
            grantId: "10000000-0000-4000-8000-000000000004",
            scopes: [...CUSTOM_MCP_SCOPES],
            projectIds: [PROJECT_A]
          };
        }
        return undefined;
      })
    },
    operations: createOpenAiHostedOperations({
      dependencies: hostedReadDependencies,
      dashboardBaseUrl: "https://app.debugbundle.com"
    }),
    hostedReadDependencies,
    dashboardBaseUrl: "https://app.debugbundle.com",
    rateLimiter: {
      claimRequest: vi.fn(async (input: { bucket?: string }) => {
        if (input.bucket !== undefined) rateLimitBuckets.push(input.bucket);
        return { allowed: true, retry_after_ms: 0 };
      }),
      acquireConcurrency: vi.fn(async () => ({
        acquired: true,
        lease_id: "lease-1",
        retry_after_ms: 0
      })),
      releaseConcurrency: vi.fn(async () => undefined)
    }
  });

  async function mcpCall(token: string, body: Record<string, unknown>) {
    const res = await app.inject({
      method: "POST",
      url: "/custom",
      headers: {
        ...CANONICAL_HEADERS,
        accept: MCP_ACCEPT,
        authorization: `Bearer ${token}`
      },
      payload: body
    });
    return { statusCode: res.statusCode, json: res.json() };
  }

  return { app, mcpCall, auditLogs, rateLimitBuckets };
}

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe("Custom Remote MCP full-stack tools and security boundaries", () => {
  it("exposes 39 read tools for Read-only OAuth, 52 tools for Full Management, respects legacy 7-scope grants, and keeps agent tokens on 5 tools", async () => {
    const { mcpCall } = createTestHarness();

    const readOnly = await mcpCall(TOKEN_READ_ONLY, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {}
    });
    const readOnlyTools = readOnly.json.result.tools as Array<{
      name: string;
      inputSchema: { type: string };
      annotations?: { readOnlyHint?: boolean };
    }>;
    expect(readOnlyTools).toHaveLength(
      OPENAI_TOOL_NAMES.length + CUSTOM_EXTENDED_READ_TOOL_NAMES.length
    );
    expect(readOnlyTools.every((t) => t.inputSchema.type === "object")).toBe(true);
    expect(readOnlyTools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
    expect(readOnlyTools.map((t) => t.name)).toContain("list_security_findings");
    expect(readOnlyTools.map((t) => t.name)).not.toContain("manage_incident");

    const legacy = await mcpCall(TOKEN_LEGACY_7, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: {}
    });
    const legacyNames = (legacy.json.result.tools as Array<{ name: string }>).map((t) => t.name);
    expect(legacyNames).toContain("list_incident_logs");
    expect(legacyNames).toContain("get_capture_settings");
    expect(legacyNames).not.toContain("list_security_findings");
    expect(legacyNames).not.toContain("list_alerts");
    expect(legacyNames).not.toContain("manage_incident");

    const full = await mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/list",
      params: {}
    });
    const fullTools = full.json.result.tools as Array<{
      name: string;
      inputSchema: { type: string };
    }>;
    expect(fullTools).toHaveLength(
      OPENAI_TOOL_NAMES.length +
        CUSTOM_EXTENDED_READ_TOOL_NAMES.length +
        CUSTOM_EXTENDED_WRITE_TOOL_NAMES.length
    );
    expect(fullTools.every((t) => t.inputSchema.type === "object")).toBe(true);

    const scoped = await mcpCall(TOKEN_FULL_SCOPED_A, {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/list",
      params: {}
    });
    const scopedNames = (scoped.json.result.tools as Array<{ name: string }>).map((t) => t.name);
    expect(scopedNames).toContain("manage_incident");
    expect(scopedNames).not.toContain("list_reports");
    expect(scopedNames).not.toContain("list_report_definitions");
    expect(scopedNames).not.toContain("manage_reports");

    const agent = await mcpCall(TOKEN_AGENT, {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/list",
      params: {}
    });
    expect((agent.json.result.tools as Array<{ name: string }>).map((t) => t.name)).toHaveLength(5);
  });

  it("enforces scope challenges on read-only tokens, executes extended reads, and records audit logs + write rate limits on management writes", async () => {
    const { mcpCall, auditLogs, rateLimitBuckets } = createTestHarness({ effectiveRole: "owner" });

    // Extended read: security findings succeeds with debugbundle:security:read
    const secOk = await mcpCall(TOKEN_READ_ONLY, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "list_security_findings", arguments: { projectId: PROJECT_A } }
    });
    expect(secOk.json.result.isError).toBeUndefined();
    expect(secOk.json.result.structuredContent.summary.open_count).toBe(1);

    // Legacy 7-scope token lacks debugbundle:security:read -> insufficient_scope challenge
    const secDenied = await mcpCall(TOKEN_LEGACY_7, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "list_security_findings", arguments: { projectId: PROJECT_A } }
    });
    expect(secDenied.json.result.isError).toBe(true);
    expect(secDenied.json.result._meta["mcp/www_authenticate"][0]).toContain(
      'scope="debugbundle:security:read"'
    );

    // Read-only token calling manage_incident -> insufficient_scope challenge
    const writeDenied = await mcpCall(TOKEN_READ_ONLY, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "manage_incident",
        arguments: { action: "resolve", incidentId: INCIDENT_A }
      }
    });
    expect(writeDenied.json.result.isError).toBe(true);
    expect(writeDenied.json.result._meta["mcp/www_authenticate"][0]).toContain(
      'scope="debugbundle:incidents:write"'
    );

    // Full management token resolving incident succeeds, claims write rate limit, and emits audit log
    rateLimitBuckets.length = 0;
    const resolved = await mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "manage_incident",
        arguments: { action: "resolve", incidentId: INCIDENT_A }
      }
    });
    expect(resolved.json.result.isError).toBeUndefined();
    expect(resolved.json.result.structuredContent.incident.status).toBe("resolved");
    expect(rateLimitBuckets).toContain("custom-mcp-write-user");
    expect(rateLimitBuckets).toContain("custom-mcp-write-grant");
    expect(auditLogs.at(-1)).toMatchObject({
      actor_type: "custom_oauth",
      action: "incident.resolve",
      target_id: INCIDENT_A,
      status: "success"
    });

    // Project-scoped grant cannot resolve an incident belonging to Project B
    const crossProject = await mcpCall(TOKEN_FULL_SCOPED_A, {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: {
        name: "manage_incident",
        arguments: { action: "resolve", incidentId: INCIDENT_B }
      }
    });
    expect(crossProject.json.result.isError).toBe(true);
    expect(crossProject.json.result.content[0].text).toContain("custom_mcp_project_not_found");
  });

  it("enforces SEC-25 role boundaries across viewer, member, admin, and owner", async () => {
    // Viewer cannot resolve incidents
    const viewerHarness = createTestHarness({ effectiveRole: "viewer" });
    const viewerResolve = await viewerHarness.mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "manage_incident", arguments: { action: "resolve", incidentId: INCIDENT_A } }
    });
    expect(viewerResolve.json.result.isError).toBe(true);
    expect(viewerResolve.json.result.content[0].text).toContain("custom_mcp_forbidden");

    // Member can resolve incidents but cannot update capture policy (admin/owner required)
    const memberHarness = createTestHarness({ effectiveRole: "member" });
    const memberResolve = await memberHarness.mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "manage_incident", arguments: { action: "resolve", incidentId: INCIDENT_A } }
    });
    expect(memberResolve.json.result.isError).toBeUndefined();

    const memberCapture = await memberHarness.mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "manage_capture",
        arguments: {
          action: "update_policy",
          projectId: PROJECT_A,
          policyUpdate: { preset: "investigative" }
        }
      }
    });
    expect(memberCapture.json.result.isError).toBe(true);
    expect(memberCapture.json.result.content[0].text).toContain("custom_mcp_forbidden");

    // Admin can update capture policy, but cannot update public status page (owner only)
    const adminHarness = createTestHarness({ effectiveRole: "admin" });
    const adminCapture = await adminHarness.mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "manage_capture",
        arguments: {
          action: "update_policy",
          projectId: PROJECT_A,
          policyUpdate: { preset: "investigative" }
        }
      }
    });
    expect(adminCapture.json.result.isError).toBeUndefined();

    const adminStatus = await adminHarness.mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: {
        name: "manage_status_page",
        arguments: {
          action: "update",
          projectId: PROJECT_A,
          title: "Status",
          enabled: true,
          projects: [{ project_id: PROJECT_A, check_ids: [] }]
        }
      }
    });
    expect(adminStatus.json.result.isError).toBe(true);
    expect(adminStatus.json.result.content[0].text).toContain("custom_mcp_forbidden");
    expect(adminHarness.auditLogs.at(-1)).toMatchObject({
      action: "public_status_page.update",
      status: "failure"
    });
  });

  it("enforces SEC-27 SSRF blocks on alerts/webhooks and SEC-23a secret withholding on webhook create & probe activate", async () => {
    const { mcpCall } = createTestHarness({ effectiveRole: "owner" });

    // SSRF blocked on alert webhook target
    const ssrfAlert = await mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "manage_alert",
        arguments: {
          action: "create",
          projectId: PROJECT_A,
          channel: "webhook",
          conditionType: "new_incident",
          config: { target_url: "http://169.254.169.254/latest/meta-data" }
        }
      }
    });
    expect(ssrfAlert.json.result.isError).toBe(true);
    expect(ssrfAlert.json.result.content[0].text).toContain("custom_mcp_target_blocked");

    // Alert update without channel fails closed; update with channel enforces SSRF validation
    const alertUpdateNoChannel = await mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: {
        name: "manage_alert",
        arguments: {
          action: "update",
          projectId: PROJECT_A,
          alertId: "88888888-8888-4888-8888-888888888881",
          config: { target_url: "http://169.254.169.254/latest/meta-data" }
        }
      }
    });
    expect(alertUpdateNoChannel.json.result.isError).toBe(true);
    expect(alertUpdateNoChannel.json.result.content[0].text).toContain("custom_mcp_invalid_input");

    const ssrfAlertUpdate = await mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 111,
      method: "tools/call",
      params: {
        name: "manage_alert",
        arguments: {
          action: "update",
          projectId: PROJECT_A,
          alertId: "88888888-8888-4888-8888-888888888881",
          channel: "webhook",
          config: { target_url: "http://169.254.169.254/latest/meta-data" }
        }
      }
    });
    expect(ssrfAlertUpdate.json.result.isError).toBe(true);
    expect(ssrfAlertUpdate.json.result.content[0].text).toContain("custom_mcp_target_blocked");

    // Health check create forwards incidentSeverity cleanly
    const healthCreate = await mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 12,
      method: "tools/call",
      params: {
        name: "manage_health_check",
        arguments: {
          action: "create",
          projectId: PROJECT_A,
          name: "API Health",
          url: "https://api.example.com/health",
          incidentSeverity: "critical"
        }
      }
    });
    expect(healthCreate.json.result.isError).toBeUndefined();
    expect(healthCreate.json.result.structuredContent.check.incident_severity).toBe("critical");

    // list_webhooks with webhookId unwraps deliveries array cleanly
    const webhookDetail = await mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 13,
      method: "tools/call",
      params: {
        name: "list_webhooks",
        arguments: {
          projectId: PROJECT_A,
          webhookId: "88888888-8888-4888-8888-888888888882"
        }
      }
    });
    expect(webhookDetail.json.result.isError).toBeUndefined();
    expect(Array.isArray(webhookDetail.json.result.structuredContent.deliveries)).toBe(true);
    expect(webhookDetail.json.result.structuredContent.deliveries).toHaveLength(1);

    // manage_project create fails closed for non-admin member roles
    const { mcpCall: memberCall } = createTestHarness({ effectiveRole: "member" });
    const memberCreateProject = await memberCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 14,
      method: "tools/call",
      params: {
        name: "manage_project",
        arguments: { action: "create", name: "Unauthorized Project", slug: "unauthorized-proj" }
      }
    });
    expect(memberCreateProject.json.result.isError).toBe(true);
    expect(memberCreateProject.json.result.content[0].text).toContain("custom_mcp_forbidden");

    // SSRF blocked on webhook create
    const ssrfWebhook = await mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "manage_webhook",
        arguments: {
          action: "create",
          projectId: PROJECT_A,
          url: "http://127.0.0.1:8080/internal",
          events: ["bundle.created"]
        }
      }
    });
    expect(ssrfWebhook.json.result.isError).toBe(true);
    expect(ssrfWebhook.json.result.content[0].text).toContain("custom_mcp_target_blocked");

    // Valid webhook create never leaks plaintext signing secret
    const okWebhook = await mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "manage_webhook",
        arguments: {
          action: "create",
          projectId: PROJECT_A,
          url: "https://hooks.example.com/debugbundle",
          events: ["bundle.created"]
        }
      }
    });
    expect(okWebhook.json.result.isError).toBeUndefined();
    const webhookJson = JSON.stringify(okWebhook.json.result.structuredContent);
    expect(webhookJson).toContain("signing_secret_configured");
    expect(webhookJson).not.toContain("dbundle_whsec_");

    // Probe activate never leaks raw trigger_token
    const okProbe = await mcpCall(TOKEN_FULL_MGMT, {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "manage_probe",
        arguments: {
          action: "activate",
          projectId: PROJECT_A,
          labelPattern: "checkout.*",
          service: "checkout-api",
          environment: "production",
          ttlSeconds: 300
        }
      }
    });
    expect(okProbe.json.result.isError).toBeUndefined();
    const probeJson = JSON.stringify(okProbe.json.result.structuredContent);
    expect(probeJson).not.toContain("dbundle_probe_secret_must_never_leak");
    expect(probeJson).not.toContain("trigger_token");
  });

  it("intersects scoped dbundle_mem_* Bearer token policies identically to /v1/*", async () => {
    const { mcpCall } = createTestHarness({ effectiveRole: "owner" });

    // project:read token sees read tools only and cannot mutate
    const readTools = await mcpCall(TOKEN_MEMBER_READ, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {}
    });
    const readNames = (readTools.json.result.tools as Array<{ name: string }>).map((t) => t.name);
    expect(readNames).toContain("list_security_findings");
    expect(readNames).not.toContain("manage_incident");

    // project:write token can resolve incidents, but cannot update capture policy (requires project:admin)
    const writeResolve = await mcpCall(TOKEN_MEMBER_WRITE, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "manage_incident", arguments: { action: "resolve", incidentId: INCIDENT_A } }
    });
    expect(writeResolve.json.result.isError).toBeUndefined();

    const writeCaptureDenied = await mcpCall(TOKEN_MEMBER_WRITE, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "manage_capture",
        arguments: {
          action: "update_policy",
          projectId: PROJECT_A,
          policyUpdate: { preset: "investigative" }
        }
      }
    });
    expect(writeCaptureDenied.json.result.isError).toBe(true);
    expect(writeCaptureDenied.json.result.content[0].text).toContain("custom_mcp_forbidden");

    // project:admin token can update capture policy
    const adminCaptureOk = await mcpCall(TOKEN_MEMBER_ADMIN, {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "manage_capture",
        arguments: {
          action: "update_policy",
          projectId: PROJECT_A,
          policyUpdate: { preset: "investigative" }
        }
      }
    });
    expect(adminCaptureOk.json.result.isError).toBeUndefined();
  });
});
