import { describeBrowserResource } from "./browser-resource.js";

export const EXTENSION_URL_PREFIXES = [
  "chrome-extension://",
  "moz-extension://",
  "safari-extension://",
  "safari-web-extension://",
  "ms-browser-extension://",
  "webkit-masked-url://",
  "resource://"
] as const;

export const INJECTED_WEBVIEW_OR_EXTENSION_PATTERNS: readonly RegExp[] = [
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
  /\b(?:lpcurruser|com\.agilebits|bitwarden|dashlane|darkreader|honey-extension)\b/i,
  /Blocked a frame with origin "[^"]*" from accessing a cross-origin frame/i,
  /\bReaderArticleFinderJS\b/i
];

export const IN_APP_WEBVIEW_UA_PATTERN = /\b(?:FBAN|FBAV|BytedanceWebview|KAKAOTALK|Line\/|GSA\/)\b/i;

const MULTI_PART_PUBLIC_SUFFIXES = new Set([
  "co.uk",
  "org.uk",
  "gov.uk",
  "ac.uk",
  "com.au",
  "net.au",
  "org.au",
  "co.nz",
  "co.jp",
  "ne.jp",
  "or.jp",
  "com.br",
  "com.mx",
  "co.in",
  "com.sg",
  "com.hk",
  "co.za",
  "com.tr",
  "co.kr"
]);

const SHARED_HOSTING_SUFFIXES = new Set([
  "github.io",
  "gitlab.io",
  "netlify.app",
  "vercel.app",
  "pages.dev",
  "workers.dev",
  "cloudfront.net",
  "herokuapp.com",
  "azurewebsites.net",
  "googleapis.com",
  "gstatic.com",
  "firebaseapp.com",
  "web.app",
  "fly.dev",
  "onrender.com",
  "railway.app",
  "amazonaws.com",
  "r2.dev",
  "b-cdn.net",
  "akamaized.net",
  "fastly.net"
]);

export const TRANSIENT_BROWSER_NETWORK_MESSAGE_PATTERN =
  /^(?:TypeError:\s*)?(?:Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?|The Internet connection appears to be offline\.?|cancelled|The network connection was lost\.?)$|^Error:\s*Network Error$|^Network Error$/i;

export const STALE_CHUNK_LOAD_PATTERN =
  /\bChunkLoadError\b|Loading (?:CSS )?chunk [^\s]+ failed|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i;

export const BENIGN_BROWSER_QUIRK_MESSAGE_PATTERN =
  /NS_ERROR_FAILURE|play\(\) failed because the user didn't interact|The request is not allowed by the user agent or the platform in the current context/i;

export const SAFARI_PRIVATE_QUOTA_PATTERN = /QuotaExceededError|DOM Exception 22/i;

export const WALLET_INJECTOR_PATTERNS: readonly RegExp[] = [
  /Cannot redefine property:\s*(?:ethereum|solana|tronWeb|tronLink)\b/i,
  /Cannot set property\s+(?:ethereum|solana)\s+of\s+#<Window>/i,
  /\bwindow\.ethereum\b/i
];

const TRANSLATE_HOSTS = new Set([
  "translate.googleapis.com",
  "translate.google.com",
  "translate-pa.googleapis.com"
]);

export const OPAQUE_SCRIPT_ERROR_MESSAGES = new Set([
  "script error.",
  "script error",
  "javascript error: script error.",
  "javascript error: script error",
  "window error"
]);

export const RESIZE_OBSERVER_PATTERN =
  /ResizeObserver loop (?:limit exceeded|completed with undelivered notifications)/i;

export const ABORT_ERROR_MESSAGE_PATTERN =
  /signal is aborted without reason|the user aborted a request|the operation was aborted|fetch is aborted|aborted a request/i;

