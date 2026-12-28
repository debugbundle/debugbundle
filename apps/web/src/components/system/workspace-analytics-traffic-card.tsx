import { ArrowUpRightIcon, BarChart3Icon } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import type { AnalyticsUsageSeries } from "../../../../../packages/shared-types/src/analytics.js";
import type { ProjectRecord } from "../../lib/api.js";
import {
  getProjectAnalyticsSeries,
  getProjectAnalyticsSettings,
  peekProjectAnalyticsSettings
} from "../../lib/api-analytics.js";
import { getDashboardReadScope, peekCachedView, writeCachedView } from "../../lib/api-client.js";
import { isSharedProjectAccessSuspended } from "../../lib/project-access.js";
import { getProjectColorTagHex, PROJECT_COLOR_TAG_OPTIONS } from "../../lib/project-color-tags.js";
import { projectPath } from "../../lib/project-url.js";
import { cn } from "../../lib/utils.js";
import { Button } from "../ui/button.js";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "../ui/card.js";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "../ui/select.js";
import { Skeleton } from "../ui/skeleton.js";
import { CountLineChart, type CountSeries } from "./count-line-chart.js";
import { ChartPlaceholder } from "./loading-placeholders.js";
import { PendingContent } from "./pending-content.js";

const METRIC_LABELS = {
  sessions: "Sessions",
  active_visitors: "Active visitors",
  pageviews: "Page views",
  conversions: "Conversions"
} as const;

type TrafficMetric = keyof typeof METRIC_LABELS;
const METRIC_KEYS = Object.keys(METRIC_LABELS) as TrafficMetric[];

const WINDOW_LABELS = {
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "30d": "Last 30 days"
} as const;

type TrafficWindow = keyof typeof WINDOW_LABELS;
const WINDOW_KEYS = Object.keys(WINDOW_LABELS) as TrafficWindow[];

const MAX_CHECKED_PROJECTS = 12;
const MAX_CHARTED_PROJECTS = 8;
const INTEGER_FORMAT = new Intl.NumberFormat();

const FALLBACK_SERIES_COLORS = [
  "#3b82f6",
  "#10b981",
  "#f97316",
  "#8b5cf6",
  "#06b6d4",
  "#ec4899",
  "#eab308",
  "#64748b"
] as const;

function resolveProjectLineColor(project: ProjectRecord, fallbackIndex: number): string {
  if (project.color_tag) {
    return getProjectColorTagHex(project.color_tag);
  }
  return (
    FALLBACK_SERIES_COLORS[fallbackIndex % FALLBACK_SERIES_COLORS.length] ??
    PROJECT_COLOR_TAG_OPTIONS[0]!.hex
  );
}

interface ProjectSeriesEntry {
  project: ProjectRecord;
  series: AnalyticsUsageSeries;
  color: string;
}

function peekEnabledAnalyticsProjects(projects: ProjectRecord[]): ProjectRecord[] | null {
  if (projects.length === 0) return [];
  const enabled: ProjectRecord[] = [];
  for (const project of projects) {
    const cached = peekProjectAnalyticsSettings(project.project_id);
    if (cached === undefined) return null;
    if (cached.analytics_available && cached.settings.enabled) {
      enabled.push(project);
    }
  }
  return enabled;
}

