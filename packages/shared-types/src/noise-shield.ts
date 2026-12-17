import { browserResourceLocation, describeBrowserResource } from "./browser-resource.js";
import { classifyCaptureRuleClientFromUserAgent } from "./capture-rule-evaluation-context.js";
import type { CaptureRuleClientKind } from "./capture-rule-schemas.js";
import {
  matchesImmediateClientErrorPathRule,
  type ImmediateClientErrorPathRule
} from "./capture-policy.js";
import {
  DEFAULT_NOISE_SHIELD,
  type NoiseShieldKey,
  type NoiseShieldOutcome,
  type NoiseShieldSettings
} from "./noise-shield-schemas.js";
import { classifyRequestSecurity } from "./request-security.js";

export * from "./noise-shield-schemas.js";

// ---------------------------------------------------------------------------
// Built-In Noise Shield Evaluation Engine
// ---------------------------------------------------------------------------

export interface NoiseShieldPolicyContext {
  noise_shield?: NoiseShieldSettings | undefined;
  immediate_client_error_statuses?: readonly number[] | undefined;
  immediate_client_error_path_rules?: readonly ImmediateClientErrorPathRule[] | undefined;
}

export interface NoiseShieldEvaluationInput {
  event_type: string;
  payload: Record<string, unknown>;
  policy: NoiseShieldPolicyContext;
}

export interface NoiseShieldEvaluationResult {
  shield_key: NoiseShieldKey;
  outcome: NoiseShieldOutcome;
  reason: string;
  sample_title: string;
  threshold_count?: number;
  threshold_window_seconds?: number;
  threshold_group_by?: "resource";
  threshold_count_mode?: "distinct_sessions";
}

export const SMART_RESOURCE_MEDIA_THRESHOLD_COUNT = 5;
export const SMART_RESOURCE_CRITICAL_THRESHOLD_COUNT = 3;
export const SMART_RESOURCE_THRESHOLD_WINDOW_SECONDS = 900;

const EXTENSION_URL_PREFIXES = [
  "chrome-extension://",
  "moz-extension://",
  "safari-extension://",
  "safari-web-extension://",
  "ms-browser-extension://",
  "webkit-masked-url://",
  "resource://"
] as const;

const INJECTED_WEBVIEW_OR_EXTENSION_PATTERNS: readonly RegExp[] = [
  /window\.__firefox__|__firefox__\./i,
  /window\.__gCrWeb|__gCrWeb\./i,
  /webkit\.messageHandlers/i,
  /instantSearchSDKJSBridgeClearHighlight/i,
  /fb_xd_fragment/i,
  /Can't find variable:\s*_AutofillCallbackHandler/i,
  /\b(?:zaloJSV2|WeixinJSBridge|AlipayJSBridge)\b/i,
  /Error invoking postFrameMessage|Java object is gone/i,
  /\b(?:gc|ff)\.kis\.v2\.scr\.kaspersky-labs\.com\b/i,
  /grammarly-(?:desktop-integration|extension)/i,
  /\b(?:lpcurruser|com\.agilebits|bitwarden)\b/i
];

const WALLET_INJECTOR_PATTERNS: readonly RegExp[] = [
  /Cannot redefine property:\s*(?:ethereum|solana|tronWeb|tronLink)\b/i,
  /Cannot set property\s+(?:ethereum|solana)\s+of\s+#<Window>/i,
  /\bwindow\.ethereum\b/i
];

const TRANSLATE_HOSTS = new Set([
  "translate.googleapis.com",
  "translate.google.com",
  "translate-pa.googleapis.com"
]);

const OPAQUE_SCRIPT_ERROR_MESSAGES = new Set([
  "script error.",
  "script error",
  "javascript error: script error.",
  "javascript error: script error",
  "window error"
]);

const RESIZE_OBSERVER_PATTERN =
  /ResizeObserver loop (?:limit exceeded|completed with undelivered notifications)/i;

const ABORT_ERROR_MESSAGE_PATTERN =
  /signal is aborted without reason|the user aborted a request|the operation was aborted|fetch is aborted|aborted a request/i;

