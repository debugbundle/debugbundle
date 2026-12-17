import { z } from "zod";
import { normalizeResourceRoute } from "./browser-resource-routes.js";

const SAFE_CLIENT_LABEL_PATTERN = /^[A-Za-z][A-Za-z0-9 ._-]{0,31}$/;
const UNKNOWN_CLIENT_LABELS = new Set(["unknown", "other", "n/a", "none", "null", "undefined"]);
const SAFE_ROUTE_SEGMENT_PATTERN = /^[A-Za-z0-9._~+-]+$/;
const SAFE_ROUTE_PLACEHOLDER_PATTERN = /^\{[A-Za-z0-9_-]+\}$/;
const OPAQUE_SEGMENT_TOKEN_PATTERN =
  /^(?:[A-Za-z0-9]+[-_](?=[A-Za-z0-9]*[A-Za-z])(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{5,}|(?=[A-Za-z0-9]{8,}$)(?=[A-Za-z0-9]*[A-Za-z])(?=(?:[A-Za-z0-9]*\d){3})[A-Za-z0-9]+)$/;

export const AlertOccurrenceContextSchema = z
  .object({
    route: z.string().min(1).max(256).optional(),
    os: z.string().min(1).max(32).optional(),
    browser: z.string().min(1).max(32).optional(),
    device_type: z.enum(["desktop", "mobile", "tablet"]).optional()
  })
  .strict();

export type AlertOccurrenceContext = z.infer<typeof AlertOccurrenceContextSchema>;

function sanitizeVerifiedLabel(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (
    trimmed.length === 0 ||
    UNKNOWN_CLIENT_LABELS.has(trimmed.toLowerCase()) ||
    !SAFE_CLIENT_LABEL_PATTERN.test(trimmed)
  ) {
    return undefined;
  }
  return trimmed;
}

/** Scrub remaining guest/invite-style alphanumeric segments for alert display without affecting grouping. */
export function sanitizeAlertOccurrenceRoute(value: unknown): string | undefined {
  const normalized = normalizeResourceRoute(value);
  if (normalized === null) {
    return undefined;
  }
  if (normalized === "/") {
    return "/";
  }
  const segments = normalized
    .split("/")
    .filter(Boolean)
    .map((segment) => {
      if (SAFE_ROUTE_PLACEHOLDER_PATTERN.test(segment)) {
        return segment;
      }
      if (!SAFE_ROUTE_SEGMENT_PATTERN.test(segment)) {
        return "{param}";
      }
      return OPAQUE_SEGMENT_TOKEN_PATTERN.test(segment) ? "{param}" : segment;
    });
  const route = `/${segments.join("/")}`;
  return route.length <= 256 ? route : undefined;
}

export function parseAlertOccurrenceContext(value: unknown): AlertOccurrenceContext | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const route = sanitizeAlertOccurrenceRoute(record["route"]);
  const os = sanitizeVerifiedLabel(record["os"]);
  const browser = sanitizeVerifiedLabel(record["browser"]);
  const rawDeviceType = record["device_type"];
  const deviceType =
    rawDeviceType === "desktop" || rawDeviceType === "mobile" || rawDeviceType === "tablet"
      ? rawDeviceType
      : undefined;

  if (
    route === undefined &&
    os === undefined &&
    browser === undefined &&
    deviceType === undefined
  ) {
    return undefined;
  }

  return {
    ...(route === undefined ? {} : { route }),
    ...(os === undefined ? {} : { os }),
    ...(browser === undefined ? {} : { browser }),
    ...(deviceType === undefined ? {} : { device_type: deviceType })
  };
}

export function formatAlertOccurrenceContext(context: unknown): string | null {
  if (context === null || context === undefined) {
    return null;
  }
  const parsed = parseAlertOccurrenceContext(context);
  if (parsed === undefined) {
    return null;
  }
  const parts: string[] = [];
  if (parsed.route !== undefined) {
    parts.push(parsed.route);
  }
  if (parsed.browser !== undefined) {
    parts.push(parsed.browser);
  }
  if (parsed.os !== undefined) {
    parts.push(parsed.os);
  } else if (parsed.device_type !== undefined) {
    parts.push(parsed.device_type.charAt(0).toUpperCase() + parsed.device_type.slice(1));
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}
