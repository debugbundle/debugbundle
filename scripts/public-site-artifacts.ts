import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { z } from "zod";
import { readRustRelease } from "./check-rust-release.mjs";
import { toInputJsonSchema } from "../packages/shared-types/src/json-schema.js";

import { buildPublicOpenApiSpec } from "../apps/api/src/openapi.js";
import { ProfileSchema } from "../apps/cli/src/profile-validation.js";
import { pluginConnectionGuidance } from "../apps/cli/src/agent-interface-guidance.js";
import { CLI_USAGE_LINES } from "../apps/cli/src/usage.js";
import { MCP_TOOL_CATALOG } from "../apps/mcp/src/tool-catalog.js";
import { BundleV1Schema } from "../packages/shared-types/src/index.js";
import {
  getBillingCatalogPrice,
  type PaidTierName
} from "../packages/shared-types/src/billing-catalog.js";
import { TIER_CAPABILITIES } from "../packages/shared-types/src/tier-capabilities.js";
import {
  WebhookEventPayloadSchema,
  WebhookEventTypeSchema
} from "../packages/webhook-client/src/index.js";

type MachineReadableArtifact = {
  routePath: string;
  contentType: "application/json" | "text/plain";
  content: string;
};

type JsonSchemaDocument = Record<string, unknown>;

type OpenApiOperation = {
  operationId?: string;
  summary?: string;
  tags?: string[];
  security?: Array<Record<string, []>>;
};

type OpenApiDocument = {
  paths?: Record<string, Record<string, OpenApiOperation>>;
};

type SchemaReferenceLink = {
  title: string;
  href: string;
  description: string;
};

type ApiReferenceEntry = {
  method: string;
  path: string;
  operationId: string;
  summary: string;
  tags: string[];
  auth: string[];
};

type CliReferenceEntry = {
  commandPath: string;
  usage: string;
  group: string;
};

type McpToolReferenceEntry = {
  name: string;
  description: string;
  requiredArguments: string[];
  optionalArguments: string[];
};

type McpToolReferenceGroup = {
  group: string;
  label: string;
  tools: McpToolReferenceEntry[];
};

type ErrorCodeReference = {
  codes: Array<{ code: string; statusCodes: string[] }>;
  categories: string[];
};

type ReferenceData = {
  release: {
    coreVersion: string;
  };
  apiEntries: ApiReferenceEntry[];
  cliEntries: CliReferenceEntry[];
  mcpGroups: McpToolReferenceGroup[];
  webhookReference: {
    eventTypes: string[];
    schemaPath: string;
    overviewPath: string;
  };
  schemaLinks: SchemaReferenceLink[];
  errorReference: ErrorCodeReference;
};

const workspaceRoot = fileURLToPath(new URL("..", import.meta.url));
const publicDirectory = join(workspaceRoot, "site", "public");
const currentScriptPath = fileURLToPath(import.meta.url);

const publicSiteConfig = {
  domain: "https://debugbundle.com",
  appUrl: "https://app.debugbundle.com",
  docsHome: "/docs/"
} as const;

const securityLabelMap: Record<string, string> = {
  browserSession: "Browser session",
  memberBearerToken: "Member bearer token",
  projectBearerToken: "Project bearer token"
};

const mcpGroupLabels: Record<string, string> = {
  alerts: "Alerts",
  analyze: "Analyze",
  health_checks: "Health Checks",
  projects: "Projects",
  retrieval: "Retrieval",
  services: "Services",
  setup: "Setup",
  tokens: "Tokens",
  webhooks: "Webhooks",
  weekly_reports: "Weekly reports"
};

function ensureTrailingNewline(content: string): string {
  return content.endsWith("\n") ? content : `${content}\n`;
}

function withPublicSchemaMetadata(input: {
  routePath: string;
  title: string;
  document: JsonSchemaDocument;
}): JsonSchemaDocument {
  return {
    ...input.document,
    $schema: "https://json-schema.org/draft/2020-12/schema#",
    $id: `https://debugbundle.com${input.routePath}`,
    title: input.title
  };
}

