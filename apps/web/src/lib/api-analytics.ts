import type {
  AnalyticsBreakdownBy,
  AnalyticsUsageSeries
} from "../../../../packages/shared-types/src/analytics.js";
import { analyticsInventoryWindow } from "./analytics-filter-form.js";
import {
  AnalyticsActionMetricsResponseSchema,
  AnalyticsJourneySamplesListResponseSchema,
  type AnalyticsActionMetricsResponse,
  type AnalyticsJourneySamplesListResponse
} from "../../../../packages/shared-types/src/index.js";
import {
  API_BASE,
  ApiRequestError,
  buildBrowserSessionHeaders,
  invalidateDashboardReads,
  peekDashboardJson,
  readDashboardJson,
  readJson
} from "./api-client.js";
import { ANALYTICS_BUNDLE_GENERATION_ID_HEADER } from "../../../../packages/shared-types/src/index.js";
import type {
  AnalyticsBundleGenerationsListResponse,
  AnalyticsBundleInventoryQuery,
  AnalyticsMetricsQuery,
  AnalyticsOpportunitiesListResponse,
  AnalyticsOpportunityResponse,
  AnalyticsOpportunityInventoryQuery,
  AnalyticsSavedFunnel,
  AnalyticsSavedFunnelCreate,
  AnalyticsSavedFunnelResponse,
  AnalyticsSavedFunnelsResponse,
  AnalyticsSavedFunnelUpdate,
  ProjectAnalyticsDeviceMetricsResponse,
  ProjectAnalyticsFunnelAnalysisResponse,
  ProjectAnalyticsFunnelsResponse,
  ProjectAnalyticsIncidentImpactResponse,
  ProjectAnalyticsJourneyPatternsResponse,
  ProjectAnalyticsJourneySampleResponse,
  ProjectAnalyticsBundleResponse,
  ProjectAnalyticsBundleCreateInput,
  ProjectAnalyticsBundleCreateResult,
  ProjectAnalyticsReferrerMetricsResponse,
  ProjectAnalyticsRouteMetricsResponse,
  ProjectAnalyticsSettingsResponse,
  ProjectAnalyticsSettingsUpdate,
  ProjectAnalyticsUsageSummaryResponse
} from "./api-types.js";

export function peekProjectAnalyticsSettings(
  projectId: string
): ProjectAnalyticsSettingsResponse | undefined {
  return peekDashboardJson<ProjectAnalyticsSettingsResponse>(
    `/v1/projects/${projectId}/analytics-settings`,
    { allowStale: true }
  );
}

export async function getProjectAnalyticsSettings(
  projectId: string
): Promise<ProjectAnalyticsSettingsResponse> {
  return readDashboardJson<ProjectAnalyticsSettingsResponse>(
    `/v1/projects/${projectId}/analytics-settings`,
    "configuration"
  );
}

