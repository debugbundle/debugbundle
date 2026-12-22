import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";

import {
  canViewProjectMembers,
  resolveProjectSection,
  type ProjectSection
} from "../../lib/project-navigation.js";
import { decodeProjectRouteKey, projectPath } from "../../lib/project-url.js";
import { useDelayedVisibility } from "../../lib/use-delayed-visibility.js";
import { CalloutCard } from "./callout-card.js";
import { useProjectRoute } from "./project-route-context.js";
import { useOptionalSiteHeader } from "./site-header-context.js";
import { useOptionalWorkspaceProjects } from "./workspace-projects-context.js";
import { Button } from "../ui/button.js";
import { Skeleton } from "../ui/skeleton.js";
import { listProjects, type ProjectRecord } from "../../lib/api.js";
import {
  getProjectEffectiveRole,
  getProjectOwnerEmail,
  getProjectRelationship,
  getProjectSharingState,
  isSharedProjectAccessSuspended
} from "../../lib/project-access.js";

export type ProjectTab = ProjectSection;

export interface ProjectContext {
  project: ProjectRecord;
  projectId: string;
  projectPath: string;
  canViewSecurity: boolean;
  canTriageSecurity: boolean;
  canManageSecuritySources: boolean;
  onProjectUpdated: (project: ProjectRecord) => void;
}

export function ProjectTabActions({ children }: { children: ReactNode }): JSX.Element | null {
  const siteHeader = useOptionalSiteHeader();
  if (children == null || children === false) return null;
  if (siteHeader !== null) {
    return siteHeader.actionsTarget ? createPortal(children, siteHeader.actionsTarget) : null;
  }
  return <div className="flex flex-wrap items-center justify-end gap-2">{children}</div>;
}

export function ProjectLayout({ verified = false }: { verified?: boolean }): JSX.Element {
  const { projectId: routeKey } = useParams<{ projectId: string }>();
  if (routeKey === undefined) return <Navigate replace to="/projects" />;
  const projectId = decodeProjectRouteKey(routeKey);
  return <ProjectScope key={projectId} projectId={projectId} verified={verified} />;
}

