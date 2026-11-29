import { PROJECT_OBJECT_PREFIXES } from "./helpers.js";
import type { ObjectStoreClient, ObjectStorePutInput } from "./object-store-types.js";
import type { Queryable } from "./types.js";

const MAX_TRACKED_NAMESPACES = 2048;
const WRITE_LEASE_MILLISECONDS = 120_000;
const DEFAULT_OBJECT_WRITE_TIMEOUT = 30_000;

function namespace(key: string): { kind: "project" | "avatar"; id: string } | null {
  const [family, second, third] = key.split("/", 3);
  if (family === "avatars" && second === "users" && third) return { kind: "avatar", id: third };
  if (second && PROJECT_OBJECT_PREFIXES.some((prefix) => prefix === family))
    return { kind: "project", id: second };
  return null;
}

/** Known project and avatar writes hold a time-bounded permit. The deletion
 * transaction removes new authority and records when issued permits drain. */
export function fenceObjectNamespaceWrites<T extends ObjectStoreClient>(
  db: Queryable,
  objects: T
): T {
  const permits = new Map<string, number>();
  return {
    ...objects,
    async putObject(request: ObjectStorePutInput): Promise<void> {
      const scope = namespace(request.key);
      // Smart Report objects already use their own allocation and writer deadlines.
      if (scope === null) return objects.putObject(request);
      const key = `${scope.kind}/${scope.id}`;
      const timeoutMs = request.timeoutMs ?? DEFAULT_OBJECT_WRITE_TIMEOUT;
      const monotonicStart = performance.now();
      if ((permits.get(key) ?? 0) <= monotonicStart + timeoutMs) {
        const table = scope.kind === "project" ? "projects" : "users";
        const result = await db.query<{ granted: boolean }>(
          `WITH owner AS MATERIALIZED (
              SELECT id FROM ${table} WHERE id=$2::uuid FOR KEY SHARE
            ), lease AS (
              INSERT INTO object_namespace_leases(scope_kind,scope_id,write_until)
              SELECT $1,id,clock_timestamp() + make_interval(secs => $3) FROM owner
              ON CONFLICT(scope_kind,scope_id) DO UPDATE
                SET write_until = GREATEST(object_namespace_leases.write_until, EXCLUDED.write_until)
              RETURNING scope_id
            )
            SELECT EXISTS(SELECT 1 FROM lease) AS granted`,
          [scope.kind, scope.id, WRITE_LEASE_MILLISECONDS / 1000]
        );
        if (result.rows[0]?.granted !== true) throw new Error("object_namespace_deleted");
        const expiresAt = monotonicStart + WRITE_LEASE_MILLISECONDS;
        if (expiresAt <= performance.now() + timeoutMs)
          throw new Error("object_write_lease_expired");
        permits.delete(key);
        permits.set(key, expiresAt);
        if (permits.size > MAX_TRACKED_NAMESPACES) {
          const oldest = permits.keys().next();
          if (!oldest.done) permits.delete(oldest.value);
        }
      }
      await objects.putObject({ ...request, timeoutMs });
    }
  };
}
