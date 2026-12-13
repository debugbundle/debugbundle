import {
  createEventEnvelope,
  isImmediateRequestIncident,
  buildCaptureRuleEvaluationContext,
  evaluateCaptureRules,
  type CaptureRule,
  type ResolvedCapturePolicy
} from "../../shared-types/src/index.js";
import type { SecurityPreview, SecurityWatch } from "../../shared-types/src/security-events.js";
import { buildEventFingerprintContext } from "./index.js";

// Simulate a single redacted request. Sampling and client-only fields cannot be predicted.
export function previewSecurityWatch(
  project_id: string,
  watch: SecurityWatch,
  policy: ResolvedCapturePolicy,
  rules: readonly CaptureRule[]
): Omit<SecurityPreview, "coverage" | "preview_id" | "incident_status"> & {
  fingerprint: ReturnType<typeof buildEventFingerprintContext>["fingerprint"];
} {
  const eligible = isImmediateRequestIncident({
    responseStatus: watch.status,
    requestPath: watch.path,
    httpMethod: watch.method,
    capturePreset: policy.preset,
    immediateClientErrorStatuses: policy.immediate_client_error_statuses,
    immediateClientErrorPathRules: policy.immediate_client_error_path_rules
  });
  const event = createEventEnvelope({
    project_id,
    event_type: "request_event",
    service: {
      name: watch.service,
      environment: watch.environment,
      runtime: null,
      framework: null
    },
    payload: {
      method: watch.method,
      path: watch.path,
      query: {},
      headers: {},
      response_status: watch.status,
      duration_ms: 0
    }
  });
  const fingerprint = buildEventFingerprintContext(event, ["v1", "v2"]);
  const match = evaluateCaptureRules(
    rules,
    buildCaptureRuleEvaluationContext({
      project_id,
      event: {
        event_id: event.event_id,
        event_type: "request_event",
        service: { name: watch.service, environment: watch.environment },
        payload: event.payload
      },
      ...fingerprint
    }),
    new Date().toISOString()
  );
  const rule = rules.find((item) => item.id === match?.rule_id);
  return {
    eligible,
    state: !eligible
      ? "inactive"
      : match?.action === "allow"
        ? "immediate"
        : (match?.action ?? "immediate"),
    rule_id: rule?.id ?? null,
    action: rule?.action ?? null,
    count: rule?.threshold_count ?? null,
    window_seconds: rule?.threshold_window_seconds ?? null,
    group_by: rule?.threshold_group_by ?? null,
    fingerprint: fingerprint.fingerprint
  };
}
