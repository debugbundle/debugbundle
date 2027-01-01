import { z } from "zod";

import type { CustomMcpScope } from "../../auth/src/custom-mcp-oauth.js";
import { OPENAI_TOOL_NAMES } from "./openai-contract.js";

export const customCatalogUuid = z.string().guid();
export const customCatalogShortStr = z.string().min(1).max(200);
export const customCatalogIsoDateTime = z.string().datetime();
export const customCatalogSeverityEnum = z.enum(["low", "medium", "high", "critical"]);

export const CUSTOM_EXTENDED_READ_TOOL_NAMES = [
  "list_incident_logs",
  "get_incident_trends",
  "list_security_findings",
  "get_security_finding",
  "get_capture_settings",
  "list_alerts",
  "list_alert_groups",
  "list_webhooks",
  "get_github_automation",
  "list_probes",
  "get_public_status_page",
  "list_improvement_reviews",
  "list_analytics_insights",
  "list_report_definitions"
] as const;

export type CustomExtendedReadToolName = (typeof CUSTOM_EXTENDED_READ_TOOL_NAMES)[number];

export const CUSTOM_EXTENDED_WRITE_TOOL_NAMES = [
  "manage_incident",
  "manage_improvement",
  "manage_probe",
  "manage_security_finding",
  "manage_project",
  "manage_capture",
  "manage_health_check",
  "manage_status_page",
  "manage_analytics",
  "manage_alert",
  "manage_webhook",
  "manage_github_automation",
  "manage_reports"
] as const;

export type CustomExtendedWriteToolName = (typeof CUSTOM_EXTENDED_WRITE_TOOL_NAMES)[number];

export const CUSTOM_EXTENDED_TOOL_NAMES = [
  ...CUSTOM_EXTENDED_READ_TOOL_NAMES,
  ...CUSTOM_EXTENDED_WRITE_TOOL_NAMES
] as const;

export type CustomExtendedToolName = (typeof CUSTOM_EXTENDED_TOOL_NAMES)[number];

export const CUSTOM_ALL_HOSTED_TOOL_NAMES = [
  ...OPENAI_TOOL_NAMES,
  ...CUSTOM_EXTENDED_TOOL_NAMES
] as const;

export type CustomHostedToolName = (typeof CUSTOM_ALL_HOSTED_TOOL_NAMES)[number];

export interface CustomExtendedToolDefinition {
  name: CustomExtendedToolName;
  title: string;
  description: string;
  requiredScopes: readonly CustomMcpScope[];
  kind: "read" | "write";
  /** Hidden and denied when the OAuth grant or member token is restricted to a project subset. */
  orgWideOnly?: boolean;
  /** Classified under artifact rate limits when reading large stored artifacts. */
  artifactHeavy?: boolean;
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
  inputSchema: z.ZodTypeAny;
}

export const READ_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
} as const;

export const WRITE_SAFE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
} as const;

export const WRITE_NON_IDEMPOTENT_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false
} as const;

export const WRITE_DESTRUCTIVE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false
} as const;

