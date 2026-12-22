import {
  MAX_PROJECT_FAVICON_BYTES,
  type StoredProjectIconContentType
} from "../../shared-types/src/index.js";
import { assertAlertOutboundTarget } from "./alert-outbound-guard.js";

const MAX_HEAD_CANDIDATES = 5;

export const REJECTED_PROJECT_ICON_MIME_TYPES = new Set([
  "image/svg+xml",
  "text/html",
  "application/xhtml+xml",
  "application/xml",
  "text/xml"
]);

export interface ResolvedProjectIcon {
  buffer: Buffer;
  contentType: StoredProjectIconContentType;
}

/**
 * Verifies raster image magic bytes strictly (PNG, JPEG, WebP, GIF, ICO/CUR).
 * Rejects SVG, HTML, XML, and unrecognized binary payloads regardless of headers.
 */
export function detectSafeProjectIconFormat(
  buffer: Buffer,
  contentTypeHint?: string | null
): StoredProjectIconContentType | null {
  if (contentTypeHint) {
    const mime = contentTypeHint.split(";")[0]?.trim().toLowerCase() ?? "";
    if (REJECTED_PROJECT_ICON_MIME_TYPES.has(mime)) {
      return null;
    }
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // GIF: "GIF87a" or "GIF89a"
  if (
    buffer.length >= 6 &&
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return "image/gif";
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp";
  }

  // ICO / CUR: 00 00 (01|02) 00 + non-zero image count (uint16 LE)
  if (
    buffer.length >= 6 &&
    buffer[0] === 0x00 &&
    buffer[1] === 0x00 &&
    (buffer[2] === 0x01 || buffer[2] === 0x02) &&
    buffer[3] === 0x00 &&
    ((buffer[4] ?? 0) | ((buffer[5] ?? 0) << 8)) >= 1
  ) {
    return "image/x-icon";
  }

  return null;
}

function decodeHtmlAttrEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .trim();
}

function parseTagAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const match of rawAttrs.matchAll(attrRe)) {
    const name = match[1]?.toLowerCase();
    if (!name) continue;
    const rawValue = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[name] = decodeHtmlAttrEntities(rawValue);
  }
  return attrs;
}

function parseLargestIconSize(rawSizes: string | undefined): number | null {
  if (!rawSizes) return null;
  let maxDim = 0;
  for (const match of rawSizes.matchAll(/(\d{1,4})\s*[xX×]\s*(\d{1,4})/g)) {
    const w = Number.parseInt(match[1] ?? "0", 10);
    const h = Number.parseInt(match[2] ?? "0", 10);
    const dim = Math.max(w, h);
    if (Number.isFinite(dim) && dim > maxDim) {
      maxDim = dim;
    }
  }
  return maxDim > 0 ? maxDim : null;
}

function scoreFaviconCandidate(params: {
  relTokens: Set<string>;
  type: string;
  sizes: string;
  media: string;
  url: string;
}): number {
  let score = 0;
  const maxDim = parseLargestIconSize(params.sizes);
  const isAppleTouch =
    params.relTokens.has("apple-touch-icon") ||
    params.relTokens.has("apple-touch-icon-precomposed");

  if (maxDim !== null) {
    if (maxDim >= 96 && maxDim <= 192) score += 54;
    else if (maxDim >= 48 && maxDim < 96) score += 46;
    else if (maxDim >= 32 && maxDim < 48) score += 38;
    else if (maxDim > 192 && maxDim <= 256) score += 34;
    else if (maxDim > 256 && maxDim <= 512) score += 24;
    else score += 10;
  } else {
    score += isAppleTouch ? 35 : 25;
  }

  let pathname = "";
  if (!params.url.startsWith("data:")) {
    try {
      pathname = new URL(params.url).pathname.toLowerCase();
    } catch {
      pathname = "";
    }
  }

  const isPngOrWebp =
    params.type.includes("png") ||
    params.type.includes("webp") ||
    pathname.endsWith(".png") ||
    pathname.endsWith(".webp") ||
    params.url.startsWith("data:image/png") ||
    params.url.startsWith("data:image/webp");
  const isIco =
    params.type.includes("icon") ||
    pathname.endsWith(".ico") ||
    params.url.startsWith("data:image/x-icon") ||
    params.url.startsWith("data:image/vnd.microsoft.icon");

  if (isPngOrWebp) score += 15;
  else if (isIco) score += 5;
  else score += 8;

  if (isAppleTouch) score += 12;
  else if (params.relTokens.has("icon")) score += 8;

  if (/prefers-color-scheme\s*:\s*dark/i.test(params.media)) {
    score -= 2;
  }

  return score;
}

