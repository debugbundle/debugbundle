import {
  CROSS_RUNTIME_FINGERPRINT_VERSION,
  FRONTEND_EXCEPTION_FINGERPRINT_VERSION,
  RESOURCE_FINGERPRINT_VERSION,
  fingerprint,
  fingerprintVersion,
  type FingerprintVersion
} from "./fingerprints.js";
export {
  FINGERPRINT_VERSION,
  RESOURCE_FINGERPRINT_VERSION,
  FRONTEND_EXCEPTION_FINGERPRINT_VERSION,
  CROSS_RUNTIME_FINGERPRINT_VERSION,
  fingerprint,
  fingerprintVersion,
  inferMatchedFields
} from "./fingerprints.js";
export type { FingerprintVersion } from "./fingerprints.js";
export {
  isV5DynamicRouteSegment,
  normalizeCrossEngineJsMessage,
  normalizeV5ScalarTokens,
  selectCrossRuntimeTopFrames,
  stripAssetBuildHashes
} from "./v5-normalization.js";
import {
  isV5DynamicRouteSegment,
  normalizeCrossEngineJsMessage,
  normalizeV5ScalarTokens,
  selectCrossRuntimeTopFrames,
  stripAssetBuildHashes
} from "./v5-normalization.js";
export { sanitizeEvent } from "./event-privacy.js";
export { protectAnalyticsEvent } from "./analytics-privacy.js";
export { parseStoredEvent } from "./stored-event.js";
export {
  sanitizeNullableUnicodeText,
  sanitizeUnicodeText,
  sanitizeUnicodeValue
} from "./unicode-safety.js";
import { sanitizeUnicodeText } from "./unicode-safety.js";
import { deriveNormalizedIncidentTitle } from "./incident-title.js";
export {
  deriveIncidentTitle,
  deriveNormalizedIncidentTitle,
  humanizeEventType,
  isMachineGeneratedIncidentTitle
} from "./incident-title.js";
export { extractVerifiedOccurrenceContext } from "./occurrence-context.js";
export { buildTraceCorrelationKey, sourceEventsMatchScope } from "./local-correlation-scope.js";

import { redact, sanitizeTelemetry, type JsonValue } from "../../redaction/src/index.js";
import {
  EventEnvelopeSchema,
  describeBrowserResource,
  classifyRequestStatus,
  type CapturePreset,
  type EventEnvelope,
  type EventClass,
  type ImmediateClientErrorPathRule
} from "../../shared-types/src/index.js";
import {
  normalizeInstalledMobileEvent,
  objectWrapCompatibleProbeData
} from "./mobile-event-compatibility.js";
import { normalizeInstalledJavaEvent } from "./java-event-compatibility.js";
import { isJavaRedirectedStderrLogger } from "./java-stderr.js";
import { normalizeJavaTimerMessage } from "./java-timer-message.js";

export {
  classifyInstalledJavaEventCompatibility,
  normalizeInstalledJavaEvent
} from "./java-event-compatibility.js";
export type { InstalledJavaCompatibility } from "./java-event-compatibility.js";
export {
  classifyInstalledMobileEventCompatibility,
  normalizeInstalledMobileEvent,
  objectWrapCompatibleProbeData
} from "./mobile-event-compatibility.js";
export type { InstalledMobileCompatibility } from "./mobile-event-compatibility.js";

export { validateEventAtAdmission } from "./admission.js";

export interface NormalizedEvent {
  event_type: EventEnvelope["event_type"];
  environment: string;
  error_type: string | null;
  normalized_message: string;
  route_template: string | null;
  http_method: string | null;
  http_status: number | null;
  top_frames: string[];
  browser_event_kind?: "window_error" | "resource_error" | null;
  resource_host?: string | null;
  resource_path?: string | null;
  resource_type?: string;
  route_independent_frontend?: boolean;
  fingerprint_v5?: boolean;
  incident_title?: string;
  payload: unknown;
}

type CorrelationKey = "request_id" | "trace_id" | "session_id" | "user_id_hash";

