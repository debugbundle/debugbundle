import { describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE_NAME, buildCsrfToken } from "../../../packages/auth/src/index.js";
import { createApiServer } from "../../../apps/api/src/server.ts";
import { mockedObject, type MockedMethods } from "../../helpers/vitest.ts";

type ApiServerDependencies = Parameters<typeof createApiServer>[0];
type WebAuthDependency = MockedMethods<NonNullable<ApiServerDependencies["webAuth"]>>;
type BillingManagementDependency = MockedMethods<
  NonNullable<ApiServerDependencies["billingManagement"]>
>;

function buildFreeBillingSummary() {
  return {
    plan: "free" as const,
    billing_state: null,
    stripe_customer_id: null,
    active_projects: 1,
    capacity_units: { total: 1, included: 1, additional_purchased: 0, pending_reduction: null },
    usage_window: {
      starts_at: "2026-06-01T00:00:00.000Z",
      ends_at: "2026-07-01T00:00:00.000Z"
    },
    allowances: {
      monthly_bundle_requests: { used: 0, limit: 100 },
      monthly_raw_ingested_events: { used: 0, limit: 750 },
      retained_bundle_cap: { used: 0, limit: 50 },
      monthly_remote_activations: { used: 0, limit: 0 },
      monthly_alert_deliveries: { used: 0, limit: 25 },
      monthly_webhook_deliveries: { used: 0, limit: 100 }
    },
    trial: {
      available: true,
      active: false,
      plan: null,
      started_at: null,
      ends_at: null,
      used_at: null,
      converted_at: null,
      expired_at: null,
      days_remaining: null
    }
  };
}

function createServer(overrides: {
  emailVerified?: boolean;
  turnstileVerifier?: ApiServerDependencies["turnstileVerifier"];
  authRateLimiter?: ApiServerDependencies["authRateLimiter"];
  billingManagement?: Partial<BillingManagementDependency>;
  webAuth?: Partial<WebAuthDependency>;
  offers?: ApiServerDependencies["offers"];
  auditLogging?: ApiServerDependencies["auditLogging"];
} = {}) {
  const billingManagement = mockedObject<NonNullable<ApiServerDependencies["billingManagement"]>>({
    getBillingSummaryForOrganization:
      overrides.billingManagement?.getBillingSummaryForOrganization ??
      vi.fn().mockResolvedValue(buildFreeBillingSummary()),
    createCheckoutLink:
      overrides.billingManagement?.createCheckoutLink ??
      vi.fn().mockResolvedValue({ url: "https://checkout.stripe.test/session" }),
    createPortalLink:
      overrides.billingManagement?.createPortalLink ?? vi.fn().mockResolvedValue(null),
    startTrial:
      overrides.billingManagement?.startTrial ??
      vi.fn().mockResolvedValue(buildFreeBillingSummary()),
    switchTrialPlan:
      overrides.billingManagement?.switchTrialPlan ??
      vi.fn().mockResolvedValue(buildFreeBillingSummary())
  });

  return createApiServer({
    ingestionPersistence: { persistAndEnqueue: vi.fn() },
    ingestionMetadata: { resolveProjectByTokenHash: vi.fn() },
    memberAuth: mockedObject<ApiServerDependencies["memberAuth"]>({
      resolveMemberByTokenHash: vi.fn().mockResolvedValue(null)
    }),
    webAuth: mockedObject<NonNullable<ApiServerDependencies["webAuth"]>>({
      requestEmailCode: vi.fn().mockResolvedValue({ code_sent: true }),
      verifyEmailCode: vi.fn(),
      beginGithubAuth: vi.fn(),
      completeGithubAuth: vi.fn(),
      acceptInviteForSession: vi.fn(),
      revokeSessionByToken: vi.fn(),
      resolveSessionByToken: vi.fn().mockResolvedValue({
        user_id: "usr_owner_1",
        email: "owner@example.com",
        organization_id: "org_1",
        email_verified_at:
          overrides.emailVerified === false ? null : "2026-06-01T00:00:00.000Z",
        role: "owner" as const
      }),
      ...overrides.webAuth
    }),
    tokenManagement: mockedObject<ApiServerDependencies["tokenManagement"]>({
      listProjectTokensForOrganization: vi.fn().mockResolvedValue([]),
      createProjectTokenForOrganization: vi.fn().mockResolvedValue(null),
      revokeProjectTokenForOrganization: vi.fn().mockResolvedValue(null),
      listMemberTokensForOrganization: vi.fn().mockResolvedValue([]),
      createMemberTokenForOrganization: vi.fn().mockResolvedValue(null),
      revokeMemberTokenForOrganization: vi.fn().mockResolvedValue(null)
    }),
    incidentRetrieval: {
      listIncidentsForOrganization: vi.fn().mockResolvedValue([]),
      getIncidentForOrganization: vi.fn().mockResolvedValue(null),
      listIncidentLogsForOrganization: vi.fn().mockResolvedValue([]),
      listServicesForOrganization: vi.fn().mockResolvedValue([])
    },
    objectStoreReader: { getObject: vi.fn() },
    webhookDelivery: {
      listDeliveriesForWebhookInOrganization: vi.fn().mockResolvedValue({ deliveries: [] }),
      retryDeliveryForOrganization: vi.fn().mockResolvedValue(null)
    },
    ...(overrides.turnstileVerifier ? { turnstileVerifier: overrides.turnstileVerifier } : {}),
    ...(overrides.authRateLimiter ? { authRateLimiter: overrides.authRateLimiter } : {}),
    ...(overrides.offers ? { offers: overrides.offers } : {}),
    ...(overrides.auditLogging ? { auditLogging: overrides.auditLogging } : {}),
    billingManagement
  });
}

