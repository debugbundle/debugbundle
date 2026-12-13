import { createHmac } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import {
  deliverSecurityAlerts,
  enqueueDueSecurityAlerts,
  securityAlertShareLimit
} from "../../../packages/storage/src/security-delivery.js";

import {
  resolveSecurityDestinationKey,
  type ClaimedSecurityDeliveryRow
} from "../../../packages/storage/src/security-delivery-format.js";

const { sendOutbound, lockAdmission, readRules } = vi.hoisted(() => ({
  sendOutbound: vi.fn(),
  lockAdmission: vi.fn(),
  readRules: vi.fn()
}));
vi.mock("../../../packages/storage/src/alert-outbound-guard.js", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../../packages/storage/src/alert-outbound-guard.js")
  >()),
  fetchGuardedOutbound: sendOutbound
}));
vi.mock("../../../packages/storage/src/alert-delivery-admission.js", () => ({
  lockAlertAdmissionForProject: lockAdmission
}));
vi.mock("../../../packages/storage/src/alert-delivery-store.js", () => ({
  readMatchingAlertCandidates: readRules
}));

function admission(used: number, limit: number) {
  return {
    organizationId: "org-1",
    admittedAt: "2026-12-10T12:00:00Z",
    allowance: { used, limit, starts_at: "2026-12-01T00:00:00Z", ends_at: "2027-01-01T00:00:00Z" }
  };
}

beforeEach(() => {
  sendOutbound.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  lockAdmission.mockReset().mockResolvedValue(admission(5, 100));
  readRules.mockReset().mockResolvedValue({ alerts: [] });
});

