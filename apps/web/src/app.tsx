import { projectLoginPath } from "./lib/security-finding-link.js";
import { decodeProjectRouteKey } from "./lib/project-url.js";
import { InternalPage, LegacyInternalRoute } from "./pages/internal-page.js";
import { InternalAccessProvider } from "./lib/internal-access.js";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem
} from "./components/ui/select.js";
import { useDashboardInsights } from "./lib/use-dashboard-insights.js";
import { DashboardIncidentStrip } from "./components/system/dashboard-incident-strip.js";
import { LoginPage, SignupPage, GithubAuthCallbackPage } from "./pages/email-auth-page.js";
import { resolvePublicStatusRoute } from "./lib/public-status-routing.js";
import { PublicStatusPage } from "./pages/public-status-page.js";
import { LoaderCircleIcon } from "lucide-react";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BrowserRouter,
  MemoryRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useMatch,
  useNavigate
} from "react-router-dom";
import { Toaster } from "sonner";

import { AppSidebar } from "./components/system/app-sidebar.js";
import { DashboardSetupProvider } from "./components/system/dashboard-setup-context.js";
import { WorkspaceHealthAlertProvider } from "./components/system/workspace-health-alert-context.js";
import { OrganizationPeoplePage } from "./pages/organization-people-page.js";
import { ReferralsPage } from "./pages/referrals-page.js";
import { ReportsPage } from "./pages/reports-page.js";
import { ReportPage } from "./pages/report-page.js";
import { ReportEditorPage } from "./pages/report-editor-page.js";
import { ReferralPayoutsPage } from "./pages/referral-payouts-page.js";
import { OrganizationAcceptPage } from "./pages/organization-accept-page.js";
import { createProjectRoutes } from "./app-project-routes.js";
import { AppUpdateNotifier } from "./components/system/app-update-notifier.js";
import { LoadErrorCallout } from "./components/system/load-error-callout.js";
import { DashboardIncidentsToday } from "./components/system/dashboard-incidents-today.js";
import { RecentProjectsTable } from "./components/system/recent-projects-table.js";
import {
  ProjectRouteProvider,
  type ActiveProjectRoute
} from "./components/system/project-route-context.js";
import { WorkspaceProjectsProvider } from "./components/system/workspace-projects-context.js";
import { SectionCards, useDashboardMetrics } from "./components/system/section-cards.js";
import { SiteHeader } from "./components/system/site-header.js";
import {
  SiteHeaderProvider,
  useSiteHeaderActionsTarget
} from "./components/system/site-header-context.js";
import { logout, type SessionRecord } from "./lib/api.js";
import { loadDashboardAttentionIncidentPage } from "./lib/dashboard-incidents-today-data.js";
import { getLocalDayWindow } from "./lib/incidents-today.js";
import { useCursorPagination } from "./lib/use-cursor-pagination.js";
import { showErrorToast, showInfoToast, showSuccessToast } from "./lib/notify.js";
import {
  setWebDogfoodingAnalyticsAuthState,
  trackWebDogfoodingRouteChange
} from "./lib/dogfooding.js";
import { SessionProvider, useSession } from "./lib/session.js";
import { cn } from "./lib/utils.js";
import { BillingPage } from "./pages/billing-page.js";
import { ImprovementsPage } from "./pages/improvements-page.js";
import { ImprovementReviewDetailPage } from "./pages/improvement-review-detail-page.js";
import { MemberTokensPage } from "./pages/member-tokens-page.js";
import { ProjectsPage } from "./pages/management-pages.js";
import { IncidentsPage } from "./pages/incidents-page.js";
import { IncidentDetailPage } from "./pages/incident-detail-page.js";
import { HealthStatusPage } from "./pages/health-status-page.js";
import { ProjectInvitePage } from "./pages/project-invite-page.js";
import { SettingsPage } from "./pages/settings-page.js";
import { OpenAiConsentPage } from "./pages/openai-consent-page.js";
import { CustomOAuthConsentPage } from "./pages/custom-oauth-consent-page.js";
import { OpenAiReviewerPage } from "./pages/openai-reviewer-page.js";
import { McpPage } from "./pages/mcp-page.js";
import { WorkspaceAnalyticsPage } from "./pages/workspace-analytics-page.js";
import { SidebarInset, SidebarProvider } from "./components/ui/sidebar.js";
import { readStoredSidebarOpen, writeStoredSidebarOpen } from "./lib/sidebar-state.js";
import { isSystemEmailReviewEnabled } from "./lib/system-email-previews.js";
import {
  OPENAI_PLUGIN_PREVIEW_ROUTE,
  isOpenAiPluginPreviewEnabled
} from "./lib/openai-plugin-preview-gate.js";
import { createOpenAiPluginPreviewRoute } from "./openai-plugin-preview-route.js";
import { ThemeProvider, useTheme } from "./lib/theme.js";
import { TooltipProvider } from "./components/ui/tooltip.js";
import { SystemEmailReviewPage } from "./pages/system-email-review-page.js";

