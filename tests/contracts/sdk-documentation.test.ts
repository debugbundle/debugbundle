import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { REQUEST_PRESETS_V1 } from "../../packages/shared-types/src/request-security.js";
import {
  SecurityReadSchema,
  FRAMEWORK_PRESETS_V1,
  SECURITY_PRESETS_V1
} from "../../packages/shared-types/src/security-events.js";
import { buildCliReference } from "../../apps/cli/src/local-scaffold.js";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const site = process.env["DEBUGBUNDLE_SITE_ROOT"] ?? join(root, "site");
const surfaces = [
  ["node-js", "Node.js", "node", "debugbundle-js/packages/sdk-node"],
  ["browser", "Browser", "browser", "debugbundle-js/packages/sdk-browser"],
  ["python", "Python", "python", "debugbundle-python"],
  ["php", "PHP", "php", "debugbundle-php"],
  ["rust", "Rust", "rust", "debugbundle-rust"],
  ["java-spring", "Java", "java", "debugbundle-java"],
  ["dotnet", ".NET", "dotnet", "debugbundle-dotnet"],
  ["go", "Go", "go", "debugbundle-go"],
  ["ruby", "Ruby", "ruby", "debugbundle-ruby"],
  ["android", "Android", "android", "debugbundle-android"],
  ["swift", "iOS", "swift", "debugbundle-swift"],
  ["react-native", "React Native", "react-native", "debugbundle-react-native"],
  ["wordpress", "WordPress", "../integrations/wordpress", "debugbundle-wordpress"]
] as const;

