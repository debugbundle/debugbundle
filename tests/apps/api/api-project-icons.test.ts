import { describe, expect, it, vi } from "vitest";

import { buildPublicOpenApiSpec } from "../../../apps/api/src/openapi.ts";
import { createApiServer } from "../../../apps/api/src/server.ts";
import {
  buildProjectIconUrl,
  MAX_PROJECT_ICON_UPLOAD_BYTES
} from "../../../packages/shared-types/src/index.js";
import type { ProjectIconMetadata } from "../../../packages/storage/src/project-icon-service.js";
import { mockedObject } from "../../helpers/vitest.ts";

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
]);

type ApiDeps = Parameters<typeof createApiServer>[0];

const PROJECT_ID = "00000000-0000-4000-8000-000000000123";

function createProjectIconTestHarness(
  overrides: {
    role?: "owner" | "admin" | "member" | "viewer";
    suspended?: boolean;
    initialMetadata?: Partial<ProjectIconMetadata>;
    storedObject?: Buffer | null;
    googleResponse?: () => Response;
    directResponse?: (url: string) => Response;
  } = {}
) {
  let metadata: ProjectIconMetadata = {
    project_id: PROJECT_ID,
    website_url: "https://acme.example.com",
    icon_object_key: null,
    icon_content_type: null,
    icon_source: null,
    icon_updated_at: null,
    ...overrides.initialMetadata
  };
  const objects = new Map<string, { body: Buffer; contentType: string }>();
  if (metadata.icon_object_key && overrides.storedObject) {
    objects.set(metadata.icon_object_key, {
      body: overrides.storedObject,
      contentType: metadata.icon_content_type ?? "image/png"
    });
  }

  const createAuditLog = vi.fn().mockResolvedValue(undefined);
  const putObject = vi.fn(
    async (input: { key: string; body: string | Buffer; contentType: string }) => {
      objects.set(input.key, {
        body: Buffer.isBuffer(input.body) ? input.body : Buffer.from(input.body),
        contentType: input.contentType
      });
    }
  );
  const deleteObject = vi.fn(async (input: { key: string }) => {
    objects.delete(input.key);
  });
  const getObject = vi.fn(async (input: { key: string }) => {
    const entry = objects.get(input.key);
    if (!entry) throw new Error("not_found");
    return entry.body;
  });

  const buildProjectRecord = () => ({
    project_id: metadata.project_id,
    organization_id: "org_123",
    owner_user_id: "usr_123",
    owner_email: "owner@example.com",
    relationship: "owned" as const,
    sharing_state: "private" as const,
    effective_role: overrides.role ?? ("owner" as const),
    shared_access_suspended: overrides.suspended ?? false,
    name: "Acme App",
    slug: "acme-app",
    environment_default: "production",
    color_tag: "blue" as const,
    website_url: metadata.website_url,
    icon_url:
      metadata.icon_object_key !== null
        ? buildProjectIconUrl(metadata.project_id, metadata.icon_updated_at)
        : metadata.website_url !== null && metadata.icon_updated_at === null
          ? buildProjectIconUrl(metadata.project_id, null)
          : null,
    icon_source: metadata.icon_source,
    icon_updated_at: metadata.icon_updated_at,
    organization_plan: "team" as const,
    metrics: {
      open_incidents: 0,
      regressed_incidents: 0,
      attention_incidents_today: 0,
      opened_incidents_today: 0,
      opened_incidents_month: 0,
      monthly_bundle_requests: 0,
      monthly_raw_ingested_events: 0,
      retained_bundles: 0,
      monthly_alert_deliveries: 0
    },
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z"
  });

  const app = createApiServer({
    ingestionPersistence: { persistAndEnqueue: vi.fn() },
    ingestionMetadata: { resolveProjectByTokenHash: vi.fn() },
    memberAuth: mockedObject<ApiDeps["memberAuth"]>({
      resolveMemberByTokenHash: vi.fn().mockResolvedValue({
        member_id: "usr_123",
        organization_id: "org_123",
        role: overrides.role === "member" || overrides.role === "viewer" ? "member" : "owner"
      })
    }),
    tokenManagement: mockedObject<ApiDeps["tokenManagement"]>({
      listProjectTokensForOrganization: vi.fn().mockResolvedValue([]),
      createProjectTokenForOrganization: vi.fn().mockResolvedValue(null),
      revokeProjectTokenForOrganization: vi.fn().mockResolvedValue(null),
      listMemberTokensForOrganization: vi.fn().mockResolvedValue([]),
      createMemberTokenForOrganization: vi.fn().mockResolvedValue(null),
      revokeMemberTokenForOrganization: vi.fn().mockResolvedValue(null)
    }),
    incidentRetrieval: {
      listIncidentsForOrganization: vi.fn().mockResolvedValue([]),
      getIncidentForOrganization: vi.fn().mockResolvedValue(null),
      listIncidentLogsForOrganization: vi.fn().mockResolvedValue([]),
      listServicesForOrganization: vi.fn().mockResolvedValue([])
    },
    objectStoreReader: { getObject },
    objectStoreWriter: { putObject, deleteObject },
    auditLogging: { createAuditLog },
    webhookDelivery: {
      listDeliveriesForWebhookInOrganization: vi.fn().mockResolvedValue({ deliveries: [] })
    },
    projectIconFetchOptions: {
      googleFetcher: (async () =>
        overrides.googleResponse?.() ?? new Response(null, { status: 404 })) as typeof fetch,
      directFetcher: async (url) =>
        overrides.directResponse?.(url) ?? new Response(null, { status: 404 })
    },
    projectManagement: mockedObject<NonNullable<ApiDeps["projectManagement"]>>({
      listProjectsForUser: vi.fn(async () => [buildProjectRecord()]),
      createProjectForUser: vi.fn(async (input) => {
        metadata = {
          ...metadata,
          website_url: input.website_url ?? null
        };
        return buildProjectRecord();
      }),
      updateProjectForUser: vi.fn(async (input) => {
        if (input.website_url !== undefined) {
          metadata = { ...metadata, website_url: input.website_url };
        }
        return buildProjectRecord();
      }),
      deleteProjectForUser: vi.fn().mockResolvedValue(null),
      resolveProjectAccessForUser: vi.fn().mockResolvedValue({
        project_id: PROJECT_ID,
        organization_id: "org_123",
        effective_role: overrides.role ?? "owner",
        relationship: overrides.suspended ? "shared" : "owned",
        shared_access_suspended: overrides.suspended ?? false
      }),
      getProjectIconMetadata: vi.fn(async () => ({ ...metadata })),
      saveProjectIconMetadata: vi.fn(async (input) => {
        metadata = {
          ...metadata,
          icon_object_key: input.icon_object_key,
          icon_content_type: input.icon_content_type,
          icon_source: input.icon_source,
          icon_updated_at: input.icon_updated_at
        };
        return { ...metadata };
      }),
      clearProjectIconMetadata: vi.fn(async (input) => {
        metadata = {
          ...metadata,
          icon_object_key: null,
          icon_content_type: null,
          icon_source: null,
          icon_updated_at: input.icon_updated_at
        };
        return { ...metadata };
      })
    })
  });

  return {
    app,
    objects,
    createAuditLog,
    putObject,
    deleteObject,
    getMetadata: () => metadata
  };
}

