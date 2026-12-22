import { describe, expect, it, vi } from "vitest";
import { createServer, request as httpRequest } from "node:http";
import { once } from "node:events";
import { BundleV1Schema } from "../../packages/shared-types/src/index.js";
import { AvailabilityMaintenanceWindowSchema } from "../../packages/shared-types/src/availability-maintenance.js";
import { RequestRouteSuggestionsSchema } from "../../packages/shared-types/src/request-route-suggestions.js";

import { createDevMockApi } from "../../scripts/dev-mock/api.js";
import { createDevMockMiddleware, devMockEnabled } from "../../apps/web/dev-mock-plugin.js";

describe("opt-in local dashboard mocks", () => {
  it("shows maintenance history and round-trips a local window", () => {
    const api = createDevMockApi();
    const root = "/v1/operator/availability-maintenance";
    expect(api.handle("GET", root + "/access-status").body).toEqual({ status: "ready" });
    const read = () =>
      AvailabilityMaintenanceWindowSchema.array().parse(
        (api.handle("GET", root).body as { windows: unknown }).windows
      );
    expect(read()[0]?.ended_at).toBeTruthy();
    const input = {
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      reason: "Demo work"
    };
    expect(api.handle("POST", root, input).status).toBe(201);
    const active = read()[0]!;
    expect(active.reason).toBe(input.reason);
    expect(api.handle("POST", root, input).status).toBe(409);
    expect(api.handle("POST", root + "/" + active.id + "/end", {}).status).toBe(200);
    expect(read()[0]?.ended_at).toBeTruthy();
    api.handle("POST", "/v1/auth/logout");
    expect(api.handle("GET", root).status).toBe(401);
  });

  it("shows project-specific 404 evidence and respects the current capture policy", () => {
    const api = createDevMockApi();
    const root = "/v1/projects/00000000-0000-4000-8000-000000000001/capture-policy";
    const path = root + "/404-suggestions";
    const read = () => RequestRouteSuggestionsSchema.parse(api.handle("GET", path).body);
    expect(read().suggestions[0]).toMatchObject({ method: "GET", already_promoted: false });
    expect(api.handle("PATCH", root, { immediate_client_error_statuses: [404] }).status).toBe(200);
    expect(read().suggestions[0]?.already_promoted).toBe(true);
    expect(api.handle("PATCH", root, { capture_request_events: null }).status).toBe(200);
    expect(read()).toEqual({ coverage: "limited", suggestions: [] });
    expect(api.handle("GET", path.replace("000001/", "000002/")).body).toEqual(read());
    expect(api.handle("GET", "/v1/projects/missing/capture-policy/404-suggestions").status).toBe(
      404
    );
    api.handle("POST", "/v1/auth/logout");
    expect(api.handle("GET", path).status).toBe(401);
  });

  it("requires development serve mode and rejects production startup", () => {
    expect(devMockEnabled("serve", "development", {})).toBe(false);
    expect(devMockEnabled("serve", "development", { DEBUGBUNDLE_DEV_MOCK: "true" })).toBe(true);
    expect(devMockEnabled("build", "production", { DEBUGBUNDLE_DEV_MOCK: "true" })).toBe(false);
    expect(
      devMockEnabled("build", "production", {
        DEBUGBUNDLE_DEV_MOCK: "true",
        NODE_ENV: "production"
      })
    ).toBe(false);
    expect(devMockEnabled("serve", "staging", { DEBUGBUNDLE_DEV_MOCK: "true" })).toBe(false);
    expect(() =>
      devMockEnabled("serve", "development", {
        DEBUGBUNDLE_DEV_MOCK: "true",
        NODE_ENV: "production"
      })
    ).toThrow("production");
  });

  it("populates the dashboard and paginates filtered records consistently", () => {
    const api = createDevMockApi("stress");
    const projects = api.handle("GET", "/v1/projects");
    expect(projects.status).toBe(200);
    expect(projects.body).toHaveProperty("projects.0.name", "SayCheese");
    const page = api.handle(
      "GET",
      "/v1/incidents?project_id=00000000-0000-4000-8000-000000000001&status=open&limit=10"
    );
    expect(page.body).toMatchObject({ total_count: 13, total_pages: 2, next_cursor: "10" });
    expect(
      api.handle(
        "GET",
        "/v1/incidents?status=active&project_id=00000000-0000-4000-8000-000000000001&limit=20"
      ).body
    ).toMatchObject({ total_count: 13, total_pages: 1 });
    expect(
      api.handle("GET", "/v1/incidents?project_id=00000000-0000-4000-8000-000000000002").body
    ).toMatchObject({
      total_count: 7
    });
    const summary = api.handle("GET", "/v1/incidents/trends?timezone=Europe%2FLjubljana");
    expect(summary.body).toMatchObject({
      today: 24,
      projects: [{ count: 14 }, { count: 7 }, { count: 3 }],
      week: { active_delta: -4 }
    });
    expect(summary.body).toHaveProperty("month_days", expect.any(Array));
    const series = summary.body as { days: unknown[]; month_days: unknown[] };
    expect(series.month_days.length).toBeGreaterThan(series.days.length);
    expect(series.month_days.slice(-7)).toEqual(series.days);
    api.handle("POST", "/v1/incidents/inc_long/resolve");
    expect(api.handle("GET", "/v1/incidents/trends").body).toMatchObject({
      today: 24,
      week: { active_delta: -5 }
    });
    expect(api.handle("GET", "/v1/incidents?limit=wat").status).toBe(400);
  });

  it("keeps the demo activity on the local day across midnight and preserves simulated status edits", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-11-27T22:59:50Z"));
      const api = createDevMockApi("stress");
      api.handle("POST", "/v1/incidents/inc_long/resolve");
      vi.setSystemTime(new Date("2026-11-27T23:01:00Z"));
      expect(
        api.handle("GET", "/v1/incidents/trends?timezone=Europe%2FLjubljana").body
      ).toMatchObject({
        today: 24,
        active: 22,
        projects: [{ count: 14 }, { count: 7 }, { count: 3 }]
      });
      expect(api.handle("GET", "/v1/incidents/inc_long").body).toMatchObject({
        incident: { status: "resolved", first_seen_at: "2026-11-27T23:01:00.000Z" }
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("supports incident, alert, health and delivery mutations in memory only", () => {
    const api = createDevMockApi("stress");
    expect(api.handle("POST", "/v1/incidents/inc_long/resolve").status).toBe(200);
    expect(api.handle("GET", "/v1/incidents/inc_long").body).toHaveProperty(
      "incident.status",
      "resolved"
    );
    expect(api.handle("PATCH", "/v1/alerts/alert_0", { is_enabled: false }).status).toBe(200);
    expect(
      api.handle("GET", "/v1/alerts?project_id=00000000-0000-4000-8000-000000000001").body
    ).toHaveProperty("alerts.0.is_enabled", false);
    expect(
      api.handle(
        "POST",
        "/v1/projects/00000000-0000-4000-8000-000000000001/github/deliveries/gdd_0/retry"
      ).body
    ).toHaveProperty("delivery.status", "retrying");
    expect(
      api.handle(
        "PATCH",
        "/v1/projects/00000000-0000-4000-8000-000000000001/availability-checks/10000000-0000-4000-8000-000000000002",
        { enabled: false }
      ).status
    ).toBe(200);
    expect(
      api.handle("GET", "/v1/projects/00000000-0000-4000-8000-000000000001/availability-checks")
        .body
    ).toHaveProperty("checks.1.enabled", false);
    expect(createDevMockApi().handle("GET", "/v1/alerts").body).toHaveProperty(
      "alerts.0.is_enabled",
      true
    );
  });

  it("does not pretend unsupported operations succeeded or accept invalid mutations", () => {
    const api = createDevMockApi();
    expect(api.handle("GET", "/v1/unknown").status).toBe(501);
    expect(api.handle("POST", "/v1/alerts", "invalid").status).toBe(400);
    expect(api.handle("PATCH", "/v1/alerts/missing", { is_enabled: false }).status).toBe(404);
    expect(
      api.handle(
        "POST",
        "/v1/projects/00000000-0000-4000-8000-000000000001/github/deliveries/missing/retry"
      ).status
    ).toBe(404);
  });

  it("handles local HTTP reads and edits, rejects foreign origins and never forwards mock routes", async () => {
    const middleware = createDevMockMiddleware();
    const server = createServer((req, res) =>
      middleware(req, res, () => {
        res.writeHead(418);
        res.end();
      })
    );
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing test server port");
    const origin = `http://127.0.0.1:${address.port}`;
    try {
      expect((await fetch(`${origin}/v1/auth/session`)).status).toBe(200);
      const update = await fetch(`${origin}/v1/alerts/alert_0`, {
        method: "PATCH",
        headers: { origin },
        body: JSON.stringify({ is_enabled: false })
      });
      expect(update.status).toBe(200);
      expect(await update.json()).toHaveProperty("alert.is_enabled", false);
      expect((await fetch(`${origin}/v1/unknown`)).status).toBe(501);
      expect((await fetch(`${origin}/v1`)).status).toBe(501);
      expect(
        (await fetch(`${origin}/v1/alerts`, { headers: { origin: "https://example.test" } })).status
      ).toBe(403);
      // Native HTTP preserves the Host header; fetch may replace it with the URL host.
      const invalidHostStatus = await new Promise<number | undefined>((resolve, reject) => {
        const req = httpRequest(
          `${origin}/v1/alerts`,
          { headers: { host: "localhost.example.test" } },
          (res) => {
            res.resume();
            resolve(res.statusCode);
          }
        );
        req.on("error", reject);
        req.end();
      });
      expect(invalidHostStatus).toBe(403);
      expect(
        (await fetch(`${origin}/v1/alerts`, { method: "POST", body: "invalid JSON" })).status
      ).toBe(400);
      expect(
        (await fetch(`${origin}/v1/alerts`, { method: "POST", body: "x".repeat(65537) })).status
      ).toBe(400);
      expect((await fetch(`${origin}/dashboard`)).status).toBe(418);
      const offers = await fetch(`${origin}/v2/offers/operator/programmes`);
      expect(offers.status).toBe(200);
      expect(offers.headers.get("content-type")).toContain("application/json");
      expect((await fetch(`${origin}/v2/offers/unknown`)).status).toBe(503);
      expect(
        (
          await fetch(`${origin}/v2/offers/operator/programmes`, {
            headers: { origin: "https://foreign.example" }
          })
        ).status
      ).toBe(403);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      );
    }
  });

  it("can create records after deleting every existing record", () => {
    const api = createDevMockApi();
    for (const id of ["alert_0", "alert_1", "alert_2"]) api.handle("DELETE", `/v1/alerts/${id}`);
    expect(
      api.handle("POST", "/v1/alerts", {
        project_id: "00000000-0000-4000-8000-000000000001",
        config: { to: "demo@example.test" }
      }).body
    ).toHaveProperty("alert.channel", "email");
  });

  it("serves schema-valid synthetic incident artifacts", () => {
    const api = createDevMockApi("stress");
    const bundle = BundleV1Schema.parse(api.handle("GET", "/v1/incidents/inc_normal/bundle").body);
    expect(bundle.project.id).toBe("00000000-0000-4000-8000-000000000001");
    expect(bundle.verification.synthetic).toBe(true);
    expect(api.handle("GET", "/v1/incidents/inc_normal/reproduction").body).toMatchObject({
      possible: false
    });
    const improvement = BundleV1Schema.parse(
      api.handle(
        "GET",
        "/v1/projects/00000000-0000-4000-8000-000000000001/improvements/imp_0/bundle"
      ).body
    );
    expect(improvement.bundle_type).toBe("improvement");
    expect(
      api.handle(
        "GET",
        "/v1/projects/00000000-0000-4000-8000-000000000002/improvements/imp_0/bundle"
      ).status
    ).toBe(404);
  });

  it("serves synthetic project logos and supports upload, refresh, and removal in dev-mock", async () => {
    const api = createDevMockApi("storefront");
    const projectId = "00000000-0000-4000-8000-000000000001";
    const initialIcon = api.handle("GET", `/v1/projects/${projectId}/icon`);
    expect(initialIcon.status).toBe(200);
    expect(initialIcon.headers?.["content-type"]).toBe("image/png");
    expect(initialIcon.body).toBeInstanceOf(Uint8Array);

    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d
    ]);
    const uploaded = api.handle("POST", `/v1/projects/${projectId}/icon`, pngHeader);
    expect(uploaded.status).toBe(200);
    expect(uploaded.body).toHaveProperty("project.icon_source", "custom");

    const refreshed = api.handle("POST", `/v1/projects/${projectId}/icon/refresh`);
    expect(refreshed.status).toBe(200);
    expect(refreshed.body).toMatchObject({ saved: true, project: { icon_source: "favicon" } });

    const removed = api.handle("DELETE", `/v1/projects/${projectId}/icon`);
    expect(removed.status).toBe(200);
    expect(removed.body).toMatchObject({ project: { icon_url: null, icon_source: null } });
    expect(api.handle("GET", `/v1/projects/${projectId}/icon`).status).toBe(404);
  });
});
