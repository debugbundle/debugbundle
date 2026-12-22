import type { ReportDocument } from "../../smart-reports/src/report-document.js";

/** Sample ReportDocument used by the local system-email review surface. */
export function buildSampleSmartReportPreviewDocument(): ReportDocument {
  const orgId = "11111111-1111-4111-8111-111111111111";
  const runId = "22222222-2222-4222-8222-222222222222";
  const projectId = "33333333-3333-4333-8333-333333333333";
  return {
    version: 1,
    template_version: 1,
    run_id: runId,
    name: "Monthly Reliability Review",
    report: {
      version: 1,
      organization_id: orgId,
      definition_id: "66666666-6666-4666-8666-666666666666",
      expires_at: "2026-08-30T00:00:00.000Z",
      scope: [{ project_id: projectId, origin_project_ids: [projectId] }],
      sources: [
        {
          ref: "s1",
          project_id: projectId,
          origin_project_id: projectId,
          source_type: "incident",
          source_id: "44444444-4444-4444-8444-444444444444",
          retained: true,
          text_available: true,
          text_expires_at: "2026-08-30T00:00:00.000Z"
        },
        {
          ref: "s2",
          project_id: projectId,
          origin_project_id: projectId,
          source_type: "incident",
          source_id: "55555555-5555-4555-8555-555555555555",
          retained: true,
          text_available: false,
          text_expires_at: null
        }
      ],
      facts: {
        version: 1,
        privacy_mode: "full",
        cutoff_at: "2026-06-01T00:00:00.000Z",
        period: {
          kind: "monthly",
          starts_at: "2026-05-01T00:00:00.000Z",
          ends_at: "2026-06-01T00:00:00.000Z",
          duration_days: 31
        },
        previous_period: {
          kind: "monthly",
          starts_at: "2026-04-01T00:00:00.000Z",
          ends_at: "2026-05-01T00:00:00.000Z",
          duration_days: 30
        },
        projects: [
          {
            ref: "p1",
            name: "Checkout API",
            coverage_ref: "p1_coverage",
            coverage: {
              lifecycle: "complete",
              availability: "complete",
              analytics: "complete"
            },
            notes: []
          }
        ],
        metrics: [
          {
            ref: "p1_new",
            project_ref: "p1",
            key: "new_incidents",
            current: 6,
            previous: 10,
            unit: "count",
            current_complete: true,
            previous_complete: true,
            notes: [],
            comparison: {
              metric_semantics: "period_total",
              comparison_available: true,
              absolute_change: -4,
              percent_change: -40,
              current_per_day: 0.19,
              previous_per_day: 0.33,
              unequal_period_lengths: true,
              rate_direction: "decreased"
            }
          },
          {
            ref: "p1_resolved",
            project_ref: "p1",
            key: "distinct_resolved_incidents",
            current: 8,
            previous: 6,
            unit: "count",
            current_complete: true,
            previous_complete: true,
            notes: [],
            comparison: {
              metric_semantics: "period_total",
              comparison_available: true,
              absolute_change: 2,
              percent_change: 33.33,
              current_per_day: 0.26,
              previous_per_day: 0.2,
              unequal_period_lengths: true,
              rate_direction: "increased"
            }
          },
          {
            ref: "p1_open_crit",
            project_ref: "p1",
            key: "open_critical_incidents",
            current: 1,
            previous: 1,
            unit: "count",
            current_complete: true,
            previous_complete: true,
            notes: [],
            comparison: {
              metric_semantics: "snapshot",
              comparison_available: true,
              absolute_change: 0,
              percent_change: 0,
              current_per_day: null,
              previous_per_day: null,
              unequal_period_lengths: true,
              rate_direction: "unavailable",
              value_direction: "unchanged"
            }
          },
          {
            ref: "p1_open_high",
            project_ref: "p1",
            key: "open_high_incidents",
            current: 0,
            previous: 1,
            unit: "count",
            current_complete: true,
            previous_complete: true,
            notes: [],
            comparison: {
              metric_semantics: "snapshot",
              comparison_available: true,
              absolute_change: -1,
              percent_change: -100,
              current_per_day: null,
              previous_per_day: null,
              unequal_period_lengths: true,
              rate_direction: "unavailable",
              value_direction: "decreased"
            }
          },
          {
            ref: "p1_checks_total",
            project_ref: "p1",
            key: "total_checks",
            current: 1440,
            previous: 1400,
            unit: "count",
            current_complete: true,
            previous_complete: true,
            notes: []
          },
          {
            ref: "p1_checks_ok",
            project_ref: "p1",
            key: "successful_checks",
            current: 1438,
            previous: 1396,
            unit: "count",
            current_complete: true,
            previous_complete: true,
            notes: []
          }
        ],
        evidence: [
          {
            ref: "s1",
            project_ref: "p1",
            type: "incident",
            status: "open",
            severity: "critical",
            period_events: ["new"],
            first_seen_at: "2026-05-24T11:20:00.000Z",
            last_seen_at: "2026-05-31T18:45:00.000Z",
            title: "Stripe webhook signature verification timeout",
            context: "Observed intermittent 504 errors during peak settlement traffic."
          },
          {
            ref: "s2",
            project_ref: "p1",
            type: "incident",
            status: "resolved",
            severity: "high",
            period_events: ["resolved"],
            first_seen_at: "2026-05-03T08:00:00.000Z",
            last_seen_at: "2026-05-09T14:30:00.000Z",
            title: "Order confirmation worker queue stalled",
            context: null
          }
        ],
        selection_notes: []
      }
    },
    narrative: {
      version: 1,
      overview: {
        text: "Checkout API saw fewer new incidents per day and more recorded resolutions than the prior period, while a critical webhook timeout incident remains open.",
        evidence_refs: ["p1_new", "p1_resolved", "s1"]
      },
      highlights: [
        {
          kind: "happened",
          text: "A critical webhook timeout incident opened during the period and remained open at period end.",
          evidence_refs: ["s1"]
        },
        {
          kind: "recorded_resolution",
          text: "The order confirmation worker queue stall has a recorded resolution during the period.",
          evidence_refs: ["s2"]
        }
      ],
      priorities: [
        {
          title: "Resolve Stripe webhook signature verification timeout",
          action:
            "Inspect the retained incident bundle for timeout bottlenecks during settlement bursts.",
          rationale: "This critical incident remained open at the end of the report period.",
          evidence_refs: ["s1"]
        }
      ],
      limitations: [
        {
          text: "Monitored check counts reflect configured health probes and not total customer uptime.",
          evidence_refs: ["p1_coverage"]
        }
      ]
    },
    analysis: {
      status: "available",
      reason: null,
      model: "gemini-helium",
      request_sha256: "a".repeat(64)
    }
  };
}
