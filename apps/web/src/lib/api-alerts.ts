import {
  API_BASE,
  buildBrowserSessionHeaders,
  invalidateDashboardReads,
  readDashboardJson,
  readJson
} from "./api-client.js";
import { shouldRetryWithoutAlertScope } from "../../../../packages/alert-client/src/index.js";
import { AlertEnvironmentsSchema } from "../../../../packages/shared-types/src/alert-environments.js";
import { AlertScopeSchema } from "../../../../packages/shared-types/src/alert-scope.js";
import type {
  AlertChannel,
  AlertConditionType,
  AlertSeverityLifecycleScope,
  AlertRecord
} from "./api-types.js";

export async function listProjectAlerts(
  projectId: string,
  limit = 20,
  options: { includeScope?: boolean; includeEnvironments?: boolean } = {}
): Promise<AlertRecord[]> {
  const searchParams = new URLSearchParams({
    project_id: projectId,
    limit: String(limit)
  });

  let body: { alerts: AlertRecord[] };
  if (options.includeScope !== true && options.includeEnvironments !== true) {
    body = await readDashboardJson(`/v1/alerts?${searchParams}`, "configuration");
  } else {
    if (options.includeScope) searchParams.set("include_scope", "true");
    if (options.includeEnvironments) searchParams.set("include_environments", "true");
    const request = (): Promise<Response> =>
      fetch(`${API_BASE}/v1/alerts?${searchParams}`, { credentials: "include" });
    let response = await request();
    for (const option of ["include_environments", "include_scope"]) {
      if (response.status !== 400) break;
      if (!searchParams.has(option)) continue;
      const error: unknown = await response
        .clone()
        .json()
        .catch(() => null);
      if (!shouldRetryWithoutAlertScope(response.status, error)) break;
      searchParams.delete(option);
      response = await request();
    }
    body = await readJson(response);
  }

  return body.alerts.map((alert) => {
    const record = { ...alert };
    if (record.scope !== undefined) {
      const scope = AlertScopeSchema.safeParse(record.scope);
      record.scope = scope.success ? scope.data : null;
    }
    if (record.environments !== undefined) {
      const environments = AlertEnvironmentsSchema.safeParse(record.environments);
      if (environments.success) record.environments = environments.data;
      else delete record.environments;
    }
    return record;
  });
}

export async function createProjectAlert(payload: {
  project_id: string;
  service_id?: string;
  environments?: string[];
  channel: AlertChannel;
  condition_type: AlertConditionType;
  severity_min?: "low" | "medium" | "high" | "critical";
  severity_lifecycle_scope?: AlertSeverityLifecycleScope;
  cooldown_seconds?: number;
  config: Record<string, unknown>;
  is_enabled?: boolean;
  signing?: "hmac_sha256_v1";
}): Promise<AlertRecord> {
  const body = await readJson<{ alert: AlertRecord }>(
    await fetch(`${API_BASE}/v1/alerts`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify({
        project_id: payload.project_id,
        service_id: payload.service_id,
        environments: payload.environments,
        channel: payload.channel,
        condition_type: payload.condition_type,
        severity_min: payload.severity_min,
        severity_lifecycle_scope: payload.severity_lifecycle_scope,
        cooldown_seconds: payload.cooldown_seconds ?? 0,
        config: payload.config,
        is_enabled: payload.is_enabled ?? true,
        signing: payload.signing
      })
    })
  );

  invalidateDashboardReads("/v1/alerts");
  return body.alert;
}

export async function updateProjectAlert(
  alertId: string,
  projectId: string,
  payload: {
    service_id?: string | null;
    environments?: string[];
    channel?: AlertChannel;
    condition_type?: AlertConditionType;
    severity_min?: "low" | "medium" | "high" | "critical" | null;
    severity_lifecycle_scope?: AlertSeverityLifecycleScope | null;
    cooldown_seconds?: number;
    config?: Record<string, unknown> | null;
    is_enabled?: boolean;
    rotate_signing_secret?: true;
  }
): Promise<AlertRecord> {
  const body = await readJson<{ alert: AlertRecord }>(
    await fetch(`${API_BASE}/v1/alerts/${alertId}?project_id=${encodeURIComponent(projectId)}`, {
      method: "PATCH",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );

  invalidateDashboardReads("/v1/alerts");
  return body.alert;
}

export async function deleteAlert(alertId: string, projectId: string): Promise<void> {
  const response = await fetch(
    `${API_BASE}/v1/alerts/${alertId}?project_id=${encodeURIComponent(projectId)}`,
    {
      method: "DELETE",
      credentials: "include",
      headers: buildBrowserSessionHeaders()
    }
  );

  if (!response.ok) {
    await readJson(response);
  }
  invalidateDashboardReads("/v1/alerts");
}
