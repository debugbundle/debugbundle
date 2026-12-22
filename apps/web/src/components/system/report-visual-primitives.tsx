import {
  ArrowDownRightIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  type LucideIcon
} from "lucide-react";
import type { ReactNode } from "react";
import {
  reportCoverageLabel,
  reportCoverageTone,
  type ReportCoverageState,
  type ReportKpiItem,
  type ReportSemanticTone
} from "../../../../../packages/smart-reports/src/report-presentation.js";
import { cn } from "../../lib/utils.js";
import { Badge } from "../ui/badge.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card.js";

export function reportToneBadgeVariant(
  tone: ReportSemanticTone
): "default" | "secondary" | "destructive" | "outline" | "warning" | "success" {
  switch (tone) {
    case "destructive":
      return "destructive";
    case "warning":
      return "warning";
    case "positive":
      return "success";
    case "info":
      return "secondary";
    case "neutral":
      return "outline";
  }
}

const TOP_ACCENT_CLASS: Record<ReportSemanticTone, string> = {
  positive: "border-t-emerald-600 dark:border-t-emerald-400",
  warning: "border-t-amber-500 dark:border-t-amber-400",
  destructive: "border-t-destructive",
  info: "border-t-chart-2",
  neutral: "border-t-border"
};

const LEFT_ACCENT_CLASS: Record<ReportSemanticTone, string> = {
  positive: "border-l-emerald-600 dark:border-l-emerald-400",
  warning: "border-l-amber-500 dark:border-l-amber-400",
  destructive: "border-l-destructive",
  info: "border-l-chart-2",
  neutral: "border-l-foreground/40"
};

const DOT_CLASS: Record<ReportSemanticTone, string> = {
  positive: "bg-emerald-600 dark:bg-emerald-400",
  warning: "bg-amber-500 dark:bg-amber-400",
  destructive: "bg-destructive",
  info: "bg-chart-2",
  neutral: "bg-muted-foreground/50"
};

export function ReportToneBadge({
  tone,
  children,
  className
}: {
  tone: ReportSemanticTone;
  children: ReactNode;
  className?: string;
}): JSX.Element {
  return (
    <Badge variant={reportToneBadgeVariant(tone)} className={className}>
      {children}
    </Badge>
  );
}

export function ReportDeltaBadge({
  label,
  direction,
  tone,
  className
}: {
  label: string;
  direction: "up" | "down" | "flat" | "none";
  tone: "positive" | "negative" | "neutral";
  className?: string;
}): JSX.Element {
  const Icon =
    direction === "up"
      ? ArrowUpRightIcon
      : direction === "down"
        ? ArrowDownRightIcon
        : direction === "flat"
          ? ArrowRightIcon
          : null;
  const variant = tone === "positive" ? "success" : tone === "negative" ? "destructive" : "outline";
  return (
    <Badge variant={variant} className={cn("tabular-nums", className)}>
      {Icon ? <Icon aria-hidden="true" className="size-3" /> : null}
      <span>{label}</span>
    </Badge>
  );
}

export interface ReportKpiCardItem {
  id: string;
  label: string;
  value: string;
  detail: string;
  tone: ReportSemanticTone;
  icon?: LucideIcon | undefined;
  badge?: { label: string; tone: ReportSemanticTone } | undefined;
  delta?: ReportKpiItem["delta"] | undefined;
}

export function ReportKpiStrip({
  items,
  ariaLabel = "Key metrics"
}: {
  items: ReportKpiCardItem[];
  ariaLabel?: string;
}): JSX.Element {
  return (
    <section aria-label={ariaLabel} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <Card
            key={item.id}
            className={cn(
              "h-full gap-2 border-t-2 py-3 sm:gap-2.5 sm:py-4",
              TOP_ACCENT_CLASS[item.tone]
            )}
          >
            <CardHeader className="flex flex-row items-start justify-between gap-2 px-3 sm:px-4">
              <CardDescription className="text-xs font-medium">{item.label}</CardDescription>
              {Icon ? (
                <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              ) : null}
            </CardHeader>
            <CardContent className="flex flex-1 flex-col justify-between gap-2 px-3 sm:px-4">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-xl font-semibold tabular-nums sm:text-2xl">
                  {item.value}
                </CardTitle>
                {item.badge ? (
                  <ReportToneBadge tone={item.badge.tone}>{item.badge.label}</ReportToneBadge>
                ) : null}
              </div>
              <div className="flex flex-col gap-1">
                {item.delta ? (
                  <div>
                    <ReportDeltaBadge
                      label={item.delta.label}
                      direction={item.delta.direction}
                      tone={item.delta.tone}
                    />
                  </div>
                ) : null}
                <p className="text-xs leading-snug text-muted-foreground">{item.detail}</p>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </section>
  );
}

export function ReportPriorityCard({
  rank,
  tone = "neutral",
  badges,
  title,
  action,
  rationale,
  footer
}: {
  rank?: number | undefined;
  tone?: ReportSemanticTone | undefined;
  badges?: ReactNode;
  title: ReactNode;
  action?: ReactNode;
  rationale?: ReactNode;
  footer?: ReactNode;
}): JSX.Element {
  return (
    <article
      className={cn(
        "flex min-w-0 flex-col gap-2 rounded-lg border border-l-[3px] bg-muted/20 p-4",
        LEFT_ACCENT_CLASS[tone]
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        {rank === undefined ? null : (
          <span
            aria-hidden="true"
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-foreground text-xs font-semibold tabular-nums text-background"
          >
            {rank}
          </span>
        )}
        {badges}
      </div>
      <div className="min-w-0 break-words">{title}</div>
      {action ? <div className="text-sm leading-relaxed text-foreground">{action}</div> : null}
      {rationale ? (
        <div className="text-sm leading-relaxed text-muted-foreground">{rationale}</div>
      ) : null}
      {footer ? <div className="pt-1">{footer}</div> : null}
    </article>
  );
}

export function ReportCoverageBadges({
  coverage
}: {
  coverage: {
    lifecycle: ReportCoverageState;
    availability: ReportCoverageState;
    analytics: ReportCoverageState;
  };
}): JSX.Element {
  const entries = [
    { label: "Lifecycle", state: coverage.lifecycle },
    { label: "Health", state: coverage.availability },
    { label: "Analytics", state: coverage.analytics }
  ] as const;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {entries.map(({ label, state }) => {
        const tone = reportCoverageTone(state);
        return (
          <Badge key={label} variant="outline" className="gap-1.5 font-normal">
            <span
              aria-hidden="true"
              className={cn("size-1.5 shrink-0 rounded-full", DOT_CLASS[tone])}
            />
            <span>
              {label}: {reportCoverageLabel(state)}
            </span>
          </Badge>
        );
      })}
    </div>
  );
}
