import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTheme } from "../../lib/theme.js";
import { cn } from "../../lib/utils.js";

export interface CountSeries {
  label: string;
  values: readonly (number | null)[];
  color?: string;
  dashed?: boolean;
}

interface ChartPlot {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  x: (index: number) => number;
  y: (value: number) => number;
}

function positionTooltip(
  plot: ChartPlot,
  x: number,
  value: number | null | undefined
): CSSProperties {
  const gap = 8;
  const placeRight = x <= plot.width / 2;
  const y = value == null ? plot.top : plot.y(value);

  // Use the side with more room, and keep the box on the chart at either edge.
  return {
    ...(placeRight ? { left: x + gap } : { right: plot.width - x + gap }),
    ...(y <= plot.height / 2 ? { top: y } : { bottom: plot.height - y }),
    maxWidth: (placeRight ? plot.width - x : x) - gap * 2
  };
}

const number = new Intl.NumberFormat();

function isSeriesDashed(entry: CountSeries, index: number): boolean {
  if (entry.dashed !== undefined) return entry.dashed;
  return entry.color === undefined && index > 0;
}

/** Bounded daily/hourly series. Null values leave a gap in the plotted line. */
export function CountLineChart({
  className,
  label,
  dates,
  series,
  unit = "",
  interactive = false,
  presentation = "compact",
  tooltipDates,
  hideLegend = false
}: {
  className?: string;
  label: string;
  dates: readonly string[];
  series: readonly CountSeries[];
  unit?: string;
  interactive?: boolean;
  presentation?: "compact" | "detail";
  tooltipDates?: readonly string[] | undefined;
  hideLegend?: boolean;
}): JSX.Element {
  const detailed = presentation === "detail";
  const canvas = useRef<HTMLCanvasElement>(null);
  const [plot, setPlot] = useState<ChartPlot>();
  const [active, setActive] = useState<number | null>(null);
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const draw = (): void => {
      const geometry = drawChart(element, dates, series, unit, detailed);
      if (interactive) setPlot(geometry);
    };
    draw();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(draw);
    observer.observe(element);
    return () => observer.disconnect();
  }, [dates, series, unit, resolvedTheme, interactive, detailed]);
  const activeIndex =
    interactive && active !== null && dates.length > 0 ? Math.min(active, dates.length - 1) : null;
  const guideX = activeIndex !== null ? plot?.x(activeIndex) : undefined;
  const activeValues =
    activeIndex === null
      ? []
      : series
          .map((entry, index) => ({ entry, index, value: entry.values[activeIndex] }))
          .filter(
            (item): item is { entry: CountSeries; index: number; value: number } =>
              item.value != null
          );
  const anchorValue = activeValues.reduce<number | undefined>(
    (highest, item) => (highest === undefined || item.value > highest ? item.value : highest),
    undefined
  );
  const tooltipStyle =
    plot && guideX !== undefined ? positionTooltip(plot, guideX, anchorValue) : undefined;

  return (
    <figure className={cn("flex min-w-0 flex-col gap-3", className)}>
      {!hideLegend && (!detailed || series.length > 1) && (
        <figcaption className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
          {series.map((entry, index) => (
            <span key={entry.label} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={cn(
                  "w-4 border-t-2",
                  isSeriesDashed(entry, index) && "border-dashed",
                  entry.color === undefined &&
                    (index === 0 ? "border-chart-2" : "border-foreground")
                )}
                style={entry.color ? { borderColor: entry.color } : undefined}
              />
              {entry.label}
            </span>
          ))}
        </figcaption>
      )}
      <div
        className={cn(
          "relative rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          detailed ? "h-52 sm:h-64" : "h-40 sm:h-48"
        )}
        tabIndex={interactive ? 0 : undefined}
        aria-label={interactive ? "Use left and right arrows to inspect chart values" : undefined}
        onFocus={
          interactive && dates.length > 0
            ? () => setActive((index) => index ?? dates.length - 1)
            : undefined
        }
        onBlur={interactive ? () => setActive(null) : undefined}
        onKeyDown={
          interactive
            ? (event) => {
                if (event.key === "Escape") {
                  setActive(null);
                  return;
                }
                if (dates.length === 0 || (event.key !== "ArrowLeft" && event.key !== "ArrowRight"))
                  return;
                event.preventDefault();
                const step = event.key === "ArrowRight" ? 1 : -1;
                setActive((index) => Math.max(0, Math.min(dates.length - 1, (index ?? 0) + step)));
              }
            : undefined
        }
        onPointerMove={
          interactive
            ? (event) => {
                if (!plot || dates.length === 0) return;
                const { left, right } = plot;
                const fraction =
                  (event.clientX - event.currentTarget.getBoundingClientRect().left - left) /
                  (right - left);
                setActive(Math.round(Math.max(0, Math.min(1, fraction)) * (dates.length - 1)));
              }
            : undefined
        }
        onPointerLeave={interactive ? () => setActive(null) : undefined}
      >
        <canvas ref={canvas} className="block size-full" role="img" aria-label={label} />
        {plot && guideX !== undefined && (
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute border-l border-muted-foreground/50",
              detailed && "border-dashed"
            )}
            style={{ left: guideX, top: plot.top, height: plot.bottom - plot.top }}
          />
        )}
        {detailed &&
          plot &&
          guideX !== undefined &&
          activeValues.map(({ entry, index, value }) => (
            <div
              key={entry.label}
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-popover ring-1 ring-foreground",
                entry.color === undefined && (index === 0 ? "bg-chart-2" : "bg-foreground")
              )}
              style={{
                left: guideX,
                top: plot.y(value),
                ...(entry.color ? { backgroundColor: entry.color } : {})
              }}
            />
          ))}
        {activeIndex !== null && (
          <output
            className={
              tooltipStyle
                ? cn(
                    "pointer-events-none absolute z-10 grid gap-2 rounded-lg border border-border bg-popover px-3 py-2.5 text-xs text-popover-foreground shadow-md",
                    series.length > 2 ? "w-48" : "w-40"
                  )
                : "sr-only"
            }
            style={tooltipStyle}
          >
            <span className="font-semibold">
              {tooltipDates?.[activeIndex] ?? dates[activeIndex]}
            </span>
            {series.map((entry, index) => {
              const value = entry.values[activeIndex];
              return (
                <span key={entry.label} className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      entry.color === undefined && (index === 0 ? "bg-chart-2" : "bg-foreground")
                    )}
                    style={entry.color ? { backgroundColor: entry.color } : undefined}
                  />
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {entry.label}{" "}
                  </span>
                  <span className="shrink-0 font-medium tabular-nums">
                    {value == null ? "No data" : number.format(value) + (unit ? ` ${unit}` : "")}
                  </span>
                </span>
              );
            })}
          </output>
        )}
      </div>
    </figure>
  );
}

