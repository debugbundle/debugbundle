import { z } from "zod";

import {
  WRITE_DESTRUCTIVE_ANNOTATIONS,
  WRITE_NON_IDEMPOTENT_ANNOTATIONS,
  WRITE_SAFE_ANNOTATIONS,
  customCatalogIsoDateTime,
  customCatalogSeverityEnum,
  customCatalogShortStr,
  customCatalogUuid,
  type CustomExtendedToolDefinition
} from "./custom-mcp-read-catalog.js";

const webhookEventEnum = z.enum([
  "bundle.created",
  "bundle.updated",
  "bundle.reopened",
  "bundle.resolved",
  "verification.passed",
  "verification.failed",
  "improvement_bundle.created",
  "incident.spike_detected"
]);

export const CUSTOM_EXTENDED_WRITE_TOOL_CATALOG: readonly CustomExtendedToolDefinition[] = [
  {
    name: "manage_incident",
    title: "Manage incidents",
    description:
      "Resolve or reopen single or multiple incidents, or queue bundle regeneration for an incident. Requires member write access.",
    requiredScopes: ["debugbundle:incidents:write"],
    kind: "write",
    annotations: WRITE_SAFE_ANNOTATIONS,
    inputSchema: z
      .object({
        action: z
          .enum(["resolve", "reopen", "resolve_many", "reopen_many", "regenerate_bundle"])
          .describe("Action to perform"),
        incidentId: customCatalogUuid
          .optional()
          .describe("Incident UUID (required for resolve, reopen, regenerate_bundle)"),
        incidentIds: z
          .array(customCatalogUuid)
          .min(1)
          .max(100)
          .optional()
          .describe("Incident UUID list (required for resolve_many, reopen_many)")
      })
      .strict()
  },
  {
    name: "manage_improvement",
    title: "Manage reliability improvements",
    description:
      "Resolve, reopen, or snooze a reliability improvement opportunity, or update project improvement automation settings (admin/owner only).",
    requiredScopes: ["debugbundle:incidents:write"],
    kind: "write",
    annotations: WRITE_SAFE_ANNOTATIONS,
    inputSchema: z
      .object({
        action: z
          .enum(["resolve", "reopen", "snooze", "update_settings"])
          .describe("Action to perform"),
        improvementId: z
          .string()
          .min(1)
          .max(128)
          .optional()
          .describe("Improvement ID (required for resolve, reopen, snooze)"),
        snoozedUntil: customCatalogIsoDateTime
          .optional()
          .describe("ISO-8601 timestamp (required for snooze)"),
        projectId: customCatalogUuid
          .optional()
          .describe("Project UUID (required for update_settings)"),
        automatedImprovementBundlesEnabled: z
          .boolean()
          .optional()
          .describe("Enable or disable automated improvement bundle generation"),
        improvementBundleSensitivity: z
          .enum(["conservative", "high_confidence", "balanced"])
          .optional()
          .describe("Automated improvement bundle sensitivity threshold")
      })
      .strict()
  },
  {
    name: "manage_probe",
    title: "Manage remote probes",
    description:
      "Activate or deactivate a temporary remote diagnostic probe on a project. Never emits raw trigger secrets.",
    requiredScopes: ["debugbundle:incidents:write"],
    kind: "write",
    annotations: WRITE_NON_IDEMPOTENT_ANNOTATIONS,
    inputSchema: z
      .object({
        action: z.enum(["activate", "deactivate"]).describe("Action to perform"),
        projectId: customCatalogUuid.describe("Project UUID"),
        labelPattern: customCatalogShortStr
          .optional()
          .describe("Probe label or glob pattern (required for activate)"),
        service: customCatalogShortStr
          .optional()
          .describe("Target service name or '*' (default '*')"),
        environment: customCatalogShortStr
          .optional()
          .describe("Target environment name or '*' (default '*')"),
        ttlSeconds: z
          .number()
          .int()
          .min(60)
          .max(3600)
          .optional()
          .describe("Activation duration in seconds, 60-3600 (default 900)"),
        activationId: customCatalogUuid
          .optional()
          .describe("Active probe UUID (required for deactivate)")
      })
      .strict()
  },
  {
    name: "manage_security_finding",
    title: "Manage Application Security findings",
    description:
      "Triage Application Security findings (resolve, reopen, mark expected, snooze) or preview watch coverage for a route. Source credential creation/rotation remains dashboard-only.",
    requiredScopes: ["debugbundle:security:write"],
    kind: "write",
    annotations: WRITE_SAFE_ANNOTATIONS,
    inputSchema: z
      .object({
        action: z
          .enum([
            "resolve",
            "resolve_many",
            "reopen",
            "reopen_many",
            "expect",
            "snooze",
            "preview_watch"
          ])
          .describe("Action to perform"),
        projectId: customCatalogUuid.describe("Project UUID"),
        findingId: customCatalogUuid
          .optional()
          .describe("Finding UUID (for resolve, reopen, expect, snooze)"),
        findingIds: z
          .array(customCatalogUuid)
          .min(1)
          .max(100)
          .optional()
          .describe("Finding UUID list (for resolve_many, reopen_many)"),
        snoozedUntil: customCatalogIsoDateTime
          .optional()
          .describe("ISO-8601 timestamp up to 365 days ahead (for snooze)"),
        watchScope: z
          .object({
            service: z.string().min(1).max(64),
            environment: z.string().min(1).max(64),
            method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]),
            path: z.string().min(1).max(160),
            status: z.union([z.literal(401), z.literal(403), z.literal(429)])
          })
          .strict()
          .optional()
          .describe("Route scope to evaluate (required for preview_watch)")
      })
      .strict()
  },
  {
    name: "manage_project",
    title: "Create or update projects",
    description:
      "Create a new DebugBundle project (org owner/admin) or update an existing project's metadata (project admin/owner). Project deletion is disabled over Remote MCP.",
    requiredScopes: ["debugbundle:monitoring:write"],
    kind: "write",
    annotations: WRITE_NON_IDEMPOTENT_ANNOTATIONS,
    inputSchema: z
      .object({
        action: z.enum(["create", "update"]).describe("Action to perform"),
        projectId: customCatalogUuid.optional().describe("Project UUID (required for update)"),
        name: z.string().min(1).max(120).optional().describe("Project display name"),
        slug: z.string().min(1).max(120).optional().describe("Project URL slug"),
        environmentDefault: z
          .string()
          .min(1)
          .max(64)
          .optional()
          .describe("Default environment name"),
        colorTag: z
          .enum(["slate", "blue", "emerald", "amber", "rose", "violet", "cyan", "orange"])
          .nullable()
          .optional()
          .describe("Optional project color tag"),
        websiteUrl: z
          .string()
          .max(500)
          .nullable()
          .optional()
          .describe("Optional project website HTTPS URL"),
        weeklyReportTimezone: z
          .string()
          .min(1)
          .max(100)
          .optional()
          .describe("IANA timezone for create (default UTC)")
      })
      .strict()
  },
  {
    name: "manage_capture",
    title: "Manage capture policy and rules",
    description:
      "Update a project's capture policy/Noise Shield overrides, or create, update, or delete capture rules. Requires project admin or owner role.",
    requiredScopes: ["debugbundle:monitoring:write"],
    kind: "write",
    annotations: WRITE_DESTRUCTIVE_ANNOTATIONS,
    inputSchema: z
      .object({
        action: z
          .enum(["update_policy", "create_rule", "update_rule", "delete_rule"])
          .describe("Action to perform"),
        projectId: customCatalogUuid.describe("Project UUID"),
        policyUpdate: z
          .record(z.string(), z.unknown())
          .optional()
          .describe(
            "CapturePolicyUpdate payload (preset, capture_logs, capture_request_events, noise_shield, etc.)"
          ),
        ruleId: customCatalogUuid
          .optional()
          .describe("Capture rule UUID (required for update_rule, delete_rule)"),
        rule: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("CaptureRuleCreate or CaptureRuleUpdate payload")
      })
      .strict()
  },
  {
    name: "manage_health_check",
    title: "Manage endpoint health checks",
    description:
      "Create, update, delete, or run an on-demand test for an HTTP(S) endpoint health check. Enforces SSRF guardrails and plan limits. Requires project admin or owner role.",
    requiredScopes: ["debugbundle:monitoring:write"],
    kind: "write",
    annotations: WRITE_DESTRUCTIVE_ANNOTATIONS,
    inputSchema: z
      .object({
        action: z.enum(["create", "update", "delete", "test"]).describe("Action to perform"),
        projectId: customCatalogUuid.describe("Project UUID"),
        checkId: customCatalogUuid
          .optional()
          .describe("Health check UUID (required for update, delete)"),
        name: z.string().min(1).max(120).optional().describe("Display name of the check"),
        url: z.string().url().max(2000).optional().describe("Public HTTP(S) URL to check"),
        method: z.enum(["GET", "HEAD"]).optional().describe("HTTP method (default GET)"),
        expectedStatusMin: z
          .number()
          .int()
          .min(100)
          .max(599)
          .optional()
          .describe("Min expected status (default 200)"),
        expectedStatusMax: z
          .number()
          .int()
          .min(100)
          .max(599)
          .optional()
          .describe("Max expected status (default 399)"),
        timeoutMs: z
          .number()
          .int()
          .min(500)
          .max(5000)
          .optional()
          .describe("Timeout in ms, 500-5000 (default 2500)"),
        intervalSeconds: z
          .number()
          .int()
          .min(30)
          .max(86400)
          .optional()
          .describe("Check interval in seconds"),
        failureThreshold: z
          .number()
          .int()
          .min(1)
          .max(10)
          .optional()
          .describe("Consecutive failures before opening incident"),
        recoveryThreshold: z
          .number()
          .int()
          .min(1)
          .max(10)
          .optional()
          .describe("Consecutive successes to recover"),
        environment: z
          .string()
          .min(1)
          .max(50)
          .nullable()
          .optional()
          .describe("Optional environment label"),
        serviceName: z
          .string()
          .min(1)
          .max(120)
          .nullable()
          .optional()
          .describe("Optional service label"),
        incidentSeverity: customCatalogSeverityEnum
          .optional()
          .describe("Incident severity when check fails"),
        enabled: z.boolean().optional().describe("Whether the check is enabled")
      })
      .strict()
  },
  {
    name: "manage_status_page",
    title: "Update public status page",
    description:
      "Configure and publish/unpublish a project's public status page (title, enabled flag, and selected project checks). Requires project owner role.",
    requiredScopes: ["debugbundle:monitoring:write"],
    kind: "write",
    annotations: WRITE_SAFE_ANNOTATIONS,
    inputSchema: z
      .object({
        action: z.enum(["update"]).describe("Action to perform"),
        projectId: customCatalogUuid.describe("Anchor project UUID"),
        title: z.string().min(1).max(120).describe("Public status page title"),
        enabled: z.boolean().describe("Whether the public status page is published"),
        projects: z
          .array(
            z
              .object({
                project_id: customCatalogUuid,
                check_ids: z.array(customCatalogUuid).max(50)
              })
              .strict()
          )
          .min(1)
          .max(50)
          .describe("Selected projects and health check UUIDs (anchor project must be first)")
      })
      .strict()
  },
  {
    name: "manage_analytics",
    title: "Manage product analytics settings, funnels, and bundles",
    description:
      "Update analytics settings (admin/owner), create/update/archive saved funnels (admin/owner), or trigger a bounded analytics bundle generation (member+).",
    requiredScopes: ["debugbundle:monitoring:write"],
    kind: "write",
    annotations: WRITE_NON_IDEMPOTENT_ANNOTATIONS,
    inputSchema: z
      .object({
        action: z
          .enum([
            "update_settings",
            "create_saved_funnel",
            "update_saved_funnel",
            "archive_saved_funnel",
            "generate_bundle"
          ])
          .describe("Action to perform"),
        projectId: customCatalogUuid.describe("Project UUID"),
        settingsUpdate: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("AnalyticsSettingsUpdate payload (for update_settings)"),
        funnelKey: z
          .string()
          .min(1)
          .max(100)
          .optional()
          .describe("Saved funnel key (for update/archive)"),
        funnel: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("Saved funnel create/update payload"),
        bundleRequest: z
          .record(z.string(), z.unknown())
          .optional()
          .describe(
            "Analytics bundle generation payload (analysis_kind, from/to or window, route/funnel_key/incident_id/opportunity_id)"
          )
      })
      .strict()
  },
  {
    name: "manage_alert",
    title: "Manage alert rules",
    description:
      "Create, update, or delete an incident/security alert rule (email, Slack destination, Discord, or webhook). Enforces SSRF target validation and never returns raw signing secrets.",
    requiredScopes: ["debugbundle:automation:write"],
    kind: "write",
    annotations: WRITE_DESTRUCTIVE_ANNOTATIONS,
    inputSchema: z
      .object({
        action: z.enum(["create", "update", "delete"]).describe("Action to perform"),
        projectId: customCatalogUuid.describe("Project UUID"),
        alertId: customCatalogUuid
          .optional()
          .describe("Alert rule UUID (required for update, delete)"),
        channel: z
          .enum(["email", "slack", "discord", "webhook"])
          .optional()
          .describe("Notification channel"),
        conditionType: z
          .enum([
            "new_incident",
            "incident_regressed",
            "error_spike",
            "severity_threshold",
            "regression_after_deploy",
            "security_finding"
          ])
          .optional()
          .describe("Trigger condition"),
        config: z
          .record(z.string(), z.unknown())
          .nullable()
          .optional()
          .describe("Channel configuration object (include channel when updating config)"),
        environments: z
          .array(z.string().min(1).max(100))
          .max(25)
          .optional()
          .describe("Optional environment filters"),
        serviceId: customCatalogUuid.nullable().optional().describe("Optional service UUID filter"),
        severityMin: customCatalogSeverityEnum
          .nullable()
          .optional()
          .describe("Optional minimum severity"),
        severityLifecycleScope: z
          .enum(["new_incident", "incident_regressed", "both"])
          .nullable()
          .optional()
          .describe("Lifecycle scope for severity_threshold"),
        cooldownSeconds: z
          .number()
          .int()
          .min(0)
          .max(604800)
          .optional()
          .describe("Cooldown window in seconds"),
        isEnabled: z.boolean().optional().describe("Whether the alert rule is active")
      })
      .strict()
  },
  {
    name: "manage_webhook",
    title: "Manage outbound webhooks",
    description:
      "Create, update, delete, test, or retry a delivery for a project webhook. Enforces SSRF URL validation and never exposes plaintext signing secrets.",
    requiredScopes: ["debugbundle:automation:write"],
    kind: "write",
    annotations: WRITE_DESTRUCTIVE_ANNOTATIONS,
    inputSchema: z
      .object({
        action: z
          .enum(["create", "update", "delete", "test", "retry_delivery"])
          .describe("Action to perform"),
        projectId: customCatalogUuid.describe("Project UUID"),
        webhookId: customCatalogUuid
          .optional()
          .describe("Webhook UUID (required for update, delete, test, retry_delivery)"),
        deliveryId: customCatalogUuid
          .optional()
          .describe("Webhook delivery UUID (required for retry_delivery)"),
        url: z.string().url().max(2000).optional().describe("Public HTTPS webhook URL"),
        events: z
          .array(webhookEventEnum)
          .min(1)
          .optional()
          .describe("Subscribed webhook event types"),
        filters: z.record(z.string(), z.unknown()).optional().describe("Optional event filters"),
        isEnabled: z.boolean().optional().describe("Whether the webhook is active"),
        testEventType: webhookEventEnum
          .optional()
          .describe("Event type to send for test action (default verification.passed)")
      })
      .strict()
  },
  {
    name: "manage_github_automation",
    title: "Manage GitHub dispatch automation",
    description:
      "Link or unlink a project's GitHub repository, create/update/delete GitHub dispatch rules (admin/owner), or retry a failed dispatch delivery (member+).",
    requiredScopes: ["debugbundle:automation:write"],
    kind: "write",
    annotations: WRITE_DESTRUCTIVE_ANNOTATIONS,
    inputSchema: z
      .object({
        action: z
          .enum([
            "set_repo",
            "remove_repo",
            "create_rule",
            "update_rule",
            "delete_rule",
            "retry_delivery"
          ])
          .describe("Action to perform"),
        projectId: customCatalogUuid.describe("Project UUID"),
        owner: z
          .string()
          .min(1)
          .max(120)
          .optional()
          .describe("GitHub repository owner (for set_repo)"),
        repo: z
          .string()
          .min(1)
          .max(120)
          .optional()
          .describe("GitHub repository name (for set_repo)"),
        ruleId: customCatalogUuid
          .optional()
          .describe("Dispatch rule UUID (for update_rule, delete_rule)"),
        deliveryId: customCatalogUuid
          .optional()
          .describe("Dispatch delivery UUID (for retry_delivery)"),
        rule: z.record(z.string(), z.unknown()).optional().describe("GitHub dispatch rule fields")
      })
      .strict()
  },
  {
    name: "manage_reports",
    title: "Manage Smart Reports and weekly improvement reviews",
    description:
      "Generate, cancel, or delete Smart Report runs, create/update/delete Smart Report definitions, or update weekly improvement review settings. Requires unscoped org access and admin/owner role.",
    requiredScopes: ["debugbundle:reports:write"],
    kind: "write",
    orgWideOnly: true,
    annotations: WRITE_DESTRUCTIVE_ANNOTATIONS,
    inputSchema: z
      .object({
        action: z
          .enum([
            "generate_run",
            "cancel_run",
            "delete_run",
            "create_definition",
            "update_definition",
            "delete_definition",
            "update_improvement_review_settings"
          ])
          .describe("Action to perform"),
        runId: customCatalogUuid
          .optional()
          .describe("Smart Report run UUID (for cancel_run, delete_run)"),
        definitionId: customCatalogUuid
          .optional()
          .describe("Smart Report definition UUID (for update/delete_definition)"),
        expectedVersion: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe("Optimistic concurrency version (for delete_definition)"),
        payload: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("Action payload (report run command, report definition, or review settings)")
      })
      .strict()
  }
] as const;