export async function updateProjectAnalyticsSettings(
  projectId: string,
  payload: ProjectAnalyticsSettingsUpdate
): Promise<ProjectAnalyticsSettingsResponse> {
  const updated = await readJson<ProjectAnalyticsSettingsResponse>(
    await fetch(`${API_BASE}/v1/projects/${projectId}/analytics-settings`, {
      method: "PATCH",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );
  invalidateDashboardReads(`/v1/projects/${projectId}/analytics-settings`);
  invalidateDashboardReads(`/v1/projects/${projectId}/setup-summary`);
  invalidateDashboardReads("/v1/analytics/workspace-traffic");
  return updated;
}

function projectAnalyticsSavedFunnelsPath(projectId: string): string {
  return `${API_BASE}/v1/projects/${encodeURIComponent(projectId)}/analytics/saved-funnels`;
}

export async function listProjectAnalyticsSavedFunnels(
  projectId: string
): Promise<AnalyticsSavedFunnel[]> {
  const response = await readJson<AnalyticsSavedFunnelsResponse>(
    await fetch(projectAnalyticsSavedFunnelsPath(projectId), { credentials: "include" })
  );
  return response.funnels;
}

export async function createProjectAnalyticsSavedFunnel(
  projectId: string,
  definition: AnalyticsSavedFunnelCreate
): Promise<AnalyticsSavedFunnel> {
  const response = await readJson<AnalyticsSavedFunnelResponse>(
    await fetch(projectAnalyticsSavedFunnelsPath(projectId), {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(definition)
    })
  );
  return response.funnel;
}

export async function updateProjectAnalyticsSavedFunnel(
  projectId: string,
  funnelKey: string,
  update: AnalyticsSavedFunnelUpdate
): Promise<AnalyticsSavedFunnel> {
  const response = await readJson<AnalyticsSavedFunnelResponse>(
    await fetch(`${projectAnalyticsSavedFunnelsPath(projectId)}/${encodeURIComponent(funnelKey)}`, {
      method: "PATCH",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(update)
    })
  );
  return response.funnel;
}

export async function archiveProjectAnalyticsSavedFunnel(
  projectId: string,
  funnelKey: string
): Promise<AnalyticsSavedFunnel> {
  const response = await readJson<AnalyticsSavedFunnelResponse>(
    await fetch(`${projectAnalyticsSavedFunnelsPath(projectId)}/${encodeURIComponent(funnelKey)}`, {
      method: "DELETE",
      credentials: "include",
      headers: buildBrowserSessionHeaders()
    })
  );
  return response.funnel;
}

function buildProjectAnalyticsSearchParams(
  projectId: string,
  query: AnalyticsMetricsQuery
): URLSearchParams {
  const searchParams = new URLSearchParams({ project_id: projectId });
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    if (key === "custom_dimensions" && typeof value === "object") {
      for (const [dimension, entry] of Object.entries(value))
        searchParams.set(`custom_dimension.${dimension}`, entry);
    } else if (typeof value === "string" || typeof value === "number")
      searchParams.set(key, String(value));
  }
  return searchParams;
}

export async function getProjectAnalyticsSummary(
  projectId: string,
  query: AnalyticsMetricsQuery,
  options: {
    includeSeries?: boolean;
    includeCountries?: boolean;
    includeEngagement?: boolean;
    breakdownBy?: AnalyticsBreakdownBy;
    refresh?: boolean;
  } = {}
): Promise<ProjectAnalyticsUsageSummaryResponse> {
  const hasExtendedFlags =
    options.includeSeries === true ||
    options.includeCountries === true ||
    options.includeEngagement === true ||
    options.breakdownBy !== undefined;
  if (!hasExtendedFlags)
    return getProjectAnalyticsMetric(projectId, "/v1/analytics/summary", query);

  const search = buildProjectAnalyticsSearchParams(projectId, query);
  if (options.includeSeries) search.set("include_series", "true");
  if (options.includeCountries) search.set("include_countries", "true");
  if (options.includeEngagement) search.set("include_engagement", "true");
  if (options.breakdownBy) search.set("breakdown_by", options.breakdownBy);

  try {
    return await readDashboardJson("/v1/analytics/summary?" + search.toString(), "live", {
      refresh: options.refresh === true
    });
  } catch (error) {
    // During a mixed-version rollout, older API instances reject additive query flags.
    if (
      !(error instanceof ApiRequestError) ||
      error.status !== 400 ||
      error.code !== "invalid_query"
    ) {
      throw error;
    }
    if (
      options.includeSeries &&
      (options.includeCountries || options.includeEngagement || options.breakdownBy)
    ) {
      const seriesOnly = buildProjectAnalyticsSearchParams(projectId, query);
      seriesOnly.set("include_series", "true");
      try {
        return await readDashboardJson("/v1/analytics/summary?" + seriesOnly.toString(), "live", {
          refresh: options.refresh === true
        });
      } catch (seriesError) {
        if (
          !(seriesError instanceof ApiRequestError) ||
          seriesError.status !== 400 ||
          seriesError.code !== "invalid_query"
        ) {
          throw seriesError;
        }
      }
    }
    return getProjectAnalyticsMetric(projectId, "/v1/analytics/summary", query);
  }
}

export function getProjectAnalyticsSeries(
  projectId: string,
  query: AnalyticsMetricsQuery,
  options: { breakdownBy?: AnalyticsBreakdownBy } = {}
): Promise<AnalyticsUsageSeries> {
  const search = buildProjectAnalyticsSearchParams(projectId, query);
  if (options.breakdownBy) search.set("breakdown_by", options.breakdownBy);
  return readDashboardJson("/v1/analytics/series?" + search.toString(), "live");
}

export async function getProjectAnalyticsRoutes(
  projectId: string,
  query: AnalyticsMetricsQuery
): Promise<ProjectAnalyticsRouteMetricsResponse> {
  return getProjectAnalyticsMetric(projectId, "/v1/analytics/routes", query);
}

export async function getProjectAnalyticsDevices(
  projectId: string,
  query: AnalyticsMetricsQuery,
  options: { includeCountries?: boolean } = {}
): Promise<ProjectAnalyticsDeviceMetricsResponse> {
  if (!options.includeCountries) {
    return getProjectAnalyticsMetric(projectId, "/v1/analytics/devices", query);
  }
  const search = buildProjectAnalyticsSearchParams(projectId, query);
  search.set("include_countries", "true");
  try {
    return await readDashboardJson("/v1/analytics/devices?" + search.toString(), "live");
  } catch (error) {
    if (
      !(error instanceof ApiRequestError) ||
      error.status !== 400 ||
      error.code !== "invalid_query"
    ) {
      throw error;
    }
    return getProjectAnalyticsMetric(projectId, "/v1/analytics/devices", query);
  }
}

export async function getProjectAnalyticsReferrers(
  projectId: string,
  query: AnalyticsMetricsQuery
): Promise<ProjectAnalyticsReferrerMetricsResponse> {
  return getProjectAnalyticsMetric(projectId, "/v1/analytics/referrers", query);
}

export async function getProjectAnalyticsFunnels(
  projectId: string,
  query: AnalyticsMetricsQuery
): Promise<ProjectAnalyticsFunnelsResponse> {
  return getProjectAnalyticsMetric(projectId, "/v1/analytics/funnels", query);
}

export async function getProjectAnalyticsFunnel(
  projectId: string,
  funnelKey: string,
  query: AnalyticsMetricsQuery
): Promise<ProjectAnalyticsFunnelAnalysisResponse> {
  return getProjectAnalyticsMetric(
    projectId,
    `/v1/analytics/funnels/${encodeURIComponent(funnelKey)}`,
    query
  );
}

export async function getProjectAnalyticsJourneyPatterns(
  projectId: string,
  query: AnalyticsMetricsQuery
): Promise<ProjectAnalyticsJourneyPatternsResponse> {
  return getProjectAnalyticsMetric(projectId, "/v1/analytics/journey-patterns", query);
}

export async function getProjectAnalyticsIncidentImpact(
  projectId: string,
  incidentId: string
): Promise<ProjectAnalyticsIncidentImpactResponse> {
  return getProjectAnalyticsMetric(
    projectId,
    `/v1/analytics/incidents/${encodeURIComponent(incidentId)}/impact`,
    {}
  );
}

export async function getProjectAnalyticsJourneySample(
  projectId: string,
  sampleId: string
): Promise<ProjectAnalyticsJourneySampleResponse> {
  const searchParams = new URLSearchParams({ project_id: projectId });
  return readJson<ProjectAnalyticsJourneySampleResponse>(
    await fetch(
      `${API_BASE}/v1/analytics/journey-samples/${encodeURIComponent(sampleId)}?${searchParams.toString()}`,
      { credentials: "include" }
    )
  );
}

async function getProjectAnalyticsMetric<TResponse>(
  projectId: string,
  path: string,
  query: AnalyticsMetricsQuery
): Promise<TResponse> {
  const searchParams = buildProjectAnalyticsSearchParams(projectId, query);
  return readJson<TResponse>(
    await fetch(`${API_BASE}${path}?${searchParams.toString()}`, {
      credentials: "include"
    })
  );
}

export async function listProjectAnalyticsOpportunities(
  projectId: string,
  limit = 20,
  query?: AnalyticsMetricsQuery
): Promise<AnalyticsOpportunitiesListResponse> {
  const searchParams = new URLSearchParams({
    project_id: projectId,
    status: "open",
    limit: String(limit)
  });
  if (query !== undefined) {
    const window = analyticsInventoryWindow(query);
    searchParams.set("from", window.from);
    searchParams.set("to", window.to);
    if (query.service !== undefined) searchParams.set("service", query.service);
    if (query.environment !== undefined) searchParams.set("environment", query.environment);
  }
  return readJson<AnalyticsOpportunitiesListResponse>(
    await fetch(`${API_BASE}/v1/analytics/opportunities?${searchParams.toString()}`, {
      credentials: "include"
    })
  );
}

export async function getProjectAnalyticsOpportunity(
  projectId: string,
  opportunityId: string
): Promise<AnalyticsOpportunityResponse> {
  const searchParams = new URLSearchParams({ project_id: projectId });
  return readJson<AnalyticsOpportunityResponse>(
    await fetch(
      `${API_BASE}/v1/analytics/opportunities/${encodeURIComponent(opportunityId)}?${searchParams.toString()}`,
      { credentials: "include" }
    )
  );
}

function buildAnalyticsInventorySearchParams(
  query: AnalyticsOpportunityInventoryQuery | AnalyticsBundleInventoryQuery
): URLSearchParams {
  const searchParams = new URLSearchParams();
  if (query.projectId !== undefined) searchParams.set("project_id", query.projectId);
  if (query.status !== undefined) searchParams.set("status", query.status);
  if (query.kind !== undefined) searchParams.set("kind", query.kind);
  if (query.service !== undefined) searchParams.set("service", query.service);
  if (query.environment !== undefined) searchParams.set("environment", query.environment);
  if (query.from !== undefined) searchParams.set("from", query.from);
  if (query.to !== undefined) searchParams.set("to", query.to);
  if (query.cursor !== undefined) searchParams.set("cursor", query.cursor);
  if (query.limit !== undefined) searchParams.set("limit", String(query.limit));
  return searchParams;
}

export async function listAnalyticsOpportunities(
  query: AnalyticsOpportunityInventoryQuery
): Promise<AnalyticsOpportunitiesListResponse> {
  const searchParams = buildAnalyticsInventorySearchParams(query);
  if (query.cursor === undefined) {
    searchParams.set("include_total", "true");
    searchParams.set("include_total_count", "true");
  }
  if (query.severity !== undefined) searchParams.set("severity", query.severity);
  if (query.bundleStatus !== undefined) searchParams.set("bundle_status", query.bundleStatus);
  return readJson<AnalyticsOpportunitiesListResponse>(
    await fetch(`${API_BASE}/v1/analytics/opportunities?${searchParams.toString()}`, {
      credentials: "include"
    })
  );
}

export async function listAnalyticsBundles(
  query: AnalyticsBundleInventoryQuery
): Promise<AnalyticsBundleGenerationsListResponse> {
  const searchParams = buildAnalyticsInventorySearchParams(query);
  if (query.cursor === undefined) {
    searchParams.set("include_total", "true");
    searchParams.set("include_total_count", "true");
  }
  return readJson<AnalyticsBundleGenerationsListResponse>(
    await fetch(`${API_BASE}/v1/analytics/bundles?${searchParams.toString()}`, {
      credentials: "include"
    })
  );
}

export async function getProjectAnalyticsBundle(
  projectId: string,
  generationId: string
): Promise<ProjectAnalyticsBundleResponse> {
  const searchParams = new URLSearchParams({ project_id: projectId });
  return readJson<ProjectAnalyticsBundleResponse>(
    await fetch(
      `${API_BASE}/v1/analytics/bundles/${encodeURIComponent(generationId)}?${searchParams.toString()}`,
      { credentials: "include" }
    )
  );
}

export async function createProjectAnalyticsBundle(
  projectId: string,
  input: ProjectAnalyticsBundleCreateInput
): Promise<ProjectAnalyticsBundleCreateResult> {
  const filters = {
    ...input.filters,
    ...(input.service === undefined ? {} : { service: input.service }),
    ...(input.environment === undefined ? {} : { environment: input.environment })
  };
  const response = await fetch(`${API_BASE}/v1/analytics/bundles`, {
    method: "POST",
    credentials: "include",
    headers: buildBrowserSessionHeaders(true),
    body: JSON.stringify({
      project_id: projectId,
      ...(input.opportunityId === undefined ? {} : { opportunity_id: input.opportunityId }),
      analysis_kind: input.analysisKind,
      ...(input.last === undefined ? {} : { last: input.last }),
      ...(input.from === undefined ? {} : { from: input.from }),
      ...(input.to === undefined ? {} : { to: input.to }),
      ...(input.funnel === undefined ? {} : { funnel: input.funnel }),
      ...(input.route === undefined ? {} : { route: input.route }),
      ...(input.incidentId === undefined ? {} : { incident_id: input.incidentId }),
      ...(input.deployId === undefined ? {} : { deploy_id: input.deployId }),
      filters
    })
  });
  const generationId = response.headers.get(ANALYTICS_BUNDLE_GENERATION_ID_HEADER);
  const bundle = await readJson<ProjectAnalyticsBundleResponse>(response);
  return { bundle, generationId };
}

export async function getProjectAnalyticsActions(
  projectId: string,
  query: AnalyticsMetricsQuery
): Promise<AnalyticsActionMetricsResponse> {
  return AnalyticsActionMetricsResponseSchema.parse(
    await getProjectAnalyticsMetric(projectId, "/v1/analytics/actions", query)
  );
}
export async function listProjectAnalyticsJourneySamples(
  projectId: string,
  options: {
    service?: string;
    environment?: string;
    tag?: string;
    limit?: number;
    cursor?: string;
  } = {}
): Promise<AnalyticsJourneySamplesListResponse> {
  const params = new URLSearchParams({ project_id: projectId, limit: String(options.limit ?? 20) });
  for (const key of ["service", "environment", "tag", "cursor"] as const)
    if (options[key] !== undefined) params.set(key, options[key]);
  if (options.cursor === undefined) params.set("include_total_count", "true");
  return AnalyticsJourneySamplesListResponseSchema.parse(
    await readJson(
      await fetch(`${API_BASE}/v1/analytics/journey-samples?${params.toString()}`, {
        credentials: "include"
      })
    )
  );
}