const PAYLOAD_ALLOWED_KEYS: Record<string, Set<string>> = {
  backend_exception: new Set([
    "name",
    "message",
    "stack",
    "handled",
    "request",
    "response",
    "runtime",
    "exception_evidence",
    "execution",
    "probe_data"
  ]),
  request_event: new Set([
    "method",
    "path",
    "query",
    "headers",
    "body",
    "response_status",
    "duration_ms",
    "route_template",
    "response_headers",
    "response_body",
    "device"
  ]),
  log_event: new Set(["level", "message", "attributes", "device"]),
  frontend_breadcrumb: new Set(["breadcrumb_type", "route", "data", "device"]),
  frontend_exception: new Set([
    "name",
    "message",
    "stack",
    "route",
    "browser",
    "breadcrumbs",
    "device",
    "browser_event",
    "rejection_reason",
    "dom_context",
    "exception_evidence",
    "resource_observations",
    "probe_data"
  ]),
  deploy_metadata: new Set(["commit_sha", "version", "branch", "environment", "deployed_at"]),
  error_suppressed: new Set([
    "fingerprint",
    "suppressed_count",
    "window_seconds",
    "first_seen",
    "last_seen",
    "reason",
    "shield_key",
    "sample_title",
    "device"
  ]),
  probe_event: new Set(["label", "data", "activation_id", "probe_label_pattern", "device"])
};

function isRecord(candidate: unknown): candidate is Record<string, unknown> {
  return typeof candidate === "object" && candidate !== null && !Array.isArray(candidate);
}

function cloneRecord(candidate: Record<string, unknown>): Record<string, unknown> {
  return { ...candidate };
}

function readString(candidate: unknown): string | null {
  if (typeof candidate === "string") {
    return candidate;
  }
  if (typeof candidate === "number" || typeof candidate === "boolean") {
    return String(candidate);
  }
  return null;
}