interface AppProps {
  initialEntries?: string[];
}

export function App({ initialEntries }: AppProps): JSX.Element {
  const publicRoute = resolvePublicStatusRoute(
    import.meta.env.VITE_PUBLIC_STATUS_PAGE_BASE_URL,
    window.location.origin
  );
  const routes = (
    <Routes>
      <Route path={publicRoute.path} element={<PublicStatusPage />} />
      <Route element={<PrivateAppRoot />}>
        <Route index element={<RootRedirect />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/invite" element={<ProjectInvitePage />} />
        <Route path="/organizations/accept" element={<OrganizationAcceptPage />} />
        <Route path="/auth/github/callback" element={<GithubAuthCallbackPage />} />
        <Route path="/oauth/consent" element={<OpenAiConsentPage />} />
        <Route path="/oauth/custom-consent" element={<CustomOAuthConsentPage />} />
        <Route path="/oauth/reviewer" element={<OpenAiReviewerPage />} />
        {createOpenAiPluginPreviewRoute(<LoadingScreen />)}
        <Route element={<ProtectedLayout />}>
          <Route path="/internal" element={<InternalPage />} />
          <Route path="/internal/:section" element={<InternalPage />} />
          <Route path="/analytics" element={<LegacyInternalRoute to="analytics" />} />
          <Route path="/programmes" element={<LegacyInternalRoute to="programmes" />} />
          <Route
            path="/operator/availability-maintenance"
            element={<LegacyInternalRoute to="maintenance" />}
          />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/incidents" element={<IncidentsPage />} />
          <Route path="/incidents/:incidentId" element={<IncidentDetailPage />} />
          <Route path="/health-status" element={<HealthStatusPage />} />
          <Route path="/improvements" element={<ImprovementsPage />} />
          <Route path="/improvements/reviews" element={<ImprovementsPage />} />
          <Route path="/improvements/reviews/:reviewId" element={<ImprovementReviewDetailPage />} />
          <Route path="/analytics/workspace" element={<WorkspaceAnalyticsPage />} />
          <Route
            path="/analytics/workspace/bundles"
            element={<Navigate replace to="/analytics/workspace" />}
          />
          <Route path="/billing" element={<BillingPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          {isSystemEmailReviewEnabled() ? (
            <Route path="/__dev/system-emails" element={<SystemEmailReviewPage />} />
          ) : null}
          <Route path="/organization" element={<Navigate replace to="/projects" />} />
          {createProjectRoutes()}
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/settings/people" element={<OrganizationPeoplePage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/reports/definitions/new" element={<ReportEditorPage />} />
          <Route path="/reports/definitions/:definitionId/edit" element={<ReportEditorPage />} />
          <Route path="/reports/:organizationId/:runId" element={<ReportPage />} />
          <Route path="/settings/referrals" element={<ReferralsPage />} />
          <Route path="/settings/referrals/payouts" element={<ReferralPayoutsPage />} />
          <Route path="/mcp" element={<McpPage />} />
          <Route path="/access-tokens" element={<MemberTokensPage />} />
        </Route>
        <Route path="*" element={<RootRedirect />} />
      </Route>
    </Routes>
  );
  return (
    <TooltipProvider>
      {initialEntries === undefined ? (
        <BrowserRouter>{routes}</BrowserRouter>
      ) : (
        <MemoryRouter initialEntries={initialEntries}>{routes}</MemoryRouter>
      )}
    </TooltipProvider>
  );
}

function PrivateAppRoot(): JSX.Element {
  if (
    resolvePublicStatusRoute(
      import.meta.env.VITE_PUBLIC_STATUS_PAGE_BASE_URL,
      window.location.origin
    ).dedicated
  )
    return <PublicStatusPage />;
  return (
    <ThemeProvider>
      <SessionProvider>
        <RootGate />
        <AppUpdateNotifier />
        <AppToaster />
      </SessionProvider>
    </ThemeProvider>
  );
}

function AppToaster(): JSX.Element {
  const { resolvedTheme } = useTheme();

  return <Toaster theme={resolvedTheme} position="bottom-right" richColors closeButton={false} />;
}

function RootGate(): JSX.Element {
  const { isLoading, session, sessionInvalidationCount, sessionLoadError, retrySession } =
    useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const lastHandledInvalidationCount = useRef(0);

  useEffect(() => {
    if (isLoading) return;
    setWebDogfoodingAnalyticsAuthState(
      sessionLoadError ? "unknown" : session === null ? "anonymous" : "authenticated"
    );
  }, [isLoading, session, sessionLoadError]);

  const analyticsPath = location.pathname.replace(
    /^\/projects\/([^/]+)/,
    (_prefix: string, segment: string) => "/projects/" + decodeProjectRouteKey(segment)
  );
  useEffect(() => {
    if (isLoading) return;
    trackWebDogfoodingRouteChange(analyticsPath);
  }, [analyticsPath, isLoading]);

  useEffect(() => {
    if (
      sessionInvalidationCount === 0 ||
      sessionInvalidationCount === lastHandledInvalidationCount.current
    ) {
      return;
    }

    lastHandledInvalidationCount.current = sessionInvalidationCount;
    if (session !== null || isPublicAuthPath(location.pathname)) return;
    showInfoToast("Your session expired. Please sign in again.");
    void navigate(projectLoginPath(location), { replace: true });
  }, [location, navigate, sessionInvalidationCount, session]);

  if (sessionLoadError && session === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-md">
          <LoadErrorCallout
            title="Your session could not be loaded"
            pending={isLoading}
            onRetry={() => void retrySession()}
          />
        </div>
      </div>
    );
  }

  if (isLoading) {
    return <LoadingScreen />;
  }

  return <Outlet />;
}

function isPublicAuthPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname === "/invite" ||
    pathname.startsWith("/auth/github/callback") ||
    pathname === "/oauth/consent" ||
    pathname === "/oauth/custom-consent" ||
    pathname === "/oauth/reviewer" ||
    (isOpenAiPluginPreviewEnabled() && pathname === OPENAI_PLUGIN_PREVIEW_ROUTE)
  );
}

