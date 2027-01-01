import { BundleV1Schema, type BundleV1 } from "../../packages/shared-types/src/index.js";
import checkout from "./checkout.json" with { type: "json" };
import sample from "./bundle.json" with { type: "json" };
import {
  buildMockBrowserResourceBundle,
  isMockBrowserResourceIncident
} from "./resource-preview.js";
import { checkoutId, storeEvents } from "./storefront.js";
import type { MockRecord } from "./fixtures.js";

/** Use the same evidence for detail, context, reproduction and rule suggestions. */
export function incidentBundle(row: MockRecord): BundleV1 {
  const id = String(row["incident_id"]);
  if (isMockBrowserResourceIncident(id)) return buildMockBrowserResourceBundle(row);
  const event = storeEvents.find((item) => item.id === id);
  const seen = String(row["last_seen_at"]);
  const bundle = structuredClone(id === checkoutId ? checkout : sample);
  const title = String(row["title"]).slice(0, 180);
  bundle.bundle_id = "bnd_" + id.slice(0, 8);
  bundle.captured_at = seen;
  bundle.project.id = String(row["project_id"]);
  bundle.project.slug = String(row["project_name"]).toLowerCase().replaceAll(" ", "-");
  if (typeof row["service_id"] === "string") bundle.service.id = row["service_id"];
  bundle.service.name = String(row["service_name"]);
  bundle.signal.first_seen_at = String(row["first_seen_at"]);
  bundle.signal.last_seen_at = seen;
  bundle.signal.occurrence_count = Number(row["occurrence_count"]);
  bundle.signal.fingerprint = String(row["fingerprint"]);
  bundle.signal.severity = bundle.summary.severity = String(row["severity"]);
  bundle.summary.title = bundle.summary.error_message = bundle.context.error.message = title;
  bundle.metadata.created_at = bundle.metadata.updated_at = seen;
  bundle.impact.affected_requests_estimate = Number(row["occurrence_count"]);
  if (bundle.context.deploy && bundle.context.logs) {
    bundle.context.deploy.deployed_at = new Date(Date.parse(seen) - 37 * 60000).toISOString();
    bundle.context.logs.items[0]!.timestamp = new Date(Date.parse(seen) - 100).toISOString();
  }
  const parsed = BundleV1Schema.parse(bundle);
  if (parsed.context.evidence) {
    const seenMs = Date.parse(seen);
    parsed.context.evidence.retained_event_count = Number(row["occurrence_count"]);
    parsed.context.evidence.retained_first_at = String(row["first_seen_at"]);
    parsed.context.evidence.retained_last_at = seen;
    const [excObs, probeObs, recObs] = parsed.context.evidence.observations;
    if (excObs) excObs.occurred_at = seen;
    if (probeObs) probeObs.occurred_at = new Date(seenMs - 50).toISOString();
    if (recObs) recObs.occurred_at = new Date(seenMs + 250).toISOString();
  }
  const firstRecoveryObs = parsed.context.recovery?.attempts[0]?.observations[0];
  if (firstRecoveryObs) {
    firstRecoveryObs.occurred_at = new Date(Date.parse(seen) + 250).toISOString();
  }
  const firstProbe = parsed.context.probe_data?.items[0];
  if (firstProbe) {
    firstProbe.timestamp = new Date(Date.parse(seen) - 50).toISOString();
  }
  if (!parsed.context.deploy || !parsed.context.logs) {
    if (event) {
      parsed.sdk = checkout.sdk;
      if (parsed.summary && parsed.context.error) {
        parsed.summary.error_type = parsed.context.error.name = "HttpError";
      }
      if (parsed.context.request) {
        parsed.context.request.method = event.method;
        parsed.context.request.path = parsed.context.request.route_template = event.path;
      }
      if (parsed.context.response) {
        parsed.context.response.status_code = event.httpStatus;
      }
      parsed.summary.description =
        event.method + " " + event.path + " returned HTTP " + event.httpStatus;
      parsed.summary.likely_cause = title;
      parsed.summary.recommended_action =
        "Check the response and recent changes to " + event.service + ".";
      parsed.summary.signals.new_deploy = false;
    }
  }
  return BundleV1Schema.parse(parsed);
}

export function incidentLogs(row: MockRecord, level: string | null) {
  const items = incidentBundle(row).context.logs?.items ?? [];
  return {
    logs: items
      .filter((item) => !level || level === item.level)
      .map((item) => ({
        event_id: "c2e98748-5f27-49a2-927a-6c8c3d5a992a",
        event_type: "log_event",
        occurred_at: item.timestamp,
        level: item.level,
        is_sampled: false
      })),
    next_cursor: null
  };
}
