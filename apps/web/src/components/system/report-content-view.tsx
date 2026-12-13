import { MetadataSeparator } from "./metadata-separator.js";
import type { ReactNode } from "react";
import { TitleBadgeRow } from "./title-badge-row.js";
import { ReportEvidenceList, ReportReferences as References } from "./report-evidence-list.js";
import type { ReportContentView as Content } from "../../../../../packages/smart-reports/src/report-content.js";
import {
  formatReportValue,
  reportMetricComparison,
  reportMetricLabels,
  reportEvidenceSections,
  reportFactualHighlights,
  reportAnalysisExplanation,
  reportPeriodLabel,
  reportTimeLabel
} from "../../../../../packages/smart-reports/src/report-presentation.js";
import { buildApiUrl } from "../../lib/api-client.js";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../ui/card.js";
import {
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableBody,
  TableCell,
  TableCaption
} from "../ui/table.js";
import { Notice } from "../ui/notice.js";
import { Badge } from "../ui/badge.js";
/** React escapes all source/model prose. Links use server identities, never prose URLs. */
export function ReportContentView({
  view,
  actions
}: {
  view: Content;
  actions?: ReactNode;
}): JSX.Element {
  const doc = view.document,
    { facts } = doc.report,
    { narrative } = doc,
    { solved, focus, happened, coming } = reportEvidenceSections(doc),
    factual = reportFactualHighlights(doc);
  return (
    <article className="flex min-w-0 flex-col gap-6">
      <header className="flex flex-col gap-2">
        <TitleBadgeRow
          title={<h2 className="text-2xl font-semibold">{doc.name}</h2>}
          badges={
            <Badge variant={narrative ? "success" : "outline"}>
              {narrative || doc.analysis.status === "not_requested" ? "Ready" : "Facts only"}
            </Badge>
          }
          actions={actions}
        />
        <p>
          {reportPeriodLabel(facts.period)}
          <MetadataSeparator />
          {facts.projects.length} {facts.projects.length === 1 ? "project" : "projects"}
        </p>
        <p className="text-sm text-muted-foreground">
          Compared with {reportPeriodLabel(facts.previous_period)}
          <MetadataSeparator />
          Data cutoff {reportTimeLabel(facts.cutoff_at)}
          <MetadataSeparator />
          {facts.privacy_mode} evidence
        </p>
      </header>
      {narrative ? (
        <section aria-label="Overview">
          <p>
            {narrative.overview.text}
            <References values={narrative.overview.evidence_refs} />
          </p>
          {narrative.highlights.length ? (
            <ul className="mt-4 flex flex-col gap-3">
              {narrative.highlights.map((item, index) => (
                <li key={index}>
                  <Badge variant="outline">{item.kind.replaceAll("_", " ")}</Badge> {item.text}
                  <References values={item.evidence_refs} />
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : (
        <Notice title="Factual report">
          {reportAnalysisExplanation(doc.analysis.reason, doc.analysis.status)}
        </Notice>
      )}
      {factual.length ? (
        <section aria-label="Overview" className="flex flex-col gap-3">
          {factual.map((item, index) => (
            <p key={index}>
              {item.text}
              <References values={item.evidence_refs} />
            </p>
          ))}
          <h2 className="text-xl font-semibold">What happened</h2>
          <ReportEvidenceList items={happened} projects={facts.projects} />
        </section>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Focus for the coming {coming}</CardTitle>
          <CardDescription>
            {doc.analysis.status === "not_requested"
              ? "Review outstanding work in severity order, verify the linked evidence and check for recurrence after a bounded change."
              : "Prioritise outstanding high and critical issues using the retained evidence."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ReportEvidenceList items={focus} projects={facts.projects} />
          {narrative?.priorities.map((item, index) => (
            <section key={index}>
              <h3 className="font-medium">{item.title}</h3>
              <p>{item.action}</p>
              <p className="text-sm text-muted-foreground">
                {item.rationale}
                <References values={item.evidence_refs} />
              </p>
            </section>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Resolutions and recoveries</CardTitle>
          <CardDescription>
            Saved workflow resolutions and observed health recoveries are different signals.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ReportEvidenceList items={solved} projects={facts.projects} />
        </CardContent>
      </Card>
      <section className="flex flex-col gap-4" aria-label="Period comparison">
        <header className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold">Period comparison</h2>
          <p className="text-sm text-muted-foreground">
            Compare daily rates for unequal periods. Open issue counts are snapshots. Partial
            observations are not complete totals; missing data is unknown.
          </p>
        </header>
        {facts.projects.map((project) => (
          <Card key={project.ref}>
            <CardHeader>
              <CardTitle>{project.name}</CardTitle>
              <CardDescription id={`ref-${project.coverage_ref}`}>
                Lifecycle: {project.coverage.lifecycle}
                <MetadataSeparator />
                Health: {project.coverage.availability}
                <MetadataSeparator />
                Analytics: {project.coverage.analytics}
                {project.notes.map((note, index) => (
                  <span className="block" key={index}>
                    {note}
                  </span>
                ))}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableCaption>{project.name} — report period and previous period</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Metric</TableHead>
                    <TableHead>Current</TableHead>
                    <TableHead>Previous</TableHead>
                    <TableHead>Change</TableHead>
                    <TableHead>Daily rate, current / previous</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {facts.metrics
                    .filter((item) => item.project_ref === project.ref)
                    .map((item) => {
                      const comparison = reportMetricComparison(item);
                      return (
                        <TableRow id={`ref-${item.ref}`} key={item.ref}>
                          <TableCell className="whitespace-normal font-medium">
                            {reportMetricLabels[item.key]}
                            {item.notes.map((note, index) => (
                              <span className="block text-xs text-muted-foreground" key={index}>
                                {note}
                              </span>
                            ))}
                          </TableCell>
                          <TableCell>
                            {formatReportValue(item.current, item.current_complete)}
                          </TableCell>
                          <TableCell>
                            {formatReportValue(item.previous, item.previous_complete)}
                          </TableCell>
                          <TableCell>{comparison.change}</TableCell>
                          <TableCell>{comparison.daily}</TableCell>
                        </TableRow>
                      );
                    })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        ))}
      </section>
      <section className="flex flex-col gap-4" aria-label="Selected evidence">
        <h2 className="text-xl font-semibold">Selected evidence</h2>
        {facts.evidence.map((item) => {
          const source = doc.report.sources.find((source) => source.ref === item.ref);
          return (
            <section
              id={`ref-${item.ref}`}
              key={item.ref}
              className="flex min-w-0 flex-col gap-3 border-b pb-4"
            >
              <header className="flex flex-col gap-1">
                <h3 className="break-words font-medium">{item.title}</h3>
                <p className="text-sm text-muted-foreground">
                  {facts.projects.find((project) => project.ref === item.project_ref)?.name}
                  <MetadataSeparator />
                  {item.type}
                  <MetadataSeparator />
                  {item.severity}
                  <MetadataSeparator />
                  {item.status.replaceAll("_", " ")}
                  <MetadataSeparator />
                  {item.ref}
                </p>
              </header>
              <div className="flex flex-col gap-3">
                {item.context ? (
                  <details>
                    <summary className="cursor-pointer text-sm focus-visible:outline-ring">
                      Source context
                    </summary>
                    <p className="mt-3 whitespace-pre-wrap break-words text-sm">{item.context}</p>
                  </details>
                ) : null}
                {source && view.available_source_refs.includes(item.ref) ? (
                  <a
                    className="text-sm underline underline-offset-4"
                    href={buildApiUrl(
                      `/v1/organizations/${doc.report.organization_id}/reports/${doc.run_id}/sources/${item.ref}`
                    )}
                  >
                    Open source evidence
                  </a>
                ) : (
                  <p className="text-sm text-muted-foreground">Source evidence unavailable</p>
                )}
              </div>
            </section>
          );
        })}
        {!facts.evidence.length ? (
          <p className="text-sm text-muted-foreground">No source details were selected.</p>
        ) : null}
      </section>
      {doc.report.security ? (
        <section className="flex flex-col gap-4" aria-label="Application security">
          <h2 className="text-xl font-semibold">Application security</h2>
          <Card>
            <CardHeader>
              <CardTitle>Security trends</CardTitle>
              <CardDescription>
                Period-over-period security finding activity and current open totals.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableCaption>Application security trends across report projects</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Project</TableHead>
                    <TableHead>New findings</TableHead>
                    <TableHead>Recurring episodes</TableHead>
                    <TableHead>Resolved</TableHead>
                    <TableHead>Open (high/critical)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {doc.report.security.projects.map((projectTrend) => {
                    const projectName =
                      facts.projects.find((item) => item.ref === projectTrend.project_ref)?.name ??
                      projectTrend.project_ref;
                    return (
                      <TableRow key={projectTrend.project_ref}>
                        <TableCell className="font-medium">{projectName}</TableCell>
                        <TableCell>
                          {projectTrend.new_findings.current} (prev{" "}
                          {projectTrend.new_findings.previous})
                        </TableCell>
                        <TableCell>
                          {projectTrend.recurring_episodes.current} (prev{" "}
                          {projectTrend.recurring_episodes.previous})
                        </TableCell>
                        <TableCell>
                          {projectTrend.resolved_findings.current} (prev{" "}
                          {projectTrend.resolved_findings.previous})
                        </TableCell>
                        <TableCell>
                          {projectTrend.open_total} ({projectTrend.open_high_or_critical}{" "}
                          high/critical)
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          {doc.report.security.findings.length > 0 ? (
            <div className="flex flex-col gap-3">
              {doc.report.security.findings.map((item) => {
                const projectName = facts.projects.find(
                  (project) => project.ref === item.project_ref
                )?.name;
                return (
                  <section
                    id={`ref-${item.ref}`}
                    key={item.ref}
                    className="flex min-w-0 flex-col gap-2 border-b pb-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="break-words font-medium">{item.title}</h3>
                      <Badge
                        variant={
                          item.severity === "critical" || item.severity === "high"
                            ? "destructive"
                            : item.severity === "medium"
                              ? "warning"
                              : "secondary"
                        }
                      >
                        {item.severity}
                      </Badge>
                      <Badge variant="outline">{item.status}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {projectName}
                      {item.service && item.environment ? (
                        <>
                          <MetadataSeparator />
                          {item.service} ({item.environment})
                        </>
                      ) : null}
                      <MetadataSeparator />
                      {item.episode_count} {item.episode_count === 1 ? "episode" : "episodes"}
                      <MetadataSeparator />
                      {item.ref}
                    </p>
                    {view.available_source_refs.includes(item.ref) ? (
                      <a
                        className="text-sm underline underline-offset-4"
                        href={buildApiUrl(
                          `/v1/organizations/${doc.report.organization_id}/reports/${doc.run_id}/sources/${item.ref}`
                        )}
                      >
                        Open security finding
                      </a>
                    ) : (
                      <p className="text-sm text-muted-foreground">Finding details expired</p>
                    )}
                  </section>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : null}
      <section className="flex flex-col gap-3" aria-label="Coverage and limitations">
        <h2 className="text-xl font-semibold">Coverage and limitations</h2>
        <ul className="flex flex-col gap-2">
          {[
            ...facts.selection_notes,
            ...(narrative?.limitations.map((item) => item.text) ?? [])
          ].map((text, index) => (
            <li key={index}>{text}</li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          Recorded resolution is a saved workflow action; observed recovery is a successful
          monitored response. Neither establishes causation. Source links require current access and
          retained evidence. This report expires {reportTimeLabel(doc.report.expires_at)}.
        </p>
      </section>
    </article>
  );
}
