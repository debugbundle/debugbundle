import { createContext, useContext } from "react";
import type { ProjectColorTag } from "../../../../../packages/shared-types/src/index.js";
import type { ProjectRecord } from "../../lib/api.js";

export interface ActiveProjectRoute {
  projectId: string;
  projectName: string;
  relationship: "owned" | "shared";
  sharingState: "private" | "shared_by_you" | "shared_with_you";
  colorTag?: ProjectColorTag | null;
  websiteUrl?: string | null;
  iconUrl?: string | null;
  iconUpdatedAt?: string | null;
  environmentDefault?: string;
  canonicalPath?: string;
  suspended?: boolean;
  unavailable?: boolean;
  project?: ProjectRecord;
}

export interface ProjectRouteContextValue {
  activeProject: ActiveProjectRoute | null;
  setActiveProject: React.Dispatch<React.SetStateAction<ActiveProjectRoute | null>>;
}

const ProjectRouteContext = createContext<ProjectRouteContextValue | null>(null);

export function ProjectRouteProvider({
  value,
  children
}: {
  value: ProjectRouteContextValue;
  children: React.ReactNode;
}): JSX.Element {
  return <ProjectRouteContext.Provider value={value}>{children}</ProjectRouteContext.Provider>;
}

export function useProjectRoute(): ProjectRouteContextValue {
  const context = useContext(ProjectRouteContext);
  if (context === null) {
    throw new Error("project_route_context_missing");
  }

  return context;
}