export const CUSTOM_EXTENDED_READ_TOOL_CATALOG: readonly CustomExtendedToolDefinition[] = [
  {
    name: "list_incident_logs",
    title: "List incident logs",
    description:
      "List bounded, sanitized log entries linked to a specific incident. Supports level filtering and cursor pagination.",
    requiredScopes: ["debugbundle:incidents:read"],
    kind: "read",
    annotations: READ_ANNOTATIONS,
    inputSchema: z
      .object({
        incidentId: customCatalogUuid.describe("Incident UUID"),
        level: z
          .string()
          .min(1)
          .max(32)
          .optional()
          .describe("Optional log level filter (e.g. error, warn)"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("Max log rows to return (default 25, max 100)"),
        cursor: z
          .string()
          .min(1)
          .max(256)
          .optional()
          .describe("Pagination cursor from previous response")
      })
      .strict()
  },
  {
    name: "get_incident_trends",
    title: "Get incident trends",
    description:
      "Read daily incident trend counts across your authorized projects or for a single project in a chosen IANA timezone.",
    requiredScopes: ["debugbundle:incidents:read"],
    kind: "read",
    annotations: READ_ANNOTATIONS,
    inputSchema: z
      .object({
        projectId: customCatalogUuid.optional().describe("Optional project UUID to filter trends"),
        timezone: z.string().min(1).max(100).optional().describe("IANA timezone (default UTC)")
      })
      .strict()
  },
  {
    name: "list_security_findings",
    title: "List security findings",
    description:
      "Read a project's Application Security summary, watch coverage, configured sources (metadata only), and paginated findings.",
    requiredScopes: ["debugbundle:security:read"],
    kind: "read",
    annotations: READ_ANNOTATIONS,
    inputSchema: z
      .object({
        projectId: customCatalogUuid.describe("Project UUID"),
        status: z
          .enum(["open", "resolved", "snoozed", "expected", "all"])
          .optional()
          .describe("Finding status filter (default open)"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe("Max findings to return (default 20)"),
        offset: z.number().int().min(0).max(10000).optional().describe("Offset for pagination")
      })
      .strict()
  },
  {
    name: "get_security_finding",
    title: "Get security finding",
    description:
      "Read detailed Application Security finding evidence, rule thresholds, alert delivery status, and watch coverage.",
    requiredScopes: ["debugbundle:security:read"],
    kind: "read",
    annotations: READ_ANNOTATIONS,
    inputSchema: z
      .object({
        projectId: customCatalogUuid.describe("Project UUID"),
        findingId: customCatalogUuid.describe("Security finding UUID")
      })
      .strict()
  },
  {
    name: "get_capture_settings",
    title: "Get capture settings",
    description:
      "Read a project's resolved capture policy, preset overrides, 7-day Noise Shield statistics, capture rules, and optional 404 route suggestions.",
    requiredScopes: ["debugbundle:projects:read"],
    kind: "read",
    annotations: READ_ANNOTATIONS,
    inputSchema: z
      .object({
        projectId: customCatalogUuid.describe("Project UUID"),
        include404Suggestions: z
          .boolean()
          .optional()
          .describe("Set true to include recent 404 route promotion suggestions")
      })
      .strict()
  },
  {
    name: "list_alerts",
    title: "List alert rules and Slack destinations",
    description:
      "List a project's alert rules (with scope and environments), connected Slack channel destinations (no secrets), and optional alert coverage check.",
    requiredScopes: ["debugbundle:automation:read"],
    kind: "read",
    annotations: READ_ANNOTATIONS,
    inputSchema: z
      .object({
        projectId: customCatalogUuid.describe("Project UUID"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("Max alerts to return (default 50)"),
        coverageService: z
          .string()
          .max(200)
          .optional()
          .describe("Optional service name to evaluate alert coverage"),
        coverageEnvironment: z
          .string()
          .min(1)
          .max(200)
          .optional()
          .describe("Optional environment for alert coverage check"),
        coverageSeverity: customCatalogSeverityEnum
          .optional()
          .describe("Optional severity for alert coverage check")
      })
      .strict()
  },
  {
    name: "list_alert_groups",
    title: "List alert delivery groups",
    description:
      "List grouped alert deliveries (direct notifications and email digests) for a project, or inspect one group's member deliveries when groupId and kind are provided.",
    requiredScopes: ["debugbundle:automation:read"],
    kind: "read",
    annotations: READ_ANNOTATIONS,
    inputSchema: z
      .object({
        projectId: customCatalogUuid.describe("Project UUID"),
        kind: z
          .enum(["direct", "email_digest"])
          .optional()
          .describe("Required alongside groupId to inspect a single delivery group"),
        groupId: customCatalogUuid
          .optional()
          .describe("Alert group UUID to inspect member deliveries"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("Max groups or members (default 25)"),
        cursor: z.string().min(1).max(256).optional().describe("Pagination cursor")
      })
      .strict()
  },
  {
    name: "list_webhooks",
    title: "List webhooks and deliveries",
    description:
      "List a project's outbound webhooks (metadata, events, filters — never signing secrets), or inspect a specific webhook's recent delivery history when webhookId is given.",
    requiredScopes: ["debugbundle:automation:read"],
    kind: "read",
    annotations: READ_ANNOTATIONS,
    inputSchema: z
      .object({
        projectId: customCatalogUuid.describe("Project UUID"),
        webhookId: customCatalogUuid
          .optional()
          .describe("Optional webhook UUID to inspect detail and recent deliveries"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("Max webhooks or deliveries (default 25)")
      })
      .strict()
  },
  {
    name: "get_github_automation",
    title: "Get GitHub automation status",
    description:
      "Read GitHub App installation status, the project's linked repository, dispatch rules, and recent GitHub dispatch deliveries.",
    requiredScopes: ["debugbundle:automation:read"],
    kind: "read",
    annotations: READ_ANNOTATIONS,
    inputSchema: z
      .object({
        projectId: customCatalogUuid.describe("Project UUID"),
        deliveryStatus: z
          .enum(["pending", "retrying", "delivered", "failed", "skipped"])
          .optional()
          .describe("Optional filter for dispatch delivery status"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("Max deliveries to return (default 20)")
      })
      .strict()
  },
  {
    name: "list_probes",
    title: "List active remote probes",
    description: "List currently active remote diagnostic probe activations for a project.",
    requiredScopes: ["debugbundle:incidents:read"],
    kind: "read",
    annotations: READ_ANNOTATIONS,
    inputSchema: z
      .object({
        projectId: customCatalogUuid.describe("Project UUID")
      })
      .strict()
  },
  {
    name: "get_public_status_page",
    title: "Get public status page",
    description:
      "Read a project's public status page configuration, public URL, live preview state, and (for owners) available check options.",
    requiredScopes: ["debugbundle:health:read"],
    kind: "read",
    annotations: READ_ANNOTATIONS,
    inputSchema: z
      .object({
        projectId: customCatalogUuid.describe("Project UUID"),
        includePreview: z
          .boolean()
          .optional()
          .describe("Include rendered preview status (owner only)"),
        includeOptions: z
          .boolean()
          .optional()
          .describe("Include selectable projects and checks (owner only)")
      })
      .strict()
  },
  {
    name: "list_improvement_reviews",
    title: "List improvement reviews and settings",
    description:
      "Read project improvement automation settings (when projectId is passed), or read organization weekly improvement reviews, allowance, settings, and a specific review's bundle/plan (requires unscoped org access).",
    requiredScopes: ["debugbundle:improvements:read"],
    kind: "read",
    artifactHeavy: true,
    annotations: READ_ANNOTATIONS,
    inputSchema: z
      .object({
        projectId: customCatalogUuid
          .optional()
          .describe("If set, returns that project's improvement automation settings"),
        reviewId: customCatalogUuid
          .optional()
          .describe(
            "If set (org-wide grant), returns that weekly review's detail, bundle, and plan"
          ),
        includePlan: z
          .boolean()
          .optional()
          .describe("Include the weekly review action plan when reviewId is set"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe("Max weekly reviews to list (default 20)"),
        cursor: z.string().min(1).max(256).optional().describe("Pagination cursor")
      })
      .strict()
  },
  {
    name: "list_analytics_insights",
    title: "List analytics settings, opportunities, and bundles",
    description:
      "Read a project's analytics configuration, saved funnels, detected analytics opportunities, and generated analytics bundles (or inspect a single opportunityId or generationId).",
    requiredScopes: ["debugbundle:analytics:read"],
    kind: "read",
    artifactHeavy: true,
    annotations: READ_ANNOTATIONS,
    inputSchema: z
      .object({
        projectId: customCatalogUuid.describe("Project UUID"),
        view: z
          .enum(["overview", "opportunities", "bundles", "settings"])
          .optional()
          .describe("Which slice to return (default overview)"),
        opportunityId: customCatalogUuid
          .optional()
          .describe("Inspect a specific analytics opportunity"),
        generationId: customCatalogUuid
          .optional()
          .describe("Inspect a specific generated analytics bundle"),
        status: z
          .string()
          .min(1)
          .max(40)
          .optional()
          .describe("Optional status filter for opportunities or bundles"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe("Max items to return (default 20)")
      })
      .strict()
  },
  {
    name: "list_report_definitions",
    title: "List Smart Report definitions",
    description:
      "List organization Smart Report definitions and schedules (or inspect one definitionId and its monthly allowance). Requires unscoped organization access.",
    requiredScopes: ["debugbundle:reports:read"],
    kind: "read",
    orgWideOnly: true,
    annotations: READ_ANNOTATIONS,
    inputSchema: z
      .object({
        definitionId: customCatalogUuid
          .optional()
          .describe("Optional report definition UUID to inspect detail and allowance")
      })
      .strict()
  }
] as const;
