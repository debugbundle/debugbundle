import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode
} from "react";
import { createPortal } from "react-dom";
import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";

import { decodeProjectRouteKey, projectPath } from "../../lib/project-url.js";
import { useDelayedVisibility } from "../../lib/use-delayed-visibility.js";
import { CalloutCard } from "./callout-card.js";
import { useProjectRoute } from "./project-route-context.js";
import { Button } from "../ui/button.js";
import { Skeleton } from "../ui/skeleton.js";
import { Tabs, TabsContent, TabsList, TabsToolbar, TabsTrigger } from "../ui/tabs.js";
import { listProjects, type ProjectRecord } from "../../lib/api.js";
import {
  getProjectEffectiveRole,
  getProjectOwnerEmail,
  getProjectRelationship,
  getProjectSharingState,
  isSharedProjectAccessSuspended
} from "../../lib/project-access.js";

const PROJECT_TABS = [
  { value: "overview", label: "Overview", suffix: "" },
  { value: "incidents", label: "Incidents", suffix: "/incidents" },
  { value: "improvements", label: "Improvements", suffix: "/improvements" },
  { value: "health", label: "Health", suffix: "/health" },
  { value: "analytics", label: "Analytics", suffix: "/analytics" },
  { value: "bundles", label: "Bundles", suffix: "/bundles" },
  { value: "alerts", label: "Alerts", suffix: "/alerts" },
  { value: "probes", label: "Probes", suffix: "/probes" },
  { value: "webhooks", label: "Webhooks", suffix: "/webhooks" },
  { value: "github", label: "GitHub", suffix: "/github" },
  { value: "tokens", label: "Tokens", suffix: "/tokens" },
  { value: "members", label: "Members", suffix: "/members" },
  { value: "settings", label: "Settings", suffix: "/settings" }
] as const;

function canViewProjectMembers(project: ProjectRecord): boolean {
  const effectiveRole = getProjectEffectiveRole(project);
  return (
    effectiveRole === "owner" ||
    effectiveRole === "admin" ||
    effectiveRole === "member" ||
    effectiveRole === "viewer"
  );
}

export type ProjectTab = (typeof PROJECT_TABS)[number]["value"];

function resolveActiveTab(pathname: string): ProjectTab {
  const segment = pathname.split("/")[3];
  return PROJECT_TABS.find((tab) => tab.value === segment)?.value ?? "overview";
}

export interface ProjectContext {
  project: ProjectRecord;
  projectId: string;
  projectPath: string;
  onProjectUpdated: (project: ProjectRecord) => void;
}

const ProjectTabActionsTarget = createContext<HTMLDivElement | null>(null);

export function ProjectTabActions({ children }: { children: ReactNode }): JSX.Element | null {
  const target = useContext(ProjectTabActionsTarget);
  if (children == null || children === false) return null;
  return target ? (
    createPortal(children, target)
  ) : (
    <div className="flex flex-wrap items-center justify-end gap-2">{children}</div>
  );
}

export function ProjectLayout(): JSX.Element {
  const { projectId: routeKey } = useParams<{ projectId: string }>();
  if (routeKey === undefined) return <Navigate replace to="/projects" />;
  const projectId = decodeProjectRouteKey(routeKey);
  return <ProjectScope key={projectId} projectId={projectId} />;
}

function ProjectScope({ projectId }: { projectId: string }): JSX.Element {
  const location = useLocation();
  const navigate = useNavigate();
  const { setActiveProject } = useProjectRoute();
  const [project, setProject] = useState<ProjectRecord | null | undefined>(undefined);
  const [tabActions, setTabActions] = useState<HTMLDivElement | null>(null);

  const activeTab = resolveActiveTab(location.pathname);
  const showLoading = useDelayedVisibility(project === undefined);
  const canonicalPath = project ? projectPath(project) : null;

  useEffect(() => {
    let current = true;

    void (async () => {
      const projects = await listProjects();
      if (!current) return;
      const selected = projects.find((candidate) => candidate.project_id === projectId);
      if (selected !== undefined) setProject(selected);
      else {
        const retained = await listProjects(projectId);
        if (current)
          setProject(retained.find((candidate) => candidate.project_id === projectId) ?? null);
      }
    })().catch(() => {
      if (current) setProject(null);
    });
    return () => {
      current = false;
    };
  }, [projectId, setActiveProject]);

  useLayoutEffect(() => {
    if (project === null || project === undefined) {
      return;
    }

    setActiveProject({
      projectId,
      projectName: project.name,
      relationship: getProjectRelationship(project),
      sharingState: getProjectSharingState(project)
    });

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
    setActiveProject({
      projectId: nextProject.project_id,
      projectName: nextProject.name,
      relationship: getProjectRelationship(nextProject),
      sharingState: getProjectSharingState(nextProject)
    });
  }

  const visibleTabs =
    project === null || project === undefined
      ? PROJECT_TABS
      : PROJECT_TABS.filter((tab) => tab.value !== "members" || canViewProjectMembers(project));

  useEffect(() => {
    if (!project || canonicalPath === null || isSharedProjectAccessSuspended(project)) return;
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
  }, [canonicalPath, location, navigate, project]);

  function handleTabChange(value: string): void {
    const tab = visibleTabs.find((t) => t.value === value);
    if (tab && canonicalPath) void navigate(canonicalPath + tab.suffix);
  }

  if (project === undefined) {
    return (
      <div className="min-h-64 space-y-4" aria-busy="true">
        {showLoading && (
          <>
            <Skeleton className="h-10 w-64" />
            <Skeleton className="h-10 w-full" />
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

  if (activeTab === "members" && !canViewProjectMembers(project)) {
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

  return (
    <div className="min-w-0 space-y-6">
      <Tabs activationMode="manual" value={activeTab} onValueChange={handleTabChange}>
        <TabsToolbar actionsRef={setTabActions}>
          <TabsList aria-label="Project sections" className="min-w-max justify-start">
            {visibleTabs.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value} className="shrink-0 flex-none px-3">
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </TabsToolbar>
        <TabsContent value={activeTab} className="mt-2 text-base">
          <ProjectTabActionsTarget.Provider value={tabActions}>
            <Outlet
              context={
                {
                  project,
                  projectId,
                  projectPath: canonicalPath ?? projectPath(project),
                  onProjectUpdated: handleProjectUpdated
                } satisfies ProjectContext
              }
            />
          </ProjectTabActionsTarget.Provider>
        </TabsContent>
      </Tabs>
    </div>
  );
}
