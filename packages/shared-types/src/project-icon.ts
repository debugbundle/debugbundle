import { z } from "zod";

export const PROJECT_ICON_SOURCE_VALUES = ["favicon", "custom"] as const;
export const ProjectIconSourceSchema = z.enum(PROJECT_ICON_SOURCE_VALUES);
export type ProjectIconSource = z.infer<typeof ProjectIconSourceSchema>;

export const MAX_PROJECT_WEBSITE_URL_LENGTH = 2048;
export const MAX_PROJECT_FAVICON_BYTES = 256 * 1024;
export const MAX_PROJECT_ICON_UPLOAD_BYTES = 2 * 1024 * 1024;

export const ALLOWED_PROJECT_ICON_UPLOAD_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/x-icon",
  "image/vnd.microsoft.icon"
] as const;

export const STORED_PROJECT_ICON_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/x-icon"
] as const;

export type StoredProjectIconContentType = (typeof STORED_PROJECT_ICON_CONTENT_TYPES)[number];

const PUBLIC_HOSTNAME_RE =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

function isStandardHttpPort(parsed: URL): boolean {
  return parsed.port === "" || parsed.port === "80" || parsed.port === "443";
}

function isSafePublicHostname(rawHostname: string): boolean {
  const hostname = rawHostname.toLowerCase().replace(/\.$/, "");
  if (
    hostname.length === 0 ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.includes(":") ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)
  ) {
    return false;
  }

  return PUBLIC_HOSTNAME_RE.test(hostname);
}

/**
 * Normalizes and validates an external project website URL (`http` or `https`).
 * Automatically prepends `https://` when a bare domain/path is entered, strips
 * URL fragments, and rejects credentials, non-standard ports, localhost,
 * internal hostnames, and IP literals.
 */
export function normalizeProjectWebsiteUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_PROJECT_WEBSITE_URL_LENGTH) {
    return null;
  }

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }
  if (parsed.username !== "" || parsed.password !== "" || !isStandardHttpPort(parsed)) {
    return null;
  }
  if (!isSafePublicHostname(parsed.hostname)) {
    return null;
  }

  parsed.hash = "";
  const formatted =
    parsed.pathname === "/" && parsed.search === "" ? parsed.origin : parsed.toString();

  return formatted.length <= MAX_PROJECT_WEBSITE_URL_LENGTH ? formatted : null;
}

export function extractProjectWebsiteDomain(rawUrl: string): string | null {
  const normalized = normalizeProjectWebsiteUrl(rawUrl);
  if (normalized === null) return null;
  try {
    return new URL(normalized).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return null;
  }
}

export const ProjectWebsiteUrlSchema = z
  .string()
  .max(MAX_PROJECT_WEBSITE_URL_LENGTH)
  .transform((value, context) => {
    const normalized = normalizeProjectWebsiteUrl(value);
    if (normalized === null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "invalid_website_url"
      });
      return z.NEVER;
    }
    return normalized;
  });

export function buildProjectIconUrl(projectId: string, iconUpdatedAt?: string | null): string {
  const base = `/v1/projects/${encodeURIComponent(projectId)}/icon`;
  if (!iconUpdatedAt) return base;
  const epochMs = Date.parse(iconUpdatedAt);
  return Number.isFinite(epochMs) ? `${base}?v=${epochMs}` : base;
}
