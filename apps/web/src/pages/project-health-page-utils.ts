import {
  listProjectAvailabilityCheckDailyRollups,
  listProjectAvailabilityCheckResults,
  listProjectAvailabilityChecks,
  isInvalidSessionError,
  type AvailabilityCheckLimits,
  type AvailabilityCheckDailyRollupRecord,
  type AvailabilityCheckRecord,
  type AvailabilityCheckResultRecord
} from "../lib/api.js";
import {
  deriveHealthStatusImpact,
  formatDowntime as formatStatusDowntime,
  formatHealthStatusLabel,
  type HealthStatusImpact
} from "./health-status-page-utils.js";

export interface AvailabilityCheckFormState {
  name: string;
  url: string;
  method: "GET" | "HEAD";
  expected_status_min: string;
  expected_status_max: string;
  timeout_ms: string;
  interval_seconds: string;
  failure_threshold: string;
  recovery_threshold: string;
  environment: string;
  incident_severity?: AvailabilityCheckRecord["incident_severity"];
  service_name: string;
  enabled: boolean;
}

const DEFAULT_NEW_CHECK_INTERVAL_SECONDS = 60;
const MIN_AUTO_REFRESH_INTERVAL_MS = 15_000;
export const PENDING_HEALTH_CHECK_REFRESH_INTERVAL_MS = 2_000;

export interface AvailabilityChecksRefreshState {
  checks: AvailabilityCheckRecord[];
  limits: AvailabilityCheckLimits;
  selectedCheckId: string | null;
}

export function getDefaultAvailabilityCheckIntervalSeconds(
  limits: AvailabilityCheckLimits | null
): number {
  return Math.max(limits?.min_interval_seconds ?? 300, DEFAULT_NEW_CHECK_INTERVAL_SECONDS);
}

export function getDefaultAvailabilityFailureThreshold(
  limits: AvailabilityCheckLimits | null
): number {
  return limits?.recommended_failure_threshold ?? 3;
}

export function getHealthChecksAutoRefreshIntervalMs(
  checks: AvailabilityCheckRecord[] | null
): number | null {
  if (checks === null) {
    return null;
  }

  const activeIntervals = checks
    .filter((check) => check.enabled && check.status !== "paused")
    .map((check) => check.interval_seconds * 1_000)
    .filter((intervalMs) => Number.isFinite(intervalMs) && intervalMs > 0);

  if (activeIntervals.length === 0) {
    return null;
  }

  return Math.max(Math.min(...activeIntervals), MIN_AUTO_REFRESH_INTERVAL_MS);
}

export function hasPendingInitialHealthCheckResult(
  checks: AvailabilityCheckRecord[] | null
): boolean {
  return (checks ?? []).some(
    (check) =>
      check.enabled &&
      check.status === "unknown" &&
      check.last_checked_at === null &&
      check.next_check_at !== null
  );
}

export function buildCheckDraft(formState: AvailabilityCheckFormState): {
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
} | null {
  if (formState.name.trim() === "" || formState.url.trim() === "") {
    return null;
  }

  const expectedStatusMin = Number.parseInt(formState.expected_status_min, 10);
  const expectedStatusMax = Number.parseInt(formState.expected_status_max, 10);
  const timeoutMs = Number.parseInt(formState.timeout_ms, 10);
  const intervalSeconds = Number.parseInt(formState.interval_seconds, 10);
  const failureThreshold = Number.parseInt(formState.failure_threshold, 10);
  const recoveryThreshold = Number.parseInt(formState.recovery_threshold, 10);

  if (
    [
      expectedStatusMin,
      expectedStatusMax,
      timeoutMs,
      intervalSeconds,
      failureThreshold,
      recoveryThreshold
    ].some((value) => !Number.isFinite(value)) ||
    expectedStatusMin > expectedStatusMax
  ) {
    return null;
  }

  return {
    name: formState.name.trim(),
    url: formState.url.trim(),
    method: formState.method,
    expected_status_min: expectedStatusMin,
    expected_status_max: expectedStatusMax,
    timeout_ms: timeoutMs,
    interval_seconds: intervalSeconds,
    failure_threshold: failureThreshold,
    recovery_threshold: recoveryThreshold,
    enabled: formState.enabled,
    ...(formState.incident_severity === undefined
      ? {}
      : { incident_severity: formState.incident_severity }),
    ...(formState.environment.trim() === "" ? {} : { environment: formState.environment.trim() }),
    ...(formState.service_name.trim() === ""
      ? { service_name: null }
      : { service_name: formState.service_name.trim() })
  };
}