function toEmbeddedJsonSchema(schema: unknown): JsonSchemaDocument {
  return toInputJsonSchema(schema as z.ZodType) as JsonSchemaDocument;
}

function toPublicJsonSchema(input: {
  routePath: string;
  title: string;
  schema: unknown;
}): JsonSchemaDocument {
  return withPublicSchemaMetadata({
    routePath: input.routePath,
    title: input.title,
    document: toEmbeddedJsonSchema(input.schema)
  });
}

function toSchemaDefinitionName(toolName: string): string {
  return `${toolName.replace(/[^a-zA-Z0-9]+/g, "_")}Arguments`;
}

function buildMcpToolInvocationSchema(): JsonSchemaDocument {
  const definitions = Object.fromEntries(
    MCP_TOOL_CATALOG.map((tool) => [
      toSchemaDefinitionName(tool.name),
      toEmbeddedJsonSchema(tool.inputSchema)
    ])
  );

  return withPublicSchemaMetadata({
    routePath: "/schemas/mcp-tools.json",
    title: "DebugBundle MCP Tool Invocation Schema",
    document: {
      description:
        "Source-backed invocation schema for the MCP tools currently implemented in DebugBundle.",
      type: "object",
      oneOf: MCP_TOOL_CATALOG.map((tool) => ({
        type: "object",
        additionalProperties: false,
        required: ["name", "arguments"],
        properties: {
          name: {
            type: "string",
            const: tool.name,
            description: tool.description
          },
          arguments: {
            $ref: `#/$defs/${toSchemaDefinitionName(tool.name)}`
          }
        }
      })),
      $defs: definitions
    }
  });
}

function toAbsoluteUrl(path: string): string {
  return new URL(path, publicSiteConfig.domain).toString();
}

function toMarkdownLink(label: string, href: string): string {
  return `[${label}](${href})`;
}

