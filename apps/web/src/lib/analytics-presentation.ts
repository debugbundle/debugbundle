export function formatAnalyticsLabel(value: string): string {
  return value
    .split("_")
    .map((part) => (part.length === 0 ? part : `${part[0]!.toUpperCase()}${part.slice(1)}`))
    .join(" ");
}

const categoryDimensions = new Set([
  "device_type",
  "auth_state",
  "browser",
  "browser_family",
  "os",
  "os_family",
  "viewport_bucket"
]);
const platformLabels = new Map([
  ["ios", "iOS"],
  ["ipados", "iPadOS"],
  ["macos", "macOS"],
  ["mac_os", "macOS"]
]);

let cachedRegionNames: Intl.DisplayNames | null | undefined;
function getRegionDisplayNames(): Intl.DisplayNames | null {
  if (cachedRegionNames !== undefined) {
    return cachedRegionNames;
  }
  try {
    cachedRegionNames =
      typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function"
        ? new Intl.DisplayNames([], { type: "region" })
        : null;
  } catch {
    cachedRegionNames = null;
  }
  return cachedRegionNames;
}

export function formatAnalyticsCountry(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.toLowerCase() === "unknown") {
    return "Unknown";
  }
  const code = trimmed.toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) {
    return trimmed;
  }
  try {
    const name = getRegionDisplayNames()?.of(code);
    return name && name !== code ? `${name} (${code})` : code;
  } catch {
    return code;
  }
}

export function formatAnalyticsDuration(durationMs: number | null | undefined): string {
  if (durationMs == null || !Number.isFinite(durationMs) || durationMs < 0) {
    return "—";
  }
  const totalSeconds = Math.round(durationMs / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) {
    return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`;
}

export function formatAnalyticsDimensionValue(dimension: string, value: string): string {
  if (dimension === "country" || dimension === "country_code") {
    return formatAnalyticsCountry(value);
  }
  if (dimension === "referrer" && value.toLowerCase() === "direct") {
    return "Direct";
  }
  if (
    (dimension === "utm_source" || dimension === "utm_medium" || dimension === "utm_campaign") &&
    value.toLowerCase() === "none"
  ) {
    return "None";
  }
  if (!categoryDimensions.has(dimension)) return value;
  return platformLabels.get(value.toLowerCase()) ?? formatAnalyticsLabel(value);
}
