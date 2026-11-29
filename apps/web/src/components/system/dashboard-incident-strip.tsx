import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRightIcon, FileTextIcon, SparklesIcon } from "lucide-react";
import type { IncidentTrends } from "../../../../../packages/shared-types/src/incident-trends.js";
import type { ProjectRecord } from "../../lib/api.js";
import { getProjectColorTagHex } from "../../lib/project-color-tags.js";
import type { DashboardActions } from "../../lib/use-dashboard-insights.js";
import { cn } from "../../lib/utils.js";
import { ProjectColorTagDot } from "./project-color-tag-dot.js";
import { Card, CardTitle } from "../ui/card.js";
import { Separator } from "../ui/separator.js";

export function DashboardIncidentStrip({
  trends,
  projects,
  actions,
  selected,
  select
}: {
  trends: IncidentTrends | null;
  projects: ProjectRecord[] | null;
  actions: DashboardActions;
  selected: string | null;
  select: (id: string) => void;
}): JSX.Element | null {
  const [expanded, setExpanded] = useState(false);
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
  if (!entries.length && !links.length) return null;
  const visible = expanded ? entries : entries.slice(0, 3);
  const hasBoth = entries.length > 0 && links.length > 0;
  return (
    <Card className={cn("gap-0 py-0", hasBoth && "lg:grid lg:grid-cols-3")}>
      {!!entries.length && (
        <div
          className={cn(
            "min-w-0 space-y-2 px-3 pt-3 pb-1 sm:space-y-3 sm:px-4 sm:pt-4 sm:pb-2",
            hasBoth && "lg:col-span-2"
          )}
        >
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
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 sm:gap-x-6">
            {visible.map(({ project, count }) => (
              <button
                key={project.project_id}
                type="button"
                aria-pressed={selected === project.project_id}
                aria-label={`Filter incidents by ${project.name}, ${count.toLocaleString()} ${count === 1 ? "incident" : "incidents"}`}
                onClick={() => select(project.project_id)}
                className="inline-flex min-h-9 min-w-0 items-center gap-1.5 rounded-sm text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:text-foreground aria-pressed:underline sm:text-sm"
              >
                <ProjectColorTagDot colorTag={project.color_tag} />
                <span className="truncate">{project.name}</span>
                <span className="font-medium tabular-nums text-foreground">
                  {count.toLocaleString()}
                </span>
              </button>
            ))}
            {entries.length > 3 && (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
                className="min-h-9 text-xs text-muted-foreground underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                {expanded ? "Show less" : `+${entries.length - 3} more`}
              </button>
            )}
          </div>
        </div>
      )}
      {!!links.length && (
        <div
          className={cn(
            "flex flex-col justify-center px-3 py-1 sm:px-4 sm:py-2",
            hasBoth && "border-t border-border lg:border-t-0 lg:border-l"
          )}
        >
          {links.map(({ to, icon: Icon, label, title }, index) => (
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
          ))}
        </div>
      )}
    </Card>
  );
}
