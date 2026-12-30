import {
  extractProjectWebsiteDomain,
  MAX_PROJECT_FAVICON_BYTES,
  MAX_PROJECT_ICON_UPLOAD_BYTES,
  type ProjectIconSource,
  type StoredProjectIconContentType
} from "../../shared-types/src/index.js";
import { assertAlertOutboundTarget, fetchGuardedOutbound } from "./alert-outbound-guard.js";
import { buildProjectIconObjectKey } from "./helpers.js";
import {
  decodeInlineRasterDataUri,
  detectSafeProjectIconFormat,
  extractFaviconCandidatesFromHtml,
  REJECTED_PROJECT_ICON_MIME_TYPES,
  type ResolvedProjectIcon
} from "./project-icon-html-parser.js";
import type { ObjectStoreClient } from "./types.js";

export {
  detectSafeProjectIconFormat,
  extractFaviconCandidatesFromHtml,
  type ResolvedProjectIcon
} from "./project-icon-html-parser.js";

const GOOGLE_FAVICON_TIMEOUT_MS = 4_000;
const DIRECT_FALLBACK_BUDGET_MS = 4_500;
const DIRECT_HTML_TIMEOUT_MS = 2_500;
const DIRECT_ICON_TIMEOUT_MS = 2_000;
const HEAD_PRIORITY_GRACE_MS = 350;
const MAX_DIRECT_REDIRECTS = 4;
const MAX_HEAD_HTML_BYTES = 128 * 1024;

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

const COMMON_FAVICON_PATHS = [
  "/apple-touch-icon.png",
  "/favicon-48x48.png",
  "/favicon-32x32.png",
  "/favicon.png",
  "/icon.png",
  "/favicon.ico"
] as const;

const ALLOWED_MIME_TO_STORED: Record<string, StoredProjectIconContentType> = {
  "image/png": "image/png",
  "image/jpeg": "image/jpeg",
  "image/jpg": "image/jpeg",
  "image/webp": "image/webp",
  "image/gif": "image/gif",
  "image/x-icon": "image/x-icon",
  "image/vnd.microsoft.icon": "image/x-icon"
};

export interface ProjectIconMetadata {
  project_id: string;
  website_url: string | null;
  icon_object_key: string | null;
  icon_content_type: StoredProjectIconContentType | null;
  icon_source: ProjectIconSource | null;
  icon_updated_at: string | null;
}

export interface ProjectIconMetadataStore {
  getProjectIconMetadata(projectId: string): Promise<ProjectIconMetadata | null>;
  saveProjectIconMetadata(input: {
    project_id: string;
    icon_object_key: string;
    icon_content_type: StoredProjectIconContentType;
    icon_source: ProjectIconSource;
    icon_updated_at: string;
  }): Promise<ProjectIconMetadata | null>;
  clearProjectIconMetadata(input: {
    project_id: string;
    icon_updated_at: string;
  }): Promise<ProjectIconMetadata | null>;
}

export interface FaviconFetchOptions {
  /** Override used for deterministic unit tests; production uses SEC-27 guarded outbound fetch. */
  directFetcher?: ((url: string, init: RequestInit) => Promise<Response>) | undefined;
  /** Override for Google S2 fetch in deterministic unit tests. */
  googleFetcher?: typeof fetch | undefined;
  size?: number | undefined;
}

// Deduplicate concurrent background/lazy favicon fetches for the same project + URL.
const inflightProjectIconFetches = new Map<
  string,
  Promise<{ saved: boolean; metadata: ProjectIconMetadata | null }>
>();

function nextMonotonicIsoTimestamp(
  previousIso: string | null | undefined,
  nowIso?: string
): string {
  const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const prevMs = previousIso ? Date.parse(previousIso) : 0;
  const nextMs = Number.isFinite(prevMs) && prevMs >= safeNowMs ? prevMs + 1 : safeNowMs;
  return new Date(nextMs).toISOString();
}

async function readBoundedBinary(response: Response, maxBytes: number): Promise<Buffer | null> {
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader) {
    const parsedLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }
  }

  if (!response.body) {
    const buffer = Buffer.from(await response.arrayBuffer());
    return buffer.length > 0 && buffer.length <= maxBytes ? buffer : null;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (total === 0) return null;
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
}