function RootRedirect(): JSX.Element {
  const { session } = useSession();
  return <Navigate replace to={session === null ? "/login" : "/dashboard"} />;
}

function ProtectedLayout(): JSX.Element {
  const { session, setSession } = useSession();
  const location = useLocation();

  if (session === null) {
    return <Navigate replace to={projectLoginPath(location)} />;
  }

  return (
    <ProtectedShell
      key={`${session.user_id}:${session.organization_id}`}
      session={session}
      setSession={setSession}
    >
      <Outlet />
    </ProtectedShell>
  );
}

function ProtectedShell({
  session,
  setSession,
  children
}: {
  session: SessionRecord;
  setSession: (session: SessionRecord | null) => void;
  children: React.ReactNode;
}): JSX.Element {
  const navigate = useNavigate();
  const isDashboard = useMatch("/dashboard") !== null;
  const [headerActions, setHeaderActions] = useState<HTMLDivElement | null>(null);
  const [activeProject, setActiveProject] = useState<ActiveProjectRoute | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => readStoredSidebarOpen() ?? true);

  function handleSidebarOpenChange(nextOpen: boolean): void {
    setSidebarOpen(nextOpen);
    writeStoredSidebarOpen(nextOpen);
  }

  async function handleSignOut(): Promise<void> {
    try {
      await logout();
      setSession(null);
      showSuccessToast("Signed out successfully.");
      void navigate("/login", { replace: true });
    } catch {
      showErrorToast("Could not sign out.");
    }
  }

  return (
    <InternalAccessProvider>
      <DashboardSetupProvider session={session}>
        <WorkspaceHealthAlertProvider session={session}>
          <WorkspaceProjectsProvider>
            <ProjectRouteProvider value={{ activeProject, setActiveProject }}>
              <SiteHeaderProvider actionsTarget={headerActions}>
                <SidebarProvider
                  open={sidebarOpen}
                  onOpenChange={handleSidebarOpenChange}
                  style={
                    {
                      "--sidebar-width": "calc(var(--spacing) * 72)",
                      "--header-height": "calc(var(--spacing) * 12)"
                    } as React.CSSProperties
                  }
                >
                  <AppSidebar variant="inset" session={session} onSignOut={handleSignOut} />
                  <SidebarInset>
                    <SiteHeader actionsRef={setHeaderActions} />
                    <div
                      data-slot="workspace-content"
                      className={cn(
                        "flex min-w-0 flex-1 flex-col gap-4 overflow-x-clip [--workspace-inline-gutter:calc(var(--spacing)*3)] px-(--workspace-inline-gutter) py-4 sm:[--workspace-inline-gutter:calc(var(--spacing)*6)] sm:py-6",
                        isDashboard && "md:gap-6"
                      )}
                    >
                      {children}
                    </div>
                  </SidebarInset>
                </SidebarProvider>
              </SiteHeaderProvider>
            </ProjectRouteProvider>
          </WorkspaceProjectsProvider>
        </WorkspaceHealthAlertProvider>
      </DashboardSetupProvider>
    </InternalAccessProvider>
  );
}

