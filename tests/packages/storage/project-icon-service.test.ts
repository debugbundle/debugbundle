import { describe, expect, it, vi } from "vitest";

import {
  buildProjectIconUrl,
  extractProjectWebsiteDomain,
  MAX_PROJECT_ICON_UPLOAD_BYTES,
  normalizeProjectWebsiteUrl
} from "../../../packages/shared-types/src/index.js";
import {
  detectSafeProjectIconFormat,
  extractFaviconCandidatesFromHtml,
  fetchAndSaveProjectFavicon,
  removeProjectIcon,
  resolveProjectSiteFavicon,
  saveCustomProjectIcon,
  type ProjectIconMetadata,
  type ProjectIconMetadataStore
} from "../../../packages/storage/src/project-icon-service.js";

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
]);
const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const VALID_GIF = Buffer.from("GIF89a\x01\x00\x01\x00", "latin1");
const VALID_WEBP = Buffer.from("RIFF\x10\x00\x00\x00WEBPVP8 ", "latin1");
const VALID_ICO = Buffer.from([0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x10, 0x10]);

function createInMemoryIconStore(initial: ProjectIconMetadata | null): ProjectIconMetadataStore & {
  current: ProjectIconMetadata | null;
} {
  const state = { current: initial ? { ...initial } : null };
  return {
    get current() {
      return state.current;
    },
    set current(value: ProjectIconMetadata | null) {
      state.current = value;
    },
    async getProjectIconMetadata(projectId: string) {
      if (!state.current || state.current.project_id !== projectId) return null;
      return { ...state.current };
    },
    async saveProjectIconMetadata(input) {
      if (!state.current || state.current.project_id !== input.project_id) return null;
      state.current = {
        ...state.current,
        icon_object_key: input.icon_object_key,
        icon_content_type: input.icon_content_type,
        icon_source: input.icon_source,
        icon_updated_at: input.icon_updated_at
      };
      return { ...state.current };
    },
    async clearProjectIconMetadata(input) {
      if (!state.current || state.current.project_id !== input.project_id) return null;
      state.current = {
        ...state.current,
        icon_object_key: null,
        icon_content_type: null,
        icon_source: null,
        icon_updated_at: input.icon_updated_at
      };
      return { ...state.current };
    }
  };
}

