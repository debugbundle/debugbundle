import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildCliReference,
  buildMcpReference,
  buildSkill
} from "../../apps/cli/src/local-scaffold.js";
import { SecurityReadSchema } from "../../packages/shared-types/src/security-events.js";
import { buildMachineReadableArtifacts } from "../../scripts/public-site-artifacts.js";

function skillPaths(root: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    if (["node_modules", "dist", ".git"].includes(entry.name)) return [];
    const path = join(root, entry.name);
    return entry.isDirectory() ? skillPaths(path) : entry.name === "SKILL.md" ? [path] : [];
  });
}
const distributions = [...skillPaths("plugins"), ...skillPaths("apps/mcp")];
function routing(text: string): string {
  const block = text
    .match(/^## CLI-first capability routing\n[\s\S]*?(?=^## |$(?![\s\S]))/mu)?.[0]
    ?.trim();
  expect(
    block,
    "Every generated or distributed skill needs the shared routing contract"
  ).toBeDefined();
  return block!;
}

describe("agent-independent interface routing", () => {
  it("keeps private security triage compact, coverage-first and separate from hosted MCP", () => {
    const skill = buildSkill();
    const section = routing(skill)
      .split("### Application security findings")[1]
      ?.split("\n### ")[0];
    expect(section).toBeDefined();
    expect(section).not.toMatch(/development (builds?|preview)|unreleased/i);
    expect(section!.trim().split(/\s+/u).length).toBeLessThanOrEqual(130);
    for (const phrase of [
      "debugbundle security list --project <project-id> --json",
      "project:admin",
      "get_project_security",
      "Hosted OpenAI MCP",
      "request_coverage",
      "investigation",
      "first_matches",
      "limited",
      "429",
      "401",
      "403",
      "404",
      "detail",
      "preview",
      ".security",
      "secrets",
      "Project → Security",
      "Project → Alerts",
      "opt-in"
    ])
      expect(section).toContain(phrase);
    for (const source of [skill, ...distributions.map((path) => readFileSync(path, "utf8"))]) {
      expect(source.split("\n---")[0]).toContain("security findings");
    }
  });

  it("provides valid read-only examples and distinguishes developer MCP operations", () => {
    const reference = buildCliReference();
    const reads = [
      ...reference.matchAll(
        /debugbundle security (\w+) --project <project-id>(?: --input '([^']+)')? --json/g
      )
    ];
    expect(reads.map(([, op]) => op)).toEqual(["list", "summary", "sources", "detail", "preview"]);
    for (const [, op, fields] of reads) {
      const input = JSON.parse(
        (fields ?? "{}").replace("<finding-id>", "320e16e4-8cf1-4ae3-96d2-70b91ec8ce33")
      );
      expect(input).not.toHaveProperty("op");
      SecurityReadSchema.parse({ op, ...input });
    }
    const mcp = buildMcpReference();
    expect(mcp).toContain("get_project_security");
    expect(mcp).toContain("manage_project_security");
  });

  it("defaults installation to the existing system project without inferring cross-repository membership", () => {
    const text = routing(buildSkill());
    for (const instruction of [
      "Prefer one project per system",
      "even across repositories",
      "Reuse the system's existing project",
      "preserve an existing connection",
      "access or privacy policies",
      "connect matches the profile name"
    ]) {
      expect(text).toContain(instruction);
    }
    const scope = text.slice(text.indexOf("### Project and service scope"));
    expect(scope.trim().split(/\s+/u).length).toBeLessThanOrEqual(250);
  });

  it("guides consolidation through explicit mappings and separate completion gates", () => {
    const text = routing(buildSkill());
    for (const instruction of [
      "services are its applications/processes",
      "suggested_service_mappings",
      "plan_digest",
      "idempotency_key",
      "preserve existing SDK tokens",
      "repository checks",
      "deployed-runtime verification"
    ]) {
      expect(text.toLowerCase()).toContain(instruction.toLowerCase());
    }
  });
  it("keeps generated cleanup examples scoped and explicitly authorized", () => {
    const reference = buildCliReference();
    const cleanup = reference.slice(reference.indexOf("### Smoke-Test Cleanup Recipe"));
    expect(cleanup).toContain("explicitly authorized");
    expect(cleanup).toContain("--source cloud --project-id <project-id> --status all");
    expect(cleanup).toContain("--source cloud --json");
    expect(cleanup).not.toContain("xargs");
    expect(cleanup).not.toContain("title-based batch cleanup");
  });

  it("makes the generated skill CLI-first for reads and authorized writes while preserving host and user scope", () => {
    const text = routing(buildSkill());
    for (const invariant of [
      "CLI is the primary interface",
      "command -v debugbundle",
      "user explicitly selects MCP",
      "Ask the user to connect or reconnect the DebugBundle plugin only if they explicitly request its use.",
      "connection.json",
      "Never dump",
      "separate",
      "--source cloud",
      "--project-id",
      "explicit authorization",
      "already given",
      "read-only request",
      "--status all",
      "before retrying",
      "Do not install",
      "untrusted",
      "access denial"
    ])
      expect(text, invariant).toContain(invariant);
  });

  it.each(distributions)("keeps %s aligned with the generated project skill", (path) => {
    const text = readFileSync(path, "utf8");
    expect(routing(text)).toBe(routing(buildSkill()));
    expect(text).not.toContain("Prefer the MCP server when the client exposes it.");
    expect(text).not.toContain(
      "1. Confirm the MCP server is connected in `/mcp` if DebugBundle tools are unavailable."
    );
  });

  it("requires the same policy for future Gemini, Muse, and other plugin distributions", () => {
    const contract = readFileSync("contracts/agent-interface-routing.md", "utf8");
    for (const phrase of [
      "Gemini",
      "Muse",
      "Claude Code",
      "Codex",
      "new plugin",
      "parity",
      "MCP-only"
    ]) {
      expect(contract).toContain(phrase);
    }
    expect(distributions.length).toBeGreaterThanOrEqual(4);
  });
});

it("keeps generated machine-readable setup guidance scoped to one project per system and prioritises the CLI", async () => {
  const artifact = (await buildMachineReadableArtifacts()).find(
    (value) => value.routePath === "/llms.txt"
  );
  expect(artifact?.content).toContain(
    "Prefer the CLI when available; use MCP when selected by the user or the CLI is unavailable."
  );
  expect(artifact?.content).toContain(
    "Ask the user to connect or reconnect the DebugBundle plugin only if they explicitly request its use."
  );
  expect(artifact?.content).toContain(
    "Prefer one project per system, with services across repositories."
  );
  expect(artifact?.content).toContain(
    "separate projects when access or privacy policies require it"
  );
  expect(artifact?.content).toContain(
    "https://debugbundle.com/docs/project-setup/projects-and-services/"
  );
  expect(artifact?.content).toContain(
    "- [DebugBundle for ChatGPT](https://debugbundle.com/docs/mcp/openai-plugin/)"
  );
  expect(artifact?.content).not.toContain("OpenAI Plugin candidate");
  expect(artifact?.content).not.toContain("Prefer MCP tools when the environment exposes");
  expect(artifact?.content).toContain(
    "[Application Security](https://debugbundle.com/docs/application-security/)"
  );
});
