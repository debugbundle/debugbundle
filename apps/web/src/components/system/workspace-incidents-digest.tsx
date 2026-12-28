import { getProjectColorTagHex } from "../../lib/project-color-tags.js";
import { getActiveIncidentCount } from "../../lib/project-metrics.js";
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
  const projects = workspaceProjects?.projects ?? null;

  if (projects === null) {
    return null;
  }

  const projectEntries = projects
    .flatMap((project) => {
      const count = getActiveIncidentCount(project.metrics);
      if (!project.name || count <= 0) return [];
      return [
        {
          projectId: project.project_id,
          name: project.name,
          colorTag: project.color_tag ?? null,
          count
        }
      ];
    })
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name));

  if (projectEntries.length === 0 && selectedProjectId === null) {
    return null;
  }

  return (
    <Card size="sm" className="gap-3" data-slot="workspace-incidents-digest">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-sm">Open incidents by project</CardTitle>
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
      {projectEntries.length > 0 ? (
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
                  selectedProjectId !== null &&
                    selectedProjectId !== entry.projectId &&
                    "opacity-40"
                )}
                style={{
                  flex: entry.count,
                  backgroundColor: entry.colorTag
                    ? getProjectColorTagHex(entry.colorTag)
                    : undefined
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
                  aria-label={`Filter incidents by ${entry.name}, ${INTEGER_FORMAT.format(entry.count)} open ${entry.count === 1 ? "incident" : "incidents"}`}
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
      ) : null}
    </Card>
  );
}
