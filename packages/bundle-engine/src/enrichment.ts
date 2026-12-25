import type { BundleV1, EventEnvelope } from "../../shared-types/src/index.js";
import { sanitizeTelemetry, type JsonValue } from "../../redaction/src/index.js";
import type { BundleBuildContext, BuildBundleJob } from "../../storage/src/index.js";
import {
  isBackendExceptionEnvelope,
  isLogEventEnvelope,
  isRequestEventEnvelope
} from "./envelope-selection.js";
import { isFrontendExceptionEnvelope } from "./frontend-context.js";

const INTERNAL_CONTEXT_KEYS = new Set(["evidence_reference"]);
const MAX_TIMELINE_ITEMS = 50;
const SUSPECT_DEPLOY_WINDOW_MINUTES = 60;

type TimelineItem = NonNullable<BundleV1["context"]["timeline"]>["items"][number];

function toIso(value: string): string {
  return new Date(value).toISOString();
}

export function buildApplicationContext(
  primary: EventEnvelope | null
): Record<string, unknown> | undefined {
  if (primary === null || primary.context === undefined) {
    return undefined;
  }
  const filtered: Record<string, unknown> = {};
  for (const key of Object.keys(primary.context).sort()) {
    if (INTERNAL_CONTEXT_KEYS.has(key)) continue;
    filtered[key] = primary.context[key];
  }
  if (Object.keys(filtered).length === 0) {
    return undefined;
  }
  const sanitized = sanitizeTelemetry(filtered);
  if (!sanitized.ok || sanitized.value === null || typeof sanitized.value !== "object" || Array.isArray(sanitized.value)) {
    return undefined;
  }
  return Object.keys(sanitized.value).length === 0 ? undefined : (sanitized.value as Record<string, unknown>);
}

export function buildOccurrenceDelta(
  sourceEnvelopes: readonly EventEnvelope[]
): BundleV1["context"]["occurrence_delta"] | undefined {
  if (sourceEnvelopes.length < 2) {
    return undefined;
  }

  const routes = new Set<string>();
  const browsers = new Set<string>();
  const oses = new Set<string>();
  const deployVersions = new Set<string>();
  let firstSeen: string | null = null;
  let latestSeen: string | null = null;

  for (const env of sourceEnvelopes) {
    const ts = toIso(env.occurred_at);
    if (firstSeen === null || ts < firstSeen) firstSeen = ts;
    if (latestSeen === null || ts > latestSeen) latestSeen = ts;

    if (isBackendExceptionEnvelope(env)) {
      const route =
        (env.payload.request as { route_template?: string | null }).route_template ??
        env.payload.request.path;
      if (route && env.payload.request.method.toUpperCase() !== "UNKNOWN") {
        routes.add(route);
      }
    } else if (isRequestEventEnvelope(env)) {
      routes.add(env.payload.route_template ?? env.payload.path);
    } else if (isFrontendExceptionEnvelope(env)) {
      if (env.payload.route) routes.add(env.payload.route);
      if (env.payload.browser?.name) {
        browsers.add(
          env.payload.browser.version
            ? `${env.payload.browser.name} ${env.payload.browser.version}`
            : env.payload.browser.name
        );
      }
      if (env.payload.device?.os?.name) {
        oses.add(
          env.payload.device.os.version
            ? `${env.payload.device.os.name} ${env.payload.device.os.version}`
            : env.payload.device.os.name
        );
      }
    } else if (env.event_type === "deploy_metadata") {
      deployVersions.add(env.payload.version);
    }
  }

  return {
    version: 1,
    sampled_count: sourceEnvelopes.length,
    distinct_routes: [...routes].sort().slice(0, 20),
    distinct_browsers: [...browsers].sort().slice(0, 15),
    distinct_os: [...oses].sort().slice(0, 15),
    distinct_deploy_versions: [...deployVersions].sort().slice(0, 10),
    first_seen_at: firstSeen,
    latest_seen_at: latestSeen
  };
}

