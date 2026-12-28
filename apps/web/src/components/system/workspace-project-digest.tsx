import type { ProjectColorTag } from "../../../../../packages/shared-types/src/index.js";
import { getProjectColorTagHex } from "../../lib/project-color-tags.js";
import { cn } from "../../lib/utils.js";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card.js";
import { ProjectColorTagDot } from "./project-color-tag-dot.js";

const INTEGER_FORMAT = new Intl.NumberFormat();

export interface WorkspaceProjectDigestEntry {
  projectId: string;
  name: string;
  colorTag: ProjectColorTag | null;
  count: number;
}

export function WorkspaceProjectDigest({
  title,
  slot,
  itemNounSingular,
  itemNounPlural,
  entries,
  selectedProjectId,
  onSelectProjectId
}: {
  title: string;
  slot: string;
  itemNounSingular: string;
  itemNounPlural: string;
  entries: WorkspaceProjectDigestEntry[];
  selectedProjectId: string | null;
  onSelectProjectId: (projectId: string | null) => void;
}): JSX.Element | null {
  if (entries.length === 0 && selectedProjectId === null) {
    return null;
  }

  return (
    <Card size="sm" className="gap-3" data-slot={slot}>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-sm">{title}</CardTitle>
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
      {entries.length > 0 ? (
        <CardContent className="space-y-3">
          <div
            aria-hidden="true"
            className="flex h-3 w-full overflow-hidden rounded-full bg-muted sm:h-3.5"
          >
            {entries.map((entry) => (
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
            {entries.map((entry) => {
              const isSelected = selectedProjectId === entry.projectId;
              return (
                <button
                  key={entry.projectId}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`Filter ${itemNounPlural} by ${entry.name}, ${INTEGER_FORMAT.format(entry.count)} open ${entry.count === 1 ? itemNounSingular : itemNounPlural}`}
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