const LOW_PRIORITY_LINK_RELS = new Set([
  "preload",
  "prefetch",
  "modulepreload",
  "dns-prefetch",
  "preconnect",
  "icon",
  "shortcut",
  "apple-touch-icon",
  "mask-icon",
  "manifest"
]);

const FONT_OR_ICON_PATH_PATTERN = /\.(?:woff2?|ttf|otf|eot|ico)$/i;

const MEDIA_TAG_NAMES = new Set(["img", "video", "audio", "source", "object", "embed", "input"]);

const MEDIA_PATH_PATTERN = /\.(?:png|jpe?g|webp|avif|gif|svg|bmp|mp4|webm|ogg|mp3|wav|m4a)$/i;

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function readHeaderValue(
  headers: Record<string, unknown> | undefined,
  headerName: string
): string | undefined {
  if (headers === undefined) return undefined;
  const target = headerName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return readString(value);
    }
  }
  return undefined;
}

function readEventClientSignals(
  eventType: string,
  payload: Record<string, unknown>
): { userAgent: string | undefined; automated: boolean } {
  const device = readRecord(payload["device"]);
  const deviceUa = readString(device?.["user_agent"]);
  const automated = device?.["automated"] === true;
  if (deviceUa !== undefined) {
    return { userAgent: deviceUa, automated };
  }

  if (eventType === "request_event") {
    return {
      userAgent: readHeaderValue(readRecord(payload["headers"]), "user-agent"),
      automated
    };
  }

  if (eventType === "backend_exception") {
    const request = readRecord(payload["request"]);
    return {
      userAgent: readHeaderValue(readRecord(request?.["headers"]), "user-agent"),
      automated
    };
  }

  return { userAgent: undefined, automated };
}

function truncateSampleTitle(value: string): string {
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (cleaned.length <= 140) return cleaned;
  return `${cleaned.slice(0, 137)}...`;
}

function buildSampleTitle(eventType: string, payload: Record<string, unknown>): string {
  if (eventType === "request_event") {
    const method = readString(payload["method"])?.toUpperCase() ?? "REQUEST";
    const status = typeof payload["response_status"] === "number" ? payload["response_status"] : "";
    const rawPath = readString(payload["route_template"]) ?? readString(payload["path"]) ?? "/";
    const path = rawPath.split(/[?#]/, 1)[0] || "/";
    return truncateSampleTitle(`${method} ${path} (${status})`);
  }

  if (eventType === "frontend_exception") {
    const resource = describeBrowserResource(payload["browser_event"]);
    if (resource !== null) {
      return truncateSampleTitle(resource.title);
    }
    const name = readString(payload["name"]);
    const message = readString(payload["message"]);
    if (name !== undefined && message !== undefined) {
      return truncateSampleTitle(`${name}: ${message}`);
    }
    return truncateSampleTitle(message ?? name ?? "Frontend exception");
  }

  return truncateSampleTitle(readString(payload["message"]) ?? eventType);
}

function startsWithExtensionScheme(value: string | undefined): boolean {
  if (value === undefined) return false;
  const lower = value.toLowerCase();
  return EXTENSION_URL_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

function extractFirstStackUrl(stack: string | undefined): string | undefined {
  if (stack === undefined) return undefined;
  const match = stack.match(
    /(?:chrome-extension|moz-extension|safari-extension|safari-web-extension|ms-browser-extension|webkit-masked-url|resource|https?):\/\/[^\s)]+/i
  );
  return match?.[0];
}

function hasAppBundleStackFrame(stack: string | undefined, pageUrl: string | undefined): boolean {
  if (stack === undefined || stack.trim().length === 0) return false;
  const lines = stack
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const normalizedPageOriginPath = (() => {
    if (pageUrl === undefined) return null;
    try {
      const parsed = new URL(pageUrl);
      return `${parsed.origin}${parsed.pathname}`;
    } catch {
      return null;
    }
  })();

  for (const line of lines) {
    if (EXTENSION_URL_PREFIXES.some((prefix) => line.toLowerCase().includes(prefix))) {
      continue;
    }
    const urlMatch = line.match(/https?:\/\/[^\s)]+/i);
    if (urlMatch === null) continue;
    const rawFrameUrl = urlMatch[0].replace(/:\d+(?::\d+)?$/, "");
    // Ignore bare line-1 HTML page frames produced by pre-bundle extension injectors.
    if (
      normalizedPageOriginPath !== null &&
      rawFrameUrl === normalizedPageOriginPath &&
      /:1(?::\d+)?\b/.test(urlMatch[0])
    ) {
      continue;
    }
    if (
      /\.(?:m?js|cjs|tsx?|jsx)\b/i.test(rawFrameUrl) ||
      rawFrameUrl !== normalizedPageOriginPath
    ) {
      return true;
    }
  }
  return false;
}

function isBrowserSdkFallbackFrame(line: string): boolean {
  const lower = line.toLowerCase();
  return (
    lower.includes("onerror") &&
    (lower.includes("debugbundle-browser-sdk") ||
      lower.includes("debugbundle-browser.js") ||
      lower.includes("wp-content/plugins/debugbundle/"))
  );
}

function hasUsefulStackFrames(stack: string | undefined): boolean {
  if (stack === undefined) return false;
  const lines = stack
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !isBrowserSdkFallbackFrame(line));
  return lines.some((line) => /(?:\bhttps?:\/\/|^\s*at\s+\S+|@[^\s]+:\d+)/i.test(line));
}