function setupDelivery(baseUrl: string | null, attempts: number) {
  const row: ClaimedSecurityDeliveryRow = {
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
  const peers: ClaimedSecurityDeliveryRow[] = [];
  const pendingFindings: Record<string, unknown>[] = [];
  const savedSecrets: { signing_secret: string }[] = [];
  let callIndex = 0;
  const query = vi.fn().mockImplementation(async (sql: string) => {
    if (sql.includes("FROM security_findings f")) return { rows: pendingFindings };
    if (sql.includes("RETURNING signing_secret")) return { rows: savedSecrets };
    if (sql.includes("FROM security_alert_deliveries d") && callIndex === 0) {
      callIndex++;
      return { rows: [row] };
    }
    if (sql.includes("FROM security_alert_deliveries d")) {
      return { rows: peers };
    }
    return { rows: [] };
  });
  const decide = vi.fn().mockResolvedValue({ mode: "immediate" });
  const send = vi.fn().mockResolvedValue(undefined);
  return {
    row,
    peers,
    pendingFindings,
    savedSecrets,
    db: { query },
    preferences: { decide },
    transport: { send },
    baseUrl
  };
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
  const input = setupDelivery(base, 0);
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
    const input = setupDelivery(base, 1);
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

it("sends a single daily digest and charges once for eligible findings only", async () => {
  const input = setupDelivery("https://app.example.test", 0);
  input.row.delivery_mode = "daily";
  input.peers.push(
    { ...input.row, id: "del-2", finding_id: "find-2" },
    { ...input.row, id: "del-3", finding_id: "find-3", finding_eligible: false }
  );
  expect(await deliverSecurityAlerts(input)).toEqual({ processed: true });
  expect(input.transport.send).toHaveBeenCalledTimes(1);
  expect(input.transport.send).toHaveBeenCalledWith(
    expect.objectContaining({
      subject: expect.stringContaining("Daily summary: 2 findings"),
      text: expect.stringContaining("/security/find-1"),
      html: expect.stringContaining("/security/find-2")
    })
  );
  expect(JSON.stringify(input.transport.send.mock.calls)).not.toContain("find-3");
  expect(input.db.query).toHaveBeenCalledWith(
    expect.stringContaining("UPDATE security_alert_deliveries"),
    [["del-3"], "suppressed", "finding_or_rule_inactive", null]
  );
  expect(input.db.query).toHaveBeenCalledWith(
    expect.stringContaining("INSERT INTO alert_delivery_usage"),
    [
      "daily",
      "del-1",
      "proj-1",
      "org-1",
      expect.any(String),
      expect.any(String),
      expect.any(String)
    ]
  );
  expect(input.db.query).toHaveBeenCalledWith(expect.stringContaining("delivered_at = CASE"), [
    ["del-1", "del-2"],
    "delivered",
    null,
    null,
    1
  ]);
});

it("honours a preference change between enqueue and delivery without charging", async () => {
  const input = setupDelivery("https://app.example.test", 0);
  input.preferences.decide.mockResolvedValue({ mode: "off", reason: "recipient_opted_out" });
  await deliverSecurityAlerts(input);
  expect(input.db.query).toHaveBeenCalledWith(
    expect.stringContaining("UPDATE security_alert_deliveries"),
    [["del-1"], "suppressed", "recipient_opted_out", null]
  );
  expect(lockAdmission).not.toHaveBeenCalled();
  expect(input.transport.send).not.toHaveBeenCalled();
});

it("enforces the full monthly cap before calling an email transport", async () => {
  const input = setupDelivery("https://app.example.test", 0);
  lockAdmission.mockResolvedValue(admission(10, 10));
  await deliverSecurityAlerts(input);
  expect(input.db.query).toHaveBeenCalledWith(
    expect.stringContaining("UPDATE security_alert_deliveries"),
    [["del-1"], "limited", "monthly_alert_limit_reached", null]
  );
  expect(input.transport.send).not.toHaveBeenCalled();
});

it("uses the stored signing key to authenticate the exact redacted webhook body", async () => {
  const input = setupDelivery("https://app.example.test", 1);
  const target = "https://hooks.example.com/events";
  Object.assign(input.row, {
    channel: "webhook",
    rule_config: { target_url: target },
    project_name: "dbundle_sec_SYNTHETIC_SECRET",
    signing_secret: "test-signing-key"
  });
  await deliverSecurityAlerts(input);
  expect(sendOutbound).toHaveBeenCalledTimes(1);
  const [url, request] = sendOutbound.mock.calls[0] as [
    string,
    { body: string; headers: Record<string, string> }
  ];
  expect(url).toBe(target);
  expect(JSON.parse(request.body)).toMatchObject({
    event: "security.finding",
    finding_id: "find-1",
    project_name: "[REDACTED]",
    dashboard_url: "https://app.example.test/projects/proj-1/security/find-1"
  });
  expect(request.body).not.toContain("test-signing-key");
  const mac = createHmac("sha256", "test-signing-key").update(request.body).digest("hex");
  expect(request.headers["x-debugbundle-signature"]).toBe("sha256=" + mac);
  expect(lockAdmission).not.toHaveBeenCalled();
});

it("uses the winning stored secret on concurrent webhook key creation and rejects redirects", async () => {
  const input = setupDelivery(null, 1);
  input.row.channel = "webhook";
  input.row.rule_config = { url: "https://hooks.example.com/events" };
  input.savedSecrets.push({ signing_secret: "winner" });
  sendOutbound.mockResolvedValue(new Response(null, { status: 307 }));
  await deliverSecurityAlerts(input);
  expect(input.db.query).toHaveBeenCalledWith(expect.stringContaining("COALESCE(signing_secret"), [
    "rule-1",
    expect.stringMatching(/^dbundle_asec_/u)
  ]);
  const request = sendOutbound.mock.calls[0]?.[1] as {
    body: string;
    headers: Record<string, string>;
  };
  expect(request.headers["x-debugbundle-signature"]).toBe(
    "sha256=" + createHmac("sha256", "winner").update(request.body).digest("hex")
  );
  expect(input.db.query).toHaveBeenCalledWith(expect.stringContaining("delivered_at = CASE"), [
    ["del-1"],
    "pending",
    "security_alert_redirect_blocked",
    expect.any(String),
    2
  ]);
});

it.each(["slack", "discord"] as const)(
  "sends the scoped finding link through %s",
  async (channel) => {
    const input = setupDelivery("https://app.example.test", 1);
    input.row.channel = channel;
    input.row.rule_config = { webhook_url: "https://hooks.example.com/events" };
    await deliverSecurityAlerts(input);
    expect(sendOutbound).toHaveBeenCalledWith(
      "https://hooks.example.com/events",
      expect.objectContaining({
        body: expect.stringContaining("https://app.example.test/projects/proj-1/security/find-1")
      })
    );
    const payload = JSON.parse(String(sendOutbound.mock.calls[0]?.[1].body)) as Record<
      string,
      unknown
    >;
    expect(payload[channel === "slack" ? "blocks" : "embeds"]).toBeInstanceOf(Array);
    expect(input.transport.send).not.toHaveBeenCalled();
  }
);

it("stops retrying blocked destinations after the final attempt", async () => {
  const input = setupDelivery(null, 3);
  input.row.channel = "discord";
  input.row.rule_config = { url: "http://127.0.0.1/blocked" };
  await deliverSecurityAlerts(input);
  expect(sendOutbound).not.toHaveBeenCalled();
  expect(input.db.query).toHaveBeenCalledWith(expect.stringContaining("delivered_at = CASE"), [
    ["del-1"],
    "failed",
    "security_alert_target_blocked",
    null,
    4
  ]);
});

it("normalises recipient keys and prefers managed Slack destinations", () => {
  expect(resolveSecurityDestinationKey("email", { to: " A@Example.Test " })).toBe("a@example.test");
  expect(
    resolveSecurityDestinationKey("slack", { slack_destination_id: " d ", url: "ignored" })
  ).toBe("slack_dest:d");
  expect(resolveSecurityDestinationKey("slack", { url: " hook " })).toBe("hook");
  expect(resolveSecurityDestinationKey("discord", { webhook_url: " hook " })).toBe("hook");
  expect(resolveSecurityDestinationKey("webhook", { target_url: " target " })).toBe("target");
  expect(resolveSecurityDestinationKey("email", {})).toBeNull();
});

it.each(["low", "high"] as const)(
  "scopes matching rules and deduplicates %s-severity recurrences",
  async (severity) => {
    const input = setupDelivery(null, 0);
    input.pendingFindings.push({
      ...input.row,
      id: "find-1",
      eligible: true,
      episode_count: 2,
      severity
    });
    readRules.mockResolvedValue({
      alerts: [
        {
          channel: "email",
          alert_id: "rule-1",
          cooldown_seconds: 0,
          config: { to: "Owner@example.test" }
        },
        {
          channel: "email",
          alert_id: "rule-2",
          cooldown_seconds: 0,
          config: { to: " owner@example.test " }
        }
      ]
    });
    expect(await enqueueDueSecurityAlerts(input)).toEqual({ processed: true });
    expect(
      readRules.mock.calls.map(([, query]) => (query as { condition_type: string }).condition_type)
    ).toEqual(
      severity === "low"
        ? ["security_finding"]
        : ["security_finding", "new_incident", "severity_threshold", "incident_regressed"]
    );
    expect(input.preferences.decide).toHaveBeenCalledTimes(1);
    expect(input.db.query).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO security_alert_deliveries"),
      [
        expect.any(String),
        "rule-1",
        "proj-1",
        "find-1",
        2,
        "email",
        "owner@example.test",
        "immediate",
        expect.any(String)
      ]
    );
  }
);

it("records suppressed destinations and defers daily email to the next scheduled window", async () => {
  const input = setupDelivery(null, 0);
  input.pendingFindings.push({
    ...input.row,
    id: "find-1",
    eligible: true,
    episode_count: 1,
    last_at: new Date("2026-12-10T12:00:00Z")
  });
  readRules.mockResolvedValueOnce({
    alerts: [
      {
        channel: "email",
        alert_id: "rule-1",
        cooldown_seconds: 300,
        config: { to: "team@example.test" }
      },
      {
        channel: "email",
        alert_id: "rule-2",
        cooldown_seconds: 0,
        config: { to: "ops@example.test" }
      }
    ]
  });
  input.preferences.decide
    .mockResolvedValueOnce({ mode: "off", reason: "unsubscribed" })
    .mockResolvedValueOnce({ mode: "daily", daily: { timezone: "UTC", time: "09:00" } });
  await enqueueDueSecurityAlerts(input);
  expect(input.db.query).toHaveBeenCalledWith(expect.stringContaining("'suppressed'"), [
    expect.any(String),
    "rule-1",
    "proj-1",
    "find-1",
    1,
    "email",
    "team@example.test",
    "unsubscribed"
  ]);
  expect(input.db.query).toHaveBeenCalledWith(expect.stringContaining("'pending'"), [
    expect.any(String),
    "rule-2",
    "proj-1",
    "find-1",
    1,
    "email",
    "ops@example.test",
    "daily",
    "2026-12-11T09:00:00.000Z"
  ]);
});
