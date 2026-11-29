import type { EventEnvelope } from "../../shared-types/src/index.js";
import {
  isReviewableRequestRoute,
  RequestRouteMethodSchema,
  type RequestRouteSuggestion
} from "../../shared-types/src/request-route-suggestions.js";
import type { Queryable } from "./types.js";

type Evidence = Omit<RequestRouteSuggestion, "already_promoted" | "policy_scope">;

export async function recordRequestRouteEvidence(
  db: Queryable,
  input: {
    projectId: string;
    event: Extract<EventEnvelope, { event_type: "request_event" }>;
    routeTemplate: string | null;
    receivedAt: string;
  }
): Promise<void> {
  const { event, projectId, receivedAt, routeTemplate } = input;
  const { payload } = event;
  // Keep every admitted key within the composite index's PostgreSQL row limit.
  if (event.service.name.length > 128 || event.service.environment.length > 64) return;
  const route = payload.path.split(/[?#]/u, 1)[0] ?? "";
  const method = RequestRouteMethodSchema.safeParse(payload.method.toUpperCase());
  if (!method.success || !isReviewableRequestRoute(route, payload.headers)) return;
  const unchangedRoute = route === routeTemplate || route.replace(/\/$/, "") === routeTemplate;
  if (!unchangedRoute) return;
  const status = payload.response_status;
  // A matching, explicitly supplied route template on an earlier successful
  // request is the admission evidence for the first-party route.
  const success = status >= 200 && status < 300 && route === payload.route_template;
  if (status !== 404 && !success) return;
  const occurred = Date.parse(event.occurred_at);
  const received = Date.parse(receivedAt);
  if (
    !Number.isFinite(received) ||
    !Number.isFinite(occurred) ||
    occurred > received ||
    received - occurred > 86_400_000
  )
    return;
  await db.query(
    `INSERT INTO request_route_evidence
      (project_id,event_id,service_name,environment,route,method,kind,occurred_at,expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::timestamptz,$8::timestamptz+interval '7 days')
     ON CONFLICT (project_id,event_id) DO NOTHING`,
    [
      projectId,
      event.event_id,
      event.service.name,
      event.service.environment,
      route,
      method.data,
      success ? "success" : "not_found",
      event.occurred_at
    ]
  );
}

export async function listRequestRouteEvidence(
  db: Queryable,
  input: { project_id: string; organization_id: string }
): Promise<Evidence[]> {
  const result = await db.query<Evidence & Record<string, unknown>>(
    `WITH recent AS MATERIALIZED (
      SELECT e.* FROM request_route_evidence e JOIN projects p ON p.id=e.project_id
      WHERE e.project_id=$1::uuid AND p.organization_id=$2::uuid
        AND e.kind='not_found' AND e.expires_at>now()
        AND e.occurred_at>now()-interval '24 hours' AND e.occurred_at<=now()
      ORDER BY e.occurred_at DESC,e.event_id LIMIT 500
     ), matched AS (
      SELECT r.*, deploy.deployed_at
      FROM recent r
      JOIN services s ON s.project_id=r.project_id AND s.name=r.service_name AND s.environment=r.environment
      JOIN LATERAL (
        SELECT d.deployed_at FROM deployments d
        WHERE d.project_id=r.project_id AND d.service_id=s.id AND d.environment=r.environment
          AND d.deployed_at<=r.occurred_at AND d.deployed_at>r.occurred_at-interval '24 hours'
        ORDER BY d.deployed_at DESC LIMIT 1
      ) deploy ON true
     ), clusters AS (
      SELECT project_id,service_name,environment,route,method,deployed_at,
             min(occurred_at) AS first_404_at,max(occurred_at) AS last_404_at,
             count(*)::int AS retained_404_count
      FROM matched GROUP BY project_id,service_name,environment,route,method,deployed_at
      HAVING count(*)>=3 AND max(occurred_at)-min(occurred_at)>=interval '2 minutes'
     )
     SELECT c.route,c.method,c.service_name AS service,c.environment,c.deployed_at::text,
       prior.occurred_at::text AS prior_success_at,c.first_404_at::text,c.last_404_at::text,
       c.retained_404_count
     FROM clusters c
     JOIN LATERAL (
      SELECT e.occurred_at FROM request_route_evidence e
      WHERE (e.project_id,e.service_name,e.environment,e.route,e.method)=
        (c.project_id,c.service_name,c.environment,c.route,c.method)
        AND e.expires_at>now() AND e.kind='success'
        AND e.occurred_at<c.deployed_at AND e.occurred_at>=c.deployed_at-interval '7 days'
      ORDER BY e.occurred_at DESC LIMIT 1
     ) prior ON true
     WHERE NOT EXISTS (
      SELECT 1 FROM request_route_evidence e
      WHERE (e.project_id,e.service_name,e.environment,e.route,e.method)=
        (c.project_id,c.service_name,c.environment,c.route,c.method)
        AND e.expires_at>now() AND e.kind='success'
        AND e.occurred_at>=c.deployed_at AND e.occurred_at<=now()
     )
     ORDER BY c.last_404_at DESC,c.service_name,c.environment,c.route,c.method
     LIMIT 20`,
    [input.project_id, input.organization_id]
  );
  return result.rows
    .filter((row) => isReviewableRequestRoute(row.route))
    .map((row) => ({
      ...row,
      deployed_at: new Date(row.deployed_at).toISOString(),
      prior_success_at: new Date(row.prior_success_at).toISOString(),
      first_404_at: new Date(row.first_404_at).toISOString(),
      last_404_at: new Date(row.last_404_at).toISOString()
    }));
}

export async function pruneRequestRouteEvidence(
  db: Queryable,
  input: { now: string; limit: number }
): Promise<number> {
  const deleted = await db.query(
    `DELETE FROM request_route_evidence e USING (
      SELECT project_id,event_id FROM request_route_evidence WHERE expires_at<=$1::timestamptz
      ORDER BY expires_at,project_id,event_id LIMIT $2
    ) expired WHERE (e.project_id,e.event_id)=(expired.project_id,expired.event_id)
    RETURNING e.event_id`,
    [input.now, input.limit]
  );
  return deleted.rows.length;
}
