import { describe, expect, it, vi } from "vitest";

import {
  createServer,
  defaultProjectAccess,
  type ApiServerDependencies
} from "../../helpers/alert-api.ts";
import { mockedObject } from "../../helpers/vitest.ts";

describe("alert outbound target validation", () => {
  it.each([
    ["webhook", "target_url", "http://169.254.169.254/latest/meta-data/"],
    ["discord", "webhook_url", "http://127.0.0.1/alerts"],
    ["slack", "webhook_url", "https://user:pass@hooks.example.com/alerts"]
  ] as const)("rejects an unsafe %s URL on create and update", async (channel, key, target) => {
    const alertManagement = mockedObject<NonNullable<ApiServerDependencies["alertManagement"]>>({
      listAlertsForOrganization: vi.fn().mockResolvedValue([]),
      createAlertForOrganization: vi.fn(),
      updateAlertForOrganization: vi.fn(),
      deleteAlertForOrganization: vi.fn()
    });
    const app = createServer({ alertManagement });
    const headers = { authorization: "Bearer dbundle_mem_test" };
    const config = { [key]: target };
    const create = await app.inject({
      method: "POST",
      url: "/v1/alerts",
      headers,
      payload: {
        project_id: defaultProjectAccess.project_id,
        channel,
        condition_type: "new_incident",
        config
      }
    });
    const update = await app.inject({
      method: "PATCH",
      url: `/v1/alerts/22222222-2222-4222-8222-222222222222?project_id=${defaultProjectAccess.project_id}`,
      headers,
      payload: { channel, config }
    });

    expect(create.statusCode).toBe(400);
    expect(create.json()).toEqual({ error: "alert_target_blocked" });
    expect(update.statusCode).toBe(400);
    expect(update.json()).toEqual({ error: "alert_target_blocked" });
    expect(alertManagement.createAlertForOrganization).not.toHaveBeenCalled();
    expect(alertManagement.updateAlertForOrganization).not.toHaveBeenCalled();
    await app.close();
  });
});

