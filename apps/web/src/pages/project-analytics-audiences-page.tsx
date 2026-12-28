import { AnalyticsAudiencesPlaceholder } from "../components/system/loading-placeholders.js";
import { PendingContent } from "../components/system/pending-content.js";
import { formatAnalyticsDimensionValue } from "../lib/analytics-presentation.js";
import { ResourceEmptyState } from "../components/system/resource-empty-state.js";
import { UsersIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";

import { AnalyticsSectionHeader } from "../components/system/analytics-section-header.js";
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
  getProjectAnalyticsDevices,
  getProjectAnalyticsReferrers,
  type AnalyticsMetricsSegment,
  type ProjectAnalyticsDeviceMetricsResponse,
  type ProjectAnalyticsReferrerMetricsResponse
} from "../lib/api.js";
import { getDashboardReadScope, peekCachedView, writeCachedView } from "../lib/api-client.js";
import { cn } from "../lib/utils.js";
import type { ProjectAnalyticsContext } from "./project-analytics-layout.js";

interface AudienceData {
  devices: ProjectAnalyticsDeviceMetricsResponse | null;
  referrers: ProjectAnalyticsReferrerMetricsResponse | null;
}

const INTEGER_FORMAT = new Intl.NumberFormat();

export function ProjectAnalyticsAudiencesPage(): JSX.Element {
  const { projectId, query } = useOutletContext<ProjectAnalyticsContext>();
  const queryKey = JSON.stringify(query);
  const cacheKey = `/v1/analytics/audiences?project=${projectId}&query=${queryKey}`;
  const initialCached = peekCachedView<AudienceData>(cacheKey);
  const [data, setData] = useState<AudienceData | null>(() => initialCached ?? null);
  const [isLoading, setIsLoading] = useState(initialCached === undefined);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const scope = getDashboardReadScope();
    const cached = attempt === 0 ? peekCachedView<AudienceData>(cacheKey) : undefined;
    if (cached !== undefined) {
      setData(cached);
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }

    void Promise.allSettled([
      getProjectAnalyticsDevices(projectId, query),
      getProjectAnalyticsReferrers(projectId, query)
    ])
      .then(([devicesResult, referrersResult]) => {
        if (!active) return;
        const nextData: AudienceData = {
          devices: devicesResult.status === "fulfilled" ? devicesResult.value : null,
          referrers: referrersResult.status === "fulfilled" ? referrersResult.value : null
        };
        if (
          getDashboardReadScope() === scope &&
          (nextData.devices !== null || nextData.referrers !== null)
        ) {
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

  const completeData =
    data?.devices !== null && data?.devices !== undefined && data.referrers !== null
      ? { devices: data.devices, referrers: data.referrers }
      : null;
  const isEmpty =
    completeData !== null &&
    audienceSegments(completeData).every((segments) => segments.length === 0);
  const isUnavailable = data !== null && data.devices === null && data.referrers === null;
  const isPartial = data !== null && (data.devices === null || data.referrers === null);

  return (
    <div className="flex flex-col gap-6">
      <AnalyticsSectionHeader
        title="Audience analytics"
        description="Understand devices, platforms, languages, acquisition sources, and campaigns."
        isLoading={isLoading}
        onRefresh={() => setAttempt((current) => current + 1)}
      />

      {isLoading && data === null ? (
        <PendingContent className="min-h-[380px]">
          <AnalyticsAudiencesPlaceholder />
        </PendingContent>
      ) : null}

      {isUnavailable ? (
        <Notice title="Could not load audience analytics" tone="destructive">
          Both audience metric reads are temporarily unavailable. Analytics capture continues; use
          refresh to try again.
        </Notice>
      ) : null}

      {isPartial ? (
        <Notice title="Some audience metrics are unavailable" tone="warning">
          Available audience aggregates remain visible. Refresh to retry the missing dimensions.
        </Notice>
      ) : null}

      {isEmpty ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersIcon />
            </EmptyMedia>
            <EmptyTitle>No audience activity in this window</EmptyTitle>
            <EmptyDescription>
              Audience dimensions appear after analytics capture receives eligible browser events.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}

      {data !== null && !isEmpty && !isUnavailable ? (
        <div
          aria-busy={isLoading || undefined}
          className={cn(
            "grid gap-6 transition-opacity duration-150 motion-reduce:transition-none xl:grid-cols-2",
            isLoading && "pointer-events-none opacity-60"
          )}
        >
          {data.devices === null ? (
            <UnavailableSection message="Device and platform metrics unavailable." />
          ) : (
            <>
              <AudienceSection
                title="Device types"
                segments={data.devices.device_types}
                formatValue={(value) => formatAnalyticsDimensionValue("device_type", value)}
              />
              <AudienceSection
                title="Browsers"
                segments={data.devices.browsers}
                formatValue={(value) => formatAnalyticsDimensionValue("browser", value)}
              />
              <AudienceSection
                title="Operating systems"
                segments={data.devices.os}
                formatValue={(value) => formatAnalyticsDimensionValue("os", value)}
              />
              <AudienceSection title="Languages" segments={data.devices.languages} />
            </>
          )}
          {data.referrers === null ? (
            <UnavailableSection message="Referrer and campaign metrics unavailable." />
          ) : (
            <>
              <AudienceSection title="Referrers" segments={data.referrers.referrers} />
              <AudienceSection title="UTM sources" segments={data.referrers.utm_sources} />
              <AudienceSection title="UTM mediums" segments={data.referrers.utm_mediums} />
              <AudienceSection title="UTM campaigns" segments={data.referrers.utm_campaigns} />
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function audienceSegments(data: {
  devices: ProjectAnalyticsDeviceMetricsResponse;
  referrers: ProjectAnalyticsReferrerMetricsResponse;
}): AnalyticsMetricsSegment[][] {
  return [
    data.devices.device_types,
    data.devices.browsers,
    data.devices.os,
    data.devices.languages,
    data.referrers.referrers,
    data.referrers.utm_sources,
    data.referrers.utm_mediums,
    data.referrers.utm_campaigns
  ];
}

function AudienceSection({
  title,
  segments,
  formatValue = (value) => value
}: {
  title: string;
  segments: AnalyticsMetricsSegment[];
  formatValue?: (value: string) => string;
}): JSX.Element {
  const headingId = `analytics-audience-${title.toLowerCase().replaceAll(" ", "-")}`;
  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId}>
      <h3 id={headingId} className="text-base font-medium">
        {title}
      </h3>
      {segments.length === 0 ? (
        <ResourceEmptyState
          icon={UsersIcon}
          title="No data in this window"
          description="No captured audience data matches this breakdown, period and filters."
        />
      ) : (
        <Table aria-label={title}>
          <TableHeader>
            <TableRow>
              <TableHead>Value</TableHead>
              <TableHead className="text-right">Sessions</TableHead>
              <TableHead className="text-right">Page views</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {segments.map((segment) => (
              <TableRow key={segment.value}>
                <TableCell className="max-w-64 truncate">{formatValue(segment.value)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {INTEGER_FORMAT.format(segment.sessions)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {INTEGER_FORMAT.format(segment.pageviews)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

function UnavailableSection({ message }: { message: string }): JSX.Element {
  return <p className="text-sm text-muted-foreground">{message}</p>;
}
