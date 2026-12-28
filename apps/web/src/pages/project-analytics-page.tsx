import { AnalyticsUsageChart } from "../components/system/analytics-usage-chart.js";
import { AnalyticsOverviewPlaceholder } from "../components/system/loading-placeholders.js";
import { PendingContent } from "../components/system/pending-content.js";
import {
  formatAnalyticsLabel,
  formatAnalyticsDimensionValue
} from "../lib/analytics-presentation.js";
import { ResourceEmptyState } from "../components/system/resource-empty-state.js";
import {
  BarChart3Icon,
  LightbulbIcon,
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
  type AnalyticsOpportunityRecord,
  type ProjectAnalyticsRouteMetricsResponse,
  type ProjectAnalyticsUsageSummaryResponse
} from "../lib/api.js";
import { getDashboardReadScope, peekCachedView, writeCachedView } from "../lib/api-client.js";
import { cn } from "../lib/utils.js";
import type { ProjectAnalyticsContext } from "./project-analytics-layout.js";

interface AnalyticsOverviewData {
  summary: ProjectAnalyticsUsageSummaryResponse;
  routes: ProjectAnalyticsRouteMetricsResponse | null;
  opportunities: AnalyticsOpportunityRecord[] | null;
}

const INTEGER_FORMAT = new Intl.NumberFormat();
const METRIC_GRID = "grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4";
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
  const { projectId, query } = useOutletContext<ProjectAnalyticsContext>();
  const queryKey = JSON.stringify(query);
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
  }, [cacheKey, overviewAttempt, projectId, queryKey]);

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
          Aggregate product usage, navigation, and improvement signals for this project.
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
              routeFiltered={query.route !== undefined}
            />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function AnalyticsOverviewContent({
  overview,
  routeFiltered
}: {
  overview: AnalyticsOverviewData;
  routeFiltered: boolean;
}): JSX.Element {
  const summary = overview.summary.summary;
  const topRoutes = overview.routes?.routes.slice(0, 5) ?? [];
  const peak = Math.max(1, ...topRoutes.map((route) => route.unique_sessions));
  const isPartial = overview.routes === null || overview.opportunities === null;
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
          <MetricCard label="Sessions" value={summary.sessions} />
          <MetricCard label="Active visitors" value={summary.active_visitors} />
          <MetricCard label="Page views" value={summary.pageviews} />
          <MetricCard label="Conversions" value={summary.conversions} />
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
        routeFiltered={routeFiltered}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <MetricTableSection title="Top routes" id="analytics-top-routes-title">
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
                      {route.route_key}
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

        <MetricTableSection title="Devices" id="analytics-top-devices-title">
          {overview.summary.breakdowns.device_types.length === 0 ? (
            <ResourceEmptyState
              icon={MonitorSmartphoneIcon}
              title="No device activity in this window"
              description="Device breakdowns appear when eligible analytics events match the selected period and filters."
            />
          ) : (
            <SegmentTable
              segments={overview.summary.breakdowns.device_types}
              totalSessions={summary.sessions}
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

function SegmentTable({
  segments,
  totalSessions
}: {
  segments: ProjectAnalyticsUsageSummaryResponse["breakdowns"]["device_types"];
  totalSessions: number;
}): JSX.Element {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="h-9">Device</TableHead>
          <TableHead className="h-9 text-right">Sessions</TableHead>
          <TableHead className="h-9 text-right">% of total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {segments.map((segment) => {
          const Icon = DEVICE_ICONS.get(segment.value.toLowerCase()) ?? MonitorSmartphoneIcon;
          return (
            <TableRow key={segment.value}>
              <TableCell>
                <span className="flex items-center gap-2">
                  <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  {formatAnalyticsDimensionValue("device_type", segment.value)}
                </span>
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

function MetricCard({ label, value }: { label: string; value: number }): JSX.Element {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-border/80 bg-background/60 p-3 sm:px-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-xl font-medium tabular-nums text-foreground sm:text-2xl">
        {INTEGER_FORMAT.format(value)}
      </p>
    </div>
  );
}

export { formatAnalyticsLabel } from "../lib/analytics-presentation.js";
