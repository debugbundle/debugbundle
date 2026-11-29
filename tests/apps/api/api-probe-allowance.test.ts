import type { createApiServer } from "../../../apps/api/src/server.ts";
import { describe, expect, it, vi } from "vitest";
import { mockedObject } from "../../helpers/vitest.ts";
import {
  createProbeRouteServer as createServer,
  useTestProbeTriggerSecret
} from "../../helpers/api-probe-server.js";
import { ProjectProbeAllowanceError } from "../../../packages/storage/src/project-probe-errors.js";
type ApiServerDependencies = Parameters<typeof createApiServer>[0];

describe("API probe allowance", () => {
  useTestProbeTriggerSecret();

  it("should reject remote probe activation when monthly activation quota is exhausted", async (): Promise<void> => {
    const createProbeActivationForProjectInOrganization = vi.fn();
    const queueProjectOperationalEmailDelivery = vi
      .fn()
      .mockResolvedValue({ delivery_id: "op_123", created: true });
    const app = createServer({
      billingManagement: {
        getBillingSummaryForOrganization: vi.fn().mockResolvedValue({
          plan: "solo",
          stripe_customer_id: null,
          active_projects: 2,
          capacity_units: {
            total: 3,
            included: 3,
            additional_purchased: 0
          },
          usage_window: {
            starts_at: "2026-03-01T00:00:00.000Z",
            ends_at: "2026-04-01T00:00:00.000Z"
          },
          allowances: {
            monthly_bundle_requests: { used: 0, limit: 750 },
            monthly_raw_ingested_events: { used: 0, limit: 10500 },
            retained_bundle_cap: { used: 0, limit: 450 },
            monthly_remote_activations: { used: 75, limit: 75 },
            monthly_alert_deliveries: { used: 0, limit: 225 },
            monthly_webhook_deliveries: { used: 0, limit: 750 }
          }
        })
      },
      probeManagement: {
        listActiveProbesForProject: vi.fn().mockResolvedValue([]),
        listActiveProbesForProjectInOrganization: vi
          .fn()
          .mockResolvedValue({ organization_plan: "solo", activations: [] }),
        createProbeActivationForProjectInOrganization,
        deactivateProbeActivationForProjectInOrganization: vi.fn().mockResolvedValue(null)
      },
      operationalEmailDelivery: { queueProjectOperationalEmailDelivery }
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/projects/00000000-0000-4000-8000-000000000001/probes/activate",
      headers: { authorization: "Bearer dbundle_mem_test" },
      payload: {
        label_pattern: "checkout.*",
        service: "*",
        environment: "*",
        ttl_seconds: 300,
        trigger_ttl_seconds: 300
      }
    });

    expect(response.statusCode).toBe(429);
    expect(response.json()).toMatchObject({ error: "monthly_quota_exceeded" });
    expect(response.headers["retry-after"]).toBeDefined();
    expect(createProbeActivationForProjectInOrganization).not.toHaveBeenCalled();
    expect(queueProjectOperationalEmailDelivery).toHaveBeenCalledWith(
      expect.objectContaining({
        project_id: "00000000-0000-4000-8000-000000000001",
        kind: "allowance_limit_reached"
      })
    );
  });

  it("keeps the existing quota response when transactional probe admission rejects the request", async () => {
    const create = vi.fn().mockRejectedValue(
      new ProjectProbeAllowanceError({
        used: 75,
        limit: 75,
        starts_at: "2026-11-01T00:00:00Z",
        ends_at: "2026-12-01T00:00:00Z"
      })
    );
    const getBillingSummaryForOrganization = vi.fn();
    const app = createServer({
      atomicMonthlyProbeAdmission: true,
      billingManagement: { getBillingSummaryForOrganization },
      probeManagement: mockedObject<NonNullable<ApiServerDependencies["probeManagement"]>>({
        createProbeActivationForProjectInOrganization: create
      })
    });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/projects/00000000-0000-4000-8000-000000000001/probes/activate",
        headers: { authorization: "Bearer dbundle_mem_test" },
        payload: { label_pattern: "checkout.*", service: "*", environment: "*", ttl_seconds: 300 }
      });
      expect(response.statusCode).toBe(429);
      expect(response.headers["retry-after"]).toBeDefined();
      expect(response.json()).toMatchObject({ error: "monthly_quota_exceeded" });
      expect(getBillingSummaryForOrganization).not.toHaveBeenCalled();
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ enforce_monthly_allowance: true })
      );
    } finally {
      await app.close();
    }
  });

  it("queues an 80 percent allowance warning after a successful remote probe activation", async (): Promise<void> => {
    const queueProjectOperationalEmailDelivery = vi
      .fn()
      .mockResolvedValue({ delivery_id: "op_123", created: true });
    const app = createServer({
      billingManagement: {
        getBillingSummaryForOrganization: vi.fn().mockResolvedValue({
          plan: "solo",
          stripe_customer_id: null,
          active_projects: 1,
          capacity_units: {
            total: 3,
            included: 3,
            additional_purchased: 0
          },
          usage_window: {
            starts_at: "2026-03-01T00:00:00.000Z",
            ends_at: "2026-04-01T00:00:00.000Z"
          },
          allowances: {
            monthly_bundle_requests: { used: 0, limit: 750 },
            monthly_raw_ingested_events: { used: 0, limit: 10500 },
            retained_bundle_cap: { used: 0, limit: 450 },
            monthly_remote_activations: { used: 59, limit: 75 },
            monthly_alert_deliveries: { used: 0, limit: 225 },
            monthly_webhook_deliveries: { used: 0, limit: 750 }
          }
        })
      },
      operationalEmailDelivery: { queueProjectOperationalEmailDelivery }
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/projects/00000000-0000-4000-8000-000000000001/probes/activate",
      headers: { authorization: "Bearer dbundle_mem_test" },
      payload: {
        label_pattern: "checkout.*",
        service: "*",
        environment: "*",
        ttl_seconds: 300,
        trigger_ttl_seconds: 300
      }
    });

    expect(response.statusCode).toBe(201);
    expect(queueProjectOperationalEmailDelivery).toHaveBeenCalledWith(
      expect.objectContaining({
        project_id: "00000000-0000-4000-8000-000000000001",
        kind: "allowance_warning_80"
      })
    );
  });
});
