import { useEffect, useState } from "react";

import { WorkspaceAnalyticsPlaceholder } from "../components/system/loading-placeholders.js";
import { PageHeader } from "../components/system/page-header.js";
import { PendingContent } from "../components/system/pending-content.js";
import { WorkspaceAnalyticsOpportunities } from "../components/system/workspace-analytics-opportunities.js";
import { WorkspaceAnalyticsTrafficCard } from "../components/system/workspace-analytics-traffic-card.js";
import { useOptionalWorkspaceProjects } from "../components/system/workspace-projects-context.js";
import { Notice } from "../components/ui/notice.js";
import { listProjects, peekProjects, type ProjectRecord } from "../lib/api.js";

export function WorkspaceAnalyticsPage(): JSX.Element {
  const workspaceProjects = useOptionalWorkspaceProjects();
  const [projects, setProjects] = useState<ProjectRecord[] | null>(
    () => workspaceProjects?.projects ?? peekProjects() ?? null
  );
  const [projectsUnavailable, setProjectsUnavailable] = useState(false);

  useEffect(() => {
    if (workspaceProjects?.projects !== null && workspaceProjects?.projects !== undefined) {
      setProjects(workspaceProjects.projects);
      setProjectsUnavailable(false);
    }
  }, [workspaceProjects?.projects]);

  useEffect(() => {
    let active = true;
    void listProjects()
      .then((response) => {
        if (active) setProjects(response);
      })
      .catch(() => {
        if (active) {
          setProjects((current) => current ?? []);
          setProjectsUnavailable(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader description="Cross-project product traffic trends and analytics opportunities for this workspace." />

      {projectsUnavailable ? (
        <Notice title="Project filter unavailable" tone="warning">
          Analytics inventory data is still available, but project names could not be loaded for the
          filter control.
        </Notice>
      ) : null}

      {projects === null ? (
        <PendingContent className="min-h-[560px]" label="Loading workspace analytics">
          <WorkspaceAnalyticsPlaceholder />
        </PendingContent>
      ) : (
        <>
          <WorkspaceAnalyticsTrafficCard projects={projects} />
          <WorkspaceAnalyticsOpportunities projects={projects} />
        </>
      )}
    </div>
  );
}
