import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { describe, expect, it, vi } from "vitest";

const repoRoot = process.cwd();

type DiscoveryVerifier = (
  target: Record<string, unknown>,
  dependencies: {
    fetchJson: (url: string) => Promise<unknown>;
    wait: (milliseconds: number) => Promise<void>;
  }
) => Promise<{
  status: string;
  discoveryChecks: Array<{ query: string; rank: number | null; passed: boolean }>;
  discoverySummary: {
    totalQueries: number;
    passingQueries: number;
    minimumPassingQueries: number;
  };
}>;

describe("mcp ecosystem release pipeline", () => {
  it("ships a repo-owned ecosystem release manifest and planning script", () => {
    const manifestPath = join(repoRoot, "apps", "mcp", "ecosystem-release-manifest.json");
    const scriptPath = join(repoRoot, "scripts", "release-mcp-ecosystem.mjs");
    const verificationHelperPath = join(repoRoot, "scripts", "mcp-ecosystem-verification.mjs");

    expect(existsSync(manifestPath)).toBe(true);
    expect(existsSync(scriptPath)).toBe(true);
    expect(existsSync(verificationHelperPath)).toBe(true);

    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      package?: {
        name?: string;
        sourceDirectory?: string;
        packageJsonPath?: string;
        serverJsonPath?: string;
      };
      mcpb?: { bundleFileName?: string; cliPackage?: string; cliVersion?: string };
      publishTargets?: Record<
        string,
        {
          type?: string;
          discoveryQueries?: Array<{ query?: string; maxRank?: number }>;
          discoveryVerification?: { minimumPassingQueries?: number };
          catalog?: { categories?: string[]; topics?: string[] };
        }
      >;
    };
    const script = readFileSync(scriptPath, "utf8");
    const verificationHelper = readFileSync(verificationHelperPath, "utf8");
    const targetVerification = readFileSync(
      join(repoRoot, "scripts", "mcp-ecosystem-target-verification.mjs"),
      "utf8"
    );
    const releaseSources = `${script}\n${verificationHelper}\n${targetVerification}`;

    expect(manifest.package).toEqual({
      name: "@debugbundle/mcp",
      sourceDirectory: "apps/mcp",
      packageJsonPath: "apps/mcp/package.json",
      serverJsonPath: "apps/mcp/server.json"
    });
    expect(manifest.mcpb).toEqual({
      bundleFileName: "debugbundle-mcp.mcpb",
      cliPackage: "@anthropic-ai/mcpb",
      cliVersion: "2.1.2"
    });
    expect(manifest.publishTargets).toMatchObject({
      officialRegistry: { type: "push" },
      smithery: { type: "push" },
      smitherySkill: {
        type: "push",
        catalog: {
          categories: ["Operations", "Development", "Agents"],
          topics: [
            "debugging",
            "incident-response",
            "observability",
            "developer-tools",
            "health-checks"
          ]
        }
      },
      clawhub: {
        type: "push",
        catalog: {
          categories: ["Operations", "Development", "Agents"],
          topics: [
            "debugging",
            "incident-response",
            "observability",
            "developer-tools",
            "health-checks"
          ]
        }
      },
      clawhubPlugin: { type: "push" },
      glama: { type: "discovery" },
      pulseMcp: { type: "discovery" },
      mcpSo: { type: "discovery" },
      lobehub: { type: "discovery" }
    });
    expect(manifest.publishTargets?.["clawhub"]?.discoveryQueries).toEqual([
      { query: "error reporting incident monitoring live apps", maxRank: 10 },
      { query: "runtime error reporting", maxRank: 10 },
      { query: "crash reporting", maxRank: 10 },
      { query: "incident response", maxRank: 10 },
      { query: "production monitoring", maxRank: 10 },
      { query: "health checks", maxRank: 10 },
      { query: "debug bundles", maxRank: 10 }
    ]);
    expect(manifest.publishTargets?.["clawhub"]?.discoveryVerification?.minimumPassingQueries).toBe(
      5
    );

    expect(script).toContain(
      '["pack", context.packageIdentifier, "--pack-destination", context.tarballDirectory]'
    );
    expect(script).toContain("process.env.MCP_PUBLISHER_BIN ?? target.publisherBinary");
    expect(releaseSources).toContain("metadata?.isLatest === true");
    expect(releaseSources).toContain("server?.version === version");
    expect(script).toContain('"mcp", "publish", context.bundlePath, "-n", qualifiedName');
    expect(script).toContain('"--version",\n      context.clawhubVersion');
    expect(releaseSources).toContain("https://api.smithery.ai/servers?namespace=");
    expect(releaseSources).toContain("https://api.smithery.ai/skills/");
    expect(releaseSources).toContain("https://api.smithery.ai/skills?namespace=");
    expect(releaseSources).toContain("https://glama.ai/api/mcp/v1/servers?query=");
    expect(releaseSources).toContain("matchesGlamaServer");
    expect(releaseSources).toContain("pulseMcp");
    expect(releaseSources).toContain("mcpSo");
    expect(releaseSources).toContain("fetchText");
    expect(releaseSources).toContain('resources: "skills"');
    expect(releaseSources).toContain("registryIndexed");
    expect(releaseSources).toContain("expectedCatalog");
    expect(releaseSources).toContain('"inspect"');
    expect(releaseSources).toContain("verifyClawHubDiscovery");
    expect(releaseSources).toContain("https://clawhub.ai/api/v1/search?q=");
    expect(releaseSources).toContain("discoveryChecks");
    expect(releaseSources).toContain("maxRank");
    expect(releaseSources).toContain("/skills/");
    expect(script).toContain("parseJsonFromCommandOutput");
    expect(releaseSources).toContain('"package",');
    expect(script).toContain('"openclaw-plugin-prepare"');
    expect(script).toContain('"openclaw-plugin-check"');
    expect(script).toContain("`${target.cliPackage}@${target.cliVersion}`");
    expect(releaseSources).toContain("manual_check_required");
    expect(script).toContain("verification_failed:");
    expect(script).toContain('runCommand("make", ["openclaw-release-check"]');
    expect(script).toContain("await publishTargets(context, options,");
    expect(script).toContain('"package", "validate"');
    expect(script).toContain('join(context.stageRoot, "openclaw-inspector")');
    expect(
      readFileSync(join(repoRoot, ".github/workflows/release-mcp-package.yml"), "utf8")
    ).toContain("run: make openclaw-release-check");
    const makefile = readFileSync(join(repoRoot, "Makefile"), "utf8");
    expect(makefile).toContain("openclaw-release-check: openclaw-plugin-check");
    for (const regression of [
      "mcp-clawhub-skill",
      "mcp-legacy-contract",
      "mcp-ecosystem-security",
      "mcp-ecosystem-publication"
    ]) {
      expect(makefile).toContain(`tests/apps/mcp/${regression}.test.ts`);
    }
  });

  it("checks the stdio directory and rejects stale OpenClaw releases", async () => {
    const helperUrl = pathToFileURL(
      join(repoRoot, "scripts", "mcp-ecosystem-verification.mjs")
    ).href;
    const { smitheryStdioDirectoryUrl, verifyClawHubPluginRecord } = (await import(helperUrl)) as {
      smitheryStdioDirectoryUrl: (namespace: string) => string;
      verifyClawHubPluginRecord: (
        payload: unknown,
        target: { packageName: string; pluginId: string },
        expectedVersion: string
      ) => { status: string };
    };
    const url = new URL(smitheryStdioDirectoryUrl("debugbundle"));
    expect(url.searchParams.get("namespace")).toBe("debugbundle");
    expect(url.searchParams.get("remote")).toBe("false");
    const target = { packageName: "@debugbundle/openclaw-plugin", pluginId: "debugbundle" };
    const payload = {
      package: { name: target.packageName, scanStatus: "clean" },
      version: {
        version: "1.7.1",
        files: [],
        verification: { scanStatus: "clean" },
        llmAnalysis: { status: "clean", verdict: "benign" },
        vtAnalysis: { status: "clean" }
      }
    };
    expect(verifyClawHubPluginRecord(payload, target, "1.8.0").status).toBe("partial");
    payload.version.version = "1.8.0";
    expect(verifyClawHubPluginRecord(payload, target, "1.8.0").status).toBe("found");
    expect(verifyClawHubPluginRecord({}, target, "1.8.0").status).toBe("missing");
  });

  it("retrieves the exact Registry version beyond the first search page and rejects a mismatched record", async () => {
    const { verifyTargets } = (await import(
      pathToFileURL(join(repoRoot, "scripts", "mcp-ecosystem-target-verification.mjs")).href
    )) as {
      verifyTargets: (context: unknown, report: unknown, dependencies: unknown) => Promise<void>;
    };
    const context = {
      version: "1.18.0",
      serverJson: { name: "com.debugbundle/mcp" },
      targetEntries: [["officialRegistry", { type: "push" }]]
    };
    const report = { verify: {} as Record<string, { status: string; version?: string }> };
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const version = url.includes("/versions/") ? "1.18.0" : "1.10.0";
      return new Response(
        JSON.stringify(
          url.includes("/versions/")
            ? { server: { name: "com.debugbundle/mcp", version } }
            : { servers: [{ server: { name: "com.debugbundle/mcp", version } }] }
        )
      );
    });
    try {
      const dependencies = { runCommand: vi.fn(), parseJsonFromCommandOutput: JSON.parse };
      await verifyTargets(context, report, dependencies);
      expect(report.verify["officialRegistry"]).toEqual({ status: "found", version: "1.18.0" });
      expect(fetch).toHaveBeenCalledWith(
        "https://registry.modelcontextprotocol.io/v0/servers/com.debugbundle%2Fmcp/versions/1.18.0",
        undefined
      );
      fetch.mockResolvedValueOnce(
        new Response(
          JSON.stringify({ server: { name: "com.debugbundle/other", version: "1.18.0" } })
        )
      );
      await verifyTargets(context, report, dependencies);
      expect(report.verify["officialRegistry"]?.status).toBe("missing");
      fetch.mockResolvedValueOnce(new Response("{}", { status: 404 }));
      await verifyTargets(context, report, dependencies);
      expect(report.verify["officialRegistry"]?.status).toBe("missing");
    } finally {
      fetch.mockRestore();
    }
  });

  it("requires the requested Registry version and accepted Smithery writes before release verification passes", async () => {
    const helperUrl = pathToFileURL(
      join(repoRoot, "scripts", "mcp-ecosystem-verification.mjs")
    ).href;
    const { collectVerificationFailures } = (await import(helperUrl)) as {
      collectVerificationFailures: (context: unknown, report: unknown) => string[];
    };
    const context = {
      version: "1.11.0",
      targetEntries: [
        ["officialRegistry", { type: "push" }],
        ["smithery", { type: "push" }],
        ["smitherySkill", { type: "push" }]
      ]
    };
    const report = {
      verify: {
        officialRegistry: { status: "found", version: "1.10.0" },
        smithery: { status: "found", registryIndexed: true },
        smitherySkill: { status: "found", registryIndexed: true }
      },
      publish: {}
    };

    expect(collectVerificationFailures(context, report)).toEqual([
      "officialRegistry:version_mismatch",
      "smithery:unpublished",
      "smitherySkill:unpublished"
    ]);

    report.verify.officialRegistry.version = "1.11.0";
    Object.assign(report.publish, {
      smithery: { status: "published" },
      smitherySkill: { status: "published" }
    });
    expect(collectVerificationFailures(context, report)).toEqual([]);
  });

  it("ranks ClawHub search results and retries bounded discovery checks", async () => {
    const helperUrl = pathToFileURL(
      join(repoRoot, "scripts", "mcp-ecosystem-verification.mjs")
    ).href;
    const { findClawHubSearchRank, verifyClawHubDiscovery } = (await import(helperUrl)) as {
      findClawHubSearchRank: (payload: unknown, slug: string) => number | null;
      verifyClawHubDiscovery: DiscoveryVerifier;
    };

    expect(
      findClawHubSearchRank(
        { results: [{ slug: "other" }, { slug: "debugbundle" }] },
        "debugbundle"
      )
    ).toBe(2);
    expect(findClawHubSearchRank({ results: [{ slug: "other" }] }, "debugbundle")).toBeNull();

    let requestCount = 0;
    const fetchJson = vi.fn(async () => {
      requestCount += 1;
      return requestCount === 1 ? { results: [] } : { results: [{ slug: "debugbundle" }] };
    });
    const wait = vi.fn(async () => undefined);

    const result = await verifyClawHubDiscovery(
      {
        slug: "debugbundle",
        discoveryQueries: [{ query: "runtime error reporting", maxRank: 10 }],
        discoveryVerification: { attempts: 2, retryDelayMs: 1, limit: 25 }
      },
      { fetchJson, wait }
    );

    expect(result).toEqual({
      status: "found",
      discoveryChecks: [{ query: "runtime error reporting", maxRank: 10, rank: 1, passed: true }],
      discoverySummary: { totalQueries: 1, passingQueries: 1, minimumPassingQueries: 1 }
    });
    expect(fetchJson).toHaveBeenCalledTimes(2);
    expect(wait).toHaveBeenCalledOnce();
  });

  it.each([
    { passingQueries: 5, status: "found" },
    { passingQueries: 6, status: "found" },
    { passingQueries: 4, status: "partial" }
  ])("requires five top-ten queries, with $passingQueries passing", async (expected) => {
    const { verifyClawHubDiscovery } = (await import(
      pathToFileURL(join(repoRoot, "scripts/mcp-ecosystem-verification.mjs")).href
    )) as { verifyClawHubDiscovery: DiscoveryVerifier };
    const queries = Array.from({ length: 7 }, (_, index) => ({
      query: `capability ${index}`,
      maxRank: 10
    }));
    const fetchJson = vi.fn(async (url: string) => {
      const index = Number(new URL(url).searchParams.get("q")?.split(" ").at(-1));
      const rank = index < expected.passingQueries ? 10 : 11;
      return {
        results: Array.from({ length: rank }, (_, offset) => ({
          slug: offset === rank - 1 ? "debugbundle" : `other-${offset}`
        }))
      };
    });
    const wait = vi.fn(async () => undefined);
    const result = await verifyClawHubDiscovery(
      {
        slug: "debugbundle",
        discoveryQueries: queries,
        discoveryVerification: { minimumPassingQueries: 5, attempts: 1 }
      },
      { fetchJson, wait }
    );
    expect(result.status).toBe(expected.status);
    expect(result.discoverySummary).toEqual({
      totalQueries: 7,
      passingQueries: expected.passingQueries,
      minimumPassingQueries: 5
    });
    expect(result.discoveryChecks).toHaveLength(7);
    expect(result.discoveryChecks.filter((check) => check.passed)).toHaveLength(
      expected.passingQueries
    );
    expect(result.discoveryChecks.filter((check) => !check.passed)).toEqual(
      expect.arrayContaining([expect.objectContaining({ rank: 11, passed: false })])
    );
    expect(fetchJson).toHaveBeenCalledTimes(7);
    expect(wait).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, 8, "5", null])(
    "rejects invalid discovery minima before querying: %s",
    async (minimumPassingQueries) => {
      const { verifyClawHubDiscovery } = (await import(
        pathToFileURL(join(repoRoot, "scripts/mcp-ecosystem-verification.mjs")).href
      )) as { verifyClawHubDiscovery: DiscoveryVerifier };
      const fetchJson = vi.fn(async () => ({ results: [] }));
      await expect(
        verifyClawHubDiscovery(
          {
            slug: "debugbundle",
            discoveryQueries: Array.from({ length: 7 }, (_, index) => ({
              query: `capability ${index}`,
              maxRank: 10
            })),
            discoveryVerification: { minimumPassingQueries, attempts: 1 }
          },
          { fetchJson, wait: async () => undefined }
        )
      ).rejects.toThrow("clawhub_discovery_policy_invalid");
      expect(fetchJson).not.toHaveBeenCalled();
    }
  );

  it.each([
    { queries: [] },
    { queries: [{ query: "crash reporting" }, { query: "crash reporting" }] }
  ])("rejects empty or duplicate discovery queries", async ({ queries }) => {
    const { verifyClawHubDiscovery } = (await import(
      pathToFileURL(join(repoRoot, "scripts/mcp-ecosystem-verification.mjs")).href
    )) as { verifyClawHubDiscovery: DiscoveryVerifier };
    const fetchJson = vi.fn(async () => ({ results: [] }));
    await expect(
      verifyClawHubDiscovery(
        { slug: "debugbundle", discoveryQueries: queries },
        { fetchJson, wait: async () => undefined }
      )
    ).rejects.toThrow("clawhub_discovery_policy_invalid");
    expect(fetchJson).not.toHaveBeenCalled();
  });

  it("does not turn a provider request failure into a discovery pass", async () => {
    const { verifyClawHubDiscovery } = (await import(
      pathToFileURL(join(repoRoot, "scripts/mcp-ecosystem-verification.mjs")).href
    )) as { verifyClawHubDiscovery: DiscoveryVerifier };
    await expect(
      verifyClawHubDiscovery(
        {
          slug: "debugbundle",
          discoveryQueries: Array.from({ length: 7 }, (_, index) => ({
            query: `capability ${index}`,
            maxRank: 10
          })),
          discoveryVerification: { minimumPassingQueries: 5, attempts: 1 }
        },
        {
          fetchJson: async (url) => {
            if (new URL(url).searchParams.get("q") === "capability 6") {
              throw new Error("http_503");
            }
            return { results: [{ slug: "debugbundle" }] };
          },
          wait: async () => undefined
        }
      )
    ).rejects.toThrow("http_503");
  });

  it("renders a machine-readable ecosystem release plan", () => {
    const packageVersion = (
      JSON.parse(readFileSync(join(repoRoot, "apps/mcp/package.json"), "utf8")) as {
        version: string;
      }
    ).version;
    const output = execFileSync("node", ["scripts/release-mcp-ecosystem.mjs", "plan", "--json"], {
      cwd: repoRoot,
      encoding: "utf8"
    });

    const plan = JSON.parse(output) as {
      version?: string;
      packageName?: string;
      mcpb?: { bundlePath?: string };
      publishTargets?: Array<{
        key?: string;
        type?: string;
        catalog?: { categories?: string[]; topics?: string[] };
      }>;
      discoveryTargets?: Array<{ key?: string; type?: string }>;
    };

    expect(plan.version).toBe(packageVersion);
    expect(plan.packageName).toBe("@debugbundle/mcp");
    expect(plan.mcpb?.bundlePath).toContain(
      `.tmp/mcp-ecosystem/${packageVersion}/debugbundle-mcp.mcpb`
    );
    expect(plan.publishTargets).toEqual([
      expect.objectContaining({ key: "officialRegistry", type: "push" }),
      expect.objectContaining({ key: "smithery", type: "push" }),
      expect.objectContaining({
        key: "smitherySkill",
        type: "push",
        catalog: {
          categories: ["Operations", "Development", "Agents"],
          topics: [
            "debugging",
            "incident-response",
            "observability",
            "developer-tools",
            "health-checks"
          ]
        }
      }),
      expect.objectContaining({
        key: "clawhub",
        type: "push",
        catalog: {
          categories: ["Operations", "Development", "Agents"],
          topics: [
            "debugging",
            "incident-response",
            "observability",
            "developer-tools",
            "health-checks"
          ]
        }
      }),
      expect.objectContaining({ key: "clawhubPlugin", type: "push" })
    ]);
    expect(plan.discoveryTargets).toEqual([
      expect.objectContaining({ key: "glama", type: "discovery" }),
      expect.objectContaining({ key: "pulseMcp", type: "discovery" }),
      expect.objectContaining({ key: "mcpSo", type: "discovery" }),
      expect.objectContaining({ key: "lobehub", type: "discovery" })
    ]);
  });

  it("plans a ClawHub-only skill patch without changing the MCP package version", () => {
    const packageVersion = (
      JSON.parse(readFileSync(join(repoRoot, "apps/mcp/package.json"), "utf8")) as {
        version: string;
      }
    ).version;
    const [major, minor, patch] = packageVersion.split(".").map(Number);
    const skillVersion = `${major}.${minor}.${patch! + 1}`;
    const output = execFileSync(
      "node",
      [
        "scripts/release-mcp-ecosystem.mjs",
        "plan",
        "--targets",
        "clawhub",
        "--clawhub-version",
        skillVersion,
        "--json"
      ],
      { cwd: repoRoot, encoding: "utf8" }
    );
    const plan = JSON.parse(output) as {
      version: string;
      clawhubVersion: string;
      mcpb: { reportPath: string };
      publishTargets: Array<{ key: string }>;
    };

    expect(plan.version).toBe(packageVersion);
    expect(plan.clawhubVersion).toBe(skillVersion);
    expect(plan.mcpb.reportPath).toContain(`${packageVersion}-clawhub-${skillVersion}`);
    expect(plan.publishTargets).toEqual([expect.objectContaining({ key: "clawhub" })]);
    expect(() =>
      execFileSync(
        "node",
        [
          "scripts/release-mcp-ecosystem.mjs",
          "plan",
          "--targets",
          "clawhub,smithery",
          "--clawhub-version",
          skillVersion
        ],
        { cwd: repoRoot, encoding: "utf8", stdio: "pipe" }
      )
    ).toThrow("clawhub_version_requires_clawhub_only");
    expect(() =>
      execFileSync(
        "node",
        ["scripts/release-mcp-ecosystem.mjs", "plan", "--targets", "clawhub", "--clawhub-version"],
        { cwd: repoRoot, encoding: "utf8", stdio: "pipe" }
      )
    ).toThrow("missing_clawhub_version");
  });

  it("wires the root workspace and makefile to the ecosystem release entrypoints", () => {
    const packageJson = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8")) as {
      scripts?: Record<string, string>;
    };
    const makefile = readFileSync(join(repoRoot, "Makefile"), "utf8");

    expect(packageJson.scripts).toMatchObject({
      "mcp:ecosystem:plan": "node scripts/release-mcp-ecosystem.mjs plan",
      "mcp:ecosystem:prepare": "node scripts/release-mcp-ecosystem.mjs prepare",
      "mcp:ecosystem:publish": "node scripts/release-mcp-ecosystem.mjs publish",
      "mcp:ecosystem:verify": "node scripts/release-mcp-ecosystem.mjs verify",
      "mcp:ecosystem:run": "node scripts/release-mcp-ecosystem.mjs run"
    });
    expect(makefile).toContain("release-mcp-ecosystem-plan");
    expect(makefile).toContain("release-mcp-ecosystem-prepare");
    expect(makefile).toContain("release-mcp-ecosystem-publish");
    expect(makefile).toContain("release-mcp-ecosystem-verify");
    expect(makefile).toContain("release-mcp-ecosystem");
  });
});
