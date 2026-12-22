import { ReportDocumentSchema, type ReportDocument } from "./report-document.js";
import { reportLinkLocation } from "./report-content.js";
import { REPORT_HTML_STYLES } from "./report-html-styles.js";
import {
  buildReportCitationIndex,
  buildReportKpis,
  formatReportValue,
  groupProjectReportMetrics,
  reportAnalysisExplanation,
  reportCadenceLabel,
  reportCoverageLabel,
  reportCoverageTone,
  reportEvidenceSections,
  reportEvidenceTypeLabel,
  reportFactualHighlights,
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
  reportTimeLabel,
  type ReportCitationIndex,
  type ReportSemanticTone
} from "./report-presentation.js";

const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

function toneClass(tone: ReportSemanticTone): string {
  return `tone-${tone}`;
}

function renderCitations(refs: string[], citations: ReportCitationIndex): string {
  if (refs.length === 0) return "";
  return `<span class="cites">${refs
    .map(
      (ref) =>
        `<a class="cite" href="#ref-${escapeHtml(ref)}" title="${escapeHtml(citations.labelFor(ref))}" aria-label="Evidence ${escapeHtml(ref)}">${escapeHtml(citations.markerFor(ref))}</a>`
    )
    .join("")}</span>`;
}

function renderBadge(label: string, tone: ReportSemanticTone): string {
  return `<span class="badge ${toneClass(tone)}">${escapeHtml(label)}</span>`;
}

function renderDeltaPill(
  label: string,
  direction: "up" | "down" | "flat" | "none",
  tone: "positive" | "negative" | "neutral"
): string {
  const arrow = direction === "up" ? "↑ " : direction === "down" ? "↓ " : "";
  const cls =
    tone === "positive"
      ? "tone-positive"
      : tone === "negative"
        ? "tone-destructive"
        : "tone-neutral";
  return `<span class="badge ${cls}">${escapeHtml(`${arrow}${label}`)}</span>`;
}