function readNonNegativeNumber(candidate: unknown, fallback: number): number {
  if (typeof candidate === "number" && Number.isFinite(candidate) && candidate >= 0) {
    return candidate;
  }
  if (typeof candidate === "string" && candidate.trim().length > 0) {
    const parsed = Number(candidate);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return fallback;
}

function normalizeMap(candidate: unknown): Record<string, unknown> {
  return isRecord(candidate) ? cloneRecord(candidate) : {};
}

function mergeContext(
  baseContext: Record<string, unknown>,
  incomingContext: unknown
): Record<string, unknown> {
  if (!isRecord(incomingContext)) {
    return baseContext;
  }
  return {
    ...baseContext,
    ...incomingContext
  };
}

function normalizeCorrelation(
  candidate: unknown
): Record<CorrelationKey, string | null> | undefined {
  if (!isRecord(candidate)) {
    return undefined;
  }

  return {
    request_id: readString(candidate["request_id"]),
    trace_id: readString(candidate["trace_id"]),
    session_id: readString(candidate["session_id"]),
    user_id_hash: readString(candidate["user_id_hash"])
  };
}

function normalizeBackendExceptionPayload(payload: Record<string, unknown>): void {
  const request = normalizeMap(payload["request"]);
  payload["request"] = {
    method: readString(request["method"]) ?? "UNKNOWN",
    path: readString(request["path"]) ?? "/",
    query: normalizeMap(request["query"]),
    headers: normalizeMap(request["headers"]),
    ...("body" in request ? { body: request["body"] ?? null } : {})
  };

  const response = normalizeMap(payload["response"]);
  payload["response"] = {
    status_code: readNonNegativeNumber(response["status_code"], 0),
    ...("headers" in response ? { headers: normalizeMap(response["headers"]) } : {}),
    ...("body" in response ? { body: response["body"] } : {})
  };
}

function normalizeRequestEventPayload(payload: Record<string, unknown>): void {
  payload["query"] = normalizeMap(payload["query"]);
  payload["headers"] = normalizeMap(payload["headers"]);
  payload["response_status"] = readNonNegativeNumber(payload["response_status"], 0);
  payload["duration_ms"] = readNonNegativeNumber(payload["duration_ms"], 0);
}

function normalizePayloadExtras(input: {
  eventType: string;
  payload: Record<string, unknown>;
  context: Record<string, unknown>;
}): Record<string, unknown> {
  const allowedKeys = PAYLOAD_ALLOWED_KEYS[input.eventType];
  if (allowedKeys === undefined) {
    return input.context;
  }

  let context = input.context;
  for (const key of Object.keys(input.payload)) {
    if (allowedKeys.has(key)) {
      continue;
    }
    context = mergeContext(context, { [key]: input.payload[key] });
    delete input.payload[key];
  }
  return context;
}

export function normalizeCompatibleEventCandidate(candidate: unknown): unknown {
  const mobileCompatibleCandidate = normalizeInstalledMobileEvent(
    normalizeInstalledJavaEvent(candidate)
  );
  if (!isRecord(mobileCompatibleCandidate)) {
    return mobileCompatibleCandidate;
  }

  const event = cloneRecord(mobileCompatibleCandidate);
  const eventType = typeof event["event_type"] === "string" ? event["event_type"] : "";
  let context = normalizeMap(event["context"]);

  if (typeof event["sdk_language"] === "string") {
    context = mergeContext(context, { sdk_language: event["sdk_language"] });
    delete event["sdk_language"];
  }

  const correlation = normalizeCorrelation(event["correlation"]);
  if (correlation !== undefined) {
    event["correlation"] = correlation;
  }

  if (isRecord(event["payload"])) {
    const payload = cloneRecord(event["payload"]);
    objectWrapCompatibleProbeData(eventType, payload);
    context = mergeContext(context, payload["context"]);
    delete payload["context"];

    if (eventType === "backend_exception") {
      normalizeBackendExceptionPayload(payload);
    }
    if (eventType === "request_event") {
      const attributes = isRecord(payload["attributes"]) ? payload["attributes"] : null;
      if (
        typeof payload["route_template"] !== "string" &&
        typeof attributes?.["route_template"] === "string"
      ) {
        payload["route_template"] = attributes["route_template"];
      }
      context = mergeContext(context, attributes);
      delete payload["attributes"];
      normalizeRequestEventPayload(payload);
    }

    context = normalizePayloadExtras({ eventType, payload, context });
    event["payload"] = payload;
  }

  if (Object.keys(context).length > 0) {
    event["context"] = context;
  } else {
    delete event["context"];
  }

  return event;
}

const UUID_PATTERN =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi;
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const ISO_TIMESTAMP_PATTERN = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g;
const IPV4_PATTERN = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const HEX_PATTERN = /\b0x[0-9a-f]+\b/gi;
const BARE_HEX_PATTERN = /\b(?=[0-9a-f]{8,}\b)(?=[0-9a-f]*[a-f])[0-9a-f]+\b/gi;
const LONG_ALPHANUMERIC_TOKEN_PATTERN =
  /\b(?=[A-Za-z0-9_-]{16,}\b)(?=[A-Za-z0-9_-]*[A-Za-z])(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]+\b/g;
const LARGE_NUMBER_PATTERN = /\b\d{2,}\b/g;

const DYNAMIC_SEGMENT_PATTERN = /^(?:\d+|[0-9a-f]{8}-[0-9a-f-]{27}|[A-Za-z0-9_-]{24,})$/;
// Matches high-entropy mixed-case alphanumeric IDs (e.g. 16-char invite slugs like 5xjgaXHRd08HrmcW)
// while avoiding false positives on kebab-case slugs or camelCase route words like OAuth2Callback.
const MIXED_ENTROPY_ID_SEGMENT_PATTERN =
  /^(?=[A-Za-z0-9]{12,}$)(?=(?:.*[A-Z]){2})(?=(?:.*[a-z]){2})(?=(?:.*\d){2})[A-Za-z0-9]+$/;

const FRAME_NOISE_PATTERNS = ["node_modules/", "vendor/", "site-packages/", ".venv/"];

type KnownDatabaseMessageFamily = {
  summary: string;
  when: (lowerMessage: string) => boolean;
};

const KNOWN_DATABASE_MESSAGE_FAMILIES: KnownDatabaseMessageFamily[] = [
  {
    summary: "PostgreSQL access rejected by pg_hba.conf",
    when: (message) => looksLikePostgresMessage(message) && message.includes("pg_hba.conf")
  },
  {
    summary: "PostgreSQL authentication failed",
    when: (message) =>
      looksLikePostgresMessage(message) &&
      (message.includes("password authentication failed") ||
        message.includes("authentication failed for user"))
  },
  {
    summary: "PostgreSQL host resolution failed",
    when: (message) =>
      looksLikePostgresMessage(message) &&
      (message.includes("could not translate host name") ||
        message.includes("getaddrinfo enotfound"))
  },
  {
    summary: "PostgreSQL connection timed out",
    when: (message) =>
      looksLikePostgresMessage(message) &&
      (message.includes("connection timed out") ||
        message.includes("timeout expired") ||
        message.includes("etimedout"))
  },
  {
    summary: "PostgreSQL connection limit reached",
    when: (message) =>
      looksLikePostgresMessage(message) &&
      (message.includes("too many connections") ||
        message.includes("remaining connection slots are reserved"))
  },
  {
    summary: "PostgreSQL database does not exist",
    when: (message) => looksLikePostgresMessage(message) && message.includes("does not exist")
  },
  {
    summary: "PostgreSQL connection refused",
    when: (message) => looksLikePostgresMessage(message) && message.includes("connection refused")
  },
  {
    summary: "MySQL authentication failed",
    when: (message) =>
      looksLikeMySqlMessage(message) &&
      (message.includes("access denied for user") || message.includes("authentication failed"))
  },
  {
    summary: "MySQL connection refused",
    when: (message) =>
      looksLikeMySqlMessage(message) &&
      (message.includes("connection refused") || message.includes("can't connect to mysql server"))
  },
  {
    summary: "MySQL connection dropped",
    when: (message) => looksLikeMySqlMessage(message) && message.includes("server has gone away")
  },
  {
    summary: "MySQL connection limit reached",
    when: (message) => looksLikeMySqlMessage(message) && message.includes("too many connections")
  },
  {
    summary: "MySQL database does not exist",
    when: (message) => looksLikeMySqlMessage(message) && message.includes("unknown database")
  },
  {
    summary: "MongoDB authentication failed",
    when: (message) => looksLikeMongoMessage(message) && message.includes("authentication failed")
  },
  {
    summary: "MongoDB host resolution failed",
    when: (message) =>
      looksLikeMongoMessage(message) &&
      (message.includes("getaddrinfo enotfound") || message.includes("ename not found"))
  },
  {
    summary: "MongoDB connection timed out",
    when: (message) =>
      looksLikeMongoMessage(message) &&
      (message.includes("connection timed out") ||
        message.includes("etimedout") ||
        message.includes("server selection timed out"))
  },
  {
    summary: "MongoDB connection refused",
    when: (message) => looksLikeMongoMessage(message) && message.includes("connection refused")
  },
  {
    summary: "Redis authentication failed",
    when: (message) => looksLikeRedisMessage(message) && message.includes("wrongpass")
  },
  {
    summary: "Redis replica is read-only",
    when: (message) => looksLikeRedisMessage(message) && message.includes("readonly")
  },
  {
    summary: "Redis host resolution failed",
    when: (message) =>
      looksLikeRedisMessage(message) &&
      (message.includes("getaddrinfo enotfound") || message.includes("ename not found"))
  },
  {
    summary: "Redis connection timed out",
    when: (message) =>
      looksLikeRedisMessage(message) &&
      (message.includes("connection timed out") ||
        message.includes("etimedout") ||
        message.includes("timeout"))
  },
  {
    summary: "Redis connection refused",
    when: (message) => looksLikeRedisMessage(message) && message.includes("connection refused")
  }
];

function looksLikePostgresMessage(message: string): boolean {
  return (
    message.includes("postgres") ||
    message.includes("pgsql") ||
    message.includes("pg_hba.conf") ||
    message.includes("connection to server at")
  );
}

function looksLikeMySqlMessage(message: string): boolean {
  return message.includes("mysql") || message.includes("mariadb");
}

function looksLikeMongoMessage(message: string): boolean {
  return (
    message.includes("mongodb") || message.includes("mongoserver") || message.includes("mongo")
  );
}

function looksLikeRedisMessage(message: string): boolean {
  return message.includes("redis");
}

function normalizeScalarTokens(message: string): string {
  return message
    .replace(UUID_PATTERN, "{dynamic}")
    .replace(EMAIL_PATTERN, "{dynamic}")
    .replace(ISO_TIMESTAMP_PATTERN, "{dynamic}")
    .replace(IPV4_PATTERN, "{dynamic}")
    .replace(HEX_PATTERN, "{dynamic}")
    .replace(BARE_HEX_PATTERN, "{dynamic}")
    .replace(LONG_ALPHANUMERIC_TOKEN_PATTERN, "{dynamic}")
    .replace(LARGE_NUMBER_PATTERN, "{dynamic}");
}

function collapseWhitespace(message: string): string {
  return message.replace(/\s+/g, " ").trim();
}

function normalizeKnownDatabaseMessage(message: string): string | null {
  const lowerMessage = message.toLowerCase();

  for (const family of KNOWN_DATABASE_MESSAGE_FAMILIES) {
    if (family.when(lowerMessage)) {
      return family.summary;
    }
  }

  return null;
}

function normalizeMessage(
  message: string,
  version: FingerprintVersion,
  errorType: string | null = null
): string {
  const cleanMessage = sanitizeUnicodeText(message);
  const knownDatabaseMessage = normalizeKnownDatabaseMessage(cleanMessage);
  if (knownDatabaseMessage !== null) {
    return knownDatabaseMessage;
  }

  const base = version === "v1" ? cleanMessage : normalizeJavaTimerMessage(cleanMessage);
  const engineNormalized =
    version === CROSS_RUNTIME_FINGERPRINT_VERSION
      ? normalizeCrossEngineJsMessage(errorType, base)
      : base;
  const v5PreScrubbed =
    version === CROSS_RUNTIME_FINGERPRINT_VERSION
      ? normalizeV5ScalarTokens(engineNormalized)
      : engineNormalized;

  return collapseWhitespace(normalizeScalarTokens(v5PreScrubbed));
}

function normalizeRoute(path: string | null, version: FingerprintVersion = "v4"): string | null {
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
    .map((segment) => (isDynamicRouteSegment(segment, version) ? "{param}" : segment));

  return normalizedSegments.length === 0 ? "/" : `/${normalizedSegments.join("/")}`;
}

function decodeRouteSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    // Lenient fallback: decode valid %HH bytes and leave malformed tails untouched.
    return segment.replace(/%([0-9A-Fa-f]{2})/g, (_match, hexByte: string) =>
      String.fromCharCode(parseInt(hexByte, 16))
    );
  }
}

