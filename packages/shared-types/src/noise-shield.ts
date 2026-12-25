import { browserResourceLocation, describeBrowserResource } from "./browser-resource.js";
import { classifyCaptureRuleClientFromUserAgent } from "./capture-rule-evaluation-context.js";
import type { CaptureRuleClientKind } from "./capture-rule-schemas.js";
import {
  matchesImmediateClientErrorPathRule,
  type ImmediateClientErrorPathRule
} from "./capture-policy.js";
import {
  ABORT_ERROR_MESSAGE_PATTERN,
  BENIGN_BROWSER_QUIRK_MESSAGE_PATTERN,
  FONT_OR_ICON_PATH_PATTERN,
  IN_APP_WEBVIEW_UA_PATTERN,
  INJECTED_WEBVIEW_OR_EXTENSION_PATTERNS,
  LOW_PRIORITY_LINK_RELS,
  MEDIA_PATH_PATTERN,
  MEDIA_TAG_NAMES,
  OPAQUE_SCRIPT_ERROR_MESSAGES,
  RESIZE_OBSERVER_PATTERN,
  SAFARI_PRIVATE_QUOTA_PATTERN,
  STALE_CHUNK_LOAD_PATTERN,
  TRANSIENT_BROWSER_NETWORK_MESSAGE_PATTERN,
  WALLET_INJECTOR_PATTERNS,
  buildNoiseShieldSampleTitle,
  extractFirstStackUrl,
  hasAppBundleStackFrame,
  hasConfirmedFirstParty5xxBreadcrumb,
  hasConfirmedResourceHttpFailure,
  hasUsefulStackFrames,
  isGoogleTranslateInjectedResource,
  isLegacyUnsupportedBrowserUserAgent,
  isSameSiteSiblingAssetHost,
  readEventClientSignals,
  readRecord,
  readString,
  startsWithExtensionScheme
} from "./noise-shield-matchers.js";
import {
  DEFAULT_NOISE_SHIELD,
  type ClientNoiseShieldSettings,
  type NoiseShieldKey,
  type NoiseShieldOutcome,
  type NoiseShieldSettings
} from "./noise-shield-schemas.js";
import { isLowValueExternalProbeRequestFailure404 } from "./request-failure-noise.js";
import { classifyRequestSecurity } from "./request-security.js";

export * from "./noise-shield-schemas.js";
export { isLegacyUnsupportedBrowserUserAgent } from "./noise-shield-matchers.js";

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
  threshold_group_by?: "resource" | "fingerprint";
  threshold_count_mode?: "distinct_sessions";
}

