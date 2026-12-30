import { Fragment, type Ref } from "react";
import { Link, useLocation } from "react-router-dom";

import {
  extractProjectRouteKey,
  getProjectSectionLabel,
  isProjectPathname
} from "../../lib/project-navigation.js";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator
} from "../ui/breadcrumb.js";
import { Separator } from "../ui/separator.js";
import { SidebarTrigger } from "../ui/sidebar.js";
import { PageHelpDrawer } from "./page-help-drawer.js";
import { useOptionalSiteHeader } from "./site-header-context.js";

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
  "/projects": "Projects",
  "/billing": "Billing",
  "/mcp": "AI & MCP",
  "/access-tokens": "Access tokens",
  "/settings": "Settings",
  "/settings/people": "People",
  "/settings/referrals": "Referrals"
};

interface BreadcrumbParent {
  label: string;
  href: string;
}

interface HeaderBreadcrumb {
  parents: BreadcrumbParent[];
  /** Static child label used for non-entity sub-pages (dynamic detail pages register their loaded title). */
  fallbackTitle?: string;
}

function resolveProjectChildBreadcrumb(pathname: string): HeaderBreadcrumb | null {
  const routeKey = extractProjectRouteKey(pathname);
  if (routeKey === null) return null;
  const projectBase = `/projects/${routeKey}`;
  const rest = pathname.slice(projectBase.length).replace(/\/$/, "");

  if (/^\/bundles\/[^/]+$/.test(rest)) {
    return { parents: [{ label: "Bundles", href: `${projectBase}/bundles` }] };
  }
  if (/^\/incidents\/[^/]+$/.test(rest)) {
    return { parents: [{ label: "Incidents", href: `${projectBase}/incidents` }] };
  }
  if (/^\/improvements\/[^/]+$/.test(rest)) {
    return { parents: [{ label: "Improvements", href: `${projectBase}/improvements` }] };
  }
  if (/^\/security\/[^/]+$/.test(rest)) {
    return { parents: [{ label: "Security", href: `${projectBase}/security` }] };
  }
  if (/^\/analytics\/opportunities\/[^/]+$/.test(rest)) {
    return {
      parents: [
        { label: "Analytics", href: `${projectBase}/analytics` },
        { label: "Opportunities", href: `${projectBase}/analytics/opportunities` }
      ]
    };
  }
  if (/^\/analytics\/bundles\/new$/.test(rest)) {
    return {
      parents: [
        { label: "Analytics", href: `${projectBase}/analytics` },
        { label: "Bundles", href: `${projectBase}/analytics/bundles` }
      ],
      fallbackTitle: "Generate bundle"
    };
  }
  if (/^\/analytics\/bundles\/[^/]+$/.test(rest)) {
    return {
      parents: [
        { label: "Analytics", href: `${projectBase}/analytics` },
        { label: "Bundles", href: `${projectBase}/analytics/bundles` }
      ]
    };
  }
  if (/^\/analytics\/journeys\/[^/]+$/.test(rest)) {
    return {
      parents: [
        { label: "Analytics", href: `${projectBase}/analytics` },
        { label: "Journeys", href: `${projectBase}/analytics/journeys` }
      ],
      fallbackTitle: "Journey sample"
    };
  }
  return null;
}

function resolveWorkspaceChildBreadcrumb(pathname: string): HeaderBreadcrumb | null {
  if (/^\/incidents\/[^/]+$/.test(pathname)) {
    return { parents: [{ label: "Incidents", href: "/incidents" }] };
  }
  if (pathname === "/improvements/reviews") {
    return {
      parents: [{ label: "Improvements", href: "/improvements" }],
      fallbackTitle: "Weekly reviews"
    };
  }
  if (pathname.startsWith("/improvements/reviews/")) {
    return {
      parents: [
        { label: "Improvements", href: "/improvements" },
        { label: "Weekly reviews", href: "/improvements/reviews" }
      ],
      fallbackTitle: "Weekly review"
    };
  }
  if (/^\/improvements\/[^/]+$/.test(pathname)) {
    return { parents: [{ label: "Improvements", href: "/improvements" }] };
  }
  if (pathname === "/reports/definitions/new") {
    return {
      parents: [{ label: "Reports", href: "/reports" }],
      fallbackTitle: "Create report"
    };
  }
  if (pathname.startsWith("/reports/definitions/")) {
    return {
      parents: [{ label: "Reports", href: "/reports" }],
      fallbackTitle: "Report settings"
    };
  }
  if (pathname.startsWith("/reports/")) {
    return { parents: [{ label: "Reports", href: "/reports" }] };
  }
  if (pathname === "/settings/referrals/payouts") {
    return {
      parents: [{ label: "Referrals", href: "/settings/referrals" }],
      fallbackTitle: "Payouts"
    };
  }
  return null;
}

