import { getActiveIncidentCount } from "../../lib/project-metrics.js";
import { WorkspaceProjectDigestPlaceholder } from "./loading-placeholders.js";
import {
  WorkspaceProjectDigest,
  type WorkspaceProjectDigestEntry
} from "./workspace-project-digest.js";
import { useOptionalWorkspaceProjects } from "./workspace-projects-context.js";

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
    if (workspaceProjects !== null && !workspaceProjects.failed) {
      return <WorkspaceProjectDigestPlaceholder slot="workspace-incidents-digest-placeholder" />;
    }
    return null;
  }

  const projectEntries: WorkspaceProjectDigestEntry[] = projects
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

  return (
    <WorkspaceProjectDigest
      title="Open incidents by project"
      slot="workspace-incidents-digest"
      itemNounSingular="incident"
      itemNounPlural="incidents"
      entries={projectEntries}
      selectedProjectId={selectedProjectId}
      onSelectProjectId={onSelectProjectId}
    />
  );
}
