import {
  CheckCircle2Icon,
  ExternalLinkIcon,
  HeartPulseIcon,
  ShieldAlertIcon,
  SirenIcon,
  SparklesIcon
} from "lucide-react";
import type { ReactNode } from "react";
import type { ReportContentView as ReportContent } from "../../../../../packages/smart-reports/src/report-content.js";
import { buildApiUrl } from "../../lib/api-client.js";
import {
  buildReportCitationIndex,
  buildReportKpis,
  formatReportValue,
  groupProjectReportMetrics,
  reportAnalysisExplanation,
  reportCadenceLabel,
  reportEvidenceSections,
  reportEvidenceTypeLabel,
  reportFactualHighlights,
  reportHasCoverageAttention,
  reportHighlightKindLabel,
  reportHighlightKindTone,
  reportMetricDeltaPresentation,
  reportMetricLabels,
  reportNumber,
  reportPeriodLabel,
  reportSeverityLabel,
  reportSeverityTone,
  reportStatusLabel,
  reportStatusTone,
  reportTimeLabel
} from "../../../../../packages/smart-reports/src/report-presentation.js";
import { Badge } from "../ui/badge.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card.js";
import { CollapsibleCard } from "../ui/collapsible-card.js";
import { Notice } from "../ui/notice.js";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table.js";
import { MetadataSeparator } from "./metadata-separator.js";
import { ReportEvidenceList, ReportReferences } from "./report-evidence-list.js";
import {
  ReportCoverageBadges,
  ReportDeltaBadge,
  ReportKpiStrip,
  ReportPriorityCard,
  ReportToneBadge,
  type ReportKpiCardItem
} from "./report-visual-primitives.js";
import { TitleBadgeRow } from "./title-badge-row.js";

const KPI_ICONS = {
  new_incidents: SirenIcon,
  resolved_work: CheckCircle2Icon,
  open_urgent: ShieldAlertIcon,
  health_checks: HeartPulseIcon,
  security_findings: ShieldAlertIcon,
  projects_covered: SparklesIcon
} as const;