export function buildCausalTimeline(
  sourceEnvelopes: readonly EventEnvelope[],
  correlatedRecoveryEnvelopes: readonly EventEnvelope[]
): BundleV1["context"]["timeline"] | undefined {
  const items: TimelineItem[] = [];

  for (const env of sourceEnvelopes) {
    const ts = toIso(env.occurred_at);
    const service = env.service.name;
    const traceId = env.correlation?.trace_id ?? null;

    if (env.event_type === "frontend_breadcrumb") {
      const kind =
        env.payload.breadcrumb_type === "route_change"
          ? "route_change"
          : env.payload.breadcrumb_type === "click"
            ? "click"
            : env.payload.breadcrumb_type === "form_submit"
              ? "form_submit"
              : env.payload.breadcrumb_type === "network_request"
                ? "network_request"
                : "log";
      items.push({
        timestamp: ts,
        service,
        kind,
        summary:
          typeof env.payload.data["url"] === "string"
            ? `${typeof env.payload.data["method"] === "string" ? env.payload.data["method"] : "GET"} ${env.payload.data["url"]}`
            : typeof env.payload.data["to"] === "string"
              ? `Route ${typeof env.payload.data["from"] === "string" ? env.payload.data["from"] : ""} -> ${env.payload.data["to"]}`
              : typeof env.payload.data["selector"] === "string"
                ? `Click ${env.payload.data["selector"]}`
                : env.payload.breadcrumb_type,
        status_code:
          typeof env.payload.data["status_code"] === "number"
            ? env.payload.data["status_code"]
            : null,
        trace_id: traceId,
        event_id: env.event_id
      });
    } else if (isFrontendExceptionEnvelope(env)) {
      for (const bc of (env.payload.breadcrumbs ?? []).slice(-10)) {
        const kind =
          bc.breadcrumb_type === "route_change"
            ? "route_change"
            : bc.breadcrumb_type === "click"
              ? "click"
              : bc.breadcrumb_type === "form_submit"
                ? "form_submit"
                : bc.breadcrumb_type === "network_request"
                  ? "network_request"
                  : "log";
        items.push({
          timestamp: toIso(bc.ts),
          service,
          kind,
          summary:
            typeof bc.data["url"] === "string"
              ? `${typeof bc.data["method"] === "string" ? bc.data["method"] : "GET"} ${bc.data["url"]}`
              : typeof bc.data["to"] === "string"
                ? `Route ${typeof bc.data["from"] === "string" ? bc.data["from"] : ""} -> ${bc.data["to"]}`
                : typeof bc.data["selector"] === "string"
                  ? `Click ${bc.data["selector"]}`
                  : bc.breadcrumb_type,
          status_code:
            typeof bc.data["status_code"] === "number" ? bc.data["status_code"] : null,
          trace_id: traceId,
          event_id: env.event_id
        });
      }
      items.push({
        timestamp: ts,
        service,
        kind: "exception",
        summary: `${env.payload.name}: ${env.payload.message.slice(0, 140)}`,
        trace_id: traceId,
        event_id: env.event_id
      });
    } else if (isBackendExceptionEnvelope(env)) {
      items.push({
        timestamp: ts,
        service,
        kind: "exception",
        summary: `${env.payload.name}: ${env.payload.message.slice(0, 140)}`,
        status_code: env.payload.response.status_code || null,
        trace_id: traceId,
        event_id: env.event_id
      });
    } else if (isRequestEventEnvelope(env)) {
      items.push({
        timestamp: ts,
        service,
        kind: "request",
        summary: `${env.payload.method.toUpperCase()} ${env.payload.route_template ?? env.payload.path}`,
        status_code: env.payload.response_status,
        trace_id: traceId,
        event_id: env.event_id
      });
    } else if (isLogEventEnvelope(env)) {
      items.push({
        timestamp: ts,
        service,
        kind: "log",
        summary: env.payload.message.slice(0, 160),
        level: env.payload.level,
        trace_id: traceId,
        event_id: env.event_id
      });
    } else if (env.event_type === "probe_event") {
      items.push({
        timestamp: ts,
        service,
        kind: "probe",
        summary: `Probe ${env.payload.label}`,
        trace_id: traceId,
        event_id: env.event_id
      });
    }
  }

  for (const env of correlatedRecoveryEnvelopes) {
    if (isRequestEventEnvelope(env)) {
      items.push({
        timestamp: toIso(env.occurred_at),
        service: env.service.name,
        kind: "recovery",
        summary: `${env.payload.method.toUpperCase()} ${env.payload.route_template ?? env.payload.path}`,
        status_code: env.payload.response_status,
        trace_id: env.correlation?.trace_id ?? null,
        event_id: env.event_id
      });
    }
  }

  // Only emit when >= 2 events form a meaningful timeline (keeps single-event bundles clean & golden-compatible).
  if (items.length < 2) {
    return undefined;
  }

  items.sort((left, right) => {
    const tsCmp = left.timestamp.localeCompare(right.timestamp);
    if (tsCmp !== 0) return tsCmp;
    const svcCmp = left.service.localeCompare(right.service);
    if (svcCmp !== 0) return svcCmp;
    const kindCmp = left.kind.localeCompare(right.kind);
    if (kindCmp !== 0) return kindCmp;
    return (left.event_id ?? "").localeCompare(right.event_id ?? "");
  });

  return {
    version: 1,
    items: items.slice(-MAX_TIMELINE_ITEMS)
  };
}

