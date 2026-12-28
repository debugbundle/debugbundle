import { getOpenImprovementCount } from "../../lib/project-metrics.js";
import { WorkspaceProjectDigestPlaceholder } from "./loading-placeholders.js";
import {
  WorkspaceProjectDigest,
  type WorkspaceProjectDigestEntry
} from "./workspace-project-digest.js";
import { useOptionalWorkspaceProjects } from "./workspace-projects-context.js";

export function WorkspaceImprovementsDigest({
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
      return <WorkspaceProjectDigestPlaceholder slot="workspace-improvements-digest-placeholder" />;
    }
    if (workspaceProjects !== null && !workspaceProjects.failed) {
      return <WorkspaceProjectDigestPlaceholder slot="workspace-improvements-digest-placeholder" />;
    }
    return null;
  }

  const projectEntries: WorkspaceProjectDigestEntry[] = projects
    .flatMap((project) => {
      const count = getOpenImprovementCount(project.metrics);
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
      title="Open improvements by project"
      slot="workspace-improvements-digest"
      itemNounSingular="improvement"
      itemNounPlural="improvements"
      entries={projectEntries}
      selectedProjectId={selectedProjectId}
      onSelectProjectId={onSelectProjectId}
    />
  );
}