describe("project website URL normalization and icon helpers", () => {
  it("normalizes bare domains and valid public URLs while stripping fragments", () => {
    expect(normalizeProjectWebsiteUrl("example.com")).toBe("https://example.com");
    expect(normalizeProjectWebsiteUrl("  https://app.example.com/  ")).toBe(
      "https://app.example.com"
    );
    expect(normalizeProjectWebsiteUrl("https://app.example.com/dashboard?tab=1#top")).toBe(
      "https://app.example.com/dashboard?tab=1"
    );
    expect(extractProjectWebsiteDomain("https://Sub.Example.com/login")).toBe("sub.example.com");
    expect(buildProjectIconUrl("proj_1", "2026-12-22T00:00:00.000Z")).toBe(
      `/v1/projects/proj_1/icon?v=${Date.parse("2026-12-22T00:00:00.000Z")}`
    );
    expect(buildProjectIconUrl("proj_1", null)).toBe("/v1/projects/proj_1/icon");
  });

  it("rejects dangerous schemes, credentials, custom ports, localhost, internal names, and IP literals", () => {
    for (const badUrl of [
      "",
      "   ",
      "javascript:alert(1)",
      "ftp://example.com",
      "file:///etc/passwd",
      "https://user:pass@example.com",
      "https://example.com:8443",
      "http://localhost",
      "https://api.localhost",
      "https://service.local",
      "https://metadata.internal",
      "http://127.0.0.1",
      "http://169.254.169.254/latest/meta-data",
      "http://[::1]/",
      "intranet",
      `https://example.com/${"a".repeat(2100)}`
    ]) {
      expect(normalizeProjectWebsiteUrl(badUrl), badUrl).toBeNull();
    }
  });

  it("validates raster image magic bytes strictly and rejects SVG, HTML, XML, and spoofed files", () => {
    expect(detectSafeProjectIconFormat(VALID_PNG)).toBe("image/png");
    expect(detectSafeProjectIconFormat(VALID_JPEG)).toBe("image/jpeg");
    expect(detectSafeProjectIconFormat(VALID_GIF)).toBe("image/gif");
    expect(detectSafeProjectIconFormat(VALID_WEBP)).toBe("image/webp");
    expect(detectSafeProjectIconFormat(VALID_ICO)).toBe("image/x-icon");

    expect(
      detectSafeProjectIconFormat(
        Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"),
        "image/png"
      )
    ).toBeNull();
    expect(
      detectSafeProjectIconFormat(Buffer.from("<!doctype html><html></html>"), "image/png")
    ).toBeNull();
    expect(
      detectSafeProjectIconFormat(Buffer.from("<?xml version='1.0'?>"), "image/x-icon")
    ).toBeNull();
    expect(detectSafeProjectIconFormat(VALID_PNG, "image/svg+xml")).toBeNull();
    expect(detectSafeProjectIconFormat(Buffer.from("hello world"), "image/png")).toBeNull();
  });

  it("ranks HTML <head> favicon candidates, skips SVG/mask-icon, and honors <base href>", () => {
    const inlinePng = `data:image/png;base64,${VALID_PNG.toString("base64")}`;
    const html = `<!doctype html>
      <html>
        <head>
          <base href="https://cdn.example.com/assets/" />
          <link rel="mask-icon" href="/safari-pinned-tab.svg" color="#000" />
          <link rel="icon" type="image/svg+xml" href="/logo.svg" />
          <link rel="shortcut icon" href="favicon.ico" sizes="16x16" />
          <link rel="icon" type="image/png" sizes="32x32" href="icon-32.png" />
          <link rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon.png" />
          <link rel="icon" type="image/png" sizes="128x128" href="${inlinePng}" />
          <link rel="icon" href="http://127.0.0.1/ssrf.png" />
        </head>
        <body><link rel="icon" href="/ignored-in-body.png" /></body>
      </html>`;

    const candidates = extractFaviconCandidatesFromHtml(html, "https://app.example.com/");
    expect(candidates.map((c) => c.url)).not.toContain(
      "https://cdn.example.com/safari-pinned-tab.svg"
    );
    expect(candidates.map((c) => c.url)).not.toContain("https://cdn.example.com/logo.svg");
    expect(candidates.map((c) => c.url)).not.toContain("http://127.0.0.1/ssrf.png");
    expect(candidates.map((c) => c.url)).not.toContain(
      "https://cdn.example.com/ignored-in-body.png"
    );
    expect(candidates[0]?.url).toBe("https://cdn.example.com/assets/apple-touch-icon.png");
    expect(candidates[1]?.url).toBe(inlinePng);
  });
});

