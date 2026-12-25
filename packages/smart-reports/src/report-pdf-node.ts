import PDFDocument from "pdfkit";
import { create as createFont } from "fontkit";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { type ReportContentView } from "./report-content.js";
import { ReportPdfRenderInputSchema } from "./report-pdf-input.js";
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
  reportHighlightKindLabel,
  reportHighlightKindTone,
  reportMetricDeltaPresentation,
  reportMetricLabels,
  reportPeriodLabel,
  reportSeverityLabel,
  reportSeverityTone,
  reportStatusLabel,
  reportStatusTone,
  reportTimeLabel,
  type ReportSemanticTone
} from "./report-presentation.js";
import { MAX_REPORT_PDF_BYTES, MAX_REPORT_PDF_PAGES } from "./report-pdf.js";
export { MAX_REPORT_PDF_BYTES, MAX_REPORT_PDF_PAGES } from "./report-pdf.js";

const FONT_SHA = "68a3fc98800b2a27b371f2fb79991daf3633bd89309d4ffaa6946fd587f375b5";
const LATIN_FONT_SHA = "70972e3355cd7613dd08b9fb8fb07d4a88092722897f0d8aa076f3a8d40dbaa6";

const PALETTE = {
  ink: "#18181b",
  secondary: "#44403c",
  muted: "#78716c",
  surface: "#fafaf9",
  headerBg: "#f5f5f4",
  rowAlt: "#fcfcfb",
  border: "#e7e5e4",
  borderStrong: "#d6d3d1"
} as const;

const TONE_STYLES: Record<
  ReportSemanticTone,
  { fill: string; border: string; ink: string; accent: string }
> = {
  neutral: { fill: "#f5f5f4", border: "#e7e5e4", ink: "#44403c", accent: "#a8a29e" },
  positive: { fill: "#ecfdf5", border: "#a7f3d0", ink: "#065f46", accent: "#059669" },
  warning: { fill: "#fffbeb", border: "#fde68a", ink: "#92400e", accent: "#d97706" },
  destructive: { fill: "#fef2f2", border: "#fecaca", ink: "#991b1b", accent: "#dc2626" },
  info: { fill: "#eff6ff", border: "#bfdbfe", ink: "#1e40af", accent: "#2563eb" }
};

/** Normalize generated ASCII-safe punctuation so editorial strings never trigger
 * unsupported-glyph fallbacks in the bundled PDF fonts. */
const pdfSafe = (value: string): string => value.replaceAll("−", "-");

/** This renderer accepts closed canonical data, not HTML or asset paths. Only
 * pinned bundled fonts are read; text cannot trigger filesystem/network IO.
 * The worker binding must use a separately bounded child process. */
