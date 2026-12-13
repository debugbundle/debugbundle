import type { AlertCoverage, AlertCoverageQuery } from "../../shared-types/src/alert-coverage.js";
import { NOTIFICATION_CHANNELS } from "../../shared-types/src/notification-preferences.js";
import { assertAlertOutboundTarget } from "./alert-outbound-guard.js";
import { readMatchingAlertCandidates } from "./alert-delivery-store.js";
import type { AlertRuleForDelivery, Queryable } from "./types.js";
import type { NotificationPreferencesStore } from "./notification-preferences-store.js";
import type { SlackDestinationStore } from "./slack-destination-store.js";

type Lifecycle = "new_incident" | "incident_regressed";
type CoverageStatus = AlertCoverage[Lifecycle][AlertRuleForDelivery["channel"]];
const STATUS_RANK: Record<CoverageStatus, number> = {
  unconfigured: 0,
  off: 1,
  paused: 2,
  unknown: 3,
  configured: 4
};

function statusMap(initial: CoverageStatus): AlertCoverage[Lifecycle] {
  return { email: initial, slack: initial, discord: initial, webhook: initial };
}

type AlertCoverageInput = AlertCoverageQuery & {
  project_id: string;
  organization_id: string;
  viewer_email?: string;
  original_service_only?: boolean;
};

export function createAlertCoverageReader(
  db: Queryable,
  preferences: Pick<NotificationPreferencesStore, "decide">,
  slack: Pick<SlackDestinationStore, "getSlackDestinationForOrganization">
): (input: AlertCoverageInput) => Promise<AlertCoverage> {
  return async function readCoverage(input: AlertCoverageInput): Promise<AlertCoverage> {
    // A draft may name a service retained from a merged project. Resolve its
    // saved physical identity without the observation write used on check save.
    const service =
      input.service === ""
        ? null
        : await db.query<{ input_name: string; origin_project_id: string }>(
            `SELECT d.input_name,d.origin_project_id
       FROM service_project_aliases a JOIN service_definitions d ON d.id = a.service_definition_id
       WHERE a.project_id=$1 AND a.name=$2 AND d.origin_project_id=ANY(debugbundle_project_origins($1::uuid))`,
            [input.project_id, input.service]
          );
    const target = service?.rows[0];
    // Private route watches evaluate literal inputs only within the original project.
    // The usual alert editor may intentionally follow aliases across a consolidation.
    if (
      input.original_service_only &&
      target &&
      (target.origin_project_id !== input.project_id || target.input_name !== input.service)
    ) {
      return {
        complete: false,
        new_incident: statusMap("unknown"),
        incident_regressed: statusMap("unknown")
      };
    }
    const project_id = target?.origin_project_id ?? input.project_id;
    const service_name = target?.input_name ?? (input.service || "availability");
    const now = new Date();
    const policyCache = new Map<string, Promise<CoverageStatus>>();
    const slackCache = new Map<string, Promise<boolean>>();

    async function destinationStatus(rule: AlertRuleForDelivery): Promise<CoverageStatus> {
      const email = rule.config["to"];
      const viewerIsRecipient =
        typeof email === "string" &&
        email.trim().toLowerCase() === input.viewer_email?.trim().toLowerCase();
      const policyKey = rule.channel + (viewerIsRecipient ? ":personal" : "");
      let policy = policyCache.get(policyKey);
      if (policy === undefined) {
        policy = preferences
          .decide({
            project_id,
            channel: rule.channel,
            ...(viewerIsRecipient && typeof email === "string" ? { recipient: email } : {}),
            availability_preview: input.availability === "true",
            now
          })
          .then((decision): CoverageStatus => {
            if (decision.mode === "off") {
              return decision.reason === "account_paused" || decision.reason === "project_paused"
                ? "paused"
                : "off";
            }
            return "configured";
          });
        policyCache.set(policyKey, policy);
      }
      const state = await policy;
      if (state !== "configured") return state;
      if (rule.channel === "email") return viewerIsRecipient ? "configured" : "unknown";
      const slackId = rule.config["slack_destination_id"];
      if (rule.channel === "slack" && typeof slackId === "string") {
        let destination = slackCache.get(slackId);
        if (destination === undefined) {
          destination = slack
            .getSlackDestinationForOrganization({
              organization_id: input.organization_id,
              slack_destination_id: slackId
            })
            .then((record) => record?.is_active === true);
          slackCache.set(slackId, destination);
        }
        return (await destination) ? "configured" : "unknown";
      }
      const url = rule.config[rule.channel === "webhook" ? "target_url" : "webhook_url"];
      try {
        if (typeof url !== "string") return "unknown";
        assertAlertOutboundTarget(url);
        return "configured";
      } catch {
        return "unknown";
      }
    }

    const result = {
      complete: true,
      new_incident: statusMap("unconfigured"),
      incident_regressed: statusMap("unconfigured")
    };
    for (const lifecycle_event of ["new_incident", "incident_regressed"] as const) {
      const candidates = await Promise.all(
        ([lifecycle_event, "severity_threshold"] as const).map((condition_type) =>
          readMatchingAlertCandidates(
            db,
            {
              project_id,
              service_name,
              environment: input.environment,
              severity: input.severity,
              lifecycle_event,
              condition_type
            },
            25
          )
        )
      );
      const truncated = candidates.some((page) => page.truncated);
      if (truncated) result.complete = false;
      const rules = candidates.flatMap((page) => page.alerts);
      for (const channel of NOTIFICATION_CHANNELS) {
        let status: CoverageStatus = truncated ? "unknown" : "unconfigured";
        for (const rule of rules) {
          if (rule.channel !== channel || status === "configured") continue;
          const candidate = await destinationStatus(rule);
          if (STATUS_RANK[candidate] > STATUS_RANK[status]) status = candidate;
        }
        result[lifecycle_event][channel] = status;
      }
    }
    return result;
  };
}
