import {
  AnalyticsUsageChart,
  type AnalyticsChartBreakdownChoice
} from "../components/system/analytics-usage-chart.js";
import { AnalyticsFilterToggleButton } from "../components/system/analytics-filter-toggle-button.js";
import { AnalyticsOverviewPlaceholder } from "../components/system/loading-placeholders.js";
import { PendingContent } from "../components/system/pending-content.js";
import {
  formatAnalyticsDuration,
  formatAnalyticsLabel,
  formatAnalyticsDimensionValue
} from "../lib/analytics-presentation.js";
import { ResourceEmptyState } from "../components/system/resource-empty-state.js";
import {
  BarChart3Icon,
  GlobeIcon,
  LightbulbIcon,
  Link2Icon,
  MonitorIcon,
  MonitorSmartphoneIcon,
  RouteIcon,
  SmartphoneIcon,
  TabletIcon
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";

import { opportunityDetailPath } from "../components/system/analytics-opportunities-table.js";
import { TableRefreshButton } from "../components/system/table-refresh-button.js";
import { Badge } from "../components/ui/badge.js";
import { Button } from "../components/ui/button.js";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "../components/ui/card.js";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "../components/ui/empty.js";
import { Notice } from "../components/ui/notice.js";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../components/ui/table.js";
import {
  getProjectAnalyticsRoutes,
  getProjectAnalyticsSummary,
  listProjectAnalyticsOpportunities,
  type AnalyticsMetricsSegment,
  type AnalyticsOpportunityRecord,
  type ProjectAnalyticsRouteMetricsResponse,
  type ProjectAnalyticsUsageSummaryResponse
} from "../lib/api.js";
import type { AnalyticsDimensionKey } from "../lib/analytics-filter-form.js";
import { getDashboardReadScope, peekCachedView, writeCachedView } from "../lib/api-client.js";
import { cn } from "../lib/utils.js";
import type { ProjectAnalyticsContext } from "./project-analytics-layout.js";

interface AnalyticsOverviewData {
  summary: ProjectAnalyticsUsageSummaryResponse;
  routes: ProjectAnalyticsRouteMetricsResponse | null;
  opportunities: AnalyticsOpportunityRecord[] | null;
}

const INTEGER_FORMAT = new Intl.NumberFormat();
const DECIMAL_FORMAT = new Intl.NumberFormat(undefined, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1
});
const METRIC_GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5";
const PERCENT_FORMAT = new Intl.NumberFormat(undefined, {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1
});
const DEVICE_ICONS = new Map([
  ["desktop", MonitorIcon],
  ["mobile", SmartphoneIcon],
  ["tablet", TabletIcon]
]);