function matchesDynamicSegment(segment: string, version: FingerprintVersion): boolean {
  return (
    DYNAMIC_SEGMENT_PATTERN.test(segment) ||
    MIXED_ENTROPY_ID_SEGMENT_PATTERN.test(segment) ||
    (version === CROSS_RUNTIME_FINGERPRINT_VERSION && isV5DynamicRouteSegment(segment))
  );
}

function isDynamicRouteSegment(segment: string, version: FingerprintVersion = "v4"): boolean {
  if (matchesDynamicSegment(segment, version)) {
    return true;
  }

  const decodedSegment = decodeRouteSegment(segment);
  if (decodedSegment.includes("/")) {
    return true;
  }

  if (decodedSegment !== segment && matchesDynamicSegment(decodedSegment, version)) {
    return true;
  }

  const strippedMalformedPercent = decodedSegment.replace(/%+/g, "");
  return (
    strippedMalformedPercent !== decodedSegment &&
    matchesDynamicSegment(strippedMalformedPercent, version)
  );
}

function selectTopFrames(stack: string, limit = 5): string[] {
  const normalizedStack = stack.replace(/\\n/g, "\n").replace(/\r\n/g, "\n");

  const frames = normalizedStack
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("at "))
    .filter((line) => FRAME_NOISE_PATTERNS.every((pattern) => !line.includes(pattern)))
    .slice(0, limit);

  return frames;
}

