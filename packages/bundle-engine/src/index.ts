import { buildRuntimeContext, buildDeviceContext } from "./occurrence-context.js";
import {
  buildApplicationContext,
  buildCausalTimeline,
  buildOccurrenceDelta,
  buildSuspectDeployContext,
  deriveRichImpactEstimates,
  inferExpandedDependency,
  sanitizeBundleCandidate
} from "./enrichment.js";
export { buildCompactAgentBrief } from "./enrichment.js";
export { collectInlineProbeItems, mergeProbeDataItems } from "./probe-data.js";
import { associateDiagnosticEvidence, buildEvidenceProvenance } from "./diagnostic-evidence.js";
import { buildErrorContext } from "./error-context.js";
import {
  selectLatestEnvelope,
  selectLatestEnvelopeByType,
  isBackendExceptionEnvelope,
  isRequestEventEnvelope,
  isLogEventEnvelope,
  isDeployMetadataEnvelope,
  selectPrimarySignalEnvelope,
  deriveBundleSdk
} from "./envelope-selection.js";
import {
  BundleV1Schema,
  browserResourceDiagnosis,
  describeBrowserResource,
  type BundleV1,
  type EventEnvelope
} from "../../shared-types/src/index.js";
import { buildBrowserResourceContext } from "./browser-resource-context.js";
import { redact, type JsonValue } from "../../redaction/src/index.js";
import type { BundleBuildContext, BuildBundleJob } from "../../storage/src/index.js";
import { selectScopedDeployments } from "./deployment-context.js";
import {
  buildFrontendContext,
  deriveFirstApplicationFrame,
  getPrimaryBrowserExceptionEvent,
  isFrontendExceptionEnvelope,
  isOpaqueBrowserError,
  type BrowserExceptionEventContext
} from "./frontend-context.js";

export interface BundleProbeDataItem {
  label: string;
  data: Record<string, unknown>;
  timestamp: string;
  activation_id: string | null;
}

export interface BuildBundleInput {
  job: Pick<BuildBundleJob, "trigger">;
  incident: BundleBuildContext;
  linkBaseUrls?: {
    api?: string | null;
    app?: string | null;
    docs?: string | null;
  };
  configuredDeploy?: {
    commit_sha?: string | null;
    previous_commit_sha?: string | null;
    deploy_version?: string | null;
    branch?: string | null;
    deployed_at?: string | null;
    repo?: string | null;
  };
  bundleMetadata: {
    generation_number: number;
    created_at: string;
    updated_at: string;
    source_event_id: string;
    source_occurred_at: string;
  };
  sourceEnvelopes: EventEnvelope[];
  /** Authoritative classification, when supplied by the worker/local processor. */
  failureEventIds?: readonly string[];
  correlatedRecoveryEnvelopes?: EventEnvelope[];
  diagnosticContexts?: Array<{ event: EventEnvelope; received_at: string }>;
  probeDataItems: BundleProbeDataItem[];
}

type BundleErrorContext = Exclude<BundleV1["context"]["error"], null | undefined>;
type BundleRequestContext = Exclude<BundleV1["context"]["request"], null | undefined>;
type BundleResponseContext = Exclude<BundleV1["context"]["response"], null | undefined>;
type BundleDependenciesContext = Exclude<BundleV1["context"]["dependencies"], null | undefined>;
const DYNAMIC_SEGMENT_PATTERN = /^(?:\d+|[0-9a-f]{8}-[0-9a-f-]{27}|[A-Za-z0-9_-]{24,})$/;

function toIsoTimestamp(value: string): string {
  return new Date(value).toISOString();
}

function mapSignalType(
  eventType: EventEnvelope["event_type"] | null
): BundleV1["signal"]["signal_type"] {
  if (eventType === "request_event") {
    return "request_failure";
  }

  if (eventType === "frontend_exception") {
    return "frontend_exception";
  }

  return "exception";
}

function inferSignalTypeFromSourceEventTypes(
  sourceEventTypes: string[]
): BundleV1["signal"]["signal_type"] {
  if (sourceEventTypes.includes("frontend_exception")) {
    return "frontend_exception";
  }

  if (sourceEventTypes.includes("backend_exception")) {
    return "exception";
  }

  if (sourceEventTypes.includes("request_event")) {
    return "request_failure";
  }

  return "exception";
}

function decodeRouteSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment.replace(/%([0-9A-Fa-f]{2})/g, (_match, hexByte: string) =>
      String.fromCharCode(parseInt(hexByte, 16))
    );
  }
}

