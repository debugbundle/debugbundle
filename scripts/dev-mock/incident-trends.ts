import type { IncidentTrends } from "../../packages/shared-types/src/incident-trends.js";
import type { MockRecord } from "./fixtures.js";

// Historical observations in the synthetic workspace. Current counts always
// come from the editable fixtures so resolving an incident changes the delta.
const stressHistory = [12, 16, 10, 18, 13, 20];
const baselines = {
  week: { active: 27, regressed: 0, attention: 18 },
  month: { active: 15, regressed: 2, attention: 11 }
};

export function mockIncidentTrends(
  incidents: MockRecord[],
  timezone: string,
  now: Date,
  scenario: "storefront" | "stress" = "storefront"
): IncidentTrends {
  const singleProject = new Set(incidents.map((row) => row["project_id"])).size === 1;
  const historicalDaily =
    scenario === "stress"
      ? stressHistory
      : singleProject
        ? [2, 4, 3, 7, 2, 5]
        : [4, 7, 5, 11, 6, 9];
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  const localDate = (date: Date): string => {
    const parts = format.formatToParts(date);
    return ["year", "month", "day"].map((k) => parts.find((p) => p.type === k)!.value).join("-");
  };
  const day = localDate(now);
  const byProject = new Map<string, number>();
  let active = 0,
    regressed = 0;
  for (const incident of incidents) {
    if (incident["status"] === "open" || incident["status"] === "regressed") active++;
    if (incident["status"] === "regressed") regressed++;
    if (
      [incident["first_seen_at"], incident["regressed_at"]].some(
        (time) => typeof time === "string" && localDate(new Date(time)) === day
      )
    ) {
      const id = String(incident["project_id"]);
      byProject.set(id, (byProject.get(id) ?? 0) + 1);
    }
  }
  const today = [...byProject.values()].reduce((a, b) => a + b, 0);
  function comparison(b: typeof baselines.week) {
    return {
      active_delta: active - b.active,
      regressed_delta: regressed - b.regressed,
      attention: b.attention
    };
  }
  const todayUtc = new Date(day + "T00:00:00Z");
  const monthStart = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth() - 1, 1));
  const previousMonthLength = new Date(
    Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), 0)
  ).getUTCDate();
  monthStart.setUTCDate(Math.min(todayUtc.getUTCDate(), previousMonthLength));
  const monthHistory = Array.from(
    { length: (todayUtc.getTime() - monthStart.getTime()) / 86400000 - historicalDaily.length },
    (_, i) => [11, 7, 18, 20, 16, 19, 21, 12][i % 8]!
  );
  const chartDays = (counts: number[]): IncidentTrends["days"] =>
    counts.map((count, i) => ({
      count,
      day: new Date(todayUtc.getTime() + (i + 1 - counts.length) * 86400000)
        .toISOString()
        .slice(0, 10)
    }));
  return {
    today,
    active,
    regressed,
    projects: [...byProject]
      .map(([project_id, count]) => ({ project_id, count }))
      .sort((a, b) => b.count - a.count),
    days: chartDays([...historicalDaily, today]),
    month_days: chartDays([...monthHistory, ...historicalDaily, today]),
    week: comparison(
      scenario === "stress"
        ? baselines.week
        : singleProject
          ? { active: 5, regressed: 1, attention: 6 }
          : { active: 9, regressed: 2, attention: 10 }
    ),
    month: comparison(
      scenario === "stress" ? baselines.month : { active: 12, regressed: 3, attention: 13 }
    ),
    month_allowed: true
  };
}
