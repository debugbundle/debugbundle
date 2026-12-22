import { MetadataSeparator } from "./metadata-separator.js";
import { useEffect, useState } from "react";
import { Building2Icon, CheckIcon, ChevronsUpDownIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import type { OrganizationSummary } from "../../../../../packages/shared-types/src/index.js";
import { organizationApi } from "../../lib/organization-api.js";
import { useSession } from "../../lib/session.js";
import { usePendingAction } from "../../lib/use-pending-action.js";
import { showErrorToast } from "../../lib/notify.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from "../ui/dropdown-menu.js";
import { SidebarMenu, SidebarMenuItem, SidebarMenuButton, useSidebar } from "../ui/sidebar.js";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip.js";

export function OrganizationSwitcher(): JSX.Element | null {
  const { session, refreshSession, setSession } = useSession();
  const { isMobile, setOpenMobile, state } = useSidebar();
  const [organizations, setOrganizations] = useState<OrganizationSummary[]>([]);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [open, setOpen] = useState(false);
  const { pending, run } = usePendingAction();
  const navigate = useNavigate();
  const currentId = session?.organization_id;
  useEffect(() => {
    let active = true;
    setFailed(false);
    void organizationApi
      .list()
      .then((value) => {
        if (active) setOrganizations(value);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [currentId, revision, session?.user_id]);
  useEffect(() => {
    const refresh = (): void => setRevision((value) => value + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  if (session === null || organizations.length < 2) return null;
  const current = organizations.find((organization) => organization.organization_id === currentId);
  const workspaceName = current?.name ?? "Workspace";
  const isCollapsedDesktop = state === "collapsed" && !isMobile;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (next) setRevision((value) => value + 1);
          }}
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  disabled={pending}
                  aria-label={`Workspace: ${current?.name ?? "current workspace"}, ${session.role}`}
                  className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                >
                  <span
                    className="flex size-8 shrink-0 items-center justify-center rounded-md border border-sidebar-border/70 bg-sidebar-accent/60 text-sidebar-foreground"
                    aria-hidden="true"
                  >
                    <Building2Icon className="size-4" />
                  </span>
                  <span className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                    <span className="truncate font-medium">{workspaceName}</span>
                    <span className="truncate text-xs text-muted-foreground">{session.role}</span>
                  </span>
                  <ChevronsUpDownIcon
                    className="ml-auto size-4 shrink-0 text-muted-foreground group-data-[collapsible=icon]:hidden"
                    aria-hidden="true"
                  />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent side="right" align="center" hidden={!isCollapsedDesktop}>
              {`${workspaceName} · ${session.role}`}
            </TooltipContent>
          </Tooltip>
          <DropdownMenuContent
            side={isMobile ? "bottom" : "right"}
            align="start"
            sideOffset={isMobile ? 4 : 8}
            className="w-[--radix-dropdown-menu-trigger-width] min-w-56 rounded-lg"
          >
            <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
            <DropdownMenuGroup>
              {organizations.map((organization) => (
                <DropdownMenuItem
                  key={organization.organization_id}
                  disabled={pending}
                  className="gap-2.5"
                  onSelect={() => {
                    if (organization.organization_id === currentId) return;
                    setOpen(false);
                    if (isMobile) setOpenMobile(false);
                    void run(async () => {
                      try {
                        await organizationApi.switch(organization.organization_id);
                      } catch {
                        showErrorToast(
                          "Could not switch workspace. Your current workspace is still selected."
                        );
                        return;
                      }
                      try {
                        const next = await refreshSession();
                        if (next?.organization_id !== organization.organization_id)
                          throw new Error("workspace_not_refreshed");
                        void navigate("/projects", { replace: true });
                      } catch {
                        // The server may already have switched context. Clear the old UI
                        // instead of presenting cached billing/management data as current.
                        setSession(null);
                        void navigate("/login", { replace: true });
                        showErrorToast("Workspace changed. Sign in again to refresh your session.");
                      }
                    });
                  }}
                >
                  <span
                    className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-foreground"
                    aria-hidden="true"
                  >
                    <Building2Icon className="size-3.5" />
                  </span>
                  <span className="grid min-w-0 flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">{organization.name}</span>
                    <span className="text-xs text-muted-foreground">{organization.role}</span>
                  </span>
                  {organization.organization_id === currentId ? (
                    <CheckIcon aria-label="Current workspace" />
                  ) : null}
                </DropdownMenuItem>
              ))}
              {failed ? (
                <DropdownMenuItem
                  onSelect={(event) => {
                    event.preventDefault();
                    setRevision((value) => value + 1);
                  }}
                >
                  Could not load workspaces
                  <MetadataSeparator />
                  retry
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
