import { useEffect, useState } from "react";
import {
  AlertCoverageSchema,
  type AlertCoverage
} from "../../../../../packages/shared-types/src/alert-coverage.js";
import { API_BASE, readJson } from "../../lib/api-client.js";
import { Button } from "../ui/button.js";
import { CollapsibleCard } from "../ui/collapsible-card.js";

const CHANNELS = { email: "Email", slack: "Slack", discord: "Discord", webhook: "Webhook" };
const STATUS = {
  configured: "Configured",
  paused: "Paused",
  off: "Off",
  unknown: "Could not verify",
  unconfigured: "No matching rule"
};

function summarizeCoverage(coverage: AlertCoverage): string {
  const newOutage = Object.values(coverage.new_incident);
  const repeatOutage = Object.values(coverage.incident_regressed);
  const coversNew = newOutage.includes("configured");
  const coversRepeat = repeatOutage.includes("configured");
  if (coversNew && coversRepeat) return "New and repeat outages covered";
  if (coversNew) return "New outage coverage confirmed";
  if (coversRepeat) return "Repeat outage coverage confirmed";
  const states = [...newOutage, ...repeatOutage];
  if (!coverage.complete || states.includes("unknown")) return "Some rules could not be verified";
  if (states.includes("paused")) return "Matching notifications are paused";
  if (states.includes("off")) return "Matching notifications are off";
  return "No rules match this check";
}

export function NotificationCoverage({
  projectId,
  environment,
  service,
  severity,
  setupAction
}: {
  projectId: string;
  environment: string;
  service: string;
  severity: "medium" | "high" | "critical";
  setupAction?: React.ReactNode;
}): JSX.Element {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    key: string;
    coverage: AlertCoverage | null;
  } | null>(null);
  const query = new URLSearchParams({ environment, service, severity, availability: "true" });
  const path = `/v1/projects/${encodeURIComponent(projectId)}/alert-coverage?${query}`;
  const key = `${path}:${attempt}`;
  useEffect(() => {
    const controller = new AbortController();
    async function load(): Promise<void> {
      try {
        const response = await fetch(`${API_BASE}${path}`, {
          credentials: "include",
          signal: controller.signal
        });
        const body = await readJson<{ coverage: unknown }>(response);
        const parsed = AlertCoverageSchema.safeParse(body.coverage);
        if (!controller.signal.aborted)
          setState({ key, coverage: parsed.success ? parsed.data : null });
      } catch {
        if (!controller.signal.aborted) setState({ key, coverage: null });
      }
    }
    const timer = window.setTimeout(() => void load(), 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [key, path]);
  const ready = state?.key === key;
  const coverage = ready ? state.coverage : null;
  const summary = !ready
    ? "Checking rules…"
    : !coverage
      ? "Could not check notification setup"
      : summarizeCoverage(coverage);
  return (
    <CollapsibleCard
      title="Notifications"
      description={<span aria-live="polite">{summary}</span>}
      className="w-full"
      contentClassName="@container flex flex-col items-start gap-4"
    >
      {!setupAction && (
        <p className="text-sm text-muted-foreground">
          Alerts use matching rules. Save the check, then review the rules and choose who should
          receive notifications.
        </p>
      )}
      {coverage ? (
        <div className="grid w-full gap-4 @lg:grid-cols-2 @lg:gap-6">
          {(
            [
              ["new_incident", "New outages"],
              ["incident_regressed", "Repeat outages"]
            ] as const
          ).map(([event, label]) => (
            <div key={event} className="flex min-w-0 flex-col gap-2">
              <h4 className="text-sm font-medium">{label}</h4>
              <dl className="flex flex-col gap-2 text-sm leading-5">
                {Object.entries(coverage[event]).map(([channel, value]) => (
                  <div key={channel} className="flex items-baseline justify-between gap-3">
                    <dt>{CHANNELS[channel as keyof typeof CHANNELS]}</dt>
                    <dd className="text-right text-muted-foreground">{STATUS[value]}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      ) : ready ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setAttempt((current) => current + 1)}
        >
          Retry
        </Button>
      ) : null}
      {coverage &&
      (!Object.values(coverage.new_incident).includes("configured") ||
        !Object.values(coverage.incident_regressed).includes("configured"))
        ? setupAction
        : null}
      <Button asChild variant="outline" size="sm">
        <a
          href={`/projects/${encodeURIComponent(projectId)}/alerts`}
          target="_blank"
          rel="noopener"
        >
          Review alert rules in a new tab
        </a>
      </Button>
    </CollapsibleCard>
  );
}
