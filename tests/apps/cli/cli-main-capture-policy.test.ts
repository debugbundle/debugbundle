import { describe, expect, it, vi } from "vitest";

import { runCli } from "../../../apps/cli/src/main.js";

describe("cli main capture-policy routing", () => {
  it.each(["true", "false", "null"])(
    "routes the diagnostic context override %s as a typed value",
    async (raw) => {
      const setCapturePolicyCommand = vi.fn().mockResolvedValue({ exitCode: 0, output: "updated" });
      const result = await runCli(
        [
          "capture-policy",
          "set",
          "--project",
          "proj_123",
          "--override",
          `capture_diagnostic_context=${raw}`
        ],
        { setCapturePolicyCommand }
      );
      expect(result.exitCode).toBe(0);
      expect(setCapturePolicyCommand).toHaveBeenCalledWith({
        projectId: "proj_123",
        update: { capture_diagnostic_context: raw === "null" ? null : raw === "true" }
      });
    }
  );
  it("rejects string-shaped diagnostic context override values before API calls", async () => {
    const setCapturePolicyCommand = vi.fn();
    const result = await runCli(
      [
        "capture-policy",
        "set",
        "--project",
        "proj_123",
        "--override",
        "capture_diagnostic_context=off"
      ],
      { setCapturePolicyCommand }
    );
    expect(result.exitCode).toBe(4);
    expect(setCapturePolicyCommand).not.toHaveBeenCalled();
  });
  it("routes capture-policy get arguments into the get command", async () => {
    const getCapturePolicyCommand = vi.fn().mockResolvedValue({
      exitCode: 0,
      output: "capture-policy-get"
    });

    const result = await runCli(
      ["capture-policy", "get", "--project", "proj_123", "--auth-file", "/tmp/auth.json", "--json"],
      {
        getCapturePolicyCommand
      }
    );

    expect(getCapturePolicyCommand).toHaveBeenCalledWith({
      projectId: "proj_123",
      authFilePath: "/tmp/auth.json",
      json: true
    });
    expect(result).toEqual({ exitCode: 0, output: "capture-policy-get" });
  });

  it("routes capture-policy set arguments including repeated overrides and client error modes into the set command", async () => {
    const setCapturePolicyCommand = vi.fn().mockResolvedValue({
      exitCode: 0,
      output: "capture-policy-set"
    });

    const result = await runCli(
      [
        "capture-policy",
        "set",
        "--project",
        "proj_123",
        "--preset",
        "investigative",
        "--override",
        "capture_logs=info",
        "--override",
        "capture_request_events=all",
        "--override",
        "capture_breadcrumbs=null",
        "--client-error-incidents",
        "custom",
        "--client-error-statuses",
        "422,401,422",
        "--auth-file",
        "/tmp/auth.json",
        "--json"
      ],
      {
        setCapturePolicyCommand
      }
    );

    expect(setCapturePolicyCommand).toHaveBeenCalledWith({
      projectId: "proj_123",
      update: {
        preset: "investigative",
        capture_logs: "info",
        capture_request_events: "all",
        capture_breadcrumbs: null,
        immediate_client_error_statuses: [401, 422]
      },
      authFilePath: "/tmp/auth.json",
      json: true
    });
    expect(result).toEqual({ exitCode: 0, output: "capture-policy-set" });
  });

  it("validates required capture-policy options and update content", async () => {
    const missingProject = await runCli(["capture-policy", "get"]);
    const missingUpdate = await runCli(["capture-policy", "set", "--project", "proj_123"]);
    const invalidOverride = await runCli([
      "capture-policy",
      "set",
      "--project",
      "proj_123",
      "--override",
      "not-valid"
    ]);
    const invalidClientErrorStatuses = await runCli([
      "capture-policy",
      "set",
      "--project",
      "proj_123",
      "--client-error-incidents",
      "custom",
      "--client-error-statuses",
      "399"
    ]);

    expect(missingProject.exitCode).toBe(4);
    expect(missingProject.output).toContain("Missing required option --project.");
    expect(missingUpdate.exitCode).toBe(4);
    expect(missingUpdate.output).toContain("At least one capture policy field must be provided.");
    expect(invalidOverride.exitCode).toBe(4);
    expect(invalidOverride.output).toContain("Invalid value for --override.");
    expect(invalidClientErrorStatuses.exitCode).toBe(4);
    expect(invalidClientErrorStatuses.output).toContain(
      "Invalid value for --client-error-statuses."
    );
  });

  it("rejects unknown options on capture-policy routes", async () => {
    const result = await runCli([
      "capture-policy",
      "get",
      "--project",
      "proj_123",
      "--unknown",
      "value"
    ]);

    expect(result.exitCode).toBe(4);
    expect(result.output).toContain("Unknown option --unknown.");
  });

  it("parses --noise-shield and --noise-shield-json options on capture-policy set", async () => {
    const setCapturePolicyCommand = vi.fn().mockResolvedValue({
      exitCode: 0,
      output: "ok"
    });

    const toggleResult = await runCli(
      [
        "capture-policy",
        "set",
        "--project",
        "proj_123",
        "--noise-shield",
        "demote_rate_limit_429=false",
        "--noise-shield",
        "filter_bots_and_crawlers=null"
      ],
      { setCapturePolicyCommand }
    );
    expect(toggleResult.exitCode).toBe(0);
    expect(setCapturePolicyCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: "proj_123",
        update: {
          noise_shield: {
            demote_rate_limit_429: false,
            filter_bots_and_crawlers: null
          }
        }
      })
    );

    const resetResult = await runCli(
      ["capture-policy", "set", "--project", "proj_123", "--noise-shield-json", "null"],
      { setCapturePolicyCommand }
    );
    expect(resetResult.exitCode).toBe(0);
    expect(setCapturePolicyCommand).toHaveBeenLastCalledWith(
      expect.objectContaining({
        update: { noise_shield: null }
      })
    );

    const invalidKey = await runCli([
      "capture-policy",
      "set",
      "--project",
      "proj_123",
      "--noise-shield",
      "unknown_shield=false"
    ]);
    expect(invalidKey.exitCode).toBe(4);
    expect(invalidKey.output).toContain("Unknown Noise Shield key");
  });
});