export async function renderReportPdf(
  raw: ReportContentView,
  options: { onlineReportUrl?: string } = {}
): Promise<Buffer> {
  const input = ReportPdfRenderInputSchema.parse({
      view: raw,
      ...(options.onlineReportUrl === undefined
        ? {}
        : { online_report_url: options.onlineReportUrl })
    }),
    view = input.view,
    doc = view.document,
    facts = doc.report.facts;

  const readBundledAsset = async (filename: string): Promise<Buffer> => {
    const candidates = [
      new URL(`../assets/${filename}`, import.meta.url),
      new URL(`../../packages/smart-reports/assets/${filename}`, import.meta.url)
    ];
    for (const candidate of candidates) {
      try {
        return await readFile(candidate);
      } catch {
        /* Try next runtime layout candidate. */
      }
    }
    throw new Error("report_pdf_font_missing");
  };

  const bytes = await readBundledAsset("NotoSansCJKjp-Regular.otf");
  if (createHash("sha256").update(bytes).digest("hex") !== FONT_SHA)
    throw new Error("report_pdf_font_integrity_failed");
  const font = createFont(bytes);
  if (!("hasGlyphForCodePoint" in font)) throw new Error("report_pdf_font_invalid");

  const latinBytes = await readBundledAsset("InstrumentSans-LatinExt-Regular.woff");
  if (createHash("sha256").update(latinBytes).digest("hex") !== LATIN_FONT_SHA)
    throw new Error("report_pdf_font_integrity_failed");
  const latinFont = createFont(latinBytes);
  if (!("hasGlyphForCodePoint" in latinFont)) throw new Error("report_pdf_font_invalid");

  const unsupported = new Set<string>();
  const segments = (value: string): Array<{ font: "Report" | "ReportLatin"; value: string }> => {
    const result: Array<{ font: "Report" | "ReportLatin"; value: string }> = [];
    for (const character of value.replace(/\r\n?/g, "\n")) {
      const point = character.codePointAt(0)!;
      let face: "Report" | "ReportLatin" = "Report",
        rendered = character;
      if (character !== "\n" && character !== "\t" && !font.hasGlyphForCodePoint(point)) {
        if (latinFont.hasGlyphForCodePoint(point)) face = "ReportLatin";
        else {
          const fallback = `U+${point.toString(16).toUpperCase().padStart(4, "0")}`;
          unsupported.add(fallback);
          rendered = `[${fallback}]`;
        }
      }
      const previous = result.at(-1);
      if (previous?.font === face) previous.value += rendered;
      else result.push({ font: face, value: rendered });
    }
    return result;
  };
  const text = (value: string): string =>
    segments(value)
      .map((item) => item.value)
      .join("");

  return new Promise<Buffer>((resolve, reject) => {
    const MARGIN = 42;
    const pdf = new PDFDocument({
      size: "A4",
      margin: MARGIN,
      bufferPages: true,
      lang: "en-GB",
      displayTitle: true,
      pdfVersion: "1.7",
      info: {
        Title: doc.name,
        Author: "DebugBundle",
        Creator: "DebugBundle Smart Reports",
        CreationDate: new Date(facts.cutoff_at),
        ModDate: new Date(facts.cutoff_at)
      }
    });
    const chunks: Buffer[] = [];
    let length = 0,
      pages = 1;
    pdf.on("error", (cause: Error) => reject(new Error("report_pdf_render_failed", { cause })));
    pdf.on("data", (chunk: Buffer) => {
      length += chunk.length;
      if (length > MAX_REPORT_PDF_BYTES) {
        pdf.destroy(new Error("report_pdf_size_exceeded"));
        return;
      }
      chunks.push(chunk);
    });
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("pageAdded", () => {
      pages++;
      if (pages > MAX_REPORT_PDF_PAGES) throw new Error("report_pdf_page_limit_exceeded");
    });

    try {
      pdf.registerFont("Report", bytes).registerFont("ReportLatin", latinBytes).font("Report");
      const width = pdf.page.width - MARGIN * 2;
      const bottomLimit = (): number => pdf.page.height - 54;

      const ensureSpace = (needed: number): void => {
        if (pdf.y + needed > bottomLimit()) {
          pdf.addPage();
          pdf.x = MARGIN;
          pdf.y = 54;
        }
      };

      const measureHeight = (
        value: string,
        size: number,
        boxWidth: number,
        lineGap = 2
      ): number => {
        pdf.font("Report").fontSize(size);
        return pdf.heightOfString(text(value), { width: boxWidth, lineGap });
      };

      const write = (
        value: string,
        x: number,
        y: number,
        options: {
          width: number;
          lineGap?: number;
          paragraphGap?: number;
          link?: string;
          underline?: boolean;
          align?: "left" | "right" | "center";
        }
      ): void => {
        const runs = segments(value);
        for (const [index, run] of runs.entries()) {
          pdf.font(run.font);
          const format = {
            ...options,
            paragraphGap: index === runs.length - 1 ? (options.paragraphGap ?? 0) : 0,
            continued: index < runs.length - 1
          };
          if (index === 0) pdf.text(run.value, x, y, format);
          else pdf.text(run.value, format);
        }
        pdf.font("Report");
      };

      const paragraph = (value: string, size = 9.5, color: string = PALETTE.ink): void => {
        const safe = pdfSafe(value);
        const estimated = Math.min(measureHeight(safe, size, width, 2) + 8, 80);
        ensureSpace(estimated);
        pdf.fontSize(size).fillColor(color);
        write(safe, MARGIN, pdf.y, { width, lineGap: 2, paragraphGap: 5 });
      };

      const drawPill = (label: string, x: number, y: number, tone: ReportSemanticTone): number => {
        const style = TONE_STYLES[tone];
        const safe = pdfSafe(label);
        pdf.font("Report").fontSize(7.5);
        const textWidth = pdf.widthOfString(text(safe));
        const pillWidth = Math.min(textWidth + 12, width * 0.45);
        const pillHeight = 14;
        pdf.roundedRect(x, y, pillWidth, pillHeight, 4).fillAndStroke(style.fill, style.border);
        pdf.fontSize(7.5).fillColor(style.ink);
        write(safe, x + 6, y + 3, { width: pillWidth - 10, lineGap: 0 });
        return pillWidth;
      };

      const sectionHeading = (title: string, subtitle?: string): void => {
        ensureSpace(subtitle ? 48 : 34);
        pdf.y += 8;
        pdf.outline.addItem(text(title));
        pdf.fontSize(13.5).fillColor(PALETTE.ink);
        write(pdfSafe(title), MARGIN, pdf.y, { width, lineGap: 1, paragraphGap: 2 });
        if (subtitle) {
          pdf.fontSize(8.5).fillColor(PALETTE.muted);
          write(pdfSafe(subtitle), MARGIN, pdf.y, { width, lineGap: 1.5, paragraphGap: 4 });
        }
        const ruleY = pdf.y + 2;
        pdf
          .moveTo(MARGIN, ruleY)
          .lineTo(MARGIN + width, ruleY)
          .lineWidth(0.75)
          .strokeColor(PALETTE.border)
          .stroke();
        pdf.x = MARGIN;
        pdf.y = ruleY + 8;
      };

      const drawCallout = (body: string, tone: ReportSemanticTone, title?: string): void => {
        const style = TONE_STYLES[tone];
        const safeBody = pdfSafe(body);
        const innerWidth = width - 26;
        const titleH = title ? measureHeight(pdfSafe(title), 9.5, innerWidth, 1.5) + 4 : 0;
        const bodyH = measureHeight(safeBody, 9.5, innerWidth, 2);
        const boxHeight = titleH + bodyH + 18;
        if (boxHeight > pdf.page.height - 140) {
          if (title) paragraph(title, 10, style.ink);
          paragraph(safeBody, 9.5, PALETTE.ink);
          return;
        }
        ensureSpace(boxHeight + 8);
        const startY = pdf.y;
        pdf
          .roundedRect(MARGIN, startY, width, boxHeight, 6)
          .fillAndStroke(style.fill, style.border);
        pdf.rect(MARGIN, startY + 2, 3, boxHeight - 4).fill(style.accent);
        let cursorY = startY + 9;
        if (title) {
          pdf.fontSize(9.5).fillColor(style.ink);
          write(pdfSafe(title), MARGIN + 14, cursorY, { width: innerWidth, lineGap: 1.5 });
          cursorY = pdf.y + 3;
        }
        pdf.fontSize(9.5).fillColor(PALETTE.ink);
        write(safeBody, MARGIN + 14, cursorY, { width: innerWidth, lineGap: 2 });
        pdf.x = MARGIN;
        pdf.y = startY + boxHeight + 8;
      };

      const citations = buildReportCitationIndex(doc);
      const kpis = buildReportKpis(doc);
      const { focus, happened, solved, coming } = reportEvidenceSections(doc);
      const factualHighlights = reportFactualHighlights(doc);
      const projectNames = new Map(facts.projects.map((p) => [p.ref, p.name] as const));
      const citeMarkers = (refs: string[]): string =>
        refs.length ? ` ${refs.map((ref) => citations.markerFor(ref)).join("")}` : "";

      // === HEADER BAND ===
      pdf.rect(MARGIN, MARGIN, width, 3.5).fill(PALETTE.ink);
      pdf.y = MARGIN + 12;
      const modeLabel =
        doc.narrative !== null
          ? "AI summary"
          : doc.analysis.status === "not_requested"
            ? "Factual report"
            : "Facts only";
      pdf.fontSize(8.5).fillColor(PALETTE.muted);
      write(
        pdfSafe(
          `DEBUGBUNDLE  ·  ${reportCadenceLabel(facts.period.kind).toUpperCase()} REPORT  ·  ${modeLabel.toUpperCase()}  ·  ${facts.privacy_mode === "full" ? "FULL EVIDENCE" : "RESTRICTED EVIDENCE"}`
        ),
        MARGIN,
        pdf.y,
        { width, lineGap: 1, paragraphGap: 4 }
      );

      pdf.fontSize(21).fillColor(PALETTE.ink);
      write(doc.name, MARGIN, pdf.y, { width, lineGap: 2, paragraphGap: 5 });

      pdf.fontSize(10).fillColor(PALETTE.secondary);
      write(
        pdfSafe(
          `${reportPeriodLabel(facts.period)}  ·  ${facts.projects.length} ${facts.projects.length === 1 ? "project" : "projects"}`
        ),
        MARGIN,
        pdf.y,
        { width, lineGap: 1.5, paragraphGap: 2 }
      );
      pdf.fontSize(8).fillColor(PALETTE.muted);
      write(
        pdfSafe(
          `Previous: ${reportPeriodLabel(facts.previous_period)}  ·  Data cutoff: ${reportTimeLabel(facts.cutoff_at)}`
        ),
        MARGIN,
        pdf.y,
        { width, lineGap: 1.5, paragraphGap: 4 }
      );

      if (input.online_report_url) {
        pdf.fontSize(9).fillColor(TONE_STYLES.info.ink);
        write("Open authenticated online report", MARGIN, pdf.y, {
          width,
          lineGap: 1.5,
          paragraphGap: 6,
          link: input.online_report_url,
          underline: true
        });
      }

      // === 4-TILE KPI STRIP ===
      const kpiGap = 8;
      const kpiWidth = (width - kpiGap * 3) / 4;
      const kpiInnerWidth = kpiWidth - 16;
      const kpiLayouts = kpis.map((kpi) => {
        const label = pdfSafe(kpi.label);
        const value = pdfSafe(kpi.value);
        const valueSize = value.length > 12 ? 11.5 : value.length > 8 ? 13.5 : 15.5;
        const subline = kpi.delta
          ? pdfSafe(kpi.delta.label)
          : pdfSafe(kpi.partial ? `${kpi.detail} (partial)` : kpi.detail);
        const labelH = measureHeight(label, 7.5, kpiInnerWidth, 1);
        const valueH = measureHeight(value, valueSize, kpiInnerWidth, 1);
        const subH = measureHeight(subline, 7, kpiInnerWidth, 1.2);
        return {
          kpi,
          label,
          value,
          valueSize,
          subline,
          labelH,
          valueH,
          totalH: 10 + labelH + 4 + valueH + 5 + subH + 8
        };
      });
      const kpiHeight = Math.max(66, ...kpiLayouts.map((item) => item.totalH));
      ensureSpace(kpiHeight + 12);
      const kpiY = pdf.y + 4;
      for (const [index, layout] of kpiLayouts.entries()) {
        const x = MARGIN + index * (kpiWidth + kpiGap);
        const style = TONE_STYLES[layout.kpi.tone];
        pdf
          .roundedRect(x, kpiY, kpiWidth, kpiHeight, 5)
          .fillAndStroke(PALETTE.surface, PALETTE.border);
        pdf.rect(x + 1, kpiY, kpiWidth - 2, 2.5).fill(style.accent);

        const labelY = kpiY + 9;
        pdf.fontSize(7.5).fillColor(PALETTE.muted);
        write(layout.label, x + 8, labelY, { width: kpiInnerWidth, lineGap: 1 });

        const valueY = labelY + layout.labelH + 4;
        pdf.fontSize(layout.valueSize).fillColor(PALETTE.ink);
        write(layout.value, x + 8, valueY, { width: kpiInnerWidth, lineGap: 1 });

        const subY = valueY + layout.valueH + 5;
        const subColor =
          layout.kpi.delta?.tone === "positive"
            ? TONE_STYLES.positive.ink
            : layout.kpi.delta?.tone === "negative"
              ? TONE_STYLES.destructive.ink
              : PALETTE.muted;
        pdf.fontSize(7).fillColor(subColor);
        write(layout.subline, x + 8, subY, { width: kpiInnerWidth, lineGap: 1.2 });
      }
      pdf.x = MARGIN;
      pdf.y = kpiY + kpiHeight + 10;

      // === OVERVIEW ===
      sectionHeading("Overview");
      if (doc.narrative) {
        drawCallout(
          `${doc.narrative.overview.text}${citeMarkers(doc.narrative.overview.evidence_refs)}`,
          "neutral"
        );
      } else {
        drawCallout(
          reportAnalysisExplanation(doc.analysis.reason, doc.analysis.status),
          doc.analysis.status === "unavailable" ? "warning" : "info"
        );
      }

      // === FOCUS FOR THE COMING PERIOD (always before Resolutions and recoveries) ===
      sectionHeading(
        `Focus for the coming ${coming}`,
        "Highest-priority items and recommended next steps."
      );
      if (doc.analysis.status === "not_requested" && focus.length > 0) {
        paragraph(
          "Review outstanding work in severity order, verify the linked evidence and check for recurrence after a bounded change.",
          8.5,
          PALETTE.muted
        );
      }
      let priorityRank = 0;
      if (doc.narrative?.priorities.length) {
        for (const item of doc.narrative.priorities) {
          priorityRank++;
          drawCallout(
            `${item.action}\n${item.rationale}${citeMarkers(item.evidence_refs)}`,
            "info",
            `${priorityRank}. ${item.title}`
          );
        }
      }
      if (doc.narrative?.priorities.length && focus.length > 0) {
        paragraph("Open critical & high items", 8.5, PALETTE.muted);
      }
      for (const item of focus) {
        priorityRank++;
        const projectName = projectNames.get(item.project_ref) ?? item.project_ref;
        const tone = reportSeverityTone(item.severity);
        const headerLine = `${priorityRank}. ${item.title}`;
        const metaLine = `${projectName} · ${reportSeverityLabel(item.severity)} · ${reportStatusLabel(item.status)}${citeMarkers([item.ref])}`;
        drawCallout(item.context ? `${metaLine}\n${item.context}` : metaLine, tone, headerLine);
      }
      if (priorityRank === 0) {
        paragraph(
          `No selected ${doc.analysis.status === "not_requested" ? "outstanding" : "high or critical"} work is recorded. Incomplete coverage does not establish that no issues exist.`,
          9,
          PALETTE.muted
        );
      }

      // === WHAT HAPPENED ===
      sectionHeading("What happened");
      for (const item of factualHighlights) {
        drawCallout(`${item.text}${citeMarkers(item.evidence_refs)}`, "neutral");
      }
      if (doc.narrative?.highlights.length) {
        for (const highlight of doc.narrative.highlights) {
          const tone = reportHighlightKindTone(highlight.kind);
          drawCallout(
            `${highlight.text}${citeMarkers(highlight.evidence_refs)}`,
            tone,
            reportHighlightKindLabel(highlight.kind)
          );
        }
      } else if (factualHighlights.length === 0) {
        if (happened.length > 0) {
          for (const item of happened) {
            const projectName = projectNames.get(item.project_ref) ?? item.project_ref;
            paragraph(
              `${projectName}: ${item.title} (${reportSeverityLabel(item.severity)}, ${reportStatusLabel(item.status)})${citeMarkers([item.ref])}`,
              9
            );
          }
        } else {
          paragraph(
            "No selected evidence in this category; missing observations require coverage review.",
            9,
            PALETTE.muted
          );
        }
      }

      // === RESOLUTIONS AND RECOVERIES ===
      sectionHeading("Resolutions and recoveries");
      if (solved.length > 0) {
        for (const item of solved) {
          const projectName = projectNames.get(item.project_ref) ?? item.project_ref;
          drawCallout(
            `${projectName} · ${reportEvidenceTypeLabel(item.type)} · ${reportStatusLabel(item.status)}${citeMarkers([item.ref])}`,
            "positive",
            item.title
          );
        }
      } else {
        paragraph(
          "No selected recorded resolutions or observed recoveries. See coverage before interpreting missing observations.",
          9,
          PALETTE.muted
        );
      }

      // === PERIOD COMPARISON (PER-PROJECT SCORECARDS) ===
      sectionHeading(
        "Period comparison",
        "Period totals can have unequal lengths. Compare daily rates where available; open-issue counts are period-end snapshots."
      );
      const colWidths = [width * 0.4, width * 0.14, width * 0.14, width * 0.16, width * 0.16];
      const colHeaders = ["Metric", "Report period", "Previous", "Change", "Daily rate"];

      const tableRow = (
        cells: string[],
        optionsRow: {
          header?: boolean;
          striped?: boolean;
          changeColor?: string;
          groupTitle?: string;
        } = {}
      ): void => {
        if (optionsRow.groupTitle) {
          ensureSpace(22);
          const y = pdf.y;
          pdf.rect(MARGIN, y, width, 16).fill(PALETTE.headerBg);
          pdf.fontSize(7.5).fillColor(PALETTE.secondary);
          write(pdfSafe(optionsRow.groupTitle.toUpperCase()), MARGIN + 6, y + 4.5, {
            width: width - 12,
            lineGap: 0
          });
          pdf.x = MARGIN;
          pdf.y = y + 16;
          return;
        }
        const safeCells = cells.map((cell) => pdfSafe(cell));
        pdf.font("Report").fontSize(7.8);
        const heights = safeCells.map((cell, index) =>
          pdf.heightOfString(text(cell), { width: colWidths[index]! - 10, lineGap: 1.5 })
        );
        const height = Math.max(...heights) + 11;
        if (height > pdf.page.height - 130) {
          for (const [index, cell] of safeCells.entries())
            paragraph(`${colHeaders[index]}: ${cell}`, 8.5);
          return;
        }
        if (pdf.y + height > bottomLimit()) {
          pdf.addPage();
          pdf.x = MARGIN;
          pdf.y = 54;
          if (!optionsRow.header) tableRow(colHeaders, { header: true });
        }
        const y = pdf.y;
        let x = MARGIN;
        if (optionsRow.header) pdf.rect(MARGIN, y, width, height).fill(PALETTE.headerBg);
        else if (optionsRow.striped) pdf.rect(MARGIN, y, width, height).fill(PALETTE.rowAlt);

        for (const [index, cell] of safeCells.entries()) {
          const color = optionsRow.header
            ? PALETTE.muted
            : index === 3 && optionsRow.changeColor
              ? optionsRow.changeColor
              : index === 4
                ? PALETTE.muted
                : PALETTE.ink;
          pdf.fontSize(optionsRow.header ? 7.5 : 7.8).fillColor(color);
          write(cell, x + 5, y + 5.5, {
            width: colWidths[index]! - 10,
            lineGap: 1.5,
            align: index === 0 ? "left" : "right"
          });
          x += colWidths[index]!;
        }
        pdf
          .moveTo(MARGIN, y + height)
          .lineTo(MARGIN + width, y + height)
          .lineWidth(0.5)
          .strokeColor(PALETTE.border)
          .stroke();
        pdf.x = MARGIN;
        pdf.y = y + height;
      };

      for (const project of facts.projects) {
        ensureSpace(72);
        pdf.y += 4;
        const headY = pdf.y;
        const coverageLine = `Coverage: lifecycle ${project.coverage.lifecycle}; availability ${project.coverage.availability}; analytics ${project.coverage.analytics}. [${project.coverage_ref}]`;
        const headHeight =
          measureHeight(project.name, 12, width - 90, 1.5) +
          measureHeight(coverageLine, 7.8, width - 16, 1.5) +
          16;
        pdf
          .roundedRect(MARGIN, headY, width, headHeight, 5)
          .fillAndStroke(PALETTE.headerBg, PALETTE.border);
        pdf.fontSize(12).fillColor(PALETTE.ink);
        write(project.name, MARGIN + 8, headY + 6, { width: width - 90, lineGap: 1.5 });
        pdf.fontSize(7.5).fillColor(PALETTE.muted);
        write(`[${project.ref}]`, MARGIN + width - 78, headY + 8, {
          width: 70,
          align: "right",
          lineGap: 0
        });
        pdf.fontSize(7.8).fillColor(PALETTE.muted);
        write(
          pdfSafe(coverageLine),
          MARGIN + 8,
          headY + headHeight - measureHeight(coverageLine, 7.8, width - 16, 1.5) - 6,
          {
            width: width - 16,
            lineGap: 1.5
          }
        );
        pdf.x = MARGIN;
        pdf.y = headY + headHeight + 4;

        for (const note of project.notes) paragraph(note, 8, PALETTE.muted);

        tableRow(colHeaders, { header: true });
        const groups = groupProjectReportMetrics(
          facts.metrics.filter((metric) => metric.project_ref === project.ref)
        );
        for (const group of groups) {
          tableRow([], { groupTitle: group.label });
          for (const [rowIdx, metric] of group.metrics.entries()) {
            const delta = reportMetricDeltaPresentation(metric);
            const changeColor =
              delta.tone === "positive"
                ? TONE_STYLES.positive.ink
                : delta.tone === "negative"
                  ? TONE_STYLES.destructive.ink
                  : PALETTE.muted;
            tableRow(
              [
                `${reportMetricLabels[metric.key]} [${metric.ref}]${metric.notes.length ? `\n${metric.notes.join(" ")}` : ""}`,
                formatReportValue(metric.current, metric.current_complete),
                formatReportValue(metric.previous, metric.previous_complete),
                delta.label,
                delta.dailyLabel
              ],
              { striped: rowIdx % 2 === 1, changeColor }
            );
          }
        }
        pdf.y += 8;
      }

      // === APPLICATION SECURITY (when present) ===
      if (doc.report.security) {
        sectionHeading("Application security");
        for (const p of doc.report.security.projects) {
          const projectName = projectNames.get(p.project_ref) ?? p.project_ref;
          paragraph(
            `${projectName}: ${p.new_findings.current} new (prev ${p.new_findings.previous}), ${p.recurring_episodes.current} recurring (prev ${p.recurring_episodes.previous}), ${p.resolved_findings.current} resolved (prev ${p.resolved_findings.previous}), ${p.open_total} open (${p.open_high_or_critical} high/critical).`,
            8.5
          );
        }
        for (const item of doc.report.security.findings) {
          const projectName = projectNames.get(item.project_ref) ?? item.project_ref;
          const scope =
            item.service && item.environment ? ` (${item.service}, ${item.environment})` : "";
          drawCallout(
            `${projectName}${scope} · ${reportSeverityLabel(item.severity)} · ${item.status} · ${item.episode_count} ${item.episode_count === 1 ? "episode" : "episodes"} [${item.ref}]`,
            reportSeverityTone(item.severity),
            item.title
          );
        }
      }

      // === SELECTED EVIDENCE ===
      sectionHeading("Selected evidence");
      if (!facts.evidence.length) {
        paragraph("No source details were selected.", 9, PALETTE.muted);
      }
      for (const item of facts.evidence) {
        const citation = citations.byRef.get(item.ref);
        const projectName = projectNames.get(item.project_ref) ?? item.project_ref;
        const sevTone = reportSeverityTone(item.severity);
        const titleLine = `${citation ? `[${citation.number}] ` : ""}${item.title} [${item.ref}]`;
        const metaLine = `${reportEvidenceTypeLabel(item.type)} · ${reportSeverityLabel(item.severity)} · ${reportStatusLabel(item.status)} · ${projectName} · ${item.project_ref}`;
        const retentionLine = view.available_source_refs.includes(item.ref)
          ? "Source evidence was retained when this PDF was prepared. Open the authenticated online report for current source links."
          : "Source evidence unavailable";
        const bodyLines = [
          metaLine,
          ...(item.context !== null ? [item.context] : []),
          retentionLine
        ].join("\n");
        const innerW = width - 22;
        const cardH =
          measureHeight(titleLine, 10, innerW, 1.5) +
          measureHeight(bodyLines, 8.2, innerW, 1.8) +
          40;
        if (cardH > pdf.page.height - 140) {
          paragraph(titleLine, 10.5, PALETTE.ink);
          paragraph(bodyLines, 8.5, PALETTE.secondary);
          continue;
        }
        ensureSpace(cardH + 6);
        const y = pdf.y;
        pdf.roundedRect(MARGIN, y, width, cardH, 5).fillAndStroke("#ffffff", PALETTE.border);
        const badgeW = drawPill(reportSeverityLabel(item.severity), MARGIN + 10, y + 8, sevTone);
        drawPill(
          reportStatusLabel(item.status),
          MARGIN + 15 + badgeW,
          y + 8,
          reportStatusTone(item.status)
        );
        pdf.fontSize(10).fillColor(PALETTE.ink);
        write(titleLine, MARGIN + 10, y + 26, { width: innerW, lineGap: 1.5 });
        pdf.fontSize(8.2).fillColor(PALETTE.secondary);
        write(pdfSafe(bodyLines), MARGIN + 10, pdf.y + 3, { width: innerW, lineGap: 1.8 });
        pdf.x = MARGIN;
        pdf.y = y + cardH + 6;
      }

      // === COVERAGE AND LIMITATIONS ===
      sectionHeading("Coverage and limitations");
      const footerLines = [
        ...facts.selection_notes,
        ...(doc.narrative?.limitations ?? []).map(
          (limitation) => `${limitation.text}${citeMarkers(limitation.evidence_refs)}`
        ),
        "Recorded resolution is a saved workflow action; observed recovery is a successful monitored response. Neither establishes causation. Source access and retention can change after PDF creation."
      ];
      for (const line of footerLines) paragraph(line, 8.5, PALETTE.secondary);
      if (unsupported.size) {
        paragraph(
          `Unsupported characters are represented by Unicode code points: ${[...unsupported].sort().join(", ")}. The HTML report retains the original text.`,
          8,
          PALETTE.muted
        );
      }
      paragraph(
        `Report expires ${reportTimeLabel(doc.report.expires_at)}. Version ${doc.version}, template ${doc.template_version}.`,
        8,
        PALETTE.muted
      );

      // === RUNNING HEADERS & FOOTERS ===
      const range = pdf.bufferedPageRange();
      const headerLabel = pdfSafe(
        `${text(doc.name).slice(0, 64)}  ·  ${reportPeriodLabel(facts.period)}`
      );
      for (let index = range.start; index < range.start + range.count; index++) {
        pdf.switchToPage(index);
        const top = pdf.page.margins.top;
        const bottom = pdf.page.margins.bottom;
        pdf.page.margins.top = 0;
        pdf.page.margins.bottom = 0;

        if (index > range.start) {
          pdf.fontSize(7.5).fillColor(PALETTE.muted);
          write(headerLabel, MARGIN, 22, { width, lineGap: 0 });
          pdf
            .moveTo(MARGIN, 36)
            .lineTo(MARGIN + width, 36)
            .lineWidth(0.5)
            .strokeColor(PALETTE.border)
            .stroke();
        }

        pdf
          .moveTo(MARGIN, pdf.page.height - 38)
          .lineTo(MARGIN + width, pdf.page.height - 38)
          .lineWidth(0.5)
          .strokeColor(PALETTE.border)
          .stroke();
        pdf
          .font("Report")
          .fontSize(8)
          .fillColor(PALETTE.muted)
          .text(`DebugBundle · ${index + 1} / ${range.count}`, MARGIN, pdf.page.height - 30, {
            lineBreak: false,
            width
          });

        pdf.page.margins.top = top;
        pdf.page.margins.bottom = bottom;
      }
      pdf.end();
    } catch (cause) {
      pdf.destroy();
      reject(new Error("report_pdf_render_failed", { cause }));
    }
  });
}
