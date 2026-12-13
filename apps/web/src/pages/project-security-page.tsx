import { Navigate, useOutletContext } from "react-router-dom";
import type { ProjectContext } from "../components/system/project-layout.js";
import { SecurityCard } from "../components/system/security-card.js";

export function ProjectSecurityPage(): JSX.Element {
  const {
    project,
    projectId,
    projectPath,
    canViewSecurity,
    canTriageSecurity,
    canManageSecuritySources
  } = useOutletContext<ProjectContext>();
  if (!canViewSecurity) return <Navigate replace to={projectPath} />;
  return (
    <SecurityCard
      key={projectId}
      projectId={projectId}
      environment={project.environment_default}
      projectPath={projectPath}
      canTriageSecurity={canTriageSecurity}
      canManageSecuritySources={canManageSecuritySources}
    />
  );
}
