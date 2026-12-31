import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AGENT_TOKEN_PREFIX,
  CUSTOM_MCP_RESOURCE,
  CUSTOM_MCP_RESOURCE_METADATA_URL,
  CUSTOM_MCP_SCOPES,
  CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX,
  MEMBER_TOKEN_PREFIX,
  OPENAI_MCP_ISSUER,
  UNIFIED_MCP_ENDPOINT,
  UNIFIED_MCP_RESOURCE_METADATA_URL,
  hashToken
} from "../../../packages/auth/src/index.js";
import {
  createOpenAiHostedOperations,
  type OpenAiHostedReadDependencies
} from "../../../apps/api/src/openai-mcp-operations.js";
import {
  createCustomMcpPostHandler,
  registerCustomMcpHttpRoutes
} from "../../../apps/api/src/custom-mcp-http.js";
import { registerOpenAiMcpHttpRoutes } from "../../../apps/api/src/openai-mcp-http.js";
import { registerMemberTokenRouteGuard } from "../../../apps/api/src/member-token-route-guard.js";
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

const OAUTH_ALL_TOKEN = `${CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX}all_projects_token`;
const OAUTH_SCOPED_TOKEN = `${CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX}project_a_only_token`;
const MEMBER_SCOPED_TOKEN = `${MEMBER_TOKEN_PREFIX}member_project_a_token`;
const MEMBER_NO_READ_TOKEN = `${MEMBER_TOKEN_PREFIX}member_no_read_token`;
const AGENT_TOKEN = `${AGENT_TOKEN_PREFIX}agent_project_a_token`;