export const SMART_RESOURCE_MEDIA_THRESHOLD_COUNT = 5;
export const SMART_RESOURCE_CRITICAL_THRESHOLD_COUNT = 3;
export const SMART_RESOURCE_THRESHOLD_WINDOW_SECONDS = 900;
export const TRANSIENT_NETWORK_CHUNK_THRESHOLD_COUNT = 3;
export const TRANSIENT_NETWORK_CHUNK_THRESHOLD_WINDOW_SECONDS = 900;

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

  // 4. Wallet injector collisions or in-app WebView injected errors without application stack frames
  const device = readRecord(payload["device"]);
  const userAgent = readString(device?.["user_agent"]);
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

  if (
    userAgent !== undefined &&
    IN_APP_WEBVIEW_UA_PATTERN.test(userAgent) &&
    !hasAppBundleStackFrame(stack, pageUrl) &&
    browserEvent?.["kind"] === "window_error"
  ) {
    return {
      shield_key: "filter_browser_extensions",
      outcome: "dropped",
      reason: "In-app WebView error with no application stack frame.",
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
  const browserEvent = readRecord(payload["browser_event"]);
  const page = readRecord(browserEvent?.["page"]);
  const visibilityState = readString(page?.["visibility_state"]);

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
      outcome: visibilityState === "unloaded" ? "dropped" : "demoted",
      reason:
        visibilityState === "unloaded"
          ? "Page-unload AbortError dropped."
          : "Navigation or user-aborted request AbortError demoted to context.",
      sample_title: sampleTitle
    };
  }

  if (
    (visibilityState === "unloaded" || visibilityState === "hidden") &&
    TRANSIENT_BROWSER_NETWORK_MESSAGE_PATTERN.test(message)
  ) {
    return {
      shield_key: "filter_browser_quirks_and_legacy",
      outcome: "dropped",
      reason: `Transient browser network error during ${visibilityState} page transition dropped.`,
      sample_title: sampleTitle
    };
  }

  if (
    name === "NotAllowedError" ||
    BENIGN_BROWSER_QUIRK_MESSAGE_PATTERN.test(message) ||
    (name === "QuotaExceededError" && SAFARI_PRIVATE_QUOTA_PATTERN.test(`${name}: ${message}`))
  ) {
    return {
      shield_key: "filter_browser_quirks_and_legacy",
      outcome: "demoted",
      reason: "Benign browser platform restriction/quirk demoted to context.",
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
  const exactFirstParty = location?.first_party ?? described?.first_party ?? null;
  const resourcePath = location?.path ?? described?.path ?? null;
  const resourceHost = location?.host ?? described?.host ?? null;
  const sameSiteCdnAsset =
    exactFirstParty === false &&
    described?.provider === null &&
    isSameSiteSiblingAssetHost(resourceHost, page?.["url"]);
  const firstParty = sameSiteCdnAsset ? true : exactFirstParty;

  // 2. If passive PerformanceResourceTiming confirms HTTP >= 400 on a first-party (or same-site CDN) asset, alert immediately.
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

function evaluateTransientNetworkAndChunkShield(
  payload: Record<string, unknown>,
  sampleTitle: string
): NoiseShieldEvaluationResult | null {
  const browserEvent = readRecord(payload["browser_event"]);
  if (browserEvent?.["kind"] === "resource_error") {
    return null;
  }

  const name = readString(payload["name"]) ?? "";
  const message = readString(payload["message"]) ?? "";
  const combined = name.length > 0 && !message.startsWith(name) ? `${name}: ${message}` : message;
  const isStaleChunk =
    browserEvent?.["failure_hint"] === "stale_deploy_chunk" || STALE_CHUNK_LOAD_PATTERN.test(combined);
  const isTransientNetwork =
    !isStaleChunk &&
    (TRANSIENT_BROWSER_NETWORK_MESSAGE_PATTERN.test(message) ||
      TRANSIENT_BROWSER_NETWORK_MESSAGE_PATTERN.test(combined));

  if (!isStaleChunk && !isTransientNetwork) {
    return null;
  }

  const page = readRecord(browserEvent?.["page"]);
  // Bypass immediately if evidence confirms a first-party HTTP 5xx or asset HTTP >= 400 failure.
  if (
    hasConfirmedFirstParty5xxBreadcrumb(payload, page?.["url"]) ||
    hasConfirmedResourceHttpFailure(payload, null, null)
  ) {
    return null;
  }

  return {
    shield_key: "threshold_transient_network_and_chunks",
    outcome: "thresholded",
    reason: isStaleChunk
      ? "Stale deploy chunk load error gated by distinct-session threshold."
      : "Transient single-visitor browser network error gated by distinct-session threshold.",
    sample_title: sampleTitle,
    threshold_count: TRANSIENT_NETWORK_CHUNK_THRESHOLD_COUNT,
    threshold_window_seconds: TRANSIENT_NETWORK_CHUNK_THRESHOLD_WINDOW_SECONDS,
    threshold_group_by: "fingerprint",
    threshold_count_mode: "distinct_sessions"
  };
}

export function deriveClientNoiseShieldSettings(input: {
  noise_shield: NoiseShieldSettings;
  has_browser_allow_rules?: boolean;
}): ClientNoiseShieldSettings {
  if (input.has_browser_allow_rules === true) {
    return {
      filter_bots_and_crawlers: false,
      filter_browser_extensions: false,
      filter_opaque_script_errors: false,
      filter_browser_quirks_and_legacy: false,
      drop_hidden_resources: false
    };
  }
  return {
    filter_bots_and_crawlers: input.noise_shield.filter_bots_and_crawlers,
    filter_browser_extensions: input.noise_shield.filter_browser_extensions,
    filter_opaque_script_errors: input.noise_shield.filter_opaque_script_errors,
    filter_browser_quirks_and_legacy: input.noise_shield.filter_browser_quirks_and_legacy,
    drop_hidden_resources: input.noise_shield.smart_resource_filtering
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

  const sampleTitle = buildNoiseShieldSampleTitle(eventType, payload);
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

  // 1b. Spoofed-UA external vulnerability probes (e.g. GET /.env, /wp-login.php -> 404)
  if (settings.filter_bots_and_crawlers && eventType === "request_event") {
    const status =
      typeof payload["response_status"] === "number" ? payload["response_status"] : null;
    if (status === 404) {
      const method = readString(payload["method"]) ?? "";
      const path = readString(payload["path"]) ?? "/";
      const routeTemplate = readString(payload["route_template"]) ?? path;
      if (
        isLowValueExternalProbeRequestFailure404({
          httpMethod: method,
          requestPath: path,
          routeTemplate,
          responseStatus: status,
          headers: readRecord(payload["headers"]) ?? null
        })
      ) {
        if (classifyRequestSecurity(method, path, status) !== null) {
          return {
            shield_key: "filter_bots_and_crawlers",
            outcome: "demoted",
            reason: "External scanner probe HTTP 404 retained as security context.",
            sample_title: sampleTitle
          };
        }
        return {
          shield_key: "filter_bots_and_crawlers",
          outcome: "dropped",
          reason: "External scanner probe HTTP 404 filtered.",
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

  // 7. Transient single-visitor browser network & stale-deploy chunk dampening
  if (settings.threshold_transient_network_and_chunks) {
    const transientResult = evaluateTransientNetworkAndChunkShield(payload, sampleTitle);
    if (transientResult !== null) {
      return transientResult;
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
  /(?:failed to load|browser resource|script error|window error|resizeobserver|aborterror|http 429|failed to fetch|load failed|chunkloaderror)/i;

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