/** Static, script-free canonical HTML representation derived strictly from saved facts. */
export function renderReportHtml(
  raw: ReportDocument,
  options: { available_source_refs?: string[]; source_base_url?: string } = {}
): string {
  const doc = ReportDocumentSchema.parse(raw);
  const facts = doc.report.facts;
  const available = new Set(options.available_source_refs ?? []);
  const sourceHref = (ref: string): string =>
    reportLinkLocation(
      `/v1/organizations/${doc.report.organization_id}/reports/${doc.run_id}/sources/${ref}`,
      options.source_base_url
    );
  const citations = buildReportCitationIndex(doc);
  const kpis = buildReportKpis(doc);
  const { focus, happened, solved, coming } = reportEvidenceSections(doc);
  const factualHighlights = reportFactualHighlights(doc);
  const projectNames = new Map(
    facts.projects.map((project) => [project.ref, project.name] as const)
  );

  const modeBadge =
    doc.narrative !== null
      ? renderBadge("AI summary", "info")
      : doc.analysis.status === "not_requested"
        ? renderBadge("Factual report", "neutral")
        : renderBadge("Facts only", "warning");

  const kpiHtml = `<section class="kpi-grid" aria-label="Key metrics">${kpis
    .map(
      (kpi) =>
        `<div class="kpi-tile ${toneClass(kpi.tone)}">` +
        `<span class="kpi-label">${escapeHtml(kpi.label)}</span>` +
        `<div class="pill-row">` +
        `<span class="kpi-value">${escapeHtml(kpi.value)}</span>` +
        `${kpi.partial ? renderBadge("Partial", "warning") : kpi.snapshot ? renderBadge("Snapshot", "neutral") : ""}` +
        `</div>` +
        `${
          kpi.delta
            ? `<div>${renderDeltaPill(kpi.delta.label, kpi.delta.direction, kpi.delta.tone)}</div>`
            : `<div class="kpi-detail">${escapeHtml(kpi.detail)}</div>`
        }` +
        `${kpi.delta ? `<div class="kpi-detail">${escapeHtml(kpi.detail)}</div>` : ""}` +
        `</div>`
    )
    .join("")}</section>`;

  const overviewBody = doc.narrative
    ? `<div class="callout"><p>${escapeHtml(doc.narrative.overview.text)}${renderCitations(doc.narrative.overview.evidence_refs, citations)}</p></div>`
    : `<div class="callout ${doc.analysis.status === "unavailable" ? "tone-warning" : "tone-info"}"><p>${escapeHtml(reportAnalysisExplanation(doc.analysis.reason, doc.analysis.status))}</p></div>`;

  const factualDigestHtml =
    factualHighlights.length > 0
      ? `<ul class="item-list" style="margin-top:14px">${factualHighlights
          .map(
            (item) =>
              `<li class="item-row"><p>${escapeHtml(item.text)}${renderCitations(item.evidence_refs, citations)}</p></li>`
          )
          .join("")}</ul>`
      : "";

  const priorityCardsHtml = (() => {
    const blocks: string[] = [];
    let rank = 0;

    if (doc.narrative?.priorities.length) {
      for (const item of doc.narrative.priorities) {
        rank++;
        blocks.push(
          `<article class="priority-card">` +
            `<div class="pill-row">` +
            `<span class="priority-rank">${rank}</span>` +
            `<h3>${escapeHtml(item.title)}</h3>` +
            `</div>` +
            `<p>${escapeHtml(item.action)}</p>` +
            `<p class="meta">${escapeHtml(item.rationale)}${renderCitations(item.evidence_refs, citations)}</p>` +
            `</article>`
        );
      }
    }

    if (focus.length > 0) {
      if (doc.narrative?.priorities.length) {
        blocks.push(
          `<p class="meta" style="margin-top:4px;font-weight:600">Open critical &amp; high items</p>`
        );
      } else if (doc.analysis.status === "not_requested") {
        blocks.push(
          `<p class="meta">Review outstanding work in severity order, verify the linked evidence and check for recurrence after a bounded change.</p>`
        );
      }
      for (const item of focus) {
        rank++;
        const sevTone = reportSeverityTone(item.severity);
        blocks.push(
          `<article class="priority-card ${toneClass(sevTone)}">` +
            `<div class="pill-row">` +
            `<span class="priority-rank">${rank}</span>` +
            `${renderBadge(reportSeverityLabel(item.severity), sevTone)}` +
            `${renderBadge(reportStatusLabel(item.status), reportStatusTone(item.status))}` +
            `<span class="meta">${escapeHtml(projectNames.get(item.project_ref) ?? item.project_ref)}</span>` +
            `</div>` +
            `<h3><a href="#ref-${escapeHtml(item.ref)}">${escapeHtml(item.title)}</a>${renderCitations([item.ref], citations)}</h3>` +
            `${item.context ? `<p class="meta">${escapeHtml(item.context)}</p>` : ""}` +
            `</article>`
        );
      }
    }

    if (blocks.length === 0) {
      return `<p class="meta">No selected ${doc.analysis.status === "not_requested" ? "outstanding" : "high or critical"} work is recorded. Check coverage before interpreting missing observations.</p>`;
    }
    return `<div class="stack">${blocks.join("")}</div>`;
  })();

  const whatHappenedHtml = (() => {
    if (doc.narrative?.highlights.length) {
      return `<ul class="item-list">${doc.narrative.highlights
        .map(
          (highlight) =>
            `<li class="item-row">` +
            `<div class="pill-row">${renderBadge(reportHighlightKindLabel(highlight.kind), reportHighlightKindTone(highlight.kind))}</div>` +
            `<p>${escapeHtml(highlight.text)}${renderCitations(highlight.evidence_refs, citations)}</p>` +
            `</li>`
        )
        .join("")}</ul>`;
    }
    if (happened.length > 0) {
      return `<ul class="item-list">${happened
        .map(
          (item) =>
            `<li class="item-row">` +
            `<div class="pill-row">` +
            `${renderBadge(reportSeverityLabel(item.severity), reportSeverityTone(item.severity))}` +
            `${renderBadge(reportStatusLabel(item.status), reportStatusTone(item.status))}` +
            `<span class="meta">${escapeHtml(projectNames.get(item.project_ref) ?? item.project_ref)}</span>` +
            `</div>` +
            `<p><a href="#ref-${escapeHtml(item.ref)}">${escapeHtml(item.title)}</a>${renderCitations([item.ref], citations)}</p>` +
            `</li>`
        )
        .join("")}</ul>`;
    }
    return `<p class="meta">No new, regressed, or reopened items recorded in this period.</p>`;
  })();

  const resolutionsHtml =
    solved.length > 0
      ? `<ul class="item-list">${solved
          .map(
            (item) =>
              `<li class="item-row">` +
              `<div class="pill-row">` +
              `${renderBadge(reportStatusLabel(item.status), "positive")}` +
              `${renderBadge(reportEvidenceTypeLabel(item.type), "neutral")}` +
              `<span class="meta">${escapeHtml(projectNames.get(item.project_ref) ?? item.project_ref)}</span>` +
              `</div>` +
              `<p><a href="#ref-${escapeHtml(item.ref)}">${escapeHtml(item.title)}</a>${renderCitations([item.ref], citations)}</p>` +
              `</li>`
          )
          .join("")}</ul>`
      : `<p class="meta">No selected recorded resolutions or observed recoveries in this period.</p>`;

  const projectsHtml = facts.projects
    .map((project) => {
      const projectMetrics = facts.metrics.filter((metric) => metric.project_ref === project.ref);
      const groups = groupProjectReportMetrics(projectMetrics);
      const rows = groups
        .flatMap((group) => [
          `<tr class="group-row"><td colspan="5">${escapeHtml(group.label)}</td></tr>`,
          ...group.metrics.map((metric) => {
            const delta = reportMetricDeltaPresentation(metric);
            const currentVal = formatReportValue(metric.current, metric.current_complete);
            const prevVal = formatReportValue(metric.previous, metric.previous_complete);
            return (
              `<tr id="ref-${escapeHtml(metric.ref)}">` +
              `<td>` +
              `<div>${escapeHtml(reportMetricLabels[metric.key])}</div>` +
              `${metric.notes.length ? `<div class="meta">${escapeHtml(metric.notes.join(" "))}</div>` : ""}` +
              `</td>` +
              `<td class="num"><strong>${escapeHtml(currentVal)}</strong></td>` +
              `<td class="num">${escapeHtml(prevVal)}</td>` +
              `<td class="num">${renderDeltaPill(delta.label, delta.direction, delta.tone)}</td>` +
              `<td class="num meta">${escapeHtml(delta.dailyLabel)}</td>` +
              `</tr>`
            );
          })
        ])
        .join("");

      return (
        `<article class="project-card" id="ref-${escapeHtml(project.coverage_ref)}">` +
        `<div class="project-head">` +
        `<div class="pill-row"><h3>${escapeHtml(project.name)}</h3><span class="ref-code">${escapeHtml(project.ref)}</span></div>` +
        `<div class="pill-row">` +
        `${renderBadge(`Lifecycle: ${reportCoverageLabel(project.coverage.lifecycle)}`, reportCoverageTone(project.coverage.lifecycle))}` +
        `${renderBadge(`Health: ${reportCoverageLabel(project.coverage.availability)}`, reportCoverageTone(project.coverage.availability))}` +
        `${renderBadge(`Analytics: ${reportCoverageLabel(project.coverage.analytics)}`, reportCoverageTone(project.coverage.analytics))}` +
        `</div>` +
        `</div>` +
        `<div class="project-body">` +
        `${project.notes.map((note) => `<p class="meta">${escapeHtml(note)}</p>`).join("")}` +
        `<div class="table-wrap"><table><thead><tr>` +
        `<th scope="col">Metric</th>` +
        `<th scope="col" class="num">Report period</th>` +
        `<th scope="col" class="num">Previous</th>` +
        `<th scope="col" class="num">Change</th>` +
        `<th scope="col" class="num">Daily rate</th>` +
        `</tr></thead><tbody>${rows || `<tr><td colspan="5" class="meta">No metric observations recorded for this project.</td></tr>`}</tbody></table></div>` +
        `</div>` +
        `</article>`
      );
    })
    .join("");

  const evidenceHtml =
    facts.evidence.length > 0
      ? `<div class="stack">${facts.evidence
          .map((item) => {
            const citation = citations.byRef.get(item.ref);
            const hasSource = doc.report.sources.some((source) => source.ref === item.ref);
            const sourceLink =
              hasSource && available.has(item.ref)
                ? `<a href="${escapeHtml(sourceHref(item.ref))}">Open source evidence →</a>`
                : `<span class="meta">Source evidence unavailable</span>`;
            return (
              `<article class="evidence-card" id="ref-${escapeHtml(item.ref)}">` +
              `<div class="pill-row" style="justify-content:space-between">` +
              `<div class="pill-row">` +
              `${citation ? `<span class="cite">[${citation.number}]</span>` : ""}` +
              `${renderBadge(reportSeverityLabel(item.severity), reportSeverityTone(item.severity))}` +
              `${renderBadge(reportStatusLabel(item.status), reportStatusTone(item.status))}` +
              `${renderBadge(reportEvidenceTypeLabel(item.type), "neutral")}` +
              `<span class="meta">${escapeHtml(projectNames.get(item.project_ref) ?? item.project_ref)}</span>` +
              `</div>` +
              `<span class="ref-code">${escapeHtml(item.ref)}</span>` +
              `</div>` +
              `<h3>${escapeHtml(item.title)}</h3>` +
              `${item.context !== null ? `<div class="evidence-context">${escapeHtml(item.context)}</div>` : ""}` +
              `<div class="meta">${sourceLink}</div>` +
              `</article>`
            );
          })
          .join("")}</div>`
      : `<p class="meta">No source details were selected for this report.</p>`;

  const securityHtml = doc.report.security
    ? `<section class="card"><div class="section-head"><div><h2>Application security</h2><p class="meta">Security findings and episode activity recorded during the report period.</p></div></div>` +
      `<div class="table-wrap"><table><thead><tr>` +
      `<th scope="col">Project</th>` +
      `<th scope="col" class="num">New</th>` +
      `<th scope="col" class="num">Recurring episodes</th>` +
      `<th scope="col" class="num">Resolved</th>` +
      `<th scope="col" class="num">Open (high / critical)</th>` +
      `</tr></thead><tbody>${doc.report.security.projects
        .map(
          (project) =>
            `<tr>` +
            `<td><strong>${escapeHtml(projectNames.get(project.project_ref) ?? project.project_ref)}</strong></td>` +
            `<td class="num">${reportNumber.format(project.new_findings.current)} <span class="meta">(prev ${reportNumber.format(project.new_findings.previous)})</span></td>` +
            `<td class="num">${reportNumber.format(project.recurring_episodes.current)} <span class="meta">(prev ${reportNumber.format(project.recurring_episodes.previous)})</span></td>` +
            `<td class="num">${reportNumber.format(project.resolved_findings.current)} <span class="meta">(prev ${reportNumber.format(project.resolved_findings.previous)})</span></td>` +
            `<td class="num">${reportNumber.format(project.open_total)} ${project.open_high_or_critical > 0 ? renderBadge(`${project.open_high_or_critical} high/crit`, "destructive") : `<span class="meta">(0 high/crit)</span>`}</td>` +
            `</tr>`
        )
        .join("")}</tbody></table></div>` +
      `${
        doc.report.security.findings.length > 0
          ? `<div class="stack" style="margin-top:16px">${doc.report.security.findings
              .map((finding) => {
                const scope =
                  finding.service && finding.environment
                    ? `${finding.service} · ${finding.environment}`
                    : "";
                const link = available.has(finding.ref)
                  ? `<a href="${escapeHtml(sourceHref(finding.ref))}">Open finding →</a>`
                  : `<span class="meta">Source evidence unavailable</span>`;
                return (
                  `<article class="evidence-card" id="ref-${escapeHtml(finding.ref)}">` +
                  `<div class="pill-row" style="justify-content:space-between">` +
                  `<div class="pill-row">` +
                  `${renderBadge(reportSeverityLabel(finding.severity), reportSeverityTone(finding.severity))}` +
                  `${renderBadge(finding.status, finding.status === "open" ? "warning" : "positive")}` +
                  `<span class="meta">${escapeHtml(projectNames.get(finding.project_ref) ?? finding.project_ref)}${scope ? ` · ${escapeHtml(scope)}` : ""}</span>` +
                  `</div>` +
                  `<span class="meta">${finding.episode_count} ${finding.episode_count === 1 ? "episode" : "episodes"}</span>` +
                  `</div>` +
                  `<h3>${escapeHtml(finding.title)}</h3>` +
                  `<div class="meta">${link}</div>` +
                  `</article>`
                );
              })
              .join("")}</div>`
          : ""
      }</section>`
    : "";

  const methodologyNotes = [
    ...facts.selection_notes.map((note) => `<li>${escapeHtml(note)}</li>`),
    ...(doc.narrative?.limitations ?? []).map(
      (limitation) =>
        `<li>${escapeHtml(limitation.text)}${renderCitations(limitation.evidence_refs, citations)}</li>`
    ),
    `<li>Period totals can have unequal lengths. Compare daily rates where available; open-issue counts are period-end snapshots. Partial observations are not complete totals, and missing data is unknown.</li>`,
    `<li>Recorded resolution is a saved workflow action; observed recovery is a successful monitored response. Neither establishes causation.</li>`
  ].join("");

  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${escapeHtml(doc.name)} — DebugBundle Report</title><style>${REPORT_HTML_STYLES}</style></head>` +
    `<body><a class="skip" href="#main">Skip to report</a><main id="main" class="shell">` +
    `<header class="card hero">` +
    `<div class="brand-row">` +
    `<div class="brand-mark"><span class="brand-dot" aria-hidden="true"></span>DebugBundle Report</div>` +
    `<div class="pill-row">` +
    `${modeBadge}` +
    `${renderBadge(reportCadenceLabel(facts.period.kind), "neutral")}` +
    `${renderBadge(`${facts.projects.length} ${facts.projects.length === 1 ? "project" : "projects"}`, "neutral")}` +
    `${renderBadge(facts.privacy_mode === "full" ? "Full evidence" : "Restricted evidence", "neutral")}` +
    `</div>` +
    `</div>` +
    `<h1>${escapeHtml(doc.name)}</h1>` +
    `<p class="meta"><strong>${escapeHtml(reportPeriodLabel(facts.period))}</strong> · Compared with ${escapeHtml(reportPeriodLabel(facts.previous_period))} · Cutoff ${escapeHtml(reportTimeLabel(facts.cutoff_at))}</p>` +
    `</header>` +
    kpiHtml +
    `<section class="card" aria-label="Overview">` +
    `<div class="section-head"><div><h2>Executive overview</h2></div></div>` +
    overviewBody +
    factualDigestHtml +
    `</section>` +
    `<section class="card">` +
    `<div class="section-head"><div><h2>Focus for the coming ${escapeHtml(coming)}</h2><p class="meta">Highest-priority items and recommended next actions.</p></div></div>` +
    priorityCardsHtml +
    `</section>` +
    `<div class="two-col">` +
    `<section class="card"><div class="section-head"><div><h2>What happened</h2></div></div>${whatHappenedHtml}</section>` +
    `<section class="card"><div class="section-head"><div><h2>Resolutions and recoveries</h2></div></div>${resolutionsHtml}</section>` +
    `</div>` +
    `<section class="card">` +
    `<div class="section-head"><div><h2>Project scorecards &amp; period comparison</h2><p class="meta">Metrics grouped by category with previous-period deltas and daily rates.</p></div></div>` +
    `<div class="stack">${projectsHtml}</div>` +
    `</section>` +
    securityHtml +
    `<section class="card">` +
    `<div class="section-head"><div><h2>Selected evidence</h2><p class="meta">Supporting items referenced in this report.</p></div></div>` +
    evidenceHtml +
    `</section>` +
    `<footer class="quiet-card">` +
    `<h3>Data coverage &amp; methodology</h3>` +
    `<ul class="quiet-list">${methodologyNotes}</ul>` +
    `<p class="meta" style="margin-top:12px">Exact UTC window: ${escapeHtml(facts.period.starts_at)} to ${escapeHtml(facts.period.ends_at)} (end exclusive) · Previous: ${escapeHtml(facts.previous_period.starts_at)} to ${escapeHtml(facts.previous_period.ends_at)} · Expires ${escapeHtml(reportTimeLabel(doc.report.expires_at))} · Schema v${doc.version}, template ${doc.template_version}</p>` +
    `</footer>` +
    `</main></body></html>`
  );
}