function resolveCanvasColor(
  style: CSSStyleDeclaration,
  rawColor: string | undefined,
  fallbackVar: string
): string {
  if (rawColor === undefined) {
    return style.getPropertyValue(fallbackVar).trim();
  }
  const cssVarMatch = /^var\((--[^),]+)\)$/.exec(rawColor.trim());
  if (cssVarMatch !== null) {
    return (
      style.getPropertyValue(cssVarMatch[1]!).trim() || style.getPropertyValue(fallbackVar).trim()
    );
  }
  return rawColor;
}

function drawChart(
  canvas: HTMLCanvasElement,
  dates: readonly string[],
  series: readonly CountSeries[],
  unit: string,
  detailed: boolean
): ChartPlot | undefined {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width === 0 || height === 0 || dates.length === 0) return;
  const context = canvas.getContext("2d");
  if (!context) return;

  const style = getComputedStyle(canvas);
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.scale(ratio, ratio);
  context.font = `${detailed ? 12 : 11}px ${style.fontFamily}`;
  const peak = Math.max(1, ...series.flatMap(({ values }) => values.map((value) => value ?? 0)));
  const step = Math.ceil(peak / 4);
  const steps = Math.ceil(peak / step);
  const axisLabel = (value: number): string =>
    unit === "" ? number.format(value) : `${number.format(value)} ${unit}`;
  const labelWidth = Math.max(...dates.map((date) => context.measureText(date).width));
  const labelInset = Math.ceil(labelWidth / 2) + 4;
  const left = Math.max(
    Math.ceil(context.measureText(axisLabel(steps * step)).width) + 12,
    labelInset
  );
  const right = width - Math.max(22, labelInset);
  const top = 10;
  const bottom = height - 24;
  if (right <= left || bottom <= top) return;
  const x = (index: number): number =>
    left + (index / Math.max(1, dates.length - 1)) * (right - left);
  const y = (value: number): number => bottom - (value / (steps * step)) * (bottom - top);

  context.strokeStyle = style.getPropertyValue("--border").trim();
  context.fillStyle = style.getPropertyValue("--muted-foreground").trim();
  context.textBaseline = "middle";
  context.textAlign = "right";
  for (let index = 0; index <= steps; index += 1) {
    const value = index * step;
    const position = y(value);
    context.beginPath();
    context.moveTo(left, position);
    context.lineTo(right, position);
    context.stroke();
    if (value > 0) context.fillText(axisLabel(value), left - 8, position);
  }
  context.textAlign = "center";
  const ticks = Math.max(
    1,
    Math.min(dates.length, Math.floor(width / Math.max(72, labelWidth + 12)), 7)
  );
  for (let index = 0; index < ticks; index += 1) {
    const date = Math.round((index * (dates.length - 1)) / Math.max(1, ticks - 1));
    context.fillText(dates[date]!, x(date), height - 9);
  }

  const markerRadius = detailed && dates.length <= 14 ? 3 : 2;
  for (const [index, dataset] of series.entries()) {
    const colour = resolveCanvasColor(
      style,
      dataset.color,
      index === 0 ? "--chart-2" : "--foreground"
    );
    context.strokeStyle = colour;
    context.fillStyle = colour;
    context.lineWidth = 2;
    context.setLineDash(isSeriesDashed(dataset, index) ? [5, 4] : []);
    context.beginPath();
    let connected = false;
    dataset.values.forEach((value, day) => {
      if (value === null) {
        connected = false;
        return;
      }
      if (connected) context.lineTo(x(day), y(value));
      else context.moveTo(x(day), y(value));
      connected = true;
    });
    context.stroke();
    dataset.values.forEach((value, day) => {
      if (
        value === null ||
        (!detailed && (dataset.values[day - 1] != null || dataset.values[day + 1] != null))
      )
        return;
      context.beginPath();
      context.arc(x(day), y(value), markerRadius, 0, 2 * Math.PI);
      context.fill();
    });
  }
  return { width, height, left, right, top, bottom, x, y };
}
