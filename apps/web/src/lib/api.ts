import {
  API_BASE,
  ApiRequestError,
  buildBrowserSessionHeaders,
  clearDashboardReads,
  invalidateDashboardReads,
  peekDashboardJson,
  readDashboardJson,
  readJson,
  resetBrowserSessionClientState
} from "./api-client.js";
import type {
  AdminAnalyticsAccessStatus,
  AdminMalformedRejectionBreakdown,
  AdminAnalyticsSummary,
  AvailabilityCheckDailyRollupRecord,
  AvailabilityCheckLimits,
  AvailabilityCheckRecord,
  AvailabilityCheckResultRecord,
  AvailabilityCheckTestResult,
  CreatedMemberToken,
  CreatedProjectToken,
  DeletedAccountRecord,
  DeletedProjectRecord,
  MemberTokenRecord,
  ProbeActivationRecord,
  CreatedProbeActivation,
  ProjectCapturePolicyResponse,
  ProjectCapturePolicyUpdate,
  ProjectImprovementSettingsResponse,
  ProjectImprovementSettingsUpdate,
  ProjectRecord,
  ProjectTokenRecord,
  SentSystemEmailPreviewRecord,
  ServiceRecord,
  WeeklyReportChannelRecord
} from "./api-types.js";
import { normalizeProjectRecord } from "./api-record-normalizers.js";
import { observeWebActivationStep } from "./dogfooding-flows.js";

export * from "./api-types.js";
export {
  ApiRequestError,
  buildApiUrl,
  buildBrowserSessionHeaders,
  InvalidSessionError,
  isInvalidSessionError,
  resetBrowserSessionClientState,
  resolveApiBaseUrl,
  resolveApiResourceUrl,
  subscribeToBrowserSessionInvalidation
} from "./api-client.js";
export {
  exportAccountData,
  getSession,
  importAccountAvatarFromGravatar,
  logout,
  requestEmailCode,
  verifyEmailCode
} from "./api-auth.js";
export {
  cancelBillingCapacityReduction,
  confirmBillingCheckout,
  getBillingSummary,
  increaseBillingCapacity,
  openBillingPortal,
  scheduleBillingCapacityReduction,
  startBillingCheckout,
  startBillingTrial,
  switchBillingTrialPlan
} from "./api-billing.js";
export {
  createProjectGitHubRule,
  deleteProjectGitHubRule,
  disconnectGitHubInstallation,
  getGitHubInstallation,
  getGitHubInstallUrl,
  getProjectGitHubRepo,
  listGitHubRepositories,
  listProjectGitHubDeliveries,
  listProjectGitHubRules,
  removeProjectGitHubRepo,
  retryProjectGitHubDelivery,
  setProjectGitHubRepo,
  updateProjectGitHubRule
} from "./api-github.js";
export {
  archiveProjectAnalyticsSavedFunnel,
  createProjectAnalyticsSavedFunnel,
  createProjectAnalyticsBundle,
  getProjectAnalyticsDevices,
  getProjectAnalyticsFunnel,
  getProjectAnalyticsFunnels,
  getProjectAnalyticsJourneyPatterns,
  getProjectAnalyticsJourneySample,
  getProjectAnalyticsIncidentImpact,
  getProjectAnalyticsBundle,
  getProjectAnalyticsOpportunity,
  getProjectAnalyticsReferrers,
  getProjectAnalyticsRoutes,
  getProjectAnalyticsSettings,
  getProjectAnalyticsSummary,
  listAnalyticsBundles,
  listAnalyticsOpportunities,
  listProjectAnalyticsSavedFunnels,
  listProjectAnalyticsOpportunities,
  updateProjectAnalyticsSavedFunnel,
  updateProjectAnalyticsSettings
} from "./api-analytics.js";
export {
  bulkReopenIncidents,
  bulkResolveIncidents,
  getImprovement,
  getImprovementBundle,
  getIncident,
  getIncidentBundle,
  getIncidentReproduction,
  listImprovements,
  listProjectImprovements,
  listIncidents,
  listProjectIncidents,
  reopenImprovement,
  reopenIncident,
  resolveImprovement,
  resolveIncident,
  snoozeImprovement,
  type ArtifactPendingOrFailedResponse,
  type BundleRecord
} from "./api-artifacts.js";

function getBrowserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

