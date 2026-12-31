import { useId, useState } from "react";
import type {
  AnalyticsBreakdownBy,
  AnalyticsUsageSeries
} from "../../../../../packages/shared-types/src/analytics.js";
import { formatAnalyticsDimensionValue } from "../../lib/analytics-presentation.js";
import { CountLineChart, type CountSeries } from "./count-line-chart.js";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "../ui/card.js";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "../ui/select.js";

const metrics = {
  sessions: "Sessions",
  active_visitors: "Active visitors",
  pageviews: "Page views",
  conversions: "Conversions"
} as const;

type Metric = keyof typeof metrics;
const metricKeys = Object.keys(metrics) as Metric[];

export type AnalyticsChartBreakdownChoice = "none" | AnalyticsBreakdownBy;

const breakdownOptions: Array<{ value: AnalyticsChartBreakdownChoice; label: string }> = [
  { value: "none", label: "Total" },
  { value: "service", label: "Split by service" },
  { value: "referrer", label: "Split by referrer" },
  { value: "country", label: "Split by country" },
  { value: "language", label: "Split by language" },
  { value: "device_type", label: "Split by device" },
  { value: "browser", label: "Split by browser" },
  { value: "os", label: "Split by OS" }
];

const BREAKDOWN_COLORS = [
  "var(--chart-2)",
  "var(--chart-1)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)"
] as const;

export function AnalyticsUsageChart({
  series,
  chooseMetric = false,
  routeFiltered = false,
  breakdownBy = "none",
  onBreakdownByChange
}: {
  series: AnalyticsUsageSeries | undefined;
  chooseMetric?: boolean;
  routeFiltered?: boolean;
  breakdownBy?: AnalyticsChartBreakdownChoice;
  onBreakdownByChange?: (value: AnalyticsChartBreakdownChoice) => void;
}): JSX.Element {
  const headingId = useId();
  const [selected, setSelected] = useState<Metric>("sessions");
  const metric = routeFiltered && selected === "active_visitors" ? "sessions" : selected;
  const bucketSeconds = series?.bucket_seconds ?? 86400;
  const dateOptions: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...(bucketSeconds < 86400 ? { hour: "numeric" } : {})
  };
  const points = series?.points ?? [];
  const dateFormat = new Intl.DateTimeFormat(undefined, dateOptions);
  const dates = points.map(({ starts_at }) => dateFormat.format(new Date(starts_at)));
  const totalValues = points.map((point) => point[metric]);
  const label = metrics[metric];
  const tooltipFormat = new Intl.DateTimeFormat(undefined, { ...dateOptions, year: "numeric" });

  const activeBreakdown =
    breakdownBy !== "none" && series?.breakdown && series.breakdown.by === breakdownBy
      ? series.breakdown
      : undefined;

  const chartSeries: CountSeries[] =
    activeBreakdown && activeBreakdown.series.length > 0
      ? activeBreakdown.series.map((entry, index) => {
          const isOther = entry.value === "Other";
          const formattedLabel = isOther
            ? "Other"
            : formatAnalyticsDimensionValue(activeBreakdown.by, entry.value);
          return {
            label: formattedLabel,
            values: entry[metric],
            color: isOther
              ? "var(--muted-foreground)"
              : (BREAKDOWN_COLORS[index % BREAKDOWN_COLORS.length] ?? "var(--chart-2)"),
            dashed: isOther
          };
        })
      : [{ label, values: totalValues }];

  const allNull = chartSeries.every((dataset) => dataset.values.every((value) => value === null));

  const chart = !series ? (
    <p className="text-sm text-muted-foreground">Traffic history is unavailable.</p>
  ) : allNull ? (
    <p className="text-sm text-muted-foreground">
      No {label.toLowerCase()} recorded in this window.
    </p>
  ) : (
    <CountLineChart
      label={label + " over time (UTC)"}
      dates={dates}
      tooltipDates={
        chooseMetric
          ? points.map(({ starts_at }) => tooltipFormat.format(new Date(starts_at)))
          : undefined
      }
      series={chartSeries}
      presentation={chooseMetric ? "detail" : "compact"}
      interactive
    />
  );

  if (!chooseMetric) return chart;

  return (
    <Card role="region" aria-labelledby={headingId} className="bg-background/60">
      <CardHeader className="items-center">
        <CardTitle id={headingId}>Traffic over time</CardTitle>
        {series && (
          <CardAction>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {onBreakdownByChange ? (
                <Select
                  value={breakdownBy}
                  onValueChange={(value) =>
                    onBreakdownByChange(value as AnalyticsChartBreakdownChoice)
                  }
                >
                  <SelectTrigger aria-label="Split chart by" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {breakdownOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              ) : null}
              <Select value={metric} onValueChange={(value) => setSelected(value as Metric)}>
                <SelectTrigger aria-label="Traffic metric" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {metricKeys.map((key) => (
                      <SelectItem
                        key={key}
                        value={key}
                        disabled={routeFiltered && key === "active_visitors"}
                      >
                        {metrics[key]}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>{chart}</CardContent>
    </Card>
  );
}
