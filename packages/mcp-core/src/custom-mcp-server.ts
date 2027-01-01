import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
  type Tool
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import {
  customMcpBearerChallenge,
  isAllowedCustomMcpResource,
  isCustomMcpWriteScope
} from "../../auth/src/custom-mcp-oauth.js";
import { sanitizeTelemetry } from "../../redaction/src/index.js";
import {
  OPENAI_TOOL_CATALOG,
  getOpenAiToolSchemas,
  type OpenAiToolName
} from "./openai-contract.js";
import {
  OpenAiMcpAuthenticationError,
  OpenAiMcpInsufficientScopeError
} from "./openai-auth-challenge.js";
import {
  createOpenAiHostedToolHandlers,
  type OpenAiHostedOperations,
  type OpenAiMcpPrincipal
} from "./openai-hosted-handlers.js";
import { isOpenAiReportTool } from "./openai-report-contract.js";
import {
  CUSTOM_EXTENDED_TOOL_CATALOG,
  customExtendedToolToSdkTool,
  getCustomExtendedTool,
  type CustomExtendedToolName
} from "./custom-mcp-catalog.js";

export const AGENT_READ_HOSTED_TOOL_NAMES = [
  "agent_project_summary",
  "agent_list_incidents",
  "agent_get_incident",
  "agent_get_incident_context",
  "agent_get_bundle"
] as const;

export type AgentReadHostedToolName = (typeof AGENT_READ_HOSTED_TOOL_NAMES)[number];

export type CustomHostedAgentOperations = Record<
  AgentReadHostedToolName,
  (input: {
    principal: OpenAiMcpPrincipal;
    input: Record<string, unknown>;
  }) => Promise<Record<string, unknown>>
>;

export type CustomHostedExtendedOperation = (input: {
  principal: OpenAiMcpPrincipal;
  input: Record<string, unknown>;
}) => Promise<Record<string, unknown>>;

export type CustomHostedExtendedOperations = Partial<
  Record<CustomExtendedToolName, CustomHostedExtendedOperation>
>;

/** Structured safe domain error surfaced as a sanitized MCP tool error code. */
export class CustomMcpToolError extends Error {
  readonly code: string;
  readonly detail?: string;

  constructor(code: string, detail?: string) {
    super(detail ?? code);
    this.name = "CustomMcpToolError";
    this.code = code;
    if (detail !== undefined) {
      this.detail = detail;
    }
  }
}

const projectIdSchema = z.string().guid();
const incidentIdSchema = z.string().guid();

const AGENT_READ_TOOL_SCHEMAS: Record<AgentReadHostedToolName, z.ZodTypeAny> = {
  agent_project_summary: z.object({ projectId: projectIdSchema }).strict(),
  agent_list_incidents: z
    .object({
      projectId: projectIdSchema,
      limit: z.number().int().min(1).max(50).optional(),
      cursor: z.string().max(2048).optional()
    })
    .strict(),
  agent_get_incident: z
    .object({ projectId: projectIdSchema, incidentId: incidentIdSchema })
    .strict(),
  agent_get_incident_context: z
    .object({ projectId: projectIdSchema, incidentId: incidentIdSchema })
    .strict(),
  agent_get_bundle: z.object({ projectId: projectIdSchema, incidentId: incidentIdSchema }).strict()
};

const AGENT_READ_TOOL_DESCRIPTIONS: Record<AgentReadHostedToolName, string> = {
  agent_project_summary: "Read this credential's authorized project summary.",
  agent_list_incidents: "List bounded, minimized incidents for this credential's project.",
  agent_get_incident: "Read a minimized incident in this credential's project.",
  agent_get_incident_context: "Read bounded existing incident context without generating evidence.",
  agent_get_bundle: "Read an existing minimized bundle or its availability status."
};

const AGENT_READ_ANNOTATIONS = {
  readOnlyHint: true,
  openWorldHint: false,
  destructiveHint: false,
  idempotentHint: true
} as const;

