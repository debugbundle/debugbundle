#!/usr/bin/env node

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { collectVerificationFailures } from "./mcp-ecosystem-verification.mjs";
import { verifyTargets } from "./mcp-ecosystem-target-verification.mjs";
import { publishTargets } from "./mcp-ecosystem-publication.mjs";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDirectory, "..");
const manifestPath = join(repoRoot, "apps", "mcp", "ecosystem-release-manifest.json");

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function parseArgs(argv) {
  const parsed = {
    command: "plan",
    version: undefined,
    clawhubVersion: undefined,
    targets: undefined,
    json: false,
    dryRun: false
  };

  const positionals = [];

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];

    if (token === "--json") {
      parsed.json = true;
      continue;
    }

    if (token === "--dry-run") {
      parsed.dryRun = true;
      continue;
    }

    if (token === "--version") {
      parsed.version = argv[index + 1];
      index += 1;
      continue;
    }

    if (token === "--clawhub-version") {
      if (argv[index + 1] === undefined) {
        throw new Error("missing_clawhub_version");
      }
      parsed.clawhubVersion = argv[index + 1];
      index += 1;
      continue;
    }

    if (token === "--targets") {
      parsed.targets = argv[index + 1];
      index += 1;
      continue;
    }

    if (token === "-h" || token === "--help") {
      parsed.command = "help";
      continue;
    }

    if (token.startsWith("--")) {
      throw new Error(`unknown_option:${token}`);
    }

    positionals.push(token);
  }

  if (positionals.length > 0) {
    parsed.command = positionals[0];
  }

  return parsed;
}

function normalizePackageVersion(rawVersion) {
  if (typeof rawVersion !== "string") {
    throw new Error("missing_package_version");
  }

  return rawVersion.replace(/^[~^]/u, "");
}

function listTargetEntries(manifest, selectedTargets) {
  const allTargets = Object.entries(manifest.publishTargets);

  if (selectedTargets === undefined) {
    return allTargets;
  }

  const selectedKeys = new Set(
    selectedTargets
      .split(",")
      .map((token) => token.trim())
      .filter((token) => token.length > 0)
  );

  return allTargets.filter(([key]) => selectedKeys.has(key));
}

function buildContext(manifest, version, selectedTargets, clawhubVersion) {
  const packageJsonPath = join(repoRoot, manifest.package.packageJsonPath);
  const serverJsonPath = join(repoRoot, manifest.package.serverJsonPath);
  const packageJson = readJson(packageJsonPath);
  const serverJson = readJson(serverJsonPath);
  if (clawhubVersion !== undefined && selectedTargets?.trim() !== "clawhub") {
    throw new Error("clawhub_version_requires_clawhub_only");
  }
  if (clawhubVersion !== undefined && !/^\d+\.\d+\.\d+$/u.test(clawhubVersion)) {
    throw new Error("invalid_clawhub_version");
  }
  const resolvedClawhubVersion = clawhubVersion ?? version;
  const stageName =
    resolvedClawhubVersion === version ? version : `${version}-clawhub-${resolvedClawhubVersion}`;
  const stageRoot = join(repoRoot, ".tmp", "mcp-ecosystem", stageName);
  const tarballDirectory = join(stageRoot, "tarball");
  const stagePackageDirectory = join(stageRoot, "package");
  const reportPath = join(stageRoot, "report.json");
  const bundlePath = join(stageRoot, manifest.mcpb.bundleFileName);
  const packageIdentifier = `${manifest.package.name}@${version}`;
  const targetEntries = listTargetEntries(manifest, selectedTargets);

  if (packageJson.version !== version) {
    throw new Error(`package_version_mismatch:${packageJson.version}:${version}`);
  }

  if (serverJson.version !== version) {
    throw new Error(`server_json_version_mismatch:${serverJson.version}:${version}`);
  }

  return {
    manifest,
    version,
    clawhubVersion: resolvedClawhubVersion,
    packageJson,
    serverJson,
    packageJsonPath,
    serverJsonPath,
    stageRoot,
    tarballDirectory,
    stagePackageDirectory,
    reportPath,
    bundlePath,
    packageIdentifier,
    targetEntries
  };
}

