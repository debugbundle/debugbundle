import { useLayoutEffect, useRef, type Ref } from "react";
import { Link, useLocation } from "react-router-dom";

import { ProjectNameWithAccessIndicator } from "./project-name-with-access-indicator.js";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator
} from "../ui/breadcrumb.js";
import { useProjectRoute } from "./project-route-context.js";
import { Separator } from "../ui/separator.js";
import { SidebarTrigger } from "../ui/sidebar.js";

const routeTitles: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/incidents": "Incidents",
  "/health-status": "Health Status",
  "/improvements": "Improvements",
  "/improvements/reviews": "Improvements",
  "/reports": "Reports",
  "/analytics/workspace": "Analytics",
  "/internal": "Internal",
  "/internal/analytics": "Internal Analytics",
  "/internal/programmes": "Programmes & offers",
  "/internal/maintenance": "Maintenance",
  "/analytics/workspace/bundles": "Analytics",
  "/projects": "Projects",
  "/billing": "Billing",
  "/access-tokens": "Access tokens",
  "/settings": "Settings",
  "/settings/people": "People",
  "/settings/referrals": "Referrals"
};

function resolveTitle(pathname: string): string {
  if (routeTitles[pathname] !== undefined) {
    return routeTitles[pathname];
  }

  // /incidents/:id
  if (/^\/incidents\/[^/]+$/.test(pathname)) return "Incident";
  if (/^\/projects\/[^/]+\/improvements\/[^/]+$/.test(pathname)) return "Improvement";
  if (/^\/projects\/[^/]+\/security\/[^/]+$/.test(pathname)) return "Security finding";

  return "DebugBundle";
}

const projectTabLabels: Record<string, string> = {
  members: "Members",
  settings: "Settings",
  tokens: "Tokens",
  alerts: "Alerts",
  webhooks: "Webhooks",
  github: "GitHub",
  health: "Health",
  security: "Security",
  incidents: "Incidents",
  improvements: "Improvements",
  analytics: "Analytics",
  bundles: "Bundles"
};

function resolveProjectTab(pathname: string): string {
  const segments = pathname.split("/");
  // /projects/:id/tab → segments = ["", "projects", ":id", "tab"]
  const tab = segments[3];
  if (tab !== undefined) {
    return projectTabLabels[tab] ?? "Overview";
  }
  return "Overview";
}

export function SiteHeader({ actionsRef }: { actionsRef?: Ref<HTMLDivElement> }): JSX.Element {
  const location = useLocation();
  const pathname = location.pathname.replace(/\/$/, "");
  const childPage = pathname.startsWith("/reports/")
    ? {
        parent: "Reports",
        href: "/reports",
        title:
          pathname === "/reports/definitions/new"
            ? "Create report"
            : pathname.startsWith("/reports/definitions/")
              ? "Report settings"
              : "Report"
      }
    : pathname === "/settings/referrals/payouts"
      ? { parent: "Referrals", href: "/settings/referrals", title: "Payouts" }
      : null;
  const isProjectRoute = /^\/projects\/[^/]+/.test(location.pathname);
  const { activeProject } = useProjectRoute();
  const titleScroll = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const title = titleScroll.current;
    if (!title) return;
    title.scrollLeft = Math.max(0, title.scrollWidth - title.clientWidth);
  }, [pathname, activeProject?.projectName]);

  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
      <div className="flex min-w-0 items-center gap-2 pl-4">
        <SidebarTrigger className="-ml-1 shrink-0" />
        <Separator orientation="vertical" className="mr-1 shrink-0 self-center! h-4! sm:mr-2" />
        <div
          ref={titleScroll}
          data-slot="site-header-title"
          className="min-w-0 overflow-x-auto overflow-y-hidden overscroll-x-contain py-1 pr-3 whitespace-nowrap [scrollbar-width:none] sm:pr-4"
        >
          {isProjectRoute ? (
            <Breadcrumb>
              <BreadcrumbList className="w-max flex-nowrap">
                <BreadcrumbItem>
                  <BreadcrumbLink asChild>
                    <Link to="/projects">Projects</Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>
                    {activeProject === null ? (
                      "Project"
                    ) : (
                      <ProjectNameWithAccessIndicator
                        project={{
                          project_id: activeProject.projectId,
                          organization_id: "",
                          name: activeProject.projectName,
                          slug: "",
                          environment_default: "",
                          organization_plan: "team",
                          color_tag: null,
                          metrics: {
                            open_incidents: 0,
                            regressed_incidents: 0,
                            attention_incidents_today: 0,
                            opened_incidents_today: 0,
                            opened_incidents_month: 0,
                            monthly_bundle_requests: 0,
                            monthly_raw_ingested_events: 0,
                            retained_bundles: 0,
                            monthly_alert_deliveries: 0
                          },
                          created_at: "",
                          updated_at: "",
                          relationship: activeProject.relationship,
                          sharing_state: activeProject.sharingState
                        }}
                      />
                    )}
                  </BreadcrumbPage>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>{resolveProjectTab(location.pathname)}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          ) : childPage ? (
            <Breadcrumb>
              <BreadcrumbList className="w-max flex-nowrap">
                <BreadcrumbItem>
                  <BreadcrumbLink asChild>
                    <Link to={childPage.href}>{childPage.parent}</Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>{childPage.title}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          ) : (
            <h1 className="m-0 text-base font-medium leading-none">{resolveTitle(pathname)}</h1>
          )}
        </div>
      </div>
      <div ref={actionsRef} className="mr-3 ml-auto shrink-0 empty:hidden sm:mr-6" />
    </header>
  );
}
