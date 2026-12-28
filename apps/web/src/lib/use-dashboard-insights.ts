import { useEffect, useState } from "react";
import { getTierCapabilities } from "../../../../packages/shared-types/src/index.js";
import {
  IncidentTrendsSchema,
  type IncidentTrends
} from "../../../../packages/shared-types/src/incident-trends.js";
import { invalidateDashboardReads, peekDashboardJson, readDashboardJson } from "./api-client.js";
import type { SessionRecord } from "./api.js";

export type DashboardActions = {
  improvements?: number;
  report?: { path: string; label: string; title?: string };
};

interface DashboardReportsResponse {
  next_cursor: string | null;
  runs: {
    id: string;
    status: string;
    published_at: string | null;
    expires_at: string | null;
  }[];
}

const NEW_REPORT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const DASHBOARD_IMPROVEMENTS_PATH = "/v1/improvements?limit=1&status=open&include_total_count=true";

// The read cache survives route changes, including navigation across midnight.
let cachedDay: string | undefined;

function parseIncidentTrends(raw: unknown): IncidentTrends | null {
  const result = IncidentTrendsSchema.safeParse(raw);
  return result.success ? result.data : null;
}

function deriveDashboardReportAction(
  org: string,
  response: DashboardReportsResponse
): DashboardActions["report"] {
  const now = Date.now();
  const published = response.runs
    .filter(
      (run) =>
        (run.status === "ready" || run.status === "factual_only") &&
        Date.parse(run.expires_at ?? "") > now
    )
    .map((run) => ({ id: run.id, publishedAt: Date.parse(run.published_at ?? "") }))
    .filter((run) => run.publishedAt <= now)
    .sort((a, b) => b.publishedAt - a.publishedAt);
  const latest = published[0];
  const newCount = published.filter((run) => run.publishedAt >= now - NEW_REPORT_WINDOW_MS).length;
  const more = Boolean(response.next_cursor);

  if (latest && newCount > 0) {
    return {
      path: more || newCount > 1 ? "/reports" : `/reports/${org}/${latest.id}`,
      label: `${newCount.toLocaleString()} new ${newCount === 1 ? "report" : "reports"}`,
      title: "Published in the last 7 days"
    };
  }
  if (more) {
    return { path: "/reports", label: "Open reports" };
  }
  return latest ? { path: `/reports/${org}/${latest.id}`, label: "Open last report" } : undefined;
}

export function useDashboardInsights(
  session: SessionRecord | null,
  ready: boolean,
  revision: number,
  localDay: string
): {
  trends: IncidentTrends | null;
  actions: DashboardActions;
  isLoading: boolean;
  trendsLoading: boolean;
  actionsLoading: boolean;
} {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const org = session?.organization_id;
  const improvements = getTierCapabilities(
    session?.organization_plan ?? "free"
  ).cloud_improvement_bundles;
  const path = "/v1/incidents/trends?" + new URLSearchParams({ timezone: zone }).toString();
  const reportsPath = org ? `/v1/organizations/${encodeURIComponent(org)}/reports?limit=5` : null;
  const dayMatchesCache = cachedDay === undefined || cachedDay === localDay;

  const initialTrendsRaw = ready && org && dayMatchesCache ? peekDashboardJson(path) : undefined;
  const initialImprovementsRaw =
    ready && org && improvements
      ? peekDashboardJson<{ total_count?: number }>(DASHBOARD_IMPROVEMENTS_PATH)
      : undefined;
  const initialReportsRaw =
    ready && org && reportsPath
      ? peekDashboardJson<DashboardReportsResponse>(reportsPath)
      : undefined;

  const [trends, setTrends] = useState<IncidentTrends | null>(() =>
    initialTrendsRaw !== undefined ? parseIncidentTrends(initialTrendsRaw) : null
  );
  const [trendsSettled, setTrendsSettled] = useState(() => initialTrendsRaw !== undefined);
  const [reviewCount, setReviewCount] = useState(() => initialImprovementsRaw?.total_count ?? 0);
  const [improvementsSettled, setImprovementsSettled] = useState(
    () => !improvements || initialImprovementsRaw !== undefined
  );
  const [report, setReport] = useState<DashboardActions["report"]>(() =>
    org && initialReportsRaw !== undefined
      ? deriveDashboardReportAction(org, initialReportsRaw)
      : undefined
  );
  const [reportsSettled, setReportsSettled] = useState(() => initialReportsRaw !== undefined);

  useEffect(() => {
    if (cachedDay !== localDay) {
      invalidateDashboardReads(path);
      setTrends(null);
      setTrendsSettled(false);
      cachedDay = localDay;
    }
  }, [localDay, path]);

  useEffect(() => {
    if (!ready || !org || !reportsPath) return;
    let current = true;

    const cachedTrends = cachedDay === localDay ? peekDashboardJson(path) : undefined;
    if (cachedTrends !== undefined) {
      setTrends(parseIncidentTrends(cachedTrends));
      setTrendsSettled(true);
    }

    const cachedImprovements = improvements
      ? peekDashboardJson<{ total_count?: number }>(DASHBOARD_IMPROVEMENTS_PATH)
      : undefined;
    if (!improvements) {
      setReviewCount(0);
      setImprovementsSettled(true);
    } else if (cachedImprovements !== undefined) {
      setReviewCount(cachedImprovements.total_count ?? 0);
      setImprovementsSettled(true);
    }

    const cachedReports = peekDashboardJson<DashboardReportsResponse>(reportsPath);
    if (cachedReports !== undefined) {
      setReport(deriveDashboardReportAction(org, cachedReports));
      setReportsSettled(true);
    }

    void readDashboardJson(path, "live")
      .then((raw) => {
        if (!current) return;
        setTrends(parseIncidentTrends(raw));
        setTrendsSettled(true);
      })
      .catch(() => {
        if (!current) return;
        setTrends(null);
        setTrendsSettled(true);
      });

    if (improvements) {
      void readDashboardJson<{ total_count?: number }>(DASHBOARD_IMPROVEMENTS_PATH, "live")
        .then((data) => {
          if (!current) return;
          setReviewCount(data.total_count ?? 0);
          setImprovementsSettled(true);
        })
        .catch(() => {
          if (!current) return;
          setReviewCount(0);
          setImprovementsSettled(true);
        });
    }

    // The shortcut counts readable reports from one page of history.
    void readDashboardJson<DashboardReportsResponse>(reportsPath, "live")
      .then((response) => {
        if (!current) return;
        setReport(deriveDashboardReportAction(org, response));
        setReportsSettled(true);
      })
      .catch(() => {
        if (!current) return;
        setReport(undefined);
        setReportsSettled(true);
      });

    return () => {
      current = false;
    };
  }, [org, improvements, path, reportsPath, localDay, ready, revision]);

  const actions = { improvements: improvements ? reviewCount : 0, ...(report ? { report } : {}) };
  if (!ready || !org) {
    return {
      trends: null,
      actions: {},
      isLoading: false,
      trendsLoading: false,
      actionsLoading: false
    };
  }
  const trendsLoading = !trendsSettled;
  const actionsLoading = !improvementsSettled || !reportsSettled;
  return {
    trends,
    actions,
    isLoading: trendsLoading || actionsLoading,
    trendsLoading,
    actionsLoading
  };
}
