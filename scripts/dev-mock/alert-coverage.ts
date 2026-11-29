import { AlertSchema } from "../../packages/alert-client/src/index.js";
import type {
  AlertCoverage,
  AlertCoverageQuery
} from "../../packages/shared-types/src/alert-coverage.js";
import {
  combineNotificationPolicies,
  resolveNotificationPolicy,
  type NotificationPreferences
} from "../../packages/shared-types/src/notification-preferences.js";
import { matchesSeverityLifecycleScope } from "../../packages/storage/src/alert-lifecycle.js";
import { assertAlertOutboundTarget } from "../../packages/storage/src/alert-outbound-guard.js";
import { severityToRank } from "../../packages/storage/src/metadata-incident-shared.js";
import type { MockRecord } from "./fixtures.js";

export const demoService = {
  service_id: "svc_123",
  name: "saycheese-frontend",
  environment: "production"
};
const rank = { unconfigured: 0, off: 1, paused: 2, unknown: 3, configured: 4 };

/** Only inspect the simulator's rule and preference state. Previewing never delivers an alert. */
export function previewAlertCoverage(
  rules: MockRecord[],
  projectId: string,
  email: string,
  query: AlertCoverageQuery,
  read: (who: "personal" | "shared", id: string | null) => NotificationPreferences,
  hasSlackDestination: (projectId: string, id: string) => boolean
): AlertCoverage {
  const empty = {
    email: "unconfigured",
    slack: "unconfigured",
    discord: "unconfigured",
    webhook: "unconfigured"
  } as const;
  const result: AlertCoverage = {
    complete: true,
    new_incident: { ...empty },
    incident_regressed: { ...empty }
  };
  const now = new Date();
  for (const row of rules) {
    if (row["project_id"] !== projectId || !row["is_enabled"]) continue;
    const parsed = AlertSchema.safeParse(row);
    if (!parsed.success) {
      result.complete = false;
      continue;
    }
    const rule = parsed.data;
    if (
      rule.environments?.length &&
      (query.environment === "unknown" || !rule.environments.includes(query.environment))
    )
      continue;
    if (
      rule.service_id &&
      !(
        rule.service_id === demoService.service_id &&
        query.service === demoService.name &&
        query.environment === demoService.environment
      )
    )
      continue;
    if (rule.severity_min && severityToRank(query.severity) < severityToRank(rule.severity_min))
      continue;
    const channel = rule.channel;
    const ownEmail =
      channel === "email" && String(rule.config["to"]).trim().toLowerCase() === email.toLowerCase();
    const policy = (who: "personal" | "shared") =>
      resolveNotificationPolicy({
        account: read(who, null),
        project: read(who, projectId),
        channel,
        now,
        health: query.availability === "true"
      });
    const shared = policy("shared");
    const decision = ownEmail ? combineNotificationPolicies(shared, policy("personal")) : shared;
    let status: keyof typeof rank = "configured";
    if (decision.mode === "off") status = decision.reason.endsWith("_paused") ? "paused" : "off";
    else if (channel === "email") status = ownEmail ? "configured" : "unknown";
    else if (channel === "slack" && typeof rule.config["slack_destination_id"] === "string")
      status = hasSlackDestination(projectId, rule.config["slack_destination_id"])
        ? "configured"
        : "unknown";
    else {
      try {
        assertAlertOutboundTarget(
          String(rule.config[channel === "webhook" ? "target_url" : "webhook_url"])
        );
      } catch {
        status = "unknown";
      }
    }
    for (const event of ["new_incident", "incident_regressed"] as const) {
      const matches =
        rule.condition_type === event ||
        (rule.condition_type === "severity_threshold" &&
          matchesSeverityLifecycleScope({
            scope: rule.severity_lifecycle_scope,
            lifecycleEvent: event
          }));
      if (matches && rank[status] > rank[result[event][channel]]) result[event][channel] = status;
    }
  }
  return result;
}