const AUTH_HEADERS = { authorization: "Bearer dbundle_mem_test" };

describe("api project website URL and icon routes", () => {
  it("normalizes valid website_url on create/update and rejects unsafe URLs", async () => {
    const { app } = createProjectIconTestHarness({
      googleResponse: () =>
        new Response(VALID_PNG, { status: 200, headers: { "content-type": "image/png" } })
    });

    const created = await app.inject({
      method: "POST",
      url: "/v1/projects",
      headers: AUTH_HEADERS,
      payload: {
        name: "Acme App",
        slug: "acme-app",
        website_url: "acme.example.com/"
      }
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().project.website_url).toBe("https://acme.example.com");

    const invalidCreate = await app.inject({
      method: "POST",
      url: "/v1/projects",
      headers: AUTH_HEADERS,
      payload: {
        name: "Local App",
        slug: "local-app",
        website_url: "http://127.0.0.1"
      }
    });
    expect(invalidCreate.statusCode).toBe(400);

    const cleared = await app.inject({
      method: "PATCH",
      url: `/v1/projects/${PROJECT_ID}`,
      headers: AUTH_HEADERS,
      payload: { website_url: null }
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().project.website_url).toBeNull();
  });

  it("serves stored icons with security headers, performs lazy one-time fetch, and blocks suspended shared access", async () => {
    const lazyHarness = createProjectIconTestHarness({
      googleResponse: () =>
        new Response(VALID_PNG, { status: 200, headers: { "content-type": "image/png" } })
    });

    const lazyRes = await lazyHarness.app.inject({
      method: "GET",
      url: `/v1/projects/${PROJECT_ID}/icon`,
      headers: AUTH_HEADERS
    });
    expect(lazyRes.statusCode).toBe(200);
    expect(lazyRes.headers["content-type"]).toBe("image/png");
    expect(lazyRes.headers["x-content-type-options"]).toBe("nosniff");
    expect(lazyRes.headers["content-security-policy"]).toBe("default-src 'none'; sandbox");
    expect(lazyRes.headers["cache-control"]).toBe("private, max-age=86400");
    expect(lazyRes.rawPayload.equals(VALID_PNG)).toBe(true);
    expect(lazyHarness.getMetadata().icon_source).toBe("favicon");

    const suspendedHarness = createProjectIconTestHarness({
      suspended: true,
      initialMetadata: {
        icon_object_key: `project-icons/${PROJECT_ID}/icon`,
        icon_content_type: "image/png",
        icon_source: "custom",
        icon_updated_at: "2026-12-22T00:00:00.000Z"
      },
      storedObject: VALID_PNG
    });
    const suspendedRes = await suspendedHarness.app.inject({
      method: "GET",
      url: `/v1/projects/${PROJECT_ID}/icon`,
      headers: AUTH_HEADERS
    });
    expect(suspendedRes.statusCode).toBe(403);
  });

  it("handles custom icon upload, validation, size limits, role gates, refresh, and removal with audit logs", async () => {
    const ownerHarness = createProjectIconTestHarness();

    // Valid PNG upload
    const uploaded = await ownerHarness.app.inject({
      method: "POST",
      url: `/v1/projects/${PROJECT_ID}/icon`,
      headers: { ...AUTH_HEADERS, "content-type": "image/png" },
      payload: VALID_PNG
    });
    expect(uploaded.statusCode).toBe(200);
    expect(uploaded.json().project.icon_source).toBe("custom");
    expect(uploaded.json().project.icon_url).toContain(`/v1/projects/${PROJECT_ID}/icon?v=`);
    expect(ownerHarness.createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "project.icon_uploaded",
        target_id: PROJECT_ID,
        status: "success"
      })
    );

    // Spoofed SVG with image/png header rejected
    const spoofed = await ownerHarness.app.inject({
      method: "POST",
      url: `/v1/projects/${PROJECT_ID}/icon`,
      headers: { ...AUTH_HEADERS, "content-type": "image/png" },
      payload: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>")
    });
    expect(spoofed.statusCode).toBe(400);

    // Oversized > 2 MB rejected with 413 (SEC-02)
    const tooLarge = await ownerHarness.app.inject({
      method: "POST",
      url: `/v1/projects/${PROJECT_ID}/icon`,
      headers: { ...AUTH_HEADERS, "content-type": "image/png" },
      payload: Buffer.concat([VALID_PNG, Buffer.alloc(MAX_PROJECT_ICON_UPLOAD_BYTES)])
    });
    expect(tooLarge.statusCode).toBe(413);

    // Refresh requires website_url
    const noWebsiteHarness = createProjectIconTestHarness({
      initialMetadata: { website_url: null }
    });
    const missingWebsiteRes = await noWebsiteHarness.app.inject({
      method: "POST",
      url: `/v1/projects/${PROJECT_ID}/icon/refresh`,
      headers: AUTH_HEADERS
    });
    expect(missingWebsiteRes.statusCode).toBe(400);
    expect(missingWebsiteRes.json().error).toBe("website_url_required");

    // Refresh replaces icon when site returns one and audits action
    const refreshHarness = createProjectIconTestHarness({
      googleResponse: () =>
        new Response(VALID_PNG, { status: 200, headers: { "content-type": "image/png" } })
    });
    const refreshed = await refreshHarness.app.inject({
      method: "POST",
      url: `/v1/projects/${PROJECT_ID}/icon/refresh`,
      headers: AUTH_HEADERS
    });
    expect(refreshed.statusCode).toBe(200);
    expect(refreshed.json().saved).toBe(true);
    expect(refreshed.json().project.icon_source).toBe("favicon");
    expect(refreshHarness.createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "project.icon_refreshed", status: "success" })
    );

    // Delete removes object, clears icon_url, and audits action
    const deleted = await ownerHarness.app.inject({
      method: "DELETE",
      url: `/v1/projects/${PROJECT_ID}/icon`,
      headers: AUTH_HEADERS
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json().project.icon_url).toBeNull();
    expect(deleted.json().project.icon_source).toBeNull();
    expect(ownerHarness.deleteObject).toHaveBeenCalledWith({
      key: `project-icons/${PROJECT_ID}/icon`
    });
    expect(ownerHarness.createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "project.icon_removed", status: "success" })
    );

    // Member role cannot upload, refresh, or remove icons (SEC-25)
    const memberHarness = createProjectIconTestHarness({ role: "member" });
    expect(
      (
        await memberHarness.app.inject({
          method: "POST",
          url: `/v1/projects/${PROJECT_ID}/icon`,
          headers: { ...AUTH_HEADERS, "content-type": "image/png" },
          payload: VALID_PNG
        })
      ).statusCode
    ).toBe(403);
    expect(
      (
        await memberHarness.app.inject({
          method: "POST",
          url: `/v1/projects/${PROJECT_ID}/icon/refresh`,
          headers: AUTH_HEADERS
        })
      ).statusCode
    ).toBe(403);
    expect(
      (
        await memberHarness.app.inject({
          method: "DELETE",
          url: `/v1/projects/${PROJECT_ID}/icon`,
          headers: AUTH_HEADERS
        })
      ).statusCode
    ).toBe(403);
  });

  it("documents all four project icon routes in the public OpenAPI spec", () => {
    const spec = buildPublicOpenApiSpec() as {
      paths: Record<string, Record<string, unknown>>;
    };
    expect(spec.paths["/v1/projects/{id}/icon"]).toHaveProperty("get");
    expect(spec.paths["/v1/projects/{id}/icon"]).toHaveProperty("post");
    expect(spec.paths["/v1/projects/{id}/icon"]).toHaveProperty("delete");
    expect(spec.paths["/v1/projects/{id}/icon/refresh"]).toHaveProperty("post");
  });
});
