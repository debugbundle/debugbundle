import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from "react";

import {
  isInvalidSessionError,
  listProjects,
  peekProjects,
  type ProjectRecord
} from "../../lib/api.js";

export interface WorkspaceProjectsContextValue {
  projects: ProjectRecord[] | null;
  failed: boolean;
  refreshProjects: (options?: { refresh?: boolean }) => Promise<ProjectRecord[] | null>;
  upsertProject: (project: ProjectRecord) => void;
  removeProject: (projectId: string) => void;
}

const WorkspaceProjectsContext = createContext<WorkspaceProjectsContextValue | null>(null);

export function WorkspaceProjectsProvider({ children }: { children: ReactNode }): JSX.Element {
  const [projects, setProjects] = useState<ProjectRecord[] | null>(() => peekProjects() ?? null);
  const [failed, setFailed] = useState(false);
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  const refreshProjects = useCallback(
    async (options?: { refresh?: boolean }): Promise<ProjectRecord[] | null> => {
      const seq = ++requestSeqRef.current;
      try {
        const next = await listProjects(undefined, options);
        if (!mountedRef.current || requestSeqRef.current !== seq) return null;
        setProjects(next);
        setFailed(false);
        return next;
      } catch (error) {
        if (!mountedRef.current || requestSeqRef.current !== seq) return null;
        if (isInvalidSessionError(error)) return null;
        setFailed(true);
        return null;
      }
    },
    []
  );

  useEffect(() => {
    mountedRef.current = true;
    void refreshProjects();

    const onFocus = (): void => {
      void refreshProjects();
    };
    window.addEventListener("focus", onFocus);

    return () => {
      mountedRef.current = false;
      requestSeqRef.current += 1;
      window.removeEventListener("focus", onFocus);
    };
  }, [refreshProjects]);

  const upsertProject = useCallback((nextProject: ProjectRecord) => {
    setProjects((current) => {
      if (current === null) return [nextProject];
      const exists = current.some((candidate) => candidate.project_id === nextProject.project_id);
      if (!exists) return [...current, nextProject];
      return current.map((candidate) =>
        candidate.project_id === nextProject.project_id ? nextProject : candidate
      );
    });
    setFailed(false);
  }, []);

  const removeProject = useCallback((projectId: string) => {
    setProjects((current) =>
      current === null ? null : current.filter((candidate) => candidate.project_id !== projectId)
    );
  }, []);

  const value = useMemo<WorkspaceProjectsContextValue>(
    () => ({
      projects,
      failed,
      refreshProjects,
      upsertProject,
      removeProject
    }),
    [projects, failed, refreshProjects, upsertProject, removeProject]
  );

  return (
    <WorkspaceProjectsContext.Provider value={value}>{children}</WorkspaceProjectsContext.Provider>
  );
}

export function useOptionalWorkspaceProjects(): WorkspaceProjectsContextValue | null {
  return useContext(WorkspaceProjectsContext);
}

export function useWorkspaceProjects(): WorkspaceProjectsContextValue {
  const context = useContext(WorkspaceProjectsContext);
  if (context === null) {
    throw new Error("workspace_projects_context_missing");
  }
  return context;
}
