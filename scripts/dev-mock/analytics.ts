import { resourceId } from "./storefront.js";
import { z } from "zod";
import {
  AnalyticsFilterOptionsQuerySchema,
  AnalyticsFilterOptionsResponseSchema,
  ANALYTICS_FILTER_OPTION_FIELDS,
  AnalyticsFlowDefinitionInputSchema,
  AnalyticsSavedFunnelCreateSchema,
  AnalyticsSavedFunnelUpdateSchema,
  AnalyticsBundleAnalysisKindSchema,
  parseAnalyticsRelativeDurationMs,
  ANALYTICS_BUNDLE_GENERATION_ID_HEADER
} from "../../packages/shared-types/src/index.js";
import type {
  AnalyticsBreakdownBy,
  AnalyticsFlowDefinition,
  AnalyticsSavedFunnel,
  AnalyticsUsageSeries,
  AnalyticsBundleV1
} from "../../packages/shared-types/src/index.js";
import type { createDevMockFixtures, MockRecord } from "./fixtures.js";
import type { MockResponse } from "./api.js";

const reply = (body: unknown, status = 200): MockResponse => ({ status, body });
const missing = (): MockResponse => reply({ error: "mock_record_not_found" }, 404);
const invalid = (): MockResponse => reply({ error: "invalid_mock_payload" }, 400);
const MAX_USAGE_POINTS = 90;

export function mockUsageSeries(range: {
  from: string;
  to: string;
  granularity: "hour" | "day";
  project_id?: string;
  breakdown_by?: AnalyticsBreakdownBy;
}): AnalyticsUsageSeries {
  const from = Date.parse(range.from);
  const to = Date.parse(range.to);
  const nativeWidth = range.granularity === "hour" ? 3_600_000 : 86_400_000;
  const width =
    nativeWidth * Math.max(1, Math.ceil((to - from) / (nativeWidth * (MAX_USAGE_POINTS - 1))));
  const firstBucket = Math.ceil(from / nativeWidth) * nativeWidth;
  const isSecondaryProject =
    range.project_id !== undefined && range.project_id !== "00000000-0000-4000-8000-000000000001";
  const points: AnalyticsUsageSeries["points"] = [];
  for (
    let start = Math.floor(firstBucket / width) * width;
    firstBucket < to && start < to;
    start += width
  ) {
    const index = Math.floor(start / width);
    const shifted = isSecondaryProject ? index + 5 : index;
    const scale = isSecondaryProject ? 0.68 : 1;
    points.push({
      starts_at: new Date(start).toISOString(),
      sessions: Math.round((30 + ((13 * shifted) % 57)) * scale),
      active_visitors: Math.round((20 + ((11 * shifted) % 38)) * scale),
      pageviews: Math.round((100 + ((43 * shifted) % 171)) * scale),
      conversions: Math.round((3 + ((7 * shifted) % 14)) * scale)
    });
  }
  if (range.granularity === "day") {
    // Realistic non-periodic traffic: quiet baselines, release spikes, and uneven tails (Storefront sums to 500).
    const sessions = isSecondaryProject
      ? [
          4, 5, 4, 6, 5, 8, 12, 9, 6, 5, 6, 7, 18, 11, 9, 7, 6, 6, 7, 14, 22, 19, 13, 9, 11, 24, 29,
          25, 19, 15
        ]
      : [
          5, 6, 6, 7, 6, 10, 7, 8, 8, 6, 13, 19, 11, 7, 39, 16, 18, 5, 17, 8, 8, 8, 9, 35, 18, 27,
          46, 51, 43, 33
        ];
    const visitorTarget = isSecondaryProject ? 290 : 420;
    const pageviewTarget = isSecondaryProject ? 960 : 1420;
    const conversionTarget = isSecondaryProject ? 54 : 82;
    const sessionSum = sessions.reduce((sum, value) => sum + value, 0);
    const spread = (total: number, index: number) => {
      const previous = sessions.slice(0, index).reduce((sum, value) => sum + value, 0);
      return (
        Math.round(((previous + sessions[index]!) * total) / sessionSum) -
        Math.round((previous * total) / sessionSum)
      );
    };
    points.forEach((point, index) => {
      const offset =
        (index + sessions.length - (points.length % sessions.length)) % sessions.length;
      Object.assign(point, {
        sessions: sessions[offset],
        active_visitors: spread(visitorTarget, offset),
        pageviews: spread(pageviewTarget, offset),
        conversions: spread(conversionTarget, offset)
      });
    });
  }
  const breakdown = range.breakdown_by
    ? {
        by: range.breakdown_by,
        series: (range.breakdown_by === "country"
          ? [
              { value: "US", weight: 0.45 },
              { value: "GB", weight: 0.28 },
              { value: "SI", weight: 0.17 },
              { value: "DE", weight: 0.1 }
            ]
          : range.breakdown_by === "referrer"
            ? [
                { value: "direct", weight: 0.56 },
                { value: "github.com", weight: 0.26 },
                { value: "www.google.com", weight: 0.18 }
              ]
            : range.breakdown_by === "service"
              ? [
                  { value: "storefront-web", weight: 0.68 },
                  { value: "checkout-api", weight: 0.32 }
                ]
              : [
                  { value: "desktop", weight: 0.64 },
                  { value: "mobile", weight: 0.36 }
                ]
        ).map(({ value, weight }) => ({
          value,
          sessions: points.map((p) =>
            p.sessions == null ? null : Math.round(p.sessions * weight)
          ),
          pageviews: points.map((p) =>
            p.pageviews == null ? null : Math.round(p.pageviews * weight)
          ),
          active_visitors: points.map((p) =>
            p.active_visitors == null ? null : Math.round(p.active_visitors * weight)
          ),
          conversions: points.map((p) =>
            p.conversions == null ? null : Math.round(p.conversions * weight)
          )
        }))
      }
    : undefined;
  return {
    bucket_seconds: width / 1000,
    points,
    ...(breakdown === undefined ? {} : { breakdown })
  };
}

