import { hasBusinessEntitlement } from "../../../../../packages/shared-types/src/tier-capabilities.js";
import {
  CheckIcon,
  ChevronsUpDownIcon,
  FolderKanbanIcon,
  LayoutGridIcon,
  PlusIcon,
  SearchIcon,
  UsersRoundIcon,
  XIcon
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import type { ProjectRecord, SessionRecord } from "../../lib/api.js";
import {
  getProjectSharingState,
  isSharedProject,
  isSharedProjectAccessSuspended
} from "../../lib/project-access.js";
import { getActiveIncidentCount } from "../../lib/project-metrics.js";
import {
  extractProjectRouteKey,
  isProjectPathname,
  resolveProjectSwitchPath,
  resolveWorkspaceReturnPath,
  sortProjectsForSwitcher
} from "../../lib/project-navigation.js";
import { decodeProjectRouteKey } from "../../lib/project-url.js";
import { cn } from "../../lib/utils.js";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput
} from "../ui/input-group.js";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.js";
import { Separator } from "../ui/separator.js";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "../ui/sidebar.js";
import { Skeleton } from "../ui/skeleton.js";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip.js";
import { CreateProjectDialog } from "./create-project-dialog.js";
import { MetadataSeparator } from "./metadata-separator.js";
import { formatProjectWebsiteHost, ProjectAvatar } from "./project-avatar.js";
import { useProjectRoute } from "./project-route-context.js";
import { useOptionalWorkspaceProjects } from "./workspace-projects-context.js";

const FILTER_THRESHOLD = 6;

type SwitcherOption =
  | { kind: "all"; key: "all" }
  | { kind: "project"; key: string; project: ProjectRecord };

