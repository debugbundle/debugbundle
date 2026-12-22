import { useState } from "react";
import type { ProjectColorTag } from "../../../../../packages/shared-types/src/index.js";
import { buildApiUrl } from "../../lib/api-client.js";
import { getProjectColorTagHex, usesDarkProjectColorTagInk } from "../../lib/project-color-tags.js";
import { cn } from "../../lib/utils.js";

export interface ProjectAvatarSource {
  project_id: string;
  name: string;
  color_tag?: ProjectColorTag | null;
  website_url?: string | null;
  icon_url?: string | null;
  icon_updated_at?: string | null;
}

export function getProjectInitials(name: string, fallback = ""): string {
  const source = name.trim() || fallback.trim();
  const parts = source.split(/[\s\-_]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase() || "PR";
}

export function formatProjectWebsiteHost(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed).hostname.replace(/^www\./i, "");
  } catch {
    return trimmed
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .replace(/\/.*$/, "");
  }
}

export function resolveProjectIconSrc(iconUrl: string | null | undefined): string | null {
  if (!iconUrl) return null;
  if (/^(https?:|data:|blob:)/i.test(iconUrl)) {
    return iconUrl;
  }
  return buildApiUrl(iconUrl);
}

const sizeClasses = {
  xs: "size-5 rounded text-[9px]",
  sm: "size-6 rounded-md text-[10px]",
  md: "size-8 rounded-md text-xs",
  lg: "size-10 rounded-lg text-sm",
  xl: "size-14 rounded-xl text-base"
} as const;

const imagePx = {
  xs: 20,
  sm: 24,
  md: 32,
  lg: 40,
  xl: 56
} as const;

export function ProjectAvatar({
  project,
  size = "md",
  className
}: {
  project: ProjectAvatarSource;
  size?: keyof typeof sizeClasses;
  className?: string;
}): JSX.Element {
  const resolvedSrc = resolveProjectIconSrc(project.icon_url);
  const iconKey = `${project.project_id}:${project.icon_updated_at ?? resolvedSrc ?? "none"}`;
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const shouldShowImage = resolvedSrc !== null && failedKey !== iconKey;
  const colorTagAttr = project.color_tag ?? "default";

  if (shouldShowImage) {
    return (
      <span
        aria-hidden="true"
        data-slot="project-avatar"
        data-project-color-tag={colorTagAttr}
        className={cn(
          "relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-border/60 bg-background",
          sizeClasses[size],
          className
        )}
      >
        <img
          src={resolvedSrc}
          alt=""
          width={imagePx[size]}
          height={imagePx[size]}
          className="size-full object-cover"
          onError={() => setFailedKey(iconKey)}
        />
      </span>
    );
  }

  const colorTag = project.color_tag ?? null;

  return (
    <span
      aria-hidden="true"
      data-slot="project-avatar"
      data-project-color-tag={colorTagAttr}
      style={colorTag ? { backgroundColor: getProjectColorTagHex(colorTag) } : undefined}
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-semibold tracking-tight select-none",
        colorTag
          ? cn(
              "border border-transparent",
              usesDarkProjectColorTagInk(colorTag) ? "text-zinc-950" : "text-white"
            )
          : "border border-border/60 bg-muted text-foreground",
        sizeClasses[size],
        className
      )}
    >
      {getProjectInitials(project.name, formatProjectWebsiteHost(project.website_url) ?? "")}
    </span>
  );
}
