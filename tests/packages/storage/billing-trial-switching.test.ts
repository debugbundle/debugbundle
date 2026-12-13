import { describe, expect, it, vi } from "vitest";

import { createPostgresBillingStore } from "../../../packages/storage/src/billing-store.js";

const evalSpy = vi.fn();
const quitSpy = vi.fn().mockResolvedValue("OK");

vi.mock("ioredis", () => ({
  Redis: vi.fn().mockImplementation(function MockRedis() {
    return {
      ping: vi.fn().mockResolvedValue("PONG"),
      eval: evalSpy,
      quit: quitSpy
    };
  })
}));

import { createRedisAuthRateLimiter } from "../../../packages/storage/src/auth-rate-limiter.js";

describe("billing store unified trial switching and 3-day reminders", () => {
  it("switches active trial tier upward without altering trial_started_at, trial_ends_at, or trial_used_at", async () => {
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    const query = vi.fn().mockImplementation((sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      if (sql.includes("FOR UPDATE")) {
        return {
          rows: [
            {
              id: "org_trial",
              plan: "solo",
              billing_state: "trialing",
              stripe_subscription_id: null,
              trial_plan: "solo",
              trial_started_at: "2026-06-04T00:00:00.000Z",
              trial_ends_at: "2026-06-18T00:00:00.000Z"
            }
          ]
        };
      }
      if (sql.includes("UPDATE organizations") && sql.includes("trial_plan = $2")) {
        return { rows: [{ id: "org_trial" }], rowCount: 1 };
      }
      if (sql.includes("FROM organizations")) {
        return {
          rows: [
            {
              plan: "team",
              billing_state: "trialing",
              stripe_customer_id: null,
              stripe_subscription_id: null,
              additional_capacity_units: 0,
              billing_period_starts_at: null,
              billing_period_ends_at: null,
              trial_plan: "team",
              trial_started_at: "2026-06-04T00:00:00.000Z",
              trial_ends_at: "2026-06-18T00:00:00.000Z",
              trial_used_at: "2026-06-04T00:00:00.000Z",
              trial_converted_at: null,
              trial_expired_at: null
            }
          ]
        };
      }
      if (sql.includes("to_regclass")) {
        return { rows: [{ exists: false }] };
      }
      return { rows: [{ count: 0 }], rowCount: 0 };
    });

    const store = createPostgresBillingStore({ query });
    const result = await store.switchTrialPlanForOrganization!({
      organization_id: "org_trial",
      target_plan: "team",
      now: "2026-06-10T00:00:00.000Z"
    });

    expect(result).not.toBeNull();
    expect(result).not.toBe("trial_not_active");
    expect(result).toMatchObject({
      plan: "team",
      trial: {
        active: true,
        plan: "team",
        started_at: "2026-06-04T00:00:00.000Z",
        ends_at: "2026-06-18T00:00:00.000Z",
        used_at: "2026-06-04T00:00:00.000Z"
      }
    });

    const updateCall = calls.find((call) => call.sql.includes("UPDATE organizations"));
    expect(updateCall).toBeDefined();
    expect(updateCall?.sql).not.toContain("trial_ends_at =");
    expect(updateCall?.sql).not.toContain("trial_started_at =");
    expect(updateCall?.sql).not.toContain("trial_used_at =");
    expect(calls.some((call) => call.sql.includes("INSERT INTO audit_logs"))).toBe(false);
  });

  it("runs downgrade cleanup and records trial_plan_switch audit metadata when switching down during a trial", async () => {
    const query = vi.fn().mockImplementation((sql: string) => {
      if (sql.includes("FOR UPDATE")) {
        return {
          rows: [
            {
              id: "org_trial",
              plan: "business",
              billing_state: "trialing",
              stripe_subscription_id: null,
              trial_plan: "business",
              trial_started_at: "2026-06-04T00:00:00.000Z",
              trial_ends_at: "2026-06-18T00:00:00.000Z"
            }
          ]
        };
      }
      if (sql.includes("UPDATE organizations") && sql.includes("trial_plan = $2")) {
        return { rows: [{ id: "org_trial" }], rowCount: 1 };
      }
      if (sql.includes("INSERT INTO audit_logs")) {
        return {
          rows: [
            {
              audit_log_id: "audit_switch_1",
              organization_id: "org_trial",
              actor_user_id: null,
              actor_type: "system",
              action: "billing.plan_downgrade_cleanup",
              target_type: "organization",
              target_id: "org_trial",
              status: "success",
              ip_address: null,
              metadata: {},
              occurred_at: "2026-06-10T00:00:00.000Z",
              created_at: "2026-06-10T00:00:00.000Z"
            }
          ]
        };
      }
      if (sql.includes("FROM organizations")) {
        return {
          rows: [
            {
              plan: "solo",
              billing_state: "trialing",
              stripe_customer_id: null,
              stripe_subscription_id: null,
              additional_capacity_units: 0,
              billing_period_starts_at: null,
              billing_period_ends_at: null,
              trial_plan: "solo",
              trial_started_at: "2026-06-04T00:00:00.000Z",
              trial_ends_at: "2026-06-18T00:00:00.000Z",
              trial_used_at: "2026-06-04T00:00:00.000Z",
              trial_converted_at: null,
              trial_expired_at: null
            }
          ]
        };
      }
      if (sql.includes("to_regclass")) {
        return { rows: [{ exists: false }] };
      }
      return { rows: [], rowCount: 0 };
    });

    const store = createPostgresBillingStore({ query });
    const result = await store.switchTrialPlanForOrganization!({
      organization_id: "org_trial",
      target_plan: "solo",
      now: "2026-06-10T00:00:00.000Z"
    });

    expect(result).toMatchObject({ plan: "solo", trial: { active: true, plan: "solo" } });
    const auditCall = query.mock.calls.find(([sql]) => String(sql).includes("INSERT INTO audit_logs"));
    expect(auditCall).toBeDefined();
    const metadata = JSON.parse(auditCall?.[1]?.[9] as string) as Record<string, unknown>;
    expect(metadata).toMatchObject({
      previous_plan: "business",
      target_plan: "solo",
      trigger_source: "trial_plan_switch"
    });
  });

  it("returns trial_not_active for expired trials or paid subscriptions", async () => {
    const expiredQuery = vi.fn().mockImplementation((sql: string) => {
      if (sql.includes("FOR UPDATE")) {
        return {
          rows: [
            {
              plan: "team",
              billing_state: "trialing",
              stripe_subscription_id: null,
              trial_plan: "team",
              trial_ends_at: "2026-06-09T00:00:00.000Z"
            }
          ]
        };
      }
      return { rows: [] };
    });

    const expiredStore = createPostgresBillingStore({ query: expiredQuery });
    await expect(
      expiredStore.switchTrialPlanForOrganization!({
        organization_id: "org_expired",
        target_plan: "business",
        now: "2026-06-10T00:00:00.000Z"
      })
    ).resolves.toBe("trial_not_active");

    const paidQuery = vi.fn().mockImplementation((sql: string) => {
      if (sql.includes("FOR UPDATE")) {
        return {
          rows: [
            {
              plan: "team",
              billing_state: "active",
              stripe_subscription_id: "sub_123",
              trial_plan: "team",
              trial_ends_at: "2026-06-18T00:00:00.000Z"
            }
          ]
        };
      }
      return { rows: [] };
    });

    const paidStore = createPostgresBillingStore({ query: paidQuery });
    await expect(
      paidStore.switchTrialPlanForOrganization!({
        organization_id: "org_paid",
        target_plan: "business",
        now: "2026-06-10T00:00:00.000Z"
      })
    ).resolves.toBe("trial_not_active");
  });

  it("queries 3-day trial reminders with trial_ending_soon_3d_email and a 1-to-3-day window", async () => {
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    const query = vi.fn().mockImplementation((sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      if (sql.includes("FROM organizations")) {
        return {
          rows: [
            {
              organization_id: "org_3d",
              current_plan: "team",
              trial_plan: "team",
              trial_started_at: "2026-06-01T00:00:00.000Z",
              trial_ends_at: "2026-06-15T00:00:00.000Z",
              trial_converted_at: null,
              trial_expired_at: null
            }
          ]
        };
      }
      if (sql.includes("SELECT EXISTS")) {
        return { rows: [{ exists: false }] };
      }
      return { rows: [] };
    });

    const store = createPostgresBillingStore({ query });
    const candidates = await store.claimTrialEndingSoonNotificationCandidates({
      reminder_days: 3,
      now: "2026-06-12T12:00:00.000Z",
      limit: 25
    });

    expect(candidates).toHaveLength(1);
    expect(calls[0]?.params).toEqual(["2026-06-12T12:00:00.000Z", 3, "1 day", 25]);
    expect(calls[1]?.params).toEqual([
      "org_3d",
      "trial_ending_soon_3d_email",
      "2026-06-15T00:00:00.000Z:3"
    ]);
  });
});

describe("auth rate limiter custom window_ms", () => {
  it("passes hourly window_ms and ttl_ms to Redis sliding-window evaluation", async () => {
    evalSpy.mockResolvedValueOnce([1, 1, 0]);
    const limiter = createRedisAuthRateLimiter({ redisUrl: "redis://localhost:6379" });

    const result = await limiter.claimRequest({
      ip: "203.0.113.10",
      bucket: "billing-checkout-account",
      subject: "user:usr_123",
      limit: 3,
      window_ms: 3_600_000,
      now: "2026-06-10T12:00:00.000Z"
    });

    expect(result).toEqual({
      allowed: true,
      limit: 3,
      remaining: 2,
      retry_after_ms: 0
    });
    expect(evalSpy).toHaveBeenCalledWith(
      expect.any(String),
      1,
      "request-rate:billing-checkout-account:user:usr_123",
      Date.parse("2026-06-10T12:00:00.000Z"),
      3_600_000,
      3,
      3_601_000,
      expect.any(String)
    );
    await limiter.close();
  });
});