export function availabilityStatusVariant(
  status: AvailabilityCheckRecord["status"]
): "outline" | "success" | "warning" | "destructive" {
  if (status === "passing") {
    return "success";
  }
  if (status === "paused") {
    return "warning";
  }
  if (status === "failing") {
    return "destructive";
  }
  return "outline";
}

export function availabilityResultVariant(
  status: AvailabilityCheckResultRecord["status"]
): "success" | "warning" | "destructive" {
  if (status === "success") {
    return "success";
  }
  if (status === "http_status_mismatch") {
    return "warning";
  }
  return "destructive";
}

export function dailyStateVariant(
  state: AvailabilityCheckDailyRollupRecord["state"]
): "outline" | "success" | "warning" | "destructive" {
  if (state === "operational") {
    return "success";
  }
  if (state === "degraded" || state === "paused") {
    return "warning";
  }
  if (state === "down") {
    return "destructive";
  }
  return "outline";
}

export function dailyStateClassName(
  rollup: AvailabilityCheckDailyRollupRecord,
  failureThreshold: number
): string | undefined {
  const impact = deriveHealthStatusImpact(rollup, failureThreshold);

  if (impact === "outage") {
    // Override the Badge's dark state colors for legacy outage rollups too.
    return "bg-destructive/10 text-destructive dark:bg-destructive/20 dark:text-destructive";
  }
  if (impact === "elevated") {
    return "bg-warning text-warning-foreground";
  }
  if (impact === "minor") {
    return "bg-warning/35 text-warning-foreground dark:bg-warning/20 dark:text-warning";
  }
  return undefined;
}

export function formatDailyStateLabel(
  rollup: AvailabilityCheckDailyRollupRecord,
  failureThreshold: number
): string {
  const impact = deriveHealthStatusImpact(rollup, failureThreshold);

  if (impact === "outage") {
    return "Down";
  }
  return impact === "minor" || impact === "elevated"
    ? formatDailyImpactLabel(impact)
    : formatHealthStatusLabel(rollup.state);
}

export function formatAvailabilityStatus(status: AvailabilityCheckRecord["status"]): string {
  return status === "unknown"
    ? "Unknown"
    : status === "passing"
      ? "Passing"
      : status === "failing"
        ? "Failing"
        : "Paused";
}

export function formatPausedReason(reason: string): string {
  if (reason === "disabled") {
    return "Disabled";
  }
  if (reason === "plan_check_limit_exceeded") {
    return "Over plan check limit";
  }
  if (reason === "plan_monitored_project_limit_exceeded") {
    return "Over monitored project limit";
  }
  if (reason === "plan_organization_check_limit_exceeded") {
    return "Over organization check limit";
  }
  if (reason === "plan_interval_too_low") {
    return "Interval below plan minimum";
  }
  return reason;
}

export function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(value));
}

function formatDailyImpactLabel(impact: Extract<HealthStatusImpact, "minor" | "elevated">): string {
  return impact === "minor" ? "Brief interruption" : "Unstable";
}

export function formatDay(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(new Date(`${value}T00:00:00.000Z`));
}

export function formatDowntime(seconds: number): string {
  return seconds <= 0 ? "No recorded downtime" : formatStatusDowntime(seconds);
}

