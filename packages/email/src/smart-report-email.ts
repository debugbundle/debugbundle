import {
  ReportDocumentSchema,
  type ReportDocument
} from "../../smart-reports/src/report-document.js";
import { reportDashboardLocation } from "../../smart-reports/src/report-navigation.js";
import {
  buildReportKpis,
  formatReportValue,
  reportAnalysisExplanation,
  reportCadenceLabel,
  reportCoverageLabel,
  reportCoverageTone,
  reportEvidenceSections,
  reportFactualHighlights,
  reportHighlightKindLabel,
  reportHighlightKindTone,
  reportMetricComparison,
  reportMetricDeltaPresentation,
  reportMetricLabels,
  reportPeriodLabel,
  reportSeverityLabel,
  reportSeverityTone,
  reportStatusLabel,
  reportStatusTone,
  reportTimeLabel
} from "../../smart-reports/src/report-presentation.js";
import {
  buildEmailBrandMarkUrl,
  escapeHtml,
  renderEmailButton,
  renderEmailLayout,
  renderEmailPanel,
  renderEmailParagraph,
  renderEmailTextLink
} from "./email-layout.js";
import {
  renderEmailCallout,
  renderEmailCompactTable,
  renderEmailKpiGrid,
  renderEmailPill,
  renderEmailSectionHeading
} from "./email-report-primitives.js";

const OVERVIEW_KEYS = new Set([
  "new_incidents",
  "distinct_resolved_incidents",
  "regressions",
  "open_high_incidents",
  "open_critical_incidents"
]);

/** Scannable executive email overview of a saved ReportDocument with zero unauthenticated
 * links, inline PDFs, or raw signed URLs. */