function ProjectScope({
  projectId,
  verified
}: {
  projectId: string;
  verified: boolean;
}): JSX.Element {
  const location = useLocation();
  const navigate = useNavigate();
  const { setActiveProject } = useProjectRoute();
  const workspaceProjects = useOptionalWorkspaceProjects();
  const workspaceList = workspaceProjects?.projects;
  const workspaceFailed = workspaceProjects?.failed ?? false;
  const matchedWorkspaceProject =
    workspaceList?.find((candidate) => candidate.project_id === projectId) ?? undefined;

  const [project, setProject] = useState<ProjectRecord | null | undefined>(
    () => matchedWorkspaceProject
  );

  const effectiveRole = project ? getProjectEffectiveRole(project) : null;
  const canViewSecurity = Boolean(project);
  const canTriageSecurity = Boolean(
    effectiveRole === "owner" || effectiveRole === "admin" || effectiveRole === "member"
  );
  const canManageSecuritySources = Boolean(
    verified && (effectiveRole === "owner" || effectiveRole === "admin")
  );
  const activeSection = resolveProjectSection(location.pathname);
  // Preserve legacy links (?security= on Alerts or ?finding= on Security).
  const legacyFinding =
    activeSection === "alerts"
      ? new URLSearchParams(location.search).get("security")
      : activeSection === "security"
        ? new URLSearchParams(location.search).get("finding")
        : null;
  const showLoading = useDelayedVisibility(project === undefined);
  const canonicalPath = project ? projectPath(project) : null;

  useEffect(() => {
    let current = true;

    if (matchedWorkspaceProject !== undefined) {
      setProject(matchedWorkspaceProject);
      return () => {
        current = false;
      };
    }

    // When WorkspaceProjectsProvider is mounted and still loading its initial list,
    // wait for it instead of firing a duplicate GET /v1/projects request.
    if (workspaceProjects !== null && workspaceList === null && !workspaceFailed) {
      return () => {
        current = false;
      };
    }

    void (async () => {
      if (workspaceProjects !== null && workspaceList !== null) {
        const retained = await listProjects(projectId);
        if (current) {
          setProject(retained.find((candidate) => candidate.project_id === projectId) ?? null);
        }
        return;
      }

      const projects = await listProjects();
      if (!current) return;
      const selected = projects.find((candidate) => candidate.project_id === projectId);
      if (selected !== undefined) setProject(selected);
      else {
        const retained = await listProjects(projectId);
        if (current) {
          setProject(retained.find((candidate) => candidate.project_id === projectId) ?? null);
        }
      }
    })().catch(() => {
      if (current) setProject(null);
    });

    return () => {
      current = false;
    };
  }, [matchedWorkspaceProject, projectId, workspaceFailed, workspaceList, workspaceProjects]);

  useLayoutEffect(() => {
    if (project === undefined) {
      return;
    }

    if (project === null) {
      setActiveProject({
        projectId,
        projectName: "Project",
        relationship: "owned",
        sharingState: "private",
        unavailable: true
      });
    } else {
      setActiveProject({
        projectId,
        projectName: project.name,
        relationship: getProjectRelationship(project),
        sharingState: getProjectSharingState(project),
        colorTag: project.color_tag,
        websiteUrl: project.website_url ?? null,
        iconUrl: project.icon_url ?? null,
        iconUpdatedAt: project.icon_updated_at ?? null,
        environmentDefault: project.environment_default,
        canonicalPath: projectPath(project),
        suspended: isSharedProjectAccessSuspended(project),
        project
      });
    }

    return () => {
      setActiveProject((current) => {
        if (current?.projectId !== projectId) {
          return current;
        }

        return null;
      });
    };
  }, [project, projectId, setActiveProject]);

  function handleProjectUpdated(nextProject: ProjectRecord): void {
    setProject(nextProject);
    workspaceProjects?.upsertProject(nextProject);
    setActiveProject({
      projectId: nextProject.project_id,
      projectName: nextProject.name,
      relationship: getProjectRelationship(nextProject),
      sharingState: getProjectSharingState(nextProject),
      colorTag: nextProject.color_tag,
      websiteUrl: nextProject.website_url ?? null,
      iconUrl: nextProject.icon_url ?? null,
      iconUpdatedAt: nextProject.icon_updated_at ?? null,
      environmentDefault: nextProject.environment_default,
      canonicalPath: projectPath(nextProject),
      suspended: isSharedProjectAccessSuspended(nextProject),
      project: nextProject
    });
  }

  useEffect(() => {
    if (!project || canonicalPath === null || isSharedProjectAccessSuspended(project)) return;
    if (legacyFinding && canViewSecurity) {
      void navigate(canonicalPath + "/security/" + encodeURIComponent(legacyFinding), {
        replace: true
      });
      return;
    }
    const prefix = /^\/projects\/[^/]+/.exec(location.pathname)?.[0];
    if (prefix && prefix !== canonicalPath) {
      const state: unknown = location.state;
      void navigate(
        {
          pathname: canonicalPath + location.pathname.slice(prefix.length),
          search: location.search,
          hash: location.hash
        },
        { replace: true, state, preventScrollReset: true }
      );
    }
  }, [canViewSecurity, legacyFinding, canonicalPath, location, navigate, project]);

  if (project === undefined) {
    return (
      <div className="min-h-64 space-y-4" aria-busy="true">
        {showLoading && (
          <>
            <Skeleton className="h-10 w-64" />
            <Skeleton className="h-44 w-full" />
          </>
        )}
      </div>
    );
  }

  if (project === null) {
    return (
      <CalloutCard
        eyebrow="Project not found"
        title="This project is not available in the current workspace"
        description="Return to the projects inventory and choose a project that is visible to the signed-in account."
        tone="warning"
      >
        <Button asChild type="button" variant="outline">
          <Link to="/projects">Back to projects</Link>
        </Button>
      </CalloutCard>
    );
  }

  if (activeSection === "members" && !canViewProjectMembers(project)) {
    return <Navigate replace to={projectPath(project)} />;
  }

  if (isSharedProjectAccessSuspended(project)) {
    const ownerEmail = getProjectOwnerEmail(project);

    return (
      <CalloutCard
        eyebrow="Shared access paused"
        title="This shared project is paused until the owner upgrades again"
        description={
          ownerEmail === null
            ? "Your saved access is still on file, but the owner's current plan no longer includes project sharing."
            : `Your saved access is still on file, but ${ownerEmail}'s current plan no longer includes project sharing.`
        }
        tone="warning"
      >
        <Button asChild type="button" variant="outline">
          <Link to="/projects">Back to projects</Link>
        </Button>
      </CalloutCard>
    );
  }

  if (legacyFinding && canViewSecurity) return <div aria-busy="true" />;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Outlet
        context={
          {
            project,
            projectId,
            canViewSecurity,
            canTriageSecurity,
            canManageSecuritySources,
            projectPath: canonicalPath ?? projectPath(project),
            onProjectUpdated: handleProjectUpdated
          } satisfies ProjectContext
        }
      />
    </div>
  );
}
