import type { ReportDocument } from "./report-document.js";
import type { ReportModelEvidence, ReportModelFacts, ReportModelMetric } from "./model-evidence.js";
import type { ReportPeriod } from "./report-period.js";
import { reportMetricLabels, reportNumber, formatReportValue } from "./report-presentation.js";

export type ReportCoverageState = ReportModelFacts["projects"][number]["coverage"]["lifecycle"];
export type ReportSemanticTone = "neutral" | "positive" | "warning" | "destructive" | "info";

export interface ReportKpiDelta {
  label: string;
  direction: "up" | "down" | "flat";
  tone: "positive" | "negative" | "neutral";
}

export interface ReportKpiItem {
  id:
    | "new_incidents"
    | "resolved_work"
    | "open_urgent"
    | "health_checks"
    | "security_findings"
    | "projects_covered";
  label: string;
  value: string;
  detail: string;
  tone: ReportSemanticTone;
  delta: ReportKpiDelta | null;
  partial: boolean;
  snapshot: boolean;
}

export interface ReportCitationEntry {
  number: number;
  ref: string;
  label: string;
  kind: "coverage" | "metric" | "evidence" | "security";
}

export interface ReportCitationIndex {
  entries: ReportCitationEntry[];
  byRef: Map<string, ReportCitationEntry>;
  labelFor: (ref: string) => string;
  markerFor: (ref: string) => string;
}

export type ReportMetricGroupId = "incidents" | "improvements" | "health" | "analytics";

export interface ReportMetricGroup {
  id: ReportMetricGroupId;
  label: string;
  metrics: ReportModelMetric[];
}

export interface ReportMetricDeltaPresentation {
  label: string;
  dailyLabel: string;
  direction: "up" | "down" | "flat" | "none";
  tone: "positive" | "negative" | "neutral";
}

const LOWER_IS_BETTER_KEYS = new Set<ReportModelMetric["key"]>([
  "new_incidents",
  "regressions",
  "open_high_incidents",
  "open_critical_incidents",
  "estimated_check_downtime_seconds"
]);

const HIGHER_IS_BETTER_KEYS = new Set<ReportModelMetric["key"]>([
  "distinct_resolved_incidents",
  "resolution_events",
  "resolved_improvements",
  "successful_checks"
]);

const METRIC_GROUP_DEFINITIONS: ReadonlyArray<{
  id: ReportMetricGroupId;
  label: string;
  keys: ReadonlyArray<ReportModelMetric["key"]>;
}> = [
  {
    id: "incidents",
    label: "Incidents & reliability",
    keys: [
      "new_incidents",
      "regressions",
      "distinct_resolved_incidents",
      "resolution_events",
      "open_critical_incidents",
      "open_high_incidents"
    ]
  },
  {
    id: "improvements",
    label: "Improvements",
    keys: ["new_improvements", "resolved_improvements"]
  },
  {
    id: "health",
    label: "Health checks",
    keys: ["successful_checks", "total_checks", "estimated_check_downtime_seconds"]
  },
  {
    id: "analytics",
    label: "Product analytics",
    keys: [
      "analytics_sessions",
      "analytics_page_views",
      "analytics_events",
      "daily_active_visitor_days"
    ]
  }
];

export function reportCadenceLabel(kind: ReportPeriod["kind"]): string {
  return kind === "daily" ? "Daily" : kind === "weekly" ? "Weekly" : "Monthly";
}

export function reportSeverityTone(severity: ReportModelEvidence["severity"]): ReportSemanticTone {
  switch (severity) {
    case "critical":
      return "destructive";
    case "high":
      return "warning";
    case "medium":
      return "info";
    case "low":
    case "unknown":
      return "neutral";
  }
}

export function reportSeverityLabel(severity: ReportModelEvidence["severity"]): string {
  switch (severity) {
    case "critical":
      return "Critical";
    case "high":
      return "High";
    case "medium":
      return "Medium";
    case "low":
      return "Low";
    case "unknown":
      return "Unknown";
  }
}

