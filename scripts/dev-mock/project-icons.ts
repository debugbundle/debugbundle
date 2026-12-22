import { deflateSync } from "node:zlib";
import {
  buildProjectIconUrl,
  MAX_PROJECT_ICON_UPLOAD_BYTES
} from "../../packages/shared-types/src/index.js";
import { detectSafeProjectIconFormat } from "../../packages/storage/src/project-icon-service.js";
import type { MockResponse } from "./api.js";
import type { MockRecord } from "./fixtures.js";

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = CRC32_TABLE[(crc ^ buffer[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const typeBytes = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([length, crcInput, crcBuf]);
}

type Rgb = readonly [number, number, number];
type GlyphStyle = "bag" | "grid" | "diamond" | "bars";

const PALETTES: ReadonlyArray<{ bg: Rgb; accent: Rgb; glyph: GlyphStyle }> = [
  { bg: [16, 133, 94], accent: [20, 168, 120], glyph: "bag" },
  { bg: [49, 86, 211], accent: [77, 118, 240], glyph: "grid" },
  { bg: [217, 107, 29], accent: [238, 134, 54], glyph: "diamond" },
  { bg: [124, 58, 237], accent: [148, 86, 248], glyph: "bars" },
  { bg: [14, 116, 144], accent: [22, 152, 184], glyph: "diamond" }
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function isInsideGlyph(glyph: GlyphStyle, x: number, y: number, size: number): boolean {
  const nx = x / size;
  const ny = y / size;

  if (glyph === "bag") {
    const body = nx >= 0.25 && nx <= 0.75 && ny >= 0.36 && ny <= 0.78;
    const handleOuter =
      Math.hypot(nx - 0.5, ny - 0.36) <= 0.16 &&
      Math.hypot(nx - 0.5, ny - 0.36) >= 0.095 &&
      ny <= 0.38;
    const cutout = nx >= 0.37 && nx <= 0.63 && ny >= 0.48 && ny <= 0.55;
    return (body && !cutout) || handleOuter;
  }

  if (glyph === "grid") {
    const c1 = nx >= 0.22 && nx <= 0.45;
    const c2 = nx >= 0.55 && nx <= 0.78;
    const r1 = ny >= 0.22 && ny <= 0.45;
    const r2 = ny >= 0.55 && ny <= 0.78;
    return (c1 || c2) && (r1 || r2);
  }

  if (glyph === "diamond") {
    const dist = Math.abs(nx - 0.5) + Math.abs(ny - 0.5);
    return dist <= 0.31 && dist >= 0.12;
  }

  const bar1 = nx >= 0.23 && nx <= 0.36 && ny >= 0.46 && ny <= 0.78;
  const bar2 = nx >= 0.435 && nx <= 0.565 && ny >= 0.32 && ny <= 0.78;
  const bar3 = nx >= 0.64 && nx <= 0.77 && ny >= 0.22 && ny <= 0.78;
  return bar1 || bar2 || bar3;
}

/** Synthesize a deterministic 64×64 RGBA PNG logo for local dev-mock preview. */
export function buildSyntheticProjectIconPng(seed: string, paletteIndex?: number): Buffer {
  const size = 64;
  const palette = PALETTES[(paletteIndex ?? hashSeed(seed)) % PALETTES.length]!;
  const raw = Buffer.alloc(size * (1 + size * 4));

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter: None
    const t = y / (size - 1);
    const bgR = Math.round(palette.bg[0] * (1 - t) + palette.accent[0] * t);
    const bgG = Math.round(palette.bg[1] * (1 - t) + palette.accent[1] * t);
    const bgB = Math.round(palette.bg[2] * (1 - t) + palette.accent[2] * t);

    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      const inGlyph = isInsideGlyph(palette.glyph, x, y, size);
      raw[px] = inGlyph ? 255 : bgR;
      raw[px + 1] = inGlyph ? 255 : bgG;
      raw[px + 2] = inGlyph ? 255 : bgB;
      raw[px + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

const reply = (body: unknown, status = 200): MockResponse => ({ status, body });

export function createDevMockProjectIcons(projects: MockRecord[], isSignedIn: () => boolean) {
  const icons = new Map<string, { bytes: Buffer; contentType: string }>();
  let versionCounter = 1;

  function nextTimestamp(): string {
    return new Date(Date.now() + versionCounter++ * 1000).toISOString();
  }

  function applySyntheticIcon(
    project: MockRecord,
    source: "favicon" | "custom",
    paletteIndex?: number
  ): void {
    const projectId = String(project["project_id"]);
    const seed =
      typeof project["website_url"] === "string" && project["website_url"].length > 0
        ? project["website_url"]
        : typeof project["name"] === "string" && project["name"].length > 0
          ? project["name"]
          : projectId;
    const updatedAt = nextTimestamp();
    icons.set(projectId, {
      bytes: buildSyntheticProjectIconPng(seed, paletteIndex),
      contentType: "image/png"
    });
    project["icon_source"] = source;
    project["icon_updated_at"] = updatedAt;
    project["icon_url"] = buildProjectIconUrl(projectId, updatedAt);
    project["updated_at"] = updatedAt;
  }

  // Seed realistic demo icons on the first two projects while leaving the third on
  // initials fallback so both states can be previewed immediately in dev-mock.
  if (projects[0]) {
    applySyntheticIcon(projects[0], "favicon", 0);
  }
  if (projects[1]) {
    applySyntheticIcon(projects[1], "custom", 1);
  }
  if (projects[2]) {
    projects[2]["icon_source"] = null;
    projects[2]["icon_url"] = null;
    projects[2]["icon_updated_at"] = nextTimestamp();
  }

  function handle(method: string, path: string, payload?: unknown): MockResponse | undefined {
    const iconMatch = /^\/v1\/projects\/([^/]+)\/icon(\/refresh)?$/.exec(path);
    if (!iconMatch) return undefined;

    if (!isSignedIn()) return reply({ error: "unauthorized" }, 401);

    const projectId = iconMatch[1]!;
    const isRefresh = iconMatch[2] === "/refresh";
    const project = projects.find((row) => row["project_id"] === projectId);
    if (!project) return reply({ error: "mock_record_not_found" }, 404);

    if (method === "GET" && !isRefresh) {
      const stored = icons.get(projectId);
      if (!stored) return reply({ error: "project_icon_not_found" }, 404);
      return {
        status: 200,
        headers: {
          "content-type": stored.contentType,
          "x-content-type-options": "nosniff",
          "content-security-policy": "default-src 'none'; sandbox"
        },
        body: stored.bytes
      };
    }

    if (method === "POST" && !isRefresh) {
      if (!Buffer.isBuffer(payload) || payload.byteLength === 0) {
        return reply({ error: "invalid_project_icon" }, 400);
      }
      if (payload.byteLength > MAX_PROJECT_ICON_UPLOAD_BYTES) {
        return reply({ error: "project_icon_too_large" }, 413);
      }
      const detected = detectSafeProjectIconFormat(payload);
      if (detected === null) {
        return reply({ error: "invalid_project_icon" }, 400);
      }
      const updatedAt = nextTimestamp();
      icons.set(projectId, { bytes: Buffer.from(payload), contentType: detected });
      project["icon_source"] = "custom";
      project["icon_updated_at"] = updatedAt;
      project["icon_url"] = buildProjectIconUrl(projectId, updatedAt);
      project["updated_at"] = updatedAt;
      return reply({ project });
    }

    if (method === "POST" && isRefresh) {
      const websiteUrl =
        typeof project["website_url"] === "string" ? project["website_url"].trim() : "";
      if (!websiteUrl) {
        return reply({ error: "website_url_required" }, 400);
      }
      applySyntheticIcon(project, "favicon");
      return reply({ saved: true, project });
    }

    if (method === "DELETE" && !isRefresh) {
      icons.delete(projectId);
      const updatedAt = nextTimestamp();
      project["icon_source"] = null;
      project["icon_url"] = null;
      project["icon_updated_at"] = updatedAt;
      project["updated_at"] = updatedAt;
      return reply({ project });
    }

    return reply({ error: "mock_method_not_supported" }, 405);
  }

  return {
    handle,
    seedAutoIcon(project: MockRecord): void {
      if (typeof project["website_url"] === "string" && project["website_url"].trim().length > 0) {
        applySyntheticIcon(project, "favicon");
      }
    }
  };
}
