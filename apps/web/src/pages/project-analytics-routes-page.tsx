import { AnalyticsFilterToggleButton } from "../components/system/analytics-filter-toggle-button.js";
import { TablePlaceholder } from "../components/system/loading-placeholders.js";
import { PendingContent } from "../components/system/pending-content.js";
import { WaypointsIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";

import { AnalyticsSectionHeader } from "../components/system/analytics-section-header.js";
import { Button } from "../components/ui/button.js";
import {
  Empty,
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
  type ProjectAnalyticsRouteMetricsResponse
} from "../lib/api.js";
import { getDashboardReadScope, peekCachedView, writeCachedView } from "../lib/api-client.js";
import { cn } from "../lib/utils.js";
import type { ProjectAnalyticsContext } from "./project-analytics-layout.js";

const INTEGER_FORMAT = new Intl.NumberFormat();
const PERCENT_FORMAT = new Intl.NumberFormat(undefined, {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1
});

export function ProjectAnalyticsRoutesPage(): JSX.Element {
  const { projectId, query, toggleDimensionFilter } = useOutletContext<ProjectAnalyticsContext>();
  const queryKey = JSON.stringify(query);
  const cacheKey = `/v1/analytics/routes?project=${projectId}&query=${queryKey}`;
  const initialCached = peekCachedView<ProjectAnalyticsRouteMetricsResponse>(cacheKey);
  const [response, setResponse] = useState<ProjectAnalyticsRouteMetricsResponse | null>(
    () => initialCached ?? null
  );
  const [isLoading, setIsLoading] = useState(initialCached === undefined);
  const [hasError, setHasError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const scope = getDashboardReadScope();
    const cached =
      attempt === 0 ? peekCachedView<ProjectAnalyticsRouteMetricsResponse>(cacheKey) : undefined;
    if (cached !== undefined) {
      setResponse(cached);
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
    setHasError(false);

    void getProjectAnalyticsRoutes(projectId, query)
      .then((result) => {
        if (!active) return;
        if (getDashboardReadScope() === scope) {
          writeCachedView(cacheKey, result);
        }
        setResponse(result);
      })
      .catch(() => {
        if (active) {
          setResponse(null);
          setHasError(true);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [attempt, cacheKey, projectId, queryKey]);

  return (
    <div className="flex flex-col gap-6">
      <AnalyticsSectionHeader
        title="Route analytics"
        description="Compare navigation volume, exits, bounce signals, and incident-linked sessions."
        isLoading={isLoading}
        onRefresh={() => setAttempt((current) => current + 1)}
      />

      {isLoading && response === null ? (
        <PendingContent className="min-h-[320px]" label="Loading route analytics">
          <TablePlaceholder variant="compact" rows={6} columns={5} />
        </PendingContent>
      ) : null}

      {hasError ? (
        <Notice title="Could not load route analytics" tone="destructive">
          <div className="flex flex-col items-start gap-2">
            <p>Aggregate route metrics are temporarily unavailable. Analytics capture continues.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAttempt((current) => current + 1)}
            >
              Retry route analytics
            </Button>
          </div>
        </Notice>
      ) : null}

      {response !== null && response.routes.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <WaypointsIcon />
            </EmptyMedia>
            <EmptyTitle>No route activity in this window</EmptyTitle>
            <EmptyDescription>
              Route metrics appear after analytics capture receives page views or route changes.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}

      {response !== null && response.routes.length > 0 ? (
        <div
          aria-busy={isLoading || undefined}
          className={cn(
            "transition-opacity duration-150 motion-reduce:transition-none",
            isLoading && "pointer-events-none opacity-60"
          )}
        >
          <Table aria-label="Route metrics">
            <TableHeader>
              <TableRow>
                <TableHead>Route</TableHead>
                <TableHead className="text-right">Page views</TableHead>
                <TableHead className="text-right">Unique sessions</TableHead>
                <TableHead className="text-right">Entrances</TableHead>
                <TableHead className="text-right">Exits</TableHead>
                <TableHead className="text-right">Bounces</TableHead>
                <TableHead className="text-right">Bounce rate</TableHead>
                <TableHead className="text-right">Incident-linked sessions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {response.routes.map((route) => (
                <TableRow key={route.route_key}>
                  <TableCell className="max-w-72 truncate font-mono text-xs">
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
                  <MetricCell value={route.pageviews} />
                  <MetricCell value={route.unique_sessions} />
                  <MetricCell value={route.entrances} />
                  <MetricCell value={route.exits} />
                  <MetricCell value={route.bounces} />
                  <TableCell className="text-right tabular-nums">
                    {route.exits > 0
                      ? PERCENT_FORMAT.format(Math.min(1, route.bounces / route.exits))
                      : "—"}
                  </TableCell>
                  <MetricCell value={route.linked_incident_sessions} />
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </div>
  );
}

function MetricCell({ value }: { value: number }): JSX.Element {
  return <TableCell className="text-right tabular-nums">{INTEGER_FORMAT.format(value)}</TableCell>;
}
