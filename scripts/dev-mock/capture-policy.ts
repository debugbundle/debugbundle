import {
  CapturePolicyUpdateSchema,
  getCapturePolicyOverrides,
  isImmediateRequestIncident,
  resolvePolicy,
  type CapturePolicyRecord
} from "../../packages/shared-types/src/capture-policy.js";
import type { RequestRouteSuggestions } from "../../packages/shared-types/src/request-route-suggestions.js";
import type { MockResponse } from "./api.js";
import type { MockRecord } from "./fixtures.js";

export function createMockCapturePolicy(projects: MockRecord[], isSignedIn: () => boolean) {
  const exampleProject = "00000000-0000-4000-8000-000000000001";
  const records = new Map<string, CapturePolicyRecord>();
  const loadedAt = Date.now();
  const hoursAgo = (hours: number) => new Date(loadedAt - hours * 3_600_000).toISOString();
  const evidence = {
    route: "/checkout/preview",
    method: "GET",
    service: "saycheese-frontend",
    environment: "production",
    prior_success_at: hoursAgo(8),
    deployed_at: hoursAgo(4),
    first_404_at: hoursAgo(3),
    last_404_at: hoursAgo(1),
    retained_404_count: 5,
    policy_scope: "project"
  } as const;
  return (
    method: string,
    route: string,
    projectId: string | null,
    payload?: unknown
  ): MockResponse | undefined => {
    const suggestions = route === "/v1/capture-policy/404-suggestions";
    if (!suggestions && route !== "/v1/capture-policy") return;
    if (!isSignedIn()) return { status: 401, body: { error: "invalid_session" } };
    const id = projectId ?? exampleProject;
    if ((suggestions && !projectId) || !projects.some((p) => p["project_id"] === id))
      return { status: 404, body: { error: "project_not_found" } };
    const record: CapturePolicyRecord = records.get(id) ?? {
      project_id: id,
      updated_at: new Date(loadedAt).toISOString(),
      preset: "balanced",
      capture_logs: null,
      capture_breadcrumbs: null,
      capture_probe_events: null,
      capture_request_events: id === exampleProject ? "all" : null,
      immediate_client_error_statuses: null,
      immediate_client_error_path_rules: null
    };
    if (!suggestions && method === "PATCH") {
      const update = CapturePolicyUpdateSchema.safeParse(payload);
      if (!update.success) return { status: 400, body: { error: "invalid_payload" } };
      Object.assign(record, update.data, { updated_at: new Date().toISOString() });
      records.set(id, record);
    } else if (method !== "GET") return { status: 405, body: { error: "method_not_allowed" } };
    const policy = resolvePolicy(record);
    if (!suggestions)
      return {
        status: 200,
        body: { access_mode: "manage", policy, overrides: getCapturePolicyOverrides(record) }
      };
    const body: RequestRouteSuggestions = { coverage: "limited", suggestions: [] };
    if (policy.capture_request_events === "all") {
      body.coverage = "all_requests";
      if (id === exampleProject)
        body.suggestions.push({
          ...evidence,
          already_promoted: isImmediateRequestIncident({
            responseStatus: 404,
            requestPath: evidence.route,
            httpMethod: evidence.method,
            capturePreset: policy.preset,
            immediateClientErrorStatuses: policy.immediate_client_error_statuses,
            immediateClientErrorPathRules: policy.immediate_client_error_path_rules
          })
        });
    }
    return { status: 200, body };
  };
}