export function WorkspaceAnalyticsTrafficCard({
  projects
}: {
  projects: ProjectRecord[];
}): JSX.Element | null {
  const headingId = useId();
  const [metric, setMetric] = useState<TrafficMetric>("sessions");
  const [windowRange, setWindowRange] = useState<TrafficWindow>("7d");
  const [focusedProjectId, setFocusedProjectId] = useState<string | null>(null);

  const eligibleProjects = useMemo(
    () =>
      projects
        .filter((project) => !isSharedProjectAccessSuspended(project))
        .slice(0, MAX_CHECKED_PROJECTS),
    [projects]
  );

  const projectIdsKey = eligibleProjects.map((project) => project.project_id).join(",");

  const initialEnabledProjects = peekEnabledAnalyticsProjects(eligibleProjects);
  const initialEnabledKey =
    initialEnabledProjects?.map((project) => project.project_id).join(",") ?? "";
  const initialSeriesCacheKey =
    initialEnabledKey.length > 0
      ? `/v1/analytics/workspace-traffic?projects=${initialEnabledKey}&window=7d`
      : null;

  const [enabledProjects, setEnabledProjects] = useState<ProjectRecord[] | null>(
    () => initialEnabledProjects
  );
  const [settingsUnavailable, setSettingsUnavailable] = useState(false);
  const [seriesEntries, setSeriesEntries] = useState<ProjectSeriesEntry[] | null>(() => {
    if (initialEnabledProjects !== null && initialEnabledProjects.length === 0) return [];
    if (initialSeriesCacheKey !== null) {
      return peekCachedView<ProjectSeriesEntry[]>(initialSeriesCacheKey) ?? null;
    }
    return null;
  });
  const [isRefetching, setIsRefetching] = useState(false);

  useEffect(() => {
    let active = true;
    setSettingsUnavailable(false);

    if (eligibleProjects.length === 0) {
      setEnabledProjects([]);
      setSeriesEntries([]);
      return;
    }

    const cachedEnabled = peekEnabledAnalyticsProjects(eligibleProjects);
    if (cachedEnabled !== null) {
      setEnabledProjects(cachedEnabled);
      if (cachedEnabled.length === 0) {
        setSeriesEntries([]);
      }
    } else {
      setEnabledProjects(null);
    }

    void Promise.allSettled(
      eligibleProjects.map(async (project) => ({
        project,
        response: await getProjectAnalyticsSettings(project.project_id)
      }))
    ).then((results) => {
      if (!active) return;
      const fulfilled = results.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : []
      );
      if (fulfilled.length === 0) {
        setSettingsUnavailable(true);
        setEnabledProjects([]);
        setSeriesEntries([]);
        return;
      }

      const enabled = fulfilled
        .filter((item) => item.response.analytics_available && item.response.settings.enabled)
        .map((item) => item.project);
      setEnabledProjects(enabled);
      if (enabled.length === 0) {
        setSeriesEntries([]);
      }
    });

    return () => {
      active = false;
    };
  }, [projectIdsKey]);

  const enabledProjectIdsKey =
    enabledProjects?.map((project) => project.project_id).join(",") ?? "";
  const seriesCacheKey =
    enabledProjectIdsKey.length > 0
      ? `/v1/analytics/workspace-traffic?projects=${enabledProjectIdsKey}&window=${windowRange}`
      : null;

  useEffect(() => {
    if (enabledProjects === null || enabledProjects.length === 0 || seriesCacheKey === null) return;
    let active = true;
    const scope = getDashboardReadScope();
    const cached = peekCachedView<ProjectSeriesEntry[]>(seriesCacheKey);
    if (cached !== undefined) {
      setSeriesEntries(cached);
      setIsRefetching(false);
    } else {
      setIsRefetching(true);
    }

    void Promise.allSettled(
      enabledProjects.map(async (project, index) => ({
        project,
        series: await getProjectAnalyticsSeries(project.project_id, {
          last: windowRange,
          ...(windowRange === "24h"
            ? { granularity: "hour" as const }
            : { granularity: "day" as const })
        }),
        color: resolveProjectLineColor(project, index)
      }))
    ).then((results) => {
      if (!active) return;
      const loaded = results.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : []
      );
      if (getDashboardReadScope() === scope) {
        writeCachedView(seriesCacheKey, loaded);
      }
      setSeriesEntries(loaded);
      setIsRefetching(false);
    });

    return () => {
      active = false;
    };
  }, [enabledProjectIdsKey, seriesCacheKey, windowRange]);

  useEffect(() => {
    if (
      focusedProjectId !== null &&
      enabledProjects !== null &&
      !enabledProjects.some((project) => project.project_id === focusedProjectId)
    ) {
      setFocusedProjectId(null);
    }
  }, [enabledProjects, focusedProjectId]);

  const chartModel = useMemo(() => {
    if (!seriesEntries || seriesEntries.length === 0) return null;

    const bucketSet = new Set<string>();
    let bucketSeconds = 86400;
    for (const entry of seriesEntries) {
      if (entry.series.bucket_seconds > 0) {
        bucketSeconds = Math.min(bucketSeconds, entry.series.bucket_seconds);
      }
      for (const point of entry.series.points) {
        bucketSet.add(point.starts_at);
      }
    }

    const sortedTimestamps = Array.from(bucketSet).sort(
      (left, right) => Date.parse(left) - Date.parse(right)
    );

    const dateOptions: Intl.DateTimeFormatOptions = {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
      ...(bucketSeconds < 86400 ? { hour: "numeric" } : {})
    };
    const dateFormat = new Intl.DateTimeFormat(undefined, dateOptions);
    const tooltipFormat = new Intl.DateTimeFormat(undefined, { ...dateOptions, year: "numeric" });

    const dates = sortedTimestamps.map((iso) => dateFormat.format(new Date(iso)));
    const tooltipDates = sortedTimestamps.map((iso) => tooltipFormat.format(new Date(iso)));

    const ranked = seriesEntries
      .map((entry) => {
        const byTimestamp = new Map(entry.series.points.map((point) => [point.starts_at, point]));
        const values = sortedTimestamps.map((iso) => {
          const point = byTimestamp.get(iso);
          return point ? point[metric] : null;
        });
        const metricTotal = values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
        const sessionsTotal = entry.series.points.reduce(
          (sum, point) => sum + (point.sessions ?? 0),
          0
        );
        const pageviewsTotal = entry.series.points.reduce(
          (sum, point) => sum + (point.pageviews ?? 0),
          0
        );
        const conversionsTotal = entry.series.points.reduce(
          (sum, point) => sum + (point.conversions ?? 0),
          0
        );

        return {
          ...entry,
          values,
          metricTotal,
          sessionsTotal,
          pageviewsTotal,
          conversionsTotal
        };
      })
      .sort((left, right) => right.metricTotal - left.metricTotal);

    const visibleRanked = ranked.slice(0, MAX_CHARTED_PROJECTS);
    const plotted =
      focusedProjectId === null
        ? visibleRanked
        : visibleRanked.filter((entry) => entry.project.project_id === focusedProjectId);

    const chartSeries: CountSeries[] = plotted.map((entry) => ({
      label: entry.project.name,
      values: entry.values,
      color: entry.color,
      dashed: false
    }));

    const hasAnyValue = chartSeries.some((item) => item.values.some((value) => value !== null));

    return {
      dates,
      tooltipDates,
      chartSeries,
      ranked: visibleRanked,
      hasMoreProjects: ranked.length > MAX_CHARTED_PROJECTS,
      hasAnyValue,
      totals: {
        sessions: ranked.reduce((sum, item) => sum + item.sessionsTotal, 0),
        pageviews: ranked.reduce((sum, item) => sum + item.pageviewsTotal, 0),
        conversions: ranked.reduce((sum, item) => sum + item.conversionsTotal, 0)
      }
    };
  }, [seriesEntries, metric, focusedProjectId]);

  if (eligibleProjects.length === 0 || settingsUnavailable) {
    return null;
  }

  if (enabledProjects !== null && enabledProjects.length === 0) {
    return (
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <BarChart3Icon className="size-4 text-muted-foreground" aria-hidden="true" />
            <CardTitle className="text-base">Traffic across projects</CardTitle>
          </div>
          <CardDescription>
            Enable product analytics on any project to compare traffic trends here.
          </CardDescription>
          <CardAction>
            <Button asChild size="sm" variant="outline">
              <Link to="/projects">Open projects</Link>
            </Button>
          </CardAction>
        </CardHeader>
      </Card>
    );
  }

  const isLoading = enabledProjects === null || seriesEntries === null;
  const trackedCount = enabledProjects?.length ?? 0;

  return (
    <Card role="region" aria-labelledby={headingId}>
      <CardHeader className="gap-3 sm:flex sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <CardTitle id={headingId}>Traffic across projects</CardTitle>
          <CardDescription>
            {isLoading
              ? "Loading project traffic trends…"
              : `${trackedCount} of ${eligibleProjects.length} ${eligibleProjects.length === 1 ? "project" : "projects"} with analytics enabled`}
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={metric} onValueChange={(value) => setMetric(value as TrafficMetric)}>
            <SelectTrigger aria-label="Traffic metric" size="sm" className="w-[145px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {METRIC_KEYS.map((key) => (
                  <SelectItem key={key} value={key}>
                    {METRIC_LABELS[key]}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <Select
            value={windowRange}
            onValueChange={(value) => setWindowRange(value as TrafficWindow)}
          >
            <SelectTrigger aria-label="Timeframe" size="sm" className="w-[136px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {WINDOW_KEYS.map((key) => (
                  <SelectItem key={key} value={key}>
                    {WINDOW_LABELS[key]}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {isLoading ? (
          <PendingContent
            className="min-h-[340px] space-y-4"
            label="Loading workspace traffic chart"
            delayMs={0}
          >
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
              {Array.from({ length: 4 }, (_, index) => (
                <div
                  key={index}
                  className="flex flex-col gap-1.5 rounded-lg border border-border/80 bg-background/60 px-3 py-2.5"
                >
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-6 w-16" />
                </div>
              ))}
            </div>
            <ChartPlaceholder presentation="detail" />
          </PendingContent>
        ) : chartModel === null ? (
          <p className="text-sm text-muted-foreground">
            Traffic history is currently unavailable for the enabled projects.
          </p>
        ) : (
          <div
            aria-busy={isRefetching || undefined}
            className={cn(
              "space-y-4 transition-opacity duration-150 motion-reduce:transition-none",
              isRefetching && "pointer-events-none opacity-60"
            )}
          >
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
              <DigestTile
                label="Tracked projects"
                value={`${trackedCount} / ${eligibleProjects.length}`}
              />
              <DigestTile
                label="Sessions"
                value={INTEGER_FORMAT.format(chartModel.totals.sessions)}
              />
              <DigestTile
                label="Page views"
                value={INTEGER_FORMAT.format(chartModel.totals.pageviews)}
              />
              <DigestTile
                label="Conversions"
                value={INTEGER_FORMAT.format(chartModel.totals.conversions)}
              />
            </div>

            {!chartModel.hasAnyValue ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No {METRIC_LABELS[metric].toLowerCase()} recorded in{" "}
                {WINDOW_LABELS[windowRange].toLowerCase()}.
              </p>
            ) : (
              <CountLineChart
                label={`${METRIC_LABELS[metric]} across projects (${WINDOW_LABELS[windowRange]}, UTC)`}
                dates={chartModel.dates}
                tooltipDates={chartModel.tooltipDates}
                series={chartModel.chartSeries}
                presentation="detail"
                interactive
                hideLegend
              />
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {chartModel.ranked.map((entry) => {
                const isFocused = focusedProjectId === entry.project.project_id;
                const isDimmed = focusedProjectId !== null && !isFocused;
                return (
                  <div
                    key={entry.project.project_id}
                    className={cn(
                      "inline-flex items-center rounded-md border border-border/80 bg-background/60 text-xs transition-opacity",
                      isFocused && "border-foreground/50 bg-accent/60",
                      isDimmed && "opacity-55"
                    )}
                  >
                    <button
                      type="button"
                      aria-pressed={isFocused}
                      onClick={() =>
                        setFocusedProjectId((current) =>
                          current === entry.project.project_id ? null : entry.project.project_id
                        )
                      }
                      className="inline-flex items-center gap-2 px-2.5 py-1.5 text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        aria-hidden="true"
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: entry.color }}
                      />
                      <span className="max-w-36 truncate font-medium text-foreground">
                        {entry.project.name}
                      </span>
                      <span className="tabular-nums text-muted-foreground">
                        {INTEGER_FORMAT.format(entry.metricTotal)}
                      </span>
                    </button>
                    <Link
                      to={`${projectPath(entry.project)}/analytics`}
                      aria-label={`Open ${entry.project.name} analytics`}
                      className="inline-flex items-center border-l border-border/70 px-1.5 py-1.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                );
              })}
              {chartModel.hasMoreProjects ? (
                <span className="text-xs text-muted-foreground">
                  Showing top {MAX_CHARTED_PROJECTS} projects
                </span>
              ) : null}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DigestTile({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="min-w-0 rounded-lg border border-border/80 bg-background/60 px-3 py-2.5">
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-base font-semibold tabular-nums text-foreground sm:text-lg">
        {value}
      </p>
    </div>
  );
}
