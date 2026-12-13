import { investigationFixture } from "../../helpers/security-finding.js";
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { runCli } from "../../../apps/cli/src/main.js";
import { createDefaultMcpTools } from "../../../apps/mcp/src/default-tools.js";
import { MCP_TOOL_CATALOG } from "../../../apps/mcp/src/tool-catalog.js";
import * as authState from "../../../apps/cli/src/auth-state.js";
import * as nodeHttp from "../../../packages/node-http/src/index.js";

it("exposes security MCP tools in their own group with readOnlyHint on reads", () => {
  const getTool = MCP_TOOL_CATALOG.find((t) => t.name === "get_project_security");
  const manageTool = MCP_TOOL_CATALOG.find((t) => t.name === "manage_project_security");
  expect(getTool?.group).toBe("security");
  expect(getTool?.annotations?.readOnlyHint).toBe(true);
  expect(manageTool?.group).toBe("security");
  expect(manageTool?.annotations?.readOnlyHint).toBe(false);
});

it("routes CLI and ordinary MCP to aligned operations with ergonomic flags and strict validation", async () => {
  const projectId = randomUUID();
  const overview = {
    request_coverage: {
      preset: "balanced",
      statuses: { 401: "inactive", 403: "selected_routes", 404: "inactive", 429: "general" },
      rules_present: true
    },
    sources: [
      {
        id: randomUUID(),
        service: "api",
        environment: "production",
        enabled: true,
        automatic: true,
        limited: true,
        revoked: false,
        received: 2000,
        unknown_refs: 0,
        last_received_at: new Date().toISOString()
      }
    ],
    findings: [],
    total_count: 0,
    more: false
  };
  const auth = vi
    .spyOn(authState, "readCliAuthState")
    .mockResolvedValue({ base_url: "https://demo.example.test", bearer_token: "synthetic" });
  const fetch = vi
    .spyOn(nodeHttp, "nodeFetch")
    .mockImplementation(async () => Response.json(overview));
  try {
    const cli = await runCli([
      "security",
      "list",
      "--project-id",
      projectId,
      "--status",
      "open",
      "--limit",
      "10",
      "--json"
    ]);
    expect(cli.exitCode).toBe(0);
    expect(JSON.parse(cli.output)).toEqual(overview);

    const tools = await createDefaultMcpTools({ apiBaseUrl: "https://demo.example.test" });
    const input = {
      projectId,
      bearerToken: "synthetic",
      operation: { op: "list", status: "open", limit: 10 }
    };
    expect(await tools["get_project_security"]!(input)).toEqual(overview);

    for (const call of fetch.mock.calls) {
      const [url] = call;
      expect(typeof url === "string" ? url : url instanceof URL ? url.href : url.url).toBe(
        "https://demo.example.test/v1/projects/" + projectId + "/security"
      );
      expect(call[1]?.method).toBe("POST");
      const rawBody = call[1]?.body;
      expect(JSON.parse(typeof rawBody === "string" ? rawBody : "")).toEqual({
        op: "list",
        status: "open",
        limit: 10
      });
    }

    // Reject invalid ops and --input null with CliInputError (exit code 4).
    const nullInput = await runCli([
      "security",
      "list",
      "--project",
      projectId,
      "--input",
      "null"
    ]);
    expect(nullInput.exitCode).toBe(4);
    const badCreate = await runCli(["security", "create", "--project", projectId]);
    expect(badCreate.exitCode).toBe(4);

    await expect(
      tools["get_project_security"]!({ ...input, operation: { op: "revoke", id: randomUUID() } })
    ).rejects.toThrow();
    await expect(
      tools["manage_project_security"]!({ ...input, operation: { op: "rotate", id: randomUUID() } })
    ).rejects.toThrow();

    // Triage & source configure via ergonomic flags and MCP.
    const finding = investigationFixture();
    fetch.mockImplementation(async () => Response.json({ ok: true, updated: 1 }));
    const resolved = await runCli([
      "security",
      "resolve",
      "--project",
      projectId,
      "--id",
      finding.id,
      "--json"
    ]);
    expect(resolved.exitCode).toBe(0);
    expect(JSON.parse(resolved.output)).toEqual({ ok: true, updated: 1 });

    const future = new Date(Date.now() + 86_400_000).toISOString();
    const snoozed = await runCli([
      "security",
      "snooze",
      "--project",
      projectId,
      "--id",
      finding.id,
      "--until",
      future,
      "--json"
    ]);
    expect(snoozed.exitCode).toBe(0);

    const configured = await runCli([
      "security",
      "configure",
      "--project",
      projectId,
      "--id",
      overview.sources[0]!.id,
      "--enabled",
      "false",
      "--json"
    ]);
    expect(configured.exitCode).toBe(0);

    expect(
      await tools["manage_project_security"]!({
        projectId,
        bearerToken: "synthetic",
        operation: { op: "expect", id: finding.id }
      })
    ).toEqual({ ok: true, updated: 1 });

    for (const [op, response] of [
      ["summary", { open_count: 22, high_or_critical_open_count: 5, total_count: 30 }],
      ["sources", { sources: overview.sources }]
    ] as const) {
      fetch.mockImplementation(async () => Response.json({ ...response, secret: "excluded" }));
      const read = await runCli(["security", op, "--project", projectId, "--json"]);
      expect(JSON.parse(read.output)).toEqual(response);
      expect(await tools["get_project_security"]!({ ...input, operation: { op } })).toEqual(
        response
      );
    }

    fetch.mockImplementation(async () => Response.json({ ...finding, group_key: "private" }));
    const detail = await runCli([
      "security",
      "detail",
      "--project",
      projectId,
      "--id",
      finding.id,
      "--json"
    ]);
    expect(detail.exitCode).toBe(0);
    expect(JSON.parse(detail.output)).toEqual(finding);
  } finally {
    auth.mockRestore();
    fetch.mockRestore();
  }
});