function normalizeResourceIdentity(value: string | null): {
  host: string | null;
  path: string | null;
} {
  if (value === null) {
    return { host: null, path: null };
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return { host: null, path: null };
  }

  if (trimmed.startsWith("/")) {
    return {
      host: null,
      path: normalizeRoute(trimmed)
    };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return {
        host: parsed.hostname.length > 0 ? parsed.hostname.toLowerCase() : null,
        path: normalizeRoute(parsed.pathname)
      };
    }

    return {
      host: null,
      path: parsed.protocol.replace(/:$/, "")
    };
  } catch {
    return {
      host: null,
      path: normalizeRoute(trimmed) ?? trimmed
    };
  }
}

export function validateEvent(
  candidate: unknown
): ReturnType<typeof EventEnvelopeSchema.safeParse> {
  return EventEnvelopeSchema.safeParse(normalizeCompatibleEventCandidate(candidate));
}

function sanitizeNormalizedPayload(payload: unknown): JsonValue {
  const sanitized = sanitizeTelemetry(payload);
  if (sanitized.ok) {
    return sanitized.value;
  }
  return redact(payload as JsonValue).redacted;
}

export function normalizeEvent(
  event: EventEnvelope,
  version: FingerprintVersion = CROSS_RUNTIME_FINGERPRINT_VERSION
): NormalizedEvent {
  const isV5 = version === CROSS_RUNTIME_FINGERPRINT_VERSION;
  const redactedPayload = sanitizeNormalizedPayload(event.payload);
  const runtime = event.service.runtime ?? "unknown";

  if (event.event_type === "backend_exception") {
    const normalizedMessage = normalizeMessage(event.payload.message, version, event.payload.name);
    const routeTemplate = normalizeRoute(
      (event.payload.request as { route_template?: string | null }).route_template ??
        event.payload.request.path,
      version
    );
    const incidentTitle = deriveNormalizedIncidentTitle({
      event,
      normalized_message: normalizedMessage,
      error_type: event.payload.name,
      route_template: routeTemplate,
      http_method: event.payload.request.method,
      http_status: event.payload.response.status_code,
      redacted_payload: redactedPayload
    });
    return {
      event_type: event.event_type,
      environment: event.service.environment,
      error_type: event.payload.name,
      normalized_message: normalizedMessage,
      route_template: routeTemplate,
      http_method: event.payload.request.method,
      http_status: event.payload.response.status_code,
      top_frames: isV5
        ? selectCrossRuntimeTopFrames(event.payload.stack, runtime)
        : selectTopFrames(event.payload.stack),
      browser_event_kind: null,
      resource_host: null,
      resource_path: null,
      ...(isV5 ? { fingerprint_v5: true } : {}),
      ...(incidentTitle === undefined ? {} : { incident_title: incidentTitle }),
      payload: redactedPayload
    };
  }

  if (event.event_type === "request_event") {
    const routeTemplate = normalizeRoute(
      event.payload.route_template ?? event.payload.path,
      version
    );
    const normalizedMessage = `request ${event.payload.method} ${routeTemplate ?? "/"}`;
    const incidentTitle = deriveNormalizedIncidentTitle({
      event,
      normalized_message: normalizedMessage,
      error_type: null,
      route_template: routeTemplate,
      http_method: event.payload.method,
      http_status: event.payload.response_status,
      redacted_payload: redactedPayload
    });
    return {
      event_type: event.event_type,
      environment: event.service.environment,
      error_type: null,
      normalized_message: normalizedMessage,
      route_template: routeTemplate,
      http_method: event.payload.method,
      http_status: event.payload.response_status,
      top_frames: [],
      browser_event_kind: null,
      resource_host: null,
      resource_path: null,
      ...(isV5 ? { fingerprint_v5: true } : {}),
      ...(incidentTitle === undefined ? {} : { incident_title: incidentTitle }),
      payload: redactedPayload
    };
  }

  if (event.event_type === "log_event") {
    const normalizedMessage = normalizeMessage(event.payload.message, version);
    const incidentTitle = deriveNormalizedIncidentTitle({
      event,
      normalized_message: normalizedMessage,
      error_type: null,
      route_template: null,
      http_method: null,
      http_status: null,
      redacted_payload: redactedPayload
    });
    return {
      event_type: event.event_type,
      environment: event.service.environment,
      error_type: null,
      normalized_message: normalizedMessage,
      route_template: null,
      http_method: null,
      http_status: null,
      top_frames: [],
      browser_event_kind: null,
      resource_host: null,
      resource_path: null,
      ...(isV5 ? { fingerprint_v5: true } : {}),
      ...(incidentTitle === undefined ? {} : { incident_title: incidentTitle }),
      payload: redactedPayload
    };
  }

  if (event.event_type === "frontend_exception") {
    const browserEvent = event.payload.browser_event;
    const resourceIdentity =
      browserEvent?.kind === "resource_error"
        ? normalizeResourceIdentity(browserEvent.target?.source_url ?? browserEvent.file_name)
        : { host: null, path: null };
    const topFrames =
      browserEvent?.opaque === true
        ? []
        : isV5
          ? selectCrossRuntimeTopFrames(
              event.payload.stack,
              runtime === "unknown" ? "browser" : runtime
            )
          : selectTopFrames(event.payload.stack);
    const resource = describeBrowserResource(browserEvent);
    const concreteResource =
      (version === RESOURCE_FINGERPRINT_VERSION ||
        version === FRONTEND_EXCEPTION_FINGERPRINT_VERSION ||
        isV5) &&
      browserEvent?.opaque === true &&
      resource?.host != null &&
      resource.type !== null;
    const routeIndependentFrontend =
      (version === FRONTEND_EXCEPTION_FINGERPRINT_VERSION || isV5) &&
      !concreteResource &&
      browserEvent?.kind !== "resource_error";
    const normalizedMessage = normalizeMessage(event.payload.message, version, event.payload.name);
    const routeTemplate = normalizeRoute(event.payload.route ?? null, version);
    const redactedRejection =
      isRecord(redactedPayload) && isRecord(redactedPayload["rejection_reason"])
        ? redactedPayload["rejection_reason"]
        : null;
    const normalizedRejectionMessage =
      typeof redactedRejection?.["message"] === "string"
        ? normalizeMessage(redactedRejection["message"], version)
        : undefined;
    const incidentTitle = deriveNormalizedIncidentTitle({
      event,
      normalized_message: normalizedMessage,
      error_type: event.payload.name,
      route_template: routeTemplate,
      http_method: null,
      http_status: null,
      redacted_payload: redactedPayload,
      ...(normalizedRejectionMessage === undefined
        ? {}
        : { normalized_rejection_message: normalizedRejectionMessage }),
      ...(resource === null ? {} : { existing_incident_title: resource.title })
    });
    const rawResourcePath = concreteResource ? resource.path : resourceIdentity.path;
    const resourcePath =
      isV5 && rawResourcePath !== null ? stripAssetBuildHashes(rawResourcePath) : rawResourcePath;

    return {
      event_type: event.event_type,
      environment: event.service.environment,
      error_type: event.payload.name,
      normalized_message: normalizedMessage,
      route_template: routeTemplate,
      http_method: null,
      http_status: null,
      top_frames: topFrames,
      browser_event_kind: browserEvent?.kind ?? null,
      resource_host: concreteResource ? resource.host : resourceIdentity.host,
      resource_path: resourcePath,
      ...(concreteResource ? { resource_type: resource.type! } : {}),
      ...(routeIndependentFrontend ? { route_independent_frontend: true } : {}),
      ...(isV5 ? { fingerprint_v5: true } : {}),
      ...(incidentTitle === undefined ? {} : { incident_title: incidentTitle }),
      payload: redactedPayload
    };
  }

  return {
    event_type: event.event_type,
    environment: event.service.environment,
    error_type: null,
    normalized_message: event.event_type,
    route_template: null,
    http_method: null,
    http_status: null,
    top_frames: [],
    browser_event_kind: null,
    resource_host: null,
    resource_path: null,
    ...(isV5 ? { fingerprint_v5: true } : {}),
    payload: redactedPayload
  };
}