function resolveTitle(pathname: string): string {
  if (isProjectPathname(pathname)) {
    return getProjectSectionLabel(pathname);
  }
  return routeTitles[pathname] ?? "DebugBundle";
}

export function SiteHeader({ actionsRef }: { actionsRef?: Ref<HTMLDivElement> }): JSX.Element {
  const location = useLocation();
  const pathname = location.pathname.replace(/\/$/, "");
  const isProjectRoute = isProjectPathname(location.pathname);
  const childBreadcrumb = isProjectRoute
    ? resolveProjectChildBreadcrumb(pathname)
    : resolveWorkspaceChildBreadcrumb(pathname);
  const headerState = useOptionalSiteHeader();
  const leafTitle = headerState?.breadcrumbTitle ?? childBreadcrumb?.fallbackTitle ?? null;

  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
      <div className="flex min-w-0 flex-1 items-center gap-2 pl-3 sm:pl-4">
        <SidebarTrigger className="-ml-1 shrink-0" />
        <Separator orientation="vertical" className="mr-0.5 shrink-0 self-center! h-4! sm:mr-1.5" />
        <div
          data-slot="site-header-title"
          className="min-w-0 flex-1 overflow-hidden py-1 pr-2 sm:pr-4"
        >
          {childBreadcrumb ? (
            <Breadcrumb className="min-w-0">
              <BreadcrumbList className="min-w-0 flex-nowrap">
                {childBreadcrumb.parents.map((parent, index) => (
                  <Fragment key={parent.href}>
                    {index > 0 ? <BreadcrumbSeparator className="shrink-0" /> : null}
                    <BreadcrumbItem className="shrink-0">
                      <BreadcrumbLink asChild>
                        <Link to={parent.href}>{parent.label}</Link>
                      </BreadcrumbLink>
                    </BreadcrumbItem>
                  </Fragment>
                ))}
                {leafTitle ? (
                  <>
                    <BreadcrumbSeparator className="shrink-0" />
                    <BreadcrumbItem className="min-w-0">
                      <BreadcrumbPage className="block truncate font-medium" title={leafTitle}>
                        {leafTitle}
                      </BreadcrumbPage>
                    </BreadcrumbItem>
                  </>
                ) : null}
              </BreadcrumbList>
            </Breadcrumb>
          ) : (
            <h1 className="m-0 truncate text-base font-medium leading-none">
              {resolveTitle(pathname)}
            </h1>
          )}
        </div>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1.5 pr-3 sm:gap-2 sm:pr-6">
        <div
          ref={actionsRef}
          data-slot="site-header-actions"
          className="flex items-center gap-1.5 empty:hidden sm:gap-2 [&_a[data-slot=button]]:h-8 [&_a[data-slot=button]]:px-2.5 [&_a[data-slot=button]]:text-xs sm:[&_a[data-slot=button]]:px-3 sm:[&_a[data-slot=button]]:text-sm [&_button[data-slot=button]]:h-8 [&_button[data-slot=button]]:px-2.5 [&_button[data-slot=button]]:text-xs sm:[&_button[data-slot=button]]:px-3 sm:[&_button[data-slot=button]]:text-sm"
        />
        <PageHelpDrawer pageDescription={headerState?.pageDescription ?? null} />
      </div>
    </header>
  );
}
