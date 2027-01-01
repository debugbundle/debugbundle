import { describe, expect, it, vi } from "vitest";
import { createDevMockApi } from "../../scripts/dev-mock/api.js";
import {
  AlertGroupListResponseSchema,
  AlertGroupResponseSchema,
  AlertListResponseSchema
} from "../../packages/alert-client/src/index.js";
import {
  AnalyticsUsageSeriesSchema,
  BundleV1Schema,
  interpretBundleEvidence
} from "../../packages/shared-types/src/index.js";
import {
  IncidentContextSchema,
  LogsResponseSchema
} from "../../packages/retrieval-client/src/index.js";

const project = "00000000-0000-4000-8000-000000000001";
const checkout = "de1fe088-feff-5eab-8984-78ee55ceae30";
const path = "/v1/incidents/" + checkout;

describe("default Storefront preview", () => {
  it("uses the recording projects and matching, scoped checkout evidence", () => {
    const api = createDevMockApi();
    const read = (url: string) => api.handle("GET", url).body;
    expect(read("/v1/projects")).toMatchObject({
      projects: [
        { name: "Storefront", slug: "storefront" },
        { name: "Merchant Portal" },
        { name: "Fulfilment API" }
      ]
    });
    expect(read(path)).toMatchObject({
      incident: { project_id: project, occurrence_count: 18, status: "open" }
    });
    const bundle = BundleV1Schema.parse(read(path + "/bundle"));
    expect(bundle).toMatchObject({
      verification: { synthetic: true },
      project: { id: project, slug: "storefront" },
      summary: { first_application_frame: { file: "src/checkout.ts", line: 42 } },
      context: {
        request: {
          method: "POST",
          path: "/checkout",
          headers: { authorization: "[REDACTED]" },
          body: { shipping_country: "DE" }
        },
        response: { status_code: 500 }
      }
    });
    expect(read(path + "/reproduction")).toEqual(bundle.reproduction);
    expect(bundle.reproduction.possible).toBe(true);
    expect(interpretBundleEvidence(bundle)).toMatchObject({
      status: "observed",
      retained_event_count: 18,
      recovery: "persisted"
    });
    IncidentContextSchema.parse(read(path + "/context"));
    const logs = LogsResponseSchema.parse(read("/v1/logs?incident_id=" + checkout));
    expect(logs.logs).toMatchObject([{ level: "warn" }]);
    expect(read("/v1/logs?incident_id=" + checkout + "&level=error")).toMatchObject({ logs: [] });
    const impact = "/v1/analytics/incidents/" + checkout + "/impact?project_id=";
    expect(read(impact + project)).toMatchObject({ affected_sessions: 12 });
    expect(api.handle("GET", impact + project.replace(/1$/, "2")).status).toBe(404);
    expect(
      api.handle("GET", path + "/bundle?project_id=" + project.replace(/1$/, "2")).status
    ).toBe(404);
  });
  it("keeps all incident bundles valid and honours the chosen project", () => {
    const api = createDevMockApi();
    const { incidents } = api.handle("GET", "/v1/incidents?limit=100").body as {
      incidents: { incident_id: string; project_id: string }[];
    };
    expect(incidents).toHaveLength(10);
    for (const incident of incidents) {
      const root = "/v1/incidents/" + incident.incident_id;
      const body = BundleV1Schema.parse(api.handle("GET", root + "/bundle").body);
      expect(body.project.id).toBe(incident.project_id);
      expect(body.verification.synthetic).toBe(true);
      IncidentContextSchema.parse(api.handle("GET", root + "/context").body);
    }
  });
  it("preserves simulated edits when the demo clock advances and resets on restart", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-11T12:15:00Z"));
      const api = createDevMockApi();
      const trends = "/v1/incidents/trends?timezone=Europe%2FLjubljana";
      expect(api.handle("GET", trends).body).toMatchObject({
        active: 6,
        today: 8,
        regressed: 1,
        projects: [{ count: 4 }, { count: 2 }, { count: 2 }]
      });
      api.handle("POST", path + "/resolve");
      vi.advanceTimersByTime(86400000);
      expect(api.handle("GET", trends).body).toMatchObject({ active: 5, today: 8 });
      expect(api.handle("GET", path).body).toMatchObject({
        incident: { status: "resolved", resolved_at: "2026-12-11T12:15:00.000Z" }
      });
      expect(createDevMockApi().handle("GET", path).body).toMatchObject({
        incident: { status: "open" }
      });
    } finally {
      vi.useRealTimers();
    }
  });
  it("serves the owner picture locally and only while signed in", () => {
    const api = createDevMockApi();
    const url = "/v1/account/avatar";
    expect(api.handle("GET", "/v1/auth/session").body).toMatchObject({
      session: { avatar_url: url }
    });
    expect(api.handle("GET", "/v1/projects/" + project + "/members").body).toHaveProperty(
      "members.0.avatar_url",
      url
    );
    const picture = api.handle("GET", url);
    expect(picture.headers?.["content-type"]).toBe("image/jpeg");
    expect(picture.body).toBeInstanceOf(Uint8Array);
    expect(Array.from((picture.body as Uint8Array).slice(0, 3))).toEqual([255, 216, 255]);
    api.handle("POST", "/v1/auth/logout");
    expect(api.handle("GET", url).status).toBe(401);
  });
  it("matches the sample traffic totals over 30 days", () => {
    const api = createDevMockApi();
    const series = AnalyticsUsageSeriesSchema.parse(
      api.handle(
        "GET",
        "/v1/analytics/series?project_id=" + project + "&last=30d&to=2026-11-29T12:00:00.000Z"
      ).body
    );
    for (const key of ["sessions", "active_visitors", "pageviews", "conversions"] as const) {
      expect(series.points.reduce((sum, p) => sum + (p[key] ?? 0), 0)).toBe(
        { sessions: 500, active_visitors: 420, pageviews: 1420, conversions: 82 }[key]
      );
    }
  });
  it("provides distinct, scoped alert rules and grouped delivery previews", () => {
    const api = createDevMockApi();
    const parsedAlerts = AlertListResponseSchema.parse(
      api.handle("GET", "/v1/alerts?project_id=" + project).body
    );
    expect(parsedAlerts.alerts.map((rule) => rule.channel)).toEqual(["email", "slack", "webhook"]);
    expect(parsedAlerts.alerts.map((rule) => rule.condition_type)).toEqual([
      "new_incident",
      "incident_regressed",
      "security_finding"
    ]);
    for (const rule of parsedAlerts.alerts) {
      expect(rule.scope).not.toBeNull();
      expect(rule.scope?.covers_current_project).toBe(true);
    }
    const groups = AlertGroupListResponseSchema.parse(
      api.handle("GET", "/v1/alert-groups?project_id=" + project + "&limit=20").body
    );
    expect(groups.groups).toHaveLength(2);
    const first = groups.groups[0]!;
    const detail = AlertGroupResponseSchema.parse(
      api.handle(
        "GET",
        `/v1/alert-groups/${first.kind}/${first.group_id}?project_id=${project}&limit=20`
      ).body
    );
    expect(detail.members).toHaveLength(2);
  });
});
