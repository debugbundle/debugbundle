import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRightIcon, FileTextIcon, SparklesIcon } from "lucide-react";
import type { IncidentTrends } from "../../../../../packages/shared-types/src/incident-trends.js";
import type { ProjectRecord } from "../../lib/api.js";
import { getProjectColorTagHex } from "../../lib/project-color-tags.js";
import type { DashboardActions } from "../../lib/use-dashboard-insights.js";
import { cn } from "../../lib/utils.js";
import { DashboardIncidentStripPlaceholder } from "./loading-placeholders.js";
import { ProjectColorTagDot } from "./project-color-tag-dot.js";
import { Card, CardTitle } from "../ui/card.js";
import { Separator } from "../ui/separator.js";
import { Skeleton } from "../ui/skeleton.js";

export function DashboardIncidentStrip({
  trends,
  projects,
  actions,
  selected,
  select,
  isLoading = false,
  trendsLoading = false,
  actionsLoading = false
}: {
  trends: IncidentTrends | null;
  projects: ProjectRecord[] | null;
  actions: DashboardActions;
  selected: string | null;
  select: (id: string) => void;
  isLoading?: boolean;
  trendsLoading?: boolean;
  actionsLoading?: boolean;
}): JSX.Element | null {
  const byId = new Map(projects?.map((p) => [p.project_id, p]));
  const entries = (trends?.projects ?? []).flatMap((row) => {
    const project =
      byId.get(row.project_id) ??
      (row.name
        ? { project_id: row.project_id, name: row.name, color_tag: row.color_tag ?? null }
        : null);
    return row.count && project ? [{ project, count: row.count }] : [];
  });
  const links = [
    ...(actions.improvements
      ? [
          {
            to: "/improvements",
            icon: SparklesIcon,
            title: undefined,
            label: `${actions.improvements.toLocaleString()} ${actions.improvements === 1 ? "improvement" : "improvements"} to review`
          }
        ]
      : []),
    ...(actions.report
      ? [
          {
            to: actions.report.path,
            icon: FileTextIcon,
            label: actions.report.label,
            title: actions.report.title
          }
        ]
      : [])
  ];
  if (!entries.length && !links.length) {
    return isLoading ? <DashboardIncidentStripPlaceholder /> : null;
  }
  const expectsEntries =
    entries.length === 0 &&
    trendsLoading &&
    (projects === null || projects.some((p) => p.metrics.attention_incidents_today > 0));
  const expectsLinks = links.length === 0 && actionsLoading;
  const showEntriesColumn = entries.length > 0 || expectsEntries;
  const showLinksColumn = links.length > 0 || expectsLinks;
  const hasBoth = showEntriesColumn && showLinksColumn;
  return (
    <Card className={cn("gap-0 py-0", hasBoth && "lg:grid lg:grid-cols-3")}>
      {showEntriesColumn && (
        <div
          className={cn(
            "min-w-0 space-y-2 px-3 pt-3 pb-1 sm:space-y-3 sm:px-4 sm:pt-4 sm:pb-2",
            hasBoth && "lg:col-span-2"
          )}
        >
          {entries.length > 0 ? (
            <>
              <CardTitle className="text-sm sm:text-base">Today’s incidents by project</CardTitle>
              <div
                aria-hidden="true"
                className="flex h-4 w-full overflow-hidden rounded-full bg-muted sm:h-5"
              >
                {entries.map(({ project, count }) => (
                  <button
                    key={project.project_id}
                    type="button"
                    tabIndex={-1}
                    title={`${project.name} · ${count.toLocaleString()}`}
                    className="h-full cursor-pointer bg-muted-foreground hover:brightness-110"
                    style={{
                      flex: count,
                      backgroundColor: project.color_tag
                        ? getProjectColorTagHex(project.color_tag)
                        : undefined
                    }}
                    onClick={() => select(project.project_id)}
                  />
                ))}
              </div>
              <ProjectIncidentLegend entries={entries} selected={selected} select={select} />
            </>
          ) : (
            <>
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
              </div>
            </>
          )}
        </div>
      )}
      {showLinksColumn && (
        <div
          className={cn(
            "flex flex-col justify-center px-3 py-1 sm:px-4 sm:py-2",
            hasBoth && "border-t border-border lg:border-t-0 lg:border-l"
          )}
        >
          {links.length > 0 ? (
            links.map(({ to, icon: Icon, label, title }, index) => (
              <div key={to}>
                {index > 0 && <Separator />}
                <Link
                  to={to}
                  title={title}
                  className="flex min-h-10 items-center gap-3 rounded-sm py-2 text-sm hover:text-foreground/80 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1">{label}</span>
                  <ChevronRightIcon
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                </Link>
              </div>
            ))
          ) : (
            <>
              <div className="flex min-h-10 items-center gap-3 py-2">
                <Skeleton className="size-4 shrink-0 rounded-sm" />
                <Skeleton className="h-4 w-40 max-w-full" />
              </div>
              <Separator />
              <div className="flex min-h-10 items-center gap-3 py-2">
                <Skeleton className="size-4 shrink-0 rounded-sm" />
                <Skeleton className="h-4 w-28 max-w-full" />
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

function ProjectIncidentLegend({
  entries,
  selected,
  select
}: {
  entries: { project: Pick<ProjectRecord, "project_id" | "name" | "color_tag">; count: number }[];
  selected: string | null;
  select: (id: string) => void;
}): JSX.Element {
  const row = useRef<HTMLDivElement>(null);
  const moreLabel = useRef<HTMLSpanElement>(null);
  const [visibleCount, setVisibleCount] = useState(entries.length);
  const [expanded, setExpanded] = useState(false);

  useLayoutEffect(() => {
    const container = row.current!;
    const measure = moreLabel.current!;
    const buttons = Array.from(
      container.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")
    );
    function update(): void {
      const available = container.getBoundingClientRect().width;
      if (!available) return;
      const gap = parseFloat(getComputedStyle(container).columnGap) || 0;
      const widths = buttons.map((button) => button.getBoundingClientRect().width);
      let count = widths.length;
      let used = widths.reduce((sum, width) => sum + width, gap * (count - 1));
      // Check the whole row before reserving any space for the overflow control.
      if (used <= available) {
        setExpanded(false);
      } else {
        while (count > 0) {
          count -= 1;
          used -= widths[count]! + gap;
          if (used > available) continue;
          measure.textContent = `+${widths.length - count} more`;
          if (used + gap + measure.getBoundingClientRect().width <= available) break;
        }
      }
      setVisibleCount(count);
    }

    update();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(update);
    observer?.observe(container);
    buttons.forEach((button) => observer?.observe(button));
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [entries]);

  return (
    <div ref={row} className="relative flex min-w-0 flex-wrap items-center gap-x-4 sm:gap-x-6">
      {entries.map(({ project, count }, index) => {
        const hidden = !expanded && index >= visibleCount;
        return (
          <button
            key={project.project_id}
            type="button"
            aria-pressed={selected === project.project_id}
            aria-label={`Filter incidents by ${project.name}, ${count.toLocaleString()} ${count === 1 ? "incident" : "incidents"}`}
            aria-hidden={hidden || undefined}
            tabIndex={hidden ? -1 : undefined}
            onClick={() => select(project.project_id)}
            className={cn(
              "inline-flex min-h-9 w-max max-w-full flex-none items-center gap-1.5 rounded-sm text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:text-foreground aria-pressed:underline sm:text-sm",
              hidden && "invisible absolute start-0 top-0"
            )}
          >
            <ProjectColorTagDot colorTag={project.color_tag} />
            <span className="truncate">{project.name}</span>
            <span className="font-medium tabular-nums text-foreground">
              {count.toLocaleString()}
            </span>
          </button>
        );
      })}
      <span
        ref={moreLabel}
        aria-hidden="true"
        className="invisible absolute start-0 top-0 w-max text-xs"
      />
      {visibleCount < entries.length && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="min-h-9 text-xs text-muted-foreground underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {expanded ? "Show less" : `+${entries.length - visibleCount} more`}
        </button>
      )}
    </div>
  );
}
