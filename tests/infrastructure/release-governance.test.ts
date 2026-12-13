import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();

const requiredRootFiles = [
  "README.md",
  "LICENSE",
  "CONTRIBUTING.md",
  "CODE_OF_CONDUCT.md",
  "SECURITY.md",
  "CHANGELOG.md"
] as const;

const requiredExamples = ["express-basic", "fastify-basic", "nextjs-basic"] as const;

describe("release governance baseline", () => {
  it("keeps hosted Node and browser dogfooding on the same exact SDK release", () => {
    const rootManifest = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
    };
    const webManifest = JSON.parse(
      readFileSync(join(repoRoot, "apps/web/package.json"), "utf8")
    ) as {
      dependencies: Record<string, string>;
    };

    expect(rootManifest.dependencies["@debugbundle/sdk-node"]).toBe(
      webManifest.dependencies["@debugbundle/sdk-browser"]
    );
    expect(rootManifest.dependencies["@debugbundle/sdk-node"]).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("ships a repo CI workflow that runs on pull requests and main pushes", () => {
    const ciWorkflowPath = join(repoRoot, ".github", "workflows", "ci.yml");

    expect(existsSync(ciWorkflowPath)).toBe(true);

    const ciWorkflow = readFileSync(ciWorkflowPath, "utf8");

    expect(ciWorkflow).toContain("name: CI");
    expect(ciWorkflow).toContain("push:");
    expect(ciWorkflow).toContain("branches:");
    expect(ciWorkflow).toContain("- main");
    expect(ciWorkflow).toContain("pull_request:");
    expect(ciWorkflow).toContain("pnpm lint");
    expect(ciWorkflow).toContain("pnpm typecheck");
    expect(ciWorkflow).toContain("pnpm test");
    expect(ciWorkflow).toContain("BASE_SHA:");
    expect(ciWorkflow).toContain("HEAD_SHA:");
    expect(ciWorkflow).toContain("pnpm build");
    expect(ciWorkflow).toContain("make rust-core-integration");
    expect(ciWorkflow).toContain("poppler-utils");
    expect(ciWorkflow).toContain('REPORT_PDF_TEXT_CHECK_REQUIRED: "true"');
    expect(ciWorkflow).toContain("tests/packages/smart-reports/report-pdf.test.ts");
    expect(ciWorkflow).toContain("tests/packages/smart-reports/report-pdf-child.test.ts");
    expect(ciWorkflow).not.toContain("smart-report-model-evaluate");
    expect(ciWorkflow).not.toContain("SMART_REPORT_AI_API_KEY");
    expect(ciWorkflow).not.toContain("configure-aws-credentials");
    expect(ciWorkflow).not.toContain("HOSTED_DEPLOY_ROLE_ARN");
  });

  it("includes every Smart Report database regression in the isolated coverage registry", () => {
    const registry = readFileSync(
      join(repoRoot, "scripts/business-service-test-files.mjs"),
      "utf8"
    );
    const tests = readdirSync(join(repoRoot, "tests/integration")).filter((name) =>
      /^report-.*\.integration\.test\.ts$/.test(name)
    );
    for (const name of tests) expect(registry).toContain(`tests/integration/${name}`);
  });

  it("includes every introductory offer database regression in the isolated coverage registry", () => {
    const registry = readFileSync(
      join(repoRoot, "scripts/business-service-test-files.mjs"),
      "utf8"
    );
    const tests = readdirSync(join(repoRoot, "tests/integration")).filter((name) =>
      /^offer-.*\.integration\.test\.ts$/.test(name)
    );
    for (const name of tests) expect(registry).toContain(`tests/integration/${name}`);
  });

  it("runs observed analytics choice isolation and privacy regressions in CI", () => {
    const registry = readFileSync(
      join(repoRoot, "scripts/business-service-test-files.mjs"),
      "utf8"
    );
    expect(registry).toContain("tests/integration/analytics-filter-options.integration.test.ts");
  });

  it("collects monitoring and admission database regressions in isolated coverage", () => {
    const registry = readFileSync(join(repoRoot, "scripts/project-service-test-files.mjs"), "utf8");
    for (const name of [
      "alert-admission-and-coverage",
      "security-events",
      "availability-checks",
      "availability-maintenance",
      "incident-trends",
      "object-namespace-deletion-state",
      "project-invite-resend",
      "raw-ingestion-admission",
      "request-route-evidence",
      "storage-usage-migrations"
    ])
      expect(registry).toContain(`tests/integration/${name}.integration.test.ts`);
  });

  it("ships the required public repository files and templates", () => {
    for (const fileName of requiredRootFiles) {
      expect(existsSync(join(repoRoot, fileName))).toBe(true);
    }

    const bugTemplatePath = join(repoRoot, ".github", "ISSUE_TEMPLATE", "bug_report.yml");
    const featureTemplatePath = join(repoRoot, ".github", "ISSUE_TEMPLATE", "feature_request.yml");
    const pullRequestTemplatePath = join(repoRoot, ".github", "PULL_REQUEST_TEMPLATE.md");

    expect(existsSync(bugTemplatePath)).toBe(true);
    expect(existsSync(featureTemplatePath)).toBe(true);
    expect(existsSync(pullRequestTemplatePath)).toBe(true);

    const bugTemplate = readFileSync(bugTemplatePath, "utf8");
    const featureTemplate = readFileSync(featureTemplatePath, "utf8");
    const pullRequestTemplate = readFileSync(pullRequestTemplatePath, "utf8");

    expect(bugTemplate).toContain("name: Bug Report");
    expect(bugTemplate).toContain("type: textarea");
    expect(featureTemplate).toContain("name: Feature Request");
    expect(featureTemplate).toContain("type: textarea");
    expect(pullRequestTemplate).toContain("Tests");
    expect(pullRequestTemplate).toContain("Docs");
    expect(pullRequestTemplate).toContain("Breaking changes");
  });

  it("documents the required README and security policy structure", () => {
    const readme = readFileSync(join(repoRoot, "README.md"), "utf8");
    const security = readFileSync(join(repoRoot, "SECURITY.md"), "utf8");
    const license = readFileSync(join(repoRoot, "LICENSE"), "utf8");
    const changelog = readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8");

    expect(readme).toContain("DebugBundle");
    expect(readme).toContain("Production debugging bundles for AI agents");
    expect(readme).toContain("## Why DebugBundle?");
    expect(readme).toContain("Key properties:");
    expect(readme).toContain("## Quick Start");
    expect(readme).toContain("## Install an SDK");
    expect(readme).toContain("## CLI, API, and MCP");
    expect(readme).toContain("## Documentation");
    expect(readme).toContain("## Self-Hosting");
    expect(readme).toContain("## Contributing");
    expect(readme).toContain("## License");

    expect(security).toContain("Reporting a Vulnerability");
    expect(security).toContain("public issues");
    expect(security).toContain("Initial triage");
    expect(security).toContain("Supported Versions");

    expect(license).toContain("Apache License");
    expect(license).toContain("Version 2.0, January 2004");

    expect(changelog).toContain("## [Unreleased]");
    expect(changelog).toMatch(/## \[0\.1\.0\] - \d{4}-\d{2}-\d{2}/);
  });

  it("ships the required example app scaffolds", () => {
    for (const exampleName of requiredExamples) {
      const exampleRoot = join(repoRoot, "examples", exampleName);
      const readmePath = join(exampleRoot, "README.md");
      const packageJsonPath = join(exampleRoot, "package.json");
      const envExamplePath = join(exampleRoot, ".env.example");

      expect(existsSync(readmePath)).toBe(true);
      expect(existsSync(packageJsonPath)).toBe(true);
      expect(existsSync(envExamplePath)).toBe(true);

      const readme = readFileSync(readmePath, "utf8");
      const packageJson = readFileSync(packageJsonPath, "utf8");
      const envExample = readFileSync(envExamplePath, "utf8");

      expect(readme).toContain("DebugBundle");
      expect(readme).toContain("debugbundle setup");
      expect(readme).toContain("debugbundle inspect");
      expect(packageJson).toContain("@debugbundle/sdk-node");
      expect(envExample).toContain("DEBUGBUNDLE_PROJECT_TOKEN=");
    }
  });
});
