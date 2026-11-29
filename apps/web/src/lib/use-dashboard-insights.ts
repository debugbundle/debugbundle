import { useEffect, useState } from "react";
import { getTierCapabilities } from "../../../../packages/shared-types/src/index.js";
import {
  IncidentTrendsSchema,
  type IncidentTrends
} from "../../../../packages/shared-types/src/incident-trends.js";
import { readDashboardJson, invalidateDashboardReads } from "./api-client.js";
import type { SessionRecord } from "./api.js";

export type DashboardActions = {
  improvements?: number;
  report?: { path: string; label: string; title?: string };
};

const NEW_REPORT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

// The read cache survives route changes, including navigation across midnight.
let cachedDay: string | undefined;

export function useDashboardInsights(
  session: SessionRecord | null,
  ready: boolean,
  revision: number,
  localDay: string
): {
  trends: IncidentTrends | null;
  actions: DashboardActions;
} {
  const [trends, setTrends] = useState<IncidentTrends | null>(null);
  const [reviewCount, setReviewCount] = useState(0);
  const [report, setReport] = useState<DashboardActions["report"]>();

  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const org = session?.organization_id;
  const improvements = getTierCapabilities(
    session?.organization_plan ?? "free"
  ).cloud_improvement_bundles;
  const path = "/v1/incidents/trends?" + new URLSearchParams({ timezone: zone }).toString();
  useEffect(() => {
    if (cachedDay !== localDay) {
      invalidateDashboardReads(path);
      setTrends(null);
      cachedDay = localDay;
    }
  }, [localDay, path]);
  useEffect(() => {
    if (!ready || !org) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void readDashboardJson(path, "live")
        .then((raw) => {
          const result = IncidentTrendsSchema.safeParse(raw);
          if (current) setTrends(result.success ? result.data : null);
        })
        .catch(() => {
          if (current) setTrends(null);
        });
      if (improvements)
        void readDashboardJson<{ total_count?: number }>(
          "/v1/improvements?limit=1&status=open&include_total_count=true",
          "live"
        )
          .then((data) => {
            if (current) setReviewCount(data.total_count ?? 0);
          })
          .catch(() => {
            if (current) setReviewCount(0);
          });
      // The shortcut counts readable reports from one page of history.
      void readDashboardJson<{
        next_cursor: string | null;
        runs: {
          id: string;
          status: string;
          published_at: string | null;
          expires_at: string | null;
        }[];
      }>(`/v1/organizations/${encodeURIComponent(org)}/reports?limit=5`, "live")
        .then(({ runs, next_cursor }) => {
          if (!current) return;

          const now = Date.now();
          const published = runs
            .filter(
              (run) =>
                (run.status === "ready" || run.status === "factual_only") &&
                Date.parse(run.expires_at ?? "") > now
            )
            .map((run) => ({ id: run.id, publishedAt: Date.parse(run.published_at ?? "") }))
            .filter((run) => run.publishedAt <= now)
            .sort((a, b) => b.publishedAt - a.publishedAt);
          const latest = published[0];
          const newCount = published.filter(
            (run) => run.publishedAt >= now - NEW_REPORT_WINDOW_MS
          ).length;
          const more = Boolean(next_cursor);

          if (latest && newCount > 0) {
            setReport({
              path: more || newCount > 1 ? "/reports" : `/reports/${org}/${latest.id}`,
              label: `${newCount.toLocaleString()} new ${newCount === 1 ? "report" : "reports"}`,
              title: "Published in the last 7 days"
            });
          } else if (more) {
            setReport({ path: "/reports", label: "Open reports" });
          } else {
            setReport(
              latest
                ? { path: `/reports/${org}/${latest.id}`, label: "Open last report" }
                : undefined
            );
          }
        })
        .catch(() => {
          if (current) setReport(undefined);
        });
    }, 0);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [org, improvements, path, localDay, ready, revision]);
  const actions = { improvements: improvements ? reviewCount : 0, ...(report ? { report } : {}) };
  return ready && org ? { trends, actions } : { trends: null, actions: {} };
}
