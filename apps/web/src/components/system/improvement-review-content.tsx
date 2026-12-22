import {
  ActivityIcon,
  CheckSquareIcon,
  ExternalLinkIcon,
  HeartPulseIcon,
  ShieldAlertIcon,
  SparklesIcon
} from "lucide-react";
import { Link } from "react-router-dom";
import type { ReviewPlanDocument } from "../../../../../packages/smart-improvements/src/review-planning-contract.js";
import type { ReportSemanticTone } from "../../../../../packages/smart-reports/src/report-presentation.js";
import { Badge } from "../ui/badge.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card.js";
import { CollapsibleCard } from "../ui/collapsible-card.js";
import { Notice } from "../ui/notice.js";
import {
  ReportKpiStrip,
  ReportPriorityCard,
  ReportToneBadge,
  type ReportKpiCardItem
} from "./report-visual-primitives.js";

const ACTION_LABELS = {
  investigate_failure: "Investigate failure",
  review_noise: "Review noise",
  improve_flow: "Improve flow",
  collect_evidence: "Collect evidence"
} as const;

const ACTION_TONES: Record<keyof typeof ACTION_LABELS, ReportSemanticTone> = {
  investigate_failure: "destructive",
  review_noise: "warning",
  improve_flow: "info",
  collect_evidence: "neutral"
};

const CONTROL_LABELS = {
  capture_policy: "Capture policy",
  capture_rules: "Capture rules",
  alert_delivery: "Alert delivery",
  improvement_detection: "Improvement sensitivity",
  temporary_diagnostics: "Temporary diagnostics",
  sdk_local: "SDK-local configuration"
} as const;

const EFFECT_LABELS = {
  accepted_events: "accepted event volume",
  incident_creation: "incident creation",
  notifications: "notifications",
  opportunities: "opportunity discovery",
  evidence: "diagnostic evidence"
} as const;

function severityTone(severity: string): ReportSemanticTone {
  switch (severity) {
    case "critical":
      return "destructive";
    case "high":
      return "warning";
    case "medium":
      return "info";
    default:
      return "neutral";
  }
}

/** Shared evidence presentation accepts only the closed saved artifact. Model
 * hypotheses remain labelled suggestions, separate from observed server facts. */