async function readBoundedHeadHtml(
  response: Response,
  maxBytes = MAX_HEAD_HTML_BYTES
): Promise<string | null> {
  const rawMime = (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase();
  if (
    rawMime &&
    rawMime !== "text/html" &&
    rawMime !== "application/xhtml+xml" &&
    rawMime !== "text/plain"
  ) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }

  if (!response.body) {
    const text = (await response.text()).slice(0, maxBytes);
    return text || null;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let html = "";
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      const remaining = maxBytes - total;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      total += slice.byteLength;
      html += decoder.decode(slice, { stream: true });

      if (/<\/head>/i.test(html) || total >= maxBytes) {
        await reader.cancel().catch(() => undefined);
        break;
      }
    }
    html += decoder.decode();
  } finally {
    reader.releaseLock();
  }

  return html || null;
}

/**
 * SEC-27 SSRF-safe GET helper that validates the initial URL and every redirect
 * hop through DebugBundle's outbound guard (blocking private/loopback/metadata
 * destinations, credentials, and non-80/443 ports).
 */
async function safeDirectFetchWithRedirects(
  rawUrl: string,
  options: {
    directFetcher?: ((url: string, init: RequestInit) => Promise<Response>) | undefined;
    timeoutMs: number;
    accept: string;
    signal?: AbortSignal | undefined;
  }
): Promise<{ response: Response; finalUrl: string } | null> {
  if (options.signal?.aborted) return null;
  const fetcher =
    options.directFetcher ??
    ((target: string, init: RequestInit) => fetchGuardedOutbound(target, init, "pooled"));

  let currentUrl: URL;
  try {
    currentUrl = assertAlertOutboundTarget(rawUrl);
  } catch {
    return null;
  }

  for (let hop = 0; hop <= MAX_DIRECT_REDIRECTS; hop++) {
    if (options.signal?.aborted) return null;
    let response: Response;
    try {
      const requestSignal = options.signal
        ? AbortSignal.any([AbortSignal.timeout(options.timeoutMs), options.signal])
        : AbortSignal.timeout(options.timeoutMs);
      response = await fetcher(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        signal: requestSignal,
        headers: {
          "User-Agent": BROWSER_USER_AGENT,
          Accept: options.accept
        }
      });
    } catch {
      return null;
    }

    if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
      const location = response.headers.get("location")!;
      await response.body?.cancel().catch(() => undefined);
      try {
        const nextRaw = new URL(location, currentUrl).toString();
        currentUrl = assertAlertOutboundTarget(nextRaw);
      } catch {
        return null;
      }
      continue;
    }

    return { response, finalUrl: currentUrl.toString() };
  }

  return null;
}

async function fetchDirectIconCandidate(
  candidateUrl: string,
  options?: {
    directFetcher?: ((url: string, init: RequestInit) => Promise<Response>) | undefined;
    timeoutMs?: number | undefined;
    signal?: AbortSignal | undefined;
  }
): Promise<ResolvedProjectIcon | null> {
  if (options?.signal?.aborted) return null;
  if (/^data:/i.test(candidateUrl)) {
    return decodeInlineRasterDataUri(candidateUrl);
  }

  const fetched = await safeDirectFetchWithRedirects(candidateUrl, {
    directFetcher: options?.directFetcher,
    timeoutMs: options?.timeoutMs ?? DIRECT_ICON_TIMEOUT_MS,
    accept: "image/png,image/webp,image/x-icon,image/vnd.microsoft.icon,image/*;q=0.8",
    signal: options?.signal
  });
  if (!fetched) return null;

  const { response } = fetched;
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }

  const rawMime = (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase();
  if (rawMime && REJECTED_PROJECT_ICON_MIME_TYPES.has(rawMime)) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }

  const buffer = await readBoundedBinary(response, MAX_PROJECT_FAVICON_BYTES);
  if (!buffer) return null;

  const contentType = detectSafeProjectIconFormat(buffer, rawMime);
  return contentType ? { buffer, contentType } : null;
}

