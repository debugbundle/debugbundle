import { TableActionsHead, TableRowActions } from "../components/system/table-row-actions.js";
import { TablePlaceholder } from "../components/system/loading-placeholders.js";
import { PendingContent } from "../components/system/pending-content.js";
import { RouteIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";

import { AnalyticsJourneySamplesCard } from "../components/system/analytics-journey-samples-card.js";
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
  getProjectAnalyticsJourneyPatterns,
  type ProjectAnalyticsJourneyPatternsResponse
} from "../lib/api.js";
import { getDashboardReadScope, peekCachedView, writeCachedView } from "../lib/api-client.js";
import { cn } from "../lib/utils.js";
import type { ProjectAnalyticsContext } from "./project-analytics-layout.js";

const INTEGER_FORMAT = new Intl.NumberFormat();
const PERCENT_FORMAT = new Intl.NumberFormat(undefined, {
  style: "percent",
  maximumFractionDigits: 1
});

export function ProjectAnalyticsJourneysPage(): JSX.Element {
  const { projectId, query } = useOutletContext<ProjectAnalyticsContext>();
  const queryKey = JSON.stringify(query);
  const cacheKey = `/v1/analytics/journeys?project=${projectId}&query=${queryKey}`;
  const initialCached = peekCachedView<ProjectAnalyticsJourneyPatternsResponse>(cacheKey);
  const [response, setResponse] = useState<ProjectAnalyticsJourneyPatternsResponse | null>(
    () => initialCached ?? null
  );
  const [isLoading, setIsLoading] = useState(initialCached === undefined);
  const [hasError, setHasError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const scope = getDashboardReadScope();
    const cached =
      attempt === 0 ? peekCachedView<ProjectAnalyticsJourneyPatternsResponse>(cacheKey) : undefined;
    if (cached !== undefined) {
      setResponse(cached);
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
    setHasError(false);

    void getProjectAnalyticsJourneyPatterns(projectId, query)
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
        title="Journey patterns"
        description="Compare common route transitions and inspect the retained structured samples behind them."
        isLoading={isLoading}
        onRefresh={() => setAttempt((current) => current + 1)}
      />

      {isLoading && response === null ? (
        <PendingContent className="min-h-[320px]" label="Loading journey patterns">
          <TablePlaceholder variant="compact" rows={5} columns={5} />
        </PendingContent>
      ) : null}

      {hasError ? (
        <Notice title="Could not load journey patterns" tone="destructive">
          <div className="flex flex-col items-start gap-2">
            <p>Aggregate journey transitions are temporarily unavailable.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAttempt((current) => current + 1)}
            >
              Retry journey patterns
            </Button>
          </div>
        </Notice>
      ) : null}

      {response !== null && response.patterns.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <RouteIcon />
            </EmptyMedia>
            <EmptyTitle>No journey transitions in this window</EmptyTitle>
            <EmptyDescription>
              Journey patterns appear after analytics capture observes navigation between routes.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}

      {response !== null && response.patterns.length > 0 ? (
        <div
          aria-busy={isLoading || undefined}
          className={cn(
            "transition-opacity duration-150 motion-reduce:transition-none",
            isLoading && "pointer-events-none opacity-60"
          )}
        >
          <Table aria-label="Journey patterns">
            <TableHeader>
              <TableRow>
                <TableHead>From route</TableHead>
                <TableHead>To route</TableHead>
                <TableHead className="text-right">Transitions</TableHead>
                <TableHead className="text-right">Unique sessions</TableHead>
                <TableHead className="text-right">Share</TableHead>
                <TableHead>Retained samples</TableHead>
                <TableActionsHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {response.patterns.map((pattern) => (
                <TableRow key={`${pattern.from_route_key}:${pattern.to_route_key}`}>
                  <TableCell className="max-w-64 truncate font-mono text-xs">
                    {pattern.from_route_key}
                  </TableCell>
                  <TableCell className="max-w-64 truncate font-mono text-xs">
                    {pattern.to_route_key}
                  </TableCell>
                  <MetricCell value={pattern.transition_count} />
                  <MetricCell value={pattern.unique_sessions} />
                  <TableCell className="text-right tabular-nums">
                    {PERCENT_FORMAT.format(pattern.transition_share)}
                  </TableCell>
                  <TableCell>{pattern.sample_ids.length || "None retained"}</TableCell>
                  <TableRowActions
                    label={`Actions for ${pattern.from_route_key} to ${pattern.to_route_key}`}
                    actions={pattern.sample_ids.map((sampleId, index) => ({
                      label: `Sample ${index + 1}`,
                      icon: RouteIcon,
                      to: `/projects/${projectId}/analytics/journeys/${sampleId}`
                    }))}
                  />
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
      <AnalyticsJourneySamplesCard
        key={`${projectId}:${query.service ?? ""}:${query.environment ?? ""}`}
        projectId={projectId}
        service={query.service}
        environment={query.environment}
      />
    </div>
  );
}

function MetricCell({ value }: { value: number }): JSX.Element {
  return <TableCell className="text-right tabular-nums">{INTEGER_FORMAT.format(value)}</TableCell>;
}