const MAX_EXTENDED_OUTPUT_BYTES = 512 * 1024;

function parseAllowedProjectIds(raw: unknown): readonly string[] | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (!Array.isArray(raw) || raw.some((entry) => typeof entry !== "string")) {
    throw new OpenAiMcpAuthenticationError();
  }
  return raw as string[];
}

function requireCustomPrincipal(
  authInfo:
    | {
        clientId?: string;
        scopes?: string[];
        resource?: URL;
        extra?: Record<string, unknown>;
      }
    | undefined
): OpenAiMcpPrincipal {
  const resource = authInfo?.resource?.toString().replace(/\/+$/, "");
  const authKind = authInfo?.extra?.["authKind"];
  if (
    resource === undefined ||
    !isAllowedCustomMcpResource(resource) ||
    !Array.isArray(authInfo?.scopes) ||
    typeof authInfo.extra?.["userId"] !== "string" ||
    typeof authInfo.extra["organizationId"] !== "string" ||
    typeof authInfo.extra["grantId"] !== "string" ||
    (authKind !== "custom_oauth" && authKind !== "member_token" && authKind !== "agent_token")
  ) {
    throw new OpenAiMcpAuthenticationError();
  }

  return {
    userId: authInfo.extra["userId"],
    organizationId: authInfo.extra["organizationId"],
    grantId: authInfo.extra["grantId"],
    scopes: authInfo.scopes,
    allowedProjectIds: parseAllowedProjectIds(authInfo.extra["allowedProjectIds"]),
    authKind
  };
}

function toolContractToCustomSdkTool(tool: (typeof OPENAI_TOOL_CATALOG)[number]): Tool {
  const schemas = getOpenAiToolSchemas(tool.name);
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: schemas.inputSchema as Tool["inputSchema"],
    outputSchema: schemas.outputSchema as Tool["outputSchema"],
    annotations: tool.annotations
  };
}

function agentReadTools(): Tool[] {
  return AGENT_READ_HOSTED_TOOL_NAMES.map((name) => ({
    name,
    description: AGENT_READ_TOOL_DESCRIPTIONS[name],
    inputSchema: z.toJSONSchema(AGENT_READ_TOOL_SCHEMAS[name], {
      target: "draft-2020-12"
    }) as Tool["inputSchema"],
    annotations: AGENT_READ_ANNOTATIONS
  }));
}

function customAuthChallengeForError(error: unknown, metadataUrl?: string): string | undefined {
  if (error instanceof OpenAiMcpAuthenticationError) {
    return customMcpBearerChallenge("invalid_token", undefined, metadataUrl);
  }
  if (error instanceof OpenAiMcpInsufficientScopeError) {
    return customMcpBearerChallenge("insufficient_scope", error.requiredScope, metadataUrl);
  }
  return undefined;
}

function toolError(code: string, authChallenge?: string, detail?: string): CallToolResult {
  const payload = detail === undefined ? { error: code } : { error: code, message: detail };
  return {
    isError: true,
    ...(authChallenge === undefined ? {} : { _meta: { "mcp/www_authenticate": [authChallenge] } }),
    content: [{ type: "text", text: JSON.stringify(payload) }]
  };
}

function wrapWithTimeout<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
  timeoutMs: number
): (...args: TArgs) => Promise<TResult> {
  return async (...args: TArgs) => {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        fn(...args),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error("custom_mcp_operation_timeout")), timeoutMs);
          timer.unref();
        })
      ]);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  };
}