async function raceFirstValidFavicon(
  urls: string[],
  options: {
    directFetcher?: ((url: string, init: RequestInit) => Promise<Response>) | undefined;
    timeoutMs?: number | undefined;
    parentSignal?: AbortSignal | undefined;
    preferOrderGraceMs?: number | undefined;
  }
): Promise<ResolvedProjectIcon | null> {
  if (urls.length === 0 || options.parentSignal?.aborted) return null;

  const topCandidate = urls[0];
  if (topCandidate && /^data:/i.test(topCandidate)) {
    const topInline = decodeInlineRasterDataUri(topCandidate);
    if (topInline) return topInline;
  }

  const graceMs = options.preferOrderGraceMs ?? 0;
  const raceController = new AbortController();
  const onParentAbort = (): void => raceController.abort();
  if (options.parentSignal) {
    if (options.parentSignal.aborted) return null;
    options.parentSignal.addEventListener("abort", onParentAbort, { once: true });
  }

  let graceTimer: ReturnType<typeof setTimeout> | null = null;

  try {
    return await new Promise<ResolvedProjectIcon | null>((resolve) => {
      const results: Array<ResolvedProjectIcon | null> = Array.from(
        { length: urls.length },
        () => null
      );
      const completed: boolean[] = Array.from({ length: urls.length }, () => false);
      let remaining = urls.length;
      let settled = false;

      const finish = (winner: ResolvedProjectIcon | null): void => {
        if (settled) return;
        settled = true;
        if (graceTimer) {
          clearTimeout(graceTimer);
          graceTimer = null;
        }
        raceController.abort();
        resolve(winner);
      };

      const findBestWinner = (): ResolvedProjectIcon | null => {
        for (const result of results) {
          if (result) return result;
        }
        return null;
      };

      const findHighestUnblockedWinner = (): ResolvedProjectIcon | null => {
        for (let i = 0; i < results.length; i++) {
          const item = results[i];
          if (item) return item;
          if (!completed[i]) return null;
        }
        return null;
      };

      const onCandidateDone = (index: number, result: ResolvedProjectIcon | null): void => {
        if (settled) return;
        completed[index] = true;
        results[index] = result;
        remaining -= 1;

        if (graceMs <= 0) {
          if (result) {
            finish(result);
            return;
          }
          if (remaining === 0) finish(null);
          return;
        }

        const unblocked = findHighestUnblockedWinner();
        if (unblocked) {
          finish(unblocked);
          return;
        }

        if (remaining === 0) {
          finish(findBestWinner());
          return;
        }

        if (result && !graceTimer) {
          graceTimer = setTimeout(() => {
            finish(findBestWinner());
          }, graceMs);
        }
      };

      urls.forEach((url, index) => {
        void fetchDirectIconCandidate(url, {
          directFetcher: options.directFetcher,
          timeoutMs: options.timeoutMs ?? DIRECT_ICON_TIMEOUT_MS,
          signal: raceController.signal
        })
          .then((result) => onCandidateDone(index, result))
          .catch(() => onCandidateDone(index, null));
      });
    });
  } finally {
    if (graceTimer) clearTimeout(graceTimer);
    options.parentSignal?.removeEventListener("abort", onParentAbort);
  }
}

