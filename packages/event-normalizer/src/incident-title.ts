import {
  ExceptionEvidenceV1Schema,
  normalizeResourceRoute,
  parseNormalizedStackFrames,
  type EventEnvelope,
  type EvidenceFrame
} from "../../shared-types/src/index.js";

const MAX_INCIDENT_TITLE_LENGTH = 180;
const SOURCE_POSITION = String.raw`:(?:\d+|\{dynamic\})(?::(?:\d+|\{dynamic\}))?`;
const PARENTHESIZED_SOURCE = String.raw`(?:[^()\r\n]{1,2048}\.[A-Za-z0-9]+|(?:https?|file|node):[^()\r\n]{1,2048})${SOURCE_POSITION}`;
const BARE_SOURCE = String.raw`(?:[^\s()]{1,2048}\.[A-Za-z0-9]+|(?:https?|file|node):[^\s()]{1,2048})${SOURCE_POSITION}`;
// Require a source location or a known runtime marker, not just prose containing "at".
const STACK_FRAME_START = new RegExp(
  String.raw`(?:^|\s|\\[rnt])at\s+(?:(?:async|new)\s+)?(?:(?:[^\s()]{1,2048}\s*)?\((?:${PARENTHESIZED_SOURCE}|Unknown Source|Native Method|native|<anonymous>)\)|${BARE_SOURCE}(?=\s|$))`
);

// Strip ANSI escape sequences before removing remaining control and BiDi override characters.
const ANSI_ESCAPE_PATTERN = new RegExp(
  String.raw`\u001B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001B]*(?:\u0007|\u001B\\))`,
  "g"
);
const UNSAFE_DISPLAY_CHAR_PATTERN =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

const PLACEHOLDER_MESSAGES = new Set([
  "undefined",
  "null",
  "nan",
  "error",
  "exception",
  "unknown",
  "unknown error",
  "[object object]",
  "[object event]",
  "[object error]",
  "[object domexception]",
  "[object promise]"
]);

const OPAQUE_SCRIPT_ERROR_TITLES = new Set([
  "script error.",
  "script error",
  "javascript error: script error.",
  "javascript error: script error",
  "window error"
]);

const KNOWN_SHORT_FAULT_CODES = new Set([
  "EIO",
  "EOF",
  "OOM",
  "DNS",
  "SSL",
  "TLS",
  "SQL",
  "JWT",
  "XSS",
  "CORS",
  "CSRF"
]);

const GENERIC_ERROR_CLASSES = new Set([
  "error",
  "exception",
  "runtimeerror",
  "standarderror",
  "unknownerror",
  "unhandledrejection",
  "frontend_exception",
  "backend_exception"
]);

const HTTP_ERROR_STATUS_PATTERN = /^[45]\d{2}$/;
const AMBIGUOUS_SHORT_TOKEN_PATTERN = /^[A-Za-z0-9_$]{1,3}$/;
const SAFE_ERROR_CLASS_PATTERN = /^[A-Za-z][A-Za-z0-9_.$]{2,79}$/;
const SAFE_ROUTE_TITLE_SEGMENT_PATTERN = /^[A-Za-z0-9._~+-]+$/;
const SAFE_ROUTE_TITLE_PLACEHOLDER_PATTERN = /^\{[A-Za-z0-9_-]+\}$/;
const SAFE_HTTP_METHOD_PATTERN = /^[A-Z][A-Z0-9_-]{0,15}$/;
const OBJECT_TAG_PATTERN = /^\[object\s+[a-z0-9_$-]+\]$/i;
const PUNCTUATION_ONLY_PATTERN = /^[\p{P}\s]+$/u;
const SAFE_FRAME_FUNCTION_PATTERN = /^[A-Za-z_$][A-Za-z0-9_$.]{2,63}$/;
const SAFE_FRAME_FILE_PATTERN = /^[A-Za-z0-9_.-]{3,64}\.[A-Za-z0-9]{1,8}$/;
const HASHED_ASSET_FILENAME_PATTERN =
  /(?:[-.][0-9a-f]{6,}|[-.](?=[A-Za-z0-9_-]{8,}\.)(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9_-]{8,})\.(?:m?js|cjs|css)$/i;

type IncidentTitleInput = {
  event_type: EventEnvelope["event_type"];
  normalized_message: string;
  incident_title?: string;
};

