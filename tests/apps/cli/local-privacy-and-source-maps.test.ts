import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { ingestCommand } from "../../../apps/cli/src/ingest-command.js";
import { serializeState } from "../../../apps/cli/src/local-processing-files.js";
import {
  resolveLocalSourceMapsInPayload,
  resolvePositionInSourceMap
} from "../../../apps/cli/src/local-source-maps.js";
import { runCli } from "../../../apps/cli/src/main.js";
import { createRetrievalMcpTools } from "../../../apps/mcp/src/retrieval-tools.js";
import { createRetrievalApi } from "../../../packages/retrieval-client/src/index.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("CLI local privacy, compact context, and local source map resolution", () => {
  it("resolves minified stack frames using local Source Map v3 files without modifying stored bundles", async () => {
    // Source Map v3: line 1, col 0 -> sources[0] ("src/checkout.ts"), origLine 12 (0-based 11), origCol 4, name 0 ("submitOrder")
    // VLQ: 0=A, 0=A, +11=W (22), +4=I (8), 0=A => "AAWIA"
    const sourceMap = {
      version: 3 as const,
      sources: ["src/checkout.ts"],
      names: ["submitOrder"],
      mappings: "AAWIA"
    };

    const single = resolvePositionInSourceMap(sourceMap, 1, 1, "/tmp/app.min.js.map");
    expect(single).toEqual({
      source: "src/checkout.ts",
      line: 12,
      column: 5,
      name: "submitOrder",
      map_file: "/tmp/app.min.js.map"
    });

    const dir = await mkdtemp(join(tmpdir(), "debugbundle-smap-"));
    tempDirs.push(dir);
    await mkdir(join(dir, "dist"), { recursive: true });
    await writeFile(join(dir, "dist", "app.min.js.map"), JSON.stringify(sourceMap), "utf8");

    const bundle = {
      bundle_version: 1,
      context: {
        error: {
          name: "TypeError",
          message: "Cannot read properties of undefined",
          exception_evidence: {
            nodes: [
              {
                name: "TypeError",
                message: "Cannot read properties of undefined",
                frames: [
                  {
                    file: "https://app.example.com/assets/app.min.js?v=1",
                    line: 1,
                    column: 1,
                    function: "a"
                  }
                ]
              }
            ]
          }
        }
      }
    };

    const resolved = await resolveLocalSourceMapsInPayload(bundle, { cwd: dir });
    const resolvedFrame = resolved.context.error.exception_evidence.nodes[0]!.frames[0] as Record<
      string,
      unknown
    >;
    expect(resolvedFrame["source_map"]).toEqual(
      expect.objectContaining({
        source: "src/checkout.ts",
        line: 12,
        column: 5,
        name: "submitOrder"
      })
    );
    // Original object must not be mutated.
    expect(
      (bundle.context.error.exception_evidence.nodes[0]!.frames[0] as Record<string, unknown>)[
        "source_map"
      ]
    ).toBeUndefined();
  });

  it("redacts secrets before persisting local ingested batches and local state.json", async () => {
    const dir = await mkdtemp(join(tmpdir(), "debugbundle-ingest-redact-"));
    tempDirs.push(dir);
    await mkdir(join(dir, ".debugbundle"), { recursive: true });
    await writeFile(
      join(dir, ".debugbundle", "profile.json"),
      JSON.stringify({
        project: { name: "demo", repo_url: "https://github.com/acme/demo" },
        services: [{ name: "api", kind: "backend", runtime: "node", framework: "fastify" }]
      }),
      "utf8"
    );

    const secretToken = "ghp_1234567890abcdefghijklmnopqrstuvwxyzABCD";
    const logPath = join(dir, "app.ndjson");
    const rawEvent = {
      schema_version: "1.0",
      event_id: "00000000-0000-4000-8000-000000000901",
      event_type: "log_event",
      project_id: "00000000-0000-4000-8000-000000000001",
      sdk_name: "@debugbundle/sdk-node",
      sdk_version: "1.0.0",
      occurred_at: "2026-04-01T10:00:00.000Z",
      service: { name: "api", environment: "development", runtime: "node", framework: "fastify" },
      payload: {
        level: "error",
        message: `GitHub API failed with token ${secretToken}`,
        attributes: { api_key: "sk_live_secret_value_1234567890" }
      },
      context: { api_key: "sk_live_secret_value_1234567890" }
    };
    await writeFile(logPath, `${JSON.stringify(rawEvent)}\n`, "utf8");

    const writtenFiles = new Map<string, string>();
    const result = await ingestCommand(
      { filePath: logPath, format: "debugbundle-ndjson", json: true },
      {
        cwd: () => dir,
        writeFile: async (path, content) => {
          writtenFiles.set(path, content);
          await writeFile(path, content, "utf8");
        },
        processCommand: async () => ({
          exitCode: 0,
          output: JSON.stringify({
            status: "ok",
            processed: true,
            files_processed: 1,
            events_processed: 1,
            incidents_processed: 1,
            services: [{ service: "api", incidents: 1 }],
            last_processed_event_file: "batch.events.json"
          })
        })
      }
    );

    expect(result).toEqual(expect.objectContaining({ exitCode: 0 }));
    const writtenContent = [...writtenFiles.values()].join("\n");
    expect(writtenContent).not.toContain(secretToken);
    expect(writtenContent).not.toContain("sk_live_secret_value_1234567890");

    const serialized = serializeState({
      version: 1,
      last_processed_event_file: "batch.events.json",
      incidents: {
        inc_local_1: {
          incident_id: "inc_local_1",
          source: "local",
          project_id: "00000000-0000-4000-8000-000000000001",
          service_id: "svc_local_1",
          service_name: "api",
          service_runtime: "node",
          service_framework: "fastify",
          environment: "development",
          fingerprint: "fp_1",
          fingerprint_version: "v5",
          title: "Error",
          severity: "high",
          status: "open",
          first_seen_at: "2026-04-01T10:00:00.000Z",
          last_seen_at: "2026-04-01T10:00:00.000Z",
          occurrence_count: 1,
          source_event_id: rawEvent.event_id,
          source_occurred_at: rawEvent.occurred_at,
          source_event_types: ["log_event"],
          matched_fields: ["message"],
          bundle_path: ".debugbundle/bundles/local/inc_local_1.bundle.json",
          reproduction_path: ".debugbundle/bundles/local/reproductions/inc_local_1.reproduction.json",
          generation_number: 1,
          source_events: [rawEvent as never]
        }
      }
    });
    expect(serialized).not.toContain(secretToken);
    expect(serialized).not.toContain("sk_live_secret_value_1234567890");
  });

  it("routes --compact and --source-maps on CLI explain and compact: true on MCP get_incident_context", async () => {
    const getIncidentContextCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: '{"compact":true}' });
    const cliResult = await runCli(
      ["explain", "inc_123", "--compact", "--source-maps", "./dist", "--json"],
      { getIncidentContextCommand }
    );
    expect(cliResult.exitCode).toBe(0);
    expect(getIncidentContextCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        incidentId: "inc_123",
        compact: true,
        sourceMaps: "./dist",
        json: true
      })
    );

    const request = vi.fn().mockResolvedValue({
      status: 200,
      body: {
        compact: true,
        incident: {
          incident_id: "inc_123",
          project_id: "proj_1",
          project_name: "Demo",
          project_color_tag: null,
          service_id: null,
          service_name: "api",
          latest_deployment_id: null,
          environment: "production",
          fingerprint: "fp",
          fingerprint_version: "v5",
          title: "TypeError: boom",
          severity: "high",
          status: "open",
          first_seen_at: "2026-04-01T10:00:00.000Z",
          last_seen_at: "2026-04-01T10:00:00.000Z",
          occurrence_count: 1,
          spike_detected_at: null,
          regressed_at: null,
          matched_fields: ["error_type"]
        },
        brief: { summary: { title: "TypeError: boom" } },
        reproduction: { status: "pending" }
      }
    });
    const retrievalApi = createRetrievalApi({ request });
    const compactResp = await retrievalApi.getIncidentContext({
      bearerToken: "tok",
      incidentId: "inc_123",
      compact: true
    });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/v1/incidents/inc_123/context?compact=true"
      })
    );
    expect("compact" in compactResp && compactResp.compact).toBe(true);

    const mcpGetIncidentContext = vi.fn().mockResolvedValue(compactResp);
    const mcpTools = createRetrievalMcpTools({
      listIncidents: vi.fn(),
      getIncident: vi.fn(),
      getIncidentContext: mcpGetIncidentContext,
      resolveIncident: vi.fn(),
      reopenIncident: vi.fn(),
      getBundle: vi.fn(),
      getLogs: vi.fn(),
      getReproduction: vi.fn()
    });
    const mcpResult = await mcpTools.get_incident_context({
      bearerToken: "tok",
      incidentId: "inc_123",
      source: "cloud",
      compact: true
    });
    expect(mcpGetIncidentContext).toHaveBeenCalledWith({
      bearerToken: "tok",
      incidentId: "inc_123",
      compact: true
    });
    expect(mcpResult).toEqual(expect.objectContaining({ compact: true }));
  });
});
