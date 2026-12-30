import type { DebugBundleNodeInitConfig } from "@debugbundle/sdk-node";

const MAX_DOGFOOD_ACK_BYTES = 256 * 1024;
const MAX_DOGFOOD_RETRY_AFTER_MS = 5 * 60 * 1000;
const DEFAULT_DOGFOOD_TIMEOUT_MS = 5_000;

function parseDogfoodRetryAfterMs(header: string | null | undefined): number | undefined {
  if (!header || header.trim().length === 0) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) {
    return Math.min(MAX_DOGFOOD_RETRY_AFTER_MS, Math.max(0, seconds * 1_000));
  }
  const parsed = Date.parse(header);
  return Number.isNaN(parsed)
    ? undefined
    : Math.min(MAX_DOGFOOD_RETRY_AFTER_MS, Math.max(0, parsed - Date.now()));
}

async function readBoundedDogfoodText(response: Response): Promise<string | undefined> {
  const contentLengthHeader =
    typeof response.headers?.get === "function" ? response.headers.get("content-length") : null;
  if (contentLengthHeader !== null) {
    const declared = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declared) && declared > MAX_DOGFOOD_ACK_BYTES) {
      await response.body?.cancel?.().catch(() => undefined);
      return undefined;
    }
  }

  if (
    response.body !== null &&
    response.body !== undefined &&
    typeof response.body.getReader === "function"
  ) {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let overflowed = false;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value === undefined) continue;
        totalBytes += value.byteLength;
        if (totalBytes > MAX_DOGFOOD_ACK_BYTES) {
          overflowed = true;
          await reader.cancel().catch(() => undefined);
          return undefined;
        }
        chunks.push(value);
      }
      if (chunks.length === 0) return undefined;
      return Buffer.concat(chunks, totalBytes).toString("utf8");
    } catch {
      if (!overflowed) {
        await reader.cancel().catch(() => undefined);
      }
      return undefined;
    } finally {
      reader.releaseLock();
    }
  }

  if (typeof response.text !== "function") return undefined;
  try {
    const raw = await response.text();
    if (!raw || Buffer.byteLength(raw, "utf8") > MAX_DOGFOOD_ACK_BYTES) return undefined;
    return raw;
  } catch {
    return undefined;
  }
}

async function readDogfoodResponseBody(response: Response): Promise<unknown> {
  const raw = await readBoundedDogfoodText(response);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

export function createHostedDogfoodingTransport(
  projectToken: string,
  fetchImpl: typeof fetch = globalThis.fetch
): NonNullable<DebugBundleNodeInitConfig["transport"]> {
  return async (request) => {
    const controller = new AbortController();
    const timeoutMs =
      typeof request.timeout_ms === "number" &&
      Number.isFinite(request.timeout_ms) &&
      request.timeout_ms > 0
        ? request.timeout_ms
        : DEFAULT_DOGFOOD_TIMEOUT_MS;
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    timeout.unref?.();

    try {
      const response = await fetchImpl(request.endpoint, {
        method: "POST",
        headers: {
          ...request.headers,
          Authorization: `Bearer ${projectToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ events: request.events }),
        signal: controller.signal
      });
      const retryAfterMs =
        typeof response.headers?.get === "function"
          ? parseDogfoodRetryAfterMs(response.headers.get("Retry-After"))
          : undefined;
      const body = await readDogfoodResponseBody(response);

      return {
        status: response.status,
        ...(body === undefined ? {} : { body }),
        ...(retryAfterMs === undefined ? {} : { retry_after_ms: retryAfterMs })
      };
    } finally {
      clearTimeout(timeout);
      controller.abort();
    }
  };
}
