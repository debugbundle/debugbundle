import {
  renderDailyIncidentDigestEmail,
  buildEmailBrandMarkUrl,
  type EmailTransport
} from "../../../packages/email/src/index.js";
import { shouldShowIncidentEmailNoiseHint } from "../../../packages/shared-types/src/index.js";
import { sanitizeTelemetry } from "../../../packages/redaction/src/index.js";
import type { DailyNotificationDelivery } from "../../../packages/storage/src/notification-delivery-service.js";

export function createDailyNotificationTransport(input: {
  emailTransport: EmailTransport | null;
  appBaseUrl?: string | null;
  emailAssetBaseUrl?: string | null;
}): (delivery: DailyNotificationDelivery) => Promise<void> {
  return async (delivery) => {
    if (input.emailTransport === null) throw new Error("notification_email_unavailable");
    const safe = sanitizeTelemetry(delivery.items);
    if (!safe.ok || !Array.isArray(safe.value)) throw new Error("notification_email_unsafe");
    const items = safe.value as DailyNotificationDelivery["items"];
    const alerts = items.map((item) => {
      const severity: "critical" | "high" | "medium" | "low" =
        item.severity === "critical" ||
        item.severity === "high" ||
        item.severity === "medium" ||
        item.severity === "low"
          ? item.severity
          : "high";
      return {
        incidentId: item.incident_id,
        projectName: item.project_name,
        conditionType: item.condition_type,
        summary: item.summary,
        serviceName: item.service_name,
        environment: item.environment,
        occurredAt: item.occurred_at,
        severity,
        ...(input.appBaseUrl
          ? { incidentUrl: `${input.appBaseUrl}/incidents/${encodeURIComponent(item.incident_id)}` }
          : {})
      };
    });
    const showNoiseHint = shouldShowIncidentEmailNoiseHint({
      mode: "daily_digest",
      incident_count: delivery.total_incident_count,
      severities: alerts.map((alert) => alert.severity),
      titles: alerts.map((alert) => alert.summary ?? ""),
      is_security_or_availability:
        alerts.length > 0 && alerts.every((alert) => alert.conditionType === "security_finding")
    });
    const rendered = renderDailyIncidentDigestEmail({
      brandMarkUrl: buildEmailBrandMarkUrl(input.emailAssetBaseUrl ?? input.appBaseUrl),
      totalIncidentCount: delivery.total_incident_count,
      ...(input.appBaseUrl ? { allIncidentsUrl: `${input.appBaseUrl}/incidents` } : {}),
      ...(showNoiseHint && input.appBaseUrl
        ? {
            noiseManagementHint: {
              dailyDigestUrl: `${input.appBaseUrl}/settings#notifications`,
              mode: "daily_digest" as const
            }
          }
        : {}),
      alerts
    });
    await input.emailTransport.send({
      to: [delivery.recipient],
      ...rendered
    });
  };
}
