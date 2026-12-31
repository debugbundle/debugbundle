import { incidentBundle, incidentLogs } from "./incident-bundles.js";
import { checkoutId } from "./storefront.js";
import { mockIncidentTrends } from "./incident-trends.js";
import { z } from "zod";
import { randomUUID } from "node:crypto";

import {
  createDemoIncidentClock,
  createDevMockFixtures,
  type MockRecord,
  type PreviewScenario
} from "./fixtures.js";
import {
  buildIncidentContextRecord,
  type IncidentContextIncidentRecord
} from "../../packages/storage/src/incident-context.js";
import { base } from "./base.js";
import syntheticBundle from "./bundle.json" with { type: "json" };
import { createManagementMocks } from "./management.js";
import { resolveAnalyticsTimeRange } from "../../packages/shared-types/src/analytics-query.js";
import { createAnalyticsMocks, mockUsageSeries } from "./analytics.js";
import { createBillingMocks } from "./billing.js";
import { createPublicStatusMocks } from "./public-status.js";
import { createNotificationMocks } from "./notifications.js";
import { demoService } from "./alert-coverage.js";
import { createReportMocks } from "./reports.js";
import { createImprovementReviewMocks } from "./improvement-reviews.js";
import { createReferralOfferMocks } from "./referral-offers.js";
import { createAdminAnalyticsMocks } from "./admin-analytics.js";
import { createMockMaintenance } from "./availability-maintenance.js";
import { createSecurityMock } from "./security.js";
import { ProjectWebsiteUrlSchema } from "../../packages/shared-types/src/index.js";
import { createMockCapturePolicy } from "./capture-policy.js";
import { createDevMockProjectIcons } from "./project-icons.js";
import { buildMockCaptureRuleSuggestions } from "./resource-preview.js";

export interface MockResponse {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
  /** Trusted local renderers may produce bounded binary downloads on demand. */
  resolveBody?: () => Promise<Uint8Array>;
}
const objectSchema = z.record(z.string(), z.unknown());
const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.coerce.number().int().min(0).default(0)
});
const reply = (body: unknown, status = 200): MockResponse => ({ status, body });
const missing = (): MockResponse => reply({ error: "mock_record_not_found" }, 404);

