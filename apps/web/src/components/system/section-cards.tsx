import type { IncidentTrends } from "../../../../../packages/shared-types/src/incident-trends.js";
import { IncidentSparkline } from "./incident-sparkline.js";
import {
  ArrowDownRightIcon,
  ArrowUpRightIcon,
  ArrowRightIcon,
  BellRingIcon,
  HeartPulseIcon,
  RotateCcwIcon,
  SirenIcon
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card.js";
import { Skeleton } from "../ui/skeleton.js";
import {
  listProjectAvailabilityCheckDailyRollups,
  listProjectAvailabilityChecks,
  listProjects,
  peekProjects,
  type AvailabilityCheckDailyRollupRecord,
  type ProjectRecord
} from "../../lib/api.js";
import { peekCachedView, writeCachedView } from "../../lib/api-client.js";
import { useOptionalWorkspaceProjects } from "./workspace-projects-context.js";
import {
  summarizeHealthStatusToday,
  type HealthStatusTodaySummary
} from "../../lib/health-status-summary.js";
import { getActiveIncidentCount } from "../../lib/project-metrics.js";
import { isSharedProjectAccessSuspended } from "../../lib/project-access.js";

const HEALTH_STATUS_HISTORY_DAYS = 30;

export const incidentCardDescriptions = {
  active: "Open or regressed",
  today: "New or regressed today",
  regressed: "Back after resolution"
} as const;

interface DashboardMetrics {
  activeIncidents: number;
  regressedIncidents: number;
  attentionIncidentsToday: number;
  healthStatusToday?: HealthStatusTodaySummary | undefined;
}

function incidentTotals(projects: ProjectRecord[]): Omit<DashboardMetrics, "healthStatusToday"> {
  return projects.reduce<Omit<DashboardMetrics, "healthStatusToday">>(
    (totals, project) => ({
      activeIncidents: totals.activeIncidents + getActiveIncidentCount(project.metrics),
      regressedIncidents: totals.regressedIncidents + project.metrics.regressed_incidents,
      attentionIncidentsToday:
        totals.attentionIncidentsToday + project.metrics.attention_incidents_today
    }),
    {
      activeIncidents: 0,
      regressedIncidents: 0,
      attentionIncidentsToday: 0
    }
  );
}

async function aggregateProjectMetrics(
  projects: ProjectRecord[],
  isCurrent: () => boolean,
  refresh: boolean
): Promise<{ metrics: DashboardMetrics; healthComplete: boolean }> {
  let healthComplete = true;
  const availabilityResponses = await Promise.all(
    projects
      .filter((project) => !isSharedProjectAccessSuspended(project))
      .map(async (project) => {
        try {
          const response = await listProjectAvailabilityChecks(project.project_id, 100, {
            refresh
          });
          if (!isCurrent())
            return {
              checks: [],
              rollupsByCheckId: new Map<string, AvailabilityCheckDailyRollupRecord[]>()
            };
          const rollupEntries = await Promise.all(
            response.checks.map(async (check) => {
              try {
                return [
                  check.check_id,
                  await listProjectAvailabilityCheckDailyRollups(
                    project.project_id,
                    check.check_id,
                    HEALTH_STATUS_HISTORY_DAYS
                  )
                ] as const;
              } catch {
                // Missing history affects uptime. The live check still determines current status.
                return [check.check_id, [] as AvailabilityCheckDailyRollupRecord[]] as const;
              }
            })
          );

          return {
            checks: response.checks,
            rollupsByCheckId: new Map<string, AvailabilityCheckDailyRollupRecord[]>(rollupEntries)
          };
        } catch {
          healthComplete = false;
          return {
            checks: [],
            rollupsByCheckId: new Map<string, AvailabilityCheckDailyRollupRecord[]>()
          };
        }
      })
  );
  const rollupsByCheckId = new Map<string, AvailabilityCheckDailyRollupRecord[]>();
  for (const response of availabilityResponses) {
    for (const [checkId, rollups] of response.rollupsByCheckId) {
      rollupsByCheckId.set(checkId, rollups);
    }
  }

  return {
    healthComplete,
    metrics: {
      ...incidentTotals(projects),
      healthStatusToday: summarizeHealthStatusToday(
        availabilityResponses.flatMap((response) => response.checks),
        rollupsByCheckId
      )
    }
  };
}

const DASHBOARD_HEALTH_SUMMARY_CACHE_KEY = "/v1/projects?view=dashboard-health-summary";

export function useDashboardMetrics(): {
  projects: ProjectRecord[] | null;
  metrics: DashboardMetrics | null;
  refreshMetrics: (background?: boolean) => Promise<void>;
} {
  const workspaceProjects = useOptionalWorkspaceProjects();
  const initialProjects = workspaceProjects?.projects ?? peekProjects() ?? null;
  const [projects, setProjects] = useState<ProjectRecord[] | null>(() => initialProjects);
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(() => {
    if (initialProjects === null) return null;
    return {
      ...incidentTotals(initialProjects),
      healthStatusToday: peekCachedView<HealthStatusTodaySummary>(
        DASHBOARD_HEALTH_SUMMARY_CACHE_KEY
      )
    };
  });
  const pending = useRef<symbol | null>(null);

  useEffect(() => {
    const contextProjects = workspaceProjects?.projects;
    if (contextProjects === null || contextProjects === undefined) return;
    setProjects(contextProjects);
    setMetrics((previous) => ({
      ...incidentTotals(contextProjects),
      healthStatusToday:
        previous?.healthStatusToday ??
        peekCachedView<HealthStatusTodaySummary>(DASHBOARD_HEALTH_SUMMARY_CACHE_KEY)
    }));
  }, [workspaceProjects?.projects]);

  const refreshMetrics = useCallback(async (background = false): Promise<void> => {
    if (pending.current !== null) return;
    const request = Symbol();
    pending.current = request;
    const isCurrent = (): boolean => pending.current === request;

    try {
      const projects = await listProjects(undefined, { refresh: background });
      if (!isCurrent()) return;
      setProjects(projects);
      setMetrics((previous) => ({
        ...incidentTotals(projects),
        healthStatusToday: previous?.healthStatusToday
      }));
      const next = await aggregateProjectMetrics(projects, isCurrent, background);
      if (!isCurrent()) return;
      if (next.healthComplete && next.metrics.healthStatusToday) {
        writeCachedView(DASHBOARD_HEALTH_SUMMARY_CACHE_KEY, next.metrics.healthStatusToday, 60_000);
      }
      setMetrics((previous) => ({
        ...next.metrics,
        healthStatusToday:
          background &&
          !next.healthComplete &&
          next.metrics.healthStatusToday?.state !== "down" &&
          previous !== null
            ? previous.healthStatusToday
            : next.metrics.healthStatusToday
      }));
    } catch {
      if (isCurrent() && !background) {
        setProjects([]);
        setMetrics({
          activeIncidents: 0,
          regressedIncidents: 0,
          attentionIncidentsToday: 0,
          healthStatusToday: summarizeHealthStatusToday([], new Map())
        });
      }
    } finally {
      if (isCurrent()) pending.current = null;
    }
  }, []);

  useEffect(() => {
    void refreshMetrics();
    return () => {
      pending.current = null;
    };
  }, [refreshMetrics]);

  return { projects, metrics, refreshMetrics };
}

function Delta({
  amount,
  period,
  today
}: {
  amount: number | null | undefined;
  period: string;
  today: boolean;
}): JSX.Element | null {
  if (amount == null) return null;
  const Icon = amount === 0 ? ArrowRightIcon : amount < 0 ? ArrowDownRightIcon : ArrowUpRightIcon;
  return (
    <p
      title={
        today
          ? "Compared through the same local time on the earlier day"
          : "Compared with the same local time in the earlier period"
      }
      className="flex min-w-0 flex-1 items-center gap-1 text-xs text-muted-foreground"
    >
      <Icon
        aria-hidden="true"
        className={amount === 0 ? "size-3.5 shrink-0" : "size-3.5 shrink-0 text-chart-1"}
      />
      <span>
        {amount === 0 ? (
          <>
            No change<span className="sr-only"> vs last {period}</span>
          </>
        ) : (
          `${Math.abs(amount).toLocaleString()}${amount < 0 ? " fewer" : " more"} vs last ${period}`
        )}
      </span>
    </p>
  );
}

export function SectionCards({
  metrics,
  attentionToday,
  trends,
  period,
  onToday
}: {
  metrics: DashboardMetrics | null;
  attentionToday: number | undefined;
  trends: IncidentTrends | null;
  period: "week" | "month";
  onToday: () => void;
}): JSX.Element {
  const comparison = trends?.[period];
  const sparklineDays = period === "month" ? trends?.month_days : trends?.days;
  const currentDay = trends?.days.at(-1)?.day;
  const sameWeekday =
    period === "week" && currentDay
      ? new Date(currentDay + "T12:00:00Z").toLocaleDateString(undefined, {
          weekday: "short",
          timeZone: "UTC"
        })
      : period;
  const health = metrics?.healthStatusToday;
  const cards = [
    {
      title: "Active incidents",
      value: trends?.active ?? metrics?.activeIncidents,
      icon: SirenIcon,
      to: "/incidents",
      description: incidentCardDescriptions.active,
      delta: comparison?.active_delta
    },
    {
      title: "Incidents today",
      value: attentionToday,
      icon: BellRingIcon,
      to: null,
      description: incidentCardDescriptions.today,
      delta:
        comparison?.attention != null && attentionToday !== undefined
          ? attentionToday - comparison.attention
          : null
    },
    {
      title: "Health status today",
      value: health?.value,
      icon: HeartPulseIcon,
      to: "/health-status",
      description: health?.description,
      delta: null
    },
    {
      title: "Regressed incidents",
      value: trends?.regressed ?? metrics?.regressedIncidents,
      icon: RotateCcwIcon,
      to: "/incidents?status=regressed",
      description: incidentCardDescriptions.regressed,
      delta: comparison?.regressed_delta
    }
  ];
  return (
    <StatCardGrid>
      {cards.map(({ title, value, icon, to, description, delta }) => (
        <OverviewStatCard
          key={title}
          title={title}
          value={value}
          icon={icon}
          description={description}
          to={to ?? undefined}
          onClick={to === null ? onToday : undefined}
          delta={delta}
          period={to === null ? sameWeekday : period}
          today={to === null}
          healthState={to === "/health-status" ? health?.state : undefined}
          days={to === null ? sparklineDays : undefined}
          sparklinePeriod={period}
        />
      ))}
    </StatCardGrid>
  );
}

export function StatCardGrid({ children }: { children: React.ReactNode }): JSX.Element {
  return <div className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4">{children}</div>;
}

export function OverviewStatCard({
  title,
  value,
  icon: Icon,
  to,
  description,
  delta,
  period = "week",
  today = false,
  healthState,
  days,
  sparklinePeriod = "week",
  onClick
}: {
  title: string;
  value?: number | string | undefined;
  icon: typeof SirenIcon;
  to?: string | undefined;
  description?: string | undefined;
  delta?: number | null | undefined;
  period?: string;
  today?: boolean;
  healthState?: HealthStatusTodaySummary["state"] | undefined;
  days?: IncidentTrends["days"] | null | undefined;
  sparklinePeriod?: "week" | "month";
  onClick?: (() => void) | undefined;
}): JSX.Element {
  const healthIndicator =
    healthState === "operational" ? "bg-success" : healthState === "down" ? "bg-warning" : null;
  const focus =
    "block min-w-0 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const card = (
    <Card className="h-full gap-2 py-3 transition-colors hover:bg-muted/30 sm:gap-3 sm:py-4">
      <CardHeader className="flex flex-row items-start justify-between gap-1 px-3 sm:px-4">
        <CardDescription className="text-xs sm:text-sm">{title}</CardDescription>
        <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </CardHeader>
      <CardContent className="grid flex-1 grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_minmax(1.25rem,1fr)] gap-y-1 px-3 sm:grid-rows-[auto_minmax(1.5rem,1fr)] sm:gap-y-2 sm:px-4">
        <CardTitle className="col-start-1 row-start-1 text-xl tabular-nums sm:col-span-2 sm:text-2xl">
          {value !== undefined ? (
            value.toLocaleString()
          ) : (
            <>
              <Skeleton className="h-7 w-14 sm:h-8 sm:w-16" />
              <span className="sr-only">Loading {title.toLowerCase()}</span>
            </>
          )}
        </CardTitle>
        <div className="col-span-2 col-start-1 row-start-2 flex min-h-5 items-end self-end sm:col-span-1 sm:min-h-6">
          {delta == null ? (
            description !== undefined ? (
              <p className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground">
                {healthIndicator && (
                  <span
                    aria-hidden="true"
                    className={`size-2 shrink-0 rounded-full ${healthIndicator}`}
                  />
                )}
                {description}
              </p>
            ) : (
              <Skeleton className="h-3.5 w-28" />
            )
          ) : (
            <Delta amount={delta} period={period} today={today} />
          )}
        </div>
        {days && (
          <IncidentSparkline
            days={days}
            period={sparklinePeriod}
            className="col-start-2 row-start-1 ml-2 self-center sm:row-start-2 sm:self-end"
          />
        )}
      </CardContent>
    </Card>
  );
  if (to)
    return (
      <Link to={to} className={focus}>
        {card}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" className={focus} onClick={onClick}>
        {card}
      </button>
    );
  return card;
}