export async function requestAccountDeletionOtp(payload: {
  confirmation_text: string;
}): Promise<void> {
  await readJson<{ success: true }>(
    await fetch(`${API_BASE}/v1/account/delete/request-otp`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );
}

export async function deleteAccount(payload: {
  confirmation_text: string;
  otp: string;
}): Promise<DeletedAccountRecord> {
  const body = await readJson<{ account: DeletedAccountRecord }>(
    await fetch(`${API_BASE}/v1/account`, {
      method: "DELETE",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );

  resetBrowserSessionClientState();
  return body.account;
}

export async function sendSystemEmailPreview(
  previewId: string
): Promise<SentSystemEmailPreviewRecord> {
  const body = await readJson<SentSystemEmailPreviewRecord>(
    await fetch(`${API_BASE}/v1/internal/system-email-previews/send`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify({ id: previewId })
    })
  );

  return body;
}

export function peekMemberTokens(includeScope = false): MemberTokenRecord[] | undefined {
  return peekDashboardJson<{ tokens: MemberTokenRecord[] }>(
    `/v1/member/tokens${includeScope ? "?include_scope=true" : ""}`,
    { allowStale: true }
  )?.tokens;
}

export async function listMemberTokens(includeScope = false): Promise<MemberTokenRecord[]> {
  const body = await readDashboardJson<{ tokens: MemberTokenRecord[] }>(
    `/v1/member/tokens${includeScope ? "?include_scope=true" : ""}`,
    "configuration"
  );

  return body.tokens;
}

export async function getAdminAnalyticsSummary(): Promise<AdminAnalyticsSummary> {
  const body = await readJson<{ summary: AdminAnalyticsSummary }>(
    await fetch(`${API_BASE}/v1/admin/analytics/summary`, {
      credentials: "include"
    })
  );

  return body.summary;
}

export async function getAdminMalformedRejectionBreakdown(): Promise<AdminMalformedRejectionBreakdown> {
  const body = await readJson<{ breakdown: AdminMalformedRejectionBreakdown }>(
    await fetch(`${API_BASE}/v1/admin/analytics/malformed-rejections`, {
      credentials: "include"
    })
  );

  return body.breakdown;
}

export async function getAdminAnalyticsAccessStatus(): Promise<AdminAnalyticsAccessStatus> {
  return await readJson<AdminAnalyticsAccessStatus>(
    await fetch(`${API_BASE}/v1/admin/analytics/access-status`, {
      credentials: "include",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000)
    })
  );
}

export function peekProjects(projectId?: string): ProjectRecord[] | undefined {
  const body = peekDashboardJson<{
    projects: Array<
      Omit<ProjectRecord, "metrics"> & { metrics?: Partial<ProjectRecord["metrics"]> }
    >;
  }>(
    `/v1/projects${projectId === undefined ? "" : `?${new URLSearchParams({ project_id: projectId })}`}`,
    { allowStale: true }
  );
  return body?.projects.map(normalizeProjectRecord);
}

export async function listProjects(
  projectId?: string,
  options: { refresh?: boolean } = {}
): Promise<ProjectRecord[]> {
  const body = await readDashboardJson<{
    projects: Array<
      Omit<ProjectRecord, "metrics"> & { metrics?: Partial<ProjectRecord["metrics"]> }
    >;
  }>(
    `/v1/projects${projectId === undefined ? "" : `?${new URLSearchParams({ project_id: projectId })}`}`,
    "live",
    options
  );

  return body.projects.map(normalizeProjectRecord);
}

export async function listServices(projectId: string, limit = 100): Promise<ServiceRecord[]> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new Error("invalid_service_page_limit");
  const services = new Map<string, ServiceRecord>();
  for (let offset = 0; offset <= 100_000; offset += limit) {
    const searchParams = new URLSearchParams({
      project_id: projectId,
      limit: String(limit),
      offset: String(offset)
    });
    const body = await readJson<{ services: ServiceRecord[] }>(
      await fetch(`${API_BASE}/v1/services?${searchParams}`, { credentials: "include" })
    );
    for (const service of body.services) services.set(service.service_id, service);
    if (body.services.length < limit) return [...services.values()];
  }
  throw new Error("service_inventory_limit_exceeded");
}

