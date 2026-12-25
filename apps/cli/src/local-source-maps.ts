import { readdir, readFile, stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

const MAX_SOURCE_MAP_BYTES = 25 * 1024 * 1024;
const MAX_SCAN_DEPTH = 4;
const MAX_SCAN_ENTRIES = 500;
const DEFAULT_SOURCE_MAP_DIRS = ["dist", "build", ".next/static"];

const BASE64_VLQ_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_VLQ_MAP = new Map<string, number>(
  [...BASE64_VLQ_CHARS].map((ch, index) => [ch, index])
);

type SourceMapV3 = {
  version: 3;
  sources: string[];
  names?: string[];
  mappings: string;
  sourceRoot?: string;
};

type DecodedSegment = {
  genCol: number;
  sourceIdx: number;
  origLine: number;
  origCol: number;
  nameIdx: number | null;
};

export type ResolvedSourcePosition = {
  source: string;
  line: number;
  column: number;
  name: string | null;
  map_file: string;
};

function decodeVlqValue(input: string, start: number): { value: number; next: number } | null {
  let result = 0;
  let shift = 0;
  let index = start;

  while (index < input.length) {
    const digit = BASE64_VLQ_MAP.get(input[index]!);
    if (digit === undefined) return null;
    index += 1;
    const continuation = (digit & 32) !== 0;
    result += (digit & 31) << shift;
    shift += 5;
    if (!continuation) {
      const isNegative = (result & 1) === 1;
      const magnitude = result >> 1;
      return { value: isNegative ? -magnitude : magnitude, next: index };
    }
  }
  return null;
}

function decodeMappingsLine(
  lineText: string,
  state: { sourceIdx: number; origLine: number; origCol: number; nameIdx: number }
): DecodedSegment[] {
  if (lineText.length === 0) return [];
  const segments: DecodedSegment[] = [];
  let genCol = 0;
  let cursor = 0;

  while (cursor < lineText.length) {
    if (lineText[cursor] === ",") {
      cursor += 1;
      continue;
    }
    const colDelta = decodeVlqValue(lineText, cursor);
    if (colDelta === null) break;
    genCol += colDelta.value;
    cursor = colDelta.next;

    if (cursor >= lineText.length || lineText[cursor] === ",") {
      continue;
    }

    const srcDelta = decodeVlqValue(lineText, cursor);
    if (srcDelta === null) break;
    state.sourceIdx += srcDelta.value;
    cursor = srcDelta.next;

    const lineDelta = decodeVlqValue(lineText, cursor);
    if (lineDelta === null) break;
    state.origLine += lineDelta.value;
    cursor = lineDelta.next;

    const origColDelta = decodeVlqValue(lineText, cursor);
    if (origColDelta === null) break;
    state.origCol += origColDelta.value;
    cursor = origColDelta.next;

    let nameIdx: number | null = null;
    if (cursor < lineText.length && lineText[cursor] !== ",") {
      const nameDelta = decodeVlqValue(lineText, cursor);
      if (nameDelta !== null) {
        state.nameIdx += nameDelta.value;
        nameIdx = state.nameIdx;
        cursor = nameDelta.next;
      }
    }

    segments.push({
      genCol,
      sourceIdx: state.sourceIdx,
      origLine: state.origLine,
      origCol: state.origCol,
      nameIdx
    });
  }
  return segments;
}

export function resolvePositionInSourceMap(
  map: SourceMapV3,
  lineOneBased: number,
  columnOneBased: number,
  mapFile: string
): ResolvedSourcePosition | null {
  if (map.version !== 3 || !Array.isArray(map.sources) || typeof map.mappings !== "string") {
    return null;
  }
  if (!Number.isInteger(lineOneBased) || lineOneBased < 1) return null;
  const targetLine = lineOneBased - 1;
  const targetCol = Math.max(0, (Number.isInteger(columnOneBased) ? columnOneBased : 1) - 1);

  const lines = map.mappings.split(";");
  if (targetLine >= lines.length) return null;

  const state = { sourceIdx: 0, origLine: 0, origCol: 0, nameIdx: 0 };
  let targetSegments: DecodedSegment[] = [];
  for (let i = 0; i <= targetLine; i += 1) {
    targetSegments = decodeMappingsLine(lines[i]!, state);
  }
  if (targetSegments.length === 0) return null;

  let best: DecodedSegment | null = null;
  for (const segment of targetSegments) {
    if (segment.genCol <= targetCol) {
      best = segment;
    } else {
      break;
    }
  }
  best ??= targetSegments[0] ?? null;
  if (best === null) return null;

  const rawSource = map.sources[best.sourceIdx];
  if (typeof rawSource !== "string" || rawSource.length === 0) return null;
  const sourceRoot = typeof map.sourceRoot === "string" && map.sourceRoot.length > 0 ? map.sourceRoot : "";
  const source = sourceRoot
    ? `${sourceRoot.replace(/\/+$/, "")}/${rawSource.replace(/^\/+/, "")}`
    : rawSource;
  const name =
    best.nameIdx !== null && Array.isArray(map.names) && typeof map.names[best.nameIdx] === "string"
      ? map.names[best.nameIdx]!
      : null;

  return {
    source,
    line: best.origLine + 1,
    column: best.origCol + 1,
    name,
    map_file: mapFile
  };
}

async function indexSourceMaps(searchDirs: string[]): Promise<Map<string, string>> {
  const index = new Map<string, string>();
  let visited = 0;

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > MAX_SCAN_DEPTH || visited >= MAX_SCAN_ENTRIES) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (visited >= MAX_SCAN_ENTRIES) return;
      visited += 1;
      if (entry.isSymbolicLink()) continue;
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        await walk(fullPath, depth + 1);
      } else if (entry.isFile() && entry.name.endsWith(".map")) {
        const key = entry.name.slice(0, -".map".length);
        if (!index.has(key)) {
          index.set(key, fullPath);
        }
      }
    }
  }

  for (const dir of searchDirs) {
    await walk(dir, 0);
  }
  return index;
}

