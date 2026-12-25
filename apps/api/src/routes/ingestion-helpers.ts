import { Transform } from "node:stream";
import { createGunzip } from "node:zlib";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Readable } from "node:stream";

export async function runWithBoundedConcurrency<Item>(
  items: readonly Item[],
  concurrency: number,
  worker: (item: Item, index: number) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  let cursor = 0;
  const laneCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(
    Array.from({ length: laneCount }, async () => {
      while (cursor < items.length) {
        const index = cursor++;
        await worker(items[index]!, index);
      }
    })
  );
}

/**
 * Streams `Content-Encoding: gzip` request bodies through gunzip with a hard
 * decompressed byte cap so compressed payloads cannot bypass Fastify body limits.
 */
export function decompressBoundedGzipBody(
  request: FastifyRequest,
  reply: FastifyReply,
  payload: Readable,
  maxBytes: number
): Readable {
  const encoding = request.headers["content-encoding"];
  if (typeof encoding !== "string" || encoding.trim().toLowerCase() !== "gzip") {
    return payload;
  }
  const gunzip = createGunzip();
  let totalBytes = 0;
  const limiter = new Transform({
    transform(chunk: Buffer, _enc, callback) {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        const err = Object.assign(new Error("payload_too_large"), { statusCode: 413 });
        callback(err);
        return;
      }
      callback(null, chunk);
    }
  });
  payload.on("error", (err) => gunzip.destroy(err));
  gunzip.on("error", (err) => {
    const wrapped = Object.assign(err, { statusCode: 400 });
    limiter.destroy(wrapped);
  });
  // Content-Length reflects the compressed wire size, not the decompressed JSON stream.
  delete request.headers["content-length"];
  reply.header("Vary", "Content-Encoding");
  return payload.pipe(gunzip).pipe(limiter);
}

export function dedupeCaptureRuleMatches(
  matchedRuleHits: ReadonlyArray<{ event_index: number; rule_id: string; matched_at: string }>,
  originFor: (index: number) => string
): Array<{ project_id: string; rule_id: string; matched_at: string }> {
  const deduped = new Map<string, { project_id: string; rule_id: string; matched_at: string }>();
  for (const match of matchedRuleHits) {
    const projectId = originFor(match.event_index);
    const key = `${projectId}\0${match.rule_id}`;
    const existing = deduped.get(key);
    if (existing === undefined || match.matched_at > existing.matched_at) {
      deduped.set(key, {
        project_id: projectId,
        rule_id: match.rule_id,
        matched_at: match.matched_at
      });
    }
  }
  return [...deduped.values()];
}