export function reportStatusLabel(status: ReportModelEvidence["status"]): string {
  switch (status) {
    case "open":
      return "Open";
    case "regressed":
      return "Regressed";
    case "resolved":
      return "Recorded resolution";
    case "observed_recovery":
      return "Observed recovery";
    case "snoozed":
      return "Snoozed";
    case "dismissed":
      return "Dismissed";
  }
}

export function reportStatusTone(status: ReportModelEvidence["status"]): ReportSemanticTone {
  switch (status) {
    case "regressed":
      return "destructive";
    case "open":
      return "warning";
    case "resolved":
    case "observed_recovery":
      return "positive";
    case "snoozed":
    case "dismissed":
      return "neutral";
  }
}

export function reportEvidenceTypeLabel(type: ReportModelEvidence["type"]): string {
  switch (type) {
    case "incident":
      return "Incident";
    case "improvement":
      return "Improvement";
    case "health":
      return "Health check";
  }
}

export function reportHighlightKindLabel(kind: string): string {
  switch (kind) {
    case "recorded_resolution":
    case "resolution":
      return "Recorded resolution";
    case "observed_recovery":
    case "recovery":
      return "Observed recovery";
    case "happened":
      return "Activity";
    case "outstanding":
      return "Needs attention";
    case "inference":
      return "Inference";
    default: {
      const clean = kind.replaceAll("_", " ").trim();
      return clean ? `${clean[0]!.toUpperCase()}${clean.slice(1)}` : "Highlight";
    }
  }
}

export function reportHighlightKindTone(kind: string): ReportSemanticTone {
  switch (kind) {
    case "recorded_resolution":
    case "resolution":
    case "observed_recovery":
    case "recovery":
      return "positive";
    case "outstanding":
      return "warning";
    case "happened":
    case "inference":
      return "info";
    default:
      return "neutral";
  }
}

export function reportCoverageLabel(state: ReportCoverageState): string {
  switch (state) {
    case "complete":
      return "Complete";
    case "partial":
      return "Partial";
    case "unavailable":
      return "Unavailable";
  }
}

export function reportCoverageTone(state: ReportCoverageState): ReportSemanticTone {
  switch (state) {
    case "complete":
      return "positive";
    case "partial":
      return "warning";
    case "unavailable":
      return "destructive";
  }
}

export function reportHasCoverageAttention(doc: ReportDocument): boolean {
  const hasProjectGap = doc.report.facts.projects.some((project) =>
    [project.coverage.lifecycle, project.coverage.availability, project.coverage.analytics].some(
      (state) => state === "partial" || state === "unavailable"
    )
  );
  return (
    hasProjectGap ||
    doc.analysis.status === "unavailable" ||
    doc.report.facts.selection_notes.length > 0 ||
    (doc.narrative?.limitations.length ?? 0) > 0
  );
}

/** Deterministic numbered citation table mapping internal ref IDs to readable labels. */
export function buildReportCitationIndex(doc: ReportDocument): ReportCitationIndex {
  const entries: ReportCitationEntry[] = [];
  const byRef = new Map<string, ReportCitationEntry>();
  const projectNames = new Map(
    doc.report.facts.projects.map((project) => [project.ref, project.name] as const)
  );

  const register = (
    ref: string,
    label: string,
    kind: ReportCitationEntry["kind"]
  ): ReportCitationEntry => {
    const existing = byRef.get(ref);
    if (existing) return existing;
    const entry: ReportCitationEntry = { number: entries.length + 1, ref, label, kind };
    entries.push(entry);
    byRef.set(ref, entry);
    return entry;
  };

  for (const project of doc.report.facts.projects) {
    register(project.coverage_ref, `${project.name} · Data coverage`, "coverage");
  }
  for (const metric of doc.report.facts.metrics) {
    const projectName = projectNames.get(metric.project_ref) ?? metric.project_ref;
    register(metric.ref, `${projectName} · ${reportMetricLabels[metric.key]}`, "metric");
  }
  for (const item of doc.report.facts.evidence) {
    const projectName = projectNames.get(item.project_ref) ?? item.project_ref;
    register(item.ref, `${projectName} · ${item.title}`, "evidence");
  }
  for (const finding of doc.report.security?.findings ?? []) {
    const projectName = projectNames.get(finding.project_ref) ?? finding.project_ref;
    register(finding.ref, `${projectName} · ${finding.title}`, "security");
  }

  return {
    entries,
    byRef,
    labelFor: (ref: string) => byRef.get(ref)?.label ?? ref,
    markerFor: (ref: string) => {
      const entry = byRef.get(ref);
      return entry ? `[${entry.number}]` : `[${ref}]`;
    }
  };
}

