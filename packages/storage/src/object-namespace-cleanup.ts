import { randomUUID } from "node:crypto";
import { PROJECT_OBJECT_PREFIXES } from "./helpers.js";
import type { ObjectStorePrefixDeleter } from "./object-store-types.js";
import type { Queryable } from "./types.js";

interface Claim extends Record<string, unknown> {
  scope_kind: "project" | "avatar";
  scope_id: string;
  prefix_index: number;
  first_empty_at: string | null;
  attempts: number;
}

export function createObjectNamespaceCleanup(input: {
  db: Queryable;
  objects: Required<Pick<ObjectStorePrefixDeleter, "deletePrefixPage">>;
  onFailure: (data: { scopeKind: Claim["scope_kind"]; attempts: number }) => void;
}): () => Promise<{ processed: boolean }> {
  let nextPoll = 0;
  let nextReceiptCleanup = 0;
  return async function cleanup(): Promise<{ processed: boolean }> {
    const now = performance.now();
    if (now < nextPoll) return { processed: false };
    if (now >= nextReceiptCleanup) {
      await input.db.query(
        `DELETE FROM object_namespace_deletions d USING (
           SELECT scope_kind, scope_id FROM object_namespace_deletions
           WHERE completed_at < clock_timestamp() - interval '30 days'
           LIMIT 1000 FOR UPDATE SKIP LOCKED
         ) expired WHERE d.scope_kind=expired.scope_kind AND d.scope_id=expired.scope_id`,
        []
      );
      nextReceiptCleanup = now + 60_000;
    }
    const token = randomUUID();
    const claimed = await input.db.query<Claim>(
      `WITH candidate AS (
        SELECT scope_kind, scope_id FROM object_namespace_deletions
        WHERE completed_at IS NULL AND next_attempt_at <= clock_timestamp()
          AND (claimed_until IS NULL OR claimed_until <= clock_timestamp())
        ORDER BY next_attempt_at, scope_kind, scope_id LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      UPDATE object_namespace_deletions d
      SET claim_token=$1, claimed_until=clock_timestamp() + interval '1 minute', attempts=d.attempts+1
      FROM candidate c WHERE d.scope_kind=c.scope_kind AND d.scope_id=c.scope_id
      RETURNING d.scope_kind, d.scope_id, d.prefix_index, d.first_empty_at::text, d.attempts`,
      [token]
    );
    const claim = claimed.rows[0];
    if (!claim) {
      nextPoll = now + 5000;
      return { processed: false };
    }
    const fence = [claim.scope_kind, claim.scope_id, token];
    let empty: boolean;
    try {
      if (claim.scope_kind === "avatar") {
        empty = await input.objects.deletePrefixPage(`avatars/users/${claim.scope_id}/`);
      } else {
        const prefix = PROJECT_OBJECT_PREFIXES[claim.prefix_index];
        if (prefix === undefined) throw new Error("invalid_cleanup_prefix");
        empty = await input.objects.deletePrefixPage(`${prefix}/${claim.scope_id}/`);
      }
    } catch {
      const retrySeconds = Math.min(3600, 2 ** Math.min(12, claim.attempts));
      await input.db.query(
        `UPDATE object_namespace_deletions SET claim_token=NULL, claimed_until=NULL,
          next_attempt_at=clock_timestamp() + make_interval(secs => $4), last_error='object_cleanup_failed'
         WHERE scope_kind=$1 AND scope_id=$2 AND claim_token=$3`,
        [...fence, retrySeconds]
      );
      input.onFailure({ scopeKind: claim.scope_kind, attempts: claim.attempts });
      return { processed: true };
    }
    const endOfPass =
      empty &&
      (claim.scope_kind === "avatar" || claim.prefix_index + 1 === PROJECT_OBJECT_PREFIXES.length);
    // Verify an empty pass again after the provider has had time to settle any
    // request whose client lost its acknowledgement during deletion.
    const complete = endOfPass && claim.first_empty_at !== null;
    const nextPrefix = endOfPass ? 0 : claim.prefix_index + Number(empty);
    await input.db.query(
      `UPDATE object_namespace_deletions SET claim_token=NULL, claimed_until=NULL,
        attempts=0, last_error=NULL, prefix_index=$4,
        first_empty_at=CASE WHEN NOT $7::boolean THEN NULL
          WHEN $5 THEN COALESCE(first_empty_at,clock_timestamp()) ELSE first_empty_at END,
        completed_at=CASE WHEN $6 THEN clock_timestamp() ELSE NULL END,
        next_attempt_at=clock_timestamp() + CASE WHEN $5 THEN interval '5 minutes' ELSE interval '0' END
       WHERE scope_kind=$1 AND scope_id=$2 AND claim_token=$3`,
      [...fence, nextPrefix, endOfPass, complete, empty]
    );
    return { processed: true };
  };
}