function buildLlmsTxt(rustVersion: string): string {
  return ensureTrailingNewline(
    [
      "# DebugBundle",
      "",
      "DebugBundle is an open-source, European (Malta-operated, AWS Frankfurt EU-hosted) error tracking and production debugging platform. It provides runtime error reporting, crash reporting, incident response, endpoint health checks, and product analytics for humans and AI coding agents. It turns runtime failures and customer-facing product signals into deterministic debug bundles; it is not a generic infrastructure-monitoring platform.",
      "",
      `- ${toMarkdownLink("Primary documentation", toAbsoluteUrl(publicSiteConfig.docsHome))}`,
      `- ${toMarkdownLink("DebugBundle app", publicSiteConfig.appUrl)}`,
      "",
      "## Start here",
      `- ${toMarkdownLink("What is DebugBundle", toAbsoluteUrl("/docs/what-is-debugbundle/"))}`,
      `- ${toMarkdownLink("Quickstart", toAbsoluteUrl("/docs/quickstart/"))}`,
      `- ${toMarkdownLink("Installation", toAbsoluteUrl("/docs/installation/"))}`,
      `- ${toMarkdownLink("How it works", toAbsoluteUrl("/docs/how-it-works/"))}`,
      `- ${toMarkdownLink("Core concepts", toAbsoluteUrl("/docs/core-concepts/"))}`,
      "",
      "## Setup paths",
      `- ${toMarkdownLink("Local-only mode", toAbsoluteUrl("/docs/project-setup/local-only/"))}`,
      `- ${toMarkdownLink("Connect to Cloud", toAbsoluteUrl("/docs/project-setup/connect-to-cloud/"))}`,
      `- ${toMarkdownLink("Project setup", toAbsoluteUrl("/docs/project-setup/"))}`,
      `- ${toMarkdownLink("Projects and services", toAbsoluteUrl("/docs/project-setup/projects-and-services/"))}`,
      `- ${toMarkdownLink("Profile configuration", toAbsoluteUrl("/docs/project-setup/profile/"))}`,
      `- ${toMarkdownLink("Self-hosting with Docker Compose", toAbsoluteUrl("/docs/self-hosting/"))}`,
      `- ${toMarkdownLink("Migrating from Sentry", toAbsoluteUrl("/docs/migrations/from-sentry/"))}`,
      "",
      "## Capture and integration docs",
      `- ${toMarkdownLink("SDK overview", toAbsoluteUrl("/docs/sdks/"))}`,
      `- ${toMarkdownLink("Node.js SDK", toAbsoluteUrl("/docs/sdks/node/"))}`,
      `- ${toMarkdownLink("Browser SDK", toAbsoluteUrl("/docs/sdks/browser/"))}`,
      `- ${toMarkdownLink("Browser relay", toAbsoluteUrl("/docs/sdks/browser-relay/"))}`,
      `- ${toMarkdownLink("Python SDK", toAbsoluteUrl("/docs/sdks/python/"))}`,
      `- ${toMarkdownLink("PHP SDK", toAbsoluteUrl("/docs/sdks/php/"))}`,
      `- ${toMarkdownLink("Rust SDK", toAbsoluteUrl("/docs/sdks/rust/"))} — released ${rustVersion} on crates.io.`,
      `- ${toMarkdownLink("Java SDK", toAbsoluteUrl("/docs/sdks/java/"))}`,
      `- ${toMarkdownLink(".NET SDK", toAbsoluteUrl("/docs/sdks/dotnet/"))}`,
      `- ${toMarkdownLink("Go SDK", toAbsoluteUrl("/docs/sdks/go/"))}`,
      `- ${toMarkdownLink("Ruby SDK", toAbsoluteUrl("/docs/sdks/ruby/"))}`,
      `- ${toMarkdownLink("Android SDK", toAbsoluteUrl("/docs/sdks/android/"))}`,
      `- ${toMarkdownLink("iOS SDK", toAbsoluteUrl("/docs/sdks/swift/"))}`,
      `- ${toMarkdownLink("React Native SDK", toAbsoluteUrl("/docs/sdks/react-native/"))}`,
      `- ${toMarkdownLink("Universal SDK interface", toAbsoluteUrl("/docs/sdks/universal-interface/"))}`,
      `- ${toMarkdownLink("WordPress integration", toAbsoluteUrl("/docs/integrations/wordpress/"))}`,
      `- ${toMarkdownLink("Log ingestion", toAbsoluteUrl("/docs/cli/log-ingestion/"))}`,
      "",
      "## Interfaces",
      `- ${toMarkdownLink("CLI overview", toAbsoluteUrl("/docs/cli/"))}`,
      `- ${toMarkdownLink("CLI local workflow", toAbsoluteUrl("/docs/cli/local-workflow/"))}`,
      `- ${toMarkdownLink("CLI cloud workflow", toAbsoluteUrl("/docs/cli/cloud-workflow/"))}`,
      `- ${toMarkdownLink("API overview", toAbsoluteUrl("/docs/api/"))}`,
      `- ${toMarkdownLink("MCP overview", toAbsoluteUrl("/docs/mcp/"))}`,
      `- ${toMarkdownLink("DebugBundle for ChatGPT", toAbsoluteUrl("/docs/mcp/openai-plugin/"))}`,
      `- ${toMarkdownLink("MCP tools", toAbsoluteUrl("/docs/mcp/tools/"))}`,
      `- ${toMarkdownLink("AnalyticsBundle", toAbsoluteUrl("/docs/analytics/"))}`,
      `- ${toMarkdownLink("AnalyticsBundle privacy", toAbsoluteUrl("/docs/analytics/privacy/"))}`,
      `- ${toMarkdownLink("Self-hosted AnalyticsBundle", toAbsoluteUrl("/docs/analytics/self-hosting/"))}`,
      `- ${toMarkdownLink("AnalyticsBundle CLI", toAbsoluteUrl("/docs/cli/analytics/"))}`,
      `- ${toMarkdownLink("AnalyticsBundle API", toAbsoluteUrl("/docs/api/analytics/"))}`,
      "",
      "## Bundles, automation, and operations",
      `- ${toMarkdownLink("Bundles", toAbsoluteUrl("/docs/bundles/"))}`,
      `- ${toMarkdownLink("Improvement bundles", toAbsoluteUrl("/docs/bundles/improvement-bundles/"))}`,
      `- ${toMarkdownLink("Incidents", toAbsoluteUrl("/docs/incidents/"))}`,
      `- ${toMarkdownLink("Reproduction artifacts", toAbsoluteUrl("/docs/incidents/reproduction/"))}`,
      `- ${toMarkdownLink("Availability checks", toAbsoluteUrl("/docs/availability-checks/"))}`,
      `- ${toMarkdownLink("Probes", toAbsoluteUrl("/docs/probes/"))}`,
      `- ${toMarkdownLink("Webhooks", toAbsoluteUrl("/docs/webhooks/"))}`,
      `- ${toMarkdownLink("Webhook events", toAbsoluteUrl("/docs/webhooks/events/"))}`,
      `- ${toMarkdownLink("Alerts", toAbsoluteUrl("/docs/alerts/"))}`,
      `- ${toMarkdownLink("Application Security", toAbsoluteUrl("/docs/application-security/"))} — Check request coverage before interpreting bursts. Private findings require a verified project owner or administrator.`,
      `- ${toMarkdownLink("GitHub automation", toAbsoluteUrl("/docs/agent-workflows/automation-recipes/"))}`,
      `- ${toMarkdownLink("Agent workflows", toAbsoluteUrl("/docs/agent-workflows/"))}`,
      `- ${toMarkdownLink("Agent skill file", toAbsoluteUrl("/docs/agent-workflows/skill-file/"))}`,
      "",
      "## Trust, privacy, and pricing",
      `- ${toMarkdownLink("Security, EU hosting, GDPR, and subprocessors", toAbsoluteUrl("/security/"))}`,
      `- ${toMarkdownLink("European Sentry alternative and EU-hosted error tracking", toAbsoluteUrl("/european-sentry-alternative/"))}`,
      `- ${toMarkdownLink("Sentry alternative comparison", toAbsoluteUrl("/sentry-alternative/"))}`,
      `- ${toMarkdownLink("Privacy policy", toAbsoluteUrl("/privacy/"))}`,
      `- ${toMarkdownLink("Security architecture and retention", toAbsoluteUrl("/docs/security/"))}`,
      `- ${toMarkdownLink("Redaction guide", toAbsoluteUrl("/docs/security/redaction/"))}`,
      `- ${toMarkdownLink("Pricing and plan comparison", toAbsoluteUrl("/pricing/"))}`,
      "",
      "## Generated reference",
      `- ${toMarkdownLink("Reference index", toAbsoluteUrl("/docs/v1/reference/"))}`,
      `- ${toMarkdownLink("API endpoints", toAbsoluteUrl("/docs/v1/reference/api-endpoints/"))}`,
      `- ${toMarkdownLink("CLI commands", toAbsoluteUrl("/docs/v1/reference/cli-commands/"))}`,
      `- ${toMarkdownLink("MCP tools reference", toAbsoluteUrl("/docs/v1/reference/mcp-tools/"))}`,
      `- ${toMarkdownLink("Webhook events reference", toAbsoluteUrl("/docs/v1/reference/webhook-events/"))}`,
      `- ${toMarkdownLink("Bundle schema reference", toAbsoluteUrl("/docs/v1/reference/bundle-schema/"))}`,
      `- ${toMarkdownLink("Profile schema reference", toAbsoluteUrl("/docs/v1/reference/profile-schema/"))}`,
      `- ${toMarkdownLink("Error codes", toAbsoluteUrl("/docs/v1/reference/error-codes/"))}`,
      "",
      "## Machine-readable artifacts",
      `- ${toMarkdownLink("OpenAPI", toAbsoluteUrl("/openapi.json"))}`,
      `- ${toMarkdownLink("Bundle schema", toAbsoluteUrl("/schemas/bundle.json"))}`,
      `- ${toMarkdownLink("Profile schema", toAbsoluteUrl("/schemas/profile.json"))}`,
      `- ${toMarkdownLink("Webhook events schema", toAbsoluteUrl("/schemas/webhook-events.json"))}`,
      `- ${toMarkdownLink("MCP tools schema", toAbsoluteUrl("/schemas/mcp-tools.json"))}`,
      "",
      "## Examples",
      `- ${toMarkdownLink("Failure bundle example", toAbsoluteUrl("/examples/bundle.failure.json"))}`,
      `- ${toMarkdownLink("Improvement bundle example", toAbsoluteUrl("/examples/bundle.improvement.json"))}`,
      "",
      "## Agent guidance",
      `- Prefer the CLI when available; use MCP when selected by the user or the CLI is unavailable. ${pluginConnectionGuidance}`,
      "- Prefer one project per system, with services across repositories. Reuse existing connections/projects; separate projects when access or privacy policies require it. Merge existing projects only with approval.",
      "- Use the API and generated reference pages for custom automation.",
      "- Use the browser relay path when adding browser capture to projects with a backend."
    ].join("\n")
  );
}

