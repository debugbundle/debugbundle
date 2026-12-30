import { hasBusinessEntitlement } from "../../../../../packages/shared-types/src/tier-capabilities.js";
import {
  ArrowLeftIcon,
  BarChart3Icon,
  BellIcon,
  BookMarkedIcon,
  FileTextIcon,
  FolderKanbanIcon,
  GitBranchIcon,
  HeartPulseIcon,
  HomeIcon,
  KeyRoundIcon,
  KeySquareIcon,
  PackageIcon,
  PlugIcon,
  RadarIcon,
  SettingsIcon,
  ShieldAlertIcon,
  ShieldIcon,
  SirenIcon,
  SparklesIcon,
  UsersIcon,
  WebhookIcon,
  type LucideIcon
} from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useId } from "react";

import { canEnterInternal, useInternalAccess } from "../../lib/internal-access.js";
import type { SessionRecord } from "../../lib/api.js";
import { resolveDocumentationUrl } from "../../lib/external-links.js";
import { isSharedProjectAccessSuspended } from "../../lib/project-access.js";
import { getActiveIncidentCount } from "../../lib/project-metrics.js";
import {
  PROJECT_SECTION_GROUPS,
  extractProjectRouteKey,
  getVisibleProjectSections,
  isProjectPathname,
  resolveProjectSection,
  resolveWorkspaceReturnPath,
  type ProjectSection
} from "../../lib/project-navigation.js";
import { decodeProjectRouteKey, projectPath } from "../../lib/project-url.js";
import { BrandLockup } from "./brand-lockup.js";
import { NavUser } from "./nav-user.js";
import { SidebarSetupProgress } from "./sidebar-setup-progress.js";
import { useDashboardSetup } from "./dashboard-setup-context.js";
import { OrganizationSwitcher } from "./organization-switcher.js";
import { useProjectRoute } from "./project-route-context.js";
import { ProjectSwitcher } from "./project-switcher.js";
import { useWorkspaceHealthAlert } from "./workspace-health-alert-context.js";
import { useOptionalWorkspaceProjects } from "./workspace-projects-context.js";
import { Badge } from "../ui/badge.js";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  useSidebar
} from "../ui/sidebar.js";

const navMain = [
  { to: "/dashboard", label: "Dashboard", icon: HomeIcon },
  { to: "/incidents", label: "Incidents", icon: SirenIcon },
  { to: "/improvements", label: "Improvements", icon: SparklesIcon },
  { to: "/health-status", label: "Health Status", icon: HeartPulseIcon },
  { to: "/projects", label: "Projects", icon: FolderKanbanIcon },
  { to: "/analytics/workspace", label: "Analytics", icon: BarChart3Icon },
  { to: "/reports", label: "Reports", icon: FileTextIcon }
] as const;

const navSecondary = [
  { to: "/mcp", label: "AI & MCP", icon: PlugIcon },
  { to: "/access-tokens", label: "Access tokens", icon: KeySquareIcon }
] as const;

const projectSectionIcons: Record<ProjectSection, LucideIcon> = {
  overview: HomeIcon,
  incidents: SirenIcon,
  bundles: PackageIcon,
  improvements: SparklesIcon,
  health: HeartPulseIcon,
  security: ShieldAlertIcon,
  analytics: BarChart3Icon,
  alerts: BellIcon,
  webhooks: WebhookIcon,
  probes: RadarIcon,
  github: GitBranchIcon,
  tokens: KeyRoundIcon,
  members: UsersIcon,
  settings: SettingsIcon
};

const healthAlertLabel = "A health check is currently down";

interface AppSidebarProps extends React.ComponentProps<typeof Sidebar> {
  session: SessionRecord;
  onSignOut: () => Promise<void>;
}

