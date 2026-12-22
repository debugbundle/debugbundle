import type { ProjectRecord } from "./api.js";
import { getProjectEffectiveRole } from "./project-access.js";
import { projectPath } from "./project-url.js";

export type ProjectSectionGroupId = "monitor" | "automation" | "project";

export interface ProjectSectionDefinition {
  readonly value:
    | "overview"
    | "incidents"
    | "bundles"
    | "improvements"
    | "health"
    | "security"
    | "analytics"
    | "alerts"
    | "webhooks"
    | "probes"
    | "github"
    | "tokens"
    | "members"
    | "settings";
  readonly label: string;
  readonly suffix: string;
  readonly group: ProjectSectionGroupId;
}

export const PROJECT_SECTION_GROUPS: ReadonlyArray<{
  readonly id: ProjectSectionGroupId;
  readonly label: string;
}> = [
  { id: "monitor", label: "Monitor" },
  { id: "automation", label: "Automation" },
  { id: "project", label: "Project" }
];

export const PROJECT_SECTIONS = [
  { value: "overview", label: "Overview", suffix: "", group: "monitor" },
  { value: "incidents", label: "Incidents", suffix: "/incidents", group: "monitor" },
  { value: "bundles", label: "Bundles", suffix: "/bundles", group: "monitor" },
  { value: "improvements", label: "Improvements", suffix: "/improvements", group: "monitor" },
  { value: "health", label: "Health", suffix: "/health", group: "monitor" },
  { value: "security", label: "Security", suffix: "/security", group: "monitor" },
  { value: "analytics", label: "Analytics", suffix: "/analytics", group: "monitor" },
  { value: "alerts", label: "Alerts", suffix: "/alerts", group: "automation" },
  { value: "webhooks", label: "Webhooks", suffix: "/webhooks", group: "automation" },
  { value: "probes", label: "Probes", suffix: "/probes", group: "automation" },
  { value: "github", label: "GitHub", suffix: "/github", group: "automation" },
  { value: "tokens", label: "SDK tokens", suffix: "/tokens", group: "project" },
  { value: "members", label: "Members", suffix: "/members", group: "project" },
  { value: "settings", label: "Settings", suffix: "/settings", group: "project" }
] as const satisfies readonly ProjectSectionDefinition[];

export type ProjectSection = (typeof PROJECT_SECTIONS)[number]["value"];

const ANALYTICS_SUBSECTIONS = new Set([
  "actions",
  "routes",
  "flows",
  "funnels",
  "audiences",
  "journeys",
  "opportunities",
  "bundles"
]);

export function canViewProjectMembers(project: ProjectRecord): boolean {
  const effectiveRole = getProjectEffectiveRole(project);
  return (
    effectiveRole === "owner" ||
    effectiveRole === "admin" ||
    effectiveRole === "member" ||
    effectiveRole === "viewer"
  );
}

export function getVisibleProjectSections(
  project: ProjectRecord | null | undefined
): ReadonlyArray<(typeof PROJECT_SECTIONS)[number]> {
  if (project === null || project === undefined) {
    return PROJECT_SECTIONS;
  }

  return PROJECT_SECTIONS.filter(
    (section) => section.value !== "members" || canViewProjectMembers(project)
  );
}

export function isProjectPathname(pathname: string): boolean {
  return /^\/projects\/[^/]+(?:\/|$)/.test(pathname);
}

export function extractProjectRouteKey(pathname: string): string | null {
  const match = /^\/projects\/([^/]+)/.exec(pathname);
  return match?.[1] ?? null;
}

export function resolveProjectSection(pathname: string): ProjectSection {
  const segment = pathname.split("/")[3]?.toLowerCase();
  return PROJECT_SECTIONS.find((section) => section.value === segment)?.value ?? "overview";
}

export function getProjectSectionLabel(pathname: string): string {
  const section = resolveProjectSection(pathname);
  return PROJECT_SECTIONS.find((entry) => entry.value === section)?.label ?? "Overview";
}

/**
 * Resolves the target URL when switching into `targetProject` from either another
 * project route or a workspace-level route, preserving the matching view while
 * safely dropping resource-specific detail IDs so switching never hits a 404.
 */
export function resolveProjectSwitchPath(
  currentPathname: string,
  targetProject: ProjectRecord
): string {
  const basePath = projectPath(targetProject);
  const normalized = currentPathname.replace(/\/+$/, "") || "/";

  if (isProjectPathname(normalized)) {
    const segments = normalized.split("/");
    const section = resolveProjectSection(normalized);

    if (section === "analytics") {
      const subSection = segments[4]?.toLowerCase();
      if (subSection !== undefined && ANALYTICS_SUBSECTIONS.has(subSection)) {
        return `${basePath}/analytics/${subSection}`;
      }
      return `${basePath}/analytics`;
    }

    if (section === "members") {
      return canViewProjectMembers(targetProject) ? `${basePath}/members` : basePath;
    }

    const match = PROJECT_SECTIONS.find((entry) => entry.value === section);
    return match ? `${basePath}${match.suffix}` : basePath;
  }

  if (normalized === "/incidents" || normalized.startsWith("/incidents/")) {
    return `${basePath}/incidents`;
  }
  if (normalized === "/improvements" || normalized.startsWith("/improvements/")) {
    return `${basePath}/improvements`;
  }
  if (normalized === "/health-status" || normalized.startsWith("/health-status/")) {
    return `${basePath}/health`;
  }
  if (normalized === "/analytics/workspace" || normalized.startsWith("/analytics/workspace/")) {
    return `${basePath}/analytics`;
  }

  return basePath;
}

/**
 * Resolves the workspace destination when returning from a project route to
 * "All projects", landing on the mirrored workspace view when one exists.
 */
export function resolveWorkspaceReturnPath(currentPathname: string): string {
  const normalized = currentPathname.replace(/\/+$/, "") || "/";
  if (!isProjectPathname(normalized)) {
    return "/dashboard";
  }

  const section = resolveProjectSection(normalized);
  switch (section) {
    case "incidents":
      return "/incidents";
    case "improvements":
      return "/improvements";
    case "health":
      return "/health-status";
    case "analytics":
      return "/analytics/workspace";
    default:
      return "/dashboard";
  }
}

export function sortProjectsForSwitcher(projects: readonly ProjectRecord[]): ProjectRecord[] {
  return [...projects].sort((left, right) => {
    const byName = left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
    if (byName !== 0) return byName;
    return left.project_id.localeCompare(right.project_id);
  });
}
