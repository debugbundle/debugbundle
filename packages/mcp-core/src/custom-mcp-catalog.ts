import { z } from "zod";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";

import {
  CUSTOM_EXTENDED_READ_TOOL_CATALOG,
  CUSTOM_EXTENDED_WRITE_TOOL_NAMES,
  type CustomExtendedToolDefinition
} from "./custom-mcp-read-catalog.js";
import { CUSTOM_EXTENDED_WRITE_TOOL_CATALOG } from "./custom-mcp-write-catalog.js";

export {
  CUSTOM_ALL_HOSTED_TOOL_NAMES,
  CUSTOM_EXTENDED_READ_TOOL_CATALOG,
  CUSTOM_EXTENDED_READ_TOOL_NAMES,
  CUSTOM_EXTENDED_TOOL_NAMES,
  CUSTOM_EXTENDED_WRITE_TOOL_NAMES,
  type CustomExtendedReadToolName,
  type CustomExtendedToolDefinition,
  type CustomExtendedToolName,
  type CustomExtendedWriteToolName,
  type CustomHostedToolName
} from "./custom-mcp-read-catalog.js";
export { CUSTOM_EXTENDED_WRITE_TOOL_CATALOG } from "./custom-mcp-write-catalog.js";

export const CUSTOM_EXTENDED_TOOL_CATALOG: readonly CustomExtendedToolDefinition[] = [
  ...CUSTOM_EXTENDED_READ_TOOL_CATALOG,
  ...CUSTOM_EXTENDED_WRITE_TOOL_CATALOG
] as const;

const EXTENDED_TOOL_MAP = new Map<string, CustomExtendedToolDefinition>(
  CUSTOM_EXTENDED_TOOL_CATALOG.map((tool) => [tool.name, tool])
);

const EXTENDED_WRITE_SET = new Set<string>(CUSTOM_EXTENDED_WRITE_TOOL_NAMES);
const EXTENDED_ARTIFACT_SET = new Set<string>(
  CUSTOM_EXTENDED_TOOL_CATALOG.filter((tool) => tool.artifactHeavy === true).map(
    (tool) => tool.name
  )
);

export function getCustomExtendedTool(name: string): CustomExtendedToolDefinition | undefined {
  return EXTENDED_TOOL_MAP.get(name);
}

export function isCustomExtendedWriteTool(name: string): boolean {
  return EXTENDED_WRITE_SET.has(name);
}

export function isCustomExtendedArtifactTool(name: string): boolean {
  return EXTENDED_ARTIFACT_SET.has(name);
}

const serializedToolCache = new Map<string, Tool>();

export function customExtendedToolToSdkTool(definition: CustomExtendedToolDefinition): Tool {
  const cached = serializedToolCache.get(definition.name);
  if (cached !== undefined) {
    return cached;
  }
  const tool: Tool = {
    name: definition.name,
    title: definition.title,
    description: definition.description,
    inputSchema: z.toJSONSchema(definition.inputSchema, {
      target: "draft-2020-12",
      unrepresentable: "any"
    }) as Tool["inputSchema"],
    annotations: definition.annotations
  };
  serializedToolCache.set(definition.name, tool);
  return tool;
}
