import { UsersRoundIcon } from "lucide-react";

import {
  getProjectSharingState,
  isSharedProject,
  type AccessibleProjectRecord
} from "../../lib/project-access.js";
import { cn } from "../../lib/utils.js";
import { ProjectAvatar } from "./project-avatar.js";
import { ProjectColorTagDot } from "./project-color-tag-dot.js";

export function ProjectNameWithAccessIndicator({
  project,
  className,
  name,
  showColorTag = false,
  showAvatar = false,
  avatarSize = "sm"
}: {
  project: AccessibleProjectRecord;
  className?: string;
  name?: string;
  showColorTag?: boolean;
  showAvatar?: boolean;
  avatarSize?: "xs" | "sm" | "md";
}): JSX.Element {
  const sharingState = getProjectSharingState(project);
  const sharedProjectLabel = sharingState === "shared_by_you" ? "Shared by you" : "Shared project";

  return (
    <span className={cn("inline-flex items-center", showAvatar ? "gap-2" : "gap-1.5", className)}>
      {showAvatar ? (
        <ProjectAvatar project={project} size={avatarSize} />
      ) : showColorTag ? (
        <ProjectColorTagDot colorTag={project.color_tag} />
      ) : null}
      <span data-slot="project-name">{name ?? project.name}</span>
      {isSharedProject(project) ? (
        <span
          className="inline-flex items-center text-muted-foreground"
          aria-label={sharedProjectLabel}
          title={sharedProjectLabel}
        >
          <UsersRoundIcon className="size-3.5" />
        </span>
      ) : null}
    </span>
  );
}