function extractAssetBasename(filePath: string): string | null {
  const cleaned = filePath.split("?")[0]?.split("#")[0]?.trim() ?? "";
  if (cleaned.length === 0) return null;
  const base = basename(cleaned);
  return base.length > 0 ? base : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Resolves minified stack frames inside a bundle or incident context record using local `.map`
 * files strictly at display time without mutating stored BundleV1 artifacts.
 */
export async function resolveLocalSourceMapsInPayload<T>(
  payload: T,
  options: { cwd?: string; sourceMapsDir?: string } = {}
): Promise<T> {
  const cwd = options.cwd ?? process.cwd();
  const searchDirs =
    options.sourceMapsDir !== undefined
      ? [resolve(cwd, options.sourceMapsDir)]
      : DEFAULT_SOURCE_MAP_DIRS.map((dir) => resolve(cwd, dir));

  const mapIndex = await indexSourceMaps(searchDirs);
  if (mapIndex.size === 0) return payload;

  const parsedMapCache = new Map<string, SourceMapV3 | null>();
  async function loadMap(mapFile: string): Promise<SourceMapV3 | null> {
    if (parsedMapCache.has(mapFile)) return parsedMapCache.get(mapFile)!;
    try {
      const info = await stat(mapFile);
      if (!info.isFile() || info.size > MAX_SOURCE_MAP_BYTES) {
        parsedMapCache.set(mapFile, null);
        return null;
      }
      const parsed = JSON.parse(await readFile(mapFile, "utf8")) as unknown;
      if (
        isRecord(parsed) &&
        parsed["version"] === 3 &&
        Array.isArray(parsed["sources"]) &&
        typeof parsed["mappings"] === "string"
      ) {
        const valid = parsed as unknown as SourceMapV3;
        parsedMapCache.set(mapFile, valid);
        return valid;
      }
    } catch {
      /* Ignore unreadable or malformed local source maps. */
    }
    parsedMapCache.set(mapFile, null);
    return null;
  }

  async function resolveFrame(frame: Record<string, unknown>): Promise<Record<string, unknown>> {
    const file = typeof frame["file"] === "string" ? frame["file"] : null;
    const line = typeof frame["line"] === "number" ? frame["line"] : null;
    const column = typeof frame["column"] === "number" ? frame["column"] : 1;
    if (file === null || line === null) return frame;
    const assetName = extractAssetBasename(file);
    if (assetName === null) return frame;
    const mapFile = mapIndex.get(assetName);
    if (mapFile === undefined) return frame;
    const map = await loadMap(mapFile);
    if (map === null) return frame;
    const resolved = resolvePositionInSourceMap(map, line, column, mapFile);
    if (resolved === null) return frame;
    return {
      ...frame,
      source_map: resolved
    };
  }

  async function enrichBundle(bundle: Record<string, unknown>): Promise<Record<string, unknown>> {
    const context = isRecord(bundle["context"]) ? bundle["context"] : null;
    const error = context !== null && isRecord(context["error"]) ? context["error"] : null;
    const evidence = error !== null && isRecord(error["exception_evidence"]) ? error["exception_evidence"] : null;
    if (evidence === null || !Array.isArray(evidence["nodes"])) return bundle;

    let changed = false;
    const rawNodes: unknown[] = evidence["nodes"];
    const resolvedNodes = await Promise.all(
      rawNodes.map(async (node): Promise<unknown> => {
        if (!isRecord(node) || !Array.isArray(node["frames"])) return node;
        const rawFrames: unknown[] = node["frames"];
        const nextFrames = await Promise.all(
          rawFrames.map(async (frame): Promise<unknown> => {
            if (!isRecord(frame)) return frame;
            const resolved = await resolveFrame(frame);
            if (resolved !== frame) changed = true;
            return resolved;
          })
        );
        return { ...node, frames: nextFrames };
      })
    );

    if (!changed) return bundle;
    return {
      ...bundle,
      context: {
        ...context,
        error: {
          ...error,
          exception_evidence: {
            ...evidence,
            nodes: resolvedNodes
          }
        }
      }
    };
  }

  if (!isRecord(payload)) return payload;

  if (typeof payload["bundle_version"] === "number") {
    return (await enrichBundle(payload)) as T;
  }

  if (isRecord(payload["bundle"]) && isRecord(payload["bundle"]["body"])) {
    const enrichedBody = await enrichBundle(payload["bundle"]["body"]);
    if (enrichedBody === payload["bundle"]["body"]) return payload;
    return {
      ...payload,
      bundle: {
        ...payload["bundle"],
        body: enrichedBody
      }
    } as T;
  }

  return payload;
}