function buildServerInstructions(hasWriteScopes: boolean): string {
  if (hasWriteScopes) {
    return "Hosted DebugBundle MCP server (read and management enabled for approved scopes). Prefer sequential calls; at most 2 concurrent calls per connection. Inspect projects, incidents, security findings, health checks, or settings before mutating state. All management actions enforce your role permissions and are audit logged. On HTTP 429 or 503 honor Retry-After and reduce concurrency.";
  }
  return "Read-only hosted DebugBundle MCP server. Prefer sequential calls; at most 2 concurrent calls per connection. Start with list_projects and list_incidents, then get_incident_context for selected incidents; avoid fetching duplicate evidence with get_bundle or get_reproduction unless needed. On HTTP 429 or 503 honor Retry-After and reduce concurrency.";
}

export function createCustomHostedMcpServer(input: {
  mode: "oauth_or_member" | "agent_read";
  operations: OpenAiHostedOperations;
  extendedOperations?: CustomHostedExtendedOperations;
  agentOperations?: CustomHostedAgentOperations;
  challengeMetadataUrl?: string;
  operationTimeoutMs?: number;
  grantedScopes?: readonly string[];
  onToolError?: () => void;
}): Server {
  const hasWriteScopes = (input.grantedScopes ?? []).some((scope) => isCustomMcpWriteScope(scope));
  const server = new Server(
    { name: "debugbundle-remote-mcp", version: "2.0.0" },
    {
      capabilities: { tools: {} },
      instructions: buildServerInstructions(input.mode === "oauth_or_member" && hasWriteScopes)
    }
  );
  const operationTimeoutMs = input.operationTimeoutMs ?? 24_000;

  if (input.mode === "agent_read") {
    server.setRequestHandler(ListToolsRequestSchema, (_request, extra) => {
      const principal = requireCustomPrincipal(extra.authInfo);
      if (
        principal.authKind !== "agent_token" ||
        (principal.allowedProjectIds?.length ?? 0) !== 1
      ) {
        throw new OpenAiMcpAuthenticationError();
      }
      return { tools: agentReadTools() };
    });

    server.setRequestHandler(
      CallToolRequestSchema,
      async (request, extra): Promise<CallToolResult> => {
        try {
          const principal = requireCustomPrincipal(extra.authInfo);
          if (
            principal.authKind !== "agent_token" ||
            (principal.allowedProjectIds?.length ?? 0) !== 1
          ) {
            throw new OpenAiMcpAuthenticationError();
          }
          const name = request.params.name as AgentReadHostedToolName;
          const schema = AGENT_READ_TOOL_SCHEMAS[name];
          const operation = input.agentOperations?.[name];
          if (schema === undefined || operation === undefined) {
            input.onToolError?.();
            return toolError("custom_mcp_unknown_tool");
          }
          const parsed = schema.safeParse(request.params.arguments ?? {});
          if (!parsed.success) {
            input.onToolError?.();
            return toolError("custom_mcp_invalid_input");
          }
          const args = parsed.data as Record<string, unknown>;
          if (args["projectId"] !== principal.allowedProjectIds![0]) {
            input.onToolError?.();
            return toolError("custom_mcp_project_not_found");
          }
          const structuredContent = await wrapWithTimeout(
            operation,
            operationTimeoutMs
          )({
            principal,
            input: args
          });
          return {
            content: [{ type: "text", text: JSON.stringify(structuredContent) }],
            structuredContent
          };
        } catch (error) {
          input.onToolError?.();
          return toolError(
            "custom_mcp_tool_error",
            customAuthChallengeForError(error, input.challengeMetadataUrl)
          );
        }
      }
    );
    return server;
  }

  const wrappedOperations = Object.fromEntries(
    Object.entries(input.operations).map(([name, operation]) => [
      name,
      operation === undefined ? undefined : wrapWithTimeout(operation, operationTimeoutMs)
    ])
  ) as OpenAiHostedOperations;
  const handlers = createOpenAiHostedToolHandlers({ operations: wrappedOperations });

  const wrappedExtended = Object.fromEntries(
    Object.entries(input.extendedOperations ?? {}).map(([name, operation]) => [
      name,
      operation === undefined ? undefined : wrapWithTimeout(operation, operationTimeoutMs)
    ])
  ) as CustomHostedExtendedOperations;

  server.setRequestHandler(ListToolsRequestSchema, (_request, extra) => {
    const principal = requireCustomPrincipal(extra.authInfo);
    const hasProjectSubset =
      principal.allowedProjectIds !== undefined && principal.allowedProjectIds !== null;

    const baseTools = OPENAI_TOOL_CATALOG.filter((tool) => {
      if (isOpenAiReportTool(tool.name) && hasProjectSubset) {
        return false;
      }
      const required = tool.securitySchemes.flatMap((scheme) => scheme.scopes);
      return required.every((scope) => principal.scopes.includes(scope));
    }).map(toolContractToCustomSdkTool);

    const extendedTools = CUSTOM_EXTENDED_TOOL_CATALOG.filter((tool) => {
      if (wrappedExtended[tool.name] === undefined) {
        return false;
      }
      if (tool.orgWideOnly === true && hasProjectSubset) {
        return false;
      }
      return tool.requiredScopes.every((scope) => principal.scopes.includes(scope));
    }).map(customExtendedToolToSdkTool);

    return { tools: [...baseTools, ...extendedTools] };
  });

  server.setRequestHandler(
    CallToolRequestSchema,
    async (request, extra): Promise<CallToolResult> => {
      try {
        const principal = requireCustomPrincipal(extra.authInfo);
        const rawName = request.params.name;
        const hasProjectSubset =
          principal.allowedProjectIds !== undefined && principal.allowedProjectIds !== null;

        const baseHandler = handlers[rawName as OpenAiToolName];
        if (baseHandler !== undefined) {
          if (isOpenAiReportTool(rawName) && hasProjectSubset) {
            input.onToolError?.();
            return toolError("custom_mcp_reports_project_scoped_denied");
          }
          const result = await baseHandler({
            principal,
            input: request.params.arguments ?? {}
          });
          return {
            content: result.content,
            structuredContent: result.structuredContent
          };
        }

        const extendedDef = getCustomExtendedTool(rawName);
        const extendedOp = wrappedExtended[rawName as CustomExtendedToolName];
        if (extendedDef === undefined || extendedOp === undefined) {
          input.onToolError?.();
          return toolError("custom_mcp_unknown_tool");
        }

        if (extendedDef.orgWideOnly === true && hasProjectSubset) {
          input.onToolError?.();
          return toolError("custom_mcp_org_wide_scope_required");
        }
        for (const requiredScope of extendedDef.requiredScopes) {
          if (!principal.scopes.includes(requiredScope)) {
            throw new OpenAiMcpInsufficientScopeError(requiredScope);
          }
        }

        const parsed = extendedDef.inputSchema.safeParse(request.params.arguments ?? {});
        if (!parsed.success) {
          input.onToolError?.();
          return toolError("custom_mcp_invalid_input");
        }

        const rawOutput = await extendedOp({
          principal,
          input: parsed.data as Record<string, unknown>
        });
        const sanitized = sanitizeTelemetry(rawOutput, {
          maxTotalBytes: MAX_EXTENDED_OUTPUT_BYTES
        });
        if (
          !sanitized.ok ||
          sanitized.value === null ||
          typeof sanitized.value !== "object" ||
          Array.isArray(sanitized.value)
        ) {
          input.onToolError?.();
          return toolError("custom_mcp_output_redaction_failed");
        }
        const structuredContent = sanitized.value as Record<string, unknown>;
        return {
          content: [{ type: "text", text: JSON.stringify(structuredContent) }],
          structuredContent
        };
      } catch (error) {
        input.onToolError?.();
        if (error instanceof CustomMcpToolError) {
          return toolError(error.code, undefined, error.detail);
        }
        return toolError(
          "custom_mcp_tool_error",
          customAuthChallengeForError(error, input.challengeMetadataUrl)
        );
      }
    }
  );

  return server;
}