export function ImprovementReviewContent({ bundle }: { bundle: ReviewPlanDocument }): JSX.Element {
  const sources = new Map(bundle.facts.sources.map((source) => [source.ref, source]));
  const path = (ref: string): string | null => {
    const source = sources.get(ref);
    if (!source?.source_id) return null;
    const root = `/projects/${bundle.facts.project_id}`;
    return source.kind === "health"
      ? `${root}/health`
      : source.kind === "analytics"
        ? `${root}/analytics/opportunities/${source.source_id}`
        : `${root}/${source.kind === "incident" ? "incidents" : "improvements"}/${source.source_id}`;
  };

  const securityCount = bundle.security_recommendations?.length ?? 0;
  const actionCount =
    (bundle.context !== null && bundle.plans.length > 0
      ? bundle.plans.length
      : bundle.priorities.length) + securityCount;

  const healthAvailable = bundle.facts.health.coverage !== "unavailable";
  const failedChecks = Math.max(
    0,
    bundle.facts.health.total_checks - bundle.facts.health.successful_checks
  );

  const kpiCards: ReportKpiCardItem[] = [
    {
      id: "action-items",
      label: "Recommended actions",
      value: actionCount.toLocaleString(),
      detail:
        securityCount > 0
          ? `Includes ${securityCount} security ${securityCount === 1 ? "recommendation" : "recommendations"}`
          : actionCount === 0
            ? "No actions queued this week"
            : "Ordered by evidence impact",
      tone: securityCount > 0 ? "warning" : actionCount > 0 ? "info" : "positive",
      icon: CheckSquareIcon
    },
    {
      id: "sources",
      label: "Evidence signals",
      value: bundle.facts.sources.length.toLocaleString(),
      detail: bundle.guidance?.investigations.length
        ? `${bundle.guidance.investigations.length} AI investigation ${bundle.guidance.investigations.length === 1 ? "lead" : "leads"}`
        : "Retained project sources reviewed",
      tone: "neutral",
      icon: SparklesIcon
    },
    {
      id: "health",
      label: "Observed health checks",
      value: healthAvailable
        ? `${bundle.facts.health.successful_checks.toLocaleString()} / ${bundle.facts.health.total_checks.toLocaleString()}`
        : "Unavailable",
      detail: healthAvailable
        ? failedChecks > 0
          ? `${failedChecks.toLocaleString()} unsuccessful · ${bundle.facts.health.estimated_check_downtime_seconds.toLocaleString()}s est. downtime`
          : "All observed checks succeeded"
        : "Health totals unavailable",
      tone: !healthAvailable
        ? "neutral"
        : bundle.facts.health.total_checks > 0 &&
            failedChecks / bundle.facts.health.total_checks >= 0.05
          ? "destructive"
          : bundle.facts.health.total_checks > 0 &&
              failedChecks / bundle.facts.health.total_checks >= 0.01
            ? "warning"
            : failedChecks > 0 || bundle.facts.health.coverage === "partial"
              ? "neutral"
              : bundle.facts.health.total_checks > 0
                ? "positive"
                : "neutral",
      icon: HeartPulseIcon,
      badge:
        bundle.facts.health.coverage === "partial"
          ? { label: "Partial", tone: "warning" }
          : undefined
    },
    {
      id: "analytics",
      label: "Recorded sessions",
      value:
        bundle.facts.analytics.sessions === null
          ? "Unavailable"
          : bundle.facts.analytics.sessions.toLocaleString(),
      detail:
        bundle.facts.analytics.page_views === null
          ? "Page views unavailable"
          : `${bundle.facts.analytics.page_views.toLocaleString()} recorded page views`,
      tone: "neutral",
      icon: ActivityIcon,
      badge:
        bundle.facts.analytics.coverage === "partial"
          ? { label: "Partial", tone: "warning" }
          : undefined
    }
  ];

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ReportKpiStrip items={kpiCards} ariaLabel="Weekly review metrics" />

      <Notice
        tone={
          bundle.analysis === "available"
            ? "info"
            : bundle.analysis === "unavailable"
              ? "warning"
              : "info"
        }
        title={
          bundle.analysis === "no_data"
            ? "No retained evidence"
            : bundle.analysis === "no_change"
              ? "No new actionable evidence"
              : "Evidence-backed investigation"
        }
      >
        {bundle.analysis === "available"
          ? "Recorded evidence is accompanied by AI investigation suggestions. Hypotheses are unverified."
          : bundle.analysis === "no_data"
            ? "Available evidence does not support an improvement review. Missing observations are unknown."
            : bundle.analysis === "no_change"
              ? "No provider call was needed. Existing unresolved priorities and available observations remain below."
              : "Recorded evidence and deterministic priorities are available. AI guidance is unavailable; no automatic paid retry is made."}
      </Notice>

      {bundle.security_recommendations && bundle.security_recommendations.length > 0 ? (
        <Card role="region" aria-label="Preventative security recommendations">
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldAlertIcon aria-hidden="true" className="size-4 text-destructive" />
              <CardTitle>Preventative security recommendations</CardTitle>
            </div>
            <CardDescription>
              Proactive hardening checks derived from recorded security activity.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {bundle.security_recommendations.map((rec, index) => {
              const root = `/projects/${bundle.facts.project_id}`;
              const href =
                rec.link_target === "finding" && rec.finding_id
                  ? `${root}/security/${rec.finding_id}`
                  : rec.link_target === "capture_policy"
                    ? `${root}/settings`
                    : `${root}/security`;
              const linkLabel =
                rec.link_target === "finding"
                  ? "Open security finding"
                  : rec.link_target === "capture_policy"
                    ? "Review capture policy"
                    : "Open security tab";
              const tone = severityTone(rec.severity);
              return (
                <ReportPriorityCard
                  key={rec.ref}
                  rank={index + 1}
                  tone={tone}
                  badges={<ReportToneBadge tone={tone}>{rec.severity}</ReportToneBadge>}
                  title={<h4 className="text-sm font-semibold text-foreground">{rec.title}</h4>}
                  action={rec.action}
                  rationale={rec.reason}
                  footer={
                    <div className="flex flex-col gap-2">
                      <div className="rounded-md border bg-background px-3 py-2 text-xs text-muted-foreground">
                        <strong className="text-foreground">Verify:</strong> {rec.verification}
                      </div>
                      <div>
                        <Link
                          className="inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4 hover:opacity-80"
                          to={href}
                        >
                          {linkLabel}
                          <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
                        </Link>
                      </div>
                    </div>
                  }
                />
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      {bundle.context !== null && bundle.plans.length > 0 ? (
        <Card role="region" aria-label="Review next steps">
          <CardHeader>
            <CardTitle>Next steps</CardTitle>
            <CardDescription>
              Prioritized action steps with affected settings and verification checks.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {bundle.plans.map((plan, index) => {
              const tone = ACTION_TONES[plan.action];
              return (
                <ReportPriorityCard
                  key={plan.ref}
                  rank={index + 1}
                  tone={tone}
                  badges={
                    <ReportToneBadge tone={tone}>{ACTION_LABELS[plan.action]}</ReportToneBadge>
                  }
                  title={
                    <h4 className="text-sm font-semibold text-foreground">
                      {sources.get(plan.source_refs[0]!)?.title}
                    </h4>
                  }
                  action={plan.inspection}
                  rationale={plan.reason}
                  footer={
                    <div className="flex flex-col gap-3">
                      {plan.controls.length > 0 ? (
                        <div className="flex flex-col gap-2">
                          {plan.controls.map((control) => (
                            <div
                              key={control.control}
                              className="flex flex-col gap-1 rounded-md border bg-background p-3 text-sm"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-medium text-foreground">
                                  {CONTROL_LABELS[control.control]}
                                </span>
                                <Badge variant="outline" className="font-normal">
                                  Configuration control
                                </Badge>
                              </div>
                              <p className="text-xs text-muted-foreground">
                                Affects:{" "}
                                {control.effects.map((effect) => EFFECT_LABELS[effect]).join(", ")}.
                              </p>
                              <p className="text-sm text-foreground">{control.check}</p>
                              <p className="text-xs text-muted-foreground">
                                {control.verification}
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : null}

                      <div className="rounded-md border bg-background px-3 py-2 text-xs text-muted-foreground">
                        <strong className="text-foreground">Verify:</strong> {plan.verification}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-muted-foreground">Sources:</span>
                        {plan.source_refs.map((ref) => {
                          const href = path(ref);
                          const label = sources.get(ref)?.title ?? ref;
                          return href ? (
                            <Link
                              key={ref}
                              className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-0.5 font-medium underline-offset-4 hover:underline"
                              to={href}
                            >
                              {label}
                              <ExternalLinkIcon aria-hidden="true" className="size-3" />
                            </Link>
                          ) : (
                            <Badge key={ref} variant="outline">
                              {label}
                            </Badge>
                          );
                        })}
                      </div>
                    </div>
                  }
                />
              );
            })}
          </CardContent>
        </Card>
      ) : bundle.priorities.length > 0 ? (
        <Card role="region" aria-label="Review priorities">
          <CardHeader>
            <CardTitle>Priorities to investigate</CardTitle>
            <CardDescription>
              Deterministic weekly priorities ranked by impact and observation history.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {bundle.priorities.map((priority, index) => {
              const source = sources.get(priority.source_ref)!;
              const href = path(priority.source_ref);
              const tone: ReportSemanticTone =
                source.kind === "incident"
                  ? "warning"
                  : source.kind === "health"
                    ? "destructive"
                    : "info";
              return (
                <ReportPriorityCard
                  key={priority.source_ref}
                  rank={index + 1}
                  tone={tone}
                  badges={
                    <>
                      <ReportToneBadge tone={tone}>{source.kind}</ReportToneBadge>
                      {source.count !== null ? (
                        <Badge variant="outline" className="tabular-nums">
                          Lifetime observations: {source.count.toLocaleString()}
                        </Badge>
                      ) : null}
                    </>
                  }
                  title={
                    <h4 className="text-sm font-semibold">
                      {href ? (
                        <Link className="underline underline-offset-4 hover:opacity-80" to={href}>
                          {source.title}
                        </Link>
                      ) : (
                        source.title
                      )}
                    </h4>
                  }
                  action={priority.check}
                  rationale={source.observation}
                />
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      {bundle.guidance?.investigations.length ? (
        <Card role="region" aria-label="Suggested investigations">
          <CardHeader>
            <CardTitle>AI investigation suggestions</CardTitle>
            <CardDescription>
              Unverified hypotheses paired with concrete checks against retained evidence.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {bundle.guidance.investigations.map((item, index) => (
              <ReportPriorityCard
                key={index}
                rank={index + 1}
                tone="info"
                badges={<Badge variant="secondary">AI suggestion · Unverified</Badge>}
                title={<h4 className="text-sm font-semibold text-foreground">{item.title}</h4>}
                rationale={
                  item.hypothesis ? (
                    <span>
                      <strong className="text-foreground">Hypothesis:</strong> {item.hypothesis}
                    </span>
                  ) : undefined
                }
                footer={
                  <div className="flex flex-col gap-2">
                    <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
                      {item.checks.map((check) => (
                        <li key={check}>{check}</li>
                      ))}
                    </ul>
                    <p className="text-xs text-muted-foreground">
                      Evidence:{" "}
                      {item.evidence_refs.map((ref) => sources.get(ref)?.title ?? ref).join("; ")}
                    </p>
                  </div>
                }
              />
            ))}
          </CardContent>
        </Card>
      ) : null}

      <CollapsibleCard
        title="Coverage and limits"
        description="Data coverage, snapshot semantics, and verification safeguards."
        defaultOpen
        contentClassName="flex flex-col gap-3 text-sm"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {bundle.context !== null ? (
            <Badge variant="outline">Config: {bundle.context.configuration.coverage}</Badge>
          ) : null}
          <Badge variant="outline">Analytics: {bundle.facts.analytics.coverage}</Badge>
          <Badge variant="outline">Health: {bundle.facts.health.coverage}</Badge>
        </div>
        {bundle.context !== null ? (
          <p className="text-muted-foreground">
            Configuration coverage: {bundle.context.configuration.coverage}. Settings are dated
            snapshots. SDK-local filters have not been inspected. Fewer notifications, incidents and
            accepted events are different outcomes. Recheck current settings before changing them.
          </p>
        ) : null}
        <p className="text-muted-foreground">
          Analytics coverage: {bundle.facts.analytics.coverage}. Health coverage:{" "}
          {bundle.facts.health.coverage}. Source links depend on current access and retention.
        </p>
        <p className="text-foreground">
          Recorded analytics:{" "}
          {bundle.facts.analytics.sessions === null
            ? "sessions unavailable"
            : `${bundle.facts.analytics.sessions.toLocaleString()} sessions`}
          ;{" "}
          {bundle.facts.analytics.page_views === null
            ? "page views unavailable"
            : `${bundle.facts.analytics.page_views.toLocaleString()} page views`}
          .
          {healthAvailable
            ? ` Monitored health: ${bundle.facts.health.successful_checks.toLocaleString()} successful of ${bundle.facts.health.total_checks.toLocaleString()} checks; ${bundle.facts.health.estimated_check_downtime_seconds.toLocaleString()} estimated check downtime seconds.`
            : " Monitored health totals unavailable."}
        </p>
        {bundle.facts.limitations.length > 0 ? (
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            {bundle.facts.limitations.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        ) : null}
      </CollapsibleCard>
    </div>
  );
}