export function ReportContentView({
  view,
  actions
}: {
  view: ReportContent;
  actions?: ReactNode;
}): JSX.Element {
  const doc = view.document;
  const facts = doc.report.facts;
  const available = new Set(view.available_source_refs);
  const citations = buildReportCitationIndex(doc);
  const kpis = buildReportKpis(doc);
  const { focus, happened, solved, coming } = reportEvidenceSections(doc);
  const factualHighlights = reportFactualHighlights(doc);
  const hasCoverageAttention = reportHasCoverageAttention(doc);
  const projectNames = new Map(facts.projects.map((p) => [p.ref, p.name] as const));

  const kpiCards: ReportKpiCardItem[] = kpis.map((kpi) => ({
    id: kpi.id,
    label: kpi.label,
    value: kpi.value,
    detail: kpi.detail,
    tone: kpi.tone,
    icon: KPI_ICONS[kpi.id],
    delta: kpi.delta,
    badge: kpi.partial
      ? { label: "Partial", tone: "warning" }
      : kpi.snapshot
        ? { label: "Snapshot", tone: "neutral" }
        : undefined
  }));

  const statusBadge =
    doc.narrative !== null ? (
      <>
        <Badge variant="success">Ready</Badge>
        <Badge variant="secondary">AI summary</Badge>
      </>
    ) : doc.analysis.status === "not_requested" ? (
      <>
        <Badge variant="success">Ready</Badge>
        <Badge variant="outline">Factual report</Badge>
      </>
    ) : (
      <Badge variant="warning">Facts only</Badge>
    );

  let priorityRank = 0;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {/* Band 1: Header card */}
      <Card className="border-t-2 border-t-foreground">
        <CardHeader className="flex flex-col gap-3">
          <TitleBadgeRow
            title={<h2 className="text-2xl font-semibold tracking-tight">{doc.name}</h2>}
            badges={statusBadge}
            actions={actions}
          />
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{reportPeriodLabel(facts.period)}</span>
            <MetadataSeparator />
            <span>Compared with {reportPeriodLabel(facts.previous_period)}</span>
            <MetadataSeparator />
            <span>Cutoff {reportTimeLabel(facts.cutoff_at)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline">{reportCadenceLabel(facts.period.kind)}</Badge>
            <Badge variant="outline">
              {facts.projects.length} {facts.projects.length === 1 ? "project" : "projects"}
            </Badge>
            <Badge variant="outline">
              {facts.privacy_mode === "full" ? "Full evidence" : "Restricted evidence"}
            </Badge>
          </div>
        </CardHeader>
      </Card>

      {/* Band 2: 4-tile KPI Strip */}
      <ReportKpiStrip items={kpiCards} ariaLabel="Report summary metrics" />

      {/* Band 3: Executive Overview */}
      <Card role="region" aria-label="Overview">
        <CardHeader>
          <CardTitle>Overview</CardTitle>
          <CardDescription>
            {doc.narrative
              ? "Evidence-grounded summary for this completed period."
              : doc.analysis.status === "not_requested"
                ? "Deterministic summary built directly from recorded project facts."
                : "Recorded project facts remain available below."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {doc.narrative ? (
            <div className="rounded-lg border border-l-[3px] border-l-foreground bg-muted/30 p-4 text-sm leading-relaxed text-foreground">
              <p className="break-words">
                {doc.narrative.overview.text}{" "}
                <ReportReferences
                  values={doc.narrative.overview.evidence_refs}
                  citations={citations}
                />
              </p>
            </div>
          ) : (
            <Notice
              tone={doc.analysis.status === "unavailable" ? "warning" : "info"}
              title={
                doc.analysis.status === "not_requested"
                  ? "Factual report"
                  : "AI analysis unavailable"
              }
            >
              {reportAnalysisExplanation(doc.analysis.reason, doc.analysis.status)}
            </Notice>
          )}
          {factualHighlights.length > 0 ? (
            <ul className="flex flex-col divide-y rounded-lg border bg-muted/15 px-4">
              {factualHighlights.map((item, index) => (
                <li
                  key={index}
                  className="py-3 text-sm leading-relaxed text-foreground first:pt-3 last:pb-3"
                >
                  <span className="break-words">{item.text}</span>{" "}
                  <ReportReferences values={item.evidence_refs} citations={citations} />
                </li>
              ))}
            </ul>
          ) : null}
        </CardContent>
      </Card>

      {/* Band 4: Focus for the coming period */}
      <Card>
        <CardHeader>
          <CardTitle>Focus for the coming {coming}</CardTitle>
          <CardDescription>
            Highest-priority items and recommended next steps from this period.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {doc.narrative?.priorities.map((item, index) => {
            priorityRank++;
            return (
              <ReportPriorityCard
                key={`ai-${index}`}
                rank={priorityRank}
                tone="info"
                badges={<Badge variant="secondary">Recommended action</Badge>}
                title={<h3 className="text-base font-semibold text-foreground">{item.title}</h3>}
                action={item.action}
                rationale={item.rationale}
                footer={<ReportReferences values={item.evidence_refs} citations={citations} />}
              />
            );
          })}

          {focus.length > 0 ? (
            <>
              {doc.narrative?.priorities.length ? (
                <p className="pt-2 text-xs font-semibold tracking-wide uppercase text-muted-foreground">
                  Open critical &amp; high items
                </p>
              ) : doc.analysis.status === "not_requested" ? (
                <p className="text-sm text-muted-foreground">
                  Review outstanding work in severity order, verify the linked evidence, and confirm
                  no recurrence after a bounded change.
                </p>
              ) : null}
              {focus.map((item) => {
                priorityRank++;
                const sevTone = reportSeverityTone(item.severity);
                return (
                  <ReportPriorityCard
                    key={item.ref}
                    rank={priorityRank}
                    tone={sevTone}
                    badges={
                      <>
                        <ReportToneBadge tone={sevTone}>
                          {reportSeverityLabel(item.severity)}
                        </ReportToneBadge>
                        <ReportToneBadge tone={reportStatusTone(item.status)}>
                          {reportStatusLabel(item.status)}
                        </ReportToneBadge>
                        <Badge variant="outline" className="font-normal">
                          {projectNames.get(item.project_ref) ?? item.project_ref}
                        </Badge>
                      </>
                    }
                    title={
                      <h4 className="text-sm font-semibold">
                        <a
                          className="underline underline-offset-4 hover:opacity-80"
                          href={`#ref-${item.ref}`}
                        >
                          {item.title}
                        </a>
                      </h4>
                    }
                    footer={<ReportReferences values={[item.ref]} citations={citations} />}
                  />
                );
              })}
            </>
          ) : null}

          {priorityRank === 0 ? (
            <p className="text-sm text-muted-foreground">
              No selected{" "}
              {doc.analysis.status === "not_requested" ? "outstanding" : "high or critical"} work is
              recorded for this period.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* Band 5: What happened + Resolutions and recoveries (2-column on desktop) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>What happened</CardTitle>
            <CardDescription>Notable events, regressions, and trends.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {doc.narrative?.highlights.length ? (
              <ul className="flex flex-col divide-y">
                {doc.narrative.highlights.map((item, index) => (
                  <li
                    key={index}
                    className="flex min-w-0 flex-col gap-1.5 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ReportToneBadge tone={reportHighlightKindTone(item.kind)}>
                        {reportHighlightKindLabel(item.kind)}
                      </ReportToneBadge>
                    </div>
                    <p className="break-words text-sm leading-relaxed">
                      {item.text}{" "}
                      <ReportReferences values={item.evidence_refs} citations={citations} />
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <ReportEvidenceList
                items={happened}
                projects={facts.projects}
                citations={citations}
                emptyMessage="No new, regressed, or reopened items recorded in this period."
              />
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Resolutions and recoveries</CardTitle>
            <CardDescription>
              Recorded workflow resolutions and observed check recoveries.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ReportEvidenceList
              items={solved}
              projects={facts.projects}
              citations={citations}
              emptyMessage="No recorded resolutions or observed recoveries in this period."
            />
          </CardContent>
        </Card>
      </div>

      {/* Band 6: Project scorecards & period comparison */}
      <section className="flex min-w-0 flex-col gap-4" aria-label="Period comparison">
        <div>
          <h3 className="text-lg font-semibold">Project scorecards &amp; period comparison</h3>
          <p className="text-sm text-muted-foreground">
            Metrics grouped by category with previous-period deltas and comparable daily rates.
          </p>
        </div>
        {facts.projects.map((project, projectIndex) => {
          const projectMetrics = facts.metrics.filter(
            (metric) => metric.project_ref === project.ref
          );
          const groups = groupProjectReportMetrics(projectMetrics);
          const tableContent = (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <ReportCoverageBadges coverage={project.coverage} />
                <span className="font-mono text-xs text-muted-foreground">{project.ref}</span>
              </div>
              {project.notes.length > 0 ? (
                <div className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  {project.notes.map((note, idx) => (
                    <p key={idx}>{note}</p>
                  ))}
                </div>
              ) : null}
              <Table className="min-w-160">
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col" className="w-5/12">
                      Metric
                    </TableHead>
                    <TableHead scope="col" className="text-right">
                      Report period
                    </TableHead>
                    <TableHead scope="col" className="text-right">
                      Previous
                    </TableHead>
                    <TableHead scope="col" className="text-right">
                      Change
                    </TableHead>
                    <TableHead scope="col" className="text-right">
                      Daily rate
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {groups.length > 0 ? (
                    groups.flatMap((group) => [
                      <TableRow
                        key={`${project.ref}-${group.id}`}
                        className="bg-muted/40 hover:bg-muted/40"
                      >
                        <TableCell
                          colSpan={5}
                          className="py-1.5 text-xs font-semibold tracking-wide uppercase text-muted-foreground"
                        >
                          {group.label}
                        </TableCell>
                      </TableRow>,
                      ...group.metrics.map((metric) => {
                        const delta = reportMetricDeltaPresentation(metric);
                        return (
                          <TableRow key={metric.ref} id={`ref-${metric.ref}`}>
                            <TableCell className="whitespace-normal">
                              <div className="font-medium text-foreground">
                                {reportMetricLabels[metric.key]}
                              </div>
                              {metric.notes.length > 0 ? (
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  {metric.notes.join(" ")}
                                </p>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-right font-semibold tabular-nums">
                              {formatReportValue(metric.current, metric.current_complete)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-muted-foreground">
                              {formatReportValue(metric.previous, metric.previous_complete)}
                            </TableCell>
                            <TableCell className="text-right">
                              <ReportDeltaBadge
                                label={delta.label}
                                direction={delta.direction}
                                tone={delta.tone}
                              />
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums text-muted-foreground">
                              {delta.dailyLabel}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    ])
                  ) : (
                    <TableRow>
                      <TableCell colSpan={5} className="text-sm text-muted-foreground">
                        No metric observations recorded for this project.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          );

          if (facts.projects.length > 3) {
            return (
              <div key={project.ref} id={`ref-${project.coverage_ref}`}>
                <CollapsibleCard
                  title={project.name}
                  description={`${projectMetrics.length} metrics · Lifecycle ${project.coverage.lifecycle}`}
                  defaultOpen={projectIndex < 2}
                >
                  {tableContent}
                </CollapsibleCard>
              </div>
            );
          }

          return (
            <Card key={project.ref} id={`ref-${project.coverage_ref}`}>
              <CardHeader>
                <CardTitle>{project.name}</CardTitle>
              </CardHeader>
              <CardContent>{tableContent}</CardContent>
            </Card>
          );
        })}
      </section>

      {/* Band 7: Application security (when present) */}
      {doc.report.security ? (
        <Card>
          <CardHeader>
            <CardTitle>Application security</CardTitle>
            <CardDescription>
              Security finding trends and active findings recorded during this period.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Table className="min-w-140">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Project</TableHead>
                  <TableHead scope="col" className="text-right">
                    New
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Recurring episodes
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Resolved
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Open (high / critical)
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {doc.report.security.projects.map((project) => (
                  <TableRow key={project.project_ref}>
                    <TableCell className="font-medium">
                      {projectNames.get(project.project_ref) ?? project.project_ref}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {reportNumber.format(project.new_findings.current)}{" "}
                      <span className="text-xs text-muted-foreground">
                        (prev {reportNumber.format(project.new_findings.previous)})
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {reportNumber.format(project.recurring_episodes.current)}{" "}
                      <span className="text-xs text-muted-foreground">
                        (prev {reportNumber.format(project.recurring_episodes.previous)})
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {reportNumber.format(project.resolved_findings.current)}{" "}
                      <span className="text-xs text-muted-foreground">
                        (prev {reportNumber.format(project.resolved_findings.previous)})
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <span>{reportNumber.format(project.open_total)}</span>{" "}
                      {project.open_high_or_critical > 0 ? (
                        <Badge variant="destructive">
                          {project.open_high_or_critical} high/crit
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">(0 high/crit)</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {doc.report.security.findings.length > 0 ? (
              <div className="flex flex-col gap-3">
                {doc.report.security.findings.map((finding) => (
                  <article
                    key={finding.ref}
                    id={`ref-${finding.ref}`}
                    className="flex flex-col gap-2 rounded-lg border p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ReportToneBadge tone={reportSeverityTone(finding.severity)}>
                          {reportSeverityLabel(finding.severity)}
                        </ReportToneBadge>
                        <ReportToneBadge tone={finding.status === "open" ? "warning" : "positive"}>
                          {finding.status}
                        </ReportToneBadge>
                        <span className="text-xs text-muted-foreground">
                          {projectNames.get(finding.project_ref) ?? finding.project_ref}
                          {finding.service && finding.environment ? (
                            <>
                              <MetadataSeparator />
                              {finding.service} ({finding.environment})
                            </>
                          ) : null}
                        </span>
                      </div>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {finding.episode_count}{" "}
                        {finding.episode_count === 1 ? "episode" : "episodes"}
                      </span>
                    </div>
                    <h4 className="break-words text-sm font-semibold">{finding.title}</h4>
                    <div>
                      {available.has(finding.ref) ? (
                        <a
                          className="inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4 hover:opacity-80"
                          href={buildApiUrl(
                            `/v1/organizations/${doc.report.organization_id}/reports/${doc.run_id}/sources/${finding.ref}`
                          )}
                        >
                          Open finding
                          <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
                        </a>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Source evidence unavailable
                        </span>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* Band 8: Selected evidence */}
      <Card>
        <CardHeader>
          <CardTitle>Selected evidence</CardTitle>
          <CardDescription>Supporting items referenced throughout this report.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {facts.evidence.length > 0 ? (
            facts.evidence.map((item) => {
              const citation = citations.byRef.get(item.ref);
              return (
                <article
                  key={item.ref}
                  id={`ref-${item.ref}`}
                  className="flex min-w-0 flex-col gap-2 rounded-lg border p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {citation ? (
                        <Badge variant="outline" className="tabular-nums">
                          [{citation.number}]
                        </Badge>
                      ) : null}
                      <ReportToneBadge tone={reportSeverityTone(item.severity)}>
                        {reportSeverityLabel(item.severity)}
                      </ReportToneBadge>
                      <ReportToneBadge tone={reportStatusTone(item.status)}>
                        {reportStatusLabel(item.status)}
                      </ReportToneBadge>
                      <Badge variant="outline" className="font-normal">
                        {reportEvidenceTypeLabel(item.type)}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {projectNames.get(item.project_ref) ?? item.project_ref}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-muted-foreground">{item.ref}</span>
                  </div>

                  <h4 className="min-w-0 break-words text-sm font-semibold">{item.title}</h4>

                  {item.context !== null ? (
                    <details className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
                      <summary className="cursor-pointer font-medium text-foreground">
                        Source context
                      </summary>
                      <p className="mt-2 break-words text-muted-foreground">{item.context}</p>
                    </details>
                  ) : null}

                  <div>
                    {available.has(item.ref) ? (
                      <a
                        className="inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4 hover:opacity-80"
                        href={buildApiUrl(
                          `/v1/organizations/${doc.report.organization_id}/reports/${doc.run_id}/sources/${item.ref}`
                        )}
                      >
                        Open source evidence
                        <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
                      </a>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Source evidence unavailable
                      </span>
                    )}
                  </div>
                </article>
              );
            })
          ) : (
            <p className="text-sm text-muted-foreground">
              No source details were selected for this report.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Band 9: Quiet collapsible coverage & methodology footer */}
      <CollapsibleCard
        title="Data coverage & methodology"
        description={
          hasCoverageAttention
            ? "Includes coverage notes or limitations to keep in mind when interpreting these metrics."
            : "Period comparison rules, resolution semantics, and report retention details."
        }
        defaultOpen={hasCoverageAttention}
        contentClassName="flex flex-col gap-3 text-sm text-muted-foreground"
      >
        <ul className="list-disc space-y-1.5 pl-5">
          {facts.selection_notes.map((note, index) => (
            <li key={`note-${index}`}>{note}</li>
          ))}
          {doc.narrative?.limitations.map((item, index) => (
            <li key={`lim-${index}`}>
              {item.text} <ReportReferences values={item.evidence_refs} citations={citations} />
            </li>
          ))}
          <li>
            Period totals can have unequal lengths. Compare daily rates where available; open-issue
            counts are period-end snapshots. Partial observations are not complete totals, and
            missing data is unknown.
          </li>
          <li>
            Recorded resolution is a saved workflow action; observed recovery is a successful
            monitored response. Neither establishes causation.
          </li>
        </ul>
        <p className="border-t pt-3 text-xs">
          Expires {reportTimeLabel(doc.report.expires_at)}
          <MetadataSeparator />
          Schema v{doc.version}, template {doc.template_version}
        </p>
      </CollapsibleCard>
    </div>
  );
}
