import { createHash } from "node:crypto";

import { buildUserAvatarObjectKey } from "./helpers.js";
import type { ObjectStoreClient, UserAvatarRecord } from "./types.js";

const MAX_AVATAR_BYTES = 512_000;
const DEFAULT_AVATAR_FETCH_TIMEOUT_MS = 5_000;
const ALLOWED_AVATAR_CONTENT_TYPES = new Set([
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp"
]);

export type UserAvatarSource = "github" | "gravatar";

export type ImportUserAvatarResult =
  | {
      ok: true;
      avatar: UserAvatarRecord;
    }
  | {
      ok: false;
      error: "fetch_failed" | "invalid_content_type" | "not_found" | "too_large" | "user_not_found";
    };

export interface UserAvatarStore {
  saveUserAvatar(input: {
    user_id: string;
    source: UserAvatarSource;
    object_key: string;
    content_type: string;
    updated_at: string;
  }): Promise<UserAvatarRecord | null>;
}

function normalizeAvatarContentType(value: string | null): string | null {
  if (value === null) {
    return null;
  }

  const normalized = value.split(";")[0]?.trim().toLowerCase() ?? "";
  return ALLOWED_AVATAR_CONTENT_TYPES.has(normalized) ? normalized : null;
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function buildGravatarAvatarUrl(email: string): string {
  const hash = createHash("md5").update(normalizeEmail(email), "utf8").digest("hex");
  return `https://www.gravatar.com/avatar/${hash}?d=404&s=256`;
}

export async function importUserAvatarFromUrl(input: {
  user_id: string;
  source: UserAvatarSource;
  url: string;
  store: UserAvatarStore;
  objectStoreWriter: Pick<ObjectStoreClient, "putObject">;
  fetchImplementation?: typeof fetch;
  timeoutMs?: number;
  now?: string;
}): Promise<ImportUserAvatarResult> {
  const fetchImplementation = input.fetchImplementation ?? fetch;
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    input.timeoutMs ?? DEFAULT_AVATAR_FETCH_TIMEOUT_MS
  );
  let body: Buffer;
  let contentType: string | null;
  try {
    const response = await fetchImplementation(input.url, {
      headers: {
        Accept: "image/*",
        "User-Agent": "debugbundle"
      },
      redirect: "follow",
      signal: controller.signal
    }).catch(() => null);

    if (response === null) {
      return { ok: false, error: "fetch_failed" };
    }

    if (response.status === 404) {
      void response.body?.cancel?.().catch(() => undefined);
      return { ok: false, error: "not_found" };
    }

    if (!response.ok) {
      void response.body?.cancel?.().catch(() => undefined);
      return { ok: false, error: "fetch_failed" };
    }

    const contentLengthHeader = response.headers.get("content-length");
    if (contentLengthHeader !== null) {
      const contentLength = Number.parseInt(contentLengthHeader, 10);
      if (Number.isFinite(contentLength) && contentLength > MAX_AVATAR_BYTES) {
        void response.body?.cancel?.().catch(() => undefined);
        return { ok: false, error: "too_large" };
      }
    }

    contentType = normalizeAvatarContentType(response.headers.get("content-type"));
    if (contentType === null) {
      void response.body?.cancel?.().catch(() => undefined);
      return { ok: false, error: "invalid_content_type" };
    }

    try {
      if (
        response.body !== null &&
        response.body !== undefined &&
        typeof response.body.getReader === "function"
      ) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let totalBytes = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value === undefined) continue;
            totalBytes += value.byteLength;
            if (totalBytes > MAX_AVATAR_BYTES) {
              await reader.cancel().catch(() => undefined);
              return { ok: false, error: "too_large" };
            }
            chunks.push(value);
          }
          body = Buffer.concat(chunks, totalBytes);
        } finally {
          reader.releaseLock();
        }
      } else {
        body = Buffer.from(await response.arrayBuffer());
      }
    } catch {
      return { ok: false, error: "fetch_failed" };
    }
  } finally {
    clearTimeout(timeout);
  }
  if (body.length === 0 || body.length > MAX_AVATAR_BYTES) {
    return { ok: false, error: "too_large" };
  }

  const objectKey = buildUserAvatarObjectKey(input.user_id);
  await input.objectStoreWriter.putObject({
    key: objectKey,
    body,
    contentType
  });

  const avatar = await input.store.saveUserAvatar({
    user_id: input.user_id,
    source: input.source,
    object_key: objectKey,
    content_type: contentType,
    updated_at: input.now ?? new Date().toISOString()
  });

  if (avatar === null) {
    return { ok: false, error: "user_not_found" };
  }

  return {
    ok: true,
    avatar
  };
}