function isGoogleTranslateInjectedResource(sourceUrl: string | undefined): boolean {
  if (sourceUrl === undefined) return false;
  try {
    const parsed = new URL(sourceUrl);
    const host = parsed.hostname.toLowerCase();
    if (TRANSLATE_HOSTS.has(host)) {
      return true;
    }
    if (host.endsWith(".gstatic.com") || host === "gstatic.com") {
      return (
        parsed.pathname.startsWith("/images/branding/") ||
        parsed.pathname.startsWith("/_/translate_http/") ||
        parsed.pathname.startsWith("/translate_static/")
      );
    }
  } catch {
    return false;
  }
  return false;
}

export function isLegacyUnsupportedBrowserUserAgent(userAgent: string | undefined): boolean {
  if (userAgent === undefined || userAgent.length === 0) {
    return false;
  }

  // Internet Explorer (any version)
  if (/\bMSIE\s+\d+|\bTrident\/\d+/i.test(userAgent)) {
    return true;
  }

  // Legacy EdgeHTML (distinct from Chromium Edg/)
  const legacyEdge = userAgent.match(/\bEdge\/(\d+)/i);
  if (legacyEdge !== null) {
    const major = Number.parseInt(legacyEdge[1]!, 10);
    if (major > 0 && major < 80) return true;
  }

  // Ancient Chrome / Chromium
  const chrome = userAgent.match(/\b(?:Chrome|Chromium|CriOS)\/(\d+)/i);
  if (chrome !== null) {
    const major = Number.parseInt(chrome[1]!, 10);
    if (major > 0 && major < 80) return true;
  }

  // Ancient Firefox
  const firefox = userAgent.match(/\b(?:Firefox|FxiOS)\/(\d+)/i);
  if (firefox !== null) {
    const major = Number.parseInt(firefox[1]!, 10);
    if (major > 0 && major < 78) return true;
  }

  // Ancient Safari (excluding Chrome/Firefox/Edge UAs that include Safari token)
  const isSafari =
    /\bSafari\/\d+/i.test(userAgent) &&
    !/\b(?:Chrome|Chromium|CriOS|FxiOS|Edg|EdgA|EdgiOS|OPR|Opera)\//i.test(userAgent);
  if (isSafari) {
    const version = userAgent.match(/\bVersion\/(\d+)/i);
    if (version !== null) {
      const major = Number.parseInt(version[1]!, 10);
      if (major > 0 && major < 13) return true;
    }
    const ios = userAgent.match(/\bCPU (?:iPhone )?OS (\d+)_/i);
    if (ios !== null) {
      const major = Number.parseInt(ios[1]!, 10);
      if (major > 0 && major < 13) return true;
    }
  }

  return false;
}