export function groupProjectReportMetrics(metrics: ReportModelMetric[]): ReportMetricGroup[] {
  const byKey = new Map(metrics.map((metric) => [metric.key, metric] as const));
  const groups: ReportMetricGroup[] = [];
  for (const def of METRIC_GROUP_DEFINITIONS) {
    const items = def.keys
      .map((key) => byKey.get(key))
      .filter((item): item is ReportModelMetric => item !== undefined);
    if (items.length > 0) groups.push({ id: def.id, label: def.label, metrics: items });
  }
  const knownKeys = new Set(METRIC_GROUP_DEFINITIONS.flatMap((def) => def.keys));
  const extra = metrics.filter((metric) => !knownKeys.has(metric.key));
  if (extra.length > 0) {
    groups.push({ id: "incidents", label: "Other metrics", metrics: extra });
  }
  return groups;
}

function deltaToneForKey(
  key: ReportModelMetric["key"],
  change: number
): "positive" | "negative" | "neutral" {
  if (change === 0) return "neutral";
  if (LOWER_IS_BETTER_KEYS.has(key)) return change < 0 ? "positive" : "negative";
  if (HIGHER_IS_BETTER_KEYS.has(key)) return change > 0 ? "positive" : "negative";
  return "neutral";
}

function formatSignedNumber(value: number): string {
  if (value === 0) return "0";
  return `${value > 0 ? "+" : "−"}${reportNumber.format(Math.abs(value))}`;
}

export function reportMetricDeltaPresentation(
  item: ReportModelMetric
): ReportMetricDeltaPresentation {
  const comparison = item.comparison;
  const dailyLabel =
    comparison?.metric_semantics === "snapshot"
      ? "Snapshot"
      : comparison?.comparison_available
        ? `${formatReportValue(comparison.current_per_day, true)} / ${formatReportValue(comparison.previous_per_day, true)}`
        : "—";

  if (!comparison?.comparison_available || comparison.absolute_change === null) {
    return {
      label: "Not comparable",
      dailyLabel,
      direction: "none",
      tone: "neutral"
    };
  }

  const change = comparison.absolute_change;
  if (change === 0) {
    return {
      label: "No change",
      dailyLabel,
      direction: "flat",
      tone: "neutral"
    };
  }

  const percent =
    comparison.percent_change === null
      ? ""
      : ` (${formatSignedNumber(comparison.percent_change)}%)`;
  return {
    label: `${formatSignedNumber(change)}${percent}`,
    dailyLabel,
    direction: change > 0 ? "up" : "down",
    tone: deltaToneForKey(item.key, change)
  };
}

function periodDurationMs(period: ReportPeriod): number {
  return Date.parse(period.ends_at) - Date.parse(period.starts_at);
}

function aggregateMetricSum(
  metrics: ReportModelMetric[],
  key: ReportModelMetric["key"],
  expectedProjectCount: number
): {
  items: ReportModelMetric[];
  total: number | null;
  previousTotal: number | null;
  partial: boolean;
  comparable: boolean;
} {
  const items = metrics.filter((metric) => metric.key === key);
  if (items.length === 0) {
    return { items, total: null, previousTotal: null, partial: true, comparable: false };
  }
  const nonNull = items.filter((item) => item.current !== null);
  const partial =
    items.length < expectedProjectCount ||
    items.some((item) => !item.current_complete || item.current === null);
  const total =
    nonNull.length === 0 ? null : nonNull.reduce((sum, item) => sum + (item.current ?? 0), 0);

  const comparable =
    !partial &&
    items.every(
      (item) =>
        item.comparison?.comparison_available === true &&
        item.previous !== null &&
        item.previous_complete
    );
  const previousTotal = comparable
    ? items.reduce((sum, item) => sum + (item.previous ?? 0), 0)
    : null;

  return { items, total, previousTotal, partial, comparable };
}

