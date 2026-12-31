import { TablePlaceholder } from "../components/system/loading-placeholders.js";
import { PendingContent } from "../components/system/pending-content.js";
import { formatAnalyticsLabel } from "../lib/analytics-presentation.js";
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
import { getProjectAnalyticsActions, getProjectAnalyticsSummary } from "../lib/api-analytics.js";
import { getDashboardReadScope, peekCachedView, writeCachedView } from "../lib/api-client.js";
import { cn } from "../lib/utils.js";
import type { AnalyticsActionMetricsResponse } from "../../../../packages/shared-types/src/index.js";
import type { ProjectAnalyticsContext } from "./project-analytics-layout.js";

const INTEGER_FORMAT = new Intl.NumberFormat();
const PERCENT_FORMAT = new Intl.NumberFormat(undefined, {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1
});

interface ActionPageData {
  actions: AnalyticsActionMetricsResponse;
  totalSessions: number | null;
}

export function ProjectAnalyticsActionsPage(): JSX.Element {
  const { projectId, query } = useOutletContext<ProjectAnalyticsContext>();
  const queryKey = JSON.stringify(query);
  const cacheKey = `/v1/analytics/actions-view?project=${projectId}&query=${queryKey}`;
  const initialCached = peekCachedView<ActionPageData>(cacheKey);
  const [data, setData] = useState<ActionPageData | null>(() => initialCached ?? null);
  const [isLoading, setIsLoading] = useState(initialCached === undefined);
  const [hasError, setHasError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const scope = getDashboardReadScope();
    const cached = attempt === 0 ? peekCachedView<ActionPageData>(cacheKey) : undefined;
    if (cached !== undefined) {
      setData(cached);
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
    setHasError(false);

    void Promise.allSettled([
      getProjectAnalyticsActions(projectId, query),
      getProjectAnalyticsSummary(projectId, query)
    ])
      .then(([actionsResult, summaryResult]) => {
        if (!active) return;
        if (actionsResult.status === "rejected") {
          setData(null);
          setHasError(true);
          return;
        }
        const nextData: ActionPageData = {
          actions: actionsResult.value,
          totalSessions:
            summaryResult.status === "fulfilled" ? summaryResult.value.summary.sessions : null
        };
        if (getDashboardReadScope() === scope) {
          writeCachedView(cacheKey, nextData);
        }
        setData(nextData);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [attempt, cacheKey, projectId, queryKey]);

  const response = data?.actions ?? null;
  const totalSessions = data?.totalSessions ?? null;

  return (
    <div className="flex flex-col gap-6">
      <AnalyticsSectionHeader
        title="Action metrics"
        description="Compare action, conversion and marker events with unique session reach and conversion rate."
        isLoading={isLoading}
        onRefresh={() => setAttempt((current) => current + 1)}
      />

      {isLoading && response === null ? (
        <PendingContent className="min-h-[320px]" label="Loading action metrics">
          <TablePlaceholder variant="compact" rows={6} columns={5} />
        </PendingContent>
      ) : null}

      {hasError ? (
        <Notice title="Could not load action metrics" tone="destructive">
          <div className="flex flex-col items-start gap-2">
            <p>
              Aggregate action metrics are temporarily unavailable. Analytics capture continues.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAttempt((current) => current + 1)}
            >
              Retry action metrics
            </Button>
          </div>
        </Notice>
      ) : null}

      {response !== null && response.actions.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <WaypointsIcon />
            </EmptyMedia>
            <EmptyTitle>No action activity in this window</EmptyTitle>
            <EmptyDescription>
              Action metrics appear after analytics capture receives action, conversion or marker
              events.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}

      {response !== null && response.actions.length > 0 ? (
        <div
          aria-busy={isLoading || undefined}
          className={cn(
            "transition-opacity duration-150 motion-reduce:transition-none",
            isLoading && "pointer-events-none opacity-60"
          )}
        >
          <Table aria-label="Action metrics">
            <TableHeader>
              <TableRow>
                <TableHead>Action</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead className="text-right">Events</TableHead>
                <TableHead className="text-right">Unique sessions</TableHead>
                <TableHead className="text-right">Session rate</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {response.actions.map((action) => (
                <TableRow key={`${action.kind}:${action.action_key}`}>
                  <TableCell>{action.action_key}</TableCell>
                  <TableCell>{formatAnalyticsLabel(action.kind)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {INTEGER_FORMAT.format(action.event_count)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {INTEGER_FORMAT.format(action.unique_sessions)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {totalSessions !== null && totalSessions > 0
                      ? PERCENT_FORMAT.format(Math.min(1, action.unique_sessions / totalSessions))
                      : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </div>
  );
}