export const LOW_PRIORITY_LINK_RELS = new Set([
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

export const FONT_OR_ICON_PATH_PATTERN = /\.(?:woff2?|ttf|otf|eot|ico)$/i;
export const MEDIA_TAG_NAMES = new Set(["img", "video", "audio", "source", "object", "embed", "input"]);
export const MEDIA_PATH_PATTERN = /\.(?:png|jpe?g|webp|avif|gif|svg|bmp|mp4|webm|ogg|mp3|wav|m4a)$/i;

export function readRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

export function readHeaderValue(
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

export function readEventClientSignals(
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

export function buildNoiseShieldSampleTitle(
  eventType: string,
  payload: Record<string, unknown>
): string {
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

export function startsWithExtensionScheme(value: string | undefined): boolean {
  if (value === undefined) return false;
  const lower = value.toLowerCase();
  return EXTENSION_URL_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

export function extractFirstStackUrl(stack: string | undefined): string | undefined {
  if (stack === undefined) return undefined;
  const match = stack.match(
    /(?:chrome-extension|moz-extension|safari-extension|safari-web-extension|ms-browser-extension|webkit-masked-url|resource|https?):\/\/[^\s)]+/i
  );
  return match?.[0];
}

export function hasAppBundleStackFrame(
  stack: string | undefined,
  pageUrl: string | undefined
): boolean {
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

export function hasUsefulStackFrames(stack: string | undefined): boolean {
  if (stack === undefined) return false;
  const lines = stack
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !isBrowserSdkFallbackFrame(line));
  return lines.some((line) => /(?:\bhttps?:\/\/|^\s*at\s+\S+|@[^\s]+:\d+)/i.test(line));
}

export function isGoogleTranslateInjectedResource(sourceUrl: string | undefined): boolean {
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

  if (/\bMSIE\s+\d+|\bTrident\/\d+/i.test(userAgent)) {
    return true;
  }

  const legacyEdge = userAgent.match(/\bEdge\/(\d+)/i);
  if (legacyEdge !== null) {
    const major = Number.parseInt(legacyEdge[1]!, 10);
    if (major > 0 && major < 80) return true;
  }

  const chrome = userAgent.match(/\b(?:Chrome|Chromium|CriOS)\/(\d+)/i);
  if (chrome !== null) {
    const major = Number.parseInt(chrome[1]!, 10);
    if (major > 0 && major < 80) return true;
  }

  const firefox = userAgent.match(/\b(?:Firefox|FxiOS)\/(\d+)/i);
  if (firefox !== null) {
    const major = Number.parseInt(firefox[1]!, 10);
    if (major > 0 && major < 78) return true;
  }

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

function extractRegistrableSite(host: string): string | null {
  const clean = host.trim().toLowerCase().replace(/\.$/, "");
  if (clean.length === 0 || clean === "localhost" || /^(?:\d{1,3}\.){3}\d{1,3}$/.test(clean) || clean.includes(":")) {
    return null;
  }
  const labels = clean.split(".").filter(Boolean);
  if (labels.length < 2) return null;
  const lastTwo = `${labels[labels.length - 2]}.${labels[labels.length - 1]}`;
  if (SHARED_HOSTING_SUFFIXES.has(lastTwo)) return null;
  if (labels.length >= 3) {
    const lastThree = `${labels[labels.length - 3]}.${lastTwo}`;
    if (SHARED_HOSTING_SUFFIXES.has(lastThree)) return null;
    if (MULTI_PART_PUBLIC_SUFFIXES.has(lastTwo)) {
      return lastThree;
    }
  }
  if (MULTI_PART_PUBLIC_SUFFIXES.has(lastTwo)) return null;
  return lastTwo;
}

export function isSameSiteSiblingAssetHost(
  resourceHost: string | null,
  pageUrl: unknown
): boolean {
  if (resourceHost === null || typeof pageUrl !== "string" || pageUrl.length === 0) {
    return false;
  }
  let pageHost: string;
  try {
    pageHost = new URL(pageUrl).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (pageHost === resourceHost.toLowerCase()) {
    return true;
  }
  const resourceSite = extractRegistrableSite(resourceHost);
  const pageSite = extractRegistrableSite(pageHost);
  return resourceSite !== null && pageSite !== null && resourceSite === pageSite;
}

function matchesObservationUrl(
  observedUrl: string,
  resourcePath: string | null,
  resourceHost: string | null
): boolean {
  if (resourcePath === null) {
    return false;
  }
  if (observedUrl === resourcePath || observedUrl.endsWith(resourcePath)) {
    if (
      resourceHost === null ||
      !observedUrl.includes("://") ||
      observedUrl.toLowerCase().includes(resourceHost)
    ) {
      return true;
    }
  }
  try {
    const parsed = new URL(observedUrl);
    if (parsed.pathname === resourcePath) {
      return resourceHost === null || parsed.hostname.toLowerCase() === resourceHost.toLowerCase();
    }
  } catch {
    // Root-relative URLs are handled above.
  }
  return false;
}

export function hasConfirmedResourceHttpFailure(
  payload: Record<string, unknown>,
  resourcePath: string | null,
  resourceHost: string | null
): boolean {
  const observations = readRecord(payload["resource_observations"]);
  if (observations === undefined) {
    return false;
  }

  // Canonical strict schema shape (`diagnostic-context.ts`): `items[]` with `response_status` and `source_url`.
  const items = Array.isArray(observations["items"]) ? observations["items"] : [];
  for (const rawItem of items) {
    const item = readRecord(rawItem);
    if (item === undefined || item["kind"] !== "timing") continue;
    if (item["availability"] !== undefined && item["availability"] !== "observed") continue;
    const status = typeof item["response_status"] === "number" ? item["response_status"] : null;
    if (status === null || status < 400) continue;
    const sourceUrl = readString(item["source_url"]);
    if (sourceUrl === undefined) {
      if (resourcePath === null) return true;
      continue;
    }
    if (resourcePath === null || matchesObservationUrl(sourceUrl, resourcePath, resourceHost)) {
      return true;
    }
  }

  // Backwards-compatible legacy shape (`entries[]` with `status` and `url`).
  const entries = Array.isArray(observations["entries"]) ? observations["entries"] : [];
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
    if (matchesObservationUrl(url, resourcePath, resourceHost)) {
      return true;
    }
  }
  return false;
}

export function hasConfirmedFirstParty5xxBreadcrumb(
  payload: Record<string, unknown>,
  pageUrl: unknown
): boolean {
  const breadcrumbs = Array.isArray(payload["breadcrumbs"]) ? payload["breadcrumbs"] : [];
  let pageOrigin: string | null = null;
  if (typeof pageUrl === "string") {
    try {
      pageOrigin = new URL(pageUrl).origin;
    } catch {
      pageOrigin = null;
    }
  }
  for (const raw of breadcrumbs) {
    const item = readRecord(raw);
    if (item?.["breadcrumb_type"] !== "network_request") continue;
    const data = readRecord(item["data"]);
    const status =
      typeof data?.["status_code"] === "number"
        ? data["status_code"]
        : typeof data?.["status"] === "number"
          ? data["status"]
          : null;
    if (status === null || status < 500) continue;
    const url = readString(data?.["url"]);
    if (url === undefined) return true;
    if (url.startsWith("/")) return true;
    if (pageOrigin !== null) {
      try {
        const parsed = new URL(url);
        if (parsed.origin === pageOrigin || isSameSiteSiblingAssetHost(parsed.hostname, pageUrl)) {
          return true;
        }
      } catch {
        continue;
      }
    } else {
      return true;
    }
  }
  return false;
}