function buildPlan(context) {
  const publishTargets = [];
  const discoveryTargets = [];

  for (const [key, target] of context.targetEntries) {
    if (target.type === "push") {
      publishTargets.push({
        key,
        type: target.type,
        ...(target.catalog ? { catalog: target.catalog } : {})
      });
    } else {
      discoveryTargets.push({
        key,
        type: target.type,
        listingUrl: target.listingUrl,
        searchTerms: target.searchTerms
      });
    }
  }

  return {
    version: context.version,
    clawhubVersion: context.clawhubVersion,
    packageName: context.packageJson.name,
    serverName: context.serverJson.name,
    mcpb: {
      bundlePath: context.bundlePath,
      stagePackageDirectory: context.stagePackageDirectory,
      reportPath: context.reportPath
    },
    publishTargets,
    discoveryTargets
  };
}

function outputResult(value, json) {
  if (json) {
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
    return;
  }

  if (typeof value === "string") {
    process.stdout.write(`${value}\n`);
    return;
  }

  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function runCommand(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? repoRoot,
    encoding: "utf8",
    env: options.env ?? process.env
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    const stdout = result.stdout?.trim() ?? "";
    const stderr = result.stderr?.trim() ?? "";
    throw new Error(
      [
        `command_failed:${command}`,
        stdout.length > 0 ? `stdout=${stdout}` : "",
        stderr.length > 0 ? `stderr=${stderr}` : ""
      ]
        .filter((entry) => entry.length > 0)
        .join(":")
    );
  }

  return {
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? ""
  };
}

function parseJsonFromCommandOutput(output) {
  const jsonStart = output.indexOf("{");
  if (jsonStart === -1) {
    throw new Error("missing_json_output");
  }

  return JSON.parse(output.slice(jsonStart));
}

function writeReport(context, report) {
  mkdirSync(dirname(context.reportPath), { recursive: true });
  writeFileSync(context.reportPath, `${JSON.stringify(report, null, 2)}\n`);
}

function loadReport(context) {
  if (!existsSync(context.reportPath)) {
    return {
      version: context.version,
      packageName: context.packageJson.name,
      serverName: context.serverJson.name,
      bundlePath: context.bundlePath,
      reportPath: context.reportPath
    };
  }

  return readJson(context.reportPath);
}

function buildMcpbManifest(context) {
  return {
    manifest_version: "0.3",
    name: "debugbundle-mcp",
    display_name: context.serverJson.title,
    version: context.version,
    description: context.serverJson.description,
    long_description:
      "Run the official DebugBundle MCP server locally over stdio for runtime error reporting, incident response, health checks, debug bundles, and product analytics. The bundle includes the packaged Node entrypoint, production dependencies, and optional DebugBundle member-token and API URL configuration for hosted or self-hosted workflows.",
    author: {
      name: "DebugBundle",
      url: "https://debugbundle.com"
    },
    repository: {
      type: "git",
      url: "https://github.com/debugbundle/debugbundle"
    },
    homepage: "https://debugbundle.com",
    documentation: "https://debugbundle.com/docs/mcp",
    support: "https://github.com/debugbundle/debugbundle/issues",
    privacy_policies: ["https://debugbundle.com/privacy"],
    license: context.packageJson.license,
    keywords: context.packageJson.keywords,
    tools_generated: true,
    compatibility: {
      platforms: ["darwin", "win32", "linux"],
      runtimes: {
        node: context.packageJson.engines.node
      }
    },
    server: {
      type: "node",
      entry_point: "bin/debugbundle-mcp.js",
      mcp_config: {
        command: "node",
        args: ["${__dirname}/bin/debugbundle-mcp.js"],
        env: {
          DEBUGBUNDLE_MEMBER_TOKEN: "${user_config.debugbundle_member_token}",
          DEBUGBUNDLE_API_URL: "${user_config.debugbundle_api_url}"
        }
      }
    },
    user_config: {
      debugbundle_member_token: {
        type: "string",
        title: "DebugBundle Member Token",
        description:
          "Optional member token used for hosted DebugBundle API and management tools when local CLI auth is unavailable.",
        sensitive: true,
        required: false
      },
      debugbundle_api_url: {
        type: "string",
        title: "DebugBundle API URL",
        description:
          "Optional DebugBundle API base URL for self-hosted, staging, or other non-default environments.",
        sensitive: false,
        required: false
      }
    }
  };
}

function resolveGitHubSourceRepo() {
  const remoteUrl = execFileSync("git", ["config", "--get", "remote.origin.url"], {
    cwd: repoRoot,
    encoding: "utf8"
  }).trim();

  const httpsMatch = /^https:\/\/github\.com\/([^/]+)\/(.+?)(?:\.git)?$/u.exec(remoteUrl);
  if (httpsMatch) {
    return `${httpsMatch[1]}/${httpsMatch[2]}`;
  }

  const sshMatch = /^git@github\.com:([^/]+)\/(.+?)(?:\.git)?$/u.exec(remoteUrl);
  if (sshMatch) {
    return `${sshMatch[1]}/${sshMatch[2]}`;
  }

  throw new Error(`unsupported_git_remote:${remoteUrl}`);
}