describe("project favicon two-stage resolver and storage lifecycle", () => {
  it("uses Google S2 first and skips direct scraping when Google succeeds", async () => {
    const googleFetcher = vi.fn(
      async () =>
        new Response(VALID_PNG, {
          status: 200,
          headers: { "content-type": "image/png" }
        })
    ) as unknown as typeof fetch;
    const directFetcher = vi.fn(async () => new Response("unexpected", { status: 500 }));

    const resolved = await resolveProjectSiteFavicon("https://acme.example.com", {
      googleFetcher,
      directFetcher
    });

    expect(resolved).toEqual({ buffer: VALID_PNG, contentType: "image/png" });
    expect(googleFetcher).toHaveBeenCalledTimes(1);
    expect(String((googleFetcher as ReturnType<typeof vi.fn>).mock.calls[0]?.[0])).toContain(
      "https://www.google.com/s2/favicons?domain=acme.example.com&sz=128"
    );
    expect(directFetcher).not.toHaveBeenCalled();
  });

  it("falls back to direct HTML <head> scraping when Google S2 returns 404", async () => {
    const googleFetcher = vi.fn(
      async () =>
        new Response(VALID_PNG, {
          status: 404,
          headers: { "content-type": "image/png" }
        })
    ) as unknown as typeof fetch;
    const directFetcher = vi.fn(async (url: string) => {
      if (url === "https://fresh.example.com/") {
        return new Response(
          '<html><head><link rel="apple-touch-icon" sizes="180x180" href="/brand-icon.png"></head></html>',
          { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }
        );
      }
      if (url === "https://fresh.example.com/brand-icon.png") {
        return new Response(VALID_PNG, { status: 200, headers: { "content-type": "image/png" } });
      }
      return new Response(null, { status: 404 });
    });

    const resolved = await resolveProjectSiteFavicon("https://fresh.example.com/", {
      googleFetcher,
      directFetcher
    });

    expect(resolved).toEqual({ buffer: VALID_PNG, contentType: "image/png" });
    expect(directFetcher).toHaveBeenCalledWith(
      "https://fresh.example.com/brand-icon.png",
      expect.objectContaining({ method: "GET", redirect: "manual" })
    );
  });

  it("falls back to common root favicon paths when HTML has no link tags", async () => {
    const googleFetcher = vi.fn(
      async () => new Response(null, { status: 404 })
    ) as unknown as typeof fetch;
    const directFetcher = vi.fn(async (url: string) => {
      if (url === "https://minimal.example.com/") {
        return new Response("<html><head><title>Minimal</title></head></html>", {
          status: 200,
          headers: { "content-type": "text/html" }
        });
      }
      if (url === "https://minimal.example.com/favicon.ico") {
        return new Response(VALID_ICO, {
          status: 200,
          headers: { "content-type": "image/x-icon" }
        });
      }
      return new Response(null, { status: 404 });
    });

    const resolved = await resolveProjectSiteFavicon("https://minimal.example.com/", {
      googleFetcher,
      directFetcher
    });

    expect(resolved).toEqual({ buffer: VALID_ICO, contentType: "image/x-icon" });
  });

  it("blocks SEC-27 SSRF redirects to private or metadata destinations", async () => {
    const googleFetcher = vi.fn(
      async () => new Response(null, { status: 404 })
    ) as unknown as typeof fetch;
    const directFetcher = vi.fn(async (url: string) => {
      if (url === "https://redirect.example.com/") {
        return new Response(null, {
          status: 302,
          headers: { location: "http://169.254.169.254/latest/meta-data/" }
        });
      }
      return new Response(null, { status: 404 });
    });

    const resolved = await resolveProjectSiteFavicon("https://redirect.example.com/", {
      googleFetcher,
      directFetcher
    });

    expect(resolved).toBeNull();
    for (const call of directFetcher.mock.calls) {
      expect(String(call[0])).not.toContain("169.254.169.254");
    }
  });

  it("saves auto-fetched favicon, protects custom icons from races, and handles upload/remove", async () => {
    const store = createInMemoryIconStore({
      project_id: "proj_1",
      website_url: "https://acme.example.com",
      icon_object_key: null,
      icon_content_type: null,
      icon_source: null,
      icon_updated_at: null
    });
    const putObject = vi.fn().mockResolvedValue(undefined);
    const deleteObject = vi.fn().mockResolvedValue(undefined);

    const autoResult = await fetchAndSaveProjectFavicon({
      project_id: "proj_1",
      website_url: "https://acme.example.com",
      store,
      objectStoreWriter: { putObject, deleteObject },
      now: "2026-12-22T10:00:00.000Z",
      fetchOptions: {
        googleFetcher: vi.fn(
          async () =>
            new Response(VALID_PNG, {
              status: 200,
              headers: { "content-type": "image/png" }
            })
        ) as unknown as typeof fetch
      }
    });
    expect(autoResult.saved).toBe(true);
    expect(store.current).toMatchObject({
      icon_object_key: "project-icons/proj_1/icon",
      icon_content_type: "image/png",
      icon_source: "favicon",
      icon_updated_at: "2026-12-22T10:00:00.000Z"
    });
    expect(putObject).toHaveBeenCalledWith({
      key: "project-icons/proj_1/icon",
      body: VALID_PNG,
      contentType: "image/png"
    });

    // Reject oversized & invalid custom uploads before touching S3
    const oversized = await saveCustomProjectIcon({
      project_id: "proj_1",
      buffer: Buffer.alloc(MAX_PROJECT_ICON_UPLOAD_BYTES + 1),
      store,
      objectStoreWriter: { putObject }
    });
    expect(oversized).toEqual({ ok: false, error: "too_large" });

    const spoofedSvg = await saveCustomProjectIcon({
      project_id: "proj_1",
      buffer: Buffer.from("<svg></svg>"),
      contentTypeHint: "image/png",
      store,
      objectStoreWriter: { putObject }
    });
    expect(spoofedSvg).toEqual({ ok: false, error: "invalid_image" });

    // Valid custom upload
    const uploaded = await saveCustomProjectIcon({
      project_id: "proj_1",
      buffer: VALID_WEBP,
      contentTypeHint: "image/webp",
      store,
      objectStoreWriter: { putObject },
      now: "2026-12-22T10:00:00.000Z"
    });
    expect(uploaded.ok).toBe(true);
    expect(store.current?.icon_source).toBe("custom");
    expect(store.current?.icon_content_type).toBe("image/webp");
    // Monotonic timestamp advances even when called within the same ms
    expect(Date.parse(store.current!.icon_updated_at!)).toBeGreaterThan(
      Date.parse("2026-12-22T10:00:00.000Z")
    );

    // Background fetch must NEVER clobber a custom icon when replaceCustom is false
    const bgAttempt = await fetchAndSaveProjectFavicon({
      project_id: "proj_1",
      website_url: "https://acme.example.com",
      store,
      objectStoreWriter: { putObject, deleteObject },
      replaceCustom: false,
      fetchOptions: {
        googleFetcher: vi.fn(
          async () =>
            new Response(VALID_PNG, {
              status: 200,
              headers: { "content-type": "image/png" }
            })
        ) as unknown as typeof fetch
      }
    });
    expect(bgAttempt.saved).toBe(false);
    expect(store.current?.icon_source).toBe("custom");
    expect(store.current?.icon_content_type).toBe("image/webp");

    // Explicit refresh with preserveExistingOnMiss keeps existing icon when site returns 404
    const failedRefresh = await fetchAndSaveProjectFavicon({
      project_id: "proj_1",
      website_url: "https://acme.example.com",
      store,
      objectStoreWriter: { putObject, deleteObject },
      replaceCustom: true,
      preserveExistingOnMiss: true,
      fetchOptions: {
        googleFetcher: vi.fn(
          async () => new Response(null, { status: 404 })
        ) as unknown as typeof fetch,
        directFetcher: vi.fn(async () => new Response(null, { status: 404 }))
      }
    });
    expect(failedRefresh.saved).toBe(false);
    expect(store.current?.icon_source).toBe("custom");
    expect(deleteObject).not.toHaveBeenCalled();

    // Remove deletes S3 object and clears metadata while advancing icon_updated_at
    const removed = await removeProjectIcon({
      project_id: "proj_1",
      store,
      objectStoreWriter: { deleteObject }
    });
    expect(deleteObject).toHaveBeenCalledWith({ key: "project-icons/proj_1/icon" });
    expect(removed).toMatchObject({
      icon_object_key: null,
      icon_content_type: null,
      icon_source: null
    });
    expect(removed?.icon_updated_at).not.toBeNull();
  });

  it("handles mid-stream HTML body read failures without throwing", async () => {
    const store = createInMemoryIconStore(null);
    const putObject = vi.fn().mockResolvedValue(undefined);
    const deleteObject = vi.fn().mockResolvedValue(undefined);
    let sentChunk = false;
    const failingStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (!sentChunk) {
          sentChunk = true;
          controller.enqueue(new TextEncoder().encode("<html><head>"));
          return;
        }
        controller.error(new TypeError("terminated"));
      }
    });

    const result = await fetchAndSaveProjectFavicon({
      project_id: "proj_stream_err",
      website_url: "https://stream-err.example.com",
      store,
      objectStoreWriter: { putObject, deleteObject },
      replaceCustom: true,
      fetchOptions: {
        googleFetcher: vi.fn(
          async () => new Response(null, { status: 404 })
        ) as unknown as typeof fetch,
        directFetcher: vi.fn(
          async () =>
            new Response(failingStream, {
              status: 200,
              headers: { "content-type": "text/html" }
            })
        ) as unknown as typeof fetch
      }
    });

    expect(result.saved).toBe(false);
    expect(putObject).not.toHaveBeenCalled();
  });
});
