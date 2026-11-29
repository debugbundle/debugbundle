import { describe, expect, it, vi } from "vitest";
import { mockedObject } from "../../helpers/vitest.ts";
import { WebhookMonthlyAllowanceError } from "../../../packages/storage/src/webhook-delivery-admission.js";
import {
  type ApiServerDependencies,
  createWebhookRouteServer as createServer
} from "../../helpers/api-webhook-server.js";

describe("API webhook test deliveries", () => {
  it("should validate webhook test-delivery payload", async (): Promise<void> => {
    const app = createServer();

    const response = await app.inject({
      method: "POST",
      url: "/v1/webhooks/11111111-1111-4111-8111-111111111111/test?project_id=00000000-0000-4000-8000-000000000001",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {
        event_type: "not-a-webhook-event"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_payload" });
  });

  it("should return webhook_not_found for out-of-scope webhook test delivery", async (): Promise<void> => {
    const webhookTesting = {
      triggerTestDelivery: vi.fn().mockResolvedValue(null)
    };
    const app = createServer({ webhookTesting });

    const response = await app.inject({
      method: "POST",
      url: "/v1/webhooks/11111111-1111-4111-8111-111111111111/test?project_id=00000000-0000-4000-8000-000000000001",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      }
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: "webhook_not_found" });
  });

  it("returns the existing test response shapes from transactional admission", async () => {
    const allowance = {
      used: 100,
      limit: 100,
      starts_at: "2026-11-01T00:00:00.000Z",
      ends_at: "2099-01-01T00:00:00.000Z"
    };
    const triggerTestDelivery = vi
      .fn()
      .mockRejectedValueOnce(new WebhookMonthlyAllowanceError(allowance))
      .mockResolvedValueOnce({
        delivery_id: "del_123",
        event_type: "bundle.created",
        monthly_allowance: { ...allowance, used: 99 }
      });
    const getBillingSummaryForOrganization = vi.fn();
    const app = createServer({
      webhookTesting: { enforcesMonthlyAllowance: true, triggerTestDelivery },
      billingManagement: mockedObject<NonNullable<ApiServerDependencies["billingManagement"]>>({
        getBillingSummaryForOrganization,
        createCheckoutLink: vi.fn(),
        createPortalLink: vi.fn()
      })
    });
    const request = {
      method: "POST" as const,
      url: "/v1/webhooks/11111111-1111-4111-8111-111111111111/test?project_id=00000000-0000-4000-8000-000000000001",
      headers: { authorization: "Bearer dbundle_mem_test" }
    };
    const exhausted = await app.inject(request);
    expect(exhausted.statusCode).toBe(429);
    expect(exhausted.headers["retry-after"]).toBeDefined();
    expect(exhausted.json()).toEqual({
      error: "monthly_quota_exceeded",
      retry_after_ms: expect.any(Number)
    });
    const admitted = await app.inject(request);
    expect(admitted.statusCode).toBe(202);
    expect(admitted.json()).toEqual({
      delivery: { delivery_id: "del_123", event_type: "bundle.created" }
    });
    expect(getBillingSummaryForOrganization).not.toHaveBeenCalled();
  });

  it("should reject webhook test delivery when the monthly webhook quota is exhausted", async (): Promise<void> => {
    const webhookTesting = {
      triggerTestDelivery: vi.fn().mockResolvedValue({
        delivery_id: "del_123",
        event_type: "verification.passed"
      })
    };
    const queueProjectOperationalEmailDelivery = vi
      .fn()
      .mockResolvedValue({ delivery_id: "op_123", created: true });
    const billingManagement = mockedObject<NonNullable<ApiServerDependencies["billingManagement"]>>(
      {
        getBillingSummaryForOrganization: vi.fn().mockResolvedValue({
          plan: "free",
          stripe_customer_id: null,
          active_projects: 1,
          capacity_units: {
            total: 1,
            included: 1,
            additional_purchased: 0,
            pending_reduction: null
          },
          usage_window: {
            starts_at: "2026-05-01T00:00:00.000Z",
            ends_at: "2099-01-01T00:00:00.000Z"
          },
          allowances: {
            monthly_bundle_requests: { used: 0, limit: 25 },
            monthly_raw_ingested_events: { used: 0, limit: 750 },
            retained_bundle_cap: { used: 0, limit: 5 },
            monthly_remote_activations: { used: 0, limit: 0 },
            monthly_alert_deliveries: { used: 0, limit: 25 },
            monthly_webhook_deliveries: { used: 100, limit: 100 }
          }
        }),
        createCheckoutLink: vi.fn().mockResolvedValue(null),
        createPortalLink: vi.fn().mockResolvedValue(null)
      }
    );
    const app = createServer({
      webhookTesting,
      billingManagement,
      operationalEmailDelivery: { queueProjectOperationalEmailDelivery }
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/webhooks/11111111-1111-4111-8111-111111111111/test?project_id=00000000-0000-4000-8000-000000000001",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      }
    });

    expect(response.statusCode).toBe(429);
    expect(response.headers["retry-after"]).toBeDefined();
    expect(response.json()).toEqual({
      error: "monthly_quota_exceeded",
      retry_after_ms: expect.any(Number)
    });
    expect(billingManagement.getBillingSummaryForOrganization).toHaveBeenCalledWith({
      organization_id: "org_123",
      now: expect.any(String)
    });
    expect(webhookTesting.triggerTestDelivery).not.toHaveBeenCalled();
    expect(queueProjectOperationalEmailDelivery).toHaveBeenCalledWith(
      expect.objectContaining({
        project_id: "00000000-0000-4000-8000-000000000001",
        kind: "allowance_limit_reached"
      })
    );
  });

  it("queues an 80 percent webhook allowance warning after a successful test delivery", async (): Promise<void> => {
    const webhookTesting = {
      triggerTestDelivery: vi.fn().mockResolvedValue({
        delivery_id: "del_123",
        event_type: "verification.passed"
      })
    };
    const queueProjectOperationalEmailDelivery = vi
      .fn()
      .mockResolvedValue({ delivery_id: "op_123", created: true });
    const billingManagement = mockedObject<NonNullable<ApiServerDependencies["billingManagement"]>>(
      {
        getBillingSummaryForOrganization: vi.fn().mockResolvedValue({
          plan: "solo",
          stripe_customer_id: null,
          active_projects: 1,
          capacity_units: {
            total: 3,
            included: 3,
            additional_purchased: 0,
            pending_reduction: null
          },
          usage_window: {
            starts_at: "2026-05-01T00:00:00.000Z",
            ends_at: "2099-01-01T00:00:00.000Z"
          },
          allowances: {
            monthly_bundle_requests: { used: 0, limit: 750 },
            monthly_raw_ingested_events: { used: 0, limit: 10500 },
            retained_bundle_cap: { used: 0, limit: 450 },
            monthly_remote_activations: { used: 0, limit: 75 },
            monthly_alert_deliveries: { used: 0, limit: 225 },
            monthly_webhook_deliveries: { used: 599, limit: 750 }
          }
        }),
        createCheckoutLink: vi.fn().mockResolvedValue(null),
        createPortalLink: vi.fn().mockResolvedValue(null)
      }
    );
    const app = createServer({
      webhookTesting,
      billingManagement,
      operationalEmailDelivery: { queueProjectOperationalEmailDelivery }
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/webhooks/11111111-1111-4111-8111-111111111111/test?project_id=00000000-0000-4000-8000-000000000001",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      }
    });

    expect(response.statusCode).toBe(202);
    expect(queueProjectOperationalEmailDelivery).toHaveBeenCalledWith(
      expect.objectContaining({
        project_id: "00000000-0000-4000-8000-000000000001",
        kind: "allowance_warning_80"
      })
    );
  });

  it("should enqueue webhook test delivery with verification.passed default", async (): Promise<void> => {
    const webhookTesting = {
      triggerTestDelivery: vi.fn().mockResolvedValue({
        delivery_id: "del_123",
        event_type: "verification.passed"
      })
    };
    const app = createServer({ webhookTesting });

    const response = await app.inject({
      method: "POST",
      url: "/v1/webhooks/11111111-1111-4111-8111-111111111111/test?project_id=00000000-0000-4000-8000-000000000001",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      }
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({
      delivery: {
        delivery_id: "del_123",
        event_type: "verification.passed"
      }
    });
    expect(webhookTesting.triggerTestDelivery).toHaveBeenCalledWith({
      organization_id: "org_123",
      project_id: "00000000-0000-4000-8000-000000000001",
      webhook_id: "11111111-1111-4111-8111-111111111111",
      event_type: "verification.passed",
      actor_user_id: "usr_123",
      actor_role: "owner"
    });
  });
});