/**
 * Extracts and ranks candidate raster favicon URLs from an HTML `<head>`,
 * skipping SVG / Safari mask icons and respecting `<base href>`.
 */
export function extractFaviconCandidatesFromHtml(
  html: string,
  baseUrl: string
): Array<{ url: string; score: number }> {
  const headCloseIdx = html.search(/<\/head>/i);
  const headSlice = headCloseIdx >= 0 ? html.slice(0, headCloseIdx) : html;

  const cleaned = headSlice
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");

  let effectiveBase = baseUrl;
  const baseMatch = cleaned.match(/<base\b([^>]*?)>/i);
  if (baseMatch?.[1]) {
    const baseAttrs = parseTagAttributes(baseMatch[1]);
    const baseHref = baseAttrs["href"];
    if (baseHref) {
      try {
        const resolvedBase = new URL(baseHref, baseUrl);
        if (resolvedBase.protocol === "http:" || resolvedBase.protocol === "https:") {
          effectiveBase = resolvedBase.toString();
        }
      } catch {
        // Ignore malformed <base href>
      }
    }
  }

  const bestByUrl = new Map<string, number>();

  for (const match of cleaned.matchAll(/<link\b([^>]*?)>/gi)) {
    const rawAttrs = match[1];
    if (!rawAttrs) continue;
    const attrs = parseTagAttributes(rawAttrs);
    const relRaw = (attrs["rel"] ?? "").toLowerCase();
    const href = (attrs["href"] ?? "").trim();
    if (!relRaw || !href) continue;

    const relTokens = new Set(relRaw.split(/\s+/).filter(Boolean));
    if (relTokens.has("mask-icon")) continue;

    const isIconRel =
      relTokens.has("icon") ||
      relTokens.has("apple-touch-icon") ||
      relTokens.has("apple-touch-icon-precomposed");
    if (!isIconRel) continue;

    const type = (attrs["type"] ?? "").toLowerCase();
    if (type.includes("svg")) continue;

    let resolvedUrl: string;
    if (/^data:/i.test(href)) {
      if (!/^data:image\/(png|jpeg|jpg|webp|gif|x-icon|vnd\.microsoft\.icon);base64,/i.test(href)) {
        continue;
      }
      resolvedUrl = href;
    } else {
      try {
        const parsed = new URL(href, effectiveBase);
        assertAlertOutboundTarget(parsed.toString());
        if (parsed.pathname.toLowerCase().endsWith(".svg")) {
          continue;
        }
        resolvedUrl = parsed.toString();
      } catch {
        continue;
      }
    }

    const score = scoreFaviconCandidate({
      relTokens,
      type,
      sizes: attrs["sizes"] ?? "",
      media: attrs["media"] ?? "",
      url: resolvedUrl
    });

    const prevScore = bestByUrl.get(resolvedUrl);
    if (prevScore === undefined || score > prevScore) {
      bestByUrl.set(resolvedUrl, score);
    }
  }

  return Array.from(bestByUrl.entries())
    .map(([url, score]) => ({ url, score }))
    .sort((left, right) => right.score - left.score)
    .slice(0, MAX_HEAD_CANDIDATES);
}

export function decodeInlineRasterDataUri(dataUri: string): ResolvedProjectIcon | null {
  const match = dataUri.match(
    /^data:(image\/(?:png|jpeg|jpg|webp|gif|x-icon|vnd\.microsoft\.icon));base64,([a-zA-Z0-9+/=\s]+)$/i
  );
  if (!match?.[1] || !match[2]) return null;

  const mime = match[1].toLowerCase();
  const base64Payload = match[2].replace(/\s+/g, "");
  if (base64Payload.length > Math.ceil((MAX_PROJECT_FAVICON_BYTES * 4) / 3) + 16) {
    return null;
  }

  const buffer = Buffer.from(base64Payload, "base64");
  if (buffer.length === 0 || buffer.length > MAX_PROJECT_FAVICON_BYTES) {
    return null;
  }

  const contentType = detectSafeProjectIconFormat(buffer, mime);
  return contentType ? { buffer, contentType } : null;
}