const INCIDENT_LOG_LEVELS = new Set(["error", "fatal", "critical"]);

/** Only server-derived aliases may preserve rules and existing incidents created before a grouping upgrade. */
export function buildEventFingerprintContext(
  event: EventEnvelope,
  requestedVersions: readonly string[] = []
): {
  fingerprint: { version: string; value: string };
  fingerprint_aliases: { version: string; value: string }[];
} {
  const normalized = normalizeEvent(event);
  const version = fingerprintVersion(normalized);
  return {
    fingerprint: { version, value: fingerprint(normalized) },
    fingerprint_aliases: (["v1", "v2", "v3", "v4"] as const)
      .filter((legacy) => legacy !== version && requestedVersions.includes(legacy))
      .map((legacy) => ({ version: legacy, value: fingerprint(normalizeEvent(event, legacy)) }))
  };
}

function getRequestResponseStatus(payload?: Record<string, unknown>): number | null {
  const status = payload?.["response_status"];
  return typeof status === "number" && Number.isFinite(status) ? status : null;
}

function isJavaStackContinuation(payload?: Record<string, unknown>): boolean {
  const message = payload?.["message"];
  if (typeof message !== "string" || message.length > 16_384 || /[\r\n]/.test(message))
    return false;
  const attributes = payload?.["attributes"];
  if (attributes === null || typeof attributes !== "object" || Array.isArray(attributes))
    return false;
  if (!isJavaRedirectedStderrLogger((attributes as Record<string, unknown>)["logger"]))
    return false;
  if ("throwable" in attributes && attributes.throwable !== null) return false;
  const fields = attributes as Record<string, unknown>;
  if (
    fields["java_stack_continuation_context"] === true &&
    /^\d+ orphan Java stack continuation lines observed$/.test(message) &&
    typeof fields["unmatched_count"] === "number" &&
    fields["unmatched_count"] > 0 &&
    Array.isArray(fields["stack_continuations"]) &&
    fields["stack_continuations"].length <= 16 &&
    fields["stack_continuations"].every(
      (line: unknown) => typeof line === "string" && line.length <= 1024
    )
  )
    return true;
  return /^\s*(?:at\s+[^\s()]{1,1024}\([^\r\n()]{1,4096}\)|\.\.\.\s+\d+\s+more|(?:Caused by|Suppressed):\s+[\w.$/]{1,512}(?::[^\r\n]*)?|\[CIRCULAR REFERENCE:\s+[^\r\n]{1,4096}\])\s*$/.test(
    message
  );
}

