import type { AnalyticsUsageSeries } from "../../shared-types/src/analytics.js";
import { buildAnalyticsRollupWhere, toNonNegativeInteger } from "./analytics-metrics-queries.js";
import type { AnalyticsUsageSummaryInput } from "./analytics-metrics-store.js";
import type { Queryable } from "./types.js";

const MAX_POINTS = 90;

export async function readAnalyticsOverviewSeries(
  db: Queryable,
  input: AnalyticsUsageSummaryInput
): Promise<AnalyticsUsageSeries> {
  const from = Date.parse(input.from);
  const to = Date.parse(input.to);
  const nativeWidth = input.granularity === "hour" ? 3_600_000 : 86_400_000;
  // One extra point is reserved for the first partial bucket.
  const width =
    nativeWidth * Math.max(1, Math.ceil((to - from) / (nativeWidth * (MAX_POINTS - 1))));
  const isRoute = input.route !== undefined;
  const routeColumns = isRoute ? ["route_key"] : [];
  const where = buildAnalyticsRollupWhere(input, { routeColumns });
  const bucket = `date_bin($${where.params.length + 1}::double precision * interval '1 second', bucket_start, '1970-01-01T00:00:00Z'::timestamptz)`;
  const result = await db.query<{
    starts_at: Date | string;
    sessions: string | null;
    pageviews: string | null;
    active_visitors: string | null;
    conversions: string | null;
  }>(
    `WITH totals AS (
      SELECT ${bucket} AS starts_at,
        SUM(${isRoute ? "unique_sessions" : "sessions"}) AS sessions,
        SUM(${isRoute ? "pageviews" : "total_pageviews"}) AS pageviews,
        ${isRoute ? "NULL::numeric" : "SUM(active_visitors)"} AS active_visitors
      FROM ${isRoute ? "analytics_route_rollups" : "analytics_session_rollups"}
      ${where.sql}
      GROUP BY 1
    ), conversions AS (
      SELECT ${bucket} AS starts_at, SUM(event_count) AS conversions
      FROM analytics_action_rollups
      ${where.sql} AND action_key LIKE 'conversion:%'
      GROUP BY 1
    )
    SELECT starts_at, sessions, pageviews, active_visitors, conversions
    FROM totals FULL OUTER JOIN conversions USING (starts_at)`,
    [...where.params, width / 1000]
  );
  const rows = new Map(result.rows.map((row) => [new Date(row.starts_at).getTime(), row]));
  const points: AnalyticsUsageSeries["points"] = [];
  const firstNativeBucket = Math.ceil(from / nativeWidth) * nativeWidth;
  for (
    let start = Math.floor(firstNativeBucket / width) * width;
    firstNativeBucket < to && start < to;
    start += width
  ) {
    const row = rows.get(start);
    points.push({
      starts_at: new Date(start).toISOString(),
      sessions: row?.sessions == null ? null : toNonNegativeInteger(row.sessions),
      pageviews: row?.pageviews == null ? null : toNonNegativeInteger(row.pageviews),
      active_visitors:
        row?.active_visitors == null ? null : toNonNegativeInteger(row.active_visitors),
      conversions: row ? toNonNegativeInteger(row.conversions) : null
    });
  }
  return { bucket_seconds: width / 1000, points };
}