function hasConfirmedResourceHttpFailure(
  payload: Record<string, unknown>,
  resourcePath: string | null,
  resourceHost: string | null
): boolean {
  const observations = readRecord(payload["resource_observations"]);
  const entries = Array.isArray(observations?.["entries"]) ? observations["entries"] : [];
  if (entries.length === 0 || resourcePath === null) {
    return false;
  }

  for (const rawEntry of entries) {
    const entry = readRecord(rawEntry);
    if (entry === undefined) continue;
    const status = typeof entry["status"] === "number" ? entry["status"] : null;
    if (status === null || status < 400) continue;
    const url = readString(entry["url"]);
    if (url === undefined) continue;
    if (url === resourcePath || url.endsWith(resourcePath)) {
      if (
        resourceHost === null ||
        !url.includes("://") ||
        url.toLowerCase().includes(resourceHost)
      ) {
        return true;
      }
    }
  }
  return false;
}

function evaluateBrowserExtensionShield(
  payload: Record<string, unknown>,
  sampleTitle: string
): NoiseShieldEvaluationResult | null {
  const browserEvent = readRecord(payload["browser_event"]);
  const target = readRecord(browserEvent?.["target"]);
  const page = readRecord(browserEvent?.["page"]);
  const fileName = readString(browserEvent?.["file_name"]);
  const targetSourceUrl = readString(target?.["source_url"]);
  const pageUrl = readString(page?.["url"]);
  const message = readString(payload["message"]) ?? "";
  const stack = readString(payload["stack"]);

  // 1. Extension URL schemes in source/file/top frame
  const topStackUrl = extractFirstStackUrl(stack);
  if (
    startsWithExtensionScheme(fileName) ||
    startsWithExtensionScheme(targetSourceUrl) ||
    startsWithExtensionScheme(topStackUrl)
  ) {
    return {
      shield_key: "filter_browser_extensions",
      outcome: "dropped",
      reason: "Browser extension frame or script scheme detected.",
      sample_title: sampleTitle
    };
  }

  // 2. Google Translate / browser translator injected resources
  if (
    browserEvent?.["kind"] === "resource_error" &&
    (isGoogleTranslateInjectedResource(targetSourceUrl) ||
      isGoogleTranslateInjectedResource(fileName))
  ) {
    return {
      shield_key: "filter_browser_extensions",
      outcome: "dropped",
      reason: "Browser translation injected DOM resource error.",
      sample_title: sampleTitle
    };
  }

  // 3. Injected WebView or extension runtime signatures
  const combinedText = stack === undefined ? message : `${message}\n${stack}`;
  if (INJECTED_WEBVIEW_OR_EXTENSION_PATTERNS.some((pattern) => pattern.test(combinedText))) {
    return {
      shield_key: "filter_browser_extensions",
      outcome: "dropped",
      reason: "Injected browser extension or WebView global error detected.",
      sample_title: sampleTitle
    };
  }

  // 4. Wallet injector collisions (only when no application bundle stack frame exists)
  if (
    WALLET_INJECTOR_PATTERNS.some((pattern) => pattern.test(message)) &&
    !hasAppBundleStackFrame(stack, pageUrl)
  ) {
    return {
      shield_key: "filter_browser_extensions",
      outcome: "dropped",
      reason: "Wallet browser extension property collision with no application stack frame.",
      sample_title: sampleTitle
    };
  }

  return null;
}

function evaluateOpaqueScriptErrorShield(
  payload: Record<string, unknown>,
  sampleTitle: string
): NoiseShieldEvaluationResult | null {
  const browserEvent = readRecord(payload["browser_event"]);
  if (browserEvent?.["kind"] !== "window_error" || browserEvent["opaque"] !== true) {
    return null;
  }

  const normalizedMessage = (readString(payload["message"]) ?? "").toLowerCase();
  const stack = readString(payload["stack"]);
  if (OPAQUE_SCRIPT_ERROR_MESSAGES.has(normalizedMessage) && !hasUsefulStackFrames(stack)) {
    return {
      shield_key: "filter_opaque_script_errors",
      outcome: "dropped",
      reason: "Cross-origin opaque Script error / Window error without stack frames.",
      sample_title: sampleTitle
    };
  }

  return null;
}