export function AppSidebar({ session, onSignOut, ...props }: AppSidebarProps): JSX.Element {
  const location = useLocation();
  const { isMobile, setOpenMobile } = useSidebar();
  const setup = useDashboardSetup();
  const healthAlert = useWorkspaceHealthAlert();
  const healthAlertId = useId();
  const { statuses } = useInternalAccess();
  const { activeProject } = useProjectRoute();
  const workspaceProjects = useOptionalWorkspaceProjects();
  const secondary = Object.values(statuses).some(canEnterInternal)
    ? [...navSecondary, { to: "/internal", label: "Internal", icon: ShieldIcon }]
    : navSecondary;

  const isProjectMode = isProjectPathname(location.pathname);
  const routeKey = extractProjectRouteKey(location.pathname);
  const routeProjectId = routeKey ? decodeProjectRouteKey(routeKey) : null;
  const projectRecord = isProjectMode
    ? (workspaceProjects?.projects?.find((candidate) => candidate.project_id === routeProjectId) ??
      activeProject?.project ??
      null)
    : null;
  const projectSuspended = projectRecord
    ? isSharedProjectAccessSuspended(projectRecord)
    : activeProject?.suspended === true;
  const projectUnavailable =
    activeProject?.projectId === routeProjectId && activeProject.unavailable === true;
  const projectBasePath =
    activeProject?.canonicalPath ??
    (projectRecord ? projectPath(projectRecord) : routeKey ? `/projects/${routeKey}` : "/projects");
  const activeProjectSection = isProjectMode ? resolveProjectSection(location.pathname) : null;
  const visibleProjectSections = getVisibleProjectSections(projectRecord);
  const activeIncidents = projectRecord ? getActiveIncidentCount(projectRecord.metrics) : 0;

  function closeMobileSidebar(): void {
    if (isMobile) setOpenMobile(false);
  }

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              className="data-[slot=sidebar-menu-button]:!p-1.5 group-data-[collapsible=icon]:!p-1.5"
            >
              <BrandLockup
                href="/dashboard"
                imageClassName="size-5"
                labelClassName="text-base font-semibold"
              />
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <OrganizationSwitcher />
        <ProjectSwitcher session={session} />
      </SidebarHeader>

      <SidebarContent>
        {isProjectMode ? (
          <>
            <SidebarGroup className="pb-0">
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      tooltip="Back to all projects"
                      className="text-muted-foreground hover:text-sidebar-accent-foreground"
                    >
                      <NavLink
                        to={resolveWorkspaceReturnPath(location.pathname)}
                        onClick={closeMobileSidebar}
                      >
                        <ArrowLeftIcon />
                        <span>All projects</span>
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            {!projectSuspended && !projectUnavailable ? (
              <nav aria-label="Project sections" className="flex flex-col">
                {PROJECT_SECTION_GROUPS.map((group) => {
                  const items = visibleProjectSections.filter(
                    (section) => section.group === group.id
                  );
                  if (items.length === 0) return null;

                  return (
                    <SidebarGroup key={group.id} className="py-1.5">
                      <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
                      <SidebarGroupContent>
                        <SidebarMenu className="gap-1">
                          {items.map((section) => {
                            const Icon = projectSectionIcons[section.value];
                            const isActive = activeProjectSection === section.value;
                            const showIncidentCount =
                              section.value === "incidents" && activeIncidents > 0;
                            const tooltip = showIncidentCount
                              ? `${section.label} (${activeIncidents} active)`
                              : section.label;

                            return (
                              <SidebarMenuItem key={section.value}>
                                <SidebarMenuButton
                                  asChild
                                  isActive={isActive}
                                  tooltip={tooltip}
                                  className={showIncidentCount ? "pr-9" : undefined}
                                >
                                  <NavLink
                                    to={`${projectBasePath}${section.suffix}`}
                                    end={section.value === "overview"}
                                    aria-current={isActive ? "page" : undefined}
                                    onClick={closeMobileSidebar}
                                  >
                                    <Icon />
                                    <span>{section.label}</span>
                                  </NavLink>
                                </SidebarMenuButton>
                                {showIncidentCount ? (
                                  <SidebarMenuBadge className="tabular-nums text-muted-foreground">
                                    {activeIncidents}
                                  </SidebarMenuBadge>
                                ) : null}
                              </SidebarMenuItem>
                            );
                          })}
                        </SidebarMenu>
                      </SidebarGroupContent>
                    </SidebarGroup>
                  );
                })}
              </nav>
            ) : null}
          </>
        ) : (
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu className="gap-2">
                {navMain.map((item) => (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton
                      asChild
                      isActive={
                        location.pathname === item.to || location.pathname.startsWith(item.to + "/")
                      }
                      tooltip={
                        item.to === "/health-status" && healthAlert?.down
                          ? "Health Status — a health check is currently down"
                          : item.label
                      }
                      className={
                        item.to === "/health-status" && healthAlert?.down ? "pr-10" : undefined
                      }
                    >
                      <NavLink
                        to={item.to}
                        aria-describedby={
                          item.to === "/health-status" && healthAlert?.down
                            ? healthAlertId
                            : undefined
                        }
                        onClick={closeMobileSidebar}
                      >
                        <item.icon />
                        <span>{item.label}</span>
                      </NavLink>
                    </SidebarMenuButton>
                    {item.to === "/health-status" && healthAlert?.down === true ? (
                      <SidebarMenuBadge
                        id={healthAlertId}
                        role="status"
                        aria-label={healthAlertLabel}
                      >
                        <span className="sr-only">{healthAlertLabel}</span>
                        <Badge variant="destructive" className="size-5 p-0" aria-hidden="true">
                          !
                        </Badge>
                      </SidebarMenuBadge>
                    ) : null}
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}

        {!isProjectMode ? (
          <SidebarGroup className="mt-auto gap-2">
            <SidebarSeparator className="mx-0 w-36 max-w-full group-data-[collapsible=icon]:w-8" />
            <SidebarGroupContent>
              <SidebarMenu className="gap-2">
                <SidebarMenuItem>
                  <SidebarMenuButton asChild tooltip="Documentation">
                    <a
                      href={resolveDocumentationUrl()}
                      target="_blank"
                      rel="noreferrer"
                      onClick={closeMobileSidebar}
                    >
                      <BookMarkedIcon />
                      <span>Documentation</span>
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                {secondary.map(({ to, label, icon: Icon }) => (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton
                      asChild
                      tooltip={label}
                      isActive={location.pathname === to || location.pathname.startsWith(to + "/")}
                    >
                      <NavLink to={to} onClick={closeMobileSidebar}>
                        <Icon />
                        <span>{label}</span>
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ) : null}
      </SidebarContent>

      <SidebarFooter className="gap-4">
        <SidebarSetupProgress />
        <NavUser
          email={session.email}
          role={session.role}
          avatarUrl={session.avatar_url}
          onSignOut={onSignOut}
          onOpenSetup={setup?.openGuide}
          canManagePeople={
            hasBusinessEntitlement(session.organization_plan, session.self_hosted) &&
            (session.role === "owner" || session.role === "admin")
          }
        />
      </SidebarFooter>
    </Sidebar>
  );
}