function sections(source: string, level: number): Map<string, string> {
  const result = new Map<string, string>();
  let fence = false;
  let current: string | undefined;
  for (const line of source.split("\n")) {
    if (/^\s*```/.test(line)) fence = !fence;
    const heading = fence ? null : new RegExp(`^#{${level}} (.+)$`).exec(line);
    if (heading) {
      current = heading[1]!;
      result.set(current, "");
    } else if (current) result.set(current, `${result.get(current)}${line}\n`);
  }
  return result;
}

function codeBlocks(source: string): string[] {
  return [...source.matchAll(/```[^\n]*\n([\s\S]*?)\n```/g)].map((match) => match[1]!.trim());
}

function assertGuide(source: string, path: string, expectedInit?: string): void {
  const blocks = sections(source, 2);
  const names = [...blocks.keys()];
  const flow = [
    "Installation",
    "Initialize",
    "Integrations",
    "First-event verification",
    "Configuration"
  ];
  for (const [index, name] of flow.entries()) {
    expect(names, `${path}: ${name}`).toContain(name);
    if (index > 0)
      expect(names.indexOf(name), path).toBeGreaterThan(names.indexOf(flow[index - 1]!));
  }
  expect(names[0], `${path}: install before detailed reference`).toBe("Installation");
  if (expectedInit) expect(codeBlocks(blocks.get("Initialize")!)[0], path).toBe(expectedInit);
  expect(blocks.get("First-event verification"), path).toMatch(
    /receipt|received|incident|inspect|acceptance/i
  );
}

function assertInitialization(code: string, label: string): void {
  expect(code, label).not.toMatch(
    /\b(?:flush|Flush|shutdown|shutdown_async|print|println)\s*\(|\bprintln!|Duration::|SetupCheck|SyntheticFailure|First Rust event|accepted_events/
  );
  expect(code, label).not.toMatch(
    /\b(?:capture_exception|captureException|CaptureException|capture_message|captureMessage|CaptureMessage|probe|Probe)\s*\(/
  );
  expect(code, label).not.toMatch(/\b(?:flush|shutdown)(?:_async|Async)?\s*\(/i);
}

const rootReadme = readFileSync(join(root, "README.md"), "utf8");
const sdkReadme = rootReadme.split("## Install an SDK")[1]!.split("## CLI, API, and MCP")[0]!;
const examples = sections(sdkReadme, 3);

describe("SDK documentation contract", () => {
  it("covers every maintained SDK repository", () => {
    const inventory = JSON.parse(readFileSync(join(root, "sdks.json"), "utf8")) as {
      repositories: { path: string }[];
    };
    const documented = [...new Set(surfaces.map((surface) => `sdks/${surface[3].split("/")[0]}`))];
    expect(documented.sort()).toEqual(inventory.repositories.map((repo) => repo.path).sort());
  });

  it("gives every maintained runtime an ordered install and initialization example", () => {
    expect([...examples.keys()]).toEqual(surfaces.map((surface) => surface[1]));
    for (const [, label] of surfaces) {
      const content = examples.get(label)!;
      if (label === "WordPress") {
        expect(content).toContain("Settings");
        expect(content).toContain("project token");
      } else {
        const blocks = codeBlocks(content);
        expect(blocks.length, label).toBe(2);
        assertInitialization(blocks[1]!, label);
        if (label === "Rust") {
          const init = blocks[1]!;
          expect(init).toContain("debugbundle::init(Config {");
          const fields = ["project_token:", "environment:", "service:"];
          for (const [index, field] of fields.entries()) {
            expect(init).toContain(field);
            if (index > 0)
              expect(init.indexOf(field)).toBeGreaterThan(init.indexOf(fields[index - 1]!));
          }
        }
      }
    }
    const rust = sdkReadme.split("\n").find((line) => /^\| Rust\s*\|/.test(line))!;
    expect(rust.split("|")[2]!.trim()).toBe("`debugbundle`");
    expect(sdkReadme).toContain("github.com/debugbundle/debugbundle-go/v3");
  });

  it("makes the shared documentation pattern part of the SDK contract", () => {
    const contract = readFileSync(join(root, "contracts/sdk-interface.md"), "utf8");
    expect(contract).toContain("## 14. SDK Documentation and Examples");
    expect(contract).toContain("First-event verification");
    expect(contract).toContain("Initialization is not a delivery receipt");
  });
});

const withSite = existsSync(join(site, "content/docs")) ? describe : describe.skip;
if (process.env["DEBUGBUNDLE_REQUIRE_SDK_DOCS"] === "1") {
  it("has every checkout required for the complete documentation gate", () => {
    expect(existsSync(join(site, "content/docs")), "site checkout").toBe(true);
    for (const [, label, , repo] of surfaces)
      expect(existsSync(join(root, "sdks", repo, "README.md")), label).toBe(true);
  });
}
withSite("Public site SDK documentation", () => {
  it("connects the public skill guide to the security workflow and the CLI read examples", () => {
    const agent = readFileSync(join(site, "content/docs/agent-workflows/skill-file.mdx"), "utf8");
    const cli = readFileSync(join(site, "content/docs/cli/index.mdx"), "utf8");
    expect(agent).toContain("/docs/application-security");
    expect(agent).toContain("request_coverage");
    expect(agent).toContain("get_project_security");
    expect(agent).toContain("Hosted OpenAI MCP");
    const commands = buildCliReference().match(/debugbundle security [^`\n]+ --json/g) ?? [];
    expect(commands.map((command) => command.split(" ")[2]).sort()).toEqual(
      SecurityReadSchema.options.map((schema) => schema.shape.op.value).sort()
    );
    for (const command of commands) expect(cli).toContain(command);
  });

  it("documents automatic request coverage separately from private SDK actions", () => {
    const guide = readFileSync(join(site, "content/docs/application-security.mdx"), "utf8");
    const alerts = readFileSync(join(site, "content/docs/alerts.mdx"), "utf8");
    expect(alerts).toContain("/docs/application-security");
    expect(alerts).toContain("security_finding");
    const api = readFileSync(join(site, "content/docs/api/alerts.mdx"), "utf8");
    const sdk = readFileSync(join(site, "content/docs/sdks/universal-interface.mdx"), "utf8");
    expect(guide).toContain("/docs/sdks/universal-interface#server-security-decisions");
    expect(sdk).toContain("debugbundle.security.signInFailed");
    expect(sdk).toContain("single-event JSON");
    expect(sdk).toContain("/v1/security/events");
    expect(sdk).toContain("Browser and mobile");
    expect(guide).toContain("Automatic request monitoring");
    expect(guide).toContain(REQUEST_PRESETS_V1["request.rate_limited"].repeat + " reported 429");
    expect(guide).toContain("existing enabled project alert rules");
    expect(guide).toContain("security_finding");
    expect(api).toContain("/v1/security/events");
    expect(api).toContain("framework.decision");
    expect(api).toContain("request_coverage");
  });

  it("keeps the application security guide in sync with the worker's detection thresholds", () => {
    const guide = readFileSync(join(site, "content/docs/application-security.mdx"), "utf8");
    const requests = REQUEST_PRESETS_V1;
    for (const [status, rule] of [
      [401, requests["request.unauthorized"]],
      [403, requests["request.access_denied"]],
      [429, requests["request.rate_limited"]]
    ] as const) {
      expect(guide).toContain(`${rule.repeat} reported ${status}`);
    }
    const probes = requests["request.probe_pattern"];
    expect(guide).toContain(
      `${probes.repeat} qualifying GET 404s across at least ${probes.distinct} categories`
    );
    for (const [action, rule] of Object.entries(FRAMEWORK_PRESETS_V1)) {
      expect(guide).toContain(`\`${action}\` | ${rule.repeat} |`);
    }
    const signIn = SECURITY_PRESETS_V1["auth.sign_in_failed"];
    expect(guide).toContain(`${signIn.repeat} failures for one known account`);
    expect(guide).toContain(
      `${signIn.spread} failures across at least ${signIn.distinct} known accounts`
    );
    expect(guide).toContain(`${SECURITY_PRESETS_V1["admin.action_denied"].repeat} denials`);
    expect(guide).toContain("first confirmed use of a revoked credential");
  });

  it("keeps local setup separate from verification and describes transport exceptions", () => {
    const source = readFileSync(join(site, "content/docs/quickstart.mdx"), "utf8");
    const groups = [...source.matchAll(/<Tabs items=\{\['Node\.js'[^\n]*>([\s\S]*?)<\/Tabs>/g)];
    const local = [...groups[1]![1]!.matchAll(/<Tab>\s*([\s\S]*?)\s*<\/Tab>/g)];
    for (const [index, [, label]] of surfaces.entries()) {
      if (label === "WordPress") continue;
      const panel = local[index]![1]!;
      if (label === "Python" || label === "PHP") {
        expect(panel).toContain("application client sends through HTTP");
        expect(panel).toContain("browser relay");
        expect(codeBlocks(panel)).toHaveLength(1);
      } else {
        const blocks = codeBlocks(panel);
        expect(blocks, label).toHaveLength(2);
        assertInitialization(blocks[1]!, label);
      }
    }
    expect(local[7]![1]).toContain("github.com/debugbundle/debugbundle-go/v3");
  });

  it("uses the same connected examples in installation and quickstart panels", () => {
    for (const page of ["installation", "quickstart"]) {
      const source = readFileSync(join(site, `content/docs/${page}.mdx`), "utf8");
      const sdkTabs = source.match(/<Tabs items=\{\['Node\.js'[^\n]*>([\s\S]*?)<\/Tabs>/)!;
      const panels = [...sdkTabs[1]!.matchAll(/<Tab>\s*([\s\S]*?)\s*<\/Tab>/g)];
      for (const [index, [, label]] of surfaces.entries()) {
        if (label === "WordPress") continue;
        expect(codeBlocks(panels[index]![1]!), `${page}: ${label}`).toEqual(
          codeBlocks(examples.get(label)!)
        );
      }
    }
  });

  it("keeps the SDK capability and language tables in the catalogue order", () => {
    const index = readFileSync(join(site, "content/docs/sdks/index.mdx"), "utf8");
    const heading = index.split("\n").find((line) => line.startsWith("| Capability |"))!;
    expect(
      heading
        .split("|")
        .slice(2, -1)
        .map((cell) => cell.trim())
    ).toEqual(surfaces.map((surface) => surface[1]));
    const naming = readFileSync(join(site, "content/docs/sdks/universal-interface.mdx"), "utf8")
      .split("## Language Naming Conventions")[1]!
      .split("## Configuration Fields")[0]!;
    const labels = naming
      .split("\n")
      .filter((line) => /^\| (?!Language)/.test(line))
      .map((line) => line.split("|")[1]!.trim());
    expect(labels).toEqual(surfaces.map((surface) => surface[1]));
    for (const page of ["index", "universal-interface"]) {
      const content = readFileSync(join(site, `content/docs/sdks/${page}.mdx`), "utf8");
      const status = content.split("\n").find((line) => line.startsWith("| Status |"))!;
      expect(
        status
          .split("|")
          .slice(2, -1)
          .map((cell) => cell.trim())
      ).toEqual(surfaces.map(() => "Released"));
    }
  });

  it("keeps homepage initialization identical to the public repository examples", () => {
    const source = readFileSync(join(site, "src/components/quick-install-guide.tsx"), "utf8");
    const tree = ts.createSourceFile(
      "guide.tsx",
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX
    );
    const guides: Record<string, string>[] = [];
    function visit(node: ts.Node): void {
      if (ts.isVariableDeclaration(node) && node.name.getText(tree) === "sdkGuideDefinitions") {
        expect(node.initializer && ts.isArrayLiteralExpression(node.initializer)).toBe(true);
        for (const entry of (node.initializer as ts.ArrayLiteralExpression).elements) {
          const guide: Record<string, string> = {};
          for (const property of (entry as ts.ObjectLiteralExpression).properties) {
            if (!ts.isPropertyAssignment(property)) continue;
            const value = property.initializer;
            const name = property.name.getText(tree);
            if (ts.isStringLiteral(value)) guide[name] = value.text;
            else if (name === "icon" && ts.isIdentifier(value)) guide[name] = value.text;
            else if (
              ts.isCallExpression(value) &&
              ts.isPropertyAccessExpression(value.expression) &&
              ts.isArrayLiteralExpression(value.expression.expression)
            ) {
              guide[name] = value.expression.expression.elements
                .map((item) => (item as ts.StringLiteral).text)
                .join("\n");
            }
          }
          guides.push(guide);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
    expect(guides.map((guide) => guide["value"])).toEqual(surfaces.map((surface) => surface[0]));
    for (const [id, label, page] of surfaces) {
      const guide = guides.find((entry) => entry["value"] === id)!;
      const docs = readFileSync(join(site, "content/docs/sdks", `${page}.mdx`), "utf8");
      expect(docs.match(/^icon: (.+)$/m)?.[1], `${label}: same icon in homepage and docs`).toBe(
        guide["icon"]
      );
      if (id === "wordpress") continue;
      const [install, init] = codeBlocks(examples.get(label)!);
      expect(guide["installCode"], label).toBe(install);
      expect(guide["setupCode"], label).toBe(init);
      assertInitialization(guide["setupCode"]!, label);
    }
  });

  it.each(surfaces)(
    "orders the %s guide around the application setup flow",
    (_id, label, guide) => {
      const path = join(site, "content/docs/sdks", `${guide}.mdx`);
      assertGuide(
        readFileSync(path, "utf8"),
        path,
        label === "WordPress" ? undefined : codeBlocks(examples.get(label)!)[1]
      );
    }
  );
});

const withSdks = surfaces.every((surface) =>
  existsSync(join(root, "sdks", surface[3], "README.md"))
)
  ? describe
  : describe.skip;
withSdks("SDK repository and package READMEs", () => {
  it("points server SDK readers to the same security guide without temporary release labels", () => {
    for (const [, label, , repo] of surfaces) {
      if (["Browser", "Android", "iOS", "React Native"].includes(label)) continue;
      const readme = readFileSync(join(root, "sdks", repo, "README.md"), "utf8");
      expect(readme, label).toMatch(/^## Server security decisions$/m);
      expect(readme, label).toContain("https://debugbundle.com/docs/application-security/");
    }
  });

  it.each(surfaces)(
    "matches the advertised %s release to its package manifest",
    (_id, label, page, repo) => {
      const directory = join(root, "sdks", repo);
      const files: Record<string, [string, RegExp]> = {
        Python: ["pyproject.toml", /^version = "([^"]+)"/m],
        PHP: ["src/DebugBundleSdk.php", /SDK_VERSION = '([^']+)'/],
        Rust: ["Cargo.toml", /^version = "([^"]+)"/m],
        Java: ["pom.xml", /<version>([^<]+)<\/version>/],
        ".NET": ["Directory.Build.props", /<VersionPrefix>([^<]+)<\/VersionPrefix>/],
        Go: ["config.go", /^\s*Version\s*=\s*"([^"]+)"/m],
        Ruby: ["lib/debugbundle/version.rb", /VERSION = ['"]([^'"]+)['"]/],
        Android: ["gradle.properties", /^VERSION_NAME=(.+)$/m],
        iOS: ["DebugBundle.podspec", /s\.version\s*=\s*"([^"]+)"/]
      };
      const source = files[label];
      const version = source
        ? readFileSync(join(directory, source[0]), "utf8").match(source[1])?.[1]
        : (JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as { version: string })
            .version;
      expect(version, `${label} package version`).toMatch(/^\d+\.\d+\.\d+$/);
      const guide = readFileSync(
        join(
          site,
          "content/docs",
          label === "WordPress" ? "integrations/wordpress.mdx" : `sdks/${page}.mdx`
        ),
        "utf8"
      );
      if (label === "Rust")
        expect(guide).toContain(`https://crates.io/crates/debugbundle/${version}`);
      else expect(guide, `${label} current release`).toContain(`Current release: **${version}**`);
    }
  );

  it.each(surfaces)(
    "keeps %s installation and initialization first",
    (_id, label, _guide, repo) => {
      const path = join(root, "sdks", repo, "README.md");
      assertGuide(
        readFileSync(path, "utf8"),
        path,
        label === "WordPress" ? undefined : codeBlocks(examples.get(label)!)[1]
      );
    }
  );

  it("keeps the JavaScript family README in the same flow", () => {
    const path = join(root, "sdks/debugbundle-js/README.md");
    assertGuide(readFileSync(path, "utf8"), path);
  });
});