function createCustomMcpApp() {
  const app = Fastify();
  apps.push(app);

  const hostedReadDependencies = {
    projectManagement: {
      listProjectsForUser: vi.fn(async () => [
        {
          project_id: PROJECT_A,
          organization_id: ORG_ID,
          name: "Checkout API",
          color_tag: "blue",
          shared_access_suspended: false
        },
        {
          project_id: PROJECT_B,
          organization_id: ORG_ID,
          name: "Billing Service",
          color_tag: "emerald",
          shared_access_suspended: false
        }
      ]),
      resolveProjectAccessForUser: vi.fn(async ({ project_id }: { project_id: string }) => {
        if (project_id === PROJECT_A) {
          return {
            project_id: PROJECT_A,
            project_name: "Checkout API",
            organization_id: ORG_ID,
            shared_access_suspended: false,
            origin_project_ids: [PROJECT_A]
          };
        }
        if (project_id === PROJECT_B) {
          return {
            project_id: PROJECT_B,
            project_name: "Billing Service",
            organization_id: ORG_ID,
            shared_access_suspended: false,
            origin_project_ids: [PROJECT_B]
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
    memberAuth: {
      resolveMemberByTokenHash: vi.fn(async (tokenHash: string) => {
        if (tokenHash === hashToken(MEMBER_SCOPED_TOKEN)) {
          return {
            token_id: "55555555-5555-4555-8555-555555555555",
            member_id: USER_ID,
            organization_id: ORG_ID,
            token_policy: {
              version: 1 as const,
              mode: "projects" as const,
              permissions: ["project:read" as const],
              projects: [{ project_id: PROJECT_A, origin_project_ids: [PROJECT_A] }]
            }
          };
        }
        if (tokenHash === hashToken(MEMBER_NO_READ_TOKEN)) {
          return {
            token_id: "66666666-6666-4666-8666-666666666666",
            member_id: USER_ID,
            organization_id: ORG_ID,
            token_policy: {
              version: 1 as const,
              mode: "organization" as const,
              organization_id: ORG_ID,
              permissions: ["organization:admin" as const]
            }
          };
        }
        return null;
      })
    },
    agentTokens: {
      resolveByTokenHash: vi.fn(async (tokenHash: string) =>
        tokenHash === hashToken(AGENT_TOKEN)
          ? {
              token_id: "77777777-7777-4777-8777-777777777777",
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
        if (token === OAUTH_ALL_TOKEN) {
          return {
            grantId: "88888888-8888-4888-8888-888888888888",
            clientId: "dbundle_oc_gemini",
            clientName: "Gemini",
            userId: USER_ID,
            organizationId: ORG_ID,
            scopes: [...CUSTOM_MCP_SCOPES],
            projectIds: null,
            expiresAt: Math.floor(Date.now() / 1000) + 3600
          };
        }
        if (token === OAUTH_SCOPED_TOKEN) {
          return {
            grantId: "88888888-8888-4888-8888-888888888889",
            clientId: "dbundle_oc_claude",
            clientName: "Claude",
            userId: USER_ID,
            organizationId: ORG_ID,
            scopes: [...CUSTOM_MCP_SCOPES],
            projectIds: [PROJECT_A],
            expiresAt: Math.floor(Date.now() / 1000) + 3600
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
      claimRequest: vi.fn(async () => ({ allowed: true, retry_after_ms: 0 })),
      acquireConcurrency: vi.fn(async () => ({
        acquired: true,
        lease_id: "lease_1",
        retry_after_ms: 0
      })),
      releaseConcurrency: vi.fn(async () => undefined)
    }
  });

  return app;
}

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe("Custom hosted MCP HTTP boundary (/custom)", () => {
  it("enforces canonical host/surface, serves RFC 9728 metadata, and issues Bearer challenges", async () => {
    const app = createCustomMcpApp();

    const wrongSurface = await app.inject({
      method: "GET",
      url: "/.well-known/oauth-protected-resource/custom",
      headers: { ...CANONICAL_HEADERS, "x-debugbundle-surface": "openai-mcp" }
    });
    expect(wrongSurface.statusCode).toBe(421);

    const prm = await app.inject({
      method: "GET",
      url: "/.well-known/oauth-protected-resource/custom",
      headers: CANONICAL_HEADERS
    });
    expect(prm.statusCode).toBe(200);
    expect(prm.json().resource).toBe(CUSTOM_MCP_RESOURCE);

    const unauth = await app.inject({
      method: "POST",
      url: "/custom",
      headers: { ...CANONICAL_HEADERS, accept: MCP_ACCEPT },
      payload: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }
    });
    expect(unauth.statusCode).toBe(401);
    expect(unauth.headers["www-authenticate"]).toBe(
      `Bearer resource_metadata="${CUSTOM_MCP_RESOURCE_METADATA_URL}"`
    );

    const projTokenRejected = await app.inject({
      method: "POST",
      url: "/custom",
      headers: {
        ...CANONICAL_HEADERS,
        accept: MCP_ACCEPT,
        authorization: "Bearer dbundle_proj_secret"
      },
      payload: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }
    });
    expect(projTokenRejected.statusCode).toBe(401);
  });

  it("enforces project-subset filtering and hides multi-project report tools for project-scoped OAuth grants", async () => {
    const app = createCustomMcpApp();

    const allTools = await app.inject({
      method: "POST",
      url: "/custom",
      headers: {
        ...CANONICAL_HEADERS,
        accept: MCP_ACCEPT,
        authorization: `Bearer ${OAUTH_ALL_TOKEN}`
      },
      payload: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }
    });
    expect(allTools.statusCode).toBe(200);
    const allNames = (allTools.json().result.tools as Array<{ name: string }>).map((t) => t.name);
    expect(allNames).toContain("list_projects");
    expect(allNames).toContain("list_reports");

    const scopedTools = await app.inject({
      method: "POST",
      url: "/custom",
      headers: {
        ...CANONICAL_HEADERS,
        accept: MCP_ACCEPT,
        authorization: `Bearer ${OAUTH_SCOPED_TOKEN}`
      },
      payload: { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }
    });
    expect(scopedTools.statusCode).toBe(200);
    const scopedNames = (scopedTools.json().result.tools as Array<{ name: string }>).map(
      (t) => t.name
    );
    expect(scopedNames).toContain("list_projects");
    expect(scopedNames).not.toContain("list_reports");
    expect(scopedNames).not.toContain("get_report_content");

    const projects = await app.inject({
      method: "POST",
      url: "/custom",
      headers: {
        ...CANONICAL_HEADERS,
        accept: MCP_ACCEPT,
        authorization: `Bearer ${OAUTH_SCOPED_TOKEN}`
      },
      payload: {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "list_projects", arguments: {} }
      }
    });
    expect(projects.statusCode).toBe(200);
    expect(projects.json().result.structuredContent.projects).toHaveLength(1);
    expect(projects.json().result.structuredContent.projects[0].project_id).toBe(PROJECT_A);

    const forbiddenProject = await app.inject({
      method: "POST",
      url: "/custom",
      headers: {
        ...CANONICAL_HEADERS,
        accept: MCP_ACCEPT,
        authorization: `Bearer ${OAUTH_SCOPED_TOKEN}`
      },
      payload: {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "list_incidents", arguments: { projectId: PROJECT_B } }
      }
    });
    expect(forbiddenProject.statusCode).toBe(200);
    expect(forbiddenProject.json().result.isError).toBe(true);
  });

  it("accepts scoped dbundle_mem_* tokens with read permission and restricts dbundle_agent_* tokens to 5 agent_* tools", async () => {
    const app = createCustomMcpApp();

    const noReadRejected = await app.inject({
      method: "POST",
      url: "/custom",
      headers: {
        ...CANONICAL_HEADERS,
        accept: MCP_ACCEPT,
        authorization: `Bearer ${MEMBER_NO_READ_TOKEN}`
      },
      payload: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }
    });
    expect(noReadRejected.statusCode).toBe(401);

    const memberProjects = await app.inject({
      method: "POST",
      url: "/custom",
      headers: {
        ...CANONICAL_HEADERS,
        accept: MCP_ACCEPT,
        authorization: `Bearer ${MEMBER_SCOPED_TOKEN}`
      },
      payload: {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "list_projects", arguments: {} }
      }
    });
    expect(memberProjects.statusCode).toBe(200);
    expect(memberProjects.json().result.structuredContent.projects).toHaveLength(1);
    expect(memberProjects.json().result.structuredContent.projects[0].project_id).toBe(PROJECT_A);

    const agentTools = await app.inject({
      method: "POST",
      url: "/custom",
      headers: {
        ...CANONICAL_HEADERS,
        accept: MCP_ACCEPT,
        authorization: `Bearer ${AGENT_TOKEN}`
      },
      payload: { jsonrpc: "2.0", id: 3, method: "tools/list", params: {} }
    });
    expect(agentTools.statusCode).toBe(200);
    const agentNames = (agentTools.json().result.tools as Array<{ name: string }>).map(
      (t) => t.name
    );
    expect(agentNames).toEqual([
      "agent_project_summary",
      "agent_list_incidents",
      "agent_get_incident",
      "agent_get_incident_context",
      "agent_get_bundle"
    ]);

    const summaryOk = await app.inject({
      method: "POST",
      url: "/custom",
      headers: {
        ...CANONICAL_HEADERS,
        accept: MCP_ACCEPT,
        authorization: `Bearer ${AGENT_TOKEN}`
      },
      payload: {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "agent_project_summary", arguments: { projectId: PROJECT_A } }
      }
    });
    expect(summaryOk.statusCode).toBe(200);
    expect(summaryOk.json().result.structuredContent).toEqual({
      project: { project_id: PROJECT_A, name: "Checkout API" }
    });

    const summaryOtherProject = await app.inject({
      method: "POST",
      url: "/custom",
      headers: {
        ...CANONICAL_HEADERS,
        accept: MCP_ACCEPT,
        authorization: `Bearer ${AGENT_TOKEN}`
      },
      payload: {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "agent_project_summary", arguments: { projectId: PROJECT_B } }
      }
    });
    expect(summaryOtherProject.statusCode).toBe(200);
    expect(summaryOtherProject.json().result.isError).toBe(true);
  });

  it("multiplexes /mcp across OpenAI JWTs, dbundle_oauth_*, dbundle_mem_* (with member guard), and dbundle_agent_* tokens", async () => {
    const app = Fastify();
    apps.push(app);
    const hostedReadDependencies = {
      projectManagement: {
        listProjectsForUser: vi.fn(async () => [
          {
            project_id: PROJECT_A,
            organization_id: ORG_ID,
            name: "Checkout API",
            color_tag: "blue",
            shared_access_suspended: false
          },
          {
            project_id: PROJECT_B,
            organization_id: ORG_ID,
            name: "Billing Service",
            color_tag: "emerald",
            shared_access_suspended: false
          }
        ]),
        resolveProjectAccessForUser: vi.fn(async ({ project_id }: { project_id: string }) =>
          project_id === PROJECT_A
            ? {
                project_id: PROJECT_A,
                project_name: "Checkout API",
                organization_id: ORG_ID,
                shared_access_suspended: false,
                origin_project_ids: [PROJECT_A]
              }
            : null
        )
      },
      services: { listServicesForProject: vi.fn(async () => []) },
      incidents: {
        listIncidentsForOrganization: vi.fn(async () => ({ items: [], next_cursor: null })),
        getIncidentForOrganization: vi.fn(async () => null)
      },
      bundles: { getObject: vi.fn(async () => null) },
      improvements: {
        listImprovementsForOrganization: vi.fn(async () => ({ items: [], next_cursor: null })),
        getImprovementForOrganization: vi.fn(async () => null)
      },
      analytics: {
        getUsageSummary: vi.fn(),
        getRouteMetrics: vi.fn(),
        getJourneyPatterns: vi.fn(),
        getDeviceBreakdown: vi.fn(),
        getReferrerMetrics: vi.fn(),
        getActionMetrics: vi.fn(),
        listSavedFunnels: vi.fn(),
        getFunnelAnalysis: vi.fn(),
        getIncidentImpact: vi.fn()
      },
      healthChecks: {
        listChecksForProject: vi.fn(async () => []),
        getCheckForProject: vi.fn(async () => null),
        listResultsForCheck: vi.fn(async () => ({ items: [], next_cursor: null })),
        listDailyRollupsForCheck: vi.fn(async () => [])
      }
    } as unknown as OpenAiHostedReadDependencies;

    const dependencies = {
      memberAuth: {
        resolveMemberByTokenHash: vi.fn(async (hash: string) =>
          hash === hashToken(MEMBER_SCOPED_TOKEN)
            ? {
                member_id: USER_ID,
                organization_id: ORG_ID,
                role: "member" as const,
                token_id: "mem-tok-unified",
                token_policy: {
                  mode: "projects" as const,
                  permissions: ["project:read" as const],
                  projects: [{ project_id: PROJECT_A, organization_id: ORG_ID }]
                }
              }
            : null
        )
      },
      agentTokens: {
        resolveByTokenHash: vi.fn(async (hash: string) =>
          hash === hashToken(AGENT_TOKEN)
            ? {
                token_id: "77777777-7777-4777-8777-777777777777",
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

    const rateLimiter = {
      claimRequest: vi.fn(async () => ({ allowed: true, retry_after_ms: 0 })),
      acquireConcurrency: vi.fn(async () => ({
        acquired: true,
        lease_id: "lease-unified",
        retry_after_ms: 0
      })),
      releaseConcurrency: vi.fn(async () => undefined)
    };
    const operations = createOpenAiHostedOperations({
      dependencies: hostedReadDependencies,
      dashboardBaseUrl: "https://app.debugbundle.com"
    });
    const openAiVerifyMock = vi.fn(async (token: string) => {
      if (token === "eyJ.valid.openai") {
        return {
          token,
          clientId: "https://chatgpt.com/oauth/client.json",
          scopes: ["debugbundle:projects:read"],
          resource: new URL("https://mcp.debugbundle.com"),
          expiresAt: Math.floor(Date.now() / 1000) + 3600,
          extra: {
            userId: USER_ID,
            organizationId: ORG_ID,
            grantId: "openai-grant-1"
          }
        };
      }
      throw new Error("invalid_token");
    });

    registerMemberTokenRouteGuard(app, dependencies);
    const unifiedCustomMcpHandler = createCustomMcpPostHandler(
      app,
      dependencies,
      {
        expectedHost: "mcp.debugbundle.com",
        oauthStore: {
          verifyAccessToken: vi.fn(async (token: string) =>
            token === OAUTH_SCOPED_TOKEN
              ? {
                  grantId: "custom-grant-unified",
                  clientId: "dbundle_oc_gemini",
                  clientName: "Gemini Web",
                  userId: USER_ID,
                  organizationId: ORG_ID,
                  scopes: ["debugbundle:projects:read"],
                  projectIds: [PROJECT_A],
                  expiresAt: Math.floor(Date.now() / 1000) + 3600
                }
              : undefined
          )
        },
        operations,
        hostedReadDependencies,
        dashboardBaseUrl: "https://app.debugbundle.com",
        rateLimiter
      },
      {
        requiredSurface: "openai-mcp",
        challengeMetadataUrl: UNIFIED_MCP_RESOURCE_METADATA_URL,
        resourceUrl: UNIFIED_MCP_ENDPOINT
      }
    );
    registerOpenAiMcpHttpRoutes(app, {
      expectedHost: "mcp.debugbundle.com",
      verifier: { verifyAccessToken: openAiVerifyMock },
      operations,
      rateLimiter,
      unifiedCustomMcp: { handlePost: unifiedCustomMcpHandler }
    });

    const unifiedHeaders = {
      host: "mcp.debugbundle.com",
      "x-forwarded-host": "mcp.debugbundle.com",
      "x-forwarded-proto": "https",
      "x-debugbundle-surface": "openai-mcp"
    };

    // RFC 9728 path-suffixed metadata on /.well-known/oauth-protected-resource/mcp
    const pathPrm = await app.inject({
      method: "GET",
      url: "/.well-known/oauth-protected-resource/mcp",
      headers: unifiedHeaders
    });
    expect(pathPrm.statusCode).toBe(200);
    expect(pathPrm.json()).toMatchObject({
      resource: UNIFIED_MCP_ENDPOINT,
      authorization_servers: [OPENAI_MCP_ISSUER],
      bearer_methods_supported: ["header"]
    });

    // Custom OAuth token on /mcp succeeds with project subset enforcement
    const oauthCall = await app.inject({
      method: "POST",
      url: "/mcp",
      headers: {
        ...unifiedHeaders,
        accept: MCP_ACCEPT,
        authorization: `Bearer ${OAUTH_SCOPED_TOKEN}`
      },
      payload: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "list_projects", arguments: {} }
      }
    });
    expect(oauthCall.statusCode).toBe(200);
    expect(oauthCall.json().result.structuredContent.projects).toHaveLength(1);
    expect(openAiVerifyMock).not.toHaveBeenCalled();

    // Scoped member token bypasses /v1 route guard and works on /mcp
    const memberCall = await app.inject({
      method: "POST",
      url: "/mcp",
      headers: {
        ...unifiedHeaders,
        accept: MCP_ACCEPT,
        authorization: `Bearer ${MEMBER_SCOPED_TOKEN}`
      },
      payload: {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "list_projects", arguments: {} }
      }
    });
    expect(memberCall.statusCode).toBe(200);
    expect(memberCall.json().result.structuredContent.projects).toHaveLength(1);

    // Single-project agent token works on /mcp with 5-tool catalog
    const agentCall = await app.inject({
      method: "POST",
      url: "/mcp",
      headers: {
        ...unifiedHeaders,
        accept: MCP_ACCEPT,
        authorization: `Bearer ${AGENT_TOKEN}`
      },
      payload: {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "agent_project_summary", arguments: { projectId: PROJECT_A } }
      }
    });
    expect(agentCall.statusCode).toBe(200);
    expect(agentCall.json().result.structuredContent).toEqual({
      project: { project_id: PROJECT_A, name: "Checkout API" }
    });

    // OpenAI JWT still dispatches to the OpenAI verifier
    const openAiCall = await app.inject({
      method: "POST",
      url: "/mcp",
      headers: {
        ...unifiedHeaders,
        accept: MCP_ACCEPT,
        authorization: "Bearer eyJ.valid.openai"
      },
      payload: {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "list_projects", arguments: {} }
      }
    });
    expect(openAiCall.statusCode).toBe(200);
    expect(openAiVerifyMock).toHaveBeenCalledWith("eyJ.valid.openai");
    expect(openAiCall.json().result.structuredContent.projects).toHaveLength(2);

    // Project write-only token is rejected with unified resource_metadata challenge
    const projectTok = await app.inject({
      method: "POST",
      url: "/mcp",
      headers: {
        ...unifiedHeaders,
        accept: MCP_ACCEPT,
        authorization: "Bearer dbundle_proj_secret"
      },
      payload: { jsonrpc: "2.0", id: 5, method: "tools/list", params: {} }
    });
    expect(projectTok.statusCode).toBe(401);
    expect(projectTok.headers["www-authenticate"]).toBe(
      `Bearer resource_metadata="${UNIFIED_MCP_RESOURCE_METADATA_URL}"`
    );
  });
});
