import { PendingContent } from "../components/system/pending-content.js";
import { useEffect, useState } from "react";

import { PageHeader } from "../components/system/page-header.js";
import { WorkspaceAnalyticsOpportunities } from "../components/system/workspace-analytics-opportunities.js";
import { WorkspaceAnalyticsTrafficCard } from "../components/system/workspace-analytics-traffic-card.js";
import { Notice } from "../components/ui/notice.js";
import { Skeleton } from "../components/ui/skeleton.js";
import { listProjects, type ProjectRecord } from "../lib/api.js";

export function WorkspaceAnalyticsPage(): JSX.Element {
  const [projects, setProjects] = useState<ProjectRecord[] | null>(null);
  const [projectsUnavailable, setProjectsUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    void listProjects()
      .then((response) => {
        if (active) setProjects(response);
      })
      .catch(() => {
        if (active) {
          setProjects([]);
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
        <PendingContent
          className="flex min-h-96 flex-col gap-3"
          label="Loading workspace analytics"
        >
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-64 w-full" />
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
