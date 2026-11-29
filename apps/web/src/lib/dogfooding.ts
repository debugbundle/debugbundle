import { REFERRAL_PAYOUT_REDACT_FIELDS } from "../../../../packages/referrals/src/payout-privacy.js";
import {
  createDebugBundleBrowserSdk,
  type DebugBundleBrowserInitConfig,
  type DebugBundleBrowserSdk
} from "@debugbundle/sdk-browser";
import {
  initializeWebFlows,
  observeWebFlowAuthentication,
  setWebFlowCaptureAllowed,
  type WebFlowEnv
} from "./dogfooding-flows.js";

export interface WebDogfoodingEnv extends WebFlowEnv {
  DEV?: boolean;
  MODE?: string;
  VITE_API_URL?: string;
  VITE_DEBUGBUNDLE_DOGFOOD_ENABLED?: string;
  VITE_DEBUGBUNDLE_DOGFOOD_PROJECT_TOKEN?: string;
  VITE_DEBUGBUNDLE_DOGFOOD_ENDPOINT?: string;
  VITE_DEBUGBUNDLE_DOGFOOD_SERVICE?: string;
  VITE_DEBUGBUNDLE_DOGFOOD_ENVIRONMENT?: string;
  VITE_DEBUGBUNDLE_DOGFOOD_EXPOSE_TRIGGERS?: string;
  VITE_DEBUGBUNDLE_DOGFOOD_CAPTURE_CONSOLE?: string;
  VITE_DEBUGBUNDLE_DOGFOOD_ANALYTICS_ENABLED?: string;
  VITE_DEBUGBUNDLE_DOGFOOD_ANALYTICS_AUTO_START?: string;
}

export interface WebDogfoodingConfig {
  enabled: true;
  projectToken: string | null;
  endpoint: string;
  environment: string;
  service: string;
  exposeTriggers: boolean;
  captureConsole: boolean;
}

export interface DogfoodingWindowTarget {
  setTimeout(handler: () => void, timeout?: number): unknown;
  __DEBUGBUNDLE_DOGFOOD__?: {
    triggerFrontendException(message?: string): void;
  };
}

type WebDogfoodingSdk = Pick<DebugBundleBrowserSdk, "init"> &
  Partial<Pick<DebugBundleBrowserSdk, "captureException" | "flush">> & {
    analytics?: Pick<DebugBundleBrowserSdk["analytics"], "setConsent">;
  };
type WebDogfoodingAnalyticsSdk<Method extends keyof DebugBundleBrowserSdk["analytics"]> = {
  analytics: Pick<DebugBundleBrowserSdk["analytics"], Method>;
};

const browserDogfoodingSdk = createDebugBundleBrowserSdk();
const analyticsConsentKey = "debugbundle.app.analytics_consent";
let consentDeniedThisPage = false;
let automaticAnalytics = false;

export function readWebDogfoodingAnalyticsConsent(): boolean {
  try {
    const preference = window.localStorage.getItem(analyticsConsentKey);
    return (
      !consentDeniedThisPage &&
      (preference === "true" || (preference === null && automaticAnalytics))
    );
  } catch {
    return false;
  }
}

