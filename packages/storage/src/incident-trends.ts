import type { IncidentTrends } from "../../shared-types/src/incident-trends.js";
import { isSelfHostMode, TIER_CAPABILITIES } from "../../shared-types/src/index.js";
import { INCIDENT_TRENDS_MIGRATION } from "./incident-trends-schema.js";
import { appendActorProjectReadScope, type ProjectActorReadScope } from "./project-read-scope.js";
import type { Queryable } from "./types.js";

export async function readIncidentTrends(
  db: Queryable,
  input: ProjectActorReadScope & { user_id: string; timezone: string }
): Promise<IncidentTrends> {
  const monthlyPlans = Object.entries(TIER_CAPABILITIES)
    .filter(([, capabilities]) => capabilities.bundle_retention_days >= 30)
    .map(([name]) => name);
  const params: unknown[] = [
    input.timezone,
    INCIDENT_TRENDS_MIGRATION.id,
    isSelfHostMode(),
    monthlyPlans
  ];
  const scope: string[] = [];
  appendActorProjectReadScope(params, scope, input, "origin.id", "p.id");
  // Both comparisons use the same database snapshot and local wall-clock time.
  // The ledger sets a conservative start for existing installations. Historical
  // days before then are unknown, even if retained incidents have old timestamps.
  const result = await db.query<{ summary: IncidentTrends }>(
    `
    WITH origins AS MATERIALIZED (
      SELECT origin.id,p.id AS canonical_id,p.name,p.color_tag,o.plan FROM projects origin
      JOIN projects p ON p.id=debugbundle_canonical_project(origin.id)
      JOIN organizations o ON o.id=p.organization_id
      WHERE ${scope.join(" AND ")}
    ), bounds AS (
      SELECT statement_timestamp() AS instant, statement_timestamp() AT TIME ZONE $1 AS local_now,
        (SELECT applied_at FROM storage_migration_ledger WHERE id=$2) AS coverage,
        ($3 OR COALESCE((SELECT bool_and(plan=ANY($4::text[])) FROM origins),false)) AS monthly
    ), periods AS (
      SELECT label, target::date AS local_day, target AT TIME ZONE $1 AS cutoff,
        target::date::timestamp AT TIME ZONE $1 AS start_at
      FROM bounds CROSS JOIN LATERAL (VALUES ('week',local_now - interval '7 days'),
        ('month',local_now - interval '1 month')) x(label,target)
      WHERE label='week' OR monthly
    ), changes AS MATERIALIZED (
      SELECT c.incident_id,c.recorded_at,c.attention_at,c.active_delta,c.regressed_delta
      FROM origins o JOIN incident_trend_changes c ON c.project_id=o.id CROSS JOIN bounds b
      WHERE c.recorded_at >= (SELECT min(start_at) FROM periods) AND c.recorded_at<=b.instant
    ), comparisons AS (
      SELECT label,CASE WHEN cutoff>=coverage THEN jsonb_build_object(
        'active_delta',COALESCE(sum(active_delta) FILTER(WHERE recorded_at>cutoff),0),
        'regressed_delta',COALESCE(sum(regressed_delta) FILTER(WHERE recorded_at>cutoff),0),
        'attention',CASE WHEN start_at>=coverage THEN count(DISTINCT incident_id)
          FILTER(WHERE attention_at>=start_at AND attention_at<=cutoff AND recorded_at<=cutoff) END
      ) END AS value FROM periods CROSS JOIN bounds LEFT JOIN changes ON true
      GROUP BY label,cutoff,start_at,coverage
    ), today_by_project AS (
      SELECT o.canonical_id AS project_id,o.name,o.color_tag,
        count(*) FILTER(WHERE i.status IN ('open','regressed'))::int AS active,
        count(*) FILTER(WHERE i.status='regressed')::int AS regressed,
        count(*) FILTER(WHERE (i.first_seen_at >= (b.local_now::date::timestamp AT TIME ZONE $1)
          AND i.first_seen_at < ((b.local_now::date+1)::timestamp AT TIME ZONE $1))
         OR (i.regressed_at >= (b.local_now::date::timestamp AT TIME ZONE $1)
          AND i.regressed_at < ((b.local_now::date+1)::timestamp AT TIME ZONE $1)))::int AS count
      FROM origins o JOIN incidents i ON i.project_id=o.id CROSS JOIN bounds b
      GROUP BY o.canonical_id,o.name,o.color_tag
    ), daily AS (
      SELECT (attention_at AT TIME ZONE $1)::date AS day,count(DISTINCT incident_id)::int AS count
      FROM changes CROSS JOIN bounds WHERE attention_at >= (SELECT min(start_at) FROM periods)
        AND attention_at < (local_now::date::timestamp AT TIME ZONE $1)
      GROUP BY 1
    ), totals AS (
      SELECT COALESCE(sum(count),0) AS today,COALESCE(sum(active),0) AS active,
        COALESCE(sum(regressed),0) AS regressed FROM today_by_project
    ), chart_series AS (
      SELECT p.label,jsonb_agg(jsonb_build_object('day',to_char(d,'YYYY-MM-DD'),
        'count',CASE WHEN d::date=b.local_now::date THEN t.today
          WHEN (d AT TIME ZONE $1)>=b.coverage THEN COALESCE(daily.count,0) END) ORDER BY d) AS value
      FROM periods p CROSS JOIN bounds b CROSS JOIN totals t
      CROSS JOIN LATERAL generate_series(
        (CASE WHEN p.label='week' THEN b.local_now::date-6 ELSE p.local_day END)::timestamp,
        b.local_now::date::timestamp,interval '1 day'
      ) d
      LEFT JOIN daily ON daily.day=d::date
      WHERE p.label='week' OR p.cutoff>=b.coverage
      GROUP BY p.label
    )
    SELECT jsonb_build_object('today',today,'active',active,'regressed',regressed,'projects',COALESCE((SELECT jsonb_agg(to_jsonb(t)-'active'-'regressed' ORDER BY count DESC,project_id) FROM today_by_project t WHERE count>0),'[]'),
      'days',(SELECT value FROM chart_series WHERE label='week'),
      'month_days',(SELECT value FROM chart_series WHERE label='month'),
      'week',(SELECT value FROM comparisons WHERE label='week'),'month',(SELECT value FROM comparisons WHERE label='month'),
      'month_allowed',monthly) AS summary FROM bounds,totals`,
    params
  );
  return result.rows[0]!.summary;
}

export async function pruneIncidentTrends(
  db: Queryable,
  input: { now: string; limit: number }
): Promise<number> {
  const result = await db.query(
    `DELETE FROM incident_trend_changes WHERE id IN (
    SELECT id FROM incident_trend_changes WHERE recorded_at < $1::timestamptz - interval '33 days'
    ORDER BY recorded_at,id LIMIT $2 FOR UPDATE SKIP LOCKED) RETURNING id`,
    [input.now, input.limit]
  );
  return result.rows.length;
}
