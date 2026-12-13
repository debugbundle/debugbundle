import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { assembleReportFacts } from "../../../packages/smart-reports/src/report-facts.js";
import { lastCompletedReportPeriod } from "../../../packages/smart-reports/src/report-period.js";
import {
  legacyReportDocument,
  ReportDocumentSchema,
  v2ReportDocument
} from "../../../packages/smart-reports/src/report-document.js";
import { renderReportHtml } from "../../../packages/smart-reports/src/report-html.js";
import { renderSmartReportEmail } from "../../../packages/email/src/smart-report-email.js";
import { projectOpenAiReportDocument } from "../../../packages/mcp-core/src/openai-report-contract.js";
import { buildReportModelRequest } from "../../../packages/smart-reports/src/model-request.js";

function buildReportDoc(privacyMode: "full" | "restricted", includeSecurity: boolean) {
  const organization_id = randomUUID();
  const definition_id = randomUUID();
  const project_id = randomUUID();
  const finding_id = randomUUID();
  const period = lastCompletedReportPeriod("weekly", "2026-12-08T01:00:00.000Z");
  const emptyLifecycle = [
    {
      project_id,
      incidents: { opened: 1, reopened: 0, resolution_events: 1, distinct_resolved: 1, regressed: 0 },
      improvements: {
        opened: 0,
        restored: 0,
        snoozed: 0,
        resolution_events: 0,
        distinct_resolved: 0
      },
      coverage: {
        complete: true,
        missing_days: 0,
        collected_from: "2026-01-01T00:00:00.000Z",
        bounded_from: "2026-01-01T00:00:00.000Z"
      }
    }
  ];
  const emptyState = {
    sources: [],
    known_sources: 0,
    open_high_incidents: 0,
    open_critical_incidents: 0,
    complete: true
  };
  const emptyAvail = {
    total_checks: 0,
    successful_checks: 0,
    estimated_check_downtime_seconds: 0,
    complete: true,
    collected_from: null
  };
  const emptyAnalytics = {
    coverage: "unavailable" as const,
    sessions: null,
    page_views: null,
    daily_active_visitor_days: null,
    notes: []
  };
  const report = assembleReportFacts({
    organization_id,
    definition_id,
    scope: [{ project_id, origin_project_ids: [project_id] }],
    period,
    cutoff_at: "2026-12-08T01:00:00.000Z",
    privacy_mode: privacyMode,
    views: [
      {
        project_id,
        name: "Acme Billing",
        current_lifecycle: emptyLifecycle,
        previous_lifecycle: emptyLifecycle,
        current_state: emptyState,
        previous_state: emptyState,
        cutoff_state: emptyState,
        current_availability: emptyAvail,
        previous_availability: emptyAvail,
        current_analytics: emptyAnalytics,
        previous_analytics: emptyAnalytics,
        source_text: [],
        ...(includeSecurity
          ? {
              security: {
                new_findings: { current: 3, previous: 1 },
                recurring_episodes: { current: 2, previous: 0 },
                resolved_findings: { current: 1, previous: 1 },
                open_high_or_critical: 2,
                open_total: 3,
                findings: [
                  {
                    finding_id,
                    severity: "critical" as const,
                    status: "open" as const,
                    title: "Revoked credential used",
                    service: "billing-api",
                    environment: "production",
                    episode_count: 2,
                    total: 4,
                    last_at: "2026-12-07T18:00:00.000Z"
                  }
                ]
              }
            }
          : {})
      }
    ]
  });
  return {
    finding_id,
    doc: ReportDocumentSchema.parse({
      version: 2,
      template_version: 1,
      run_id: randomUUID(),
      name: "Weekly Operations",
      report,
      narrative: null,
      analysis: {
        status: "not_requested",
        reason: null,
        model: null,
        request_sha256: null
      }
    })
  };
}

describe("Reports and Smart Reports security integration", () => {
  it("omits security section when a project has no security activity", () => {
    const { doc } = buildReportDoc("full", false);
    expect(doc.report.security).toBeUndefined();
    const html = renderReportHtml(doc);
    expect(html).not.toContain("Application security");
  });

  it("includes security trends in HTML/email, preserves strict v1/v2/OpenAI compatibility, and masks restricted mode", () => {
    const { doc } = buildReportDoc("full", true);
    expect(doc.report.security?.findings[0]).toMatchObject({
      ref: "s1",
      severity: "critical",
      title: "Revoked credential used",
      service: "billing-api"
    });

    // HTML & email render security section cleanly.
    const html = renderReportHtml(doc, { available_source_refs: ["s1"] });
    expect(html).toContain("Application security");
    expect(html).toContain("Revoked credential used");
    expect(html).toContain("/sources/s1");

    const email = renderSmartReportEmail({ document: doc, appBaseUrl: "https://app.example.test" });
    expect(email.text).toContain("Application security");
    expect(email.text).toContain("Revoked credential used");

    // v1, v2, and OpenAI projections strip additive security fields cleanly.
    expect(legacyReportDocument(doc).report.security).toBeUndefined();
    expect(v2ReportDocument(doc).report.security).toBeUndefined();
    const openAi = projectOpenAiReportDocument(doc);
    expect(openAi).not.toHaveProperty("security");

    // Restricted mode masks service, environment, and specific title in both document and AI prompt.
    const { doc: restrictedDoc } = buildReportDoc("restricted", true);
    expect(restrictedDoc.report.security?.findings[0]).toMatchObject({
      title: "critical open security finding",
      service: null,
      environment: null
    });
    const req = buildReportModelRequest({
      model: "gpt-6.1-terra",
      facts: restrictedDoc.report.facts,
      security: restrictedDoc.report.security,
      identities: ["Acme Billing", "billing-api"]
    });
    expect(req.body).toContain("security_summary");
    expect(req.body).not.toContain("billing-api");
    expect(req.body).not.toContain("Revoked credential used");
  });
});