export function ProjectAnalyticsPage(): JSX.Element {
  const { projectId, query, toggleDimensionFilter } = useOutletContext<ProjectAnalyticsContext>();
  const [breakdownBy, setBreakdownBy] = useState<AnalyticsChartBreakdownChoice>("none");
  const queryKey = JSON.stringify({ query, breakdownBy });
  const cacheKey = `/v1/analytics/overview?project=${projectId}&query=${queryKey}`;
  const initialCached = peekCachedView<AnalyticsOverviewData>(cacheKey);
  const [overview, setOverview] = useState<AnalyticsOverviewData | null>(
    () => initialCached ?? null
  );
  const [overviewError, setOverviewError] = useState(false);
  const [overviewAttempt, setOverviewAttempt] = useState(0);
  const [isOverviewLoading, setIsOverviewLoading] = useState(initialCached === undefined);
  const lastRefresh = useRef(0);

  useEffect(() => {
    let active = true;
    const scope = getDashboardReadScope();
    const refresh = overviewAttempt !== lastRefresh.current;
    lastRefresh.current = overviewAttempt;
    const cached = refresh ? undefined : peekCachedView<AnalyticsOverviewData>(cacheKey);
    if (cached !== undefined) {
      setOverview(cached);
      setIsOverviewLoading(false);
    } else {
      setIsOverviewLoading(true);
    }
    setOverviewError(false);

    void Promise.allSettled([
      getProjectAnalyticsSummary(projectId, query, {
        includeSeries: true,
        includeCountries: true,
        includeEngagement: true,
        ...(breakdownBy === "none" ? {} : { breakdownBy }),
        refresh
      }),
      getProjectAnalyticsRoutes(projectId, query),
      listProjectAnalyticsOpportunities(projectId, 5, query)
    ])
      .then(([summaryResult, routesResult, opportunitiesResult]) => {
        if (!active) return;
        if (summaryResult.status === "rejected") {
          setOverview(null);
          setOverviewError(true);
          return;
        }

        const nextOverview: AnalyticsOverviewData = {
          summary: summaryResult.value,
          routes: routesResult.status === "fulfilled" ? routesResult.value : null,
          opportunities:
            opportunitiesResult.status === "fulfilled"
              ? opportunitiesResult.value.opportunities
              : null
        };
        if (getDashboardReadScope() === scope) {
          writeCachedView(cacheKey, nextOverview);
        }
        setOverview(nextOverview);
      })
      .finally(() => {
        if (active) setIsOverviewLoading(false);
      });

    return () => {
      active = false;
    };
  }, [breakdownBy, cacheKey, overviewAttempt, projectId, queryKey]);

  const isEmpty =
    overview !== null &&
    overview.summary.summary.sessions === 0 &&
    overview.summary.summary.pageviews === 0 &&
    overview.summary.summary.conversions === 0 &&
    overview.routes !== null &&
    overview.routes.routes.length === 0 &&
    overview.opportunities !== null &&
    overview.opportunities.length === 0;

  return (
    <Card>
      <CardHeader>
        <CardAction>
          <TableRefreshButton
            isLoading={isOverviewLoading}
            onRefresh={() => setOverviewAttempt((attempt) => attempt + 1)}
            mobileIconOnly
          />
        </CardAction>
        <CardTitle>Analytics overview</CardTitle>
        <CardDescription>
          Aggregate product usage, acquisition, navigation, and improvement signals for this
          project.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {isOverviewLoading && overview === null ? (
          <PendingContent className="min-h-[460px]">
            <AnalyticsOverviewPlaceholder />
          </PendingContent>
        ) : null}

        {overviewError ? (
          <Notice title="Could not load analytics overview" tone="destructive">
            <div className="flex flex-col items-start gap-2">
              <p>
                The aggregate analytics reads failed. Existing debug and analytics capture are
                unaffected.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOverviewAttempt((attempt) => attempt + 1)}
              >
                Retry analytics overview
              </Button>
            </div>
          </Notice>
        ) : null}

        {isEmpty ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BarChart3Icon />
              </EmptyMedia>
              <EmptyTitle>No analytics activity in this window</EmptyTitle>
              <EmptyDescription>
                Analytics starts after opted-in browser capture sends events that match the current
                project settings.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild type="button" variant="outline" size="sm">
                <Link to={`/projects/${projectId}/settings#analytics-settings`}>
                  Review analytics settings
                </Link>
              </Button>
            </EmptyContent>
          </Empty>
        ) : null}

        {overview !== null && !isEmpty ? (
          <div
            aria-busy={isOverviewLoading || undefined}
            className={cn(
              "flex flex-col gap-6 transition-opacity duration-150 motion-reduce:transition-none",
              isOverviewLoading && "pointer-events-none opacity-60"
            )}
          >
            <AnalyticsOverviewContent
              overview={overview}
              query={query}
              breakdownBy={breakdownBy}
              onBreakdownByChange={setBreakdownBy}
              toggleDimensionFilter={toggleDimensionFilter}
            />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function AnalyticsOverviewContent({
  overview,
  query,
  breakdownBy,
  onBreakdownByChange,
  toggleDimensionFilter
}: {
  overview: AnalyticsOverviewData;
  query: ProjectAnalyticsContext["query"];
  breakdownBy: AnalyticsChartBreakdownChoice;
  onBreakdownByChange: (value: AnalyticsChartBreakdownChoice) => void;
  toggleDimensionFilter: ProjectAnalyticsContext["toggleDimensionFilter"];
}): JSX.Element {
  const summary = overview.summary.summary;
  const breakdowns = overview.summary.breakdowns;
  const topRoutes = overview.routes?.routes.slice(0, 5) ?? [];
  const topReferrers = breakdowns.referrers.slice(0, 5);
  const topCountries = (breakdowns.countries ?? []).slice(0, 5);
  const peak = Math.max(1, ...topRoutes.map((route) => route.unique_sessions));
  const isPartial = overview.routes === null || overview.opportunities === null;

  const pagesPerSession =
    summary.pages_per_session !== undefined
      ? summary.pages_per_session
      : summary.sessions > 0
        ? summary.pageviews / summary.sessions
        : null;
  const bounceRate =
    summary.bounce_rate !== undefined && summary.bounce_rate !== null
      ? summary.bounce_rate
      : summary.exits > 0 && summary.bounces !== undefined
        ? Math.min(1, summary.bounces / summary.exits)
        : null;
  const conversionRate =
    summary.conversion_rate !== undefined
      ? summary.conversion_rate
      : summary.sessions > 0
        ? Math.min(1, summary.conversions / summary.sessions)
        : null;

  return (
    <>
      {isPartial ? (
        <Notice title="Some analytics previews are unavailable" tone="warning">
          Summary metrics are current, but one or more route or opportunity previews could not be
          loaded. Refresh to try again.
        </Notice>
      ) : null}

      <div className="space-y-2">
        <div className={METRIC_GRID}>
          <MetricCard
            label="Sessions"
            value={INTEGER_FORMAT.format(summary.sessions)}
            detail={
              pagesPerSession !== null && summary.sessions > 0
                ? `${DECIMAL_FORMAT.format(pagesPerSession)} pages / session`
                : undefined
            }
          />
          <MetricCard
            label="Active visitors"
            value={INTEGER_FORMAT.format(summary.active_visitors)}
          />
          <MetricCard label="Page views" value={INTEGER_FORMAT.format(summary.pageviews)} />
          <MetricCard
            label="Bounce rate"
            value={bounceRate !== null ? PERCENT_FORMAT.format(bounceRate) : "—"}
            detail={
              bounceRate !== null && summary.avg_session_duration_ms != null
                ? `Avg ${formatAnalyticsDuration(summary.avg_session_duration_ms)}`
                : bounceRate === null
                  ? "No exit data yet"
                  : undefined
            }
          />
          <MetricCard
            label="Conversions"
            value={INTEGER_FORMAT.format(summary.conversions)}
            detail={
              conversionRate !== null && summary.sessions > 0
                ? `${PERCENT_FORMAT.format(conversionRate)} of sessions`
                : undefined
            }
          />
        </div>
        {summary.conversions === 0 ? (
          <p className="text-xs text-muted-foreground">
            No conversions recorded in this window. Track explicit goals with{" "}
            <code className="font-mono">convert()</code> or inspect multi-step{" "}
            <Link
              to={`/projects/${summary.project_id}/analytics/flows`}
              className="underline underline-offset-2 hover:text-foreground"
            >
              Flows
            </Link>
            .
          </p>
        ) : null}
      </div>

      <AnalyticsUsageChart
        series={overview.summary.series}
        chooseMetric
        routeFiltered={query.route !== undefined}
        breakdownBy={breakdownBy}
        onBreakdownByChange={onBreakdownByChange}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <MetricTableSection
          title="Top routes"
          id="analytics-top-routes-title"
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to={`/projects/${summary.project_id}/analytics/routes`}>View all</Link>
            </Button>
          }
        >
          {overview.routes === null ? (
            <p className="text-sm text-muted-foreground">Route preview unavailable.</p>
          ) : overview.routes.routes.length === 0 ? (
            <ResourceEmptyState
              icon={RouteIcon}
              title="No route activity in this window"
              description="Captured routes matching the selected period and filters will appear here."
            />
          ) : (
            <Table className="table-fixed">
              <caption className="sr-only">
                Routes ranked by page views, with session counts
              </caption>
              <TableHeader>
                <TableRow>
                  <TableHead className="h-9 w-2/5">Route</TableHead>
                  <TableHead className="h-9 text-right">Sessions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {topRoutes.map((route) => (
                  <TableRow key={route.route_key}>
                    <TableCell className="truncate font-mono text-xs" title={route.route_key}>
                      {toggleDimensionFilter ? (
                        <AnalyticsFilterToggleButton
                          active={query.route === route.route_key}
                          filterLabel="route"
                          displayValue={route.route_key}
                          mono
                          onToggle={() => toggleDimensionFilter("route", route.route_key)}
                        />
                      ) : (
                        route.route_key
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      <div className="flex items-center gap-5">
                        <div
                          className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-sm bg-muted"
                          aria-hidden="true"
                        >
                          <div
                            className="h-full rounded-sm bg-chart-2"
                            style={{ width: `${(100 * route.unique_sessions) / peak}%` }}
                          />
                        </div>
                        <span className="shrink-0 min-w-14 text-right">
                          {INTEGER_FORMAT.format(route.unique_sessions)}
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </MetricTableSection>

        <MetricTableSection
          title="Top referrers"
          id="analytics-top-referrers-title"
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to={`/projects/${summary.project_id}/analytics/audiences`}>View all</Link>
            </Button>
          }
        >
          {topReferrers.length === 0 ? (
            <ResourceEmptyState
              icon={Link2Icon}
              title="No referrer activity in this window"
              description="Referrer sources appear when eligible visits match the selected period and filters."
            />
          ) : (
            <OverviewSegmentTable
              columnLabel="Source"
              dimensionKey="referrer"
              activeValue={query.referrer}
              segments={topReferrers}
              totalSessions={summary.sessions}
              formatValue={(value) => formatAnalyticsDimensionValue("referrer", value)}
              onToggle={toggleDimensionFilter}
            />
          )}
        </MetricTableSection>

        <MetricTableSection
          title="Top countries"
          id="analytics-top-countries-title"
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to={`/projects/${summary.project_id}/analytics/audiences`}>View all</Link>
            </Button>
          }
        >
          {topCountries.length === 0 ? (
            <ResourceEmptyState
              icon={GlobeIcon}
              title="No country data in this window"
              description="Coarse country metrics appear from trusted edge geo headers or browser timezone fallback."
            />
          ) : (
            <OverviewSegmentTable
              columnLabel="Country"
              dimensionKey="country"
              activeValue={query.country}
              segments={topCountries}
              totalSessions={summary.sessions}
              formatValue={(value) => formatAnalyticsDimensionValue("country", value)}
              onToggle={toggleDimensionFilter}
            />
          )}
        </MetricTableSection>

        <MetricTableSection title="Devices" id="analytics-top-devices-title">
          {breakdowns.device_types.length === 0 ? (
            <ResourceEmptyState
              icon={MonitorSmartphoneIcon}
              title="No device activity in this window"
              description="Device breakdowns appear when eligible analytics events match the selected period and filters."
            />
          ) : (
            <OverviewSegmentTable
              columnLabel="Device"
              dimensionKey="device_type"
              activeValue={query.device_type}
              segments={breakdowns.device_types}
              totalSessions={summary.sessions}
              formatValue={(value) => formatAnalyticsDimensionValue("device_type", value)}
              renderIcon={(value) => {
                const Icon = DEVICE_ICONS.get(value.toLowerCase()) ?? MonitorSmartphoneIcon;
                return (
                  <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                );
              }}
              onToggle={toggleDimensionFilter}
            />
          )}
        </MetricTableSection>
      </div>

      <MetricTableSection
        title="Open opportunities"
        id="analytics-open-opportunities-title"
        action={
          <Button asChild variant="ghost" size="sm">
            <Link to={`/projects/${summary.project_id}/analytics/opportunities`}>View all</Link>
          </Button>
        }
      >
        {overview.opportunities === null ? (
          <p className="text-sm text-muted-foreground">Opportunity preview unavailable.</p>
        ) : overview.opportunities.length === 0 ? (
          <ResourceEmptyState
            icon={LightbulbIcon}
            title="No open analytics opportunities"
            description="Open opportunities for this project will appear here when detected from eligible captured activity."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Opportunity</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead className="text-right">Confidence</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {overview.opportunities.map((opportunity) => (
                <TableRow key={opportunity.opportunity_id}>
                  <TableCell>
                    <div className="flex max-w-xl flex-col gap-1">
                      <Link
                        to={opportunityDetailPath(opportunity)}
                        className="font-medium whitespace-normal hover:underline"
                      >
                        {opportunity.title}
                      </Link>
                      <span className="text-xs text-muted-foreground whitespace-normal">
                        {opportunity.summary}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>{formatAnalyticsLabel(opportunity.kind)}</TableCell>
                  <TableCell>
                    <Badge variant={opportunity.severity === "high" ? "warning" : "outline"}>
                      {formatAnalyticsLabel(opportunity.severity)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {Math.round(opportunity.confidence * 100)}%
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </MetricTableSection>
    </>
  );
}

function MetricTableSection({
  title,
  id,
  children,
  action
}: {
  title: string;
  id: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}): JSX.Element {
  return (
    <Card role="region" aria-labelledby={id} className="bg-background/60">
      <CardHeader>
        <CardTitle id={id}>{title}</CardTitle>
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className="[&>[data-slot=table-container]]:rounded-none [&>[data-slot=table-container]]:border-0 [&>[data-slot=table-container]]:bg-transparent">
        {children}
      </CardContent>
    </Card>
  );
}

function OverviewSegmentTable({
  columnLabel,
  dimensionKey,
  activeValue,
  segments,
  totalSessions,
  formatValue,
  renderIcon,
  onToggle
}: {
  columnLabel: string;
  dimensionKey: AnalyticsDimensionKey;
  activeValue: string | undefined;
  segments: AnalyticsMetricsSegment[];
  totalSessions: number;
  formatValue: (value: string) => string;
  renderIcon?: (value: string) => React.ReactNode;
  onToggle?: ((key: AnalyticsDimensionKey, value: string) => void) | undefined;
}): JSX.Element {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="h-9">{columnLabel}</TableHead>
          <TableHead className="h-9 text-right">Sessions</TableHead>
          <TableHead className="h-9 text-right">% of total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {segments.map((segment) => {
          const display = formatValue(segment.value);
          const icon = renderIcon?.(segment.value);
          return (
            <TableRow key={segment.value}>
              <TableCell className="max-w-52 truncate">
                {onToggle ? (
                  <AnalyticsFilterToggleButton
                    active={activeValue === segment.value}
                    filterLabel={columnLabel.toLowerCase()}
                    displayValue={display}
                    icon={icon}
                    onToggle={() => onToggle(dimensionKey, segment.value)}
                  />
                ) : (
                  <span className="flex items-center gap-2 truncate">
                    {icon}
                    <span className="truncate">{display}</span>
                  </span>
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {INTEGER_FORMAT.format(segment.sessions)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {totalSessions > 0 ? PERCENT_FORMAT.format(segment.sessions / totalSessions) : "—"}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function MetricCard({
  label,
  value,
  detail
}: {
  label: string;
  value: string;
  detail?: string | undefined;
}): JSX.Element {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-border/80 bg-background/60 p-3 sm:px-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-xl font-medium tabular-nums text-foreground sm:text-2xl">{value}</p>
      {detail ? <p className="truncate text-xs text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

export { formatAnalyticsLabel } from "../lib/analytics-presentation.js";