export function ProjectSwitcher({ session }: { session: SessionRecord }): JSX.Element {
  const location = useLocation();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile, state } = useSidebar();
  const { activeProject } = useProjectRoute();
  const workspaceProjects = useOptionalWorkspaceProjects();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const filterInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  // On phones the sidebar renders inside a modal Radix Sheet whose RemoveScroll blocks
  // touch/wheel scrolling outside SheetContent. Portaling the popover into the enclosing
  // SheetContent/DialogContent keeps the project list inside RemoveScroll's allowed shard.
  useLayoutEffect(() => {
    const enclosingOverlay =
      menuRef.current?.closest<HTMLElement>(
        '[data-slot="sidebar"][data-mobile="true"], [data-slot="sheet-content"], [data-slot="dialog-content"], [role="dialog"]'
      ) ?? null;
    setPortalContainer(enclosingOverlay);
  }, [isMobile, open]);

  const projects = workspaceProjects?.projects ?? null;
  const failed = workspaceProjects?.failed ?? false;
  const isProjectMode = isProjectPathname(location.pathname);
  const routeKey = extractProjectRouteKey(location.pathname);
  const routeProjectId = routeKey ? decodeProjectRouteKey(routeKey) : null;

  const sortedProjects = useMemo(
    () => (projects ? sortProjectsForSwitcher(projects) : []),
    [projects]
  );

  const currentProject = useMemo(() => {
    if (!isProjectMode) return null;
    if (routeProjectId !== null) {
      const fromWorkspace = sortedProjects.find((p) => p.project_id === routeProjectId);
      if (fromWorkspace) return fromWorkspace;
    }
    return activeProject?.project ?? null;
  }, [activeProject?.project, isProjectMode, routeProjectId, sortedProjects]);

  const showFilter = sortedProjects.length > FILTER_THRESHOLD;
  const trimmedQuery = query.trim().toLowerCase();

  const filteredProjects = useMemo(() => {
    if (!showFilter || trimmedQuery.length === 0) return sortedProjects;
    return sortedProjects.filter(
      (project) =>
        project.name.toLowerCase().includes(trimmedQuery) ||
        project.slug.toLowerCase().includes(trimmedQuery) ||
        project.environment_default.toLowerCase().includes(trimmedQuery)
    );
  }, [showFilter, sortedProjects, trimmedQuery]);

  const options = useMemo<SwitcherOption[]>(
    () => [
      { kind: "all", key: "all" },
      ...filteredProjects.map((project) => ({
        kind: "project" as const,
        key: project.project_id,
        project
      }))
    ],
    [filteredProjects]
  );

  const canCreateProject =
    session.role === "owner" ||
    (session.role === "admin" &&
      hasBusinessEntitlement(session.organization_plan, session.self_hosted));

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    const activeIndex = isProjectMode
      ? options.findIndex(
          (option) =>
            option.kind === "project" &&
            (option.project.project_id === routeProjectId ||
              option.project.project_id === activeProject?.projectId)
        )
      : 0;
    setHighlightedIndex(activeIndex >= 0 ? activeIndex : 0);
  }, [open, isProjectMode, routeProjectId, activeProject?.projectId, options.length]);

  useEffect(() => {
    if (!open) return;
    setHighlightedIndex((current) => {
      if (options.length === 0) return 0;
      if (trimmedQuery.length > 0 && options.length > 1) return 1;
      return Math.min(current, options.length - 1);
    });
  }, [open, trimmedQuery, options.length]);

  function closeMenus(): void {
    setOpen(false);
    if (isMobile) setOpenMobile(false);
  }

  function handleSelectAllProjects(): void {
    closeMenus();
    if (!isProjectMode) return;
    void navigate(resolveWorkspaceReturnPath(location.pathname));
  }

  function handleSelectProject(target: ProjectRecord): void {
    closeMenus();
    if (isProjectMode && target.project_id === (currentProject?.project_id ?? routeProjectId)) {
      return;
    }
    void navigate(resolveProjectSwitchPath(location.pathname, target));
  }

  function handleManageProjects(): void {
    closeMenus();
    void navigate("/projects");
  }

  function handleOpenCreateProject(): void {
    setOpen(false);
    if (isMobile) setOpenMobile(false);
    setCreateOpen(true);
  }

  function activateOption(option: SwitcherOption | undefined): void {
    if (!option) return;
    if (option.kind === "all") {
      handleSelectAllProjects();
    } else {
      handleSelectProject(option.project);
    }
  }

  function handlePopoverKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    if (options.length === 0) return;

    const target = event.target as HTMLElement | null;
    const isFooterButton = target?.closest("[data-switcher-footer]") !== null;
    if (isFooterButton) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = (highlightedIndex + 1) % options.length;
      setHighlightedIndex(next);
      if (!showFilter) optionRefs.current[next]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const next = (highlightedIndex - 1 + options.length) % options.length;
      setHighlightedIndex(next);
      if (!showFilter) optionRefs.current[next]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      setHighlightedIndex(0);
      if (!showFilter) optionRefs.current[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      const last = options.length - 1;
      setHighlightedIndex(last);
      if (!showFilter) optionRefs.current[last]?.focus();
    } else if (event.key === "Enter" && target === filterInputRef.current) {
      event.preventDefault();
      activateOption(options[highlightedIndex]);
    }
  }

  const displayName = isProjectMode
    ? (currentProject?.name ?? activeProject?.projectName ?? "Project")
    : "All projects";
  const displayAvatarProject = isProjectMode
    ? {
        project_id:
          currentProject?.project_id ?? activeProject?.projectId ?? routeProjectId ?? "project",
        name: displayName,
        color_tag: currentProject?.color_tag ?? activeProject?.colorTag ?? null,
        website_url: currentProject?.website_url ?? activeProject?.websiteUrl ?? null,
        icon_url: currentProject?.icon_url ?? activeProject?.iconUrl ?? null,
        icon_updated_at: currentProject?.icon_updated_at ?? activeProject?.iconUpdatedAt ?? null
      }
    : null;
  const displaySharingState = currentProject
    ? getProjectSharingState(currentProject)
    : (activeProject?.sharingState ??
      (activeProject?.relationship === "shared" ? "shared_with_you" : "private"));
  const displayShared = displaySharingState !== "private";
  const displaySharedLabel =
    displaySharingState === "shared_by_you" ? "Shared by you" : "Shared project";
  const displaySuspended = currentProject
    ? isSharedProjectAccessSuspended(currentProject)
    : activeProject?.suspended === true;
  const displayUnavailable =
    isProjectMode &&
    currentProject === null &&
    activeProject?.projectId === routeProjectId &&
    activeProject.unavailable === true;
  const displayActiveIncidents = currentProject
    ? getActiveIncidentCount(currentProject.metrics)
    : 0;

  const displaySubtitle = isProjectMode
    ? displayUnavailable
      ? "Project unavailable"
      : displaySuspended
        ? "Shared · paused"
        : displayShared
          ? displayActiveIncidents > 0
            ? `Shared · ${displayActiveIncidents} active`
            : "Shared project"
          : displayActiveIncidents > 0
            ? `${displayActiveIncidents} active ${displayActiveIncidents === 1 ? "incident" : "incidents"}`
            : "Project workspace"
    : projects === null
      ? failed
        ? "Projects unavailable"
        : "Workspace overview"
      : `${sortedProjects.length} ${sortedProjects.length === 1 ? "project" : "projects"}`;

  const triggerTooltip = isProjectMode
    ? `${displayName} — Switch project`
    : projects === null
      ? "All projects — Switch project"
      : `All projects (${sortedProjects.length}) — Switch project`;

  const triggerAriaLabel = isProjectMode
    ? `Project: ${displayName}. Switch project`
    : `Scope: All projects (${sortedProjects.length}). Switch project`;

  const isCollapsedDesktop = state === "collapsed" && !isMobile;
  // Avoid auto-focusing the search box on phones/coarse-pointer touch devices so the
  // virtual keyboard does not pop open immediately when the project menu opens.
  const isTouchDevice =
    isMobile ||
    (typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches);

  return (
    <>
      <SidebarMenu ref={menuRef}>
        <SidebarMenuItem>
          <Popover open={open} onOpenChange={setOpen}>
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <SidebarMenuButton
                    size="lg"
                    aria-label={triggerAriaLabel}
                    data-slot="project-switcher-trigger"
                    className="border border-sidebar-border/80 bg-card/70 hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:bg-transparent"
                  >
                    {isProjectMode && displayAvatarProject !== null ? (
                      <ProjectAvatar project={displayAvatarProject} size="md" />
                    ) : (
                      <span
                        className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-accent/60 text-sidebar-foreground"
                        aria-hidden="true"
                      >
                        <LayoutGridIcon className="size-4" />
                      </span>
                    )}
                    <span className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                      <span className="flex min-w-0 items-center gap-1.5 font-medium">
                        <span className="truncate">{displayName}</span>
                        {isProjectMode && displayShared ? (
                          <span
                            className="inline-flex shrink-0 items-center text-muted-foreground"
                            aria-label={displaySharedLabel}
                            title={displaySharedLabel}
                          >
                            <UsersRoundIcon className="size-3!" aria-hidden="true" />
                          </span>
                        ) : null}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {displaySubtitle}
                      </span>
                    </span>
                    <ChevronsUpDownIcon
                      className="ml-auto size-4 shrink-0 text-muted-foreground group-data-[collapsible=icon]:hidden"
                      aria-hidden="true"
                    />
                  </SidebarMenuButton>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent side="right" align="center" hidden={!isCollapsedDesktop}>
                {triggerTooltip}
              </TooltipContent>
            </Tooltip>

            <PopoverContent
              side={isMobile ? "bottom" : "right"}
              align="start"
              sideOffset={isMobile ? 6 : 8}
              collisionPadding={8}
              container={portalContainer ?? undefined}
              onKeyDown={handlePopoverKeyDown}
              onOpenAutoFocus={(event) => {
                if (isTouchDevice) {
                  event.preventDefault();
                  return;
                }
                if (showFilter) {
                  event.preventDefault();
                  filterInputRef.current?.focus();
                }
              }}
              className="flex max-h-[min(28rem,calc(var(--radix-popover-content-available-height,28rem)-0.5rem))] w-64 flex-col gap-1.5 overflow-hidden p-1.5"
              aria-label="Switch project"
            >
              <div
                id={listboxId}
                role="listbox"
                aria-label="Workspace scope and projects"
                className="flex min-h-0 flex-1 flex-col"
              >
                <button
                  ref={(el) => {
                    optionRefs.current[0] = el;
                  }}
                  id={`${listboxId}-opt-0`}
                  type="button"
                  role="option"
                  aria-selected={!isProjectMode}
                  onMouseEnter={() => setHighlightedIndex(0)}
                  onClick={handleSelectAllProjects}
                  className={cn(
                    "flex w-full shrink-0 items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                    highlightedIndex === 0
                      ? "bg-accent text-accent-foreground"
                      : "hover:bg-accent/70"
                  )}
                >
                  <span
                    className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-foreground"
                    aria-hidden="true"
                  >
                    <LayoutGridIcon className="size-3.5" />
                  </span>
                  <span className="grid min-w-0 flex-1 leading-tight">
                    <span className="truncate font-medium">All projects</span>
                    <span className="truncate text-xs text-muted-foreground">
                      Workspace overview
                    </span>
                  </span>
                  {!isProjectMode ? (
                    <CheckIcon className="size-4 shrink-0 text-foreground" aria-hidden="true" />
                  ) : null}
                </button>

                <Separator className="my-1.5 shrink-0" />

                <div className="flex shrink-0 items-center justify-between px-2 pb-1">
                  <span className="text-xs font-medium text-muted-foreground">Projects</span>
                  {projects !== null ? (
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {sortedProjects.length}
                    </span>
                  ) : null}
                </div>

                {showFilter ? (
                  <div className="shrink-0 px-1 pb-1.5">
                    <InputGroup className="h-10 md:h-8">
                      <InputGroupAddon align="inline-start" className="py-0 pl-2.5">
                        <SearchIcon className="size-4 md:size-3.5" aria-hidden="true" />
                      </InputGroupAddon>
                      <InputGroupInput
                        ref={filterInputRef}
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Filter projects…"
                        aria-label="Filter projects"
                        aria-controls={listboxId}
                        aria-activedescendant={`${listboxId}-opt-${highlightedIndex}`}
                        className="h-full text-base md:text-xs"
                      />
                      {query.length > 0 ? (
                        <InputGroupAddon align="inline-end" className="py-0 pr-1.5">
                          <InputGroupButton
                            size="icon-xs"
                            aria-label="Clear filter"
                            onClick={() => {
                              setQuery("");
                              filterInputRef.current?.focus();
                            }}
                          >
                            <XIcon className="size-3.5 md:size-3" />
                          </InputGroupButton>
                        </InputGroupAddon>
                      ) : null}
                    </InputGroup>
                  </div>
                ) : null}

                <div
                  data-slot="project-switcher-list"
                  className="min-h-0 max-h-64 flex-1 space-y-0.5 overflow-y-auto overscroll-contain touch-pan-y"
                >
                  {projects === null && !failed ? (
                    <div className="space-y-1.5 px-1 py-1" aria-busy="true">
                      <Skeleton className="h-9 w-full rounded-md" />
                      <Skeleton className="h-9 w-full rounded-md" />
                      <Skeleton className="h-9 w-full rounded-md" />
                    </div>
                  ) : failed && sortedProjects.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => void workspaceProjects?.refreshProjects()}
                      className="flex w-full items-center justify-center rounded-md px-2 py-2 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Could not load projects
                      <MetadataSeparator />
                      Retry
                    </button>
                  ) : sortedProjects.length === 0 ? (
                    <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                      No projects in this workspace yet.
                    </p>
                  ) : filteredProjects.length === 0 ? (
                    <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                      No projects matching “{query.trim()}”.
                    </p>
                  ) : (
                    filteredProjects.map((project, index) => {
                      const optionIndex = index + 1;
                      const isCurrent =
                        isProjectMode &&
                        (project.project_id === routeProjectId ||
                          project.project_id === activeProject?.projectId);
                      const shared = isSharedProject(project);
                      const suspended = isSharedProjectAccessSuspended(project);
                      const activeIncidents = getActiveIncidentCount(project.metrics);
                      const subtitleLabel =
                        formatProjectWebsiteHost(project.website_url) ??
                        project.environment_default;

                      return (
                        <button
                          key={project.project_id}
                          ref={(el) => {
                            optionRefs.current[optionIndex] = el;
                          }}
                          id={`${listboxId}-opt-${optionIndex}`}
                          type="button"
                          role="option"
                          aria-selected={isCurrent}
                          onMouseEnter={() => setHighlightedIndex(optionIndex)}
                          onClick={() => handleSelectProject(project)}
                          className={cn(
                            "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                            highlightedIndex === optionIndex
                              ? "bg-accent text-accent-foreground"
                              : "hover:bg-accent/70",
                            suspended && "opacity-75"
                          )}
                        >
                          <ProjectAvatar project={project} size="sm" />
                          <span className="grid min-w-0 flex-1 leading-tight">
                            <span className="flex min-w-0 items-center gap-1.5 font-medium">
                              <span className="truncate">{project.name}</span>
                              {shared ? (
                                <UsersRoundIcon
                                  className="size-3 shrink-0 text-muted-foreground"
                                  aria-hidden="true"
                                />
                              ) : null}
                            </span>
                            <span className="flex items-center truncate text-xs text-muted-foreground">
                              {suspended ? (
                                <>
                                  Shared
                                  <MetadataSeparator />
                                  Paused
                                </>
                              ) : shared ? (
                                <>
                                  Shared
                                  <MetadataSeparator />
                                  <span className="truncate">{subtitleLabel}</span>
                                </>
                              ) : (
                                <span className="truncate">{subtitleLabel}</span>
                              )}
                            </span>
                          </span>
                          {activeIncidents > 0 ? (
                            <span
                              className="shrink-0 text-xs tabular-nums text-muted-foreground"
                              title={`${activeIncidents} active ${activeIncidents === 1 ? "incident" : "incidents"}`}
                            >
                              {activeIncidents}
                              <span className="sr-only">
                                {` active ${activeIncidents === 1 ? "incident" : "incidents"}`}
                              </span>
                            </span>
                          ) : null}
                          {isCurrent ? (
                            <CheckIcon
                              className="size-4 shrink-0 text-foreground"
                              aria-hidden="true"
                            />
                          ) : null}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <Separator className="my-1 shrink-0" />

              <div data-switcher-footer="" className="shrink-0 space-y-0.5">
                {canCreateProject ? (
                  <button
                    type="button"
                    onClick={handleOpenCreateProject}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-foreground transition-colors outline-hidden hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <PlusIcon
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span>New project</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={handleManageProjects}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground transition-colors outline-hidden hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <FolderKanbanIcon className="size-4 shrink-0" aria-hidden="true" />
                  <span>Manage all projects</span>
                </button>
              </div>
            </PopoverContent>
          </Popover>
        </SidebarMenuItem>
      </SidebarMenu>

      {canCreateProject ? (
        <CreateProjectDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          onCreated={(created) => {
            workspaceProjects?.upsertProject(created);
          }}
        />
      ) : null}
    </>
  );
}