export function observeWebAnalyticsConsentWithdrawal(): () => void {
  const onStorage = (event: StorageEvent): void => {
    if ((event.key === analyticsConsentKey || event.key === null) && event.newValue !== "true") {
      setWebDogfoodingAnalyticsConsent(false);
    }
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

export function setWebDogfoodingAnalyticsConsent(granted: boolean): boolean {
  let effective = false;
  try {
    if (granted) {
      window.localStorage.setItem(analyticsConsentKey, "true");
      effective = window.localStorage.getItem(analyticsConsentKey) === "true";
    } else window.localStorage.setItem(analyticsConsentKey, "false");
  } catch {
    /* A blocked preference store cannot silently grant consent later. */
  }
  browserDogfoodingSdk.analytics.setConsent(effective);
  setWebFlowCaptureAllowed(effective);
  consentDeniedThisPage = !effective;
  if (effective) trackWebDogfoodingPageView(window.location.pathname);
  return effective;
}
const UUID_ROUTE_SEGMENT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseBooleanFlag(value: string | undefined, variableName: string): boolean | null {
  if (value === undefined) {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === "true") {
    return true;
  }
  if (normalized === "false") {
    return false;
  }

  throw new Error(`web_dogfooding_invalid_boolean: ${variableName}`);
}

function normalizeText(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed.length === 0 ? null : trimmed;
}

function isAbsoluteHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isRelayEndpoint(value: string): boolean {
  return !isAbsoluteHttpUrl(value);
}

function resolveDogfoodingEndpoint(env: WebDogfoodingEnv): string {
  const explicitEndpoint = normalizeText(env.VITE_DEBUGBUNDLE_DOGFOOD_ENDPOINT);
  if (explicitEndpoint !== null) {
    return isAbsoluteHttpUrl(explicitEndpoint)
      ? new URL(explicitEndpoint).toString()
      : explicitEndpoint;
  }

  if (env.DEV) {
    return "/debugbundle/browser";
  }

  const apiBaseUrl = normalizeText(env.VITE_API_URL);
  if (apiBaseUrl === null) {
    throw new Error("web_dogfooding_missing_api_url");
  }

  return new URL("/v1/events", apiBaseUrl).toString();
}

function resolveTracePropagationTargets(env: WebDogfoodingEnv): string[] | undefined {
  const apiBaseUrl = normalizeText(env.VITE_API_URL);
  if (apiBaseUrl === null || !isAbsoluteHttpUrl(apiBaseUrl)) {
    return undefined;
  }

  return [new URL(apiBaseUrl).toString()];
}

function analyticsRouteParameterName(segments: string[], index: number): string | null {
  const previous = segments[index - 1];
  if (previous === "incidents") {
    return "incidentId";
  }
  if (previous === "improvements") {
    return "improvementId";
  }
  if (previous === "journeys") {
    return "sampleId";
  }
  if (previous === "opportunities") {
    return "opportunityId";
  }
  if (previous === "bundles") {
    return segments.includes("analytics") ? "generationId" : "incidentId";
  }

  return null;
}

/**
 * Converts app-owned resource routes into stable templates before AnalyticsBundle sees them.
 * Unknown identifier-shaped routes fail closed so newly added detail pages cannot silently
 * create high-cardinality analytics keys or retain internal resource identifiers.
 */
export function normalizeWebDogfoodingAnalyticsPath(path: string): string | null {
  let pathname: string;
  try {
    pathname = new URL(path, "https://app.debugbundle.com").pathname;
  } catch {
    return null;
  }

  const segments = pathname.split("/").filter((segment) => segment.length > 0);
  for (const [index, segment] of segments.entries()) {
    if (index === 1 && segments[0] === "projects") {
      segments[index] = ":projectId";
      continue;
    }
    if (!UUID_ROUTE_SEGMENT.test(segment)) {
      continue;
    }

    const parameterName = analyticsRouteParameterName(segments, index);
    if (parameterName === null) {
      return null;
    }
    segments[index] = `:${parameterName}`;
  }

  return segments.length === 0 ? "/" : `/${segments.join("/")}`;
}

// The SDK hands beforeSend a JSON clone. Also protect project paths in route
// breadcrumbs, browser event URLs and rendered link excerpts in debug payloads.
function maskNamedProjectPaths(value: object): void {
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === "string") {
      Reflect.set(
        value,
        key,
        item.replace(
          /\/projects\/[a-z0-9-]{1,60}-[a-z0-9]{12}-[a-z0-9]{13}(?![a-z0-9-])/g,
          "/projects/:projectId"
        )
      );
    } else if (item !== null && typeof item === "object") {
      maskNamedProjectPaths(item);
    }
  }
}

export function trackWebDogfoodingPageView(
  path: string,
  sdk: WebDogfoodingAnalyticsSdk<"pageView"> = browserDogfoodingSdk
): boolean {
  const normalizedPath = normalizeWebDogfoodingAnalyticsPath(path);
  if (normalizedPath === null) {
    return false;
  }

  sdk.analytics.pageView({ path: normalizedPath });
  return true;
}

export function setWebDogfoodingAnalyticsAuthState(
  authState: "anonymous" | "authenticated" | "unknown",
  sdk: WebDogfoodingAnalyticsSdk<"setContext"> = browserDogfoodingSdk
): void {
  sdk.analytics.setContext({ auth_state: authState });
  void observeWebFlowAuthentication(authState === "authenticated");
}