export async function createProject(payload: {
  name: string;
  slug: string;
  environment_default: string;
  color_tag?: ProjectRecord["color_tag"];
  website_url?: string | null;
  weekly_report_timezone?: string;
}): Promise<ProjectRecord> {
  const body = await readJson<{
    project: Omit<ProjectRecord, "metrics"> & { metrics?: Partial<ProjectRecord["metrics"]> };
  }>(
    await fetch(`${API_BASE}/v1/projects`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify({
        ...payload,
        weekly_report_timezone: payload.weekly_report_timezone ?? getBrowserTimeZone()
      })
    })
  );

  invalidateDashboardReads("/v1/projects");
  const project = normalizeProjectRecord(body.project);
  void observeWebActivationStep("project_created");
  return project;
}

export async function updateProject(
  projectId: string,
  payload: {
    name?: string;
    slug?: string;
    environment_default?: string;
    color_tag?: ProjectRecord["color_tag"];
    website_url?: string | null;
  }
): Promise<ProjectRecord> {
  const body = await readJson<{
    project: Omit<ProjectRecord, "metrics"> & { metrics?: Partial<ProjectRecord["metrics"]> };
  }>(
    await fetch(`${API_BASE}/v1/projects/${projectId}`, {
      method: "PATCH",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );

  invalidateDashboardReads("/v1/projects");
  return normalizeProjectRecord(body.project);
}

export async function uploadProjectIcon(projectId: string, file: File): Promise<ProjectRecord> {
  const contentType = file.type || "image/png";
  const headers = buildBrowserSessionHeaders(false);
  headers["Content-Type"] = contentType;
  const body = await readJson<{
    project: Omit<ProjectRecord, "metrics"> & { metrics?: Partial<ProjectRecord["metrics"]> };
  }>(
    await fetch(`${API_BASE}/v1/projects/${projectId}/icon`, {
      method: "POST",
      credentials: "include",
      headers,
      body: file
    })
  );

  invalidateDashboardReads("/v1/projects");
  return normalizeProjectRecord(body.project);
}

export async function refreshProjectIcon(
  projectId: string
): Promise<{ saved: boolean; project: ProjectRecord }> {
  const body = await readJson<{
    saved: boolean;
    project: Omit<ProjectRecord, "metrics"> & { metrics?: Partial<ProjectRecord["metrics"]> };
  }>(
    await fetch(`${API_BASE}/v1/projects/${projectId}/icon/refresh`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders()
    })
  );

  invalidateDashboardReads("/v1/projects");
  return {
    saved: body.saved,
    project: normalizeProjectRecord(body.project)
  };
}

export async function deleteProjectIcon(projectId: string): Promise<ProjectRecord> {
  const body = await readJson<{
    project: Omit<ProjectRecord, "metrics"> & { metrics?: Partial<ProjectRecord["metrics"]> };
  }>(
    await fetch(`${API_BASE}/v1/projects/${projectId}/icon`, {
      method: "DELETE",
      credentials: "include",
      headers: buildBrowserSessionHeaders()
    })
  );

  invalidateDashboardReads("/v1/projects");
  return normalizeProjectRecord(body.project);
}

export async function deleteProject(projectId: string): Promise<DeletedProjectRecord> {
  const body = await readJson<{ project: DeletedProjectRecord }>(
    await fetch(`${API_BASE}/v1/projects/${projectId}`, {
      method: "DELETE",
      credentials: "include",
      headers: buildBrowserSessionHeaders()
    })
  );

  clearDashboardReads();
  return body.project;
}

export async function getProjectCapturePolicy(
  projectId: string
): Promise<ProjectCapturePolicyResponse> {
  return readDashboardJson<ProjectCapturePolicyResponse>(
    `/v1/projects/${projectId}/capture-policy`,
    "configuration"
  );
}

export async function updateProjectCapturePolicy(
  projectId: string,
  payload: ProjectCapturePolicyUpdate
): Promise<ProjectCapturePolicyResponse> {
  const updated = await readJson<ProjectCapturePolicyResponse>(
    await fetch(`${API_BASE}/v1/projects/${projectId}/capture-policy`, {
      method: "PATCH",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );
  invalidateDashboardReads(`/v1/projects/${projectId}/capture-policy`);
  invalidateDashboardReads(`/v1/projects/${projectId}/setup-summary`);
  return updated;
}

export async function getProjectImprovementSettings(
  projectId: string
): Promise<ProjectImprovementSettingsResponse> {
  return readDashboardJson<ProjectImprovementSettingsResponse>(
    `/v1/projects/${projectId}/improvement-settings`,
    "configuration"
  );
}

export async function updateProjectImprovementSettings(
  projectId: string,
  payload: ProjectImprovementSettingsUpdate
): Promise<ProjectImprovementSettingsResponse> {
  const updated = await readJson<ProjectImprovementSettingsResponse>(
    await fetch(`${API_BASE}/v1/projects/${projectId}/improvement-settings`, {
      method: "PATCH",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );
  invalidateDashboardReads(`/v1/projects/${projectId}/improvement-settings`);
  invalidateDashboardReads(`/v1/projects/${projectId}/setup-summary`);
  return updated;
}

export async function listProjectTokens(projectId: string): Promise<ProjectTokenRecord[]> {
  const body = await readJson<{ tokens: ProjectTokenRecord[] }>(
    await fetch(`${API_BASE}/v1/projects/${projectId}/tokens`, {
      credentials: "include"
    })
  );

  return body.tokens;
}

export async function listProjectWeeklyReportChannels(
  projectId: string,
  limit = 20
): Promise<WeeklyReportChannelRecord[]> {
  const searchParams = new URLSearchParams({
    project_id: projectId,
    limit: String(limit)
  });

  const body = await readDashboardJson<{ channels: WeeklyReportChannelRecord[] }>(
    `/v1/weekly-report-channels?${searchParams.toString()}`,
    "configuration"
  );

  return body.channels;
}

export async function createProjectWeeklyReportChannel(payload: {
  project_id: string;
  channel: "email" | "slack";
  config: { to: string[] } | { slack_destination_id: string } | { webhook_url: string };
  schedule: WeeklyReportChannelRecord["schedule"];
  is_enabled?: boolean;
}): Promise<WeeklyReportChannelRecord> {
  const body = await readJson<{ channel: WeeklyReportChannelRecord }>(
    await fetch(`${API_BASE}/v1/weekly-report-channels`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify({
        project_id: payload.project_id,
        channel: payload.channel,
        config: payload.config,
        schedule: payload.schedule,
        is_enabled: payload.is_enabled ?? true
      })
    })
  );

  invalidateDashboardReads("/v1/weekly-report-channels");
  return body.channel;
}

export async function updateProjectWeeklyReportChannel(
  channelId: string,
  payload: {
    config?: { to: string[] } | { slack_destination_id: string } | { webhook_url: string };
    schedule?: WeeklyReportChannelRecord["schedule"];
    is_enabled?: boolean;
  }
): Promise<WeeklyReportChannelRecord> {
  const body = await readJson<{ channel: WeeklyReportChannelRecord }>(
    await fetch(`${API_BASE}/v1/weekly-report-channels/${channelId}`, {
      method: "PATCH",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );

  invalidateDashboardReads("/v1/weekly-report-channels");
  return body.channel;
}

export async function deleteProjectWeeklyReportChannel(channelId: string): Promise<void> {
  const response = await fetch(`${API_BASE}/v1/weekly-report-channels/${channelId}`, {
    method: "DELETE",
    credentials: "include",
    headers: buildBrowserSessionHeaders()
  });

  if (!response.ok) {
    await readJson(response);
  }
  invalidateDashboardReads("/v1/weekly-report-channels");
}

export async function createProjectToken(
  projectId: string,
  payload: { label: string; allowed_origins?: string[] }
): Promise<CreatedProjectToken> {
  const body = await readJson<{ token: CreatedProjectToken }>(
    await fetch(`${API_BASE}/v1/projects/${projectId}/tokens`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );

  return body.token;
}

export async function revokeProjectToken(projectId: string, tokenId: string): Promise<void> {
  await readJson(
    await fetch(`${API_BASE}/v1/projects/${projectId}/tokens/${tokenId}/revoke`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders()
    })
  );
}

export async function listProjectProbeActivations(
  projectId: string
): Promise<ProbeActivationRecord[]> {
  const body = await readDashboardJson<{ activations: ProbeActivationRecord[] }>(
    `/v1/projects/${projectId}/probes`,
    "live"
  );

  return body.activations;
}

export async function createProjectProbeActivation(
  projectId: string,
  payload: {
    label_pattern: string;
    service: string;
    environment: string;
    ttl_seconds: number;
    trigger_ttl_seconds: number;
  }
): Promise<CreatedProbeActivation> {
  const updated = await readJson<CreatedProbeActivation>(
    await fetch(`${API_BASE}/v1/projects/${projectId}/probes/activate`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );
  invalidateDashboardReads(`/v1/projects/${projectId}/probes`);
  return updated;
}

export async function listProjectAvailabilityChecks(
  projectId: string,
  limit = 20,
  options: {
    refresh?: boolean;
    includeIncidentSeverity?: boolean;
    includeMaintenance?: boolean;
  } = {}
): Promise<{ checks: AvailabilityCheckRecord[]; limits: AvailabilityCheckLimits }> {
  const path = `/v1/projects/${projectId}/availability-checks?limit=${encodeURIComponent(String(limit))}`;
  const read = (path: string): ReturnType<typeof listProjectAvailabilityChecks> =>
    readDashboardJson(path, "live", options);

  const fields = [
    ...(options.includeIncidentSeverity ? ["&include_incident_severity=true"] : []),
    ...(options.includeMaintenance ? ["&include_maintenance=true"] : [])
  ];
  if (fields.length > 0) {
    try {
      return await read(path + fields.join(""));
    } catch (error) {
      if (
        !(
          error instanceof ApiRequestError &&
          error.status === 400 &&
          error.code === "invalid_query"
        )
      )
        throw error;
    }
  }
  if (options.includeMaintenance && options.includeIncidentSeverity) {
    try {
      return await read(`${path}&include_incident_severity=true`);
    } catch (error) {
      if (
        !(
          error instanceof ApiRequestError &&
          error.status === 400 &&
          error.code === "invalid_query"
        )
      )
        throw error;
    }
  }
  return read(path);
}

export async function getProjectAvailabilityCheck(
  projectId: string,
  checkId: string
): Promise<{ check: AvailabilityCheckRecord; limits: AvailabilityCheckLimits }> {
  return await readDashboardJson<{
    check: AvailabilityCheckRecord;
    limits: AvailabilityCheckLimits;
  }>(`/v1/projects/${projectId}/availability-checks/${checkId}`, "live");
}

export async function createProjectAvailabilityCheck(
  projectId: string,
  payload: {
    name: string;
    url: string;
    method: "GET" | "HEAD";
    expected_status_min: number;
    expected_status_max: number;
    timeout_ms: number;
    interval_seconds: number;
    failure_threshold: number;
    recovery_threshold: number;
    environment?: string;
    incident_severity?: AvailabilityCheckRecord["incident_severity"];
    service_name?: string | null;
    enabled: boolean;
  }
): Promise<AvailabilityCheckRecord> {
  const body = await readJson<{ check: AvailabilityCheckRecord }>(
    await fetch(`${API_BASE}/v1/projects/${projectId}/availability-checks`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );

  invalidateDashboardReads(`/v1/projects/${projectId}/availability-checks`);
  invalidateDashboardReads(`/v1/projects/${projectId}/overview-health`);
  invalidateDashboardReads(`/v1/projects/${projectId}/setup-summary`);
  invalidateDashboardReads("/v1/projects", "resource");
  return body.check;
}

export async function updateProjectAvailabilityCheck(
  projectId: string,
  checkId: string,
  payload: {
    name?: string;
    url?: string;
    method?: "GET" | "HEAD";
    expected_status_min?: number;
    expected_status_max?: number;
    timeout_ms?: number;
    interval_seconds?: number;
    failure_threshold?: number;
    recovery_threshold?: number;
    environment?: string;
    incident_severity?: AvailabilityCheckRecord["incident_severity"];
    service_name?: string | null;
    enabled?: boolean;
  }
): Promise<AvailabilityCheckRecord> {
  const body = await readJson<{ check: AvailabilityCheckRecord }>(
    await fetch(`${API_BASE}/v1/projects/${projectId}/availability-checks/${checkId}`, {
      method: "PATCH",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );

  invalidateDashboardReads(`/v1/projects/${projectId}/availability-checks`);
  invalidateDashboardReads(`/v1/projects/${projectId}/overview-health`);
  invalidateDashboardReads(`/v1/projects/${projectId}/setup-summary`);
  invalidateDashboardReads("/v1/projects", "resource");
  return body.check;
}

export async function deleteProjectAvailabilityCheck(
  projectId: string,
  checkId: string
): Promise<void> {
  await readJson(
    await fetch(`${API_BASE}/v1/projects/${projectId}/availability-checks/${checkId}`, {
      method: "DELETE",
      credentials: "include",
      headers: buildBrowserSessionHeaders()
    })
  );
  invalidateDashboardReads(`/v1/projects/${projectId}/availability-checks`);
  invalidateDashboardReads(`/v1/projects/${projectId}/overview-health`);
  invalidateDashboardReads(`/v1/projects/${projectId}/setup-summary`);
  invalidateDashboardReads("/v1/projects", "resource");
}

export async function testProjectAvailabilityCheck(
  projectId: string,
  payload: {
    url: string;
    method: "GET" | "HEAD";
    expected_status_min: number;
    expected_status_max: number;
    timeout_ms: number;
  }
): Promise<AvailabilityCheckTestResult> {
  return await readJson<AvailabilityCheckTestResult>(
    await fetch(`${API_BASE}/v1/projects/${projectId}/availability-checks/test`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );
}

export async function listProjectAvailabilityCheckResults(
  projectId: string,
  checkId: string,
  limit = 20,
  includeMaintenance = false
): Promise<AvailabilityCheckResultRecord[]> {
  const path = `${API_BASE}/v1/projects/${projectId}/availability-checks/${checkId}/results?limit=${encodeURIComponent(String(limit))}`;
  return (
    await readAvailabilityHistory(path, includeMaintenance, async (url) =>
      readJson<{ results: AvailabilityCheckResultRecord[] }>(
        await fetch(url, { credentials: "include" })
      )
    )
  ).results;
}

export async function listProjectAvailabilityCheckDailyRollups(
  projectId: string,
  checkId: string,
  limit = 30,
  options: { refresh?: boolean; includeMaintenance?: boolean } = {}
): Promise<AvailabilityCheckDailyRollupRecord[]> {
  const body = await readAvailabilityHistory(
    `/v1/projects/${projectId}/availability-checks/${checkId}/daily-rollups?limit=${encodeURIComponent(String(limit))}`,
    options.includeMaintenance === true,
    (path) =>
      readDashboardJson<{ rollups: AvailabilityCheckDailyRollupRecord[] }>(path, "history", options)
  );

  return body.rollups;
}

async function readAvailabilityHistory<T>(
  path: string,
  includeMaintenance: boolean,
  read: (path: string) => Promise<T>
): Promise<T> {
  if (includeMaintenance) {
    try {
      return await read(`${path}&include_maintenance=true`);
    } catch (error) {
      if (
        !(
          error instanceof ApiRequestError &&
          error.status === 400 &&
          error.code === "invalid_query"
        )
      )
        throw error;
    }
  }
  return read(path);
}

export async function deactivateProjectProbeActivation(
  projectId: string,
  activationId: string
): Promise<ProbeActivationRecord> {
  const body = await readJson<{ deactivated: ProbeActivationRecord }>(
    await fetch(`${API_BASE}/v1/projects/${projectId}/probes/deactivate`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify({ activation_id: activationId })
    })
  );

  invalidateDashboardReads(`/v1/projects/${projectId}/probes`);
  return body.deactivated;
}

export async function createMemberToken(payload: {
  label: string;
  scope?: import("../../../../packages/shared-types/src/index.js").MemberTokenScopeDeclaration;
  expires_at?: string;
}): Promise<CreatedMemberToken> {
  const body = await readJson<{ token: CreatedMemberToken }>(
    await fetch(`${API_BASE}/v1/member/tokens`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );

  invalidateDashboardReads("/v1/member/tokens");
  return body.token;
}

export async function revokeMemberToken(tokenId: string): Promise<void> {
  await readJson(
    await fetch(`${API_BASE}/v1/member/tokens/${tokenId}/revoke`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders()
    })
  );
  invalidateDashboardReads("/v1/member/tokens");
}

export {
  listProjectAlerts,
  createProjectAlert,
  updateProjectAlert,
  deleteAlert
} from "./api-alerts.js";

export {
  listProjectWebhooks,
  createProjectWebhook,
  listProjectWebhookDeliveries,
  testProjectWebhook,
  updateProjectWebhook,
  deleteProjectWebhook,
  retryProjectWebhookDelivery
} from "./api-webhooks.js";