async function readExampleBundle(fileName: string): Promise<string> {
  return readFile(join(workspaceRoot, "examples", fileName), "utf8");
}

function toTitleCase(value: string): string {
  return value
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

function sortMethods(left: string, right: string): number {
  const order = ["get", "post", "patch", "delete"];
  return order.indexOf(left) - order.indexOf(right);
}

function getCommandPathFromUsage(usage: string): string {
  const tokens = usage.replace(/^debugbundle\s+/, "").split(/\s+/);
  const commandTokens: string[] = [];

  for (const token of tokens) {
    if (token.startsWith("<") || token.startsWith("[") || token.startsWith("--")) {
      break;
    }
    commandTokens.push(token);
  }

  return commandTokens.join(" ");
}

function buildApiReferenceEntries(): ApiReferenceEntry[] {
  const document = buildPublicOpenApiSpec() as OpenApiDocument;
  const entries: ApiReferenceEntry[] = [];

  for (const [path, methods] of Object.entries(document.paths ?? {}).sort(([left], [right]) =>
    left.localeCompare(right)
  )) {
    for (const [method, operation] of Object.entries(methods).sort(([left], [right]) =>
      sortMethods(left, right)
    )) {
      const auth = Array.from(
        new Set(
          (operation.security ?? [])
            .flatMap((requirement) => Object.keys(requirement))
            .map((key) => securityLabelMap[key] ?? toTitleCase(key))
        )
      );

      entries.push({
        method: method.toUpperCase(),
        path,
        operationId: operation.operationId ?? `${method}:${path}`,
        summary: operation.summary ?? operation.operationId ?? "Undocumented operation",
        tags: operation.tags ?? [],
        auth: auth.length > 0 ? auth : ["Public"]
      });
    }
  }

  return entries;
}

function buildCliReferenceEntries(): CliReferenceEntry[] {
  return CLI_USAGE_LINES.filter((line) => line.startsWith("  debugbundle ")).map((line) => {
    const usage = line.trim();
    const commandPath = getCommandPathFromUsage(usage);

    return {
      commandPath,
      usage,
      group: commandPath.split(" ")[0] ?? "general"
    };
  });
}

function buildMcpToolReferenceGroups(): McpToolReferenceGroup[] {
  const groups = new Map<string, McpToolReferenceEntry[]>();

  for (const tool of MCP_TOOL_CATALOG) {
    if (!(tool.inputSchema instanceof z.ZodObject)) {
      continue;
    }

    const shape: Record<string, z.ZodTypeAny> = tool.inputSchema.shape;
    const argumentNames = Object.keys(shape).sort();
    const requiredArguments = argumentNames.filter((key) => !shape[key]?.isOptional());
    const currentTools = groups.get(tool.group) ?? [];

    currentTools.push({
      name: tool.name,
      description: tool.description,
      requiredArguments,
      optionalArguments: argumentNames.filter((key) => !requiredArguments.includes(key))
    });
    groups.set(tool.group, currentTools);
  }

  return Array.from(groups.entries()).map(([group, tools]) => ({
    group,
    label: mcpGroupLabels[group] ?? toTitleCase(group),
    tools: tools.sort((left, right) => left.name.localeCompare(right.name))
  }));
}

function buildWebhookReference(): ReferenceData["webhookReference"] {
  return {
    eventTypes: [...WebhookEventTypeSchema.options],
    schemaPath: "/schemas/webhook-events.json",
    overviewPath: "/docs/v1/webhooks/"
  };
}

function buildSchemaReferenceLinks(): SchemaReferenceLink[] {
  return [
    {
      title: "Bundle schema",
      href: "/schemas/bundle.json",
      description: "The published JSON Schema for bundle artifacts."
    },
    {
      title: "Profile schema",
      href: "/schemas/profile.json",
      description: "The published JSON Schema for repository profile files."
    },
    {
      title: "Failure bundle example",
      href: "/examples/bundle.failure.json",
      description: "A schema-valid failure bundle example artifact."
    },
    {
      title: "Improvement bundle example",
      href: "/examples/bundle.improvement.json",
      description: "A schema-valid improvement bundle example artifact."
    }
  ];
}

async function buildErrorCodeReference(): Promise<ErrorCodeReference> {
  const contract = await readFile(join(workspaceRoot, "contracts", "public-interfaces.md"), "utf8");
  const codes = new Map<string, Set<string>>();
  const errorCodePattern = /`(\d{3}) \{ "error": "([^"]+)" \}`/g;
  let match = errorCodePattern.exec(contract);

  while (match !== null) {
    const statusCode = match[1];
    const code = match[2];
    if (statusCode !== undefined && code !== undefined) {
      const statusCodes = codes.get(code) ?? new Set<string>();
      statusCodes.add(statusCode);
      codes.set(code, statusCodes);
    }
    match = errorCodePattern.exec(contract);
  }

  const categoriesMatch = contract.match(/Structured error categories:\s*`([^`]+)`/);

  return {
    codes: Array.from(codes.entries())
      .map(([code, statusCodes]) => ({ code, statusCodes: Array.from(statusCodes).sort() }))
      .sort((left, right) => left.code.localeCompare(right.code)),
    categories: categoriesMatch?.[1]
      ? categoriesMatch[1].split(",").map((value) => value.trim())
      : []
  };
}

export async function buildMachineReadableArtifacts(): Promise<MachineReadableArtifact[]> {
  const [failureBundle, improvementBundle, license, sdkManifest] = await Promise.all([
    readExampleBundle("bundle.failure.json"),
    readExampleBundle("bundle.improvement.json"),
    readFile(join(workspaceRoot, "LICENSE"), "utf8"),
    readFile(join(workspaceRoot, "sdks.json"), "utf8")
  ]);

  return [
    {
      routePath: "/pricing-catalog.json",
      contentType: "application/json",
      content: ensureTrailingNewline(JSON.stringify(buildPublicPricingCatalog(), null, 2))
    },
    {
      routePath: "/licenses/apache-2.0.txt",
      contentType: "text/plain",
      content: license
    },
    {
      routePath: "/llms.txt",
      contentType: "text/plain",
      content: buildLlmsTxt(readRustRelease(JSON.parse(sdkManifest)).version)
    },
    {
      routePath: "/openapi.json",
      contentType: "application/json",
      content: ensureTrailingNewline(JSON.stringify(buildPublicOpenApiSpec(), null, 2))
    },
    {
      routePath: "/schemas/bundle.json",
      contentType: "application/json",
      content: ensureTrailingNewline(
        JSON.stringify(
          toPublicJsonSchema({
            routePath: "/schemas/bundle.json",
            title: "DebugBundle Bundle v1 Schema",
            schema: BundleV1Schema
          }),
          null,
          2
        )
      )
    },
    {
      routePath: "/schemas/profile.json",
      contentType: "application/json",
      content: ensureTrailingNewline(
        JSON.stringify(
          toPublicJsonSchema({
            routePath: "/schemas/profile.json",
            title: "DebugBundle Repository Profile Schema",
            schema: ProfileSchema
          }),
          null,
          2
        )
      )
    },
    {
      routePath: "/schemas/webhook-events.json",
      contentType: "application/json",
      content: ensureTrailingNewline(
        JSON.stringify(
          toPublicJsonSchema({
            routePath: "/schemas/webhook-events.json",
            title: "DebugBundle Webhook Event Payload Schema",
            schema: WebhookEventPayloadSchema
          }),
          null,
          2
        )
      )
    },
    {
      routePath: "/schemas/mcp-tools.json",
      contentType: "application/json",
      content: ensureTrailingNewline(JSON.stringify(buildMcpToolInvocationSchema(), null, 2))
    },
    {
      routePath: "/examples/bundle.failure.json",
      contentType: "application/json",
      content: ensureTrailingNewline(failureBundle)
    },
    {
      routePath: "/examples/bundle.improvement.json",
      contentType: "application/json",
      content: ensureTrailingNewline(improvementBundle)
    }
  ];
}

/** Vendored by the standalone site so pricing and comparison limits share domain values. */
export function buildPublicPricingCatalog(): Record<string, unknown> {
  const prices = (tier: PaidTierName, kind: "plan" | "extra_capacity"): Record<string, string> => {
    const dollars = (interval: "month" | "year"): string => {
      const minor = getBillingCatalogPrice(tier, interval, kind).amount_minor;
      return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
    };
    return { monthlyUsd: dollars("month"), yearlyUsd: dollars("year") };
  };
  return {
    pricing: {
      currency: "USD",
      plans: {
        free: { monthlyUsd: "0" },
        solo: prices("solo", "plan"),
        team: prices("team", "plan"),
        business: prices("business", "plan")
      },
      extraCapacity: {
        solo: prices("solo", "extra_capacity"),
        team: prices("team", "extra_capacity"),
        business: prices("business", "extra_capacity")
      }
    },
    capabilities: TIER_CAPABILITIES
  };
}

export async function writeMachineReadableArtifacts(
  outputDirectory: string = publicDirectory
): Promise<void> {
  const artifacts = await buildMachineReadableArtifacts();

  for (const artifact of artifacts) {
    const outputPath = join(outputDirectory, artifact.routePath.replace(/^\//, ""));
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, artifact.content, "utf8");
  }
}

async function readWorkspacePackageVersion(): Promise<string> {
  const raw = await readFile(join(workspaceRoot, "package.json"), "utf8");
  const parsed = z.object({ version: z.string().min(1) }).parse(JSON.parse(raw));
  return parsed.version;
}

export async function buildReferenceData(): Promise<ReferenceData> {
  return {
    release: {
      coreVersion: await readWorkspacePackageVersion()
    },
    apiEntries: buildApiReferenceEntries(),
    cliEntries: buildCliReferenceEntries(),
    mcpGroups: buildMcpToolReferenceGroups(),
    webhookReference: buildWebhookReference(),
    schemaLinks: buildSchemaReferenceLinks(),
    errorReference: await buildErrorCodeReference()
  };
}

export async function writeReferenceData(
  outputPath: string = join(publicDirectory, "reference-data.json")
): Promise<void> {
  const data = await buildReferenceData();
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

async function main(): Promise<void> {
  await Promise.all([writeMachineReadableArtifacts(), writeReferenceData()]);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === currentScriptPath) {
  await main();
}

export type { MachineReadableArtifact, ReferenceData };