export function getAvailabilityErrorMessage(error: unknown): string {
  if (isInvalidSessionError(error)) {
    return "Your session expired. Refresh the page and sign in again.";
  }

  if (error instanceof Error) {
    switch (error.message) {
      case "availability_severity_writes_disabled":
        return "Incident severity editing is temporarily unavailable. Try again later.";
      case "availability_check_limit_reached":
        return "This project or organization already uses the health-check capacity allowed by the current plan.";
      case "availability_check_interval_too_low":
        return "The polling interval is lower than the minimum allowed by the current plan.";
      case "invalid_check_target":
        return "The check URL must be a safe public HTTP or HTTPS endpoint reachable from outside your network.";
      case "forbidden":
        return "Only project owners and admins can manage health checks.";
      default:
        return "Could not complete the health-check request.";
    }
  }

  return "Could not complete the health-check request.";
}

export async function loadProjectAvailabilityChecks(input: {
  projectId: string;
  setChecks: (value: AvailabilityCheckRecord[] | null) => void;
  setLimits: (value: AvailabilityCheckLimits | null) => void;
  setLoadErrorMessage: (value: string | null) => void;
}): Promise<void> {
  try {
    const response = await listProjectAvailabilityChecks(input.projectId, 50, {
      includeIncidentSeverity: true,
      includeMaintenance: true
    });
    input.setChecks(response.checks);
    input.setLimits(response.limits);
    input.setLoadErrorMessage(null);
  } catch (error) {
    input.setChecks([]);
    input.setLimits(null);
    input.setLoadErrorMessage(getAvailabilityErrorMessage(error));
  }
}

export async function refreshProjectAvailabilityChecks(input: {
  projectId: string;
  setChecks: (value: AvailabilityCheckRecord[] | null) => void;
  setLimits: (value: AvailabilityCheckLimits | null) => void;
  setLoadErrorMessage: (value: string | null) => void;
  preferredCheckId: string | null;
  setSelectedCheckId: (value: string | null) => void;
}): Promise<AvailabilityChecksRefreshState> {
  const response = await listProjectAvailabilityChecks(input.projectId, 50, {
    refresh: true,
    includeIncidentSeverity: true,
    includeMaintenance: true
  });
  input.setChecks(response.checks);
  input.setLimits(response.limits);
  input.setLoadErrorMessage(null);

  if (response.checks.length === 0) {
    input.setSelectedCheckId(null);
    return {
      checks: response.checks,
      limits: response.limits,
      selectedCheckId: null
    };
  }

  const nextSelectedCheckId =
    input.preferredCheckId !== null &&
    response.checks.some((check) => check.check_id === input.preferredCheckId)
      ? input.preferredCheckId
      : response.checks[0]!.check_id;
  input.setSelectedCheckId(nextSelectedCheckId);

  return {
    checks: response.checks,
    limits: response.limits,
    selectedCheckId: nextSelectedCheckId
  };
}

export async function loadProjectAvailabilityCheckHistory(input: {
  projectId: string;
  selectedCheckId: string;
  setResults: (value: AvailabilityCheckResultRecord[] | null) => void;
  setRollups: (value: AvailabilityCheckDailyRollupRecord[] | null) => void;
  setHistoryError?: (value: string | null) => void;
  refresh?: boolean;
}): Promise<void> {
  const [results, rollups] = await Promise.allSettled([
    listProjectAvailabilityCheckResults(input.projectId, input.selectedCheckId, 20, true),
    listProjectAvailabilityCheckDailyRollups(input.projectId, input.selectedCheckId, 30, {
      refresh: input.refresh === true,
      includeMaintenance: true
    })
  ]);
  input.setResults(results.status === "fulfilled" ? results.value : []);
  input.setRollups(rollups.status === "fulfilled" ? rollups.value : []);
  input.setHistoryError?.(
    rollups.status === "rejected" && !isInvalidSessionError(rollups.reason)
      ? getAvailabilityErrorMessage(rollups.reason)
      : null
  );
}
