import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { describe, expect, it, vi } from "vitest";

import { CliAuthStateError, persistCliAuthState } from "../../../apps/cli/src/auth-state.js";
import {
  createAlertCommand,
  createAlertWithAuthCommand,
  deleteAlertCommand,
  deleteAlertWithAuthCommand,
  listAlertsCommand,
  listAlertsWithAuthCommand,
  updateAlertCommand,
  updateAlertWithAuthCommand
} from "../../../apps/cli/src/alert-commands.js";
import { runCli } from "../../../apps/cli/src/main.js";
import { AlertApiError } from "../../../packages/alert-client/src/index.js";

const AlertCreateOutputSchema = z
  .object({
    alert: z.object({ service_id: z.string().nullable() }).passthrough()
  })
  .strict();

describe("cli alert commands", () => {
  it("shows partial coverage by lifecycle using the saved member connection", async () => {
    const coverage = {
      complete: false,
      new_incident: { email: "configured", slack: "unknown", discord: "off", webhook: "paused" },
      incident_regressed: {
        email: "unconfigured",
        slack: "unknown",
        discord: "off",
        webhook: "paused"
      }
    };
    const requests: Array<Array<string | undefined>> = [];
    const server = createServer((request, response) => {
      requests.push([request.method, request.url, request.headers.authorization]);
      const status = request.url?.includes("/missing/") ? 404 : 200;
      response.writeHead(status, { "content-type": "application/json", connection: "close" });
      response.end(JSON.stringify(status === 200 ? { coverage } : { error: "project_not_found" }));
    });
    const root = await mkdtemp(join(tmpdir(), "debugbundle-alert-coverage-"));
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      if (address === null || typeof address === "string")
        throw new Error("Missing fixture address");
      const authFilePath = join(root, "auth.json");
      await persistCliAuthState({
        authFilePath,
        authState: {
          base_url: `http://127.0.0.1:${address.port}`,
          bearer_token: "dbundle_mem_saved"
        }
      });
      const args = (projectId: string): string[] => [
        "alert",
        "coverage",
        "--auth-file",
        authFilePath,
        "--project-id",
        projectId,
        "--service",
        "web",
        "--environment",
        "production",
        "--severity",
        "critical",
        "--availability",
        "true"
      ];
      expect(await runCli(args("project"))).toEqual({
        exitCode: 0,
        output: [
          "Some rules could not be verified.",
          "new_incident: email=configured, slack=unknown, discord=off, webhook=paused",
          "incident_regressed: email=unconfigured, slack=unknown, discord=off, webhook=paused"
        ].join("\n")
      });
      expect(requests).toEqual([
        [
          "GET",
          "/v1/projects/project/alert-coverage?service=web&environment=production&severity=critical&availability=true",
          "Bearer dbundle_mem_saved"
        ]
      ]);
      expect(await runCli([...args("project"), "--json"])).toEqual({
        exitCode: 0,
        output: JSON.stringify({ coverage })
      });
      expect((await runCli(args("missing"))).exitCode).toBe(3);
    } finally {
      if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(root, { recursive: true, force: true });
    }
  });

  it("keeps opted-in scope reads on the saved member connection", async () => {
    const request = vi.fn().mockResolvedValue({ status: 200, body: { alerts: [] } });
    const createHttpClient = vi.fn().mockReturnValue({ request });
    const result = await listAlertsWithAuthCommand(
      { projectId: "project", includeScope: true, json: true },
      {
        readAuthState: vi.fn().mockResolvedValue({
          base_url: "https://selfhost.debugbundle.test",
          bearer_token: "dbundle_mem_saved"
        }),
        createHttpClient
      }
    );
    expect(result.exitCode).toBe(0);
    expect(request).toHaveBeenCalledWith({
      method: "GET",
      path: "/v1/alerts?project_id=project&include_scope=true",
      bearerToken: "dbundle_mem_saved"
    });
  });
  it("forwards the read-only scope option and preserves scope in JSON", async () => {
    const scope = {
      covers_current_project: false,
      origin_project_ids: ["00000000-0000-4000-8000-000000000001"],
      services: [],
      service_count: 0,
      service_filter: null
    };
    const listAlerts = vi.fn().mockResolvedValue([{ alert_id: "rule", scope }]);
    const result = await listAlertsCommand(
      { bearerToken: "member", projectId: "project", includeScope: true, json: true },
      { listAlerts }
    );
    expect(listAlerts).toHaveBeenCalledWith({
      bearerToken: "member",
      projectId: "project",
      includeScope: true
    });
    expect(JSON.parse(result.output).alerts[0].scope).toEqual(scope);
  });
  it("shows a custom webhook secret once and forwards explicit rotation", async () => {
    const alert = { alert_id: "al_1", signing_secret: "dbundle_asec_one-time" };
    const created = await createAlertCommand(
      {
        bearerToken: "member",
        projectId: "proj_1",
        channel: "webhook",
        conditionType: "new_incident",
        config: { target_url: "https://hooks.example.test/alert" }
      },
      {
        createAlert: vi.fn().mockResolvedValue(alert)
      }
    );
    expect(created.output).toContain("Signing secret (shown once): dbundle_asec_one-time");

    const updateAlert = vi
      .fn()
      .mockResolvedValue({ ...alert, signing_secret: "dbundle_asec_rotated" });
    const rotated = await updateAlertCommand(
      {
        bearerToken: "member",
        projectId: "proj_1",
        alertId: "al_1",
        channel: "webhook",
        rotateSigningSecret: true
      },
      { updateAlert }
    );
    expect(updateAlert).toHaveBeenCalledWith(
      expect.objectContaining({ rotateSigningSecret: true })
    );
    expect(rotated.output).toContain("Signing secret (shown once): dbundle_asec_rotated");
  });
  it("renders alert list output in human mode", async () => {
    const result = await listAlertsCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "proj_1"
      },
      {
        listAlerts: vi.fn().mockResolvedValue([
          {
            alert_id: "al_1",
            project_id: "proj_1",
            service_id: null,
            channel: "email",
            condition_type: "severity_threshold",
            severity_min: "high",
            severity_lifecycle_scope: "both",
            cooldown_seconds: 0,
            config: { to: "owner@example.com" },
            is_enabled: true,
            created_at: "2026-03-15T00:00:00.000Z",
            updated_at: "2026-03-15T00:00:00.000Z"
          }
        ])
      }
    );

    expect(result.exitCode).toBe(0);
    expect(result.output).toContain(
      "al_1 | enabled | severity_threshold | email | cooldown=0s | project=proj_1"
    );
  });

  it("loads stored auth state and forwards it into alert creation", async () => {
    const readAuthState = vi.fn().mockResolvedValue({
      bearer_token: "dbundle_mem_saved",
      base_url: "https://selfhost.debugbundle.test"
    });
    const httpClient = { request: vi.fn() };
    const createHttpClient = vi.fn().mockReturnValue(httpClient);
    const createAlert = vi.fn().mockResolvedValue({
      alert_id: "al_1",
      project_id: "proj_1",
      service_id: "svc_1",
      channel: "email",
      condition_type: "severity_threshold",
      severity_min: "high",
      severity_lifecycle_scope: "incident_regressed",
      config: {
        to: "oncall@example.com"
      },
      is_enabled: true,
      created_at: "2026-03-15T00:00:00.000Z",
      updated_at: "2026-03-15T00:00:00.000Z"
    });
    const createApi = vi.fn().mockReturnValue({
      listAlerts: vi.fn(),
      createAlert,
      updateAlert: vi.fn(),
      deleteAlert: vi.fn()
    });

    const result = await createAlertWithAuthCommand(
      {
        authFilePath: "/tmp/auth.json",
        projectId: "proj_1",
        serviceId: "svc_1",
        channel: "email",
        conditionType: "severity_threshold",
        severityMin: "high",
        severityLifecycleScope: "incident_regressed",
        config: {
          to: "oncall@example.com"
        },
        json: true
      },
      {
        readAuthState,
        createHttpClient,
        createApi
      }
    );

    expect(createHttpClient).toHaveBeenCalledWith({
      baseUrl: "https://selfhost.debugbundle.test"
    });
    expect(createAlert).toHaveBeenCalledWith({
      bearerToken: "dbundle_mem_saved",
      projectId: "proj_1",
      serviceId: "svc_1",
      channel: "email",
      conditionType: "severity_threshold",
      severityMin: "high",
      severityLifecycleScope: "incident_regressed",
      config: {
        to: "oncall@example.com"
      }
    });
    expect(JSON.parse(result.output)).toEqual({
      alert: {
        alert_id: "al_1",
        project_id: "proj_1",
        service_id: "svc_1",
        channel: "email",
        condition_type: "severity_threshold",
        severity_min: "high",
        severity_lifecycle_scope: "incident_regressed",
        config: {
          to: "oncall@example.com"
        },
        is_enabled: true,
        created_at: "2026-03-15T00:00:00.000Z",
        updated_at: "2026-03-15T00:00:00.000Z"
      }
    });
  });

  it("maps missing stored auth state to auth/config exit code for alert commands", async () => {
    const result = await listAlertsWithAuthCommand(
      {
        projectId: "proj_1"
      },
      {
        readAuthState: vi
          .fn()
          .mockRejectedValue(new CliAuthStateError("auth_state_missing", "Not logged in."))
      }
    );

    expect(result.exitCode).toBe(2);
    expect(result.output).toBe("Not logged in.");
  });

  it("formats remaining alert command outputs and json branches", async () => {
    const createResult = await createAlertCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "proj_1",
        channel: "email",
        conditionType: "new_incident",
        config: { to: "owner@example.com" }
      },
      {
        createAlert: vi.fn().mockResolvedValue({
          alert_id: "al_1",
          project_id: "proj_1",
          service_id: null,
          channel: "email",
          condition_type: "new_incident",
          severity_min: null,
          severity_lifecycle_scope: null,
          config: { to: "owner@example.com" },
          is_enabled: true,
          created_at: "2026-03-15T00:00:00.000Z",
          updated_at: "2026-03-15T00:00:00.000Z"
        })
      }
    );

    const updateResult = await updateAlertCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "proj_1",
        alertId: "al_1",
        isEnabled: false,
        json: true
      },
      {
        updateAlert: vi.fn().mockResolvedValue({
          alert_id: "al_1",
          project_id: "proj_1",
          service_id: null,
          channel: "email",
          condition_type: "new_incident",
          severity_min: null,
          severity_lifecycle_scope: null,
          config: { to: "owner@example.com" },
          is_enabled: false,
          created_at: "2026-03-15T00:00:00.000Z",
          updated_at: "2026-03-15T00:05:00.000Z"
        })
      }
    );

    const deleteResult = await deleteAlertCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "proj_1",
        alertId: "al_1"
      },
      {
        deleteAlert: vi.fn().mockResolvedValue({ alert_id: "al_1" })
      }
    );

    expect(createResult.output).toContain("Alert created: al_1");
    expect(JSON.parse(updateResult.output)).toEqual({
      alert: {
        alert_id: "al_1",
        project_id: "proj_1",
        service_id: null,
        channel: "email",
        condition_type: "new_incident",
        severity_min: null,
        severity_lifecycle_scope: null,
        config: { to: "owner@example.com" },
        is_enabled: false,
        created_at: "2026-03-15T00:00:00.000Z",
        updated_at: "2026-03-15T00:05:00.000Z"
      }
    });
    expect(deleteResult.output).toContain("Alert deleted: al_1");
  });

  it("covers empty lists, direct json output, wrapper list flow, and remaining request fields", async () => {
    const emptyList = await listAlertsCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "proj_1"
      },
      {
        listAlerts: vi.fn().mockResolvedValue([])
      }
    );
    const jsonList = await listAlertsCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "proj_1",
        limit: 5,
        json: true
      },
      {
        listAlerts: vi.fn().mockResolvedValue([{ alert_id: "al_2" }])
      }
    );
    const created = await createAlertCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "proj_1",
        serviceId: "svc_1",
        channel: "webhook",
        conditionType: "severity_threshold",
        severityMin: "critical",
        severityLifecycleScope: "both",
        config: { target_url: "https://hooks.example.test/alerts" },
        isEnabled: false,
        json: true
      },
      {
        createAlert: vi.fn().mockResolvedValue({
          alert_id: "al_2",
          project_id: "proj_1",
          service_id: "svc_1",
          channel: "webhook",
          condition_type: "severity_threshold",
          severity_min: "critical",
          severity_lifecycle_scope: "both",
          config: { target_url: "https://hooks.example.test/alerts" },
          is_enabled: false,
          created_at: "2026-03-15T00:00:00.000Z",
          updated_at: "2026-03-15T00:00:00.000Z"
        })
      }
    );
    const updated = await updateAlertCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "proj_1",
        alertId: "al_2",
        serviceId: null,
        severityMin: null,
        severityLifecycleScope: "new_incident",
        config: null
      },
      {
        updateAlert: vi.fn().mockResolvedValue({
          alert_id: "al_2",
          project_id: "proj_1",
          service_id: null,
          channel: "webhook",
          condition_type: "severity_threshold",
          severity_min: null,
          severity_lifecycle_scope: "new_incident",
          config: null,
          is_enabled: false,
          created_at: "2026-03-15T00:00:00.000Z",
          updated_at: "2026-03-15T00:10:00.000Z"
        })
      }
    );
    const readAuthState = vi.fn().mockResolvedValue({
      bearer_token: "dbundle_mem_saved",
      base_url: "https://selfhost.debugbundle.test"
    });
    const createApi = vi.fn().mockReturnValue({
      listAlerts: vi.fn().mockResolvedValue([]),
      createAlert: vi.fn(),
      updateAlert: vi.fn(),
      deleteAlert: vi.fn()
    });
    const wrapperList = await listAlertsWithAuthCommand(
      {
        projectId: "proj_1",
        limit: 3,
        json: true
      },
      {
        readAuthState,
        createApi
      }
    );

    expect(emptyList.output).toBe("No alerts found.");
    expect(JSON.parse(jsonList.output)).toEqual({ alerts: [{ alert_id: "al_2" }] });
    expect(AlertCreateOutputSchema.parse(JSON.parse(created.output)).alert.service_id).toBe(
      "svc_1"
    );
    expect(updated.output).toContain("Alert updated: al_2");
    expect(JSON.parse(wrapperList.output)).toEqual({ alerts: [] });
  });

  it("maps auth, not-found, validation, and unknown alert errors", async () => {
    const authResult = await deleteAlertCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "proj_1",
        alertId: "al_1"
      },
      {
        deleteAlert: vi.fn().mockRejectedValue(new AlertApiError(401, "invalid_member_token"))
      }
    );

    const notFoundResult = await updateAlertCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "proj_1",
        alertId: "al_missing",
        isEnabled: false
      },
      {
        updateAlert: vi.fn().mockRejectedValue(new AlertApiError(404, "alert_not_found"))
      }
    );

    const validationResult = await createAlertCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "proj_1",
        channel: "email",
        conditionType: "new_incident",
        config: { to: "owner@example.com" }
      },
      {
        createAlert: vi.fn().mockRejectedValue(new AlertApiError(400, "invalid_payload"))
      }
    );

    const unknownResult = await deleteAlertCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "proj_1",
        alertId: "al_1"
      },
      {
        deleteAlert: vi.fn().mockRejectedValue("boom")
      }
    );

    expect(authResult.exitCode).toBe(2);
    expect(notFoundResult.exitCode).toBe(3);
    expect(validationResult.exitCode).toBe(4);
    expect(unknownResult).toEqual({
      exitCode: 1,
      output: "boom"
    });
  });

  it("loads stored auth state for update and delete wrappers", async () => {
    const readAuthState = vi.fn().mockResolvedValue({
      bearer_token: "dbundle_mem_saved",
      base_url: "https://selfhost.debugbundle.test"
    });
    const createApi = vi.fn().mockReturnValue({
      listAlerts: vi.fn(),
      createAlert: vi.fn(),
      updateAlert: vi.fn().mockResolvedValue({
        alert_id: "al_1",
        project_id: "proj_1",
        service_id: null,
        channel: "slack",
        condition_type: "error_spike",
        severity_min: null,
        severity_lifecycle_scope: null,
        config: {},
        is_enabled: false,
        created_at: "2026-03-15T00:00:00.000Z",
        updated_at: "2026-03-15T00:05:00.000Z"
      }),
      deleteAlert: vi.fn().mockResolvedValue({ alert_id: "al_1" })
    });

    const updateResult = await updateAlertWithAuthCommand(
      {
        projectId: "proj_1",
        alertId: "al_1",
        channel: "slack",
        conditionType: "error_spike",
        isEnabled: false
      },
      {
        readAuthState,
        createApi
      }
    );

    const deleteResult = await deleteAlertWithAuthCommand(
      {
        projectId: "proj_1",
        alertId: "al_1",
        json: true
      },
      {
        readAuthState,
        createApi
      }
    );

    expect(createApi).toHaveBeenCalled();
    expect(updateResult.output).toContain("Alert updated: al_1");
    expect(JSON.parse(deleteResult.output)).toEqual({ alert: { alert_id: "al_1" } });
  });

  it("forwards the remaining optional wrapper fields for update and delete commands", async () => {
    const readAuthState = vi.fn().mockResolvedValue({
      bearer_token: "dbundle_mem_saved",
      base_url: "https://selfhost.debugbundle.test"
    });
    const updateAlert = vi.fn().mockResolvedValue({
      alert_id: "al_2",
      project_id: "proj_1",
      service_id: null,
      channel: "webhook",
      condition_type: "severity_threshold",
      severity_min: null,
      severity_lifecycle_scope: "incident_regressed",
      config: null,
      is_enabled: true,
      created_at: "2026-03-15T00:00:00.000Z",
      updated_at: "2026-03-15T00:10:00.000Z"
    });
    const deleteAlert = vi.fn().mockResolvedValue({ alert_id: "al_2" });
    const createApi = vi.fn().mockReturnValue({
      listAlerts: vi.fn(),
      createAlert: vi.fn(),
      updateAlert,
      deleteAlert
    });

    await updateAlertWithAuthCommand(
      {
        authFilePath: "/tmp/auth.json",
        projectId: "proj_1",
        alertId: "al_2",
        serviceId: null,
        severityMin: null,
        severityLifecycleScope: "incident_regressed",
        config: null,
        json: true
      },
      {
        readAuthState,
        createApi
      }
    );
    await deleteAlertWithAuthCommand(
      {
        authFilePath: "/tmp/auth.json",
        projectId: "proj_1",
        alertId: "al_2"
      },
      {
        readAuthState,
        createApi
      }
    );

    expect(updateAlert).toHaveBeenCalledWith({
      bearerToken: "dbundle_mem_saved",
      projectId: "proj_1",
      alertId: "al_2",
      serviceId: null,
      severityMin: null,
      severityLifecycleScope: "incident_regressed",
      config: null
    });
    expect(deleteAlert).toHaveBeenCalledWith({
      bearerToken: "dbundle_mem_saved",
      projectId: "proj_1",
      alertId: "al_2"
    });
  });
});