/** Truthful 4-tile executive KPI summary derived strictly from canonical facts.
 * Never invents account uptime percentages, treats missing observations as zero,
 * or claims comparable trends across partial or unequal periods. */
export function buildReportKpis(doc: ReportDocument): ReportKpiItem[] {
  const facts = doc.report.facts;
  const projectCount = facts.projects.length;
  const equalPeriods = periodDurationMs(facts.period) === periodDurationMs(facts.previous_period);

  // 1) New incidents
  const newIncidents = aggregateMetricSum(facts.metrics, "new_incidents", projectCount);
  let newDelta: ReportKpiDelta | null = null;
  if (
    equalPeriods &&
    newIncidents.comparable &&
    newIncidents.total !== null &&
    newIncidents.previousTotal !== null
  ) {
    const diff = newIncidents.total - newIncidents.previousTotal;
    const pct = newIncidents.previousTotal > 0 ? (diff / newIncidents.previousTotal) * 100 : null;
    newDelta = {
      label:
        diff === 0
          ? "No change vs prev"
          : `${formatSignedNumber(diff)}${pct === null ? "" : ` (${formatSignedNumber(pct)}%)`} vs prev`,
      direction: diff === 0 ? "flat" : diff > 0 ? "up" : "down",
      tone: diff === 0 ? "neutral" : diff < 0 ? "positive" : "negative"
    };
  }
  const newIncidentsKpi: ReportKpiItem = {
    id: "new_incidents",
    label: "New incidents",
    value: newIncidents.total === null ? "Unknown" : reportNumber.format(newIncidents.total),
    detail:
      newIncidents.total === null
        ? "No incident observations"
        : newIncidents.partial
          ? "Partial period coverage"
          : equalPeriods
            ? `Across ${projectCount} ${projectCount === 1 ? "project" : "projects"}`
            : "Compare daily rates below",
    tone:
      newDelta?.tone === "negative"
        ? "warning"
        : newIncidents.total === 0 && !newIncidents.partial
          ? "positive"
          : "neutral",
    delta: newDelta,
    partial: newIncidents.partial && newIncidents.total !== null,
    snapshot: false
  };

  // 2) Resolved work (prefer distinct resolved incidents; fall back to resolution events)
  const distinctResolved = aggregateMetricSum(
    facts.metrics,
    "distinct_resolved_incidents",
    projectCount
  );
  const usingResolutionEvents =
    distinctResolved.items.length === 0 &&
    facts.metrics.some((metric) => metric.key === "resolution_events");
  const resolved = usingResolutionEvents
    ? aggregateMetricSum(facts.metrics, "resolution_events", projectCount)
    : distinctResolved;
  const recoveryCount = facts.evidence.filter(
    (item) =>
      item.status === "observed_recovery" && item.period_events.includes("observed_recovery")
  ).length;
  const resolvedKpi: ReportKpiItem = {
    id: "resolved_work",
    label: usingResolutionEvents ? "Recorded resolutions" : "Resolved incidents",
    value: resolved.total === null ? "Unknown" : reportNumber.format(resolved.total),
    detail:
      resolved.total === null
        ? "No resolution metrics"
        : recoveryCount > 0
          ? `${usingResolutionEvents ? "Resolution events" : "Recorded resolutions"} · +${recoveryCount} observed ${recoveryCount === 1 ? "recovery" : "recoveries"}`
          : resolved.partial
            ? "Partial resolution coverage"
            : usingResolutionEvents
              ? "Recorded resolution events"
              : "Recorded resolutions",
    tone:
      resolved.total !== null && resolved.total > 0 && !resolved.partial ? "positive" : "neutral",
    delta: null,
    partial: resolved.partial && resolved.total !== null,
    snapshot: false
  };

  // 3) Open critical / high at period end
  const openCritical = aggregateMetricSum(facts.metrics, "open_critical_incidents", projectCount);
  const openHigh = aggregateMetricSum(facts.metrics, "open_high_incidents", projectCount);
  const openUrgentKnown = openCritical.total !== null || openHigh.total !== null;
  const critCount = openCritical.total ?? 0;
  const highCount = openHigh.total ?? 0;
  const urgentTotal = critCount + highCount;
  const openUrgentPartial = openCritical.partial || openHigh.partial;
  const openUrgentKpi: ReportKpiItem = {
    id: "open_urgent",
    label: "Open critical / high",
    value: openUrgentKnown ? reportNumber.format(urgentTotal) : "Unknown",
    detail: !openUrgentKnown
      ? "Period-end snapshot unavailable"
      : urgentTotal === 0
        ? openUrgentPartial
          ? "None recorded (partial snapshot)"
          : "None open at period end"
        : `${reportNumber.format(critCount)} critical · ${reportNumber.format(highCount)} high`,
    tone: !openUrgentKnown
      ? "neutral"
      : critCount > 0
        ? "destructive"
        : highCount > 0
          ? "warning"
          : openUrgentPartial
            ? "neutral"
            : "positive",
    delta: null,
    partial: openUrgentPartial && openUrgentKnown,
    snapshot: true
  };

  // 4) Health checks (if observed) else Open security findings (if present) else Projects covered
  const totalChecks = aggregateMetricSum(facts.metrics, "total_checks", projectCount);
  const successfulChecks = aggregateMetricSum(facts.metrics, "successful_checks", projectCount);
  const security = doc.report.security;

  let fourthKpi: ReportKpiItem;
  if (totalChecks.total !== null && totalChecks.total > 0 && successfulChecks.total !== null) {
    const failed = Math.max(0, totalChecks.total - successfulChecks.total);
    const failureRatio = totalChecks.total > 0 ? failed / totalChecks.total : 0;
    const checksPartial =
      totalChecks.items.some((item) => !item.current_complete) ||
      successfulChecks.items.some((item) => !item.current_complete);
    fourthKpi = {
      id: "health_checks",
      label: "Observed health checks",
      value: `${reportNumber.format(successfulChecks.total)} / ${reportNumber.format(totalChecks.total)}`,
      detail:
        failed > 0
          ? `${reportNumber.format(failed)} unsuccessful · check coverage only`
          : checksPartial
            ? "Partial check coverage · not uptime"
            : "All observed checks succeeded",
      tone:
        failureRatio >= 0.05
          ? "destructive"
          : failureRatio >= 0.01
            ? "warning"
            : failed > 0 || checksPartial
              ? "neutral"
              : "positive",
      delta: null,
      partial: checksPartial,
      snapshot: false
    };
  } else if (security) {
    const openTotal = security.projects.reduce((sum, item) => sum + item.open_total, 0);
    const openHighCrit = security.projects.reduce(
      (sum, item) => sum + item.open_high_or_critical,
      0
    );
    fourthKpi = {
      id: "security_findings",
      label: "Open security findings",
      value: reportNumber.format(openTotal),
      detail:
        openHighCrit > 0
          ? `${reportNumber.format(openHighCrit)} high or critical`
          : openTotal === 0
            ? "No open findings at period end"
            : "Low or medium severity",
      tone: openHighCrit > 0 ? "destructive" : openTotal > 0 ? "warning" : "positive",
      delta: null,
      partial: false,
      snapshot: true
    };
  } else {
    const fullLifecycle = facts.projects.filter(
      (project) => project.coverage.lifecycle === "complete"
    ).length;
    fourthKpi = {
      id: "projects_covered",
      label: "Projects included",
      value: reportNumber.format(projectCount),
      detail: `${fullLifecycle} of ${projectCount} complete lifecycle coverage`,
      tone: fullLifecycle === projectCount && projectCount > 0 ? "positive" : "neutral",
      delta: null,
      partial: fullLifecycle < projectCount,
      snapshot: false
    };
  }

  return [newIncidentsKpi, resolvedKpi, openUrgentKpi, fourthKpi];
}