export function resolveWebDogfoodingConfig(env: WebDogfoodingEnv): WebDogfoodingConfig | null {
  const enabledFlag = parseBooleanFlag(
    env.VITE_DEBUGBUNDLE_DOGFOOD_ENABLED,
    "VITE_DEBUGBUNDLE_DOGFOOD_ENABLED"
  );
  if (enabledFlag === false) {
    return null;
  }

  const endpoint = resolveDogfoodingEndpoint(env);
  const projectToken = normalizeText(env.VITE_DEBUGBUNDLE_DOGFOOD_PROJECT_TOKEN);
  if (!isRelayEndpoint(endpoint) && projectToken === null) {
    return null;
  }

  if (isRelayEndpoint(endpoint) && enabledFlag !== true && projectToken === null) {
    return null;
  }

  return {
    enabled: true,
    projectToken,
    endpoint,
    environment:
      normalizeText(env.VITE_DEBUGBUNDLE_DOGFOOD_ENVIRONMENT) ??
      normalizeText(env.MODE) ??
      "development",
    service: normalizeText(env.VITE_DEBUGBUNDLE_DOGFOOD_SERVICE) ?? "debugbundle-web",
    exposeTriggers:
      parseBooleanFlag(
        env.VITE_DEBUGBUNDLE_DOGFOOD_EXPOSE_TRIGGERS,
        "VITE_DEBUGBUNDLE_DOGFOOD_EXPOSE_TRIGGERS"
      ) ?? false,
    captureConsole:
      parseBooleanFlag(
        env.VITE_DEBUGBUNDLE_DOGFOOD_CAPTURE_CONSOLE,
        "VITE_DEBUGBUNDLE_DOGFOOD_CAPTURE_CONSOLE"
      ) ?? false
  };
}

export function initializeWebDogfooding(
  env: WebDogfoodingEnv,
  target: DogfoodingWindowTarget = window,
  sdk: WebDogfoodingSdk = browserDogfoodingSdk,
  warn: (message: string) => void = console.warn
): WebDogfoodingConfig | null {
  automaticAnalytics = false;
  initializeWebFlows({}, false);
  try {
    const config = resolveWebDogfoodingConfig(env);
    if (config === null) {
      delete target.__DEBUGBUNDLE_DOGFOOD__;
      return null;
    }
    const tracePropagationTargets = resolveTracePropagationTargets(env);
    const analyticsEnabled =
      parseBooleanFlag(
        env.VITE_DEBUGBUNDLE_DOGFOOD_ANALYTICS_ENABLED,
        "VITE_DEBUGBUNDLE_DOGFOOD_ANALYTICS_ENABLED"
      ) ?? false;

    automaticAnalytics =
      analyticsEnabled &&
      (parseBooleanFlag(
        env.VITE_DEBUGBUNDLE_DOGFOOD_ANALYTICS_AUTO_START,
        "VITE_DEBUGBUNDLE_DOGFOOD_ANALYTICS_AUTO_START"
      ) ??
        false);

    sdk.init({
      redactFields: [...REFERRAL_PAYOUT_REDACT_FIELDS],
      beforeSend: (event) => {
        maskNamedProjectPaths(event.payload);
        if (event.context) maskNamedProjectPaths(event.context);
        return event;
      },
      ...(config.projectToken === null || isRelayEndpoint(config.endpoint)
        ? {}
        : { projectToken: config.projectToken }),
      endpoint: config.endpoint,
      environment: config.environment,
      service: config.service,
      captureConsole: config.captureConsole,
      breadcrumbsOnErrorOnly: false,
      ...(analyticsEnabled
        ? {
            analytics: {
              enabled: true,
              privacyMode: "standard",
              consentRequired: true,
              // App routes contain project and incident IDs, so the router bridge below
              // emits explicit safe templates instead of SDK-derived raw pathnames.
              trackPageViews: false,
              trackRouteChanges: false,
              trackSessions: true,
              trackReferrers: true,
              trackActions: false,
              trackFrictionSignals: true,
              sampleRate: 1
            }
          }
        : {}),
      ...(tracePropagationTargets === undefined ? {} : { tracePropagationTargets })
    } satisfies DebugBundleBrowserInitConfig);

    // The operator's startup policy does not overwrite an explicit device preference.
    sdk.analytics?.setConsent(analyticsEnabled && readWebDogfoodingAnalyticsConsent());
    initializeWebFlows(env, analyticsEnabled && readWebDogfoodingAnalyticsConsent());

    if (config.exposeTriggers) {
      target.__DEBUGBUNDLE_DOGFOOD__ = {
        triggerFrontendException(message = "debugbundle_dogfood_frontend_exception"): void {
          const error = new Error(message);

          if (typeof sdk.captureException === "function") {
            sdk.captureException(error);
            void sdk.flush?.();
            return;
          }

          target.setTimeout(() => {
            throw error;
          }, 0);
        }
      };
    } else {
      delete target.__DEBUGBUNDLE_DOGFOOD__;
    }

    return config;
  } catch (error) {
    automaticAnalytics = false;
    const message = error instanceof Error ? error.message : "unknown_dogfooding_error";
    delete target.__DEBUGBUNDLE_DOGFOOD__;
    warn(`web_dogfooding_disabled: ${message}`);
    return null;
  }
}
