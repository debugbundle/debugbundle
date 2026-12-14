import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();

function gitTrackedFiles(...paths: string[]): string[] {
  const output = execFileSync("git", ["ls-files", ...paths], {
    cwd: repoRoot,
    encoding: "utf8"
  });
  return output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && existsSync(join(repoRoot, line)));
}

describe("open-core spec and documentation hygiene", () => {
  it("keeps public spec/ restricted to evergreen open-core specifications", () => {
    const trackedSpecs = gitTrackedFiles("spec/");
    expect(trackedSpecs.length).toBeGreaterThan(0);

    const forbiddenNamePattern =
      /(202\d|release|audit|review|qualification|verification|followup|remediation|proposal|implementation-plan|handoff|next-thread|retry|readiness)/i;

    const offenders = trackedSpecs.filter((filePath) =>
      forbiddenNamePattern.test(basename(filePath))
    );
    expect(offenders).toEqual([]);
  });

  it("never tracks local scratch trackers STATUS.md or TODO.md", () => {
    expect(gitTrackedFiles("STATUS.md", "TODO.md")).toEqual([]);
  });

  it("keeps context-compression files concise instead of prepend-only release diaries", () => {
    for (const filePath of ["SYSTEM_OVERVIEW.md", "ARCHITECTURE_MAP.md"]) {
      const lines = readFileSync(join(repoRoot, filePath), "utf8").split("\n").length;
      expect(lines, `${filePath} exceeded 400 lines`).toBeLessThanOrEqual(400);
    }
  });

  it("keeps private consumer names and local scratch paths out of public docs", () => {
    const publicDocs = [
      ...gitTrackedFiles("spec/", "contracts/", "rules/", "evals/"),
      "AGENTS.md",
      "SYSTEM_OVERVIEW.md",
      "ARCHITECTURE_MAP.md"
    ].filter((filePath) => filePath.endsWith(".md"));

    const forbiddenEverywhere =
      /\b(SayCheese|Afipal|Healthbrain|TaskTime|LOADVOID|SiftReach)\b|spec\/local\//;
    const forbiddenTmpPaths = /\.tmp\//;

    const offenders: string[] = [];
    for (const filePath of publicDocs) {
      const content = readFileSync(join(repoRoot, filePath), "utf8");
      if (forbiddenEverywhere.test(content)) {
        offenders.push(filePath);
        continue;
      }
      if (
        (filePath.startsWith("spec/") ||
          filePath.startsWith("contracts/") ||
          filePath === "SYSTEM_OVERVIEW.md" ||
          filePath === "ARCHITECTURE_MAP.md") &&
        forbiddenTmpPaths.test(content)
      ) {
        offenders.push(filePath);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("has no broken relative markdown links to spec/ files in spec/, contracts/, or rules/", () => {
    const trackedDocs = gitTrackedFiles("spec/", "contracts/", "rules/").filter((filePath) =>
      filePath.endsWith(".md")
    );
    const trackedSet = new Set(gitTrackedFiles());
    const linkPattern = /\[[^\]]+\]\(((?:\.\.\/)?spec\/[^)#\s]+)(?:#[^)\s]*)?\)/g;

    const broken: string[] = [];
    for (const filePath of trackedDocs) {
      const content = readFileSync(join(repoRoot, filePath), "utf8");
      for (const match of content.matchAll(linkPattern)) {
        const target = match[1]?.replace(/^\.\.\//, "") ?? "";
        if (!trackedSet.has(target) && !existsSync(join(repoRoot, target))) {
          broken.push(`${filePath} -> ${target}`);
        }
      }
    }
    expect(broken).toEqual([]);
  });
});
