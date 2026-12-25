import { BellRingIcon, HeartPulseIcon, RotateCcwIcon, SirenIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { formatProjectWebsiteHost } from "../components/system/project-avatar.js";
import { ProjectSetupSummaryGrid } from "../components/system/project-setup-summary-grid.js";
import type { ProjectContext } from "../components/system/project-layout.js";
import { CountLineChart } from "../components/system/count-line-chart.js";
import { AnalyticsUsageChart } from "../components/system/analytics-usage-chart.js";
import {
  incidentCardDescriptions,
  OverviewStatCard,
  StatCardGrid
} from "../components/system/section-cards.js";
import { StatusHistoryStrip } from "../components/system/health-status-view.js";
import { PendingContent } from "../components/system/pending-content.js";
import { Skeleton } from "../components/ui/skeleton.js";
import { Button } from "../components/ui/button.js";
import { Badge } from "../components/ui/badge.js";
import {
  SecuritySummarySchema,
  type SecuritySummary as SecuritySummaryData
} from "../../../../packages/shared-types/src/security-events.js";
import { sendSecurityOperation } from "../lib/api-security.js";
import { readDashboardJson } from "../lib/api-client.js";
import { getProjectAnalyticsSettings, getProjectAnalyticsSeries } from "../lib/api-analytics.js";
import {
  IncidentTrendsSchema,
  type IncidentTrends
} from "../../../../packages/shared-types/src/incident-trends.js";
import type { AnalyticsUsageSeries } from "../../../../packages/shared-types/src/analytics.js";
import {
  buildHealthStatusDayRange,
  buildHealthStatusProjects,
  formatStatusUptime,
  type HealthStatusProjectSummary
} from "./health-status-page-utils.js";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "../components/ui/card.js";
import {
  listProjectAvailabilityCheckDailyRollups,
  listProjectAvailabilityChecks,
  type AvailabilityCheckDailyRollupRecord,
  type ProjectRecord
} from "../lib/api.js";
import {
  summarizeHealthStatusToday,
  type HealthStatusTodaySummary
} from "../lib/health-status-summary.js";
import {
  formatProjectRelationship,
  getProjectEffectiveRole,
  getProjectOwnerEmail,
  isSharedProject
} from "../lib/project-access.js";
import { formatProjectEnvironmentLabel } from "../lib/project-form.js";
import { getActiveIncidentCount } from "../lib/project-metrics.js";
import { formatDate } from "../lib/project-presentation.js";
import { cn } from "../lib/utils.js";

const HEALTH_STATUS_HISTORY_DAYS = 30;

export function ProjectOverviewPage(): JSX.Element {
  const { project, projectPath, canViewSecurity } = useOutletContext<ProjectContext>();

  return (
    <div className="space-y-4 md:space-y-6">
      <ProjectOverviewInsights project={project} projectPath={projectPath} />
      {canViewSecurity && (
        <SecuritySummary
          key={project.project_id}
          projectId={project.project_id}
          projectPath={projectPath}
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle>Project details</CardTitle>
          <CardDescription>Project identity, access, and the default environment.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
            <DetailItem label="Access" value={formatProjectRelationship(project)} />
            <DetailItem label="Your role" value={getProjectEffectiveRole(project)} />
            {isSharedProject(project) && getProjectOwnerEmail(project) !== null ? (
              <DetailItem label="Owner" value={getProjectOwnerEmail(project)!} />
            ) : null}
            <DetailItem label="Slug" value={project.slug} />
            {project.website_url ? (
              <DetailItem
                label="Website"
                value={formatProjectWebsiteHost(project.website_url) ?? project.website_url}
              />
            ) : null}
            <DetailItem
              label="Default environment"
              value={formatProjectEnvironmentLabel(project.environment_default)}
            />
            <DetailItem label="Created" value={formatDate(project.created_at)} />
          </dl>

          <div className="space-y-4 border-t border-border/80 pt-4">
            <div className="space-y-1">
              <h3 className="text-sm font-medium text-foreground">Setup at a glance</h3>
              <p className="text-sm text-muted-foreground">
                Current counts and enabled states for the main automation and capture surfaces on
                this project.
              </p>
            </div>
            <ProjectSetupSummaryGrid project={project} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function SecuritySummary({
  projectId,
  projectPath
}: {
  projectId: string;
  projectPath: string;
}): JSX.Element {
  const [summary, setSummary] = useState<SecuritySummaryData | "error">();
  useEffect(() => {
    let current = true;
    void sendSecurityOperation(projectId, { op: "summary" })
      .then((result) => {
        if (current) setSummary(SecuritySummarySchema.parse(result));
      })
      .catch(() => {
        if (current) setSummary("error");
      });
    return () => {
      current = false;
    };
  }, [projectId]);
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>Security</CardTitle>
          {summary && summary !== "error" && summary.high_or_critical_open_count > 0 ? (
            <Badge variant="destructive">{summary.high_or_critical_open_count} high/critical</Badge>
          ) : null}
        </div>
        <CardDescription>
          {summary === undefined ? (
            <PendingContent className="min-h-5" label="Loading security summary">
              <Skeleton className="h-5 w-44" />
            </PendingContent>
          ) : summary === "error" ? (
            "Finding count unavailable."
          ) : summary.open_count === 0 ? (
            "No open security findings in the last 30 days."
          ) : (
            `${summary.open_count} open ${summary.open_count === 1 ? "finding" : "findings"} needing attention in the last 30 days.`
          )}
        </CardDescription>
        <CardAction>
          <Button asChild size="sm" variant="outline">
            <Link to={projectPath + "/security"}>View security</Link>
          </Button>
        </CardAction>
      </CardHeader>
    </Card>
  );
}

async function loadProjectHealth(project: ProjectRecord): Promise<{
  today: HealthStatusTodaySummary;
  history: HealthStatusProjectSummary | undefined;
  partial: boolean;
}> {
  const { checks } = await listProjectAvailabilityChecks(project.project_id, 100, {
    includeMaintenance: true
  });
  const settled = await Promise.allSettled(
    checks.map(
      async (check) =>
        [
          check.check_id,
          await listProjectAvailabilityCheckDailyRollups(
            project.project_id,
            check.check_id,
            HEALTH_STATUS_HISTORY_DAYS,
            { includeMaintenance: true }
          )
        ] as const
    )
  );
  const rollups = new Map<string, AvailabilityCheckDailyRollupRecord[]>(
    settled.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []))
  );
  return {
    today: summarizeHealthStatusToday(checks, rollups),
    history: buildHealthStatusProjects(
      [{ project, checks, rollupsByCheckId: rollups }],
      buildHealthStatusDayRange(new Date(), HEALTH_STATUS_HISTORY_DAYS)
    )[0],
    partial: rollups.size !== checks.length
  };
}

function ProjectOverviewInsights({
  project,
  projectPath
}: {
  project: ProjectRecord;
  projectPath: string;
}): JSX.Element {
  const [health, setHealth] = useState<Awaited<ReturnType<typeof loadProjectHealth>> | "error">();
  const [trends, setTrends] = useState<IncidentTrends | "error">();
  const [usage, setUsage] = useState<AnalyticsUsageSeries | "loading" | "error">();
  useEffect(() => {
    let current = true;
    const query = new URLSearchParams({
      project_id: project.project_id,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
    });
    void readDashboardJson("/v1/incidents/trends?" + query.toString(), "live")
      .then((value) => {
        if (current) setTrends(IncidentTrendsSchema.parse(value));
      })
      .catch(() => {
        if (current) setTrends("error");
      });
    void loadProjectHealth(project)
      .then((value) => {
        if (current) setHealth(value);
      })
      .catch(() => {
        if (current) setHealth("error");
      });
    void getProjectAnalyticsSettings(project.project_id)
      .then(async ({ analytics_available, settings }) => {
        if (!current || !analytics_available || !settings.enabled) return;
        setUsage("loading");
        try {
          const series = await getProjectAnalyticsSeries(project.project_id, { last: "7d" });
          if (current) setUsage(series);
        } catch {
          if (current) setUsage("error");
        }
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [project.project_id, project.organization_plan]);

  const incidentData = trends === "error" ? undefined : trends;
  const currentHealth = health === "error" ? undefined : health;
  const attention = incidentData?.today ?? project.metrics.attention_incidents_today;
  const week = incidentData?.week;
  const days = incidentData?.days;
  const today = days?.at(-1)?.day;
  const weekday = today
    ? new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" }).format(
        new Date(today + "T12:00:00Z")
      )
    : "week";
  const incidentDate = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC"
  });

  return (
    <>
      <StatCardGrid>
        <OverviewStatCard
          title="Active incidents"
          icon={SirenIcon}
          to={projectPath + "/incidents"}
          value={incidentData?.active ?? getActiveIncidentCount(project.metrics)}
          description={incidentCardDescriptions.active}
          delta={week?.active_delta}
        />
        <OverviewStatCard
          title="Incidents today"
          icon={BellRingIcon}
          to={projectPath + "/incidents?status=all&attention=today"}
          value={attention}
          description={incidentCardDescriptions.today}
          delta={week?.attention == null ? null : attention - week.attention}
          period={weekday}
          today
          days={days}
        />
        <OverviewStatCard
          title="Health status today"
          icon={HeartPulseIcon}
          to={projectPath + "/health"}
          healthState={currentHealth?.today.state}
          value={
            health === "error"
              ? "Unavailable"
              : currentHealth?.partial
                ? "Partial data"
                : currentHealth?.today.value
          }
          description={
            health === "error" ? "Couldn’t load checks" : currentHealth?.today.description
          }
        />
        <OverviewStatCard
          title="Regressed incidents"
          icon={RotateCcwIcon}
          to={projectPath + "/incidents?status=regressed"}
          value={incidentData?.regressed ?? project.metrics.regressed_incidents}
          description={incidentCardDescriptions.regressed}
          delta={week?.regressed_delta}
        />
      </StatCardGrid>
      <div className={cn("grid min-w-0 gap-4 md:gap-6", usage !== undefined && "lg:grid-cols-2")}>
        <Card>
          <CardHeader>
            <CardTitle>
              Incidents <span className="mx-1.5">·</span> Last 7 days
            </CardTitle>
            <CardDescription>Distinct incidents opened or regressed each day</CardDescription>
            <CardAction>
              <Button asChild variant="outline" size="sm">
                <Link to={projectPath + "/incidents"}>View incidents</Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="mt-auto">
            {trends === undefined ? (
              <PendingContent className="min-h-40">
                <Skeleton className="h-40 w-full" />
              </PendingContent>
            ) : days ? (
              <CountLineChart
                label="Project incidents over the last seven days"
                dates={days.map(({ day }) => incidentDate.format(new Date(day + "T12:00:00Z")))}
                series={[{ label: "Incidents", values: days.map(({ count }) => count) }]}
                interactive
              />
            ) : (
              <p className="text-sm text-muted-foreground">Incident history is unavailable.</p>
            )}
          </CardContent>
        </Card>
        {usage !== undefined && (
          <Card>
            <CardHeader>
              <CardTitle>
                Sessions <span className="mx-1.5">·</span> Last 7 days
              </CardTitle>
              <CardAction>
                <Button asChild variant="outline" size="sm">
                  <Link to={projectPath + "/analytics"}>View analytics</Link>
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="mt-auto">
              {usage === "loading" ? (
                <PendingContent className="min-h-40">
                  <Skeleton className="h-40 w-full" />
                </PendingContent>
              ) : usage === "error" ? (
                <p className="text-sm text-muted-foreground">Session history is unavailable.</p>
              ) : (
                <AnalyticsUsageChart series={usage} />
              )}
            </CardContent>
          </Card>
        )}
      </div>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>30-day uptime</CardTitle>
          <Button asChild variant="outline" size="sm">
            <Link to={projectPath + "/health"}>View health</Link>
          </Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {health === undefined ? (
            <PendingContent className="min-h-5">
              <Skeleton className="h-5 w-full" />
            </PendingContent>
          ) : currentHealth?.history ? (
            <>
              <p className="text-sm text-muted-foreground">
                {currentHealth.partial
                  ? "Some check history is unavailable."
                  : formatStatusUptime(currentHealth.history.uptime_percentage) +
                    " verified uptime"}
              </p>
              <StatusHistoryStrip
                days={currentHealth.history.days}
                label="30-day project health history"
                scope="project"
                compact
              />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {health === "error"
                ? "Uptime history is unavailable."
                : "Add a health check to see uptime history."}
            </p>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function DetailItem({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="flex min-w-0 flex-col gap-1 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium [overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
}
