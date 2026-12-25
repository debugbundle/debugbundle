import { parseNormalizedStackFrames } from "../../shared-types/src/stack-frames.js";

const PREFIXED_ID_SEGMENT_PATTERN =
  /^(?:cus|ord|usr|user|inv|pi|ch|sub|sess|tok|req|evt|job|msg|acct|org|proj|bnd|inc|chk|sec|txn|pay|pm|si|cs|seti|prod|price)_[A-Za-z0-9]{4,}$/i;
const SHORT_HEX_ID_SEGMENT_PATTERN = /^[0-9a-f]{8,23}$/i;
const ISO_DATE_SEGMENT_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const V5_IPV6_PATTERN = /\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}\b/gi;
const V5_ISO_OFFSET_TIMESTAMP_PATTERN =
  /\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?\b/g;
const V5_ATTEMPT_PATTERN = /\b(attempt|retry|try)\s+\d+(\s+(?:of|\/)\s+\d+)?\b/gi;

// Cross-engine JS null/undefined dereference normalization (V8 / WebKit / Gecko).
const JS_NULL_DEREF_PATTERNS: readonly RegExp[] = [
  /^Cannot read properties of (?:undefined|null)(?: \(reading ['"][^'"]*['"]\))?$/i,
  /^Cannot read property ['"][^'"]*['"] of (?:undefined|null)$/i,
  /^(?:undefined|null) is not an object \(evaluating ['"][^'"]*['"]\)$/i,
  /^can't access property ['"][^'"]*['"], .+ is (?:undefined|null)$/i,
  /^.+ is (?:undefined|null)$/i
];

// Vite / Webpack / Next.js / Parcel content-hashed asset filenames (e.g. `index-CyAI93cJ.js`, `app.a1b2c3d4.css`).
const BUILD_HASH_IN_FILENAME_PATTERN =
  /([._-])(?:[0-9a-f]{7,32}|(?=[A-Za-z0-9_-]{7,16}\.)(?=[A-Za-z0-9_-]*[A-Z])(?=[A-Za-z0-9_-]*[a-z])(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{7,16})(\.(?:m?js|cjs|css|mjs|map))(?=$|[/?#:)\s])/g;

export function isV5DynamicRouteSegment(segment: string): boolean {
  return (
    PREFIXED_ID_SEGMENT_PATTERN.test(segment) ||
    SHORT_HEX_ID_SEGMENT_PATTERN.test(segment) ||
    ISO_DATE_SEGMENT_PATTERN.test(segment)
  );
}

export function stripAssetBuildHashes(value: string): string {
  return value.replace(BUILD_HASH_IN_FILENAME_PATTERN, "$1{hash}$2");
}

export function normalizeV5ScalarTokens(message: string): string {
  return message
    .replace(V5_ISO_OFFSET_TIMESTAMP_PATTERN, "{dynamic}")
    .replace(V5_IPV6_PATTERN, "{dynamic}")
    .replace(V5_ATTEMPT_PATTERN, "$1 {dynamic}");
}

export function normalizeCrossEngineJsMessage(errorType: string | null, message: string): string {
  if (errorType?.toLowerCase() === "typeerror") {
    const trimmed = message.trim();
    if (JS_NULL_DEREF_PATTERNS.some((pattern) => pattern.test(trimmed))) {
      return "Cannot read property of null/undefined";
    }
  }
  return message;
}

function normalizeFrameFilePath(file: string): string {
  let clean = file.trim().replace(/\\/g, "/");
  // Strip query strings / fragments and collapse asset build hashes.
  clean = clean.split(/[?#]/, 1)[0] ?? clean;
  clean = stripAssetBuildHashes(clean);
  // Strip absolute host/container prefix down to the repo/app-relative tail when recognizable.
  const appRootMatch =
    /\/((?:src|app|srv|packages|lib|pages|routes|cmd|internal|api|server|client|components|features|modules|controllers|services|handlers|views|models|utils)\/.+)$/i.exec(
      clean
    );
  if (appRootMatch !== null) {
    return appRootMatch[1]!;
  }
  if (/^https?:\/\//i.test(clean)) {
    try {
      const parsed = new URL(clean);
      return `${parsed.hostname.toLowerCase()}${stripAssetBuildHashes(parsed.pathname)}`;
    } catch {
      return clean;
    }
  }
  return clean;
}

/**
 * Extracts stable, line-number-free, build-hash-free application frames across
 * all supported runtimes (V8, WebKit/Safari, Gecko/Firefox, Python, PHP, Ruby,
 * Go, Java/Kotlin, .NET, Rust, Swift) for `v5` fingerprinting.
 */
export function selectCrossRuntimeTopFrames(
  stack: string,
  runtime = "unknown",
  limit = 5
): string[] {
  const normalizedStack = stack.replace(/\\n/g, "\n").replace(/\r\n/g, "\n");
  const parsed = parseNormalizedStackFrames(normalizedStack, runtime);
  const stableFrames: string[] = [];

  for (const frame of parsed.frames) {
    if (frame.classification === "sdk" || frame.classification === "framework") {
      continue;
    }
    const fn = frame.function?.trim() || "<anonymous>";
    const file = frame.file !== null ? normalizeFrameFilePath(frame.file) : null;
    const signature = file !== null ? `${fn}@${file}` : fn;
    if (signature.length > 0 && !stableFrames.includes(signature)) {
      stableFrames.push(signature);
      if (stableFrames.length >= limit) {
        break;
      }
    }
  }

  return stableFrames;
}