/** Synthetic artifact identifiers remain distinct from fixture-owned project identifiers. */
export function mockProjectUuid(index: number): string {
  return `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
}

export function createAnalyticsMocks(data: ReturnType<typeof createDevMockFixtures>) {
  const now = new Date().toISOString();
  let sequence = 100;
  const projectUuid = (id: string): string => id;
  const definitions = new Map<string, AnalyticsFlowDefinition[]>([
    [
      "00000000-0000-4000-8000-000000000001",
      [
        {
          id: mockProjectUuid(100),
          project_id: projectUuid("00000000-0000-4000-8000-000000000001"),
          flow_key: "checkout",
          display_name: "Checkout journey",
          kind: "activation",
          timeout_minutes: 60,
          version: 1,
          archived_at: null,
          steps: [
            {
              step_key: "browse",
              display_name: "Browse products",
              origin: "https://app.example.test"
            },
            {
              step_key: "checkout",
              display_name: "Open checkout",
              origin: "https://app.example.test"
            },
            {
              step_key: "complete",
              display_name: "Complete payment",
              origin: "https://app.example.test"
            }
          ]
        }
      ]
    ]
  ]);
  const saved = new Map<string, AnalyticsSavedFunnel[]>([
    [
      "00000000-0000-4000-8000-000000000001",
      [
        {
          project_id: projectUuid("00000000-0000-4000-8000-000000000001"),
          funnel_key: "checkout",
          display_name: "Checkout completion",
          created_at: now,
          updated_at: now,
          archived_at: null,
          steps: [
            { step_key: "start", display_name: "Start checkout" },
            { step_key: "shipping", display_name: "Choose shipping" },
            { step_key: "complete", display_name: "Complete checkout" }
          ]
        }
      ]
    ]
  ]);
  const artifacts = new Map<string, AnalyticsBundleV1>();
  function window(query: URLSearchParams) {
    const days =
      query.get("last") === "7d" || query.get("window") === "7d"
        ? 7
        : query.get("last") === "90d" || query.get("window") === "90d"
          ? 90
          : 30;
    return {
      from:
        query.get("from") ??
        new Date(
          Date.now() -
            (parseAnalyticsRelativeDurationMs(query.get("last") ?? "") ?? days * 86400000)
        ).toISOString(),
      to: query.get("to") ?? now,
      granularity: query.get("granularity") === "hour" ? ("hour" as const) : ("day" as const)
    };
  }
  function artifact(record: MockRecord, query: URLSearchParams): AnalyticsBundleV1 {
    return {
      schema_version: "analytics_bundle.v1",
      bundle_type: "analytics",
      analysis_kind: AnalyticsBundleAnalysisKindSchema.parse(record["analysis_kind"]),
      project: {
        project_id: projectUuid(String(record["project_id"])),
        service: "storefront-web",
        environment: "production"
      },
      analysis_window: window(query),
      summary: {
        title: "Checkout completion drops after shipping",
        description:
          "Synthetic local preview evidence: mobile checkout has a drop in completion after the shipping step.",
        confidence: "high",
        severity: "medium"
      },
      metrics: {
        sessions_analyzed: 500,
        affected_sessions: 180,
        baseline: { conversion_rate: 0.7 },
        current: { conversion_rate: 0.45 }
      },
      segments: [{ dimension: "device_type", value: "mobile", sessions: 180 }],
      journey_patterns: [
        {
          from_route_key: "/checkout",
          to_route_key: "/shipping",
          transition_count: 180,
          transition_share: 0.36
        }
      ],
      representative_journeys: [{ sample_id: "journey_demo" }],
      linked_incidents: [
        {
          incident_id: data.scenario === "stress" ? "inc_normal" : resourceId,
          title: "Checkout resource failed to load"
        }
      ],
      linked_deploys: [],
      recommendations: [
        {
          title: "Review mobile shipping validation",
          description: "Inspect required fields and retry feedback."
        }
      ],
      redaction: { rules_applied: ["synthetic_preview"], omitted_fields: [] },
      metadata: { input_fingerprint: `sha256:${"a".repeat(64)}` }
    };
  }
  function handle(
    method: string,
    path: string,
    query: URLSearchParams,
    payload: unknown
  ): MockResponse | undefined {
    const pathProject = /^\/v1\/projects\/([^/]+)/.exec(path)?.[1];
    const inputProject = z.object({ project_id: z.string().optional() }).safeParse(payload);
    const projectId =
      pathProject ??
      query.get("project_id") ??
      (inputProject.success ? inputProject.data.project_id : undefined);
    const route = path.replace(/^\/v1\/projects\/[^/]+/, "/v1");
    const read = method === "GET";
    const project = data.projects.find((row) => row["project_id"] === projectId);
    const metricsWindow = {
      ...window(query),
      project_id: projectId,
      service: query.get("service") ?? null,
      environment: query.get("environment") ?? "production"
    };
    if (read && route === "/v1/analytics/filter-options") {
      const parsed = AnalyticsFilterOptionsQuerySchema.safeParse(Object.fromEntries(query));
      if (!parsed.success) return invalid();
      if (!project || !projectId) return missing();
      const matches =
        projectId === "00000000-0000-4000-8000-000000000001" &&
        (!parsed.data.service || parsed.data.service === "storefront-web") &&
        (!parsed.data.environment || parsed.data.environment === "production");
      const observed: Record<string, string[]> = {
        route: ["/", "/products", "/checkout"],
        device_type: ["desktop", "mobile"],
        browser: ["Chrome", "Safari"],
        os: ["macOS", "iOS"],
        language: ["en"],
        country: ["SI", "US"],
        auth_state: ["anonymous"],
        referrer: ["direct", "search"]
      };
      return reply(
        AnalyticsFilterOptionsResponseSchema.parse({
          window: {
            ...metricsWindow,
            project_id: projectId,
            environment: parsed.data.environment ?? null
          },
          options: Object.fromEntries(
            ANALYTICS_FILTER_OPTION_FIELDS.map((key) => {
              const values = matches ? (observed[key] ?? []) : [];
              return [
                key,
                {
                  values: values.slice(0, parsed.data.limit),
                  truncated: values.length > parsed.data.limit
                }
              ];
            })
          ),
          custom_dimensions: []
        })
      );
    }
    const flowMatch = /^\/v1\/analytics\/flows(?:\/([^/]+)(\/report)?)?$/.exec(route);
    if (flowMatch) {
      if (!project || !projectId) return missing();
      const rows = definitions.get(projectId) ?? [];
      const flow = rows.find((row) => row.flow_key === flowMatch[1] && row.archived_at === null);
      if (read && !flowMatch[1])
        return reply({ flows: rows.filter((row) => row.archived_at === null) });
      if (read && flowMatch[2]) {
        if (!flow) return missing();
        return reply({
          flow,
          window: {
            from: metricsWindow.from,
            to: metricsWindow.to,
            previous_from: new Date(
              Date.parse(metricsWindow.from) -
                (Date.parse(metricsWindow.to) - Date.parse(metricsWindow.from))
            ).toISOString()
          },
          starts: 500,
          previous_starts: 450,
          completions: 220,
          steps: flow.steps.map((step, i) => ({
            step_key: step.step_key,
            display_name: step.display_name,
            reached: Math.max(0, 500 - i * 140),
            previous_reached: Math.max(0, 450 - i * 120),
            unlinked: 5,
            dropoff: i === flow.steps.length - 1 ? 0 : 140,
            average_seconds: 30 + i * 10
          })),
          sources: [{ source: "direct", campaign: "preview", starts: 300, completions: 180 }],
          coverage: {
            observation: "explicit_integration_signals",
            incomplete: true,
            sources_truncated: false
          }
        });
      }
      if (method === "PUT") {
        const input = AnalyticsFlowDefinitionInputSchema.safeParse(payload);
        if (!input.success || input.data.flow_key !== flowMatch[1]) return invalid();
        const next = {
          ...input.data,
          id: flow?.id ?? mockProjectUuid(sequence++),
          project_id: projectUuid(projectId),
          version: (flow?.version ?? 0) + 1,
          archived_at: null
        };
        if (flow) rows.splice(rows.indexOf(flow), 1, next);
        else rows.push(next);
        definitions.set(projectId, rows);
        return reply({ flow: next });
      }
      if (method === "DELETE" && flow) {
        flow.archived_at = now;
        return reply({ archived: true });
      }
      return missing();
    }
    const savedMatch = /^\/v1\/analytics\/saved-funnels(?:\/([^/]+))?$/.exec(route);
    if (savedMatch) {
      if (!project || !projectId) return missing();
      const rows = saved.get(projectId) ?? [];
      const funnel = rows.find(
        (row) => row.funnel_key === savedMatch[1] && row.archived_at === null
      );
      if (read) return reply({ funnels: rows.filter((row) => row.archived_at === null) });
      if (method === "POST") {
        const input = AnalyticsSavedFunnelCreateSchema.safeParse(payload);
        if (!input.success) return invalid();
        if (
          rows.some((row) => row.funnel_key === input.data.funnel_key && row.archived_at === null)
        )
          return reply({ error: "funnel_key_exists" }, 409);
        const created = {
          ...input.data,
          project_id: projectUuid(projectId),
          created_at: now,
          updated_at: now,
          archived_at: null
        };
        rows.push(created);
        saved.set(projectId, rows);
        return reply({ funnel: created });
      }
      if (!funnel) return missing();
      if (method === "PATCH") {
        const input = AnalyticsSavedFunnelUpdateSchema.safeParse(payload);
        if (!input.success) return invalid();
        Object.assign(funnel, input.data, { updated_at: now });
        return reply({ funnel });
      }
      if (method === "DELETE") {
        funnel.archived_at = now;
        return reply({ archived: true });
      }
    }
    const funnelMatch = /^\/v1\/analytics\/funnels(?:\/([^/]+))?$/.exec(route);
    if (read && funnelMatch) {
      if (!project || !projectId) return missing();
      const funnels = (saved.get(projectId) ?? [])
        .filter((row) => row.archived_at === null)
        .map((row) => ({
          funnel_key: row.funnel_key,
          sessions_entered: 140,
          sessions_completed: 82,
          dropoffs: 58,
          conversion_rate: 82 / 140
        }));
      if (!funnelMatch[1]) return reply({ window: metricsWindow, funnels });
      const definition = (saved.get(projectId) ?? []).find(
        (row) => row.funnel_key === funnelMatch[1] && row.archived_at === null
      );
      const metric = funnels.find((row) => row.funnel_key === funnelMatch[1]);
      if (!definition || !metric) return missing();
      return reply({
        funnel: { ...metricsWindow, ...metric },
        steps: definition.steps.map((step, i) => {
          const entered =
            i === 0 ? metric.sessions_entered : i === 1 ? 123 : metric.sessions_completed;
          const completed =
            i === 0 && definition.steps.length > 1 ? 123 : metric.sessions_completed;
          return {
            step_key: step.step_key,
            step_order: i,
            sessions_entered: entered,
            sessions_completed: completed,
            dropoffs: entered - completed,
            conversion_rate: completed / entered
          };
        })
      });
    }
    if (read && route === "/v1/analytics/journey-patterns")
      return reply({
        window: metricsWindow,
        patterns:
          projectId === "00000000-0000-4000-8000-000000000001"
            ? [
                {
                  from_route_key: "/products",
                  to_route_key: "/checkout",
                  transition_count: 300,
                  unique_sessions: 140,
                  transition_share: 0.6,
                  sample_ids: [mockProjectUuid(910)]
                }
              ]
            : []
      });
    const sampleId = mockProjectUuid(910);
    const sample = {
      sample_id: sampleId,
      project_id: projectUuid("00000000-0000-4000-8000-000000000001"),
      service: "storefront-web",
      environment: "production",
      session_id_hash: `sha256:${"b".repeat(64)}`,
      visitor_id_hash: null,
      analysis_tags: ["checkout_friction"],
      first_seen_at: now,
      last_seen_at: now,
      dimensions_summary: { device_type: "mobile", browser_family: "Safari", language: "en" },
      has_artifact: true,
      expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
      created_at: now
    };
    if (read && route === "/v1/analytics/actions")
      return reply({
        window: {
          ...metricsWindow,
          project_id: projectUuid(projectId ?? "00000000-0000-4000-8000-000000000001")
        },
        actions:
          projectId === "00000000-0000-4000-8000-000000000001"
            ? [
                {
                  action_key: "checkout",
                  kind: "conversion",
                  event_count: 220,
                  unique_sessions: 200
                }
              ]
            : []
      });
    if (read && route === "/v1/analytics/journey-samples") {
      const limit = z.coerce
        .number()
        .int()
        .min(1)
        .max(100)
        .safeParse(query.get("limit") ?? 20);
      if (!limit.success) return invalid();
      const matches =
        projectId === "00000000-0000-4000-8000-000000000001" &&
        !query.has("cursor") &&
        (!query.has("tag") || query.get("tag") === "checkout_friction") &&
        (!query.has("service") || query.get("service") === sample.service) &&
        (!query.has("environment") || query.get("environment") === sample.environment);
      return reply({ samples: matches ? [sample] : [], next_cursor: null });
    }
    const journeyMatch = /^\/v1\/analytics\/journey-samples\/([^/]+)$/.exec(path);
    if (read && journeyMatch) {
      if (
        projectId !== "00000000-0000-4000-8000-000000000001" ||
        !["journey_demo", sampleId].includes(journeyMatch[1]!)
      )
        return missing();
      return reply({
        sample,
        journey: {
          schema_version: "analytics_journey_sample.v1",
          sample_id: sampleId,
          project_id: sample.project_id,
          service: sample.service,
          environment: sample.environment,
          session_id_hash: sample.session_id_hash,
          visitor_id_hash: null,
          first_seen_at: now,
          last_seen_at: now,
          analysis_tags: sample.analysis_tags,
          dimensions_summary: {},
          events: []
        }
      });
    }
    const opportunityMatch = /^\/v1\/analytics\/opportunities\/([^/]+)$/.exec(path);
    if (read && opportunityMatch) {
      const opportunity = data.opportunities.find(
        (row) => row["project_id"] === projectId && row["opportunity_id"] === opportunityMatch[1]
      );
      return opportunity ? reply({ opportunity }) : missing();
    }
    const bundleMatch = /^\/v1\/analytics\/bundles\/([^/]+)$/.exec(path);
    if (read && bundleMatch) {
      const record = data.bundles.find(
        (row) => row["project_id"] === projectId && row["generation_id"] === bundleMatch[1]
      );
      if (!record) return missing();
      return reply(artifacts.get(bundleMatch[1]!) ?? artifact(record, query));
    }
    if (path === "/v1/analytics/bundles" && method === "POST") {
      const input = z
        .object({
          project_id: z.string(),
          opportunity_id: z.string().optional(),
          analysis_kind: AnalyticsBundleAnalysisKindSchema
        })
        .safeParse(payload);
      if (!input.success) return invalid();
      if (!project) return missing();
      const opportunity = data.opportunities.find(
        (row) =>
          row["project_id"] === projectId && row["opportunity_id"] === input.data.opportunity_id
      );
      if (input.data.opportunity_id && !opportunity) return missing();
      const id = `mock_generation_${sequence++}`;
      const record = {
        ...data.bundles[0],
        generation_id: id,
        project_id: projectId,
        project_name: project["name"],
        opportunity_id: input.data.opportunity_id ?? null,
        analysis_kind: input.data.analysis_kind,
        status: "completed",
        has_artifact: true,
        completed_at: now,
        created_at: now,
        updated_at: now
      };
      data.bundles.unshift(record);
      if (opportunity)
        Object.assign(opportunity, {
          bundle_generation_id: id,
          bundle_status: "completed",
          bundle_created_at: now,
          bundle_updated_at: now
        });
      const bundle = artifact(record, query);
      artifacts.set(id, bundle);
      return { ...reply(bundle), headers: { [ANALYTICS_BUNDLE_GENERATION_ID_HEADER]: id } };
    }
    return undefined;
  }
  return { handle };
}
