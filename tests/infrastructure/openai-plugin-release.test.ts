import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();

function runJson(args: string[], cwd = repoRoot): unknown {
  return JSON.parse(
    execFileSync(process.execPath, ["scripts/release-openai-plugin.mjs", ...args, "--json"], {
      cwd,
      encoding: "utf8"
    })
  ) as unknown;
}

function withCommittedSource<T>(run: (sourceRoot: string) => T): T {
  const sourceRoot = mkdtempSync(join(tmpdir(), "debugbundle-openai-committed-"));
  try {
    // Release fixtures use committed source, independently of unrelated local edits.
    execFileSync("git", ["clone", "--quiet", "--shared", "--no-checkout", repoRoot, sourceRoot]);
    execFileSync("git", ["checkout", "--quiet", "--detach", "HEAD"], { cwd: sourceRoot });
    return run(sourceRoot);
  } finally {
    rmSync(sourceRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
}

describe("OpenAI plugin release automation", () => {
  it("builds a portal ZIP source with remote MCP and exact review metadata", () => {
    const program = [
      'import { portalPluginArchiveEntries } from "./scripts/openai-plugin-release-lib.mjs";',
      'process.stdout.write(JSON.stringify(portalPluginArchiveEntries().map((entry) => ({path:entry.path,base64:entry.bytes.toString("base64")}))));'
    ].join("");
    const entries = JSON.parse(
      execFileSync(process.execPath, ["--input-type=module", "--eval", program], {
        cwd: repoRoot,
        encoding: "utf8"
      })
    ) as Array<{ path: string; base64: string }>;
    const files = new Map(
      entries.map((entry) => [entry.path, Buffer.from(entry.base64, "base64")])
    );
    const manifest = JSON.parse(
      files.get("debugbundle/.codex-plugin/plugin.json")!.toString("utf8")
    ) as {
      name: string;
      apps?: string;
      mcpServers: string;
      interface: { displayName: string; shortDescription: string; supportURL: string };
      extensions: {
        "com.openai": {
          review: {
            test_cases: { positive: unknown[]; negative: unknown[] };
            demo_recording_url?: string;
          };
        };
      };
    };
    const mcp = JSON.parse(files.get("debugbundle/.mcp.json")!.toString("utf8")) as {
      mcpServers: { debugbundle: { url: string } };
    };

    expect(files.has("debugbundle/.app.json")).toBe(false);
    expect(manifest.name).toBe("debugbundle");
    expect(manifest.interface.displayName).toBe("DebugBundle");
    expect(
      JSON.parse(
        readFileSync(
          join(repoRoot, "apps/mcp/openai/debugbundle/.codex-plugin/plugin.json"),
          "utf8"
        )
      ).name
    ).toBe("debugbundle");
    expect(manifest.apps).toBeUndefined();
    expect(manifest.mcpServers).toBe("./.mcp.json");
    expect(mcp.mcpServers.debugbundle).toEqual({
      url: "https://mcp.debugbundle.com/mcp",
      extensions: {
        "com.openai": {
          auth: { type: "oauth", client: { mode: "cimd" } }
        }
      }
    });
    expect(manifest.interface.shortDescription.length).toBeLessThanOrEqual(30);
    expect(manifest.interface.supportURL).toBe("https://debugbundle.com/contact");
    expect(manifest.extensions["com.openai"].review.test_cases.positive).toHaveLength(5);
    expect(manifest.extensions["com.openai"].review.test_cases.negative).toHaveLength(3);
    expect(manifest.extensions["com.openai"].review.demo_recording_url).toBeUndefined();
    expect(files.get("debugbundle/skills/debugbundle/SKILL.md")).toEqual(
      readFileSync(join(repoRoot, "apps/mcp/openai/debugbundle/skills/debugbundle/SKILL.md"))
    );
  });

  it("keeps completed rollback evidence out of the remaining manual gates", () => {
    const sources = [
      "SYSTEM_OVERVIEW.md",
      "ARCHITECTURE_MAP.md",
      "spec/openai-plugin-threat-model.md",
      "apps/mcp/openai/submission/review-checklist.md"
    ].map((path) => readFileSync(join(repoRoot, path), "utf8"));
    const checklist = sources.at(-1);

    expect(checklist).toContain(
      "- [x] The controlled shared-runtime rollback rehearsal passes against immutable images."
    );
    expect(checklist).toContain(
      "- [ ] Representative capacity/load evidence passes against the immutable candidate."
    );
    for (const source of sources) {
      expect(source).not.toContain("load/rollback evidence");
      expect(source).not.toContain("capacity/load and shared-runtime rollback evidence");
    }
  });

  it("provides a data-free local MCP Inspector catalog harness", () => {
    const makefile = readFileSync(join(repoRoot, "Makefile"), "utf8");
    const harness = readFileSync(
      join(repoRoot, "scripts/openai-plugin-inspector-harness.ts"),
      "utf8"
    );

    expect(makefile).toContain("openai-plugin-inspector-check:");
    expect(makefile).toContain("@modelcontextprotocol/inspector@2.5.0 --cli");
    expect(makefile).toContain("--method tools/list --strict --format json");
    expect(harness).toContain("OPENAI_TOOL_CATALOG.map");
    expect(harness).toContain("getOpenAiToolSchemas");
    expect(harness).not.toContain("createOpenAiHostedToolHandlers");
    expect(harness).not.toContain("process.env");
  });

  it("archives the non-secret authenticated production tool scan", () => {
    const scan = JSON.parse(
      readFileSync(join(repoRoot, "apps/mcp/openai/submission/tool-scan.json"), "utf8")
    ) as {
      plugin_version: string;
      client: { authentication: string; environment: string };
      catalog: { count: number; tools: string[]; matches_frozen_contract: boolean };
      corpus: {
        all_tools_called: boolean;
        successful_tool_calls: number;
        tool_errors: number;
        max_concurrency: number;
        mutation_occurred: boolean;
      };
    };
    const manifest = JSON.parse(
      readFileSync(join(repoRoot, "tests/fixtures/openai-plugin-v1/tool-contracts.json"), "utf8")
    ) as { tools: Array<{ name: string }> };

    expect(scan.plugin_version).toBe("1.0.0");
    expect(scan.client).toEqual({
      authentication: "OAuth",
      environment: "fresh_ephemeral_read_only"
    });
    expect(scan.catalog).toEqual({
      count: 23,
      tools: manifest.tools.map((tool) => tool.name),
      matches_frozen_contract: true
    });
    expect(scan.corpus).toEqual({
      all_tools_called: true,
      successful_tool_calls: 23,
      tool_errors: 0,
      max_concurrency: 2,
      mutation_occurred: false
    });
  });

  it("packages an explicit privacy and legal review record", () => {
    const policyReview = readFileSync(
      join(repoRoot, "apps/mcp/openai/submission/policy-review.md"),
      "utf8"
    );

    expect(policyReview).toContain("## Engineering Verification");
    expect(policyReview).toContain("## Owner Legal Attestations");
    expect(policyReview).toContain("OpenAI is the recipient");
    expect(policyReview).toContain("aggregate product analytics");
    expect(policyReview).toContain("No legal conclusion is inferred from a passing test");
  });

  it("is independently versioned and permanently excludes external release actions", () => {
    const plan = runJson(["plan"]) as {
      version: string;
      independent_from_npm_mcp_version: boolean;
      allowed_actions: string[];
      prohibited_actions: string[];
    };

    expect(plan.version).toBe("1.1.0");
    expect(plan.independent_from_npm_mcp_version).toBe(true);
    expect(plan.allowed_actions).toEqual([
      "validate_source",
      "build_deterministic_archives",
      "record_non_secret_hashes",
      "generate_submission_packet"
    ]);
    expect(plan.prohibited_actions).toEqual([
      "portal_login",
      "submit",
      "cancel_review",
      "publish",
      "directory_edit",
      "announcement",
      "spend",
      "deployment"
    ]);

    const source = readFileSync(join(repoRoot, "scripts/release-openai-plugin.mjs"), "utf8");
    expect(source).not.toContain("fetch(");
    expect(source).not.toContain("https.request");
    expect(source).not.toContain("playwright");
    expect(source).not.toContain("aws ");
    expect(source).not.toContain("docker ");
  });

  it("keeps prepared submission evidence aligned after manifest-only release commits", () => {
    const source = readFileSync(join(repoRoot, "scripts/release-openai-plugin.mjs"), "utf8");

    expect(source).toContain("readRecordedSourceCommit");
    expect(source).toContain("release_artifact_set_incomplete");
    expect(source).toContain("submission_packet_drift");
    expect(source).toContain("release_checksums_drift");
  });

  it("excludes completed reviewer-isolation and owner-legal evidence from manual gates", () => {
    const source = readFileSync(join(repoRoot, "scripts/release-openai-plugin.mjs"), "utf8");

    expect(source).not.toContain('"reviewer_outside_network_smoke_and_fixture_isolation"');
    expect(source).not.toContain('"remaining_owner_legal_attestations"');
  });

  it("fails closed when generated release artifacts drift", () => {
    const outputRoot = mkdtempSync(join(tmpdir(), "debugbundle-openai-artifacts-"));
    try {
      writeFileSync(join(outputRoot, "debugbundle-openai-plugin-1.1.0.zip"), "stale-plugin");
      writeFileSync(join(outputRoot, "debugbundle-openai-submission-1.1.0.zip"), "stale-packet");
      writeFileSync(join(outputRoot, "SHA256SUMS"), "stale-checksums\n");

      const completed = spawnSync(
        process.execPath,
        ["scripts/release-openai-plugin.mjs", "verify", "--output", outputRoot, "--json"],
        { cwd: repoRoot, encoding: "utf8" }
      );
      expect(completed.stdout, completed.stderr).not.toBe("");
      const result = JSON.parse(completed.stdout) as { failures: string[] };

      expect(completed.status).toBe(1);
      expect(result.failures).toEqual(
        expect.arrayContaining([
          "plugin_archive_drift",
          "submission_packet_drift",
          "release_checksums_drift"
        ])
      );
    } finally {
      rmSync(outputRoot, { recursive: true, force: true });
    }
  });

  it("verifies a freshly prepared source manifest and exact package hashes without live access", () => {
    const result = withCommittedSource((sourceRoot) => {
      // Release evidence is tied to its source commit; later core commits need a new local candidate.
      runJson(["prepare"], sourceRoot);
      const result = runJson(["verify"], sourceRoot) as {
        manifest: { plugin_version: string };
      };
      // This checkout can precede an uncommitted package-version change.
      const committedPackage = JSON.parse(
        readFileSync(
          join(sourceRoot, "apps/mcp/openai/debugbundle/.codex-plugin/plugin.json"),
          "utf8"
        )
      ) as { version: string };
      expect(result.manifest.plugin_version).toBe(committedPackage.version);
      return result;
    }) as {
      ok: boolean;
      failures: string[];
      manifest: {
        plugin_version: string;
        registered_connection_id: string | null;
        runtime: { resource_origin: string; mcp_endpoint: string; api_image_digest: string | null };
        contract: { tools_in_scan_order: string[] };
        automation_boundary: Record<string, boolean>;
        manual_gates: string[];
      };
    };

    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
    expect(result.manifest.registered_connection_id).toBe(
      "plugin_asdk_app_6a99ba6c1e7881919091a592738692c6"
    );
    expect(result.manifest.runtime).toMatchObject({
      resource_origin: "https://mcp.debugbundle.com",
      mcp_endpoint: "https://mcp.debugbundle.com/mcp"
    });
    if (result.manifest.runtime.api_image_digest === null) {
      expect(result.manifest.manual_gates).toContain("immutable_api_image_deployment_digest");
    } else {
      expect(result.manifest.runtime.api_image_digest).toMatch(/^sha256:[0-9a-f]{64}$/u);
      expect(result.manifest.manual_gates).not.toContain("immutable_api_image_deployment_digest");
    }
    expect(result.manifest.contract.tools_in_scan_order).toHaveLength(25);
    expect(result.manifest.contract.tools_in_scan_order).toEqual(
      expect.arrayContaining(["list_reports", "get_report_content"])
    );
    expect(
      Object.values(result.manifest.automation_boundary).every((value) => value === false)
    ).toBe(true);
    expect(result.manifest.manual_gates).not.toContain(
      "developer_mode_connection_registration_scan_and_app_json"
    );
    expect(result.manifest.manual_gates).not.toContain(
      "manual_keyboard_and_screen_reader_accessibility_validation"
    );
    expect(result.manifest.manual_gates).toContain("representative_capacity_load_evidence");
    expect(result.manifest.manual_gates).not.toContain(
      "representative_capacity_load_and_rollback_evidence"
    );
    expect(result.manifest.manual_gates).not.toContain(
      "reviewer_outside_network_smoke_and_fixture_isolation"
    );
    expect(result.manifest.manual_gates).toContain("reviewer_synthetic_retained_corpus");
    expect(result.manifest.manual_gates).not.toContain(
      "remaining_chatgpt_and_codex_reviewer_corpus"
    );
    expect(result.manifest.manual_gates).not.toContain(
      "hybrid_openai_monitoring_deployment_and_external_ready_validation"
    );
    expect(result.manifest.manual_gates).not.toContain("remaining_owner_legal_attestations");
    expect(result.manifest.manual_gates).not.toContain(
      "owner_legal_attestations_and_policy_deployment"
    );
    expect(result.manifest.manual_gates).not.toContain("privacy_legal_and_owner_candidate_review");
    expect(result.manifest.manual_gates).not.toContain(
      "reviewer_credential_provisioning_and_outside_network_smoke"
    );
    expect(result.manifest.manual_gates).not.toContain(
      "mcp_inspector_chatgpt_and_codex_manual_corpus"
    );
    expect(result.manifest.manual_gates).not.toContain(
      "manual_consent_reviewer_visual_and_accessibility_validation"
    );
    expect(result.manifest.manual_gates).not.toContain(
      "production_migration_and_database_ledger_evidence"
    );
    expect(result.manifest.manual_gates).not.toContain(
      "dns_tls_caddy_monitoring_capacity_and_rollback_evidence"
    );
    expect(result.manifest.manual_gates).not.toContain(
      "owner_approval_and_implementation_of_consent_ui_design"
    );
  });

  it("retains exact additive report-contract and schema hashes in a local candidate and detects later drift", () => {
    withCommittedSource((sourceRoot) => {
      const paths = [
        "scripts/openai-plugin-source-state.mjs",
        "scripts/openai-plugin-release-lib.mjs",
        "scripts/release-openai-plugin.mjs",
        "contracts/openai-plugin-v1-data-map.md",
        "packages/mcp-core/src/openai-report-contract.ts",
        "packages/mcp-core/src/contracts/report-schemas.json",
        "packages/mcp-core/src/contracts/report-tool-contracts.json",
        "tests/fixtures/openai-plugin-reports/tool-contracts.json",
        "apps/mcp/openai/debugbundle",
        "apps/mcp/openai/submission"
      ];
      for (const path of paths) {
        const target = join(sourceRoot, path);
        mkdirSync(dirname(target), { recursive: true });
        cpSync(join(repoRoot, path), target, { recursive: true });
      }
      runJson(["prepare"], sourceRoot);
      const result = runJson(["verify"], sourceRoot) as {
        ok: boolean;
        manifest: {
          plugin_version: string;
          contract: {
            tools_in_scan_order: string[];
            report_tool_contract_sha256: string;
            report_schema_source_sha256: string;
          };
        };
      };
      expect(result.ok).toBe(true);
      expect(result.manifest.plugin_version).toBe("1.1.0");
      expect(result.manifest.contract.tools_in_scan_order).toHaveLength(25);
      expect(result.manifest.contract.tools_in_scan_order.slice(-2)).toEqual([
        "list_reports",
        "get_report_content"
      ]);
      expect(result.manifest.contract.report_tool_contract_sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(result.manifest.contract.report_schema_source_sha256).toMatch(/^[a-f0-9]{64}$/);
      const schemaPath = join(sourceRoot, "packages/mcp-core/src/openai-report-contract.ts");
      writeFileSync(
        schemaPath,
        readFileSync(schemaPath, "utf8") + "\n// changed candidate schema\n"
      );
      const failed = spawnSync(
        process.execPath,
        ["scripts/release-openai-plugin.mjs", "verify", "--json"],
        { cwd: sourceRoot, encoding: "utf8" }
      );
      expect(failed.status).toBe(1);
      expect((JSON.parse(failed.stdout) as { failures: string[] }).failures).toContain(
        "release_manifest_drift"
      );
    });
  });

  it("rejects release provenance after a tracked source edit", () => {
    withCommittedSource((sourceRoot) => {
      runJson(["prepare"], sourceRoot);
      expect(runJson(["verify"], sourceRoot)).toMatchObject({ ok: true, failures: [] });
      const trackedReadme = join(sourceRoot, "README.md");
      writeFileSync(
        trackedReadme,
        `${readFileSync(trackedReadme, "utf8")}\nunreleased local candidate\n`
      );
      const completed = spawnSync(
        process.execPath,
        ["scripts/release-openai-plugin.mjs", "verify", "--json"],
        { cwd: sourceRoot, encoding: "utf8" }
      );
      expect(completed.status).toBe(1);
      const result = JSON.parse(completed.stdout) as { ok: boolean; failures: string[] };
      expect(result.ok).toBe(false);
      expect(result.failures).toContain("release_manifest_drift");
    });
  });

  it("produces byte-identical ZIP bytes for the same ordered or unordered inputs", () => {
    const program = [
      'import { buildDeterministicZip } from "./scripts/deterministic-zip.mjs";',
      'import { createHash } from "node:crypto";',
      'const entries = [{path:"z.txt",bytes:Buffer.from("z")},{path:"a.txt",bytes:Buffer.from("a")}];',
      "const one = buildDeterministicZip(entries);",
      "const two = buildDeterministicZip([...entries].reverse());",
      'process.stdout.write(JSON.stringify({same:one.equals(two),hash:createHash("sha256").update(one).digest("hex")}));'
    ].join("");
    const first = execFileSync(process.execPath, ["--input-type=module", "--eval", program], {
      cwd: repoRoot,
      encoding: "utf8"
    });
    const second = execFileSync(process.execPath, ["--input-type=module", "--eval", program], {
      cwd: repoRoot,
      encoding: "utf8"
    });

    expect(JSON.parse(first)).toEqual(JSON.parse(second));
    expect(JSON.parse(first)).toMatchObject({ same: true });
  });

  it("keeps the implementation source commit stable across a manifest-only evidence commit", () => {
    const program = [
      'import { execFileSync } from "node:child_process";',
      'import { mkdtempSync, rmSync, writeFileSync } from "node:fs";',
      'import { tmpdir } from "node:os";',
      'import { join } from "node:path";',
      'import { readOpenAiPluginSourceState } from "./scripts/openai-plugin-source-state.mjs";',
      'const root = mkdtempSync(join(tmpdir(), "debugbundle-openai-source-"));',
      'const git = (args, encoding) => execFileSync("git", args, { cwd: root, encoding, stdio: encoding ? undefined : "ignore" });',
      'git(["init", "-q"]);',
      'git(["config", "user.email", "release-test@debugbundle.com"]);',
      'git(["config", "user.name", "DebugBundle Release Test"]);',
      'writeFileSync(join(root, "source.txt"), "one\\n");',
      'writeFileSync(join(root, "release-manifest.json"), "{}\\n");',
      'git(["add", "."]);',
      'git(["commit", "-q", "-m", "source"]);',
      'const sourceCommit = git(["rev-parse", "HEAD"], "utf8").trim();',
      'writeFileSync(join(root, "release-manifest.json"), `${JSON.stringify({ sourceCommit })}\\n`);',
      'git(["add", "release-manifest.json"]);',
      'git(["commit", "-q", "-m", "manifest"]);',
      'const manifestOnly = readOpenAiPluginSourceState({ repoRoot: root, releaseManifestRelativePath: "release-manifest.json", recordedCommit: sourceCommit });',
      'writeFileSync(join(root, "source.txt"), "two\\n");',
      'git(["add", "source.txt"]);',
      'git(["commit", "-q", "-m", "source changed"]);',
      'const changed = readOpenAiPluginSourceState({ repoRoot: root, releaseManifestRelativePath: "release-manifest.json", recordedCommit: sourceCommit });',
      "rmSync(root, { recursive: true, force: true });",
      "process.stdout.write(JSON.stringify({ sourceCommit, manifestOnly, changed }));"
    ].join("");

    const result = JSON.parse(
      execFileSync(process.execPath, ["--input-type=module", "--eval", program], {
        cwd: repoRoot,
        encoding: "utf8"
      })
    ) as {
      sourceCommit: string;
      manifestOnly: { commit: string; tree_clean: boolean };
      changed: { commit: string; tree_clean: boolean };
    };

    expect(result.manifestOnly).toMatchObject({
      commit: result.sourceCommit,
      tree_clean: true
    });
    expect(result.changed.commit).not.toBe(result.sourceCommit);
    expect(result.changed.tree_clean).toBe(true);
  });
});