/** This is a UI simulator, never a proxy or an alternative production API. */
export function createDevMockApi(scenario: PreviewScenario = "storefront") {
  const data = createDevMockFixtures(scenario);
  const refreshIncidentClock = createDemoIncidentClock(data.incidents);
  let seedAutoIcon: ((project: MockRecord) => void) | null = null;
  const management = createManagementMocks(data, (created) => {
    seedAutoIcon?.(created);
  });
  const projectIcons = createDevMockProjectIcons(data.projects, management.isSignedIn);
  seedAutoIcon = (project) => projectIcons.seedAutoIcon(project);
  const referralOffers = createReferralOfferMocks(management.isSignedIn);
  const adminAnalytics = createAdminAnalyticsMocks(management.isSignedIn);
  const analytics = createAnalyticsMocks(data);
  const billing = createBillingMocks(data);
  const publicStatus = createPublicStatusMocks(data, management.isSignedIn);
  const notifications = createNotificationMocks(
    data,
    management.isSignedIn,
    management.hasSlackDestination
  );
  const reports = createReportMocks(data, management.isSignedIn);
  const improvementReviews = createImprovementReviewMocks(data, management.isSignedIn);
  const maintenance = createMockMaintenance(data.session.user_id, management.isSignedIn);
  const capturePolicy = createMockCapturePolicy(data.projects, management.isSignedIn);
  const security = createSecurityMock(data, management.isSignedIn, capturePolicy, notifications);
  const improvementSettings = new Map(
    data.projects.map((project) => [
      String(project["project_id"]),
      structuredClone(data.improvementSettings)
    ])
  );
  let sequence = 100;
  function filtered(
    rows: MockRecord[],
    query: URLSearchParams,
    projectId: string | null
  ): MockRecord[] {
    return rows.filter((row) => {
      if (projectId && row["project_id"] !== projectId) return false;
      for (const key of ["environment", "status", "severity", "kind"]) {
        const value = query.get(key);
        if (key === "status" && value === "active") {
          if (row["status"] !== "open" && row["status"] !== "regressed") return false;
          continue;
        }
        if (value && value !== "all" && row[key] !== value) return false;
      }
      const service = query.get("service");
      if (service && (row["service_name"] ?? row["service"]) !== service) return false;
      const search = query.get("search")?.toLowerCase();
      const title = row["title"] ?? row["name"];
      return !search || (typeof title === "string" && title.toLowerCase().includes(search));
    });
  }
  function page(
    key: string,
    rows: MockRecord[],
    query: URLSearchParams,
    projectId: string | null
  ): MockResponse {
    const parsed = pageSchema.safeParse({
      limit: query.get("limit") ?? undefined,
      cursor: query.get("cursor") ?? undefined
    });
    if (!parsed.success) return reply({ error: "invalid_mock_pagination" }, 400);
    const items = filtered(rows, query, projectId);
    const { limit, cursor } = parsed.data;
    const end = cursor + limit;
    return reply({
      [key]: items.slice(cursor, end),
      next_cursor: end < items.length ? String(end) : null,
      total_count: items.length,
      total_pages: Math.max(1, Math.ceil(items.length / limit))
    });
  }
  function crud(
    rows: MockRecord[],
    template: MockRecord,
    key: string,
    plural: string,
    idKey: string,
    id: string | undefined,
    method: string,
    payload: unknown,
    projectId: string | null
  ): MockResponse {
    const index = rows.findIndex(
      (row) => row[idKey] === id && (!projectId || row["project_id"] === projectId)
    );
    if (method === "GET")
      return id
        ? index < 0
          ? missing()
          : reply({ [key]: rows[index] })
        : reply({ [plural]: filtered(rows, new URLSearchParams(), projectId) });
    if (id && index < 0) return missing();
    if (method === "DELETE" && id) {
      rows.splice(index, 1);
      return reply({ deleted: true });
    }
    if (method !== "PATCH" && method !== "POST")
      return reply({ error: "mock_method_not_supported" }, 405);
    const parsed = objectSchema.safeParse(payload);
    if (!parsed.success || Object.keys(parsed.data).length === 0)
      return reply({ error: "invalid_mock_payload" }, 400);
    const existing = id ? rows[index] : structuredClone(template);
    if (!existing) return missing();
    // Identity fields are fixture-owned, so edits cannot move a row to another project.
    const changes = Object.fromEntries(
      Object.entries(parsed.data).filter(
        ([field]) =>
          ![
            idKey,
            "organization_id",
            "project_id",
            "created_at",
            "__proto__",
            "constructor",
            "prototype"
          ].includes(field)
      )
    );
    Object.assign(existing, changes, { updated_at: new Date().toISOString() });
    if (!id) {
      Object.assign(existing, {
        [idKey]: key === "check" ? randomUUID() : `demo_${key}_${sequence++}`,
        project_id: projectId ?? parsed.data["project_id"] ?? "00000000-0000-4000-8000-000000000001"
      });
      rows.push(existing);
    }
    return reply({ [key]: existing });
  }
  function handle(
    method: string,
    resource: string,
    payload?: unknown,
    origin = "http://localhost:5291"
  ): MockResponse {
    const url = new URL(resource, "http://localhost");
    const path = url.pathname,
      query = url.searchParams;
    const projectMatch = /^\/v1\/projects\/([^/]+)/.exec(path);
    const projectId = projectMatch?.[1] ?? query.get("project_id");
    const route = path.replace(/^\/v1\/projects\/[^/]+/, "/v1");
    const read = method === "GET";
    if (path === "/v1/projects" || path === "/v1/logs" || route.startsWith("/v1/incidents"))
      refreshIncidentClock();
    const offer = referralOffers.handle(method, path, query, payload);
    if (offer) return offer;
    const admin = adminAnalytics.handle(method, path);
    if (admin) return admin;
    const maintenanceResponse = maintenance(method, path, query, payload);
    if (maintenanceResponse) return maintenanceResponse;
    if (projectMatch?.[1] && route === "/v1/security" && method === "POST")
      return security(projectMatch[1], payload);
    const capture = capturePolicy(method, route, projectId, payload);
    if (capture) return capture;
    const review = improvementReviews.handle(method, path, query, payload);
    if (review) return review;
    const report = reports.handle(method, path, query, payload);
    if (report) return report;
    if (read && path === "/v1/organizations") return reply({ organizations: [] });
    const published = publicStatus.handle(method, path, query, payload, origin);
    if (published) return published;
    const projectIconResponse = projectIcons.handle(method, path, payload);
    if (projectIconResponse) return projectIconResponse;
    const notification = notifications.handle(method, path, query, payload);
    if (notification) return notification;
    const managed = management.handle(method, path, query, payload);
    if (managed) return managed;
    const analyzed = analytics.handle(method, path, query, payload);
    if (analyzed) return analyzed;
    const billed = billing.handle(method, path, payload, origin);
    if (billed) return billed;
    if (read && path === "/v1/incidents/trends") {
      if (!management.isSignedIn()) return reply({ error: "unauthorized" }, 401);
      try {
        return reply(
          mockIncidentTrends(
            data.incidents.filter(
              (incident) =>
                !query.has("project_id") || incident["project_id"] === query.get("project_id")
            ),
            query.get("timezone") ?? "UTC",
            new Date(),
            scenario
          )
        );
      } catch {
        return reply({ error: "invalid_query" }, 400);
      }
    }
    if (read && path === "/v1/projects")
      return reply({
        projects: data.projects.map((project) => {
          const incidents = data.incidents.filter(
            (row) => row["project_id"] === project["project_id"]
          );
          const open = incidents.filter((row) => row["status"] === "open").length;
          const regressed = incidents.filter((row) => row["status"] === "regressed").length;
          const openImprovements = data.improvements.filter(
            (row) => row["project_id"] === project["project_id"] && row["status"] === "open"
          ).length;
          return {
            ...project,
            metrics: {
              ...base.projects.metrics,
              ...objectSchema.parse(project["metrics"]),
              open_incidents: open,
              regressed_incidents: regressed,
              open_improvements: openImprovements,
              attention_incidents_today: incidents.filter((row) =>
                [row["first_seen_at"], row["regressed_at"]].some(
                  (at) =>
                    typeof at === "string" &&
                    at.slice(0, 10) === new Date().toISOString().slice(0, 10)
                )
              ).length,
              opened_incidents_today: incidents.filter(
                (row) =>
                  String(row["first_seen_at"]).slice(0, 10) ===
                  new Date().toISOString().slice(0, 10)
              ).length,
              opened_incidents_month: incidents.length,
              retained_bundles: incidents.length
            }
          };
        })
      });
    if (read && path === "/v1/services")
      return reply({
        services: [
          {
            ...demoService,
            project_id: projectId ?? "00000000-0000-4000-8000-000000000001",
            runtime: "browser",
            framework: null
          }
        ]
      });
    const project = /^\/v1\/projects\/([^/]+)$/.exec(path);
    if (project && method === "PATCH") {
      const parsedBody = objectSchema.safeParse(payload);
      if (!parsedBody.success || Object.keys(parsedBody.data).length === 0) {
        return reply({ error: "invalid_mock_payload" }, 400);
      }
      const nextPayload: Record<string, unknown> = { ...parsedBody.data };
      if ("website_url" in nextPayload) {
        const validated = ProjectWebsiteUrlSchema.nullable().safeParse(nextPayload["website_url"]);
        if (!validated.success) {
          return reply({ error: "invalid_mock_payload" }, 400);
        }
        nextPayload["website_url"] = validated.data;
      }
      const existing = data.projects.find((row) => row["project_id"] === project[1]);
      const previousWebsiteUrl = existing?.["website_url"] ?? null;
      const result = crud(
        data.projects,
        data.projects[0] ?? {},
        "project",
        "projects",
        "project_id",
        project[1],
        method,
        nextPayload,
        null
      );
      if (
        result.status === 200 &&
        existing &&
        "website_url" in nextPayload &&
        existing["website_url"] &&
        existing["website_url"] !== previousWebsiteUrl &&
        existing["icon_source"] !== "custom"
      ) {
        projectIcons.seedAutoIcon(existing);
      }
      return result;
    }
    const lists: Record<string, [string, MockRecord[]]> = {
      "/v1/incidents": ["incidents", data.incidents],
      "/v1/improvements": ["improvements", data.improvements],
      "/v1/analytics/opportunities": ["opportunities", data.opportunities],
      "/v1/analytics/bundles": ["bundles", data.bundles]
    };
    const list = lists[route];
    if (read && list) return page(list[0], list[1], query, projectId);
    const lifecycle = /^\/v1\/(incidents|improvements)\/([^/]+)\/(resolve|reopen|snooze)$/.exec(
      route
    );
    if (method === "POST" && lifecycle) {
      const rows: MockRecord[] = lifecycle[1] === "incidents" ? data.incidents : data.improvements;
      const key = lifecycle[1] === "incidents" ? "incident" : "improvement";
      const row = rows.find((item) => item[`${key}_id`] === lifecycle[2]);
      if (!row || (projectId && row["project_id"] !== projectId)) return missing();
      if (lifecycle[3] === "snooze") {
        const input = z.object({ snoozed_until: z.string().datetime() }).safeParse(payload);
        if (!input.success || key !== "improvement")
          return reply({ error: "invalid_mock_payload" }, 400);
        row["snoozed_until"] = input.data.snoozed_until;
      }
      row["status"] =
        lifecycle[3] === "snooze" ? "snoozed" : lifecycle[3] === "resolve" ? "resolved" : "open";
      row["resolved_at"] = lifecycle[3] === "resolve" ? new Date().toISOString() : null;
      return reply({ [key]: row });
    }
    const bulk = /^\/v1\/incidents\/(resolve|reopen)$/.exec(path);
    if (method === "POST" && bulk) {
      const parsed = z.object({ incident_ids: z.array(z.string()).max(100) }).safeParse(payload);
      if (!parsed.success) return reply({ error: "invalid_mock_payload" }, 400);
      const incidents = data.incidents.filter((row) =>
        parsed.data.incident_ids.includes(String(row["incident_id"]))
      );
      incidents.forEach((row) => {
        row["status"] = bulk[1] === "resolve" ? "resolved" : "open";
      });
      return reply({ incidents });
    }
    const suggestMatch = /^\/v1\/incidents\/([^/]+)\/capture-rule-suggestion$/.exec(route);
    if (method === "POST" && suggestMatch) {
      const incident = data.incidents.find(
        (row) =>
          row["incident_id"] === suggestMatch[1] && (!projectId || row["project_id"] === projectId)
      );
      if (!incident) return missing();
      const bundle = incidentBundle(incident);
      return reply(buildMockCaptureRuleSuggestions(incident, bundle, data.captureRules));
    }
    const createFromSuggestionMatch = /^\/v1\/incidents\/([^/]+)\/capture-rules$/.exec(route);
    if (method === "POST" && createFromSuggestionMatch) {
      const incident = data.incidents.find(
        (row) =>
          row["incident_id"] === createFromSuggestionMatch[1] &&
          (!projectId || row["project_id"] === projectId)
      );
      if (!incident) return missing();
      const parsed = objectSchema.safeParse(payload);
      if (!parsed.success) return reply({ error: "invalid_mock_payload" }, 400);
      const bundle = incidentBundle(incident);
      const { suggestions } = buildMockCaptureRuleSuggestions(incident, bundle, data.captureRules);
      const selectedId =
        typeof parsed.data["suggestion_id"] === "string" ? parsed.data["suggestion_id"] : "";
      const selected = suggestions.find((item) => item.suggestion_id === selectedId);
      if (!selected) return reply({ error: "capture_rule_suggestion_not_found" }, 404);
      const now = new Date().toISOString();
      const rule: MockRecord = {
        ...structuredClone(base.captureRules),
        ...selected.rule,
        id: `rule_${randomUUID().slice(0, 8)}`,
        project_id: String(incident["project_id"]),
        name:
          typeof parsed.data["name"] === "string" && parsed.data["name"].trim()
            ? parsed.data["name"].trim()
            : selected.rule.name,
        description:
          parsed.data["description"] !== undefined
            ? parsed.data["description"]
            : selected.rule.description,
        enabled:
          typeof parsed.data["enabled"] === "boolean"
            ? parsed.data["enabled"]
            : selected.rule.enabled,
        expires_at:
          parsed.data["expires_at"] !== undefined
            ? parsed.data["expires_at"]
            : selected.rule.expires_at,
        created_from_incident_id: String(incident["incident_id"]),
        hit_count: 0,
        last_matched_at: null,
        created_at: now,
        updated_at: now
      };
      data.captureRules.unshift(rule);
      return reply({ rule }, 201);
    }
    const contextMatch = /^\/v1\/incidents\/([^/]+)\/context$/.exec(route);
    if (read && contextMatch) {
      const incident = data.incidents.find(
        (row) =>
          row["incident_id"] === contextMatch[1] && (!projectId || row["project_id"] === projectId)
      );
      if (!incident) return missing();
      const body = incidentBundle(incident);
      return reply(
        buildIncidentContextRecord({
          incident: incident as IncidentContextIncidentRecord,
          bundle: { status: "ready", body },
          reproduction: { status: "ready", body: body.reproduction }
        })
      );
    }
    if (read && path === "/v1/logs") {
      const row = data.incidents.find(
        (item) =>
          item["incident_id"] === query.get("incident_id") &&
          (!projectId || item["project_id"] === projectId)
      );
      if (!row) return missing();
      return reply(incidentLogs(row, query.get("level")));
    }
    const detail = /^\/v1\/(incidents|improvements)\/([^/]+)(?:\/(bundle|reproduction))?$/.exec(
      route
    );
    if (read && detail) {
      const key = detail[1] === "incidents" ? "incident" : "improvement";
      const rows: MockRecord[] = key === "incident" ? data.incidents : data.improvements;
      const row = rows.find((item) => item[`${key}_id`] === detail[2]);
      if (!row || (projectId && row["project_id"] !== projectId)) return missing();
      if (key === "incident" && detail[3]) {
        const bundle = incidentBundle(row);
        return reply(detail[3] === "reproduction" ? bundle.reproduction : bundle);
      }
      if (detail[3] === "reproduction") return reply(syntheticBundle.reproduction);
      if (detail[3] === "bundle") {
        const bundle = structuredClone(syntheticBundle);
        bundle.bundle_type = "improvement";
        bundle.bundle_id = `demo_bundle_${detail[2]}`;
        bundle.captured_at = String(row["last_seen_at"] ?? row["last_detected_at"]);
        bundle.project.id = String(row["project_id"]);
        bundle.summary.title = String(row["title"]).slice(0, 180);
        bundle.context.error.message = bundle.summary.title;
        bundle.metadata.created_at = bundle.captured_at;
        bundle.metadata.updated_at = bundle.captured_at;
        return reply(bundle);
      }
      return reply({ [key]: row });
    }
    const collections: Array<[RegExp, MockRecord[], MockRecord, string, string, string]> = [
      [/^\/v1\/alerts(?:\/([^/]+))?$/, data.alerts, base.alerts, "alert", "alerts", "alert_id"],
      [
        /^\/v1\/capture-rules(?:\/([^/]+))?$/,
        data.captureRules,
        base.captureRules,
        "rule",
        "rules",
        "id"
      ],
      [
        /^\/v1\/github\/rules(?:\/([^/]+))?$/,
        data.githubRules,
        base.githubRules,
        "rule",
        "rules",
        "rule_id"
      ],
      [
        /^\/v1\/availability-checks(?:\/([^/]+))?$/,
        data.checks,
        base.checks,
        "check",
        "checks",
        "check_id"
      ]
    ];
    for (const [pattern, rows, template, key, plural, idKey] of collections) {
      const match = pattern.exec(route);
      if (!match || match[1] === "test") continue;
      const response = crud(
        rows,
        template,
        key,
        plural,
        idKey,
        match[1],
        method,
        payload,
        projectId
      );
      if (read && !match[1] && key === "check")
        return reply({
          ...(response.body as MockRecord),
          limits: {
            max_checks_per_project: 10,
            max_monitored_projects_per_organization: 10,
            max_active_checks_per_organization: 50,
            min_interval_seconds: 60,
            recommended_failure_threshold: 2
          }
        });
      if (read && key === "rule" && route.includes("capture-rules"))
        return reply({ ...(response.body as MockRecord), access_mode: "manage" });
      return response;
    }
    const history = /^\/v1\/availability-checks\/([^/]+)\/(daily-rollups|results)$/.exec(route);
    if (read && history) {
      const check = data.checks.find(
        (row) => row["check_id"] === history[1] && row["project_id"] === projectId
      );
      if (!check) return missing();
      return history[2] === "results"
        ? reply({
            results: [
              {
                result_id: `mock_result_${history[1]}`,
                check_id: history[1],
                project_id: projectId,
                started_at: check["last_checked_at"],
                completed_at: check["last_checked_at"],
                duration_ms: 120,
                status: check["status"] === "failing" ? "http_status_mismatch" : "success",
                http_status: check["last_result_http_status"],
                error_kind: null,
                error_message: null,
                redirect_count: 0,
                checked_url_host: "health.example.test",
                final_url: check["url"]
              }
            ]
          })
        : reply({
            rollups: data.rollups.filter(
              (row) => row["check_id"] === history[1] && row["project_id"] === projectId
            )
          });
    }
    if (method === "POST" && route === "/v1/availability-checks/test") {
      const parsed = z.object({ url: z.string().url() }).safeParse(payload);
      if (!parsed.success) return reply({ error: "invalid_mock_payload" }, 400);
      return reply({
        normalized_url: parsed.data.url,
        result: {
          status: "success",
          http_status: 200,
          duration_ms: 120,
          error_kind: null,
          error_message: null,
          redirect_count: 0,
          checked_url_host: new URL(parsed.data.url).host,
          checked_url_path: new URL(parsed.data.url).pathname,
          checked_url_query: Object.fromEntries(new URL(parsed.data.url).searchParams),
          final_url: parsed.data.url
        }
      });
    }
    const retry = /^\/v1\/github\/deliveries\/([^/]+)\/retry$/.exec(route);
    if (method === "POST" && retry) {
      const rows: MockRecord[] = data.deliveries;
      const delivery =
        projectId === "00000000-0000-4000-8000-000000000001"
          ? rows.find((row) => row["delivery_id"] === retry[1])
          : undefined;
      if (!delivery) return missing();
      delivery["status"] = "retrying";
      delivery["last_error"] = null;
      return reply({ delivery });
    }
    if (read && route === "/v1/github/deliveries")
      return reply({
        deliveries: projectId === "00000000-0000-4000-8000-000000000001" ? data.deliveries : []
      });
    if (read && path === "/v1/github/installation")
      return reply({ installation: data.installation });
    if (read && path === "/v1/github/repositories")
      return reply({ repositories: data.repositories });
    if (read && path === "/v1/github/app/install-url")
      return reply({ install_url: "/projects/00000000-0000-4000-8000-000000000001/github" });
    if (route === "/v1/analytics-settings") {
      const settings = data.analyticsSettings.get(
        projectId ?? "00000000-0000-4000-8000-000000000001"
      );
      if (!settings) return missing();
      if (method === "PATCH") {
        const parsed = objectSchema.safeParse(payload);
        if (!parsed.success) return reply({ error: "invalid_mock_payload" }, 400);
        Object.assign(settings.settings, parsed.data);
      } else if (!read) return reply({ error: "mock_method_not_supported" }, 405);
      return reply(settings);
    }
    if (route === "/v1/improvement-settings") {
      const id = projectId ?? "00000000-0000-4000-8000-000000000001";
      if (!data.projects.some((project) => project["project_id"] === id)) return missing();
      const record = improvementSettings.get(id) ?? structuredClone(data.improvementSettings);
      improvementSettings.set(id, record);
      if (method === "PATCH") {
        const parsed = objectSchema.safeParse(payload);
        if (!parsed.success) return reply({ error: "invalid_mock_payload" }, 400);
        Object.assign(record, parsed.data);
      } else if (!read) return reply({ error: "mock_method_not_supported" }, 405);
      return reply({ access_mode: "manage", cloud_automation_available: true, settings: record });
    }
    const range = resolveAnalyticsTimeRange({
      last: query.get("last") ?? undefined,
      from: query.get("from") ?? undefined,
      to: query.get("to") ?? undefined
    });
    if (range === null) return reply({ error: "invalid_query" }, 400);
    const granularity: "day" | "hour" = query.get("granularity") === "hour" ? "hour" : "day";
    const window = {
      project_id: projectId ?? "00000000-0000-4000-8000-000000000001",
      ...range,
      granularity,
      service: null,
      environment: "production"
    };
    if (read && route === "/v1/analytics/incidents/" + checkoutId + "/impact") {
      if (scenario !== "storefront" || window.project_id !== base.projects.project_id)
        return missing();
      return reply({
        incident_id: checkoutId,
        window,
        affected_sessions: 12,
        affected_routes: [{ route_key: "/checkout", affected_sessions: 12 }],
        affected_funnels: [{ funnel_key: "checkout", affected_sessions: 12 }],
        top_device_types: [
          { value: "mobile", affected_sessions: 8 },
          { value: "desktop", affected_sessions: 4 }
        ],
        top_browsers: [
          { value: "Safari", affected_sessions: 7 },
          { value: "Chrome", affected_sessions: 5 }
        ],
        journey_patterns: [],
        conversion_delta: { availability: "available", value: -2.4, unit: "percentage_points" },
        analytics_bundle: { status: "not_requested", generation_id: null, failure_reason: null }
      });
    }
    if (read && route.endsWith("/impact"))
      return reply({
        incident_id: path.split("/").at(-2),
        window,
        affected_sessions: 0,
        affected_routes: [],
        affected_funnels: [],
        top_device_types: [],
        top_browsers: [],
        journey_patterns: [],
        conversion_delta: { availability: "unavailable", value: null, unit: "percentage_points" },
        analytics_bundle: { status: "not_requested", generation_id: null, failure_reason: null }
      });
    const devices = {
      device_types: [
        { value: "desktop", sessions: 320, pageviews: 940 },
        { value: "mobile", sessions: 180, pageviews: 480 }
      ],
      browsers: [
        { value: "Chrome", sessions: 320, pageviews: 940 },
        { value: "Safari", sessions: 180, pageviews: 480 }
      ],
      os: [
        { value: "macOS", sessions: 320, pageviews: 940 },
        { value: "iOS", sessions: 180, pageviews: 480 }
      ],
      languages: [{ value: "en", sessions: 500, pageviews: 1420 }]
    };
    const countries = [
      { value: "US", sessions: 225, pageviews: 680 },
      { value: "GB", sessions: 140, pageviews: 420 },
      { value: "SI", sessions: 85, pageviews: 210 },
      { value: "DE", sessions: 50, pageviews: 110 }
    ];
    const referrers = [
      { value: "direct", sessions: 280, pageviews: 840 },
      { value: "github.com", sessions: 130, pageviews: 360 },
      { value: "www.google.com", sessions: 90, pageviews: 220 }
    ];
    const breakdownBy = (query.get("breakdown_by") ?? undefined) as
      | import("../../packages/shared-types/src/index.js").AnalyticsBreakdownBy
      | undefined;
    if (read && route === "/v1/analytics/series")
      return reply(
        mockUsageSeries({ ...window, ...(breakdownBy ? { breakdown_by: breakdownBy } : {}) })
      );
    if (read && route === "/v1/analytics/summary")
      return reply({
        summary: {
          ...window,
          sessions: 500,
          pageviews: 1420,
          active_visitors: 420,
          new_visitors: 300,
          returning_visitors: 120,
          exits: 490,
          conversions: 82,
          ...(query.get("include_engagement") === "true"
            ? {
                bounces: 118,
                bounce_rate: 118 / 490,
                avg_session_duration_ms: 94_000,
                pages_per_session: 2.84,
                converting_sessions: 76,
                conversion_rate: 76 / 500
              }
            : {})
        },
        ...(query.get("include_series") === "true"
          ? {
              series: mockUsageSeries({
                ...window,
                ...(breakdownBy ? { breakdown_by: breakdownBy } : {})
              })
            }
          : {}),
        breakdowns: {
          ...devices,
          ...(query.get("include_countries") === "true" ? { countries } : {}),
          referrers,
          auth_states: [{ value: "anonymous", sessions: 400, pageviews: 1200 }]
        }
      });
    if (read && route === "/v1/analytics/routes")
      return reply({
        window,
        routes: ["/", "/products", "/checkout"].map((route_key, i) => ({
          route_key,
          pageviews: [620, 480, 320][i],
          unique_sessions: 300 - i * 80,
          entrances: 100,
          exits: 80,
          bounces: 20,
          linked_incident_sessions: i === 2 ? 12 : 0
        }))
      });
    if (read && route === "/v1/analytics/devices")
      return reply({
        window,
        ...devices,
        ...(query.get("include_countries") === "true" ? { countries } : {})
      });
    if (read && route === "/v1/analytics/referrers")
      return reply({ window, referrers, utm_sources: [], utm_mediums: [], utm_campaigns: [] });
    if (read && route === "/v1/analytics/funnels") return reply({ window, funnels: [] });
    if (read && route === "/v1/analytics/journey-patterns") return reply({ window, patterns: [] });
    if (read && route === "/v1/analytics/saved-funnels") return reply({ funnels: [] });
    return reply(
      {
        error: "Not available in the local mock preview. Use normal development for this operation."
      },
      501
    );
  }
  return { handle };
}
