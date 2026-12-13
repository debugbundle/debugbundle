import { expect, it, vi } from "vitest";
import {
  deliverSecurityAlerts,
  securityAlertShareLimit
} from "../../../packages/storage/src/security-delivery.js";

function setupEmailDelivery(baseUrl: string | null, attempts: number) {
  const row = {
    id: "del-1",
    alert_id: "rule-1",
    project_id: "proj-1",
    project_name: "Checkout",
    organization_plan: "team",
    finding_id: "find-1",
    episode_number: 1,
    channel: "email",
    destination_key: "owner@example.test",
    delivery_mode: "immediate",
    attempts,
    rule_enabled: true,
    rule_config: { to: "owner@example.test" },
    signing_secret: null,
    service: "api",
    environment: "production",
    name: "request.rate_limited",
    action: "",
    severity: "medium",
    status: "open",
    first_at: new Date(),
    last_at: new Date(),
    total: 12,
    distinct_count: 1,
    largest: 12,
    reasons: ["rate_limit_burst"],
    finding_eligible: true
  };
  let callIndex = 0;
  const query = vi.fn().mockImplementation(async (sql: string) => {
    if (sql.includes("FROM security_alert_deliveries d") && callIndex === 0) {
      callIndex++;
      return { rows: [row] };
    }
    if (sql.includes("FROM security_alert_deliveries d")) {
      return { rows: [] };
    }
    return { rows: [] };
  });
  const decide = vi.fn().mockResolvedValue({ mode: "immediate" });
  const send = vi.fn().mockResolvedValue(undefined);
  return { db: { query }, preferences: { decide }, transport: { send }, baseUrl };
}

it("computes the protective 20% (min 5) security share sub-cap cleanly", () => {
  expect(securityAlertShareLimit(0)).toBe(0);
  expect(securityAlertShareLimit(3)).toBe(3);
  expect(securityAlertShareLimit(25)).toBe(5);
  expect(securityAlertShareLimit(100)).toBe(20);
  expect(securityAlertShareLimit(500)).toBe(100);
  expect(securityAlertShareLimit(2500)).toBe(500);
});

it.each([
  null,
  "app.example.test",
  "file:///dashboard",
  "https://user:password@app.example.test",
  "https://app.example.test/?param=value",
  "https://app.example.test/#fragment"
])("suppresses email delivery when dashboard base URL is invalid (%s)", async (base) => {
  const input = setupEmailDelivery(base, 0);
  expect(await deliverSecurityAlerts(input)).toEqual({ processed: true });
  expect(input.db.query).toHaveBeenCalledWith(
    expect.stringContaining("UPDATE security_alert_deliveries"),
    [["del-1"], "suppressed", "email_transport_unconfigured", null]
  );
  expect(input.db.query).not.toHaveBeenCalledWith(
    expect.stringContaining("alert_delivery_usage"),
    expect.anything()
  );
  expect(input.transport.send).not.toHaveBeenCalled();
});

it.each(["http://localhost:5291", "https://app.example.test/team/"])(
  "delivers email with the direct finding detail URL on retry (%s)",
  async (base) => {
    const input = setupEmailDelivery(base, 1);
    expect(await deliverSecurityAlerts(input)).toEqual({ processed: true });
    const link = base.replace(/\/$/, "") + "/projects/proj-1/security/find-1";
    expect(input.transport.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ["owner@example.test"],
        text: expect.stringContaining(link),
        html: expect.stringContaining(link)
      })
    );
  }
);
