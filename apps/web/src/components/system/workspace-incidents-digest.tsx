import { useEffect, useState } from "react";

import {
  IncidentTrendsSchema,
  type IncidentTrends
} from "../../../../../packages/shared-types/src/incident-trends.js";
import { readDashboardJson } from "../../lib/api-client.js";
import { getProjectColorTagHex } from "../../lib/project-color-tags.js";
import { cn } from "../../lib/utils.js";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card.js";
import { ProjectColorTagDot } from "./project-color-tag-dot.js";
import { useOptionalWorkspaceProjects } from "./workspace-projects-context.js";

const INTEGER_FORMAT = new Intl.NumberFormat();

export function WorkspaceIncidentsDigest({
  selectedProjectId,
  onSelectProjectId
}: {
  selectedProjectId: string | null;
  onSelectProjectId: (projectId: string | null) => void;
}): JSX.Element | null {
  const workspaceProjects = useOptionalWorkspaceProjects();
  const [trends, setTrends] = useState<IncidentTrends | null>(null);

  useEffect(() => {
    let active = true;
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const query = new URLSearchParams({ timezone });

    void readDashboardJson(`/v1/incidents/trends?${query.toString()}`, "live")
      .then((value) => {
        if (!active) return;
        const parsed = IncidentTrendsSchema.safeParse(value);
        if (parsed.success) {
          setTrends(parsed.data);
        }
      })
      .catch(() => {
        // Silently omit digest when trends are unavailable.
      });

    return () => {
      active = false;
    };
  }, []);

  if (trends === null) {
    return null;
  }

  const projectsById = new Map(
    (workspaceProjects?.projects ?? []).map((project) => [project.project_id, project])
  );
  const projectEntries = trends.projects.flatMap((row) => {
    const known = projectsById.get(row.project_id);
    const name = known?.name ?? row.name;
    const colorTag = known?.color_tag ?? row.color_tag ?? null;
    if (!name || row.count <= 0) return [];
    return [{ projectId: row.project_id, name, colorTag, count: row.count }];
  });

  if (projectEntries.length === 0) {
    return null;
  }

  return (
    <Card size="sm" className="gap-3" data-slot="workspace-incidents-digest">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-sm">Today&apos;s incidents by project</CardTitle>
        {selectedProjectId !== null ? (
          <button
            type="button"
            onClick={() => onSelectProjectId(null)}
            className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Show all projects
          </button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        <div
          aria-hidden="true"
          className="flex h-3 w-full overflow-hidden rounded-full bg-muted sm:h-3.5"
        >
          {projectEntries.map((entry) => (
            <button
              key={entry.projectId}
              type="button"
              tabIndex={-1}
              title={`${entry.name} · ${INTEGER_FORMAT.format(entry.count)}`}
              className={cn(
                "h-full cursor-pointer bg-muted-foreground transition-opacity hover:brightness-110",
                selectedProjectId !== null && selectedProjectId !== entry.projectId && "opacity-40"
              )}
              style={{
                flex: entry.count,
                backgroundColor: entry.colorTag ? getProjectColorTagHex(entry.colorTag) : undefined
              }}
              onClick={() =>
                onSelectProjectId(selectedProjectId === entry.projectId ? null : entry.projectId)
              }
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {projectEntries.map((entry) => {
            const isSelected = selectedProjectId === entry.projectId;
            return (
              <button
                key={entry.projectId}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectProjectId(isSelected ? null : entry.projectId)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-sm py-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm",
                  isSelected && "font-medium text-foreground underline underline-offset-4"
                )}
              >
                <ProjectColorTagDot colorTag={entry.colorTag} />
                <span className="max-w-40 truncate">{entry.name}</span>
                <span className="font-medium tabular-nums text-foreground">
                  {INTEGER_FORMAT.format(entry.count)}
                </span>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
