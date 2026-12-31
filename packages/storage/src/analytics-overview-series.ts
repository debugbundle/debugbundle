import type {
  AnalyticsBreakdownBy,
  AnalyticsUsageSeries,
  AnalyticsUsageSeriesBreakdown
} from "../../shared-types/src/analytics.js";
import { buildAnalyticsRollupWhere, toNonNegativeInteger } from "./analytics-metrics-queries.js";
import type { AnalyticsUsageSummaryInput } from "./analytics-metrics-store.js";
import type { Queryable } from "./types.js";

const MAX_POINTS = 90;
const MAX_BREAKDOWN_SEGMENTS = 5;

function breakdownSegmentExpression(by: AnalyticsBreakdownBy): string {
  switch (by) {
    case "service":
      return "COALESCE((SELECT v.name FROM service_input_aliases i JOIN service_project_aliases v ON v.service_definition_id = i.service_definition_id WHERE i.origin_project_id = project_id AND i.input_name = service AND v.project_id = $1::uuid LIMIT 1), NULLIF(service, ''), 'unknown')";
    case "referrer":
      return "COALESCE(NULLIF(dimensions->>'referrer_domain', ''), 'direct')";
    case "country":
      return "COALESCE(NULLIF(country_code, ''), 'unknown')";
    case "language":
      return "COALESCE(NULLIF(language, ''), 'unknown')";
    case "device_type":
      return "COALESCE(NULLIF(device_type, ''), 'unknown')";
    case "browser":
      return "COALESCE(NULLIF(browser_family, ''), 'unknown')";
    case "os":
      return "COALESCE(NULLIF(os_family, ''), 'unknown')";
    case "auth_state":
      return "COALESCE(NULLIF(auth_state, ''), 'unknown')";
  }
}

type SeriesBreakdownRow = {
  starts_at: Date | string;
  segment: string | null;
  sessions: string | null;
  pageviews: string | null;
  active_visitors: string | null;
  conversions: string | null;
};