function assertCleanGitPath(path) {
  const result = runCommand("git", ["status", "--porcelain", "--", path], { cwd: repoRoot });
  const dirtyEntries = result.stdout
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (dirtyEntries.length > 0) {
    throw new Error(`dirty_source_path:${path}:${dirtyEntries.join(",")}`);
  }
}

function buildOpenClawPlugin() {
  runCommand("make", ["openclaw-plugin-prepare"], { cwd: repoRoot });
  runCommand("make", ["openclaw-plugin-check"], { cwd: repoRoot });
}

function buildOpenClawTemplate(version) {
  runCommand("make", ["openclaw-template-check"], { cwd: repoRoot });
  return join(
    repoRoot,
    ".tmp",
    "openclaw-template",
    `debugbundle-incident-responder-${version}.tgz`
  );
}

function prepare(context, options) {
  if (options.dryRun) {
    const report = {
      ...loadReport(context),
      preparedAt: null,
      dryRun: true,
      bundlePath: context.bundlePath,
      manifestPath: join(context.stagePackageDirectory, "manifest.json")
    };
    writeReport(context, report);
    return report;
  }

  rmSync(context.stageRoot, { recursive: true, force: true });
  mkdirSync(context.tarballDirectory, { recursive: true });
  mkdirSync(context.stagePackageDirectory, { recursive: true });

  const packResult = runCommand(
    "npm",
    ["pack", context.packageIdentifier, "--pack-destination", context.tarballDirectory],
    {
      cwd: repoRoot
    }
  );
  const tarballName = packResult.stdout
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .at(-1);

  if (!tarballName) {
    throw new Error("missing_packed_tarball_name");
  }

  const tarballPath = join(context.tarballDirectory, tarballName);

  runCommand("tar", [
    "-xzf",
    tarballPath,
    "-C",
    context.stagePackageDirectory,
    "--strip-components=1"
  ]);

  const stagedPackageJson = readJson(join(context.stagePackageDirectory, "package.json"));
  const argon2Version = normalizePackageVersion(stagedPackageJson.dependencies["@node-rs/argon2"]);
  const optionalDependencyResult = runCommand("npm", [
    "view",
    `@node-rs/argon2@${argon2Version}`,
    "optionalDependencies",
    "--json"
  ]);
  const optionalDependencies = JSON.parse(optionalDependencyResult.stdout);
  const optionalPackages = Object.entries(optionalDependencies).map(([name, version]) => {
    return `${name}@${normalizePackageVersion(version)}`;
  });

  runCommand(
    "npm",
    [
      "install",
      "--force",
      "--omit=dev",
      "--no-package-lock",
      "--no-save",
      `@node-rs/argon2@${argon2Version}`,
      ...optionalPackages
    ],
    { cwd: context.stagePackageDirectory }
  );

  const mcpbManifest = buildMcpbManifest(context);
  const bundleManifestPath = join(context.stagePackageDirectory, "manifest.json");
  writeFileSync(bundleManifestPath, `${JSON.stringify(mcpbManifest, null, 2)}\n`);

  runCommand("npx", [
    "-y",
    `${context.manifest.mcpb.cliPackage}@${context.manifest.mcpb.cliVersion}`,
    "validate",
    context.stagePackageDirectory
  ]);
  runCommand("npx", [
    "-y",
    `${context.manifest.mcpb.cliPackage}@${context.manifest.mcpb.cliVersion}`,
    "pack",
    context.stagePackageDirectory,
    context.bundlePath
  ]);

  runCommand(
    "node",
    [
      "scripts/smoke-mcp-stdio.mjs",
      join(context.stagePackageDirectory, "bin", "debugbundle-mcp.js")
    ],
    {
      cwd: repoRoot
    }
  );

  const report = {
    ...loadReport(context),
    preparedAt: new Date().toISOString(),
    bundlePath: context.bundlePath,
    tarballPath,
    manifestPath: bundleManifestPath,
    stagePackageDirectory: context.stagePackageDirectory,
    argon2Version,
    smokeTest: {
      command: `node scripts/smoke-mcp-stdio.mjs ${join(context.stagePackageDirectory, "bin", "debugbundle-mcp.js")}`,
      status: "passed"
    }
  };
  writeReport(context, report);
  return report;
}

