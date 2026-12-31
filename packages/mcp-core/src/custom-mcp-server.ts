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
  isAllowedCustomMcpResource
} from "../../auth/src/custom-mcp-oauth.js";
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

function toolError(code: string, authChallenge?: string): CallToolResult {
  return {
    isError: true,
    ...(authChallenge === undefined ? {} : { _meta: { "mcp/www_authenticate": [authChallenge] } }),
    content: [{ type: "text", text: JSON.stringify({ error: code }) }]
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

export function createCustomHostedMcpServer(input: {
  mode: "oauth_or_member" | "agent_read";
  operations: OpenAiHostedOperations;
  agentOperations?: CustomHostedAgentOperations;
  challengeMetadataUrl?: string;
  operationTimeoutMs?: number;
  onToolError?: () => void;
}): Server {
  const server = new Server(
    { name: "debugbundle-remote-mcp", version: "1.0.0" },
    {
      capabilities: { tools: {} },
      instructions:
        "Read-only hosted DebugBundle MCP server. Prefer sequential calls; at most 2 concurrent calls per connection. Start with list_projects and list_incidents, then get_incident_context for selected incidents; avoid fetching duplicate evidence with get_bundle or get_reproduction unless needed. On HTTP 429 or 503 honor Retry-After and reduce concurrency."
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

  server.setRequestHandler(ListToolsRequestSchema, (_request, extra) => {
    const principal = requireCustomPrincipal(extra.authInfo);
    const hasProjectSubset =
      principal.allowedProjectIds !== undefined && principal.allowedProjectIds !== null;
    const tools = OPENAI_TOOL_CATALOG.filter((tool) => {
      if (isOpenAiReportTool(tool.name) && hasProjectSubset) {
        return false;
      }
      const required = tool.securitySchemes.flatMap((scheme) => scheme.scopes);
      return required.every((scope) => principal.scopes.includes(scope));
    }).map(toolContractToCustomSdkTool);
    return { tools };
  });

  server.setRequestHandler(
    CallToolRequestSchema,
    async (request, extra): Promise<CallToolResult> => {
      try {
        const principal = requireCustomPrincipal(extra.authInfo);
        const name = request.params.name as OpenAiToolName;
        const handler = handlers[name];
        if (handler === undefined) {
          input.onToolError?.();
          return toolError("custom_mcp_unknown_tool");
        }
        if (
          isOpenAiReportTool(name) &&
          principal.allowedProjectIds !== undefined &&
          principal.allowedProjectIds !== null
        ) {
          input.onToolError?.();
          return toolError("custom_mcp_reports_project_scoped_denied");
        }
        const result = await handler({
          principal,
          input: request.params.arguments ?? {}
        });
        return {
          content: result.content,
          structuredContent: result.structuredContent
        };
      } catch (error) {
        input.onToolError?.();
        return toolError("custom_mcp_tool_error", customAuthChallengeForError(error));
      }
    }
  );

  return server;
}
