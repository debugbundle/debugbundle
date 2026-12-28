import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();
const templateRoot = join(repoRoot, "apps/openclaw-template");

describe("OpenClaw template package (@debugbundle/incident-responder)", () => {
  it("keeps template metadata, version pins, and referenced assets aligned with MCP and OpenClaw plugin", () => {
    const mcpPackage = JSON.parse(
      readFileSync(join(repoRoot, "apps/mcp/package.json"), "utf8")
    ) as { version: string };
    const pluginPackage = JSON.parse(
      readFileSync(join(repoRoot, "apps/openclaw-plugin/package.json"), "utf8")
    ) as { name: string; version: string };
    const templatePackage = JSON.parse(
      readFileSync(join(templateRoot, "package.json"), "utf8")
    ) as { name: string; version: string; openclaw?: { template?: string } };

    expect(templatePackage.name).toBe("@debugbundle/incident-responder");
    expect(templatePackage.version).toBe(mcpPackage.version);
    expect(templatePackage.version).toBe(pluginPackage.version);
    expect(templatePackage.openclaw?.template).toBe("CLAW.md");

    const clawMd = readFileSync(join(templateRoot, "CLAW.md"), "utf8");
    expect(clawMd).toContain("schemaVersion: 1");
    expect(clawMd).toContain("id: debugbundle-incident-responder");
    expect(clawMd).toContain(`ref: debugbundle\n    version: ${mcpPackage.version}`);
    expect(clawMd).toContain(`ref: "${pluginPackage.name}"\n    version: ${pluginPackage.version}`);
    expect(clawMd).not.toMatch(/dbundle_(mem|proj)_[a-zA-Z0-9_-]{8,}/u);

    for (const relPath of [
      "CLAW.md",
      "BOOTSTRAP.md",
      "LICENSE",
      "assets/icon.png",
      "workspace/AGENTS.md",
      "workspace/avatars/debugbundle.svg"
    ]) {
      expect(existsSync(join(templateRoot, relPath)), `missing ${relPath}`).toBe(true);
    }

    const agentsMd = readFileSync(join(templateRoot, "workspace/AGENTS.md"), "utf8");
    const bootstrapMd = readFileSync(join(templateRoot, "BOOTSTRAP.md"), "utf8");
    expect(agentsMd).toContain("read-only by default");
    expect(bootstrapMd).toContain("never ask them to paste access tokens");
  });
});
