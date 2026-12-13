import { Link } from "react-router-dom";
import {
  describeSecurityFinding,
  securityFindingTitle,
  type SecurityAlertDeliveryStatus,
  type SecurityFinding,
  type SecurityFindingStatus,
  type SecurityOverview,
  type SecuritySeverity
} from "../../../../../packages/shared-types/src/security-events.js";
import { Badge } from "../ui/badge.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card.js";
import { Notice } from "../ui/notice.js";
import { MetadataSeparator } from "./metadata-separator.js";

export function findingOrigin(f: Pick<SecurityFinding, "name">): string {
  if (f.name.startsWith("request.")) return "Captured requests";
  return f.name === "framework.decision" ? "Framework decision" : "Server decision";
}

export function findingLabel(f: Pick<SecurityFinding, "name" | "action">): string {
  return securityFindingTitle(f);
}

export const securitySeverityVariant: Record<
  SecuritySeverity,
  "destructive" | "warning" | "secondary"
> = {
  critical: "destructive",
  high: "destructive",
  medium: "warning",
  low: "secondary"
};

export const securityStatusVariant: Record<
  SecurityFindingStatus,
  "warning" | "success" | "secondary" | "outline"
> = {
  open: "warning",
  resolved: "success",
  snoozed: "secondary",
  expected: "outline"
};

export const securityStatusLabel: Record<SecurityFindingStatus, string> = {
  open: "Open",
  resolved: "Resolved",
  snoozed: "Snoozed",
  expected: "Expected"
};

export function securityAlertStatusLabel(status: SecurityAlertDeliveryStatus): string {
  switch (status) {
    case "delivered":
      return "Alert delivered";
    case "daily":
      return "Queued for daily summary";
    case "pending":
      return "Alert pending";
    case "suppressed":
      return "Alert suppressed";
    case "limited":
      return "Alert allowance reached";
    case "failed":
      return "Alert delivery failed";
    case "none":
      return "No matching alert rule";
  }
}

export function coverageSummary(policy: NonNullable<SecurityOverview["request_coverage"]>): string {
  return Object.entries(policy.statuses)
    .map(([status, state]) => `${status} ${state.replaceAll("_", " ")}`)
    .join(", ");
}

