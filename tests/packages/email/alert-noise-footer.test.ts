import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MANAGE_NOISE_DOCS_URL,
  renderAlertDigestEmail,
  renderAlertEmail,
  renderDailyIncidentDigestEmail
} from "../../../packages/email/src/index.js";
import { createAlertEmailDigestTransport } from "../../../apps/worker/src/worker-alert-transports.js";
import { createDailyNotificationTransport } from "../../../apps/worker/src/notification-daily-transport.js";

describe("smart incident email noise management footer", () => {
  it("omits the footer by default on renderAlertEmail and renderAlertDigestEmail", () => {
    const direct = renderAlertEmail({
      conditionType: "new_incident",
      incidentId: "inc_1",
      occurredAt: "2026-12-14T10:00:00.000Z",
      serviceName: "api",
      environment: "production",
      severity: "critical"
    });
    expect(direct.html).not.toContain("Receiving too many noisy incidents?");
    expect(direct.text).not.toContain("Receiving too many noisy incidents?");

    const digest = renderAlertDigestEmail({
      alerts: [
        {
          conditionType: "new_incident",
          incidentId: "inc_1",
          summary: "DatabaseError: connection lost",
          occurredAt: "2026-12-14T10:00:00.000Z",
          serviceName: "api",
          environment: "production",
          severity: "high"
        }
      ]
    });
    expect(digest.html).not.toContain("Receiving too many noisy incidents?");
    expect(digest.text).not.toContain("Receiving too many noisy incidents?");
  });

  it("renders immediate footer links when noiseManagementHint is provided", () => {
    const rendered = renderAlertDigestEmail({
      noiseManagementHint: {
        dailyDigestUrl: "https://app.debugbundle.com/projects/proj_1/settings#notifications",
        mode: "immediate"
      },
      alerts: [
        {
          conditionType: "new_incident",
          incidentId: "inc_1",
          summary: "Image failed to load: hero.webp (example.com)",
          occurredAt: "2026-12-14T10:00:00.000Z",
          serviceName: "web",
          environment: "production",
          severity: "medium"
        }
      ]
    });

    expect(rendered.html).toContain("Receiving too many noisy incidents?");
    expect(rendered.html).toContain("Enable daily digest");
    expect(rendered.html).toContain(
      "https://app.debugbundle.com/projects/proj_1/settings#notifications"
    );
    expect(rendered.html).toContain("Learn how to manage noise");
    expect(rendered.html).toContain(DEFAULT_MANAGE_NOISE_DOCS_URL);
    expect(rendered.text).toContain("Receiving too many noisy incidents?");
    expect(rendered.text).toContain("Enable daily digest");
    expect(rendered.text).toContain(DEFAULT_MANAGE_NOISE_DOCS_URL);
  });

  it("uses notification preferences wording on daily digest emails", () => {
    const rendered = renderDailyIncidentDigestEmail({
      totalIncidentCount: 6,
      noiseManagementHint: {
        dailyDigestUrl: "https://app.debugbundle.com/settings#notifications"
      },
      alerts: [
        {
          conditionType: "new_incident",
          incidentId: "inc_1",
          summary: "TypeError: boom",
          occurredAt: "2026-12-14T10:00:00.000Z",
          serviceName: "web",
          environment: "production",
          severity: "high"
        }
      ]
    });

    expect(rendered.html).toContain("Manage notification preferences");
    expect(rendered.html).not.toContain("Enable daily digest");
    expect(rendered.text).toContain("Manage notification preferences");
  });

  it("triggers footer in alert digest transport only when noisy volume or noise-prone incident is detected", async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const transport = createAlertEmailDigestTransport({
      emailTransport: { send },
      appBaseUrl: "https://app.debugbundle.com"
    });

    // 1. Single high-severity backend crash with low 24h volume -> NO footer
    await transport.deliver({
      digest_id: "dig_1",
      project_id: "proj_1",
      recipient: "owner@example.com",
      total_incident_count: 1,
      recent_delivered_email_count_24h: 1,
      items: [
        {
          incident_id: "inc_1",
          condition_type: "new_incident",
          payload: {
            condition_type: "new_incident",
            summary: "PostgresError: deadlock detected",
            service_name: "api",
            environment: "production",
            severity: "high",
            occurred_at: "2026-12-14T10:00:00.000Z"
          }
        }
      ]
    });
    expect(send.mock.calls[0]?.[0].html).not.toContain("Receiving too many noisy incidents?");

    // 2. Same crash, but user already received 3+ alert emails in 24h -> SHOWS footer!
    await transport.deliver({
      digest_id: "dig_2",
      project_id: "proj_1",
      recipient: "owner@example.com",
      total_incident_count: 1,
      recent_delivered_email_count_24h: 3,
      items: [
        {
          incident_id: "inc_2",
          condition_type: "new_incident",
          payload: {
            condition_type: "new_incident",
            summary: "PostgresError: deadlock detected",
            service_name: "api",
            environment: "production",
            severity: "high",
            occurred_at: "2026-12-14T10:05:00.000Z"
          }
        }
      ]
    });
    expect(send.mock.calls[1]?.[0].html).toContain("Receiving too many noisy incidents?");
    expect(send.mock.calls[1]?.[0].html).toContain(
      "https://app.debugbundle.com/projects/proj_1/settings#notifications"
    );

    // 3. Security finding even with high 24h volume -> NEVER shows noise footer!
    await transport.deliver({
      digest_id: "dig_3",
      project_id: "proj_1",
      recipient: "owner@example.com",
      total_incident_count: 4,
      recent_delivered_email_count_24h: 10,
      items: [
        {
          incident_id: "sec_1",
          condition_type: "security_finding",
          payload: {
            condition_type: "security_finding",
            summary: "Unauthorized burst on /login",
            service_name: "api",
            environment: "production",
            severity: "low",
            occurred_at: "2026-12-14T10:10:00.000Z"
          }
        }
      ]
    });
    expect(send.mock.calls[2]?.[0].html).not.toContain("Receiving too many noisy incidents?");
  });

  it("triggers daily digest footer only for 5+ incidents or noise-prone items", async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const deliverDaily = createDailyNotificationTransport({
      emailTransport: { send },
      appBaseUrl: "https://app.debugbundle.com"
    });

    await deliverDaily({
      recipient: "owner@example.com",
      total_incident_count: 2,
      items: [
        {
          incident_id: "inc_1",
          project_name: "App",
          condition_type: "new_incident",
          summary: "PaymentGatewayTimeout",
          service_name: "api",
          environment: "production",
          occurred_at: "2026-12-14T10:00:00.000Z",
          severity: "high"
        }
      ]
    } as never);
    expect(send.mock.calls[0]?.[0].html).not.toContain("Receiving too many noisy incidents?");

    await deliverDaily({
      recipient: "owner@example.com",
      total_incident_count: 5,
      items: [
        {
          incident_id: "inc_1",
          project_name: "App",
          condition_type: "new_incident",
          summary: "PaymentGatewayTimeout",
          service_name: "api",
          environment: "production",
          occurred_at: "2026-12-14T10:00:00.000Z",
          severity: "high"
        }
      ]
    } as never);
    expect(send.mock.calls[1]?.[0].html).toContain("Manage notification preferences");
    expect(send.mock.calls[1]?.[0].html).toContain(
      "https://app.debugbundle.com/settings#notifications"
    );
  });
});