export function buildSuspectDeployContext(input: {
  deployContext: BundleV1["context"]["deploy"];
  trigger: BuildBundleJob["trigger"];
  firstSeenAt: string;
  configuredDeploy?: {
    commit_sha?: string | null;
    previous_commit_sha?: string | null;
    deploy_version?: string | null;
    branch?: string | null;
    deployed_at?: string | null;
    repo?: string | null;
  };
}): {
  suspect_deploy?: BundleV1["context"]["suspect_deploy"];
  new_deploy_in_window: boolean;
} {
  const deploy = input.deployContext;
  if (deploy === null || deploy === undefined) {
    return { new_deploy_in_window: false };
  }

  const deployedAtMs = deploy.deployed_at !== null ? Date.parse(deploy.deployed_at) : Number.NaN;
  const firstSeenMs = Date.parse(input.firstSeenAt);
  const minutesSinceDeploy =
    Number.isFinite(deployedAtMs) && Number.isFinite(firstSeenMs) && firstSeenMs >= deployedAtMs
      ? Math.floor((firstSeenMs - deployedAtMs) / 60_000)
      : null;

  const isRecentNewIncident =
    minutesSinceDeploy !== null && minutesSinceDeploy <= SUSPECT_DEPLOY_WINDOW_MINUTES;
  const isRegression = input.trigger === "regression_reopen";
  const previousCommitSha = input.configuredDeploy?.previous_commit_sha ?? null;
  const repo = input.configuredDeploy?.repo ?? null;

  if (!isRecentNewIncident && !isRegression && previousCommitSha === null && repo === null) {
    return { new_deploy_in_window: false };
  }

  const validRepo = repo !== null && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) ? repo : null;
  const compareUrl =
    validRepo !== null &&
    previousCommitSha !== null &&
    deploy.commit_sha !== null &&
    previousCommitSha !== deploy.commit_sha
      ? `https://github.com/${validRepo}/compare/${encodeURIComponent(previousCommitSha)}...${encodeURIComponent(deploy.commit_sha)}`
      : null;

  return {
    new_deploy_in_window: isRecentNewIncident,
    suspect_deploy: {
      version: 1,
      commit_sha: deploy.commit_sha,
      previous_commit_sha: previousCommitSha,
      deploy_version: deploy.deploy_version,
      branch: deploy.branch,
      repo: validRepo ?? repo,
      compare_url: compareUrl,
      deployed_at: deploy.deployed_at,
      minutes_since_deploy: minutesSinceDeploy,
      correlation_kind: isRegression
        ? "regression_after_deploy"
        : isRecentNewIncident
          ? "new_incident_after_deploy"
          : "active_deploy"
    }
  };
}

export function inferExpandedDependency(
  text: string,
  responseStatus: number | null
): { name: string; label: string; kind: "database" | "cache" | "upstream_http" | "external_api" } | null {
  if (
    /\b(?:postgres|postgresql|pg_|prisma|drizzle|sequelize|typeorm|knex|mysql|mariadb|mongodb|mongoose|sqlite|sqlstate|deadlock detected|relation "[^"]+" does not exist|connection terminated unexpectedly)\b/i.test(
      text
    )
  ) {
    return { name: "database", label: "Database", kind: "database" };
  }
  if (/\b(?:redis|ioredis|valkey|memcached|readonly you can't write|maxmemory)\b/i.test(text)) {
    return { name: "redis", label: "Redis", kind: "cache" };
  }
  const providerMatch =
    /\b(stripe|github|openai|anthropic|twilio|sendgrid|resend|aws|s3|ses|cloudflare|supabase|slack|discord|paypal|adyen|shopify)\b/i.exec(
      text
    );
  if (
    providerMatch !== null &&
    /\b(?:timeout|timed out|econnrefused|econnreset|etimedout|502|503|504|429|fetch failed|rate limit|api error|unavailable)\b/i.test(
      text
    )
  ) {
    const provider = providerMatch[1]!.toLowerCase();
    return {
      name: `${provider}_api`,
      label: `${provider.slice(0, 1).toUpperCase()}${provider.slice(1)} API`,
      kind: "external_api"
    };
  }
  if (
    responseStatus === 502 ||
    responseStatus === 503 ||
    responseStatus === 504 ||
    /\b(?:bad gateway|service unavailable|gateway timeout|econnrefused|etimedout|econnreset|fetch failed|upstream)\b/i.test(
      text
    )
  ) {
    return { name: "upstream_service", label: "Upstream Service", kind: "upstream_http" };
  }
  return null;
}

