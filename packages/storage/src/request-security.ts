import { randomUUID } from "node:crypto";
import { SecuritySourceScopeSchema } from "../../shared-types/src/security-events.js";
import {
  classifyRequestSecurity,
  requestSecurityReasons,
  type CategoryCount
} from "../../shared-types/src/request-security.js";
import type { Queryable } from "./types.js";
import { updateEpisode } from "./security-worker.js";

type Input = {
  projectId: string;
  receivedAt: string;
  event: {
    event_id: string;
    sdk_name?: string | undefined;
    service: { name: string; environment: string; runtime?: string | null | undefined };
    occurred_at: string;
    payload: { method: string; path: string; response_status: number };
  };
};
type AutomaticSource = {
  id: string;
  revision: number;
  enabled: boolean;
  current: boolean;
  limited: boolean;
};

const CLIENT_SDK_RE = /(?:^|\/)(?:sdk-)?(?:browser|react-native|android|swift|ios)(?:$|-)/i;
const CLIENT_RUNTIMES = new Set(["browser", "ios", "android", "react-native"]);

/** Client SDKs report browser/mobile views of requests and can duplicate backend responses. */
export function isClientOriginRequestEvent(event: {
  sdk_name?: string | undefined;
  service: { runtime?: string | null | undefined };
}): boolean {
  if (typeof event.sdk_name === "string" && CLIENT_SDK_RE.test(event.sdk_name)) return true;
  if (
    typeof event.service.runtime === "string" &&
    CLIENT_RUNTIMES.has(event.service.runtime.toLowerCase())
  )
    return true;
  return false;
}

const sourceQuery = `SELECT s.id,s.revision,s.enabled,
 (s.effective_from IS NULL OR s.effective_from<=$4::timestamptz) AS current,
 COALESCE(s.limited_at>now()-interval '1 minute',false) AS limited
 FROM security_sources s JOIN projects p ON s.project_id=p.id JOIN organizations o ON p.organization_id=o.id
 WHERE s.project_id=$1 AND s.service=$2 AND s.environment=$3 AND s.automatic
   AND o.suspended_at IS NULL AND p.id=debugbundle_canonical_project(p.id) FOR UPDATE OF s`;

async function automaticSource(
  tx: Queryable,
  project: string,
  service: string,
  environment: string,
  at: string
): Promise<AutomaticSource | undefined> {
  const params = [project, service, environment, at];
  const existing = (await tx.query<AutomaticSource>(sourceQuery, params)).rows[0];
  if (existing) return existing;
  // Only first use takes the project lock. Automatic scopes cannot consume server source slots.
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('security-requests:'||$1,0))", [
    project
  ]);
  await tx.query(
    `INSERT INTO security_sources(id,project_id,service,environment,automatic)
    SELECT $4,p.id,$2,$3,true FROM projects p JOIN organizations o ON p.organization_id=o.id
    WHERE p.id=$1 AND o.suspended_at IS NULL AND p.id=debugbundle_canonical_project(p.id)
    AND (SELECT count(*) FROM security_sources WHERE project_id=$1 AND automatic)<20
    ON CONFLICT DO NOTHING`,
    [project, service, environment, randomUUID()]
  );
  return (await tx.query<AutomaticSource>(sourceQuery, params)).rows[0];
}

// Called inside the durable normalization transaction, after event deduplication.
// Counts describe captured backend responses. Never trust a request as a backend decision.
export async function recordRequestSecurity(tx: Queryable, input: Input): Promise<void> {
  const { event, receivedAt, projectId } = input;
  if (isClientOriginRequestEvent(event)) return;
  const { method, path, response_status } = event.payload;
  const observation = classifyRequestSecurity(method, path, response_status);
  if (!observation) return;
  const received = Date.parse(receivedAt),
    age = received - Date.parse(event.occurred_at);
  if (!Number.isFinite(age) || Math.abs(age) > 300000 || Math.abs(Date.now() - received) > 300000)
    return;
  const scope = SecuritySourceScopeSchema.safeParse({
    service: event.service.name,
    environment: event.service.environment
  });
  if (!scope.success) return;
  const { service, environment } = scope.data;
  const source = await automaticSource(tx, projectId, service, environment, receivedAt);
  if (!source?.enabled || !source.current || source.limited) return;
  const { id, revision } = source;
  const { name, category } = observation;
  // The cap applies across revisions. Avoid scanning the window on every subsequent
  // request during sustained pressure. Old rows are pruned separately.
  const inserted = await tx.query<{ admitted: boolean }>(
    `WITH capacity AS (
      SELECT count(*)<2000 AS available FROM security_request_observations
      WHERE source_id=$1 AND received_at>now()-interval '1 hour'
    ), added AS (
      INSERT INTO security_request_observations(source_id,event_id,revision,received_at,occurred_at,name,category)
      SELECT $1,$2,$3,$4,$5,$6,$7 FROM capacity WHERE available
      ON CONFLICT DO NOTHING RETURNING 1
    )
    UPDATE security_sources SET
      received=received+CASE WHEN available THEN 1 ELSE 0 END,
      last_received_at=CASE WHEN available THEN greatest(last_received_at,$4::timestamptz) ELSE last_received_at END,
      limited_at=CASE WHEN available THEN limited_at ELSE now() END
    FROM capacity WHERE id=$1 AND (NOT available OR EXISTS (SELECT 1 FROM added))
    RETURNING available AS admitted`,
    [id, event.event_id, revision, receivedAt, event.occurred_at, name, category]
  );
  if (!inserted.rows[0]?.admitted) return;
  // Parallel workers can finish out of order. Anchor both disjoint windows at the
  // latest server receipt for this signal, never at the SDK clock.
  const counts = (
    await tx.query<CategoryCount & { first: Date; at: Date }>(
      `WITH anchor AS (
      SELECT max(received_at) AS at FROM security_request_observations
       WHERE source_id=$1 AND revision=$2 AND name=$3 AND received_at>=$4
    )
    SELECT category,at,min(occurred_at) FILTER(WHERE received_at>at-interval '5 minutes') AS first,
      count(*) FILTER(WHERE received_at>at-interval '5 minutes')::int AS n,
      count(*) FILTER(WHERE received_at<=at-interval '5 minutes')::int AS previous
    FROM security_request_observations CROSS JOIN anchor
    WHERE source_id=$1 AND revision=$2 AND name=$3 AND received_at>at-interval '10 minutes'
    GROUP BY category,at HAVING max(received_at)>at-interval '5 minutes' ORDER BY category`,
      [id, revision, name, receivedAt]
    )
  ).rows;
  const reasons = requestSecurityReasons(name, counts);
  if (!reasons.length) return;
  const first = new Date(Math.min(...counts.map((c) => c.first.getTime())));
  await updateEpisode(
    tx,
    {
      source_id: id,
      revision,
      name,
      action: "",
      key_version: 0,
      received_at: counts[0]!.at,
      service,
      environment,
      project_id: projectId
    },
    "",
    first,
    {
      total: counts.reduce((sum, c) => sum + c.n, 0),
      distinct: counts.length,
      largest: Math.max(...counts.map((c) => c.n))
    },
    reasons,
    counts
  );
}