function evaluateBrowserQuirksAndLegacyShield(
  payload: Record<string, unknown>,
  userAgent: string | undefined,
  sampleTitle: string
): NoiseShieldEvaluationResult | null {
  if (isLegacyUnsupportedBrowserUserAgent(userAgent)) {
    return {
      shield_key: "filter_browser_quirks_and_legacy",
      outcome: "dropped",
      reason: "Confirmed unsupported legacy browser version.",
      sample_title: sampleTitle
    };
  }

  const name = readString(payload["name"]) ?? "";
  const message = readString(payload["message"]) ?? "";

  if (RESIZE_OBSERVER_PATTERN.test(message)) {
    return {
      shield_key: "filter_browser_quirks_and_legacy",
      outcome: "demoted",
      reason: "Benign browser ResizeObserver loop notification demoted to context.",
      sample_title: sampleTitle
    };
  }

  if (name === "AbortError" || ABORT_ERROR_MESSAGE_PATTERN.test(message)) {
    return {
      shield_key: "filter_browser_quirks_and_legacy",
      outcome: "demoted",
      reason: "Navigation or user-aborted request AbortError demoted to context.",
      sample_title: sampleTitle
    };
  }

  return null;
}

function evaluateSmartResourceShield(
  payload: Record<string, unknown>,
  sampleTitle: string
): NoiseShieldEvaluationResult | null {
  const browserEvent = readRecord(payload["browser_event"]);
  if (browserEvent?.["kind"] !== "resource_error") {
    return null;
  }

  const page = readRecord(browserEvent["page"]);
  const target = readRecord(browserEvent["target"]);
  const attributes = readRecord(target?.["attributes"]);
  const visibilityState = readString(page?.["visibility_state"]);

  // 1. Background/hidden/prerender/unloaded resource errors are browser-cancelled loads.
  if (
    visibilityState === "hidden" ||
    visibilityState === "prerender" ||
    visibilityState === "unloaded"
  ) {
    return {
      shield_key: "smart_resource_filtering",
      outcome: "dropped",
      reason: `Browser resource load interrupted while page was ${visibilityState}.`,
      sample_title: sampleTitle
    };
  }

  const resourceSource =
    readString(target?.["source_url"]) ?? readString(browserEvent["file_name"]);
  const location = browserResourceLocation(resourceSource, page?.["url"]);
  const described = describeBrowserResource(browserEvent);
  const firstParty = location?.first_party ?? described?.first_party ?? null;
  const resourcePath = location?.path ?? described?.path ?? null;
  const resourceHost = location?.host ?? described?.host ?? null;

  // 2. If passive PerformanceResourceTiming confirms HTTP >= 400 on a first-party asset, alert immediately.
  if (firstParty === true && hasConfirmedResourceHttpFailure(payload, resourcePath, resourceHost)) {
    return null;
  }

  // 3. Third-party scripts, pixels, and embeds are routinely blocked by ad-blockers/privacy tools.
  if (firstParty === false || (firstParty === null && described?.optional_candidate === true)) {
    return {
      shield_key: "smart_resource_filtering",
      outcome: "demoted",
      reason: "Third-party browser resource load failure retained as context.",
      sample_title: sampleTitle
    };
  }

  // 4. Speculative preloads, fonts, icons, and manifests rarely break core user workflows.
  const relTokens = (readString(attributes?.["rel"]) ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);
  if (
    relTokens.some((token) => LOW_PRIORITY_LINK_RELS.has(token)) ||
    (resourcePath !== null && FONT_OR_ICON_PATH_PATTERN.test(resourcePath))
  ) {
    return {
      shield_key: "smart_resource_filtering",
      outcome: "demoted",
      reason: "First-party preload, font, icon, or manifest resource failure retained as context.",
      sample_title: sampleTitle
    };
  }

  // 5. First-party media requires repeated distinct-session failures before opening an incident.
  const tagName = (readString(target?.["tag_name"]) ?? "").toLowerCase();
  const isMedia =
    MEDIA_TAG_NAMES.has(tagName) ||
    (resourcePath !== null && MEDIA_PATH_PATTERN.test(resourcePath));
  if (isMedia) {
    return {
      shield_key: "smart_resource_filtering",
      outcome: "thresholded",
      reason: "First-party media failure gated by distinct-session threshold.",
      sample_title: sampleTitle,
      threshold_count: SMART_RESOURCE_MEDIA_THRESHOLD_COUNT,
      threshold_window_seconds: SMART_RESOURCE_THRESHOLD_WINDOW_SECONDS,
      threshold_group_by: "resource",
      threshold_count_mode: "distinct_sessions"
    };
  }

  // 6. First-party critical code/styles require 3 distinct sessions within 15 minutes.
  return {
    shield_key: "smart_resource_filtering",
    outcome: "thresholded",
    reason: "First-party critical asset failure gated by distinct-session threshold.",
    sample_title: sampleTitle,
    threshold_count: SMART_RESOURCE_CRITICAL_THRESHOLD_COUNT,
    threshold_window_seconds: SMART_RESOURCE_THRESHOLD_WINDOW_SECONDS,
    threshold_group_by: "resource",
    threshold_count_mode: "distinct_sessions"
  };
}