describe("checkout and signup anti-fraud hardening", () => {
  it("enforces Turnstile on POST /v1/auth/request-code when configured", async () => {
    const verify = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: "missing_token" })
      .mockResolvedValueOnce({ ok: false, reason: "verification_failed" })
      .mockResolvedValueOnce({ ok: true });
    const requestEmailCode = vi.fn().mockResolvedValue({ code_sent: true });
    const app = createServer({
      turnstileVerifier: { verify },
      webAuth: { requestEmailCode }
    });
    try {
      const missing = await app.inject({
        method: "POST",
        url: "/v1/auth/request-code",
        payload: { email: "new@example.com", accepted_terms: true }
      });
      expect(missing.statusCode).toBe(400);
      expect(missing.json()).toEqual({ error: "turnstile_token_required" });

      const failed = await app.inject({
        method: "POST",
        url: "/v1/auth/request-code",
        payload: {
          email: "new@example.com",
          accepted_terms: true,
          turnstile_token: "bad_tok"
        }
      });
      expect(failed.statusCode).toBe(403);
      expect(failed.json()).toEqual({ error: "turnstile_verification_failed" });

      const valid = await app.inject({
        method: "POST",
        url: "/v1/auth/request-code",
        payload: {
          email: "new@example.com",
          accepted_terms: true,
          turnstile_token: "good_tok"
        }
      });
      expect(valid.statusCode).toBe(200);
      expect(requestEmailCode).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });

  it("enforces Turnstile on POST /v1/billing/checkout and rejects missing or invalid tokens before calling Stripe", async () => {
    const verify = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: "missing_token" })
      .mockResolvedValueOnce({ ok: false, reason: "verification_failed" })
      .mockResolvedValueOnce({ ok: true });
    const createCheckoutLink = vi
      .fn()
      .mockResolvedValue({ url: "https://checkout.stripe.test/ok" });
    const app = createServer({
      turnstileVerifier: { verify },
      billingManagement: { createCheckoutLink }
    });
    const cookies = { [SESSION_COOKIE_NAME]: "session-secret" };
    const headers = { "x-csrf-token": buildCsrfToken("session-secret") };

    try {
      const missing = await app.inject({
        method: "POST",
        url: "/v1/billing/checkout",
        cookies,
        headers,
        payload: { target_plan: "solo", interval: "month" }
      });
      expect(missing.statusCode).toBe(400);
      expect(missing.json()).toEqual({ error: "turnstile_token_required" });

      const invalid = await app.inject({
        method: "POST",
        url: "/v1/billing/checkout",
        cookies,
        headers,
        payload: { target_plan: "solo", interval: "month", turnstile_token: "expired_tok" }
      });
      expect(invalid.statusCode).toBe(403);
      expect(invalid.json()).toEqual({ error: "turnstile_verification_failed" });
      expect(createCheckoutLink).not.toHaveBeenCalled();

      const valid = await app.inject({
        method: "POST",
        url: "/v1/billing/checkout",
        cookies,
        headers,
        payload: { target_plan: "solo", interval: "month", turnstile_token: "valid_tok" }
      });
      expect(valid.statusCode).toBe(200);
      expect(valid.json()).toEqual({ url: "https://checkout.stripe.test/ok" });
      expect(createCheckoutLink).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });

  it("enforces 3/hour per user account and 5/hour per IP limits on checkout creation", async () => {
    const counts = new Map<string, number>();
    const claimRequest = vi.fn(
      async (input: {
        ip: string;
        subject?: string;
        bucket?: string;
        limit: number;
        window_ms?: number;
      }) => {
        const key = `${input.bucket}:${input.subject}`;
        const next = (counts.get(key) ?? 0) + 1;
        if (next > input.limit) {
          return { allowed: false, limit: input.limit, remaining: 0, retry_after_ms: 1_800_000 };
        }
        counts.set(key, next);
        return {
          allowed: true,
          limit: input.limit,
          remaining: input.limit - next,
          retry_after_ms: 0
        };
      }
    );
    const createCheckoutLink = vi
      .fn()
      .mockResolvedValue({ url: "https://checkout.stripe.test/ok" });
    const app = createServer({
      authRateLimiter: { claimRequest },
      billingManagement: { createCheckoutLink }
    });
    const cookies = { [SESSION_COOKIE_NAME]: "session-secret" };
    const headers = { "x-csrf-token": buildCsrfToken("session-secret") };

    try {
      for (let i = 0; i < 3; i += 1) {
        const ok = await app.inject({
          method: "POST",
          url: "/v1/billing/checkout",
          cookies,
          headers,
          payload: { target_plan: "solo", interval: "month" }
        });
        expect(ok.statusCode).toBe(200);
      }

      const fourth = await app.inject({
        method: "POST",
        url: "/v1/billing/checkout",
        cookies,
        headers,
        payload: { target_plan: "solo", interval: "month" }
      });
      expect(fourth.statusCode).toBe(429);
      expect(fourth.json()).toEqual({ error: "rate_limited" });
      expect(fourth.headers["retry-after"]).toBe("1800");
      expect(createCheckoutLink).toHaveBeenCalledTimes(3);

      expect(claimRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          bucket: "billing-checkout-account",
          subject: "user:usr_owner_1",
          limit: 3,
          window_ms: 3_600_000
        })
      );
      expect(claimRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          bucket: "billing-checkout-ip",
          limit: 5,
          window_ms: 3_600_000
        })
      );
    } finally {
      await app.close();
    }
  });

  it("rejects unverified email accounts with 403 email_verification_required before calling Stripe", async () => {
    const createCheckoutLink = vi.fn();
    const app = createServer({
      emailVerified: false,
      billingManagement: { createCheckoutLink }
    });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/billing/checkout",
        cookies: { [SESSION_COOKIE_NAME]: "session-secret" },
        headers: { "x-csrf-token": buildCsrfToken("session-secret") },
        payload: { target_plan: "solo", interval: "month" }
      });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ error: "email_verification_required" });
      expect(createCheckoutLink).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it("switches active trial plan via POST /v1/billing/trial/plan", async () => {
    const switchedSummary = {
      ...buildFreeBillingSummary(),
      plan: "business" as const,
      billing_state: "trialing" as const,
      trial: {
        available: false,
        active: true,
        plan: "business" as const,
        started_at: "2026-06-01T00:00:00.000Z",
        ends_at: "2026-06-15T00:00:00.000Z",
        used_at: "2026-06-01T00:00:00.000Z",
        converted_at: null,
        expired_at: null,
        days_remaining: 14
      }
    };
    const switchTrialPlan = vi.fn().mockResolvedValue(switchedSummary);
    const app = createServer({ billingManagement: { switchTrialPlan } });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/billing/trial/plan",
        cookies: { [SESSION_COOKIE_NAME]: "session-secret" },
        headers: { "x-csrf-token": buildCsrfToken("session-secret") },
        payload: { target_plan: "business" }
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().billing.plan).toBe("business");
      expect(switchTrialPlan).toHaveBeenCalledWith({
        organization_id: "org_1",
        target_plan: "business",
        now: expect.any(String)
      });
    } finally {
      await app.close();
    }
  });

  it("audits rate-limited POST /v2/offers/checkout attempts before calling Turnstile or Stripe", async () => {
    const createAuditLog = vi.fn().mockResolvedValue(undefined);
    const verifyTurnstile = vi.fn().mockResolvedValue({ ok: true });
    const createCheckoutLink = vi.fn();
    const claimRequest = vi.fn(async (input: { bucket?: string; limit: number }) =>
      input.bucket === "billing-checkout-account"
        ? { allowed: false, limit: input.limit, remaining: 0, retry_after_ms: 900_000 }
        : { allowed: true, limit: input.limit, remaining: input.limit - 1, retry_after_ms: 0 }
    );
    const app = createServer({
      authRateLimiter: { claimRequest },
      turnstileVerifier: { verify: verifyTurnstile },
      auditLogging: { createAuditLog },
      billingManagement: { createCheckoutLink },
      offers: mockedObject<NonNullable<ApiServerDependencies["offers"]>>({
        enabled: true,
        verifyQuote: vi.fn().mockReturnValue({
          claim_id: "claim_1",
          version_id: "ver_1",
          target_plan: "team",
          interval: "month",
          additional_capacity_units: 0,
          expires_at: "2099-01-01T00:00:00.000Z"
        })
      })
    });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v2/offers/checkout",
        cookies: { [SESSION_COOKIE_NAME]: "session-secret" },
        headers: { "x-csrf-token": buildCsrfToken("session-secret") },
        payload: { confirmation_token: "quote-token-1", turnstile_token: "cf-token" }
      });
      expect(response.statusCode).toBe(429);
      expect(response.json()).toEqual({ error: "rate_limited" });
      expect(verifyTurnstile).not.toHaveBeenCalled();
      expect(createCheckoutLink).not.toHaveBeenCalled();
      expect(createAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          organization_id: "org_1",
          action: "offer.customer.checkout",
          status: "failure",
          metadata: expect.objectContaining({ reason: "rate_limited", target_plan: "team" })
        })
      );
    } finally {
      await app.close();
    }
  });
});
