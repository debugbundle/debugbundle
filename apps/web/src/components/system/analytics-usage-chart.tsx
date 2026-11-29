import { useId, useState } from "react";
import type { AnalyticsUsageSeries } from "../../../../../packages/shared-types/src/analytics.js";
import { CountLineChart } from "./count-line-chart.js";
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
const keys = Object.keys(metrics) as Metric[];

export function AnalyticsUsageChart({
  series,
  chooseMetric = false,
  routeFiltered = false
}: {
  series: AnalyticsUsageSeries | undefined;
  chooseMetric?: boolean;
  routeFiltered?: boolean;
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
  const values = points.map((point) => point[metric]);
  const label = metrics[metric];
  const tooltipFormat = new Intl.DateTimeFormat(undefined, { ...dateOptions, year: "numeric" });
  const chart = !series ? (
    <p className="text-sm text-muted-foreground">Traffic history is unavailable.</p>
  ) : values.every((value) => value === null) ? (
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
      series={[{ label, values }]}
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
            <Select value={metric} onValueChange={(value) => setSelected(value as Metric)}>
              <SelectTrigger aria-label="Traffic metric" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {keys.map((key) => (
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
          </CardAction>
        )}
      </CardHeader>
      <CardContent>{chart}</CardContent>
    </Card>
  );
}