export function deriveRichImpactEstimates(
  incident: BundleBuildContext,
  sourceEnvelopes: readonly EventEnvelope[]
): {
  affected_users_estimate: number | null;
  affected_requests_estimate: number | null;
  affected_routes?: string[];
} {
  const sessions = new Set<string>();
  const routes = new Set<string>();
  let requestEvents = 0;

  for (const env of sourceEnvelopes) {
    const userKey = env.correlation?.user_id_hash ?? env.correlation?.session_id;
    if (typeof userKey === "string" && userKey.length > 0) {
      sessions.add(userKey);
    }
    if (isRequestEventEnvelope(env)) {
      requestEvents += 1;
      routes.add(env.payload.route_template ?? env.payload.path);
    } else if (isBackendExceptionEnvelope(env)) {
      if (env.payload.request.method.toUpperCase() !== "UNKNOWN") {
        requestEvents += 1;
        routes.add(
          (env.payload.request as { route_template?: string | null }).route_template ??
            env.payload.request.path
        );
      }
    } else if (isFrontendExceptionEnvelope(env) && env.payload.route) {
      routes.add(env.payload.route);
    }
  }

  const incidentWithEstimates = incident as BundleBuildContext & {
    affected_users_estimate?: number | null;
    affected_requests_estimate?: number | null;
  };
  const affectedUsers =
    incidentWithEstimates.affected_users_estimate ?? (sessions.size > 0 ? sessions.size : null);
  const affectedRequests =
    incidentWithEstimates.affected_requests_estimate ??
    (sessions.size > 0 && requestEvents > 0 ? Math.max(requestEvents, incident.occurrence_count) : null);

  return {
    affected_users_estimate: affectedUsers,
    affected_requests_estimate: affectedRequests,
    ...(routes.size > 1 ? { affected_routes: [...routes].sort().slice(0, 20) } : {})
  };
}

/**
 * Compact, token-efficient projection of a `BundleV1` designed for coding agents
 * (`get_bundle?compact=true`, `get_incident_context?compact=true`, CLI/ordinary MCP).
 * Omits duplicated raw stacks and empty boilerplate while preserving root cause,
 * frames, cause chains, failing requests, blast radius, and suspect deploy diff links.
 */
export function buildCompactAgentBrief(bundle: BundleV1): Record<string, unknown> {
  const nodes = bundle.context.error?.exception_evidence?.nodes ?? [];
  const leafCause =
    nodes.length > 1
      ? {
          name: nodes[nodes.length - 1]!.name,
          message: nodes[nodes.length - 1]!.message,
          top_frames: nodes[nodes.length - 1]!.frames
            .filter((f) => f.classification !== "sdk" && f.classification !== "framework")
            .slice(0, 5)
        }
      : null;

  const failingNetwork = (bundle.context.frontend?.network_requests ?? [])
    .filter((req) => req.status === 0 || req.status >= 400)
    .slice(-5);

  return {
    bundle_id: bundle.bundle_id,
    service: `${bundle.service.name} (${bundle.project.environment})`,
    runtime: bundle.service.runtime,
    framework: bundle.service.framework,
    signal: {
      type: bundle.signal.signal_type,
      severity: bundle.signal.severity,
      occurrence_count: bundle.signal.occurrence_count,
      first_seen_at: bundle.signal.first_seen_at,
      last_seen_at: bundle.signal.last_seen_at
    },
    summary: {
      title: bundle.summary.title,
      error_type: bundle.summary.error_type,
      error_message: bundle.summary.error_message,
      likely_cause: bundle.summary.likely_cause,
      confidence: bundle.summary.confidence,
      recommended_action: bundle.summary.recommended_action,
      first_application_frame: bundle.summary.first_application_frame,
      signals: bundle.summary.signals
    },
    impact: bundle.impact,
    error:
      bundle.context.error === null || bundle.context.error === undefined
        ? null
        : {
            name: bundle.context.error.name,
            message: bundle.context.error.message,
            handled: bundle.context.error.handled,
            top_frames: bundle.context.error.top_frames,
            structured_frames:
              nodes[0]?.frames
                .filter((f) => f.classification !== "sdk" && f.classification !== "framework")
                .slice(0, 8) ?? [],
            leaf_cause: leafCause
          },
    request: bundle.context.request ?? null,
    response: bundle.context.response ?? null,
    suspect_deploy: bundle.context.suspect_deploy ?? bundle.context.deploy ?? null,
    dependencies: bundle.context.dependencies?.items ?? [],
    failing_frontend_requests: failingNetwork,
    logs: (bundle.context.logs?.items ?? []).slice(-10),
    probe_data: (bundle.context.probe_data?.items ?? []).slice(-10),
    timeline: (bundle.context.timeline?.items ?? []).slice(-15),
    occurrence_delta: bundle.context.occurrence_delta ?? null,
    application_context: bundle.context.application_context ?? null,
    execution: bundle.context.execution ?? null,
    reproduction: bundle.reproduction
  };
}

export function sanitizeBundleCandidate(candidate: unknown): JsonValue {
  const sanitized = sanitizeTelemetry(candidate, { maxTotalBytes: 512 * 1024 });
  return sanitized.ok ? sanitized.value : (candidate as JsonValue);
}
