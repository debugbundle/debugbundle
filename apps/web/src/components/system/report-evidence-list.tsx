import { MetadataSeparator } from "./metadata-separator.js";
import type {
  ReportModelEvidence,
  ReportModelFacts
} from "../../../../../packages/smart-reports/src/model-evidence.js";
import {
  reportEvidenceTypeLabel,
  reportSeverityLabel,
  reportSeverityTone,
  reportStatusLabel,
  reportStatusTone,
  type ReportCitationIndex
} from "../../../../../packages/smart-reports/src/report-presentation.js";
import { Badge } from "../ui/badge.js";
import { ReportToneBadge } from "./report-visual-primitives.js";

export function ReportEvidenceList({
  items,
  projects,
  emptyMessage = "No items recorded in this category for this period.",
  citations
}: {
  items: ReportModelEvidence[];
  projects: ReportModelFacts["projects"];
  emptyMessage?: string;
  citations?: ReportCitationIndex | undefined;
}): JSX.Element {
  return items.length ? (
    <ul className="flex flex-col divide-y">
      {items.map((item) => (
        <li key={item.ref} className="flex min-w-0 flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center gap-1.5">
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
              {projects.find((project) => project.ref === item.project_ref)?.name}
            </span>
          </div>
          <div className="flex min-w-0 flex-wrap items-baseline gap-1.5">
            <a
              className="min-w-0 break-words text-sm font-medium underline underline-offset-4 hover:opacity-80"
              href={`#ref-${item.ref}`}
            >
              {item.title}
            </a>
            {citations ? <ReportReferences values={[item.ref]} citations={citations} /> : null}
          </div>
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-sm text-muted-foreground">{emptyMessage}</p>
  );
}

export function ReportReferences({
  values,
  citations
}: {
  values: string[];
  citations?: ReportCitationIndex | undefined;
}): JSX.Element | null {
  if (values.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1 align-baseline text-xs text-muted-foreground">
      {values.map((value, index) => {
        const marker = citations ? citations.markerFor(value) : value;
        const humanLabel = citations ? citations.labelFor(value) : `Evidence ${value}`;
        const link = (
          <a
            className="inline-flex items-center rounded border bg-muted/60 px-1.5 py-0.25 text-[11px] font-medium tabular-nums text-muted-foreground no-underline transition-colors hover:border-foreground/40 hover:text-foreground"
            href={`#ref-${value}`}
            aria-label={`Evidence ${value}`}
            title={humanLabel}
          >
            {marker}
          </a>
        );
        if (!citations) {
          return (
            <span key={value}>
              {index ? <MetadataSeparator /> : " "}
              {link}
            </span>
          );
        }
        return <span key={value}>{link}</span>;
      })}
    </span>
  );
}