/**
 * Classify an event into one of three event classes:
 * - incident_signal: failure events that create/update incidents and count toward Free billing
 * - context_signal: contextual events attached to incidents but not incident-creating
 * - operational_signal: operational/meta events (suppression summaries, standalone probes)
 */
export function classifyEvent(
  eventType: string,
  logLevel?: string,
  probeActivationId?: string | null,
  payload?: Record<string, unknown>,
  capturePreset: CapturePreset = "minimal",
  immediateClientErrorStatuses: readonly number[] = [],
  immediateClientErrorPathRules: readonly ImmediateClientErrorPathRule[] = [],
  runtime?: string | null
): EventClass {
  switch (eventType) {
    case "backend_exception":
    case "frontend_exception":
      return "incident_signal";

    case "log_event":
      if (runtime === "java" && isJavaStackContinuation(payload)) return "context_signal";
      if (logLevel !== undefined && INCIDENT_LOG_LEVELS.has(logLevel)) {
        return "incident_signal";
      }
      return "context_signal";

    case "request_event": {
      const responseStatus = getRequestResponseStatus(payload);
      return classifyRequestStatus({
        responseStatus,
        requestPath: payload?.["path"],
        httpMethod: payload?.["method"],
        capturePreset,
        immediateClientErrorStatuses,
        immediateClientErrorPathRules
      });
    }

    case "frontend_breadcrumb":
    case "deploy_metadata":
      return "context_signal";

    case "error_suppressed":
      return "operational_signal";

    case "probe_event":
      // Error-flush probes (no activation_id) are context; standalone are operational
      if (probeActivationId !== undefined && probeActivationId !== null) {
        return "operational_signal";
      }
      return "context_signal";

    default:
      return "context_signal";
  }
}