async function publishTarget(context, targetKey, target, dryRun) {
  if (targetKey === "officialRegistry") {
    const publisherBinary = process.env.MCP_PUBLISHER_BIN ?? target.publisherBinary;
    const command = [publisherBinary, ["publish", context.serverJsonPath]];
    if (dryRun) {
      return {
        command: `${command[0]} ${command[1].join(" ")}`,
        status: "dry_run"
      };
    }

    const result = runCommand(command[0], command[1], { cwd: repoRoot });
    return {
      command: `${command[0]} ${command[1].join(" ")}`,
      status: "published",
      stdout: result.stdout.trim(),
      stderr: result.stderr.trim()
    };
  }

  if (targetKey === "clawhub") {
    if (!dryRun) {
      assertCleanGitPath(target.skillPath);
    }

    const sourceRepo = resolveGitHubSourceRepo();
    const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: repoRoot,
      encoding: "utf8"
    }).trim();
    const sourceRef = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: repoRoot,
      encoding: "utf8"
    }).trim();
    const commandArguments = [
      "-y",
      `${target.cliPackage}@${target.cliVersion}`,
      "skill",
      "publish",
      join(repoRoot, target.skillPath),
      "--slug",
      target.slug,
      "--name",
      target.displayName,
      "--owner",
      target.owner,
      "--source-repo",
      sourceRepo,
      "--source-commit",
      sourceCommit,
      "--source-ref",
      sourceRef,
      "--source-path",
      target.skillPath,
      "--version",
      context.clawhubVersion,
      "--changelog",
      `DebugBundle skill release ${context.clawhubVersion}`
    ];

    if (dryRun) {
      return {
        command: `npx ${commandArguments.join(" ")}`,
        status: "dry_run"
      };
    }

    const result = runCommand("npx", commandArguments, { cwd: repoRoot });
    return {
      command: `npx ${commandArguments.join(" ")}`,
      status: "published",
      stdout: result.stdout.trim(),
      stderr: result.stderr.trim()
    };
  }

  if (targetKey === "clawhubPlugin") {
    const commandArguments = [
      "-y",
      `${target.cliPackage}@${target.cliVersion}`,
      "package",
      "publish",
      join(repoRoot, target.packagePath)
    ];

    if (dryRun) {
      return {
        command: `npx ${commandArguments.join(" ")}`,
        status: "dry_run",
        packageName: target.packageName
      };
    }

    assertCleanGitPath(target.packagePath);
    buildOpenClawPlugin();
    assertCleanGitPath(target.packagePath);

    const result = runCommand("npx", commandArguments, { cwd: repoRoot });
    return {
      command: `npx ${commandArguments.join(" ")}`,
      status: "published",
      packageName: target.packageName,
      stdout: result.stdout.trim(),
      stderr: result.stderr.trim()
    };
  }

  if (targetKey === "clawhubTemplate") {
    const artifactPath = join(
      repoRoot,
      ".tmp",
      "openclaw-template",
      `debugbundle-incident-responder-${context.version}.tgz`
    );
    const sourceRepo = resolveGitHubSourceRepo();
    const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: repoRoot,
      encoding: "utf8"
    }).trim();
    const sourceRef = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: repoRoot,
      encoding: "utf8"
    }).trim();
    const commandArguments = [
      "-y",
      `${target.cliPackage}@${target.cliVersion}`,
      "--no-input",
      "package",
      "publish",
      artifactPath,
      "--family",
      "template",
      "--owner",
      target.owner,
      "--version",
      context.version,
      "--source-repo",
      sourceRepo,
      "--source-commit",
      sourceCommit,
      "--source-ref",
      sourceRef,
      "--source-path",
      target.packagePath,
      "--changelog",
      `DebugBundle Incident Responder template release ${context.version}`
    ];

    if (dryRun) {
      return {
        command: `npx ${commandArguments.join(" ")}`,
        status: "dry_run",
        packageName: target.packageName
      };
    }

    assertCleanGitPath(target.packagePath);
    buildOpenClawTemplate(context.version);
    assertCleanGitPath(target.packagePath);

    const result = runCommand("npx", commandArguments, { cwd: repoRoot });
    return {
      command: `npx ${commandArguments.join(" ")}`,
      status: "published",
      packageName: target.packageName,
      stdout: result.stdout.trim(),
      stderr: result.stderr.trim()
    };
  }

  throw new Error(`unsupported_publish_target:${targetKey}`);
}