/**
 * Evaluate built-in Noise Shield rules against an incoming event.
 *
 * Caller contract: explicit `allow` capture rules MUST be evaluated before
 * invoking `evaluateNoiseShield` so users can always carve out specific signals.
 * Backend exceptions and 5xx server request failures are NEVER filtered.
 */
export function evaluateNoiseShield(
  input: NoiseShieldEvaluationInput
): NoiseShieldEvaluationResult | null {
  const settings = input.policy.noise_shield ?? DEFAULT_NOISE_SHIELD;
  const { event_type: eventType, payload } = input;

  // Never suppress server-side exceptions or operational/deploy metadata.
  if (
    eventType === "backend_exception" ||
    eventType === "log_event" ||
    eventType === "deploy_metadata" ||
    eventType === "error_suppressed" ||
    eventType === "probe_event"
  ) {
    return null;
  }

  const sampleTitle = buildSampleTitle(eventType, payload);
  const { userAgent, automated } = readEventClientSignals(eventType, payload);
  const clientInfo: { client_kind: CaptureRuleClientKind; bot_family?: string } = automated
    ? { client_kind: "bot", bot_family: "AutomatedBrowser" }
    : classifyCaptureRuleClientFromUserAgent(userAgent);

  // 1. Bots, crawlers, and headless automation
  if (settings.filter_bots_and_crawlers && clientInfo.client_kind === "bot") {
    if (
      eventType === "frontend_exception" ||
      eventType === "frontend_breadcrumb" ||
      eventType === "diagnostic_context"
    ) {
      return {
        shield_key: "filter_bots_and_crawlers",
        outcome: "dropped",
        reason: `Automated crawler or bot browser event (${clientInfo.bot_family ?? "Bot"}).`,
        sample_title: sampleTitle
      };
    }

    if (eventType === "request_event") {
      const status =
        typeof payload["response_status"] === "number" ? payload["response_status"] : null;
      if (status !== null && status >= 400 && status < 500) {
        const method = readString(payload["method"]) ?? "";
        const path = readString(payload["path"]) ?? "";
        // Keep security-relevant 401/403/429/probe-404 events as context so Project -> Security
        // retains full visibility into bot probing and rate-limit bursts without opening incidents.
        if (classifyRequestSecurity(method, path, status) !== null) {
          return {
            shield_key: "filter_bots_and_crawlers",
            outcome: "demoted",
            reason: `Bot HTTP ${status} retained as security context without opening an incident.`,
            sample_title: sampleTitle
          };
        }

        return {
          shield_key: "filter_bots_and_crawlers",
          outcome: "dropped",
          reason: `Bot HTTP ${status} client error filtered (${clientInfo.bot_family ?? "Bot"}).`,
          sample_title: sampleTitle
        };
      }
    }
  }

  // 2. HTTP 429 rate-limit demotion (preserves Project -> Security visibility)
  if (settings.demote_rate_limit_429 && eventType === "request_event") {
    const status =
      typeof payload["response_status"] === "number" ? payload["response_status"] : null;
    if (status === 429) {
      const explicitlyPromoted =
        input.policy.immediate_client_error_statuses?.includes(429) === true ||
        matchesImmediateClientErrorPathRule({
          responseStatus: 429,
          requestPath: payload["path"],
          httpMethod: payload["method"],
          ...(input.policy.immediate_client_error_path_rules === undefined
            ? {}
            : { immediateClientErrorPathRules: input.policy.immediate_client_error_path_rules })
        });
      if (!explicitlyPromoted) {
        return {
          shield_key: "demote_rate_limit_429",
          outcome: "demoted",
          reason:
            "HTTP 429 rate-limit response demoted to context (still tracked in Project Security).",
          sample_title: sampleTitle
        };
      }
    }
  }

  // Remaining shields apply exclusively to frontend_exception events.
  if (eventType !== "frontend_exception") {
    return null;
  }

  // 3. Browser extensions, WebViews, wallet injectors, and Google Translate DOM
  if (settings.filter_browser_extensions) {
    const extensionResult = evaluateBrowserExtensionShield(payload, sampleTitle);
    if (extensionResult !== null) {
      return extensionResult;
    }
  }

  // 4. Cross-origin opaque Script error / Window error
  if (settings.filter_opaque_script_errors) {
    const opaqueResult = evaluateOpaqueScriptErrorShield(payload, sampleTitle);
    if (opaqueResult !== null) {
      return opaqueResult;
    }
  }

  // 5. Legacy browsers and benign browser runtime quirks
  if (settings.filter_browser_quirks_and_legacy) {
    const quirkResult = evaluateBrowserQuirksAndLegacyShield(payload, userAgent, sampleTitle);
    if (quirkResult !== null) {
      return quirkResult;
    }
  }

  // 6. Smart browser resource filtering & distinct-session thresholding
  if (settings.smart_resource_filtering) {
    const resourceResult = evaluateSmartResourceShield(payload, sampleTitle);
    if (resourceResult !== null) {
      return resourceResult;
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Smart Incident Email Noise Hint Predicate
// ---------------------------------------------------------------------------

export interface IncidentEmailNoiseHintInput {
  mode: "immediate" | "short_batch" | "daily_digest";
  recent_delivered_email_count_24h?: number;
  incident_count: number;
  severities: readonly string[];
  titles?: readonly string[];
  is_security_or_availability?: boolean;
}

const NOISE_PRONE_TITLE_PATTERN =
  /(?:failed to load|browser resource|script error|window error|resizeobserver|aborterror|http 429)/i;

export function shouldShowIncidentEmailNoiseHint(input: IncidentEmailNoiseHintInput): boolean {
  if (input.is_security_or_availability === true) {
    return false;
  }

  const severities = input.severities.map((value) => value.toLowerCase());
  const titles = input.titles ?? [];
  const hasLowSeverity = severities.some((severity) => severity === "low");
  const hasNoiseProneMedium = titles.some((title, index) => {
    const severity = severities[index] ?? severities[0] ?? "medium";
    return (severity === "low" || severity === "medium") && NOISE_PRONE_TITLE_PATTERN.test(title);
  });
  const hasNoiseProneIncident = hasLowSeverity || hasNoiseProneMedium;

  if (input.mode === "daily_digest") {
    return input.incident_count >= 5 || hasNoiseProneIncident;
  }

  return (
    (input.recent_delivered_email_count_24h ?? 0) >= 3 ||
    input.incident_count >= 3 ||
    hasNoiseProneIncident
  );
}
