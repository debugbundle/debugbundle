import { cn } from "../../lib/utils.js";
import { Card, CardContent, CardHeader } from "../ui/card.js";
import { Separator } from "../ui/separator.js";
import { Skeleton } from "../ui/skeleton.js";

const ROW_TITLE_WIDTHS = ["w-56", "w-44", "w-64", "w-48", "w-52", "w-60"] as const;
const ROW_SUBTITLE_WIDTHS = ["w-36", "w-44", "w-32", "w-40", "w-36", "w-44"] as const;

export function TablePlaceholder({
  rows = 5,
  variant = "inventory",
  selectable = false,
  showProjectColumn = true,
  columns = 5,
  className,
  ariaLabel
}: {
  rows?: number;
  variant?: "inventory" | "projects" | "compact";
  selectable?: boolean;
  showProjectColumn?: boolean;
  columns?: number;
  className?: string;
  ariaLabel?: string;
}): JSX.Element {
  if (variant === "inventory") {
    return (
      <div
        aria-label={ariaLabel}
        data-slot="table-placeholder"
        className={cn("w-full overflow-hidden", className)}
      >
        <div className="flex items-center gap-4 border-b border-border pb-2.5 pt-1">
          {selectable ? <Skeleton className="size-4 shrink-0 rounded-[4px]" /> : null}
          <Skeleton className="h-3.5 w-24 flex-1 max-w-64" />
          {showProjectColumn ? <Skeleton className="hidden h-3.5 w-20 sm:block" /> : null}
          <Skeleton className="hidden h-3.5 w-20 md:block" />
          <Skeleton className="hidden h-3.5 w-16 lg:block" />
          <Skeleton className="hidden h-3.5 w-16 sm:block" />
          <Skeleton className="ml-auto h-3.5 w-16" />
        </div>
        <div className="divide-y divide-border/60">
          {Array.from({ length: rows }, (_, index) => (
            <div key={index} className="flex items-center gap-4 py-3.5">
              {selectable ? <Skeleton className="size-4 shrink-0 rounded-[4px]" /> : null}
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Skeleton
                  className={cn(
                    "h-4 max-w-full",
                    ROW_TITLE_WIDTHS[index % ROW_TITLE_WIDTHS.length]
                  )}
                />
                <Skeleton
                  className={cn(
                    "h-3 max-w-full",
                    ROW_SUBTITLE_WIDTHS[index % ROW_SUBTITLE_WIDTHS.length]
                  )}
                />
              </div>
              {showProjectColumn ? (
                <div className="hidden w-28 shrink-0 items-center gap-2 sm:flex">
                  <Skeleton className="size-3 shrink-0 rounded-full" />
                  <Skeleton className="h-3.5 w-20" />
                </div>
              ) : null}
              <Skeleton className="hidden h-3.5 w-20 shrink-0 md:block" />
              <Skeleton className="hidden h-5 w-14 shrink-0 rounded-full lg:block" />
              <Skeleton className="hidden h-5 w-16 shrink-0 rounded-full sm:block" />
              <Skeleton className="ml-auto h-3.5 w-16 shrink-0" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === "projects") {
    return (
      <div
        aria-label={ariaLabel}
        data-slot="table-placeholder"
        className={cn("w-full overflow-hidden", className)}
      >
        <div className="flex items-center gap-4 border-b border-border pb-2.5 pt-1">
          <Skeleton className="h-3.5 w-24 flex-1 max-w-52" />
          <Skeleton className="hidden h-3.5 w-24 sm:block" />
          <Skeleton className="hidden h-3.5 w-20 md:block" />
          <Skeleton className="hidden h-3.5 w-16 lg:block" />
          <Skeleton className="ml-auto h-3.5 w-16" />
        </div>
        <div className="divide-y divide-border/60">
          {Array.from({ length: rows }, (_, index) => (
            <div key={index} className="flex items-center gap-4 py-3">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <Skeleton className="size-6 shrink-0 rounded-md" />
                <Skeleton
                  className={cn(
                    "h-4 max-w-full",
                    ROW_SUBTITLE_WIDTHS[index % ROW_SUBTITLE_WIDTHS.length]
                  )}
                />
              </div>
              <Skeleton className="hidden h-3.5 w-24 shrink-0 sm:block" />
              <Skeleton className="hidden h-5 w-20 shrink-0 rounded-full md:block" />
              <Skeleton className="hidden h-3.5 w-10 shrink-0 lg:block" />
              <Skeleton className="ml-auto h-3.5 w-12 shrink-0" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const extraColumns = Math.max(1, columns - 1);
  return (
    <div
      aria-label={ariaLabel}
      data-slot="table-placeholder"
      className={cn("w-full overflow-hidden", className)}
    >
      <div className="flex items-center gap-4 border-b border-border pb-2.5 pt-1">
        <Skeleton className="h-3.5 w-28 flex-1 max-w-56" />
        {Array.from({ length: extraColumns }, (_, colIndex) => (
          <Skeleton
            key={colIndex}
            className={cn(
              "h-3.5 shrink-0",
              colIndex === extraColumns - 1 ? "ml-auto w-16" : "hidden w-20 sm:block"
            )}
          />
        ))}
      </div>
      <div className="divide-y divide-border/60">
        {Array.from({ length: rows }, (_, rowIndex) => (
          <div key={rowIndex} className="flex items-center gap-4 py-3">
            <Skeleton
              className={cn(
                "h-4 flex-1 max-w-64",
                ROW_TITLE_WIDTHS[rowIndex % ROW_TITLE_WIDTHS.length]
              )}
            />
            {Array.from({ length: extraColumns }, (_, colIndex) => (
              <Skeleton
                key={colIndex}
                className={cn(
                  "h-3.5 shrink-0",
                  colIndex === extraColumns - 1 ? "ml-auto w-16" : "hidden w-20 sm:block"
                )}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function StatCardsPlaceholder({
  count = 4,
  className
}: {
  count?: number;
  className?: string;
}): JSX.Element {
  return (
    <div
      data-slot="stat-cards-placeholder"
      className={cn("grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4", className)}
    >
      {Array.from({ length: count }, (_, index) => (
        <Card key={index} className="h-full gap-2 py-3 sm:gap-3 sm:py-4">
          <CardHeader className="flex flex-row items-center justify-between gap-2 px-3 sm:px-4">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="size-4 shrink-0 rounded-sm" />
          </CardHeader>
          <CardContent className="flex flex-col gap-2.5 px-3 sm:px-4">
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-3 w-28" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function HealthStatusPlaceholder({ rows = 3 }: { rows?: number }): JSX.Element {
  return (
    <div data-slot="health-status-placeholder" className="flex flex-col divide-y divide-border">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex flex-col gap-3 py-4 first:pt-1 last:pb-1">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-3 rounded-full" />
              <Skeleton className={cn("h-4", index % 2 === 0 ? "w-36" : "w-44")} />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <div className="flex flex-col items-end gap-1">
              <Skeleton className="h-4 w-14" />
              <Skeleton className="h-3 w-20" />
            </div>
          </div>
          <div className="flex items-center gap-1">
            {Array.from({ length: 30 }, (_, dayIndex) => (
              <Skeleton key={dayIndex} className="h-6 flex-1 rounded-[2px]" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function DetailPagePlaceholder({
  showTabs = true,
  metadataCards = 4
}: {
  showTabs?: boolean;
  metadataCards?: number;
}): JSX.Element {
  return (
    <div data-slot="detail-page-placeholder" className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-7 w-80 max-w-full" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-5 w-16 rounded-full" />
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: metadataCards }, (_, index) => (
          <Card key={index} size="sm" className="gap-1.5">
            <CardContent className="flex flex-col gap-1.5 py-1">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-4 w-24" />
            </CardContent>
          </Card>
        ))}
      </div>

      {showTabs ? (
        <div className="flex items-center gap-5 border-b border-border pb-2.5">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-16" />
        </div>
      ) : null}

      <Card>
        <CardHeader className="gap-2">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Skeleton className="h-4 w-full max-w-xl" />
          <Skeleton className="h-4 w-full max-w-lg" />
          <Skeleton className="mt-1 h-40 w-full rounded-lg" />
        </CardContent>
      </Card>
    </div>
  );
}

export function AnalyticsOverviewPlaceholder({
  ariaLabel = "Loading analytics overview"
}: {
  ariaLabel?: string;
}): JSX.Element {
  return (
    <div
      data-slot="analytics-overview-placeholder"
      aria-label={ariaLabel}
      className="flex flex-col gap-6"
    >
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="flex flex-col gap-2 rounded-lg border border-border/80 px-4 py-3.5"
          >
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-3 w-28" />
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-border/80 p-4">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-4 w-36" />
          <div className="flex items-center gap-3">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-16" />
          </div>
        </div>
        <Skeleton className="h-48 w-full rounded-md" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {Array.from({ length: 2 }, (_, cardIndex) => (
          <div
            key={cardIndex}
            className="flex flex-col gap-3 rounded-lg border border-border/80 p-4"
          >
            <Skeleton className="h-4 w-28" />
            <div className="flex flex-col gap-2.5">
              {Array.from({ length: 4 }, (_, rowIndex) => (
                <div key={rowIndex} className="flex items-center gap-3">
                  <Skeleton className="h-3.5 w-32 shrink-0" />
                  <Skeleton className="h-2.5 flex-1 rounded-sm" />
                  <Skeleton className="h-3.5 w-10 shrink-0" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AnalyticsLayoutPlaceholder(): JSX.Element {
  return (
    <div data-slot="analytics-layout-placeholder" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-2.5">
        <div className="flex items-center gap-4">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 w-14" />
          <Skeleton className="h-4 w-14" />
          <Skeleton className="hidden h-4 w-14 sm:block" />
          <Skeleton className="hidden h-4 w-16 md:block" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-20 rounded-md" />
        </div>
      </div>
      <Card>
        <CardHeader className="gap-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </CardHeader>
        <CardContent>
          <AnalyticsOverviewPlaceholder />
        </CardContent>
      </Card>
    </div>
  );
}

export function AnalyticsAudiencesPlaceholder(): JSX.Element {
  return (
    <div
      data-slot="analytics-audiences-placeholder"
      aria-label="Loading audience analytics"
      className="grid grid-cols-1 gap-4 lg:grid-cols-2"
    >
      {Array.from({ length: 4 }, (_, cardIndex) => (
        <Card key={cardIndex} size="sm">
          <CardHeader className="gap-1.5">
            <Skeleton className="h-4 w-28" />
          </CardHeader>
          <CardContent className="flex flex-col gap-2.5">
            {Array.from({ length: 4 }, (_, rowIndex) => (
              <div key={rowIndex} className="flex items-center gap-3">
                <Skeleton className="h-3.5 w-28 shrink-0" />
                <Skeleton className="h-2.5 flex-1 rounded-sm" />
                <Skeleton className="h-3.5 w-12 shrink-0" />
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function WorkspaceAnalyticsPlaceholder(): JSX.Element {
  return (
    <div data-slot="workspace-analytics-placeholder" className="flex flex-col gap-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-3.5 w-64 max-w-full" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-32 rounded-md" />
            <Skeleton className="h-8 w-28 rounded-md" />
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
            {Array.from({ length: 4 }, (_, index) => (
              <div
                key={index}
                className="flex flex-col gap-1.5 rounded-lg border border-border/80 px-3 py-2.5"
              >
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-6 w-16" />
              </div>
            ))}
          </div>
          <Skeleton className="h-56 w-full rounded-lg" />
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="gap-1.5">
          <Skeleton className="h-5 w-44" />
        </CardHeader>
        <CardContent>
          <TablePlaceholder variant="compact" rows={4} columns={5} />
        </CardContent>
      </Card>
    </div>
  );
}

export function ProjectSectionPlaceholder(): JSX.Element {
  return (
    <div data-slot="project-section-placeholder" className="flex flex-col gap-6">
      <StatCardsPlaceholder count={4} />
      <Card>
        <CardHeader className="gap-1.5">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </CardHeader>
        <CardContent>
          <TablePlaceholder variant="inventory" rows={4} showProjectColumn={false} />
        </CardContent>
      </Card>
    </div>
  );
}

export function BillingPagePlaceholder(): JSX.Element {
  return (
    <div data-slot="billing-page-placeholder" className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
      <Card>
        <CardHeader className="gap-1.5">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <Skeleton className="h-7 w-28" />
              <Skeleton className="h-3.5 w-48" />
            </div>
            <Skeleton className="h-9 w-28 rounded-md" />
          </div>
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-4">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-4 w-20" />
              </div>
              <Skeleton className="h-2 w-full rounded-full" />
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="gap-1.5">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3.5 w-56 max-w-full" />
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-9 w-full rounded-md" />
        </CardContent>
      </Card>
    </div>
  );
}

export function ReportsPagePlaceholder(): JSX.Element {
  return (
    <div data-slot="reports-page-placeholder" className="flex flex-col gap-6">
      <Card size="sm">
        <CardContent className="flex items-center justify-between gap-4 py-1">
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-56 max-w-full" />
          </div>
          <Skeleton className="h-6 w-20 rounded-full" />
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="gap-1.5">
          <Skeleton className="h-5 w-32" />
        </CardHeader>
        <CardContent>
          <TablePlaceholder variant="compact" rows={4} columns={4} />
        </CardContent>
      </Card>
    </div>
  );
}

export function SettingsCardPlaceholder({ rows = 3 }: { rows?: number }): JSX.Element {
  return (
    <div data-slot="settings-card-placeholder" className="flex flex-col gap-4">
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="flex flex-col gap-2 rounded-lg border border-border/70 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-44 max-w-full" />
            <Skeleton className="h-3 w-72 max-w-full" />
          </div>
          <Skeleton className="h-8 w-24 shrink-0 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function DashboardIncidentStripPlaceholder(): JSX.Element {
  return (
    <Card
      data-slot="dashboard-incident-strip-placeholder"
      aria-busy="true"
      aria-label="Loading today's incident breakdown"
      className="gap-0 py-0 lg:grid lg:grid-cols-3"
    >
      <div className="min-w-0 space-y-2 px-3 pt-3 pb-1 sm:space-y-3 sm:px-4 sm:pt-4 sm:pb-2 lg:col-span-2">
        <Skeleton className="h-5 w-48 sm:h-6" />
        <Skeleton className="h-4 w-full rounded-full sm:h-5" />
        <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2 sm:gap-x-6">
          <div className="inline-flex items-center gap-1.5">
            <Skeleton className="size-2.5 rounded-full" />
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-3.5 w-5" />
          </div>
          <div className="inline-flex items-center gap-1.5">
            <Skeleton className="size-2.5 rounded-full" />
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3.5 w-5" />
          </div>
          <div className="hidden items-center gap-1.5 sm:inline-flex">
            <Skeleton className="size-2.5 rounded-full" />
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-3.5 w-5" />
          </div>
        </div>
      </div>
      <div className="flex flex-col justify-center border-t border-border px-3 py-1 sm:px-4 sm:py-2 lg:border-t-0 lg:border-l">
        <div className="flex min-h-10 items-center gap-3 py-2">
          <Skeleton className="size-4 shrink-0 rounded-sm" />
          <Skeleton className="h-4 w-40 max-w-full" />
        </div>
        <Separator />
        <div className="flex min-h-10 items-center gap-3 py-2">
          <Skeleton className="size-4 shrink-0 rounded-sm" />
          <Skeleton className="h-4 w-28 max-w-full" />
        </div>
      </div>
    </Card>
  );
}

export function WorkspaceProjectDigestPlaceholder({
  slot = "workspace-project-digest-placeholder"
}: {
  slot?: string;
}): JSX.Element {
  return (
    <Card size="sm" className="gap-3" data-slot={slot} aria-busy="true">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <Skeleton className="h-4 w-44" />
      </CardHeader>
      <CardContent className="space-y-3">
        <Skeleton className="h-3 w-full rounded-full sm:h-3.5" />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <div className="inline-flex items-center gap-1.5 py-0.5">
            <Skeleton className="size-2.5 rounded-full" />
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-3.5 w-5" />
          </div>
          <div className="inline-flex items-center gap-1.5 py-0.5">
            <Skeleton className="size-2.5 rounded-full" />
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3.5 w-5" />
          </div>
          <div className="hidden items-center gap-1.5 py-0.5 sm:inline-flex">
            <Skeleton className="size-2.5 rounded-full" />
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-3.5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function ChartPlaceholder({
  presentation = "compact",
  className
}: {
  presentation?: "compact" | "detail";
  className?: string;
}): JSX.Element {
  const barHeights = ["h-[34%]", "h-[52%]", "h-[44%]", "h-[70%]", "h-[60%]", "h-[48%]", "h-[64%]"];
  return (
    <div
      data-slot="chart-placeholder"
      className={cn(
        "flex flex-col justify-between rounded-md border border-border/60 bg-muted/20 px-4 pt-4 pb-3",
        presentation === "detail" ? "h-52 sm:h-64" : "h-40 sm:h-48",
        className
      )}
    >
      <div className="relative flex flex-1 items-end gap-3 pb-2">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 bottom-2 flex flex-col justify-between"
        >
          <div className="border-t border-border/40" />
          <div className="border-t border-border/40" />
          <div className="border-t border-border/40" />
        </div>
        {barHeights.map((height, index) => (
          <Skeleton key={index} className={cn("relative z-10 flex-1 rounded-t-sm", height)} />
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 pt-1">
        <Skeleton className="h-2.5 w-10" />
        <Skeleton className="h-2.5 w-10" />
        <Skeleton className="h-2.5 w-10" />
        <Skeleton className="hidden h-2.5 w-10 sm:block" />
      </div>
    </div>
  );
}