export function renderSmartReportEmail(input: {
  document: ReportDocument;
  appBaseUrl: string;
  brandMarkUrl?: string | undefined;
}): { subject: string; text: string; html: string } {
  const doc = ReportDocumentSchema.parse(input.document);
  const facts = doc.report.facts;
  const reportUrl = reportDashboardLocation(
    doc.report.organization_id,
    doc.run_id,
    input.appBaseUrl
  );
  const projectNames = new Map(facts.projects.map((p) => [p.ref, p.name] as const));
  const projectName = (ref: string): string => projectNames.get(ref) ?? ref;
  const { focus, happened, solved, coming } = reportEvidenceSections(doc);
  const factualHighlights = reportFactualHighlights(doc);
  const kpis = buildReportKpis(doc);

  const periodLabel = reportPeriodLabel(facts.period);
  const previousLabel = reportPeriodLabel(facts.previous_period);
  const cadenceLabel = reportCadenceLabel(facts.period.kind);
  const subject = `DebugBundle ${facts.period.kind} report: ${doc.name} (${periodLabel})`;
  const preheader = `${cadenceLabel} report for ${periodLabel} · ${facts.projects.length} ${facts.projects.length === 1 ? "project" : "projects"}`;

  const sourceLink = (ref: string, label = "View evidence"): string =>
    renderEmailTextLink({ label, url: `${reportUrl}#ref-${encodeURIComponent(ref)}` });

  const modePill =
    doc.narrative !== null
      ? renderEmailPill("AI summary", "info")
      : doc.analysis.status === "not_requested"
        ? renderEmailPill("Factual report", "neutral")
        : renderEmailPill("Facts only", "warning");

  // === HTML BODY ===
  const metaPillsHtml = `<div style="margin:0 0 14px;">${modePill} ${renderEmailPill(
    `${facts.projects.length} ${facts.projects.length === 1 ? "project" : "projects"}`,
    "neutral"
  )} ${renderEmailPill(
    facts.privacy_mode === "full" ? "Full evidence" : "Restricted evidence",
    "neutral"
  )}</div>`;

  const kpiHtml = renderEmailKpiGrid(
    kpis.map((kpi) => ({
      label: kpi.label,
      value: kpi.value,
      detail: kpi.detail,
      tone: kpi.tone,
      badge: kpi.delta
        ? `${kpi.delta.direction === "up" ? "↑ " : kpi.delta.direction === "down" ? "↓ " : ""}${kpi.delta.label}`
        : kpi.partial
          ? "Partial"
          : kpi.snapshot
            ? "Snapshot"
            : undefined,
      badgeTone: kpi.delta
        ? kpi.delta.tone === "positive"
          ? "positive"
          : kpi.delta.tone === "negative"
            ? "destructive"
            : "neutral"
        : kpi.partial
          ? "warning"
          : "neutral"
    }))
  );

  const ctaHtml = renderEmailButton({ label: "Open full report", url: reportUrl });

  const overviewHtml = doc.narrative
    ? renderEmailCallout({
        title: "Executive summary",
        bodyHtml: `<p style="margin:0;">${escapeHtml(doc.narrative.overview.text)}</p>`,
        tone: "info"
      })
    : renderEmailCallout({
        title:
          doc.analysis.status === "not_requested" ? "Factual summary" : "AI summary unavailable",
        bodyHtml: `<p style="margin:0;">${escapeHtml(reportAnalysisExplanation(doc.analysis.reason, doc.analysis.status))}</p>`,
        tone: doc.analysis.status === "unavailable" ? "warning" : "neutral"
      });

  const factualDigestHtml =
    factualHighlights.length > 0
      ? factualHighlights
          .slice(0, 6)
          .map((item) =>
            renderEmailCallout({
              bodyHtml: `<p style="margin:0;">${escapeHtml(item.text)}</p>`,
              tone: "neutral"
            })
          )
          .join("")
      : "";

  const priorityBlocks: string[] = [];
  if (doc.narrative?.priorities.length) {
    for (const [index, item] of doc.narrative.priorities.slice(0, 5).entries()) {
      priorityBlocks.push(
        renderEmailCallout({
          metaHtml: renderEmailPill(`Priority ${index + 1}`, "info"),
          title: item.title,
          bodyHtml: `<p style="margin:0 0 4px;">${escapeHtml(item.action)}</p><p style="margin:0;color:#57534e;font-size:13px;line-height:19px;">${escapeHtml(item.rationale)}</p>`,
          tone: "info"
        })
      );
    }
  }
  if (doc.narrative?.priorities.length && focus.length > 0) {
    priorityBlocks.push(
      `<p style="margin:12px 0 8px;color:#78716c;font-size:12px;line-height:16px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;">Open critical &amp; high items</p>`
    );
  }
  for (const item of focus.slice(0, 5)) {
    const tone = reportSeverityTone(item.severity);
    priorityBlocks.push(
      renderEmailCallout({
        metaHtml: `${renderEmailPill(reportSeverityLabel(item.severity), tone)} ${renderEmailPill(reportStatusLabel(item.status), reportStatusTone(item.status))} <span style="color:#78716c;font-size:12px;">${escapeHtml(projectName(item.project_ref))}</span>`,
        title: item.title,
        bodyHtml: `<p style="margin:0;font-size:13px;">${sourceLink(item.ref, "Inspect evidence →")}</p>`,
        tone
      })
    );
  }
  const focusHtml = [
    renderEmailSectionHeading(`Focus for the coming ${coming}`),
    ...(priorityBlocks.length > 0
      ? priorityBlocks
      : [
          renderEmailParagraph(
            `No selected ${doc.analysis.status === "not_requested" ? "outstanding" : "high or critical"} work is recorded for this period.`
          )
        ])
  ].join("");

  const highlightsHtml = (() => {
    const items: string[] = [];
    if (doc.narrative?.highlights.length) {
      for (const highlight of doc.narrative.highlights.slice(0, 6)) {
        items.push(
          renderEmailCallout({
            metaHtml: renderEmailPill(
              reportHighlightKindLabel(highlight.kind),
              reportHighlightKindTone(highlight.kind)
            ),
            bodyHtml: `<p style="margin:0;">${escapeHtml(highlight.text)}</p>`,
            tone: reportHighlightKindTone(highlight.kind)
          })
        );
      }
    } else if (happened.length > 0) {
      for (const item of happened.slice(0, 6)) {
        const tone = reportSeverityTone(item.severity);
        items.push(
          renderEmailCallout({
            metaHtml: `${renderEmailPill(reportSeverityLabel(item.severity), tone)} ${renderEmailPill(reportStatusLabel(item.status), reportStatusTone(item.status))} <span style="color:#78716c;font-size:12px;">${escapeHtml(projectName(item.project_ref))}</span>`,
            title: item.title,
            bodyHtml: `<p style="margin:0;font-size:13px;">${sourceLink(item.ref, "Inspect evidence →")}</p>`,
            tone: "neutral"
          })
        );
      }
    }
    return [
      renderEmailSectionHeading("What happened"),
      ...(items.length > 0
        ? items
        : [renderEmailParagraph("No new, regressed, or reopened items recorded in this period.")])
    ].join("");
  })();

  const solvedHtml = [
    renderEmailSectionHeading("Resolutions and recoveries"),
    ...(solved.length > 0
      ? solved.slice(0, 6).map((item) =>
          renderEmailCallout({
            metaHtml: `${renderEmailPill(reportStatusLabel(item.status), "positive")} <span style="color:#78716c;font-size:12px;">${escapeHtml(projectName(item.project_ref))}</span>`,
            title: item.title,
            bodyHtml: `<p style="margin:0;font-size:13px;">${sourceLink(item.ref, "Inspect evidence →")}</p>`,
            tone: "positive"
          })
        )
      : [
          renderEmailParagraph(
            "No selected recorded resolutions or observed recoveries in this period."
          )
        ])
  ].join("");

  const projectsHtml = [
    renderEmailSectionHeading(
      "Project scorecards",
      `Compared with ${previousLabel}. Full per-day tables are available in the online report.`
    ),
    ...facts.projects.map((project) => {
      const selectedMetrics = facts.metrics.filter(
        (metric) => metric.project_ref === project.ref && OVERVIEW_KEYS.has(metric.key)
      );
      const coverageBar = [
        renderEmailPill(
          `Lifecycle: ${reportCoverageLabel(project.coverage.lifecycle)}`,
          reportCoverageTone(project.coverage.lifecycle)
        ),
        renderEmailPill(
          `Health: ${reportCoverageLabel(project.coverage.availability)}`,
          reportCoverageTone(project.coverage.availability)
        ),
        renderEmailPill(
          `Analytics: ${reportCoverageLabel(project.coverage.analytics)}`,
          reportCoverageTone(project.coverage.analytics)
        )
      ].join(" ");
      const tableHtml =
        selectedMetrics.length > 0
          ? renderEmailCompactTable({
              headers: [
                { label: "Metric", align: "left" },
                { label: "Period", align: "right" },
                { label: "Prev", align: "right" },
                { label: "Change", align: "right" }
              ],
              rows: selectedMetrics.map((metric) => {
                const delta = reportMetricDeltaPresentation(metric);
                const arrow =
                  delta.direction === "up" ? "↑ " : delta.direction === "down" ? "↓ " : "";
                const deltaTone =
                  delta.tone === "positive"
                    ? "positive"
                    : delta.tone === "negative"
                      ? "destructive"
                      : "neutral";
                return [
                  { html: escapeHtml(reportMetricLabels[metric.key]) },
                  {
                    html: escapeHtml(formatReportValue(metric.current, metric.current_complete)),
                    align: "right",
                    bold: true
                  },
                  {
                    html: escapeHtml(formatReportValue(metric.previous, metric.previous_complete)),
                    align: "right",
                    muted: true
                  },
                  {
                    html: renderEmailPill(`${arrow}${delta.label}`, deltaTone),
                    align: "right"
                  }
                ];
              })
            })
          : renderEmailParagraph("No selected metric observations recorded.");
      return renderEmailPanel(
        `<p style="margin:0 0 8px;color:#18181b;font-size:15px;line-height:21px;font-weight:700;">${escapeHtml(project.name)}</p>` +
          `<div style="margin:0 0 10px;">${coverageBar}</div>` +
          tableHtml
      );
    })
  ].join("");

  const securityHtml = doc.report.security
    ? [
        renderEmailSectionHeading("Application security"),
        renderEmailCompactTable({
          headers: [
            { label: "Project", align: "left" },
            { label: "New", align: "right" },
            { label: "Resolved", align: "right" },
            { label: "Open", align: "right" }
          ],
          rows: doc.report.security.projects.map((project) => [
            { html: escapeHtml(projectName(project.project_ref)), bold: true },
            { html: `${project.new_findings.current}`, align: "right" },
            { html: `${project.resolved_findings.current}`, align: "right" },
            {
              html:
                project.open_high_or_critical > 0
                  ? `${project.open_total} ${renderEmailPill(`${project.open_high_or_critical} high/crit`, "destructive")}`
                  : `${project.open_total}`,
              align: "right"
            }
          ])
        }),
        ...doc.report.security.findings.slice(0, 5).map((finding) =>
          renderEmailCallout({
            metaHtml: `${renderEmailPill(reportSeverityLabel(finding.severity), reportSeverityTone(finding.severity))} ${renderEmailPill(finding.status, finding.status === "open" ? "warning" : "positive")} <span style="color:#78716c;font-size:12px;">${escapeHtml(projectName(finding.project_ref))}</span>`,
            title: finding.title,
            bodyHtml: `<p style="margin:0;color:#57534e;font-size:13px;">${finding.episode_count} ${finding.episode_count === 1 ? "episode" : "episodes"} · ${sourceLink(finding.ref, "Inspect finding →")}</p>`,
            tone: reportSeverityTone(finding.severity)
          })
        )
      ].join("")
    : "";

  const html = renderEmailLayout({
    brandMarkUrl: input.brandMarkUrl ?? buildEmailBrandMarkUrl(reportUrl),
    eyebrow: `${cadenceLabel} report`,
    title: doc.name,
    intro: `Report period: <strong>${escapeHtml(periodLabel)}</strong> (compared with ${escapeHtml(previousLabel)}). Open the full online report for interactive tables, full evidence context, and PDF download.`,
    preheader,
    bodyHtml: [
      metaPillsHtml,
      kpiHtml,
      ctaHtml,
      overviewHtml,
      factualDigestHtml,
      focusHtml,
      highlightsHtml,
      solvedHtml,
      projectsHtml,
      securityHtml
    ].join(""),
    footerHtml: [
      `<p style="margin:0 0 6px;color:#78716c;font-size:12px;line-height:18px;">Recorded resolution is a saved workflow action; observed recovery is a successful monitored response. Neither establishes causation. Partial observations are not complete totals, and missing data is unknown.</p>`,
      `<p style="margin:0;color:#78716c;font-size:12px;line-height:18px;">Exact UTC period: ${escapeHtml(facts.period.starts_at)} to ${escapeHtml(facts.period.ends_at)} (end exclusive). Saved HTML and downloadable PDF follow separate report retention until ${escapeHtml(reportTimeLabel(doc.report.expires_at))}.</p>`
    ].join("")
  });

  // === PLAIN TEXT BODY (preserves complete factual readability & audit semantics) ===
  const text = [
    `${doc.name} (${facts.period.kind} report)`,
    `Period: ${periodLabel} (${facts.period.starts_at} to ${facts.period.ends_at}, end exclusive, UTC)`,
    `Previous: ${previousLabel} · ${facts.projects.length} selected projects · ${facts.privacy_mode} evidence mode`,
    `Full report (HTML and downloadable PDF): ${reportUrl}`,
    "",
    "Overview",
    doc.narrative
      ? doc.narrative.overview.text
      : reportAnalysisExplanation(doc.analysis.reason, doc.analysis.status),
    ...factualHighlights.map((item) => `- ${item.text}`),
    "",
    `Focus for the coming ${coming}`,
    ...(doc.narrative?.priorities.length
      ? doc.narrative.priorities
          .slice(0, 5)
          .map((item) => `- ${item.title}: ${item.action} ${item.rationale}`)
      : []),
    ...focus
      .slice(0, 5)
      .map(
        (item) =>
          `- ${projectName(item.project_ref)}: ${item.title} (${item.severity}, ${item.status})`
      ),
    ...(focus.length === 0 && !doc.narrative?.priorities.length
      ? ["No selected high or critical work is recorded."]
      : []),
    "",
    "Recorded resolutions and observed recoveries",
    ...(solved.length > 0
      ? solved
          .slice(0, 6)
          .map((item) => `- ${projectName(item.project_ref)}: ${item.title} (${item.status})`)
      : ["No selected recorded resolutions or observed recoveries."]),
    "",
    "Project metrics (Current / previous)",
    ...facts.projects.flatMap((project) => [
      `${project.name} (Coverage: lifecycle ${project.coverage.lifecycle}, availability ${project.coverage.availability}, analytics ${project.coverage.analytics})`,
      ...facts.metrics
        .filter((metric) => metric.project_ref === project.ref && OVERVIEW_KEYS.has(metric.key))
        .map((metric) => {
          const comparison = reportMetricComparison(metric);
          return `- ${reportMetricLabels[metric.key]}: ${formatReportValue(metric.current, metric.current_complete)} / ${formatReportValue(metric.previous, metric.previous_complete)} (${comparison.change})`;
        })
    ]),
    ...(doc.report.security
      ? [
          "",
          "Application security",
          ...doc.report.security.projects.map(
            (project) =>
              `- ${projectName(project.project_ref)}: ${project.new_findings.current} new (prev ${project.new_findings.previous}), ${project.resolved_findings.current} resolved, ${project.open_total} open (${project.open_high_or_critical} high/critical)`
          ),
          ...doc.report.security.findings
            .slice(0, 5)
            .map(
              (finding) =>
                `- ${projectName(finding.project_ref)}: ${finding.title} (${finding.severity}, ${finding.status}, ${finding.episode_count} ${finding.episode_count === 1 ? "episode" : "episodes"})`
            )
        ]
      : []),
    "",
    "Recorded resolution is a saved workflow action; observed recovery is a successful monitored response. Neither establishes causation.",
    `Saved reports follow separate report retention until ${reportTimeLabel(doc.report.expires_at)}.`
  ].join("\n");

  return { subject, text, html };
}
