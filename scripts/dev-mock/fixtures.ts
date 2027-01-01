import {
  checkoutId,
  resourceId,
  shippingId,
  storefrontIncidents,
  storefrontImprovements
} from "./storefront.js";
import { base } from "./base.js";

export type PreviewScenario = "storefront" | "stress";
export type MockRecord = Record<string, unknown>;

/** Recreated on server restart; dates track today so dashboard filters stay useful. */
export function createDevMockFixtures(scenario: PreviewScenario = "storefront") {
  const stress = scenario === "stress";
  const now = new Date().toISOString();
  const dated = (record: MockRecord): MockRecord => ({
    ...structuredClone(record),
    created_at: now,
    updated_at: now
  });
  const project = (
    id: string,
    name: string,
    slug: string,
    color: string,
    events?: number,
    requests?: number,
    websiteUrl?: string | null
  ): MockRecord => ({
    ...dated(base.projects),
    project_id: id,
    name,
    slug,
    color_tag: color,
    website_url: websiteUrl ?? null,
    owner_email: "demo@example.test",
    created_at: new Date(Date.parse(now) - 112 * 86400000).toISOString(),
    metrics: {
      ...base.projects.metrics,
      monthly_raw_ingested_events: events ?? base.projects.metrics.monthly_raw_ingested_events,
      monthly_bundle_requests: requests ?? base.projects.metrics.monthly_bundle_requests,
      open_incidents: id === "00000000-0000-4000-8000-000000000001" ? 22 : 0,
      attention_incidents_today: id === "00000000-0000-4000-8000-000000000001" ? 22 : 0,
      opened_incidents_today: id === "00000000-0000-4000-8000-000000000001" ? 23 : 0
    }
  });
  const projects = !stress
    ? [
        project(
          "00000000-0000-4000-8000-000000000001",
          "Storefront",
          "storefront",
          "lime",
          28740,
          83,
          "https://storefront.example.test"
        ),
        project(
          "00000000-0000-4000-8000-000000000002",
          "Merchant Portal",
          "merchant-portal",
          "blue",
          8460,
          32,
          "https://merchant.example.test"
        ),
        project(
          "00000000-0000-4000-8000-000000000003",
          "Fulfilment API",
          "fulfilment-api",
          "orange",
          5480,
          19,
          "https://fulfilment.example.test"
        )
      ]
    : [
        project(
          "00000000-0000-4000-8000-000000000001",
          "SayCheese",
          "saycheese",
          "lime",
          undefined,
          undefined,
          "https://saycheese.example.test"
        ),
        project(
          "00000000-0000-4000-8000-000000000002",
          "TaskTime App",
          "tasktime",
          "blue",
          undefined,
          undefined,
          "https://tasktime.example.test"
        ),
        project(
          "00000000-0000-4000-8000-000000000003",
          "Healthbrain Patients",
          "healthbrain-patients",
          "emerald",
          undefined,
          undefined,
          "https://healthbrain.example.test"
        )
      ];
  const check = (
    id: string,
    projectId: string,
    name: string,
    overrides: MockRecord = {}
  ): MockRecord => ({
    ...dated(base.checks),
    check_id: id,
    project_id: projectId,
    name,
    last_checked_at: now,
    next_check_at: now,
    ...overrides
  });
  const checks = !stress
    ? [
        check(
          "10000000-0000-4000-8000-000000000001",
          String(projects[0]!["project_id"]),
          "Storefront",
          {
            service_name: "storefront-web",
            url: "https://shop.example.test/",
            last_result_duration_ms: 139
          }
        ),
        check(
          "10000000-0000-4000-8000-000000000002",
          String(projects[0]!["project_id"]),
          "Product catalogue",
          {
            service_name: "catalog-api",
            url: "https://catalog.example.test/ready",
            last_result_duration_ms: 86
          }
        ),
        check(
          "10000000-0000-4000-8000-000000000003",
          String(projects[0]!["project_id"]),
          "Checkout API",
          {
            service_name: "checkout-api",
            url: "https://checkout.example.test/ready",
            last_result_duration_ms: 172
          }
        ),
        check(
          "10000000-0000-4000-8000-000000000004",
          String(projects[1]!["project_id"]),
          "Merchant dashboard",
          {
            service_name: "merchant-api",
            url: "https://merchant.example.test/health",
            last_result_duration_ms: 103
          }
        ),
        check(
          "10000000-0000-4000-8000-000000000005",
          String(projects[2]!["project_id"]),
          "Shipping quotes",
          {
            service_name: "fulfilment-api",
            url: "https://shipping.example.test/quotes/health",
            last_result_duration_ms: 462,
            status: "failing",
            consecutive_failures: 6,
            consecutive_successes: 0,
            last_result_status: "failure",
            last_result_http_status: 503,
            linked_incident_id: shippingId,
            linked_incident_status: "open"
          }
        )
      ]
    : [
        check(
          "10000000-0000-4000-8000-000000000001",
          "00000000-0000-4000-8000-000000000001",
          "Events page health"
        ),
        check(
          "10000000-0000-4000-8000-000000000002",
          "00000000-0000-4000-8000-000000000001",
          "Web health"
        ),
        check(
          "10000000-0000-4000-8000-000000000003",
          "00000000-0000-4000-8000-000000000001",
          "API health"
        ),
        check(
          "10000000-0000-4000-8000-000000000004",
          "00000000-0000-4000-8000-000000000002",
          "New health",
          {
            status: "unknown",
            last_checked_at: null,
            last_result_status: null,
            last_result_http_status: null,
            last_result_duration_ms: null
          }
        ),
        check(
          "10000000-0000-4000-8000-000000000005",
          "00000000-0000-4000-8000-000000000003",
          "patients-api",
          {
            service_name: "patients-api",
            status: "failing",
            consecutive_failures: 6,
            consecutive_successes: 0,
            last_result_status: "failure",
            last_result_http_status: 503,
            linked_incident_id: "inc_down",
            linked_incident_status: "open"
          }
        )
      ];
  const rollups = checks
    .flatMap((item) =>
      Array.from({ length: 30 }, (_, i): MockRecord[] => {
        if (
          stress &&
          (item["check_id"] === "10000000-0000-4000-8000-000000000004" ||
            (item["check_id"] === "10000000-0000-4000-8000-000000000001" && i < 29))
        )
          return [];
        const day = new Date();
        day.setUTCDate(day.getUTCDate() - (29 - i));
        const failed =
          item["check_id"] === "10000000-0000-4000-8000-000000000003" && i === 28
            ? stress
              ? 85
              : 4
            : item["check_id"] === "10000000-0000-4000-8000-000000000005" && i === 29
              ? 6
              : item["check_id"] === "10000000-0000-4000-8000-000000000002" && i === 8
                ? 2
                : 0;
        return [
          {
            check_id: item["check_id"],
            project_id: item["project_id"],
            day: day.toISOString().slice(0, 10),
            state: failed === 6 ? "down" : failed ? "degraded" : "operational",
            total_checks: 100,
            successful_checks: 100 - failed,
            failed_checks: failed,
            degraded_checks: failed,
            avg_duration_ms: stress
              ? 120
              : Number(item["last_result_duration_ms"]) + ((i * 13) % 17) - 8,
            first_checked_at: day.toISOString(),
            last_checked_at: day.toISOString(),
            downtime_seconds: failed * 60,
            incident_ids: failed === 6 ? [item["linked_incident_id"]] : []
          }
        ];
      })
    )
    .flat();
  const incidents = stress ? stressIncidents() : storefrontIncidents(projects, now);
  function stressIncidents() {
    const stackTitle =
      "java.lang.IllegalStateException: Unable to process request " +
      "at {dynamic}//io.undertow.servlet.handlers.FilterHandler.doFilter(FilterHandler.java:{dynamic}) ".repeat(
        80
      );
    const incidents = Array.from(
      { length: 23 },
      (_, i): MockRecord => ({
        ...dated(base.incidents),
        ...(i < 14
          ? {}
          : {
              project_id: projects[i < 21 ? 1 : 2]!["project_id"],
              project_name: projects[i < 21 ? 1 : 2]!["name"],
              project_color_tag: projects[i < 21 ? 1 : 2]!["color_tag"],
              service_name: i < 21 ? "tasktime-api" : "patients-api",
              service_id: null
            }),
        incident_id: i === 0 ? "inc_long" : i === 1 ? "inc_normal" : `inc_${i}`,
        title:
          i === 0
            ? stackTitle
            : i === 1
              ? "Image failed to load: checkout-preview.webp (cdn.example.test)"
              : `Request failed: POST /checkout/${i}`,
        status: i === 1 ? "resolved" : "open",
        resolved_at: i === 1 ? now : null,
        first_seen_at: now,
        last_seen_at: now,
        occurrence_count: i + 1
      })
    );
    incidents.push({
      ...incidents[2],
      incident_id: "inc_down",
      project_id: "00000000-0000-4000-8000-000000000003",
      project_name: "Healthbrain Patients",
      project_color_tag: "emerald",
      service_name: "patients-api",
      title: "Health check failed: patients-api",
      occurrence_count: 6
    });
    return incidents;
  }
  const repeat = (record: MockRecord, count: number, idKey: string, prefix: string): MockRecord[] =>
    Array.from({ length: count }, (_, i) => ({ ...dated(record), [idKey]: `${prefix}_${i}` }));
  const improvements: MockRecord[] = !stress
    ? storefrontImprovements(now)
    : repeat(base.improvements, 23, "improvement_id", "imp").map((record, i) => ({
        ...record,
        title: `Warning hotspot: payment provider warning ${i + 1}`,
        first_detected_at: now,
        last_detected_at: now,
        bundle_created_at: now,
        bundle_updated_at: now
      }));
  const captureRules: MockRecord[] = repeat(base.captureRules, stress ? 8 : 3, "id", "rule").map(
    (record, i): MockRecord => {
      record["created_from_incident_id"] = stress ? "inc_normal" : resourceId;
      if (i === 0) {
        return {
          ...record,
          name: "Threshold transient /assets/ resource failures",
          description: "Hold single-visitor hashed asset failures until 10 occur within 1 hour.",
          action: "threshold",
          threshold_count: 10,
          threshold_window_seconds: 3600,
          threshold_group_by: "resource",
          matcher: {
            event_types: ["frontend_exception"],
            services: ["storefront-web"],
            environments: ["production"],
            first_party: true,
            browser_event_kind: "resource_error",
            browser_event_opaque: true,
            resource_url: { host: "app.example.test", path_prefix: "/assets/" }
          },
          hit_count: 27,
          last_matched_at: now
        };
      }
      if (i === 1) {
        return {
          ...record,
          name: "Allow immediate capture for checkout assets",
          description: "High-specificity carve-out overriding the broader /assets/ threshold rule.",
          action: "allow",
          matcher: {
            event_types: ["frontend_exception"],
            services: ["storefront-web"],
            environments: ["production"],
            first_party: true,
            browser_event_kind: "resource_error",
            browser_event_opaque: true,
            resource_url: { host: "app.example.test", path_prefix: "/assets/checkout-" }
          },
          hit_count: 3,
          last_matched_at: now
        };
      }
      if (i === 2) {
        return {
          ...record,
          name: "Demote optional embed across primary & fallback CDNs",
          description: "Confirmed optional dependency grouped across primary and fallback URLs.",
          action: "demote",
          matcher: {
            event_types: ["frontend_exception"],
            services: ["storefront-web"],
            environments: ["production"],
            browser_event_kind: "resource_error",
            browser_event_opaque: true,
            resource_urls: [
              { host: "cdn-primary.example.test", path_equals: "/embed.js" },
              { host: "cdn-fallback.example.test", path_equals: "/embed.js" }
            ]
          },
          hit_count: 41,
          last_matched_at: now
        };
      }
      return {
        ...record,
        name: `Demote analytics resource errors ${i + 1}`,
        last_matched_at: now
      };
    }
  );
  const githubRules = repeat(base.githubRules, 2, "rule_id", "ghr").map((record, i) => ({
    ...record,
    name: i ? "Production alerts" : "Default triage rule"
  }));
  const dispatchIncidents = incidents.filter(
    (row) => row["project_id"] === base.projects.project_id
  );
  const deliveries = repeat(base.deliveries, 5, "delivery_id", "gdd").map((record, i) => ({
    ...record,
    rule_id: "ghr_0",
    incident_id: dispatchIncidents[i]!["incident_id"],
    target_title: dispatchIncidents[i]!["title"],
    status: i === 4 ? "delivered" : "failed",
    last_attempt_at: now,
    last_error: i === 4 ? null : "github_dispatch_http_error_422"
  }));
  const storefrontProjectId = String(projects[0]!["project_id"]);
  const storefrontScopeServices = [
    { service_definition_id: "20000000-0000-4000-8000-000000000001", name: "checkout-api" },
    { service_definition_id: "20000000-0000-4000-8000-000000000002", name: "storefront-web" },
    { service_definition_id: "20000000-0000-4000-8000-000000000003", name: "catalog-api" }
  ];
  const allServicesScope = {
    origin_project_ids: [storefrontProjectId],
    covers_current_project: true,
    services: storefrontScopeServices,
    service_count: storefrontScopeServices.length,
    service_filter: null
  };
  const checkoutServiceId = "30000000-0000-4000-8000-000000000001";
  const checkoutServiceScope = {
    origin_project_ids: [storefrontProjectId],
    covers_current_project: true,
    services: storefrontScopeServices,
    service_count: storefrontScopeServices.length,
    service_filter: {
      service_definition_id: "20000000-0000-4000-8000-000000000001",
      service_id: checkoutServiceId,
      name: "checkout-api",
      environment: "production"
    }
  };
  const alerts: MockRecord[] = [
    {
      ...dated(base.alerts),
      alert_id: "alert_0",
      project_id: storefrontProjectId,
      service_id: null,
      channel: "email",
      condition_type: "new_incident",
      severity_min: "high",
      severity_lifecycle_scope: null,
      cooldown_seconds: 86400,
      config: { to: "demo@example.test" },
      environments: ["production"],
      scope: allServicesScope,
      is_enabled: true
    },
    {
      ...dated(base.alerts),
      alert_id: "alert_1",
      project_id: storefrontProjectId,
      service_id: null,
      channel: "slack",
      condition_type: "incident_regressed",
      severity_min: "high",
      severity_lifecycle_scope: null,
      cooldown_seconds: 0,
      config: { slack_destination_id: "slack_demo" },
      environments: ["production"],
      scope: allServicesScope,
      is_enabled: true
    },
    {
      ...dated(base.alerts),
      alert_id: "alert_2",
      project_id: storefrontProjectId,
      service_id: checkoutServiceId,
      channel: "webhook",
      condition_type: "security_finding",
      severity_min: "medium",
      severity_lifecycle_scope: null,
      cooldown_seconds: 3600,
      config: { target_url: "https://ops.example.test/hooks" },
      environments: ["production"],
      scope: checkoutServiceScope,
      is_enabled: true
    }
  ];
  const opportunities: MockRecord[] = repeat(
    base.opportunities,
    stress ? 23 : 1,
    "opportunity_id",
    "opp"
  ).map((record, i) => ({
    ...record,
    project_name: projects[0]!["name"],
    related_incident_ids: stress ? [] : [checkoutId],
    title: stress
      ? `Checkout completion drops after shipping ${i + 1}`
      : "Checkout completion drops after the shipping step",
    bundle_generation_id: `gen_${i}`,
    first_detected_at: now,
    last_detected_at: now,
    bundle_created_at: now,
    bundle_updated_at: now
  }));
  const bundles: MockRecord[] = repeat(base.bundles, stress ? 23 : 1, "generation_id", "gen").map(
    (record, i) => ({
      ...record,
      project_name: projects[0]!["name"],
      opportunity_id: `opp_${i}`,
      completed_at: now
    })
  );
  return {
    scenario,
    session: {
      ...base.session,
      email: "demo@example.test",
      created_at: now,
      expires_at: new Date(Date.now() + 86400000).toISOString()
    },
    projects,
    checks,
    rollups,
    incidents,
    improvements,
    captureRules,
    githubRules,
    deliveries,
    alerts,
    opportunities,
    bundles,
    analyticsSettings: new Map(
      projects.map((p) => [
        String(p["project_id"]),
        {
          ...structuredClone(base.analyticsSettings),
          settings: {
            ...structuredClone(base.analyticsSettings.settings),
            enabled:
              p["project_id"] === "00000000-0000-4000-8000-000000000001" ||
              p["project_id"] === "00000000-0000-4000-8000-000000000002"
          }
        }
      ])
    ),
    installation: dated(base.installation),
    repo: dated(base.repo),
    repositories: [structuredClone(base.repositories)],
    improvementSettings: {
      automated_improvement_bundles_enabled: true,
      improvement_bundle_sensitivity: "balanced"
    } as MockRecord
  };
}

/** Move only timestamps still owned by the fixture. User edits keep their original time. */
export function createDemoIncidentClock(incidents: MockRecord[]): () => void {
  let anchor = Date.now();
  const stamps = incidents.flatMap((row) =>
    [
      "created_at",
      "updated_at",
      "first_seen_at",
      "last_seen_at",
      "resolved_at",
      "regressed_at",
      "spike_detected_at"
    ].flatMap((key) => {
      const value = row[key];
      return typeof value === "string" ? [{ row, key, value }] : [];
    })
  );
  return () => {
    const next = Math.floor(Date.now() / 60000) * 60000;
    if (Math.floor(anchor / 60000) === next / 60000) return;
    for (const stamp of stamps) {
      if (stamp.row[stamp.key] !== stamp.value) continue;
      stamp.value = new Date(Date.parse(stamp.value) + next - anchor).toISOString();
      stamp.row[stamp.key] = stamp.value;
    }
    anchor = next;
  };
}