async function fetchGoogleS2Favicon(
  domain: string,
  options?: {
    googleFetcher?: typeof fetch | undefined;
    size?: number | undefined;
  }
): Promise<ResolvedProjectIcon | null> {
  const fetcher = options?.googleFetcher ?? fetch;
  const size = options?.size ?? 128;

  try {
    const endpoint = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=${size}`;
    const res = await fetcher(endpoint, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(GOOGLE_FAVICON_TIMEOUT_MS),
      headers: {
        Accept: "image/png,image/webp,image/x-icon,image/*;q=0.8"
      }
    });

    // Google returns HTTP 404 (with a generic 16px globe body) when no favicon exists.
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }

    const rawMime =
      (res.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
    if (!ALLOWED_MIME_TO_STORED[rawMime]) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }

    const buffer = await readBoundedBinary(res, MAX_PROJECT_FAVICON_BYTES);
    if (!buffer) return null;

    const contentType = detectSafeProjectIconFormat(buffer, rawMime);
    return contentType ? { buffer, contentType } : null;
  } catch {
    return null;
  }
}

/**
 * SEC-27 direct-site favicon scraper used when Google's S2 service misses
 * (e.g., newly launched websites not yet indexed by Google).
 */
export async function fetchDirectSiteFavicon(
  rawUrl: string,
  options?: Pick<FaviconFetchOptions, "directFetcher">
): Promise<ResolvedProjectIcon | null> {
  const domain = extractProjectWebsiteDomain(rawUrl);
  if (!domain) return null;

  const trimmed = rawUrl.trim();
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const triedUrls = new Set<string>();
  let fallbackOrigin = `https://${domain}`;
  const budgetSignal = AbortSignal.timeout(DIRECT_FALLBACK_BUDGET_MS);

  let pageFetched = await safeDirectFetchWithRedirects(normalized, {
    directFetcher: options?.directFetcher,
    timeoutMs: DIRECT_HTML_TIMEOUT_MS,
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
    signal: budgetSignal
  });

  if (!pageFetched && !budgetSignal.aborted && !domain.startsWith("www.")) {
    const wwwFetched = await safeDirectFetchWithRedirects(`https://www.${domain}/`, {
      directFetcher: options?.directFetcher,
      timeoutMs: DIRECT_HTML_TIMEOUT_MS,
      accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
      signal: budgetSignal
    });
    if (wwwFetched) pageFetched = wwwFetched;
  }

  if (pageFetched) {
    try {
      fallbackOrigin = new URL(pageFetched.finalUrl).origin;
    } catch {
      // Keep default fallbackOrigin
    }

    if (pageFetched.response.ok) {
      let html: string | null = null;
      try {
        html = await readBoundedHeadHtml(pageFetched.response);
      } catch {
        await pageFetched.response.body?.cancel().catch(() => undefined);
      }
      if (html) {
        const candidates = extractFaviconCandidatesFromHtml(html, pageFetched.finalUrl);
        const headUrls: string[] = [];
        for (const candidate of candidates) {
          if (triedUrls.has(candidate.url)) continue;
          triedUrls.add(candidate.url);
          headUrls.push(candidate.url);
        }
        const resolved = await raceFirstValidFavicon(headUrls, {
          directFetcher: options?.directFetcher,
          timeoutMs: DIRECT_ICON_TIMEOUT_MS,
          parentSignal: budgetSignal,
          preferOrderGraceMs: HEAD_PRIORITY_GRACE_MS
        });
        if (resolved) return resolved;
      }
    } else {
      await pageFetched.response.body?.cancel().catch(() => undefined);
    }
  }

  if (budgetSignal.aborted) return null;

  try {
    assertAlertOutboundTarget(fallbackOrigin);
  } catch {
    return null;
  }

  const probeUrls = COMMON_FAVICON_PATHS.map((suffix) => `${fallbackOrigin}${suffix}`).filter(
    (url) => !triedUrls.has(url)
  );
  if (probeUrls.length === 0) return null;

  return raceFirstValidFavicon(probeUrls, {
    directFetcher: options?.directFetcher,
    timeoutMs: DIRECT_ICON_TIMEOUT_MS,
    parentSignal: budgetSignal
  });
}

/**
 * Resolves a project's website favicon using Google S2 first, falling back to
 * an SSRF-hardened direct-site HTML `<head>` + common-path scrape.
 */
export async function resolveProjectSiteFavicon(
  rawUrl: string,
  options?: FaviconFetchOptions
): Promise<ResolvedProjectIcon | null> {
  const domain = extractProjectWebsiteDomain(rawUrl);
  if (!domain) return null;

  const googleIcon = await fetchGoogleS2Favicon(domain, {
    googleFetcher: options?.googleFetcher,
    size: options?.size
  });
  if (googleIcon) return googleIcon;

  return fetchDirectSiteFavicon(rawUrl, {
    directFetcher: options?.directFetcher
  });
}

export async function fetchAndSaveProjectFavicon(input: {
  project_id: string;
  website_url: string;
  store: ProjectIconMetadataStore;
  objectStoreWriter: Pick<ObjectStoreClient, "putObject" | "deleteObject">;
  replaceCustom?: boolean;
  preserveExistingOnMiss?: boolean;
  now?: string;
  fetchOptions?: FaviconFetchOptions;
}): Promise<{ saved: boolean; metadata: ProjectIconMetadata | null }> {
  const dedupeKey =
    !input.fetchOptions?.directFetcher && !input.fetchOptions?.googleFetcher && !input.replaceCustom
      ? `${input.project_id}:${input.website_url}`
      : null;

  if (dedupeKey) {
    const inflight = inflightProjectIconFetches.get(dedupeKey);
    if (inflight) return inflight;
  }

  const run = async (): Promise<{ saved: boolean; metadata: ProjectIconMetadata | null }> => {
    const existing = await input.store.getProjectIconMetadata(input.project_id);
    if (!existing) return { saved: false, metadata: null };

    if (!input.replaceCustom && existing.icon_source === "custom") {
      return { saved: false, metadata: existing };
    }

    const markUnavailable = async (): Promise<{
      saved: boolean;
      metadata: ProjectIconMetadata | null;
    }> => {
      const latest = await input.store.getProjectIconMetadata(input.project_id);
      if (!latest) return { saved: false, metadata: null };
      if (!input.replaceCustom && latest.icon_source === "custom") {
        return { saved: false, metadata: latest };
      }
      if (input.preserveExistingOnMiss && latest.icon_object_key !== null) {
        return { saved: false, metadata: latest };
      }
      if (latest.icon_object_key !== null && input.objectStoreWriter.deleteObject) {
        await input.objectStoreWriter
          .deleteObject({ key: latest.icon_object_key })
          .catch(() => undefined);
      }
      const updated = await input.store.clearProjectIconMetadata({
        project_id: input.project_id,
        icon_updated_at: nextMonotonicIsoTimestamp(latest.icon_updated_at, input.now)
      });
      return { saved: false, metadata: updated };
    };

    const resolved = await resolveProjectSiteFavicon(input.website_url, input.fetchOptions);
    if (!resolved) {
      return markUnavailable();
    }

    // Re-read before persisting so a custom upload that completed while scraping is never overwritten.
    const latest = await input.store.getProjectIconMetadata(input.project_id);
    if (!latest) return { saved: false, metadata: null };
    if (!input.replaceCustom && latest.icon_source === "custom") {
      return { saved: false, metadata: latest };
    }

    const objectKey = buildProjectIconObjectKey(input.project_id);
    try {
      await input.objectStoreWriter.putObject({
        key: objectKey,
        body: resolved.buffer,
        contentType: resolved.contentType
      });

      const saved = await input.store.saveProjectIconMetadata({
        project_id: input.project_id,
        icon_object_key: objectKey,
        icon_content_type: resolved.contentType,
        icon_source: "favicon",
        icon_updated_at: nextMonotonicIsoTimestamp(latest.icon_updated_at, input.now)
      });

      return { saved: saved !== null, metadata: saved };
    } catch {
      return markUnavailable();
    }
  };

  if (!dedupeKey) return run();

  const promise = run().finally(() => {
    inflightProjectIconFetches.delete(dedupeKey);
  });
  inflightProjectIconFetches.set(dedupeKey, promise);
  return promise;
}

export async function saveCustomProjectIcon(input: {
  project_id: string;
  buffer: Buffer;
  contentTypeHint?: string | null;
  store: ProjectIconMetadataStore;
  objectStoreWriter: Pick<ObjectStoreClient, "putObject">;
  now?: string;
}): Promise<
  | { ok: true; metadata: ProjectIconMetadata }
  | { ok: false; error: "empty_image" | "too_large" | "invalid_image" | "project_not_found" }
> {
  if (input.buffer.length === 0) return { ok: false, error: "empty_image" };
  if (input.buffer.length > MAX_PROJECT_ICON_UPLOAD_BYTES) return { ok: false, error: "too_large" };

  const contentType = detectSafeProjectIconFormat(input.buffer, input.contentTypeHint);
  if (!contentType) return { ok: false, error: "invalid_image" };

  const existing = await input.store.getProjectIconMetadata(input.project_id);
  if (!existing) return { ok: false, error: "project_not_found" };

  const objectKey = buildProjectIconObjectKey(input.project_id);
  await input.objectStoreWriter.putObject({
    key: objectKey,
    body: input.buffer,
    contentType
  });

  const saved = await input.store.saveProjectIconMetadata({
    project_id: input.project_id,
    icon_object_key: objectKey,
    icon_content_type: contentType,
    icon_source: "custom",
    icon_updated_at: nextMonotonicIsoTimestamp(existing.icon_updated_at, input.now)
  });

  if (!saved) return { ok: false, error: "project_not_found" };
  return { ok: true, metadata: saved };
}

export async function removeProjectIcon(input: {
  project_id: string;
  store: ProjectIconMetadataStore;
  objectStoreWriter: Pick<ObjectStoreClient, "deleteObject">;
  now?: string;
}): Promise<ProjectIconMetadata | null> {
  const existing = await input.store.getProjectIconMetadata(input.project_id);
  if (!existing) return null;

  if (existing.icon_object_key !== null && input.objectStoreWriter.deleteObject) {
    await input.objectStoreWriter
      .deleteObject({ key: existing.icon_object_key })
      .catch(() => undefined);
  }

  return input.store.clearProjectIconMetadata({
    project_id: input.project_id,
    icon_updated_at: nextMonotonicIsoTimestamp(existing.icon_updated_at, input.now)
  });
}