function DashboardPage(): JSX.Element {
  const { session } = useSession();
  const headerActions = useSiteHeaderActionsTarget();
  const [projectId, setProjectId] = useState<string | null>(null);
  const [period, setPeriod] = useState<"week" | "month">("week");
  const [revision, setRevision] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const { projects, metrics, refreshMetrics } = useDashboardMetrics();
  const localDay = getLocalDayWindow().startsAtIso;
  const {
    trends,
    actions,
    isLoading: insightsLoading,
    trendsLoading,
    actionsLoading
  } = useDashboardInsights(session, !!projects?.length, revision, localDay);
  const pagination = useCursorPagination(
    (cursor) =>
      loadDashboardAttentionIncidentPage(
        getLocalDayWindow(),
        cursor,
        pageSize,
        projectId ?? undefined
      ),
    [pageSize, projectId, localDay],
    {
      cacheKey: `/v1/incidents?view=dashboard-today&day=${localDay}&limit=${pageSize}&project=${projectId ?? "all"}`
    }
  );
  const refresh = useEffectEvent(() => {
    setRevision((value) => value + 1);
    void refreshMetrics(true);
    // A new local day already resets the cursor and fetches its first page.
    if (localDay === getLocalDayWindow().startsAtIso) void pagination.refreshPage("background");
  });

  useEffect(() => {
    let scheduled: number | undefined;
    function refreshWhenVisible(): void {
      if (document.visibilityState !== "visible" || scheduled !== undefined) return;
      // Browsers can dispatch focus and visibilitychange for the same tab return.
      scheduled = window.setTimeout(() => {
        scheduled = undefined;
        if (document.visibilityState === "visible") refresh();
      }, 50);
    }
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearTimeout(scheduled);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  const attentionToday =
    (projectId === null ? pagination.totalCount : undefined) ??
    trends?.today ??
    (pagination.hasError ? metrics?.attentionIncidentsToday : undefined);
  useEffect(() => {
    const timer = window.setTimeout(
      refresh,
      Math.max(1, getLocalDayWindow().endsAtMs - Date.now() + 1)
    );
    return () => window.clearTimeout(timer);
  }, [localDay]);
  const canCompareMonth =
    trends?.month_allowed === true && trends.month !== null && trends.month_days != null;
  const comparePeriod = canCompareMonth ? period : "week";
  function showIncidents(id: string | null): void {
    setProjectId(id);
    const list = document.getElementById("dashboard-incidents-today");
    list?.focus({ preventScroll: true });
    list?.scrollIntoView?.({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "start"
    });
  }
  return (
    <>
      {canCompareMonth &&
        headerActions &&
        createPortal(
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <label className="sr-only sm:not-sr-only" htmlFor="dashboard-compare-period">
              Compare with
            </label>
            <Select
              value={comparePeriod}
              onValueChange={(v) => setPeriod(v === "month" ? "month" : "week")}
            >
              <SelectTrigger id="dashboard-compare-period">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="week">7 days ago</SelectItem>
                  <SelectItem value="month">1 month ago</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>,
          headerActions
        )}
      <SectionCards
        metrics={metrics}
        attentionToday={attentionToday}
        trends={trends}
        period={comparePeriod}
        onToday={() => showIncidents(null)}
      />
      <DashboardIncidentStrip
        trends={trends}
        projects={projects}
        actions={actions}
        selected={projectId}
        select={showIncidents}
        isLoading={projects === null || (projects.length > 0 && insightsLoading)}
        trendsLoading={projects === null || (projects.length > 0 && trendsLoading)}
        actionsLoading={projects === null || (projects.length > 0 && actionsLoading)}
      />
      <DashboardIncidentsToday
        pageSize={pageSize}
        setPageSize={setPageSize}
        expectedCount={attentionToday ?? metrics?.attentionIncidentsToday}
        pagination={pagination}
        projectName={
          projectId
            ? (projects?.find((p) => p.project_id === projectId)?.name ??
              trends?.projects.find((p) => p.project_id === projectId)?.name ??
              "selected project")
            : undefined
        }
        clearFilter={() => showIncidents(null)}
      />
      <RecentProjectsTable projects={projects} />
    </>
  );
}

function LoadingScreen(): JSX.Element {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <LoaderCircleIcon className="animate-spin" />
        Loading workspace
      </div>
    </div>
  );
}