async function publish(context, options) {
  const report = loadReport(context);

  report.publish = report.publish ?? {};
  report.publishedAt = options.dryRun ? null : new Date().toISOString();

  await publishTargets(context, options, {
    preflight: () => {
      runCommand("make", ["openclaw-release-check"], { cwd: repoRoot });
      for (const [key, target] of context.targetEntries) {
        if (key === "clawhub") assertCleanGitPath(target.skillPath);
        if (key === "clawhubPlugin") {
          assertCleanGitPath(target.packagePath);
          const validateSubcommand = ["package", "validate"];
          runCommand(
            "npx",
            [
              "-y",
              `${target.cliPackage}@${target.cliVersion}`,
              ...validateSubcommand,
              join(repoRoot, target.packagePath),
              "--out",
              join(context.stageRoot, "openclaw-inspector")
            ],
            { cwd: repoRoot }
          );
          runCommand(
            "npx",
            [
              "-y",
              `${target.cliPackage}@${target.cliVersion}`,
              "package",
              "publish",
              join(repoRoot, target.packagePath),
              "--dry-run"
            ],
            { cwd: repoRoot }
          );
        }
        if (key === "clawhubTemplate") {
          assertCleanGitPath(target.packagePath);
          const artifactPath = buildOpenClawTemplate(context.version);
          runCommand(
            "npx",
            [
              "-y",
              `${target.cliPackage}@${target.cliVersion}`,
              "package",
              "publish",
              artifactPath,
              "--family",
              "template",
              "--owner",
              target.owner,
              "--version",
              context.version,
              "--dry-run"
            ],
            { cwd: repoRoot }
          );
        }
      }
      report.preflight = { status: "passed", checkedAt: new Date().toISOString() };
    },
    publishTarget: (key, target, dryRun) => publishTarget(context, key, target, dryRun),
    recordResult: (key, result) => {
      report.publish[key] = result;
      writeReport(context, report);
    }
  });

  writeReport(context, report);
  return report;
}

async function verify(context) {
  const report = await verifyTargets(context, loadReport(context), {
    runCommand,
    parseJsonFromCommandOutput
  });
  writeReport(context, report);
  return report;
}

function printHelp() {
  outputResult(
    [
      "Usage: node scripts/release-mcp-ecosystem.mjs <command> [options]",
      "",
      "Commands:",
      "  plan       Show the release plan",
      "  prepare    Build the MCPB bundle from the published npm artifact",
      "  publish    Publish the prepared bundle/metadata to ecosystem push targets",
      "  verify     Verify push targets and emit discovery follow-up checks",
      "  run        Run prepare + publish + verify",
      "",
      "Options:",
      "  --version <version>   Override the MCP package version (defaults to apps/mcp/package.json)",
      "  --clawhub-version <version>   Release a ClawHub-only skill patch at this version",
      "  --targets <csv>       Limit execution to a subset of targets",
      "  --json                Emit JSON output",
      "  --dry-run             Print intended actions without mutating remote state"
    ].join("\n"),
    false
  );
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.command === "help") {
    printHelp();
    return;
  }

  const manifest = readJson(manifestPath);
  const packageJson = readJson(join(repoRoot, manifest.package.packageJsonPath));
  const version = parsed.version ?? packageJson.version;
  const context = buildContext(manifest, version, parsed.targets, parsed.clawhubVersion);

  if (parsed.command === "plan") {
    outputResult(buildPlan(context), parsed.json);
    return;
  }

  if (parsed.command === "prepare") {
    outputResult(prepare(context, { dryRun: parsed.dryRun }), parsed.json);
    return;
  }

  if (parsed.command === "publish") {
    outputResult(await publish(context, { dryRun: parsed.dryRun }), parsed.json);
    return;
  }

  if (parsed.command === "verify") {
    const report = await verify(context);
    outputResult(report, parsed.json);
    const failures = collectVerificationFailures(context, report);
    if (failures.length > 0) {
      throw new Error(`verification_failed:${failures.join(",")}`);
    }
    return;
  }

  if (parsed.command === "run") {
    prepare(context, { dryRun: parsed.dryRun });
    await publish(context, { dryRun: parsed.dryRun });
    const report = await verify(context);
    outputResult(report, parsed.json);
    const failures = collectVerificationFailures(context, report);
    if (failures.length > 0) {
      throw new Error(`verification_failed:${failures.join(",")}`);
    }
    return;
  }

  throw new Error(`unknown_command:${parsed.command}`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