export interface NormalizedIncidentTitleInput {
  event: EventEnvelope;
  normalized_message: string;
  error_type: string | null;
  route_template: string | null;
  http_method: string | null;
  http_status: number | null;
  redacted_payload: unknown;
  normalized_rejection_message?: string;
  existing_incident_title?: string;
}

interface ResolvedEventScope {
  label: string;
  rejection_label: string;
  verified_runtime: boolean;
  is_browser: boolean;
}

function isRecord(candidate: unknown): candidate is Record<string, unknown> {
  return typeof candidate === "object" && candidate !== null && !Array.isArray(candidate);
}

function sanitizeDisplayText(value: string): string {
  return value
    .replace(ANSI_ESCAPE_PATTERN, "")
    .replace(UNSAFE_DISPLAY_CHAR_PATTERN, "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripInlineStackFrames(candidate: string): string {
  const frame = STACK_FRAME_START.exec(candidate);
  let summaryEnd = frame?.index ?? candidate.length;
  // Walk backward once instead of backtracking over arbitrarily many escaped separators.
  if (frame !== null) {
    while (summaryEnd > 0) {
      if (candidate[summaryEnd - 1] === " ") summaryEnd -= 1;
      else if (candidate[summaryEnd - 2] === "\\" && /[rnt]/.test(candidate[summaryEnd - 1]!))
        summaryEnd -= 2;
      else break;
    }
  }
  return candidate.slice(0, summaryEnd).trim();
}

function boundIncidentTitle(summary: string): string {
  const characters = Array.from(summary);
  if (characters.length <= MAX_INCIDENT_TITLE_LENGTH) {
    return summary;
  }

  const prefix = characters.slice(0, MAX_INCIDENT_TITLE_LENGTH - 1).join("");
  const lastSpace = prefix.lastIndexOf(" ");
  const bounded = lastSpace >= 80 ? prefix.slice(0, lastSpace) : prefix;
  return `${bounded.trimEnd()}…`;
}

function sanitizeRequestTitleRoute(routeTemplate: string | null): string | null {
  const normalized = normalizeResourceRoute(routeTemplate);
  if (normalized === null) {
    return null;
  }
  if (normalized === "/") {
    return "/";
  }
  const segments = normalized
    .split("/")
    .filter(Boolean)
    .map((segment) =>
      SAFE_ROUTE_TITLE_PLACEHOLDER_PATTERN.test(segment) ||
      SAFE_ROUTE_TITLE_SEGMENT_PATTERN.test(segment)
        ? segment
        : "{param}"
    );
  return `/${segments.join("/")}`;
}

function isJsonLikeBlob(message: string): boolean {
  if (message.startsWith("{dynamic}")) {
    return false;
  }
  if (message === "{}" || message === "[]") {
    return true;
  }
  if (
    message.length <= 4096 &&
    ((message.startsWith("{") && message.endsWith("}")) ||
      (message.startsWith("[") && message.endsWith("]")))
  ) {
    try {
      const parsed: unknown = JSON.parse(message);
      return typeof parsed === "object" && parsed !== null;
    } catch {
      return false;
    }
  }
  if (message.startsWith("{")) {
    const closeBrace = message.indexOf("}");
    return (
      (closeBrace === -1 || closeBrace === message.length - 1) && /^\{\s*"[^"]*"\s*:/.test(message)
    );
  }
  if (message.startsWith("[")) {
    const closeBracket = message.indexOf("]");
    // Preserve bracket-prefixed prose like "[404] Product not found" or "[payments] Timeout".
    if (closeBracket !== -1 && closeBracket < message.length - 1) {
      return false;
    }
    return /^\[\s*(?:"|\d|true\b|false\b|null\b|\{|\[)/.test(message);
  }
  return false;
}

function isPlaceholderOrMachineGenerated(
  message: string,
  eventType: EventEnvelope["event_type"]
): boolean {
  const cleaned = sanitizeDisplayText(message);
  if (cleaned.length === 0) {
    return true;
  }
  if (PUNCTUATION_ONLY_PATTERN.test(cleaned)) {
    return true;
  }
  if (cleaned === eventType || cleaned === "{dynamic}") {
    return true;
  }
  const lower = cleaned.toLowerCase();
  if (PLACEHOLDER_MESSAGES.has(lower) || OBJECT_TAG_PATTERN.test(cleaned)) {
    return true;
  }
  return isJsonLikeBlob(cleaned);
}

function isAmbiguousShortToken(message: string): boolean {
  return (
    AMBIGUOUS_SHORT_TOKEN_PATTERN.test(message) &&
    !KNOWN_SHORT_FAULT_CODES.has(message) &&
    !HTTP_ERROR_STATUS_PATTERN.test(message)
  );
}

function extractSafeSpecificErrorClass(errorType: string | null | undefined): string | null {
  if (typeof errorType !== "string") {
    return null;
  }
  const cleaned = sanitizeDisplayText(errorType);
  if (!SAFE_ERROR_CLASS_PATTERN.test(cleaned)) {
    return null;
  }
  const simpleName = cleaned.includes(".") ? (cleaned.split(".").at(-1) ?? cleaned) : cleaned;
  if (simpleName.length < 3) {
    return null;
  }
  if (
    GENERIC_ERROR_CLASSES.has(cleaned.toLowerCase()) ||
    GENERIC_ERROR_CLASSES.has(simpleName.toLowerCase())
  ) {
    return null;
  }
  return simpleName;
}

function resolveEventScope(event: EventEnvelope): ResolvedEventScope {
  if (event.event_type === "backend_exception") {
    return {
      label: "Backend exception",
      rejection_label: "Backend promise rejection",
      verified_runtime: true,
      is_browser: false
    };
  }
  if (event.event_type === "frontend_exception") {
    const sdk = event.sdk_name.trim().toLowerCase();
    const runtime = event.service.runtime?.trim().toLowerCase() ?? "";
    if (sdk === "@debugbundle/sdk-swift" || runtime === "swift" || runtime === "ios") {
      return {
        label: "iOS error",
        rejection_label: "iOS promise rejection",
        verified_runtime: true,
        is_browser: false
      };
    }
    if (sdk === "@debugbundle/sdk-android" || runtime === "android") {
      return {
        label: "Android error",
        rejection_label: "Android promise rejection",
        verified_runtime: true,
        is_browser: false
      };
    }
    if (
      sdk === "@debugbundle/sdk-react-native" ||
      runtime === "react_native" ||
      runtime === "react-native"
    ) {
      return {
        label: "React Native error",
        rejection_label: "React Native promise rejection",
        verified_runtime: true,
        is_browser: false
      };
    }
    if (
      runtime === "browser" ||
      event.payload.browser !== undefined ||
      event.payload.browser_event !== undefined
    ) {
      return {
        label: "Browser error",
        rejection_label: "Browser promise rejection",
        verified_runtime: true,
        is_browser: true
      };
    }
    return {
      label: "Frontend exception",
      rejection_label: "Frontend promise rejection",
      verified_runtime: false,
      is_browser: false
    };
  }
  if (event.event_type === "request_event") {
    return {
      label: "Request failure",
      rejection_label: "Request failure",
      verified_runtime: true,
      is_browser: false
    };
  }
  if (event.event_type === "log_event") {
    return {
      label: "Application log error",
      rejection_label: "Application log error",
      verified_runtime: false,
      is_browser: false
    };
  }
  const fallback = humanizeEventType(event.event_type);
  return {
    label: fallback,
    rejection_label: fallback,
    verified_runtime: false,
    is_browser: false
  };
}

function formatCleanApplicationFrame(frame: EvidenceFrame): string | null {
  if (frame.classification !== "application") {
    return null;
  }
  if (typeof frame.function === "string") {
    const fn = sanitizeDisplayText(frame.function);
    const lowerFn = fn.toLowerCase();
    if (
      SAFE_FRAME_FUNCTION_PATTERN.test(fn) &&
      !lowerFn.includes("anonymous") &&
      lowerFn !== "onerror" &&
      !lowerFn.startsWith("debugbundle")
    ) {
      return fn;
    }
  }
  if (typeof frame.file === "string") {
    const file = sanitizeDisplayText(frame.file);
    if (file.includes("://") || file.includes("?") || file.includes("#")) {
      return null;
    }
    const base = file.split(/[/\\]/).filter(Boolean).at(-1) ?? "";
    if (
      SAFE_FRAME_FILE_PATTERN.test(base) &&
      !HASHED_ASSET_FILENAME_PATTERN.test(base) &&
      !base.toLowerCase().includes("debugbundle")
    ) {
      return base;
    }
  }
  return null;
}

function extractTrustedApplicationFrameLabel(
  event: Extract<EventEnvelope, { event_type: "backend_exception" | "frontend_exception" }>,
  redactedPayload: Record<string, unknown> | null
): string | null {
  const rawEvidence = redactedPayload?.["exception_evidence"];
  if (rawEvidence !== undefined) {
    const parsedEvidence = ExceptionEvidenceV1Schema.safeParse(rawEvidence);
    if (!parsedEvidence.success) {
      return null;
    }
    const evidence = parsedEvidence.data;
    const root = evidence.nodes.find((node) => node.id === evidence.root_id);
    if (
      root === undefined ||
      root.trace_origin === "capture" ||
      root.trace_origin === "unavailable"
    ) {
      return null;
    }
    const frames =
      root.frames.length > 0
        ? root.frames
        : parseNormalizedStackFrames(root.stack ?? "", evidence.runtime).frames;
    for (const candidate of frames) {
      const label = formatCleanApplicationFrame(candidate);
      if (label !== null) {
        return label;
      }
    }
    return null;
  }

  const stack =
    typeof redactedPayload?.["stack"] === "string" ? redactedPayload["stack"] : event.payload.stack;
  if (stack.length === 0 || stack === "unavailable") {
    return null;
  }
  const runtime = event.service.runtime?.trim().toLowerCase() ?? "unknown";
  const parsed = parseNormalizedStackFrames(stack, runtime);
  for (const candidate of parsed.frames) {
    const label = formatCleanApplicationFrame(candidate);
    if (label !== null) {
      return label;
    }
  }
  return null;
}

export function humanizeEventType(eventType: EventEnvelope["event_type"]): string {
  return eventType
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

export function isMachineGeneratedIncidentTitle(
  input: Pick<IncidentTitleInput, "event_type" | "normalized_message">
): boolean {
  return isPlaceholderOrMachineGenerated(input.normalized_message, input.event_type);
}

function fallbackTitle(eventType: EventEnvelope["event_type"]): string {
  switch (eventType) {
    case "backend_exception":
      return "Backend exception";
    case "frontend_exception":
      return "Frontend exception";
    case "request_event":
      return "Request failure";
    case "log_event":
      return "Application log error";
    default:
      return humanizeEventType(eventType);
  }
}

/**
 * Derive an event-aware incident title while full redacted event evidence is available.
 * Returns undefined when the default normalized_message already yields the best title.
 * Never mutates normalized_message or fingerprints.
 */
export function deriveNormalizedIncidentTitle(
  input: NormalizedIncidentTitleInput
): string | undefined {
  if (input.existing_incident_title !== undefined) {
    return input.existing_incident_title;
  }

  const { event } = input;
  if (event.event_type === "request_event") {
    const status = input.http_status;
    if (status === null || !Number.isInteger(status) || status < 400 || status > 599) {
      return undefined;
    }
    const method = input.http_method?.trim().toUpperCase() ?? "";
    const validMethod = SAFE_HTTP_METHOD_PATTERN.test(method) && method !== "UNKNOWN";
    const safeRoute = sanitizeRequestTitleRoute(input.route_template);
    if (validMethod && safeRoute !== null) {
      return boundIncidentTitle(`${method} ${safeRoute} failed (HTTP ${status})`);
    }
    return `Request failure (HTTP ${status})`;
  }

  if (
    event.event_type !== "backend_exception" &&
    event.event_type !== "frontend_exception" &&
    event.event_type !== "log_event"
  ) {
    return undefined;
  }

  const scope = resolveEventScope(event);
  const redacted = isRecord(input.redacted_payload) ? input.redacted_payload : null;
  const cleanedNormalized = stripInlineStackFrames(sanitizeDisplayText(input.normalized_message));

  if (
    event.event_type === "frontend_exception" &&
    scope.is_browser &&
    OPAQUE_SCRIPT_ERROR_TITLES.has(cleanedNormalized.toLowerCase())
  ) {
    const browserEvent = event.payload.browser_event;
    const hasFile =
      typeof browserEvent?.file_name === "string" && browserEvent.file_name.trim().length > 0;
    if (browserEvent === undefined || browserEvent.opaque === true || !hasFile) {
      return "Browser script error";
    }
  }

  if (cleanedNormalized === "{dynamic}") {
    const rawMessage =
      typeof redacted?.["message"] === "string"
        ? stripInlineStackFrames(sanitizeDisplayText(redacted["message"]))
        : "";
    if (HTTP_ERROR_STATUS_PATTERN.test(rawMessage)) {
      return rawMessage;
    }
  }

  const isPlaceholder = isPlaceholderOrMachineGenerated(cleanedNormalized, event.event_type);

  if (event.event_type === "frontend_exception" && isPlaceholder) {
    const rejectionReason = isRecord(redacted?.["rejection_reason"])
      ? redacted["rejection_reason"]
      : null;
    if (rejectionReason !== null) {
      const rejectionClass = extractSafeSpecificErrorClass(
        typeof rejectionReason["name"] === "string" ? rejectionReason["name"] : null
      );
      if (rejectionClass !== null) {
        return boundIncidentTitle(`${scope.rejection_label} (${rejectionClass})`);
      }
      const rawRejectionMessage =
        input.normalized_rejection_message ??
        (typeof rejectionReason["message"] === "string" ? rejectionReason["message"] : "");
      const rejectionMessage =
        rawRejectionMessage.length > 0
          ? stripInlineStackFrames(sanitizeDisplayText(rawRejectionMessage))
          : "";
      if (
        rejectionMessage.length > 0 &&
        !isPlaceholderOrMachineGenerated(rejectionMessage, event.event_type) &&
        !isAmbiguousShortToken(rejectionMessage) &&
        !/https?:\/\//i.test(rejectionMessage)
      ) {
        return boundIncidentTitle(`${scope.rejection_label}: ${rejectionMessage}`);
      }
      return scope.rejection_label;
    }
  }

  const safeErrorClass =
    event.event_type === "backend_exception" || event.event_type === "frontend_exception"
      ? extractSafeSpecificErrorClass(
          typeof redacted?.["name"] === "string" ? redacted["name"] : input.error_type
        )
      : null;

  if (isPlaceholder) {
    if (safeErrorClass !== null) {
      return boundIncidentTitle(`${scope.label} (${safeErrorClass})`);
    }
    if (event.event_type === "backend_exception" || event.event_type === "frontend_exception") {
      const frameLabel = extractTrustedApplicationFrameLabel(event, redacted);
      if (frameLabel !== null) {
        return boundIncidentTitle(`${scope.label} in ${frameLabel}`);
      }
    }
    return scope.label === fallbackTitle(event.event_type) ? undefined : scope.label;
  }

  if (
    (event.event_type === "backend_exception" || event.event_type === "frontend_exception") &&
    isAmbiguousShortToken(cleanedNormalized)
  ) {
    if (safeErrorClass !== null) {
      return boundIncidentTitle(`${scope.label} (${safeErrorClass}: ${cleanedNormalized})`);
    }
    if (scope.verified_runtime) {
      return boundIncidentTitle(`${scope.label} (${cleanedNormalized})`);
    }
  }

  // Restore concrete HTTP status codes (e.g. `HTTP 502`, `status 503`, `code 429`) in display titles
  // when fingerprint scalar normalization collapsed them into `{dynamic}`.
  let displayMessage = cleanedNormalized;
  if (displayMessage.includes("{dynamic}") && typeof redacted?.["message"] === "string") {
    const rawDisplay = stripInlineStackFrames(sanitizeDisplayText(redacted["message"]));
    const httpMatch = /\b(HTTP|status|code)\s+([45]\d{2})\b/i.exec(rawDisplay);
    if (httpMatch !== null) {
      const restored = displayMessage.replace(
        /\b(HTTP|status|code)\s+\{dynamic\}/i,
        `${httpMatch[1]} ${httpMatch[2]}`
      );
      if (restored !== displayMessage) {
        displayMessage = restored;
      }
    }
  }

  // Prefix concrete non-generic exception class when not already present at the start of the title.
  if (
    safeErrorClass !== null &&
    !displayMessage.toLowerCase().startsWith(`${safeErrorClass.toLowerCase()}:`) &&
    !displayMessage.toLowerCase().startsWith(`${safeErrorClass.toLowerCase()} `)
  ) {
    return boundIncidentTitle(`${safeErrorClass}: ${displayMessage}`);
  }

  if (displayMessage !== cleanedNormalized) {
    return boundIncidentTitle(displayMessage);
  }

  return undefined;
}

/** Display titles stay short; normalized messages and fingerprints keep their complete evidence. */
export function deriveIncidentTitle(input: IncidentTitleInput): string {
  const candidate = sanitizeDisplayText(input.incident_title ?? input.normalized_message);
  const summary = stripInlineStackFrames(candidate);
  if (
    summary.length === 0 ||
    (input.incident_title === undefined &&
      isPlaceholderOrMachineGenerated(summary, input.event_type))
  ) {
    return fallbackTitle(input.event_type);
  }

  return boundIncidentTitle(summary);
}