async function readSeriesBreakdown(
  db: Queryable,
  input: AnalyticsUsageSummaryInput,
  by: AnalyticsBreakdownBy,
  bucketStarts: number[],
  widthMs: number
): Promise<AnalyticsUsageSeriesBreakdown> {
  if (bucketStarts.length === 0) {
    return { by, series: [] };
  }

  const isRoute = input.route !== undefined;
  const routeColumns = isRoute ? ["route_key"] : [];
  const where = buildAnalyticsRollupWhere(input, { routeColumns });
  const bucket = `date_bin($${where.params.length + 1}::double precision * interval '1 second', bucket_start, '1970-01-01T00:00:00Z'::timestamptz)`;
  const segmentExpr = breakdownSegmentExpression(by);

  const result = await db.query<SeriesBreakdownRow>(
    `WITH totals AS (
      SELECT ${bucket} AS starts_at,
        ${segmentExpr} AS segment,
        SUM(${isRoute ? "unique_sessions" : "sessions"}) AS sessions,
        SUM(${isRoute ? "pageviews" : "total_pageviews"}) AS pageviews,
        ${isRoute ? "NULL::numeric" : "SUM(active_visitors)"} AS active_visitors
      FROM ${isRoute ? "analytics_route_rollups" : "analytics_session_rollups"}
      ${where.sql}
      GROUP BY 1, 2
    ), conversions AS (
      SELECT ${bucket} AS starts_at,
        ${segmentExpr} AS segment,
        SUM(event_count) AS conversions
      FROM analytics_action_rollups
      ${where.sql} AND action_key LIKE 'conversion:%'
      GROUP BY 1, 2
    )
    SELECT starts_at, segment, sessions, pageviews, active_visitors, conversions
    FROM totals FULL OUTER JOIN conversions USING (starts_at, segment)`,
    [...where.params, widthMs / 1000]
  );

  const totalsBySegment = new Map<
    string,
    { sessions: number; pageviews: number; conversions: number }
  >();
  const rowsBySegmentAndBucket = new Map<string, Map<number, SeriesBreakdownRow>>();

  for (const row of result.rows) {
    const segment =
      typeof row.segment === "string" && row.segment.trim().length > 0
        ? row.segment.trim()
        : "unknown";
    const startMs = new Date(row.starts_at).getTime();
    const sessions = row.sessions == null ? 0 : toNonNegativeInteger(row.sessions);
    const pageviews = row.pageviews == null ? 0 : toNonNegativeInteger(row.pageviews);
    const conversions = row.conversions == null ? 0 : toNonNegativeInteger(row.conversions);

    const acc = totalsBySegment.get(segment) ?? { sessions: 0, pageviews: 0, conversions: 0 };
    acc.sessions += sessions;
    acc.pageviews += pageviews;
    acc.conversions += conversions;
    totalsBySegment.set(segment, acc);

    let bucketMap = rowsBySegmentAndBucket.get(segment);
    if (bucketMap === undefined) {
      bucketMap = new Map();
      rowsBySegmentAndBucket.set(segment, bucketMap);
    }
    bucketMap.set(startMs, row);
  }

  const ranked = [...totalsBySegment.entries()]
    .filter(([, totals]) => totals.sessions > 0 || totals.pageviews > 0 || totals.conversions > 0)
    .sort((left, right) => {
      if (right[1].sessions !== left[1].sessions) return right[1].sessions - left[1].sessions;
      if (right[1].pageviews !== left[1].pageviews) return right[1].pageviews - left[1].pageviews;
      if (right[1].conversions !== left[1].conversions)
        return right[1].conversions - left[1].conversions;
      return left[0].localeCompare(right[0]);
    });

  const topSegments = ranked.slice(0, MAX_BREAKDOWN_SEGMENTS).map(([segment]) => segment);
  const otherSegments = ranked.slice(MAX_BREAKDOWN_SEGMENTS).map(([segment]) => segment);

  const series: AnalyticsUsageSeriesBreakdown["series"] = topSegments.map((segment) => {
    const bucketMap = rowsBySegmentAndBucket.get(segment);
    const sessions: Array<number | null> = [];
    const pageviews: Array<number | null> = [];
    const activeVisitors: Array<number | null> = [];
    const conversions: Array<number | null> = [];

    for (const start of bucketStarts) {
      const row = bucketMap?.get(start);
      sessions.push(
        row == null ? 0 : row.sessions == null ? 0 : toNonNegativeInteger(row.sessions)
      );
      pageviews.push(
        row == null ? 0 : row.pageviews == null ? 0 : toNonNegativeInteger(row.pageviews)
      );
      activeVisitors.push(
        isRoute
          ? null
          : row == null
            ? 0
            : row.active_visitors == null
              ? 0
              : toNonNegativeInteger(row.active_visitors)
      );
      conversions.push(row == null ? 0 : toNonNegativeInteger(row.conversions));
    }

    return {
      value: segment,
      sessions,
      pageviews,
      active_visitors: activeVisitors,
      conversions
    };
  });

  if (otherSegments.length > 0) {
    const sessions = bucketStarts.map(() => 0);
    const pageviews = bucketStarts.map(() => 0);
    const activeVisitors: Array<number | null> = bucketStarts.map(() => (isRoute ? null : 0));
    const conversions = bucketStarts.map(() => 0);

    for (const segment of otherSegments) {
      const bucketMap = rowsBySegmentAndBucket.get(segment);
      if (bucketMap === undefined) continue;
      for (let i = 0; i < bucketStarts.length; i++) {
        const row = bucketMap.get(bucketStarts[i]!);
        if (row === undefined) continue;
        sessions[i]! += row.sessions == null ? 0 : toNonNegativeInteger(row.sessions);
        pageviews[i]! += row.pageviews == null ? 0 : toNonNegativeInteger(row.pageviews);
        if (!isRoute && activeVisitors[i] !== null) {
          activeVisitors[i] =
            activeVisitors[i]! +
            (row.active_visitors == null ? 0 : toNonNegativeInteger(row.active_visitors));
        }
        conversions[i]! += toNonNegativeInteger(row.conversions);
      }
    }

    series.push({
      value: "Other",
      sessions,
      pageviews,
      active_visitors: activeVisitors,
      conversions
    });
  }

  return { by, series };
}

export async function readAnalyticsOverviewSeries(
  db: Queryable,
  input: AnalyticsUsageSummaryInput & { breakdown_by?: AnalyticsBreakdownBy | undefined }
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
  const bucketStarts: number[] = [];
  const firstNativeBucket = Math.ceil(from / nativeWidth) * nativeWidth;
  for (
    let start = Math.floor(firstNativeBucket / width) * width;
    firstNativeBucket < to && start < to;
    start += width
  ) {
    bucketStarts.push(start);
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

  const breakdown =
    input.breakdown_by === undefined
      ? undefined
      : await readSeriesBreakdown(db, input, input.breakdown_by, bucketStarts, width);

  return {
    bucket_seconds: width / 1000,
    points,
    ...(breakdown === undefined ? {} : { breakdown })
  };
}