describe("api alert routes", () => {
  it("should create alert scoped to member organization", async (): Promise<void> => {
    const alertManagement = {
      listAlertsForOrganization: vi.fn().mockResolvedValue([]),
      createAlertForOrganization: vi.fn().mockResolvedValue({
        alert_id: "22222222-2222-4222-8222-222222222222",
        project_id: "00000000-0000-4000-8000-000000000001",
        created_by_user_id: "usr_123",
        service_id: null,
        channel: "email",
        condition_type: "new_incident",
        severity_min: null,
        severity_lifecycle_scope: null,
        cooldown_seconds: 0,
        config: { to: "owner@example.com" },
        is_enabled: true,
        created_at: "2026-03-15T00:00:00.000Z",
        updated_at: "2026-03-15T00:00:00.000Z"
      }),
      updateAlertForOrganization: vi.fn().mockResolvedValue(null),
      deleteAlertForOrganization: vi.fn().mockResolvedValue(null)
    };
    const app = createServer({ alertManagement });

    const response = await app.inject({
      method: "POST",
      url: "/v1/alerts",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {
        project_id: "00000000-0000-4000-8000-000000000001",
        channel: "email",
        condition_type: "new_incident",
        config: { to: "owner@example.com" }
      }
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      alert: {
        alert_id: "22222222-2222-4222-8222-222222222222",
        project_id: "00000000-0000-4000-8000-000000000001",
        created_by_user_id: "usr_123",
        service_id: null,
        channel: "email",
        condition_type: "new_incident",
        severity_min: null,
        severity_lifecycle_scope: null,
        cooldown_seconds: 0,
        config: { to: "owner@example.com" },
        is_enabled: true,
        created_at: "2026-03-15T00:00:00.000Z",
        updated_at: "2026-03-15T00:00:00.000Z"
      }
    });
  });

  it("reveals a custom alert-webhook secret only on creation and explicit rotation", async (): Promise<void> => {
    const alert = {
      alert_id: "22222222-2222-4222-8222-222222222222",
      project_id: defaultProjectAccess.project_id,
      created_by_user_id: "usr_123",
      service_id: null,
      channel: "webhook",
      condition_type: "new_incident",
      severity_min: null,
      severity_lifecycle_scope: null,
      cooldown_seconds: 0,
      config: { target_url: "https://hooks.example.test/alert" },
      is_enabled: true,
      created_at: "2026-03-15T00:00:00.000Z",
      updated_at: "2026-03-15T00:00:00.000Z"
    };
    const alertManagement = {
      listAlertsForOrganization: vi.fn().mockResolvedValue([alert]),
      createAlertForOrganization: vi.fn().mockResolvedValue(alert),
      updateAlertForOrganization: vi.fn().mockResolvedValue(alert),
      deleteAlertForOrganization: vi.fn().mockResolvedValue(null)
    };
    const app = createServer({ alertManagement });
    const headers = { authorization: "Bearer dbundle_mem_test" };
    const legacy = await app.inject({
      method: "POST",
      url: "/v1/alerts",
      headers,
      payload: {
        project_id: alert.project_id,
        channel: "webhook",
        condition_type: "new_incident",
        config: alert.config
      }
    });
    expect(legacy.statusCode).toBe(201);
    expect(legacy.json().alert).not.toHaveProperty("signing_secret");
    const created = await app.inject({
      method: "POST",
      url: "/v1/alerts",
      headers,
      payload: {
        project_id: alert.project_id,
        channel: "webhook",
        condition_type: "new_incident",
        config: alert.config,
        signing: "hmac_sha256_v1"
      }
    });
    const firstSecret = created.json().alert.signing_secret as string;
    expect(created.statusCode).toBe(201);
    expect(firstSecret).toMatch(/^dbundle_asec_[A-Za-z0-9_-]{43}$/);
    expect(alertManagement.createAlertForOrganization).toHaveBeenCalledWith(
      expect.objectContaining({ signing_secret: firstSecret })
    );

    const rotated = await app.inject({
      method: "PATCH",
      headers,
      url: `/v1/alerts/${alert.alert_id}?project_id=${alert.project_id}`,
      payload: { channel: "webhook", rotate_signing_secret: true }
    });
    const nextSecret = rotated.json().alert.signing_secret as string;
    expect(rotated.statusCode).toBe(200);
    expect(nextSecret).toMatch(/^dbundle_asec_[A-Za-z0-9_-]{43}$/);
    expect(nextSecret).not.toBe(firstSecret);
    expect(alertManagement.updateAlertForOrganization).toHaveBeenCalledWith(
      expect.objectContaining({ signing_secret: nextSecret })
    );

    const listed = await app.inject({
      method: "GET",
      headers,
      url: `/v1/alerts?project_id=${alert.project_id}`
    });
    expect(listed.json().alerts[0]).not.toHaveProperty("signing_secret");
    await app.close();
  });

  it("defaults severity-threshold alert lifecycle scope to both on create", async (): Promise<void> => {
    const alertManagement = {
      listAlertsForOrganization: vi.fn().mockResolvedValue([]),
      createAlertForOrganization: vi.fn().mockResolvedValue({
        alert_id: "22222222-2222-4222-8222-222222222222",
        project_id: "00000000-0000-4000-8000-000000000001",
        created_by_user_id: "usr_123",
        service_id: null,
        channel: "email",
        condition_type: "severity_threshold",
        severity_min: "high",
        severity_lifecycle_scope: "both",
        cooldown_seconds: 86400,
        config: { to: "owner@example.com" },
        is_enabled: true,
        created_at: "2026-03-15T00:00:00.000Z",
        updated_at: "2026-03-15T00:00:00.000Z"
      }),
      updateAlertForOrganization: vi.fn().mockResolvedValue(null),
      deleteAlertForOrganization: vi.fn().mockResolvedValue(null)
    };
    const app = createServer({ alertManagement });

    const response = await app.inject({
      method: "POST",
      url: "/v1/alerts",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {
        project_id: "00000000-0000-4000-8000-000000000001",
        channel: "email",
        condition_type: "severity_threshold",
        severity_min: "high",
        cooldown_seconds: 86400,
        config: { to: "owner@example.com" }
      }
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      alert: {
        alert_id: "22222222-2222-4222-8222-222222222222",
        project_id: "00000000-0000-4000-8000-000000000001",
        created_by_user_id: "usr_123",
        service_id: null,
        channel: "email",
        condition_type: "severity_threshold",
        severity_min: "high",
        severity_lifecycle_scope: "both",
        cooldown_seconds: 86400,
        config: { to: "owner@example.com" },
        is_enabled: true,
        created_at: "2026-03-15T00:00:00.000Z",
        updated_at: "2026-03-15T00:00:00.000Z"
      }
    });
    expect(alertManagement.createAlertForOrganization).toHaveBeenCalledWith(
      expect.objectContaining({
        condition_type: "severity_threshold",
        severity_min: "high",
        severity_lifecycle_scope: "both"
      })
    );
  });

  it("should validate alert creation payload and return project_not_found", async (): Promise<void> => {
    const alertManagement = {
      listAlertsForOrganization: vi.fn().mockResolvedValue([]),
      createAlertForOrganization: vi.fn().mockResolvedValue(null),
      updateAlertForOrganization: vi.fn().mockResolvedValue(null),
      deleteAlertForOrganization: vi.fn().mockResolvedValue(null)
    };
    const app = createServer({ alertManagement });

    const invalidBody = await app.inject({
      method: "POST",
      url: "/v1/alerts",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {
        project_id: "00000000-0000-4000-8000-000000000001",
        channel: "sms",
        condition_type: "new_incident",
        config: { to: "owner@example.com" }
      }
    });
    const missingProject = await app.inject({
      method: "POST",
      url: "/v1/alerts",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {
        project_id: "00000000-0000-4000-8000-000000000001",
        channel: "email",
        condition_type: "new_incident",
        config: { to: "owner@example.com" }
      }
    });
    const missingRecipient = await app.inject({
      method: "POST",
      url: "/v1/alerts",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {
        project_id: "00000000-0000-4000-8000-000000000001",
        channel: "email",
        condition_type: "new_incident",
        config: {}
      }
    });

    expect(invalidBody.statusCode).toBe(400);
    expect(invalidBody.json()).toEqual({ error: "invalid_payload" });
    expect(missingRecipient.statusCode).toBe(400);
    expect(missingRecipient.json()).toEqual({ error: "invalid_payload" });
    expect(missingProject.statusCode).toBe(404);
    expect(missingProject.json()).toEqual({ error: "project_not_found" });
  });

  it("accepts connected slack destination ids for team organizations", async (): Promise<void> => {
    const alertManagement = {
      listAlertsForOrganization: vi.fn().mockResolvedValue([]),
      createAlertForOrganization: vi.fn().mockResolvedValue({
        alert_id: "22222222-2222-4222-8222-222222222222",
        project_id: "00000000-0000-4000-8000-000000000001",
        created_by_user_id: "usr_123",
        service_id: null,
        channel: "slack",
        condition_type: "error_spike",
        severity_min: "critical",
        severity_lifecycle_scope: null,
        cooldown_seconds: 0,
        config: { slack_destination_id: "11111111-1111-4111-8111-111111111111" },
        is_enabled: true,
        created_at: "2026-03-15T00:00:00.000Z",
        updated_at: "2026-03-15T00:00:00.000Z"
      }),
      updateAlertForOrganization: vi.fn().mockResolvedValue(null),
      deleteAlertForOrganization: vi.fn().mockResolvedValue(null)
    };
    const app = createServer({
      alertManagement,
      billingManagement: mockedObject<NonNullable<ApiServerDependencies["billingManagement"]>>({
        getBillingSummaryForOrganization: vi.fn().mockResolvedValue({ plan: "team" })
      }),
      slackManagement: mockedObject<NonNullable<ApiServerDependencies["slackManagement"]>>({
        listSlackDestinationsForProjectInOrganization: vi.fn().mockResolvedValue([]),
        getSlackDestinationForOrganization: vi.fn().mockResolvedValue({
          slack_destination_id: "11111111-1111-4111-8111-111111111111",
          organization_id: "org_123",
          slack_team_id: "T123",
          slack_team_name: "Acme",
          slack_channel_id: "C123",
          slack_channel_name: "#alerts",
          installed_by_member_id: "usr_123",
          is_active: true,
          created_at: "2026-05-13T10:00:00.000Z",
          updated_at: "2026-05-13T10:00:00.000Z"
        }),
        upsertSlackDestinationForOrganization: vi
          .fn()
          .mockResolvedValue({ slack_destination_id: "sd_123" }),
        deleteSlackDestinationForProjectInOrganization: vi.fn().mockResolvedValue(null)
      })
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/alerts",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {
        project_id: "00000000-0000-4000-8000-000000000001",
        channel: "slack",
        condition_type: "error_spike",
        severity_min: "critical",
        config: {
          slack_destination_id: "11111111-1111-4111-8111-111111111111"
        }
      }
    });

    expect(response.statusCode).toBe(201);
    expect(alertManagement.createAlertForOrganization).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: "slack",
        config: {
          slack_destination_id: "11111111-1111-4111-8111-111111111111"
        }
      })
    );
  });

  it("should update alert fields scoped to member organization", async (): Promise<void> => {
    const createAuditLog = vi.fn().mockResolvedValue(undefined);
    const alertManagement = {
      listAlertsForOrganization: vi.fn().mockResolvedValue([]),
      createAlertForOrganization: vi.fn().mockResolvedValue(null),
      updateAlertForOrganization: vi.fn().mockResolvedValue({
        alert_id: "22222222-2222-4222-8222-222222222222",
        project_id: "00000000-0000-4000-8000-000000000001",
        created_by_user_id: "usr_123",
        service_id: "33333333-3333-4333-8333-333333333333",
        channel: "webhook",
        condition_type: "severity_threshold",
        severity_min: "high",
        severity_lifecycle_scope: "incident_regressed",
        cooldown_seconds: 0,
        config: { target_url: "https://hooks.example.test/alerts" },
        is_enabled: false,
        created_at: "2026-03-15T00:00:00.000Z",
        updated_at: "2026-03-15T00:05:00.000Z"
      }),
      deleteAlertForOrganization: vi.fn().mockResolvedValue(null)
    };
    const app = createServer({ alertManagement, auditLogging: { createAuditLog } });

    const response = await app.inject({
      method: "PATCH",
      url: "/v1/alerts/22222222-2222-4222-8222-222222222222?project_id=00000000-0000-4000-8000-000000000001",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {
        channel: "webhook",
        condition_type: "severity_threshold",
        service_id: "33333333-3333-4333-8333-333333333333",
        severity_min: "high",
        severity_lifecycle_scope: "incident_regressed",
        config: { target_url: "https://hooks.example.test/alerts" },
        is_enabled: false
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      alert: {
        alert_id: "22222222-2222-4222-8222-222222222222",
        project_id: "00000000-0000-4000-8000-000000000001",
        created_by_user_id: "usr_123",
        service_id: "33333333-3333-4333-8333-333333333333",
        channel: "webhook",
        condition_type: "severity_threshold",
        severity_min: "high",
        severity_lifecycle_scope: "incident_regressed",
        cooldown_seconds: 0,
        config: { target_url: "https://hooks.example.test/alerts" },
        is_enabled: false,
        created_at: "2026-03-15T00:00:00.000Z",
        updated_at: "2026-03-15T00:05:00.000Z"
      }
    });
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        organization_id: "org_123",
        actor_user_id: "usr_123",
        actor_type: "member_token",
        action: "alert.update",
        target_type: "alert",
        target_id: "22222222-2222-4222-8222-222222222222",
        status: "success",
        occurred_at: expect.any(String),
        metadata: expect.objectContaining({
          update_keys: [
            "service_id",
            "condition_type",
            "severity_min",
            "severity_lifecycle_scope",
            "is_enabled",
            "channel",
            "config"
          ],
          channel: "webhook",
          condition_type: "severity_threshold",
          is_enabled: false
        })
      })
    );
  });

  it("should validate alert update payload and not found cases", async (): Promise<void> => {
    const alertManagement = {
      listAlertsForOrganization: vi.fn().mockResolvedValue([]),
      createAlertForOrganization: vi.fn().mockResolvedValue(null),
      updateAlertForOrganization: vi.fn().mockResolvedValue(null),
      deleteAlertForOrganization: vi.fn().mockResolvedValue(null)
    };
    const app = createServer({ alertManagement });

    const invalidPayload = await app.inject({
      method: "PATCH",
      url: "/v1/alerts/22222222-2222-4222-8222-222222222222?project_id=00000000-0000-4000-8000-000000000001",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {}
    });
    const notFound = await app.inject({
      method: "PATCH",
      url: "/v1/alerts/22222222-2222-4222-8222-222222222222?project_id=00000000-0000-4000-8000-000000000001",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {
        is_enabled: false
      }
    });
    const configWithoutChannel = await app.inject({
      method: "PATCH",
      url: "/v1/alerts/22222222-2222-4222-8222-222222222222?project_id=00000000-0000-4000-8000-000000000001",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {
        config: { to: "owner@example.com" }
      }
    });

    expect(invalidPayload.statusCode).toBe(400);
    expect(invalidPayload.json()).toEqual({ error: "invalid_payload" });
    expect(configWithoutChannel.statusCode).toBe(400);
    expect(configWithoutChannel.json()).toEqual({ error: "invalid_payload" });
    expect(notFound.statusCode).toBe(404);
    expect(notFound.json()).toEqual({ error: "alert_not_found" });
  });

  it("should validate alert update/delete params and forward nullable update clears", async (): Promise<void> => {
    const alertManagement = {
      listAlertsForOrganization: vi.fn().mockResolvedValue([]),
      createAlertForOrganization: vi.fn().mockResolvedValue(null),
      updateAlertForOrganization: vi.fn().mockResolvedValue({
        alert_id: "22222222-2222-4222-8222-222222222222",
        project_id: "00000000-0000-4000-8000-000000000001",
        created_by_user_id: "usr_123",
        service_id: null,
        channel: "email",
        condition_type: "new_incident",
        severity_min: null,
        severity_lifecycle_scope: null,
        cooldown_seconds: 0,
        config: { to: "owner@example.com" },
        is_enabled: true,
        created_at: "2026-03-15T00:00:00.000Z",
        updated_at: "2026-03-15T00:05:00.000Z"
      }),
      deleteAlertForOrganization: vi.fn().mockResolvedValue(null)
    };
    const app = createServer({ alertManagement });

    const invalidUpdateParams = await app.inject({
      method: "PATCH",
      url: "/v1/alerts/not-a-uuid",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {
        is_enabled: false
      }
    });
    const clearedUpdate = await app.inject({
      method: "PATCH",
      url: "/v1/alerts/22222222-2222-4222-8222-222222222222?project_id=00000000-0000-4000-8000-000000000001",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {
        service_id: null,
        severity_min: null,
        channel: "email",
        config: null,
        is_enabled: true
      }
    });
    const invalidDeleteParams = await app.inject({
      method: "DELETE",
      url: "/v1/alerts/not-a-uuid",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      }
    });

    expect(invalidUpdateParams.statusCode).toBe(400);
    expect(invalidUpdateParams.json()).toEqual({ error: "invalid_alert_id" });
    expect(clearedUpdate.statusCode).toBe(200);
    expect(alertManagement.updateAlertForOrganization).toHaveBeenCalledWith({
      organization_id: "org_123",
      alert_id: "22222222-2222-4222-8222-222222222222",
      project_id: "00000000-0000-4000-8000-000000000001",
      actor_user_id: "usr_123",
      actor_role: "owner",
      service_id: null,
      channel: "email",
      severity_min: null,
      config: null,
      is_enabled: true
    });
    expect(invalidDeleteParams.statusCode).toBe(400);
    expect(invalidDeleteParams.json()).toEqual({ error: "invalid_alert_id" });
  });

  it("should return alert_not_found when patch/delete routes are mounted without alert management", async (): Promise<void> => {
    const app = createServer({ alertManagement: undefined });

    const updated = await app.inject({
      method: "PATCH",
      url: "/v1/alerts/11111111-1111-4111-8111-111111111111?project_id=00000000-0000-4000-8000-000000000001",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {
        is_enabled: false
      }
    });
    const deleted = await app.inject({
      method: "DELETE",
      url: "/v1/alerts/11111111-1111-4111-8111-111111111111?project_id=00000000-0000-4000-8000-000000000001",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      }
    });

    expect(updated.statusCode).toBe(404);
    expect(updated.json()).toEqual({ error: "alert_not_found" });
    expect(deleted.statusCode).toBe(404);
    expect(deleted.json()).toEqual({ error: "alert_not_found" });
  });

  it("should delete alert scoped to member organization", async (): Promise<void> => {
    const alertManagement = {
      listAlertsForOrganization: vi.fn().mockResolvedValue([]),
      createAlertForOrganization: vi.fn().mockResolvedValue(null),
      updateAlertForOrganization: vi.fn().mockResolvedValue(null),
      deleteAlertForOrganization: vi.fn().mockResolvedValue({
        alert_id: "22222222-2222-4222-8222-222222222222"
      })
    };
    const app = createServer({ alertManagement });

    const response = await app.inject({
      method: "DELETE",
      url: "/v1/alerts/22222222-2222-4222-8222-222222222222?project_id=00000000-0000-4000-8000-000000000001",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      }
    });

    expect(response.statusCode).toBe(204);
    expect(alertManagement.deleteAlertForOrganization).toHaveBeenCalledWith({
      organization_id: "org_123",
      project_id: "00000000-0000-4000-8000-000000000001",
      alert_id: "22222222-2222-4222-8222-222222222222",
      actor_user_id: "usr_123",
      actor_role: "owner"
    });
  });

  it("should audit create and delete failures when targets are missing", async (): Promise<void> => {
    const createAuditLog = vi.fn().mockResolvedValue(undefined);
    const alertManagement = {
      listAlertsForOrganization: vi.fn().mockResolvedValue([]),
      createAlertForOrganization: vi.fn().mockResolvedValue(null),
      updateAlertForOrganization: vi.fn().mockResolvedValue(null),
      deleteAlertForOrganization: vi.fn().mockResolvedValue(null)
    };
    const app = createServer({ alertManagement, auditLogging: { createAuditLog } });

    const created = await app.inject({
      method: "POST",
      url: "/v1/alerts",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      },
      payload: {
        project_id: "00000000-0000-4000-8000-000000000001",
        channel: "email",
        condition_type: "new_incident",
        config: { to: "owner@example.com" }
      }
    });
    const deleted = await app.inject({
      method: "DELETE",
      url: "/v1/alerts/22222222-2222-4222-8222-222222222222?project_id=00000000-0000-4000-8000-000000000001",
      headers: {
        authorization: "Bearer dbundle_mem_test"
      }
    });

    expect(created.statusCode).toBe(404);
    expect(deleted.statusCode).toBe(404);
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "alert.create",
        status: "failure",
        metadata: expect.objectContaining({ reason: "project_not_found" })
      })
    );
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "alert.delete",
        status: "failure",
        metadata: { reason: "alert_not_found" }
      })
    );
  });

  it("should allow environment filters by default and return 503 when writes are explicitly disabled", async (): Promise<void> => {
    const createdAlert = {
      alert_id: "22222222-2222-4222-8222-222222222222",
      project_id: defaultProjectAccess.project_id,
      created_by_user_id: "usr_123",
      service_id: null,
      channel: "email" as const,
      condition_type: "new_incident" as const,
      severity_min: null,
      severity_lifecycle_scope: null,
      cooldown_seconds: 0,
      config: { to: "owner@example.com" },
      environments: ["production"],
      is_enabled: true,
      created_at: "2026-03-15T00:00:00.000Z",
      updated_at: "2026-03-15T00:00:00.000Z"
    };
    const alertManagement = {
      listAlertsForOrganization: vi.fn().mockResolvedValue([]),
      createAlertForOrganization: vi.fn().mockResolvedValue(createdAlert),
      updateAlertForOrganization: vi.fn().mockResolvedValue(createdAlert),
      deleteAlertForOrganization: vi.fn().mockResolvedValue(null)
    };
    const headers = { authorization: "Bearer dbundle_mem_test" };

    const enabledApp = createServer({ alertManagement });
    const createOk = await enabledApp.inject({
      method: "POST",
      url: "/v1/alerts",
      headers,
      payload: {
        project_id: defaultProjectAccess.project_id,
        channel: "email",
        condition_type: "new_incident",
        config: { to: "owner@example.com" },
        environments: ["production", "production"]
      }
    });
    expect(createOk.statusCode).toBe(201);
    expect(alertManagement.createAlertForOrganization).toHaveBeenCalledWith(
      expect.objectContaining({ environments: ["production"] })
    );
    await enabledApp.close();

    const disabledApp = createServer({
      alertManagement,
      alertEnvironmentWritesEnabled: false
    });
    const createBlocked = await disabledApp.inject({
      method: "POST",
      url: "/v1/alerts",
      headers,
      payload: {
        project_id: defaultProjectAccess.project_id,
        channel: "email",
        condition_type: "new_incident",
        config: { to: "owner@example.com" },
        environments: ["production"]
      }
    });
    const updateBlocked = await disabledApp.inject({
      method: "PATCH",
      url: `/v1/alerts/${createdAlert.alert_id}?project_id=${defaultProjectAccess.project_id}`,
      headers,
      payload: { environments: ["staging"] }
    });
    expect(createBlocked.statusCode).toBe(503);
    expect(createBlocked.json()).toEqual({ error: "alert_environment_writes_disabled" });
    expect(updateBlocked.statusCode).toBe(503);
    expect(updateBlocked.json()).toEqual({ error: "alert_environment_writes_disabled" });
    await disabledApp.close();
  });
});