function formatTimestamp(value: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

export function SecurityInvestigationDetails({
  detail,
  projectPath
}: {
  detail: SecurityFinding;
  projectPath: string;
}): JSX.Element {
  const evidence = detail.investigation;

  return (
    <div className="space-y-4 md:space-y-6">
      {detail.source_revoked ? (
        <Notice tone="warning" title="Source revoked">
          The server source that reported this finding has been revoked. Review the historical
          counts before relying on them.
        </Notice>
      ) : null}

      {detail.status === "snoozed" && detail.snoozed_until ? (
        <Notice tone="info" title="Finding snoozed">
          Notifications are muted until {formatTimestamp(detail.snoozed_until)}. If the pattern
          keeps recurring after the snooze window ends, it will return to Open.
        </Notice>
      ) : null}

      {detail.status === "expected" ? (
        <Notice tone="info" title="Marked expected">
          Routine recurrences matching the same trigger reasons stay quiet. If a new or higher-risk
          trigger reason appears, this finding will reopen automatically.
        </Notice>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Latest 5m burst"
          value={detail.total.toLocaleString()}
          detail={
            detail.distinct_count > 0
              ? `${detail.distinct_count} distinct · peak ${detail.largest}`
              : "Total matched reports"
          }
        />
        <MetricCard
          label="Episodes"
          value={detail.episode_count.toLocaleString()}
          detail={
            detail.recurred_at
              ? `Last recurred ${formatTimestamp(detail.recurred_at)}`
              : `First seen ${formatTimestamp(detail.first_at)}`
          }
        />
        <MetricCard
          label="Last matched"
          value={formatTimestamp(detail.last_at)}
          detail={`Window ended ${formatTimestamp(detail.window_end)}`}
        />
        <MetricCard
          label="Alerting"
          value={securityAlertStatusLabel(detail.alert_delivery_status)}
          detail={
            detail.alert_delivery_count > 0
              ? `${detail.alert_delivery_count} ${detail.alert_delivery_count === 1 ? "delivery" : "deliveries"} sent`
              : "Uses your project alert rules"
          }
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Summary and detection threshold</CardTitle>
          <CardDescription>
            {findingOrigin(detail)}
            <MetadataSeparator />
            {detail.service}
            <MetadataSeparator />
            {detail.environment}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p>{describeSecurityFinding(detail)}</p>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">Matched triggers:</span>
            {detail.reasons.map((reason) => (
              <Badge key={reason} variant="outline">
                {reason.replaceAll("_", " ")}
              </Badge>
            ))}
          </div>

          <p className="text-muted-foreground">
            {detail.name.startsWith("request.") ? (
              <>
                Automatic request rule: {detail.rule.repeat} reported responses
                {detail.rule.distinct
                  ? ` across at least ${detail.rule.distinct} probe categories`
                  : ""}
                .
                {detail.rule.sensitive
                  ? ` Sensitive sign-in or privileged route categories also qualify at ${detail.rule.sensitive.minimum}+ responses and ${detail.rule.sensitive.multiple}x the prior 5-minute window (minimum ${detail.rule.sensitive.prior_minimum} prior).`
                  : ""}
              </>
            ) : detail.name === "framework.decision" ? (
              <>Framework decision threshold: {detail.rule.repeat} reports in 5 minutes.</>
            ) : (
              <>
                Server decision threshold: {detail.rule.repeat} for one reference
                {detail.rule.spread
                  ? ` or ${detail.rule.spread} reports across at least ${detail.rule.distinct} accounts`
                  : ""}
                . Reference key version {detail.key_version}.
              </>
            )}
          </p>

          <dl className="grid grid-cols-1 gap-4 border-t pt-4 sm:grid-cols-2">
            <div className="space-y-1">
              <dt className="text-muted-foreground">Preceding deployment</dt>
              <dd className="font-medium">
                {detail.deployed_at
                  ? formatTimestamp(detail.deployed_at)
                  : "No matching preceding deployment"}
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-muted-foreground">Nearby incidents in this window</dt>
              <dd className="font-medium">
                {detail.nearby_incidents === null ? (
                  "Could not be verified"
                ) : detail.nearby_incidents > 0 ? (
                  <Link
                    className="underline underline-offset-4"
                    to={`${projectPath}/incidents?environment=${encodeURIComponent(detail.environment)}`}
                  >
                    {detail.nearby_incidents}{" "}
                    {detail.nearby_incidents === 1 ? "incident" : "incidents"} in{" "}
                    {detail.environment}
                  </Link>
                ) : (
                  "0 new or regressed incidents"
                )}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {evidence ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>First match for each trigger</CardTitle>
              <CardDescription>
                Recorded counts when each trigger reason first qualified for this finding.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {evidence.first_matches ? (
                <ul className="space-y-3">
                  {evidence.first_matches.map((m) => (
                    <li key={m.reason} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{m.reason.replaceAll("_", " ")}</span>
                        <span className="text-xs text-muted-foreground">
                          Ended {formatTimestamp(m.window_end)}
                        </span>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        {m.total} {evidence.count_unit.replaceAll("_", " ")}
                        {m.comparison
                          ? ` (${m.comparison.current} ${m.comparison.category.replace("_", "-")} vs ${m.comparison.previous} in the prior 5 minutes)`
                          : ""}
                        {detail.name === "auth.sign_in_failed"
                          ? ` across ${m.distinct_count} known accounts (peak ${m.largest})`
                          : ""}
                        {detail.name === "request.probe_pattern"
                          ? ` across ${m.distinct_count} probe categories`
                          : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">
                  Initial trigger counts are unavailable; review the latest window summary above.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>What to check</CardTitle>
              <CardDescription>
                Recommended investigation steps and current monitoring context.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <ul className="list-disc space-y-1.5 pl-5">
                {evidence.next_steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ul>

              <div className="space-y-2 border-t pt-4 text-muted-foreground">
                <div className="flex flex-wrap items-center gap-2">
                  <span>Source status:</span>
                  <Badge variant={evidence.current_source.enabled ? "success" : "secondary"}>
                    {evidence.current_source.enabled ? "Active" : "Paused"}
                  </Badge>
                  {evidence.current_source.limited ? (
                    <Badge variant="warning">Hourly limit reached</Badge>
                  ) : null}
                </div>
                {evidence.current_source.revision !== detail.revision ? (
                  <p>Monitoring settings changed since this finding first opened.</p>
                ) : null}
                {evidence.evidence_kind === "reported_http" ? (
                  <p>
                    {evidence.current_request_coverage ? (
                      <>
                        Capture policy ({evidence.current_request_coverage.preset}):{" "}
                        {coverageSummary(evidence.current_request_coverage)}.{" "}
                        <Link
                          className="text-foreground underline underline-offset-4"
                          to={`${projectPath}/settings`}
                        >
                          Manage capture policy
                        </Link>
                      </>
                    ) : (
                      "Current capture policy coverage could not be verified."
                    )}
                  </p>
                ) : null}
                {evidence.limitations.includes("unidentified_accounts_excluded") ? (
                  <p>Counts exclude sign-in attempts without a known account reference.</p>
                ) : null}
                <p>
                  <Link
                    className="text-foreground underline underline-offset-4"
                    to={`${projectPath}/alerts`}
                  >
                    Manage project alert rules
                  </Link>
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

function MetricCard({
  label,
  value,
  detail
}: {
  label: string;
  value: string;
  detail: string;
}): JSX.Element {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-lg font-semibold [overflow-wrap:anywhere]">{value}</CardTitle>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">{detail}</CardContent>
    </Card>
  );
}