function isDynamicRouteSegment(segment: string): boolean {
  if (DYNAMIC_SEGMENT_PATTERN.test(segment)) {
    return true;
  }

  const decodedSegment = decodeRouteSegment(segment);
  if (decodedSegment.includes("/")) {
    return true;
  }

  if (decodedSegment !== segment && DYNAMIC_SEGMENT_PATTERN.test(decodedSegment)) {
    return true;
  }

  const strippedMalformedPercent = decodedSegment.replace(/%+/g, "");
  return (
    strippedMalformedPercent !== decodedSegment &&
    DYNAMIC_SEGMENT_PATTERN.test(strippedMalformedPercent)
  );
}

function normalizeRouteTemplate(path: string | null): string | null {
  if (path === null || path.length === 0) {
    return null;
  }

  const pathWithoutQueryOrFragment = path.split(/[?#]/, 1)[0] ?? "";
  if (pathWithoutQueryOrFragment.length === 0) {
    return "/";
  }

  const normalizedSegments = pathWithoutQueryOrFragment
    .split("/")
    .filter((segment) => segment.length > 0)
    .map((segment) => (isDynamicRouteSegment(segment) ? "{param}" : segment));

  return normalizedSegments.length === 0 ? "/" : `/${normalizedSegments.join("/")}`;
}

function buildRequestContext(envelopes: EventEnvelope[]): BundleRequestContext | null {
  const requestEvent = selectLatestEnvelopeByType(envelopes, isRequestEventEnvelope);
  if (requestEvent !== null) {
    return {
      version: 1,
      method: requestEvent.payload.method,
      path: requestEvent.payload.path,
      route_template: requestEvent.payload.route_template ?? null,
      query: requestEvent.payload.query,
      headers: requestEvent.payload.headers,
      body: requestEvent.payload.body ?? null,
      request_id: requestEvent.correlation?.request_id ?? null
    };
  }

  const exceptionEvent = selectLatestEnvelopeByType(envelopes, isBackendExceptionEnvelope);
  if (exceptionEvent === null) {
    return null;
  }

  // Background and sanitized operational events use an explicit SDK placeholder.
  if (exceptionEvent.payload.request.method.toUpperCase() === "UNKNOWN") return null;

  return {
    version: 1,
    method: exceptionEvent.payload.request.method,
    path: exceptionEvent.payload.request.path,
    route_template:
      (exceptionEvent.payload.request as { route_template?: string | null }).route_template ??
      normalizeRouteTemplate(exceptionEvent.payload.request.path),
    query: exceptionEvent.payload.request.query,
    headers: exceptionEvent.payload.request.headers,
    body: exceptionEvent.payload.request.body ?? null,
    request_id: exceptionEvent.correlation?.request_id ?? null
  };
}

function titleCaseWord(value: string): string {
  if (value.toLowerCase() === "github") {
    return "GitHub";
  }

  if (value.toLowerCase() === "api") {
    return "API";
  }

  return `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;
}

function formatDependencyName(name: string): string {
  return name
    .split("_")
    .filter((part) => part.length > 0)
    .map(titleCaseWord)
    .join(" ");
}

function inferDependencyName(text: string): string | null {
  const match =
    /\b([a-z][a-z0-9]*_api)_(?:invalid_response|error|failure|failed|unavailable|timeout)\b/.exec(
      text
    );
  return match?.[1] ?? null;
}

function buildDependenciesContext(
  incident: BundleBuildContext,
  errorContext: BundleErrorContext | null,
  requestContext: BundleRequestContext | null,
  responseContext: BundleResponseContext | null
): BundleDependenciesContext | null {
  if (errorContext === null) {
    return null;
  }

  const text = `${incident.title} ${errorContext.name} ${errorContext.message}`.toLowerCase();
  const dependencyName = inferDependencyName(text);
  const route = requestContext?.route_template ?? requestContext?.path ?? null;
  const requestDescription =
    requestContext !== null
      ? `${requestContext.method} ${route ?? requestContext.path}`
      : "the failing request";

  if (dependencyName !== null) {
    const displayName = formatDependencyName(dependencyName);
    const invalidResponse = text.includes("invalid_response");

    return {
      version: 1,
      items: [
        {
          name: dependencyName,
          status: "failed",
          notes: invalidResponse
            ? `${displayName} returned an unexpected response shape while handling ${requestDescription}.`
            : `${displayName} failed while handling ${requestDescription}.`
        }
      ]
    };
  }

  const expanded = inferExpandedDependency(text, responseContext?.status_code ?? null);
  if (expanded === null) {
    return null;
  }

  return {
    version: 1,
    items: [
      {
        name: expanded.name,
        status: "failed",
        notes: `${expanded.label} failure detected while handling ${requestDescription}.`
      }
    ]
  };
}

function formatPassiveRecoveryNote(
  recoveryContext: BundleV1["context"]["recovery"] | undefined
): string {
  if (recoveryContext === undefined || recoveryContext.outcome === "unknown") {
    return "";
  }
  if (recoveryContext.outcome === "recovered") {
    return " Explicit application recovery was later observed within the failure scope; incident status remains unchanged.";
  }
  if (recoveryContext.outcome === "persisted") {
    return " An explicit persistent-failure observation was later recorded within the failure scope.";
  }
  return " Conflicting recovery and persistent-failure observations were recorded within the failure scope.";
}

function buildSummaryGuidance(input: {
  errorContext: BundleErrorContext | null;
  requestContext: BundleRequestContext | null;
  responseContext: BundleResponseContext | null;
  dependenciesContext: BundleDependenciesContext | null;
  firstApplicationFrame: BundleV1["summary"]["first_application_frame"];
  browserEvent: BrowserExceptionEventContext | null;
  opaqueBrowserError: boolean;
  resourceContext: BundleV1["context"]["resource_failure"];
  resourceObservations?: BundleV1["context"]["resource_observations"];
  recoveryContext?: BundleV1["context"]["recovery"];
}): Pick<BundleV1["summary"], "likely_cause" | "confidence" | "recommended_action"> {
  if (input.errorContext === null) {
    return {
      likely_cause: null,
      confidence: 0,
      recommended_action: null
    };
  }

  if (input.opaqueBrowserError) {
    if (input.browserEvent?.kind === "resource_error") {
      const recoveryNote = formatPassiveRecoveryNote(input.recoveryContext);
      const recoveryFailure = input.resourceContext?.recovery_failures?.[0];
      if (recoveryFailure !== undefined) {
        return {
          likely_cause: `The browser resource failure was followed by ${recoveryFailure.method} ${recoveryFailure.path} returning HTTP ${recoveryFailure.status_code}. This correlated recovery failure is the most actionable captured signal; it does not establish why the original resource load was interrupted.${recoveryNote}`,
          confidence: 0.65,
          recommended_action: `Inspect the ${recoveryFailure.path} recovery route and its HTTP ${recoveryFailure.status_code} response, including any refresh, retry, or signed-URL handling, before investigating the generic resource error.`
        };
      }
      if (input.resourceContext?.interruption !== undefined) {
        const interruption = input.resourceContext.interruption;
        return {
          likely_cause: `The browser reported an opaque ${interruption.rel} failure while the page was ${interruption.visibility_state} and ${interruption.ready_state}. This is consistent with a browser-aborted speculative load, but the captured lifecycle state does not prove the cause.${recoveryNote}`,
          confidence: 0.55,
          recommended_action:
            "Confirm whether the page was navigating or suspended, then review only lifecycle-scoped demotion if the asset succeeds during active page loads."
        };
      }
      const observationItems = input.resourceObservations?.items ?? [];
      const enforcedCspDirectives = Array.from(
        new Set(
          observationItems.flatMap(({ observation }) =>
            observation.kind === "csp" && observation.disposition === "enforce"
              ? [observation.effective_directive]
              : []
          )
        )
      ).sort();
      if (enforcedCspDirectives.length > 0) {
        const directiveLabel = enforcedCspDirectives.join(", ");
        return {
          likely_cause: `An enforced Content Security Policy observation (${directiveLabel}) was captured alongside this resource failure. Temporal association does not prove causation, and document HTTP status is separate from resource status.${recoveryNote}`,
          confidence: 0.55,
          recommended_action: `Review the enforced ${directiveLabel} Content Security Policy directive for the affected resource host and confirm whether the asset should be permitted.`
        };
      }
      const observedFailureStatuses = Array.from(
        new Set(
          observationItems.flatMap(({ observation }) =>
            observation.kind === "timing" &&
            observation.availability === "observed" &&
            observation.response_status !== null &&
            observation.response_status >= 400
              ? [observation.response_status]
              : []
          )
        )
      ).sort((left, right) => left - right);
      if (observedFailureStatuses.length > 0) {
        const statusLabel = observedFailureStatuses.map((code) => `HTTP ${code}`).join(", ");
        return {
          likely_cause: `Passive resource timing observed ${statusLabel} for a matching resource load around this failure. Association is passive and does not prove the root cause.${recoveryNote}`,
          confidence: 0.55,
          recommended_action: `Check server or CDN availability, permissions, and asset deployment for the affected resource returning ${statusLabel}.`
        };
      }
      const reportOnlyCspDirectives = Array.from(
        new Set(
          observationItems.flatMap(({ observation }) =>
            observation.kind === "csp" && observation.disposition === "report"
              ? [observation.effective_directive]
              : []
          )
        )
      ).sort();
      const resource = describeBrowserResource(input.browserEvent);
      if (reportOnlyCspDirectives.length > 0) {
        const directiveLabel = reportOnlyCspDirectives.join(", ");
        return {
          likely_cause: `A report-only Content Security Policy observation (${directiveLabel}) was captured alongside this resource failure. Report-only policies do not block resource loads, so the cause and application impact remain unknown.${recoveryNote}`,
          confidence: 0.35,
          recommended_action:
            "Check the affected resource and routes, browser network failures, CSP and provider availability." +
            (resource?.optional_candidate === true
              ? " If the dependency is optional for your app, review a resource-scoped noise rule."
              : " Verify whether application functionality is affected.")
        };
      }
      return {
        likely_cause: `${browserResourceDiagnosis(resource)}${recoveryNote}`,
        confidence: 0.35,
        recommended_action:
          "Check the affected resource and routes, browser network failures, CSP and provider availability." +
          (resource?.optional_candidate === true
            ? " If the dependency is optional for your app, review a resource-scoped noise rule."
            : " Verify whether application functionality is affected.")
      };
    }

    return {
      likely_cause:
        "The browser reported an opaque window error without a usable application stack.",
      confidence: 0.35,
      recommended_action:
        "Inspect browser console output, resource loading, cross-origin script settings, and framework-level error boundaries for the affected route."
    };
  }

  const route = input.requestContext?.route_template ?? input.requestContext?.path ?? null;
  const requestDescription =
    input.requestContext !== null
      ? `${input.requestContext.method} ${route ?? input.requestContext.path}`
      : null;
  const firstDependency = input.dependenciesContext?.items[0] ?? null;
  const dependencyDisplayName =
    firstDependency !== null ? formatDependencyName(firstDependency.name) : null;
  const firstFrame = input.firstApplicationFrame;
  const frameDescription =
    firstFrame?.file !== null && firstFrame?.file !== undefined ? ` in ${firstFrame.file}` : "";
  const invalidResponse = input.errorContext.message.toLowerCase().includes("invalid_response");

  let likelyCause: string | null = null;
  let recommendedAction: string | null = null;

  if (
    firstDependency !== null &&
    dependencyDisplayName !== null &&
    requestDescription !== null &&
    invalidResponse
  ) {
    likelyCause = `${dependencyDisplayName} returned a response that did not match the expected schema while handling ${requestDescription}.`;
    recommendedAction = `Inspect the ${dependencyDisplayName} response handling${frameDescription}, including schema validation and sanitized upstream response shape.`;
  } else if (
    firstDependency !== null &&
    dependencyDisplayName !== null &&
    requestDescription !== null
  ) {
    likelyCause = `${dependencyDisplayName} failed while handling ${requestDescription}.`;
    recommendedAction = `Inspect the ${dependencyDisplayName} call path${frameDescription} and compare the captured dependency notes with upstream status.`;
  } else if (requestDescription !== null) {
    likelyCause = `${input.errorContext.name} occurred while handling ${requestDescription}${frameDescription}.`;
    recommendedAction = `Inspect the first application frame${frameDescription} and the captured request/response context.`;
  } else if (firstFrame !== null) {
    likelyCause = `${input.errorContext.name} originated from the first captured application frame${frameDescription}.`;
    recommendedAction = `Inspect the first application frame${frameDescription} and surrounding error handling.`;
  }

  if (likelyCause === null || recommendedAction === null) {
    return {
      likely_cause: null,
      confidence: 0,
      recommended_action: null
    };
  }

  let confidence = 0.25;
  if (input.requestContext !== null) confidence += 0.15;
  if (input.responseContext !== null) confidence += 0.1;
  if (firstFrame !== null && firstFrame.file !== null) confidence += 0.1;
  if (firstDependency !== null) confidence += 0.1;
  if (input.errorContext.message.length > 0) confidence += 0.05;

  return {
    likely_cause: likelyCause,
    confidence: Math.min(0.8, Number(confidence.toFixed(2))),
    recommended_action: recommendedAction
  };
}

function normalizeBaseUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (trimmed === undefined || trimmed.length === 0) {
    return null;
  }

  return trimmed.replace(/\/+$/, "");
}

function buildLinks(
  incident: BundleBuildContext,
  linkBaseUrls: BuildBundleInput["linkBaseUrls"]
): BundleV1["links"] {
  const apiBaseUrl = normalizeBaseUrl(linkBaseUrls?.api);
  const appBaseUrl = normalizeBaseUrl(linkBaseUrls?.app);
  const docsBaseUrl = normalizeBaseUrl(linkBaseUrls?.docs);
  const incidentPath = `/v1/incidents/${encodeURIComponent(incident.incident_id)}`;
  const appIncidentPath = `/incidents/${encodeURIComponent(incident.incident_id)}`;
  const appProjectPath = `/projects/${encodeURIComponent(incident.project_id)}`;

  return {
    self: apiBaseUrl !== null ? `${apiBaseUrl}${incidentPath}/bundle` : null,
    reproduction: apiBaseUrl !== null ? `${apiBaseUrl}${incidentPath}/reproduction` : null,
    incident: appBaseUrl !== null ? `${appBaseUrl}${appIncidentPath}` : null,
    project: appBaseUrl !== null ? `${appBaseUrl}${appProjectPath}` : null,
    docs: docsBaseUrl !== null ? `${docsBaseUrl}/bundles` : null
  };
}

function applyBundleRedaction(candidate: unknown): unknown {
  const redactionResult = redact(candidate as JsonValue);
  const fields = [...new Set(redactionResult.redacted_fields)].sort();
  const sanitizedBundle = sanitizeBundleCandidate(redactionResult.redacted) as Record<
    string,
    unknown
  >;

  sanitizedBundle["redaction"] = {
    redacted: true,
    fields,
    notes: fields.length > 0 ? "Sensitive bundle fields were redacted before storage." : null
  };

  return sanitizedBundle;
}

function buildResponseContext(envelopes: EventEnvelope[]): BundleResponseContext | null {
  const requestEvent = selectLatestEnvelopeByType(envelopes, isRequestEventEnvelope);
  if (requestEvent !== null) {
    const context: NonNullable<BundleV1["context"]["response"]> = {
      version: 1,
      status_code: requestEvent.payload.response_status,
      duration_ms: requestEvent.payload.duration_ms
    };

    const responseHeaders = (requestEvent.payload as Record<string, unknown>)["response_headers"];
    if (typeof responseHeaders === "object" && responseHeaders !== null) {
      context.headers = responseHeaders as Record<string, unknown>;
    }

    const responseBody = (requestEvent.payload as Record<string, unknown>)["response_body"];
    if (responseBody !== undefined) {
      context.body = responseBody;
    }

    return context;
  }

  const exceptionEvent = selectLatestEnvelopeByType(envelopes, isBackendExceptionEnvelope);
  if (exceptionEvent === null) {
    return null;
  }

  const context: NonNullable<BundleV1["context"]["response"]> = {
    version: 1,
    status_code: exceptionEvent.payload.response.status_code,
    duration_ms: null
  };

  if (exceptionEvent.payload.response.headers !== undefined) {
    context.headers = exceptionEvent.payload.response.headers;
  }
  if (exceptionEvent.payload.response.body !== undefined) {
    context.body = exceptionEvent.payload.response.body;
  }

  return context;
}

function buildLogsContext(envelopes: EventEnvelope[]): BundleV1["context"]["logs"] {
  const items = envelopes
    .filter(isLogEventEnvelope)
    .map((envelope) => ({
      level: envelope.payload.level,
      message: envelope.payload.message,
      timestamp: toIsoTimestamp(envelope.occurred_at),
      attributes: envelope.payload.attributes
    }))
    .slice(-100);

  if (items.length === 0) {
    return null;
  }

  return {
    version: 1,
    items
  };
}

function buildDeployContext(
  envelopes: EventEnvelope[],
  trigger: BuildBundleJob["trigger"],
  configuredDeploy: BuildBundleInput["configuredDeploy"]
): BundleV1["context"]["deploy"] {
  const envelope = selectLatestEnvelopeByType(envelopes, isDeployMetadataEnvelope);
  if (envelope !== null) {
    return {
      version: 1,
      commit_sha: envelope.payload.commit_sha,
      deploy_version: envelope.payload.version,
      branch: envelope.payload.branch,
      deployed_at: toIsoTimestamp(envelope.payload.deployed_at),
      regression_window: trigger === "regression_reopen"
    };
  }

  const commitSha = configuredDeploy?.commit_sha ?? null;
  const deployVersion = configuredDeploy?.deploy_version ?? null;
  const branch = configuredDeploy?.branch ?? null;
  const deployedAt = configuredDeploy?.deployed_at ?? null;
  if (commitSha === null && deployVersion === null && branch === null && deployedAt === null) {
    return null;
  }

  return {
    version: 1,
    commit_sha: commitSha,
    deploy_version: deployVersion,
    branch,
    deployed_at: deployedAt === null ? null : toIsoTimestamp(deployedAt),
    regression_window: trigger === "regression_reopen"
  };
}

function buildGitContext(
  envelopes: EventEnvelope[],
  configuredDeploy: BuildBundleInput["configuredDeploy"]
): BundleV1["context"]["git"] {
  const deployEnvelope = selectLatestEnvelopeByType(envelopes, isDeployMetadataEnvelope);
  if (deployEnvelope === null) {
    const commit = configuredDeploy?.commit_sha ?? null;
    const branch = configuredDeploy?.branch ?? null;
    const repo = configuredDeploy?.repo ?? null;
    if (commit === null && branch === null && repo === null) {
      return null;
    }

    return {
      version: 1,
      commit,
      commit_short: commit === null ? null : commit.slice(0, 7),
      branch,
      repo,
      dirty: false,
      source: "env"
    };
  }

  return {
    version: 1,
    commit: deployEnvelope.payload.commit_sha,
    commit_short: deployEnvelope.payload.commit_sha.slice(0, 7),
    branch: deployEnvelope.payload.branch,
    repo: configuredDeploy?.repo ?? null,
    dirty: false,
    source: "env"
  };
}

export function buildBundle(input: BuildBundleInput): BundleV1 {
  const sourceEnvelopes = [...input.sourceEnvelopes].sort((left, right) => {
    const occurredAtComparison = left.occurred_at.localeCompare(right.occurred_at);
    if (occurredAtComparison !== 0) {
      return occurredAtComparison;
    }
    return left.event_id.localeCompare(right.event_id);
  });
  const sourceEventTypes = [...input.incident.source_event_types].sort();
  const primarySignalEnvelope = selectPrimarySignalEnvelope(
    sourceEnvelopes,
    input.bundleMetadata.source_event_id
  );
  const errorContext = buildErrorContext(input.incident, primarySignalEnvelope);
  const requestContext = buildRequestContext(sourceEnvelopes);
  const responseContext = buildResponseContext(sourceEnvelopes);
  const logsContext = buildLogsContext(sourceEnvelopes);
  const frontendContext = buildFrontendContext(sourceEnvelopes);
  const deploymentEnvelopes = selectScopedDeployments({
    envelopes: sourceEnvelopes,
    service: input.incident.service_name,
    environment: input.incident.environment,
    occurredAt: input.bundleMetadata.source_occurred_at,
    configuredDeployedAt: input.configuredDeploy?.deployed_at ?? null
  });
  const deployContext = buildDeployContext(
    deploymentEnvelopes,
    input.job.trigger,
    input.configuredDeploy
  );
  const primaryEnvelopes = primarySignalEnvelope === null ? [] : [primarySignalEnvelope];
  const runtimeContext = buildRuntimeContext(primaryEnvelopes);
  const gitContext = buildGitContext(deploymentEnvelopes, input.configuredDeploy);
  const deviceContext = buildDeviceContext(primaryEnvelopes);
  const diagnostics = associateDiagnosticEvidence({
    failure: primarySignalEnvelope,
    sources: sourceEnvelopes,
    ...(input.failureEventIds === undefined ? {} : { failureEventIds: input.failureEventIds }),
    contexts: input.diagnosticContexts ?? []
  });
  const dependenciesContext = buildDependenciesContext(
    input.incident,
    errorContext,
    requestContext,
    responseContext
  );
  const browserEventCandidate =
    primarySignalEnvelope === null
      ? null
      : getPrimaryBrowserExceptionEvent([primarySignalEnvelope], primarySignalEnvelope);
  // Related resource context must not replace the diagnosis or frame of an application exception.
  const browserEvent =
    browserEventCandidate?.kind === "resource_error" &&
    primarySignalEnvelope !== null &&
    !isFrontendExceptionEnvelope(primarySignalEnvelope)
      ? null
      : browserEventCandidate;
  const opaqueBrowserError = isOpaqueBrowserError(errorContext, browserEvent);
  const resourceContext = buildBrowserResourceContext(
    browserEvent,
    input.incident,
    sourceEnvelopes,
    input.correlatedRecoveryEnvelopes ?? []
  );
  const primarySignalType =
    primarySignalEnvelope !== null
      ? mapSignalType(primarySignalEnvelope.event_type)
      : inferSignalTypeFromSourceEventTypes(sourceEventTypes);
  const primarySourceEvent = errorContext?.name ?? sourceEventTypes[0] ?? "backend_exception";
  const firstSeenAt = new Date(input.incident.first_seen_at).toISOString();
  const lastSeenAt = new Date(input.incident.last_seen_at).toISOString();
  const capturedAt =
    primarySignalEnvelope !== null
      ? toIsoTimestamp(primarySignalEnvelope.occurred_at)
      : toIsoTimestamp(input.bundleMetadata.source_occurred_at);
  const bundleSdk = deriveBundleSdk(sourceEnvelopes, input.bundleMetadata.source_event_id);
  const primaryService =
    primarySignalEnvelope?.event_type === "probe_event"
      ? undefined
      : primarySignalEnvelope?.service;
  const serviceRuntime =
    primaryService?.runtime ??
    input.incident.service_runtime ??
    selectLatestEnvelope(sourceEnvelopes, (envelope) => envelope.event_type !== "probe_event")
      ?.service.runtime ??
    null;
  const serviceFramework =
    primaryService?.framework ??
    input.incident.service_framework ??
    selectLatestEnvelope(sourceEnvelopes, (envelope) => envelope.event_type !== "probe_event")
      ?.service.framework ??
    null;
  const hiddenOrUnloadedOpaqueResourceError =
    opaqueBrowserError &&
    browserEvent?.kind === "resource_error" &&
    (browserEvent.page?.visibility_state === "hidden" ||
      browserEvent.page?.visibility_state === "prerender" ||
      browserEvent.page?.visibility_state === "unloaded");
  const customerVisible = frontendContext !== null && !hiddenOrUnloadedOpaqueResourceError;
  const firstApplicationFrame = opaqueBrowserError
    ? null
    : deriveFirstApplicationFrame(errorContext);
  const summaryGuidance = buildSummaryGuidance({
    errorContext,
    requestContext,
    responseContext,
    dependenciesContext,
    firstApplicationFrame,
    browserEvent,
    opaqueBrowserError,
    resourceContext,
    ...(diagnostics.resources === undefined ? {} : { resourceObservations: diagnostics.resources }),
    ...(diagnostics.recovery === undefined ? {} : { recoveryContext: diagnostics.recovery })
  });

  const suspectDeployResult = buildSuspectDeployContext({
    deployContext,
    trigger: input.job.trigger,
    firstSeenAt,
    ...(input.configuredDeploy === undefined ? {} : { configuredDeploy: input.configuredDeploy })
  });
  const impactEstimates = deriveRichImpactEstimates(input.incident, sourceEnvelopes);
  const applicationContext = buildApplicationContext(primarySignalEnvelope);
  const timelineContext = buildCausalTimeline(
    sourceEnvelopes,
    input.correlatedRecoveryEnvelopes ?? []
  );
  const occurrenceDelta = buildOccurrenceDelta(sourceEnvelopes);

  // Enrich likely_cause with deeper cause-chain root error, timeout budget, or memory saturation when present.
  const causeNodes = errorContext?.exception_evidence?.nodes ?? [];
  const leafCauseNode = causeNodes.length > 1 ? causeNodes[causeNodes.length - 1] : undefined;
  const executionCtx =
    primarySignalEnvelope?.event_type === "backend_exception"
      ? primarySignalEnvelope.payload.execution
      : undefined;
  const timedOutExecution =
    executionCtx !== undefined &&
    typeof executionCtx.elapsed_ms === "number" &&
    typeof executionCtx.limit_ms === "number" &&
    executionCtx.limit_ms > 0 &&
    executionCtx.elapsed_ms >= executionCtx.limit_ms;
  const heapExtras =
    runtimeContext?.framework_extras !== null &&
    runtimeContext?.framework_extras !== undefined &&
    typeof runtimeContext.framework_extras === "object"
      ? runtimeContext.framework_extras
      : null;
  const heapLimitRatio =
    typeof heapExtras?.["heap_used_limit_ratio"] === "number" &&
    Number.isFinite(heapExtras["heap_used_limit_ratio"]) &&
    heapExtras["heap_used_limit_ratio"] >= 0
      ? heapExtras["heap_used_limit_ratio"]
      : typeof heapExtras?.["heap_size_limit_bytes"] === "number" &&
          Number.isFinite(heapExtras["heap_size_limit_bytes"]) &&
          heapExtras["heap_size_limit_bytes"] > 0 &&
          typeof runtimeContext?.memory?.heap_used === "number" &&
          Number.isFinite(runtimeContext.memory.heap_used)
        ? runtimeContext.memory.heap_used / heapExtras["heap_size_limit_bytes"]
        : null;
  const heapUtilizationRatio =
    heapLimitRatio !== null
      ? heapLimitRatio
      : runtimeContext?.memory !== null &&
          runtimeContext?.memory !== undefined &&
          typeof runtimeContext.memory.heap_used === "number" &&
          Number.isFinite(runtimeContext.memory.heap_used) &&
          typeof runtimeContext.memory.heap_total === "number" &&
          Number.isFinite(runtimeContext.memory.heap_total) &&
          runtimeContext.memory.heap_total > 0
        ? runtimeContext.memory.heap_used / runtimeContext.memory.heap_total
        : null;
  const memoryHigh =
    heapUtilizationRatio !== null &&
    Number.isFinite(heapUtilizationRatio) &&
    heapUtilizationRatio >= 0.9;
  const failingFrontendNet = (frontendContext?.network_requests ?? []).find(
    (req) => req.status >= 500
  );

  let enrichedLikelyCause = summaryGuidance.likely_cause;
  if (enrichedLikelyCause !== null && !opaqueBrowserError) {
    const notes: string[] = [];
    if (leafCauseNode !== undefined) {
      notes.push(`Root cause: ${leafCauseNode.name}: ${leafCauseNode.message}`);
    }
    if (timedOutExecution && executionCtx !== undefined) {
      notes.push(
        `Execution exceeded limit (${executionCtx.elapsed_ms}ms / ${executionCtx.limit_ms}ms).`
      );
    }
    if (memoryHigh && heapUtilizationRatio !== null) {
      const pct = Math.round(heapUtilizationRatio * 100);
      notes.push(`Runtime heap utilization reached ${pct}%.`);
    }
    if (failingFrontendNet !== undefined) {
      notes.push(
        `Preceded by failing ${failingFrontendNet.method} ${failingFrontendNet.url} (HTTP ${failingFrontendNet.status}).`
      );
    }
    if (notes.length > 0) {
      enrichedLikelyCause = `${enrichedLikelyCause} ${notes.join(" ")}`;
    }
  }

  const candidate = {
    bundle_version: 1,
    bundle_id: `bnd_${input.incident.incident_id}`,
    bundle_type: "failure",
    captured_at: capturedAt,
    sdk: bundleSdk,
    project: {
      id: input.incident.project_id,
      slug: input.incident.project_id,
      environment: input.incident.environment
    },
    service: {
      id: input.incident.service_id ?? "svc_unknown",
      name: input.incident.service_name,
      runtime: serviceRuntime,
      framework: serviceFramework,
      version: null,
      region: null
    },
    signal: {
      signal_id: primarySignalEnvelope?.event_id ?? input.bundleMetadata.source_event_id,
      signal_type: primarySignalType,
      severity: input.incident.severity,
      fingerprint: input.incident.fingerprint,
      first_seen_at: firstSeenAt,
      last_seen_at: lastSeenAt,
      occurrence_count: input.incident.occurrence_count,
      source_event_types: sourceEventTypes
    },
    summary: {
      title: input.incident.title,
      description: `Deterministic bundle generated from ${input.job.trigger}`,
      likely_cause: enrichedLikelyCause,
      confidence: summaryGuidance.confidence,
      recommended_action: summaryGuidance.recommended_action,
      severity: input.incident.severity,
      error_type: primarySourceEvent,
      error_message: errorContext?.message ?? input.incident.title,
      first_application_frame: firstApplicationFrame,
      primary_signal: primarySignalType,
      signals: {
        new_deploy:
          input.job.trigger === "deploy_metadata" || suspectDeployResult.new_deploy_in_window,
        regression_suspected: input.job.trigger === "regression_reopen",
        customer_visible: customerVisible
      }
    },
    impact: {
      affected_users_estimate: impactEstimates.affected_users_estimate,
      affected_requests_estimate: impactEstimates.affected_requests_estimate,
      ...(impactEstimates.affected_routes === undefined
        ? {}
        : { affected_routes: impactEstimates.affected_routes }),
      business_criticality: input.incident.severity,
      customer_visible: customerVisible,
      regression_suspected: input.job.trigger === "regression_reopen"
    },
    context: {
      evidence: buildEvidenceProvenance({
        primary: primarySignalEnvelope,
        primaryEventId: input.bundleMetadata.source_event_id,
        sources: sourceEnvelopes,
        contexts: diagnostics.events
      }),
      ...(diagnostics.recovery === undefined ? {} : { recovery: diagnostics.recovery }),
      ...(diagnostics.resources === undefined
        ? {}
        : { resource_observations: diagnostics.resources }),
      ...(primarySignalEnvelope?.event_type === "backend_exception" &&
      primarySignalEnvelope.payload.execution
        ? { execution: primarySignalEnvelope.payload.execution }
        : {}),
      ...(resourceContext === undefined ? {} : { resource_failure: resourceContext }),
      error: errorContext,
      request: requestContext,
      response: responseContext,
      logs: logsContext,
      frontend: frontendContext,
      environment: null,
      deploy: deployContext,
      ...(suspectDeployResult.suspect_deploy === undefined
        ? {}
        : { suspect_deploy: suspectDeployResult.suspect_deploy }),
      runtime: runtimeContext,
      git: gitContext,
      dependencies: dependenciesContext,
      probe_data: {
        version: 1,
        items: input.probeDataItems
      },
      device: deviceContext,
      ...(applicationContext === undefined ? {} : { application_context: applicationContext }),
      ...(timelineContext === undefined ? {} : { timeline: timelineContext }),
      ...(occurrenceDelta === undefined ? {} : { occurrence_delta: occurrenceDelta })
    },
    reproduction: {
      possible: false,
      confidence: 0,
      reason: "reproduction_not_generated",
      artifacts: null,
      feasibility_reference: null
    },
    verification: {
      verification_type: null,
      synthetic: false,
      local_verified: false,
      production_verified: false
    },
    links: {
      ...buildLinks(input.incident, input.linkBaseUrls)
    },
    redaction: {
      redacted: true,
      fields: [],
      notes: null
    },
    metadata: {
      created_at: toIsoTimestamp(input.bundleMetadata.created_at),
      updated_at: toIsoTimestamp(input.bundleMetadata.updated_at),
      generator_version: "worker-build-bundle-v2",
      generation_number: input.bundleMetadata.generation_number
    }
  };

  return BundleV1Schema.parse(applyBundleRedaction(candidate));
}
