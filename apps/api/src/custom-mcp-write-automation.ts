import { randomBytes } from "node:crypto";

import {
  CustomMcpToolError,
  type CustomHostedExtendedOperation
} from "../../../packages/mcp-core/src/index.js";
import { getTierCapabilities } from "../../../packages/shared-types/src/index.js";
import { assertAlertOutboundTarget } from "../../../packages/storage/src/alert-outbound-guard.js";
import type { WebhookFilters } from "../../../packages/storage/src/index.js";
import { WebhookMonthlyAllowanceError } from "../../../packages/storage/src/webhook-delivery-admission.js";

import { GitHubApiError } from "./github-app.js";
import {
  CreateAlertBodySchema,
  CreateWebhookBodySchema,
  GitHubDispatchRuleBodySchema,
  GitHubProjectRepoBodySchema,
  UpdateAlertBodySchema,
  UpdateGitHubDispatchRuleBodySchema,
  UpdateWebhookBodySchema,
  WebhookTestBodySchema
} from "./schemas.js";
import {
  auditCustomMcpAction,
  buildUrlHostMetadata,
  requireCustomProjectAccess,
  str,
  type CustomMcpOperationsDeps
} from "./custom-mcp-ops-context.js";

function assertSafeOutboundUrl(url: string): void {
  try {
    assertAlertOutboundTarget(url);
  } catch {
    throw new CustomMcpToolError(
      "custom_mcp_target_blocked",
      "Outbound URL failed SSRF validation. Use a public HTTPS endpoint."
    );
  }
}

function assertSafeAlertConfig(config: Record<string, unknown> | null | undefined): void {
  if (config === null || config === undefined) return;
  // Validate outbound URL keys even when channel is omitted during partial updates.
  for (const key of ["target_url", "webhook_url"] as const) {
    const target = config[key];
    if (typeof target === "string") {
      assertSafeOutboundUrl(target);
    }
  }
}

function normalizeWebhookFilters(filters: {
  environment?: string[] | undefined;
  service?: string[] | undefined;
  severity_min?: "low" | "medium" | "high" | "critical" | undefined;
  bundle_type?: Array<"failure" | "improvement"> | undefined;
  verification?: boolean | undefined;
}): WebhookFilters {
  const normalized: WebhookFilters = {};
  if (filters.environment !== undefined) normalized.environment = filters.environment;
  if (filters.service !== undefined) normalized.service = filters.service;
  if (filters.severity_min !== undefined) normalized.severity_min = filters.severity_min;
  if (filters.bundle_type !== undefined) normalized.bundle_type = filters.bundle_type;
  if (filters.verification !== undefined) normalized.verification = filters.verification;
  return normalized;
}

export function createCustomMcpAutomationWriteOperations(
  deps: CustomMcpOperationsDeps
): Record<
  "manage_alert" | "manage_webhook" | "manage_github_automation",
  CustomHostedExtendedOperation
> {
  const { dependencies } = deps;

  return {
    async manage_alert({ principal, input }) {
      const action = str(input, "action");
      const projectId = str(input, "projectId");
      const access = await requireCustomProjectAccess(deps, principal, projectId, "write");
      const alerts = dependencies.alertManagement;
      if (alerts === undefined) {
        throw new CustomMcpToolError("custom_mcp_unavailable");
      }

      const verifySlackDestination = async (
        config: Record<string, unknown> | null | undefined
      ): Promise<void> => {
        if (config === null || config === undefined) return;
        const slackDestId = config["slack_destination_id"];
        if (typeof slackDestId !== "string") return;
        if (!getTierCapabilities(access.organization_plan).slack_integration) {
          throw new CustomMcpToolError("custom_mcp_upgrade_required");
        }
        const dest = await dependencies.slackManagement?.getSlackDestinationForOrganization({
          organization_id: access.organization_id,
          slack_destination_id: slackDestId
        });
        if (dest === null || dest === undefined) {
          throw new CustomMcpToolError("custom_mcp_slack_destination_not_found");
        }
      };

      if (action === "create") {
        const parsed = CreateAlertBodySchema.safeParse({
          project_id: projectId,
          channel: input["channel"],
          condition_type: input["conditionType"],
          config: input["config"],
          ...(input["environments"] !== undefined ? { environments: input["environments"] } : {}),
          ...(input["serviceId"] !== undefined && input["serviceId"] !== null
            ? { service_id: input["serviceId"] }
            : {}),
          ...(input["severityMin"] !== undefined && input["severityMin"] !== null
            ? { severity_min: input["severityMin"] }
            : {}),
          ...(input["severityLifecycleScope"] !== undefined &&
          input["severityLifecycleScope"] !== null
            ? { severity_lifecycle_scope: input["severityLifecycleScope"] }
            : {}),
          ...(input["cooldownSeconds"] !== undefined
            ? { cooldown_seconds: input["cooldownSeconds"] }
            : {}),
          ...(input["isEnabled"] !== undefined ? { is_enabled: input["isEnabled"] } : {})
        });
        if (!parsed.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input");
        }
        if (
          parsed.data.environments !== undefined &&
          parsed.data.environments.length > 0 &&
          dependencies.alertEnvironmentWritesEnabled === false
        ) {
          throw new CustomMcpToolError(
            "custom_mcp_unavailable",
            "Alert environment filters are currently disabled."
          );
        }
        assertSafeAlertConfig(parsed.data.config);
        await verifySlackDestination(parsed.data.config);

        const created = await alerts.createAlertForOrganization({
          organization_id: access.organization_id,
          project_id: projectId,
          created_by_user_id: principal.userId,
          channel: parsed.data.channel,
          condition_type: parsed.data.condition_type,
          cooldown_seconds: parsed.data.cooldown_seconds,
          config: parsed.data.config,
          is_enabled: parsed.data.is_enabled,
          ...(parsed.data.environments !== undefined
            ? { environments: [...new Set(parsed.data.environments)] }
            : {}),
          ...(parsed.data.service_id === undefined ? {} : { service_id: parsed.data.service_id }),
          ...(parsed.data.severity_min === undefined
            ? {}
            : { severity_min: parsed.data.severity_min }),
          ...(parsed.data.severity_lifecycle_scope !== undefined
            ? { severity_lifecycle_scope: parsed.data.severity_lifecycle_scope }
            : parsed.data.condition_type === "severity_threshold"
              ? { severity_lifecycle_scope: "both" as const }
              : {})
        });
        if (created === null) {
          throw new CustomMcpToolError("custom_mcp_project_not_found");
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "alert.create",
          targetType: "alert",
          targetId: created.alert_id,
          status: "success",
          tool: "manage_alert",
          metadata: { project_id: projectId, channel: created.channel }
        });
        return { alert: created };
      }

      if (action === "update") {
        const alertId = str(input, "alertId");
        const candidate: Record<string, unknown> = {};
        if (input["channel"] !== undefined) candidate["channel"] = input["channel"];
        if (input["conditionType"] !== undefined)
          candidate["condition_type"] = input["conditionType"];
        if (input["config"] !== undefined) candidate["config"] = input["config"];
        if (input["environments"] !== undefined) candidate["environments"] = input["environments"];
        if (input["serviceId"] !== undefined) candidate["service_id"] = input["serviceId"];
        if (input["severityMin"] !== undefined) candidate["severity_min"] = input["severityMin"];
        if (input["severityLifecycleScope"] !== undefined) {
          candidate["severity_lifecycle_scope"] = input["severityLifecycleScope"];
        }
        if (input["cooldownSeconds"] !== undefined) {
          candidate["cooldown_seconds"] = input["cooldownSeconds"];
        }
        if (input["isEnabled"] !== undefined) candidate["is_enabled"] = input["isEnabled"];

        const parsed = UpdateAlertBodySchema.safeParse(candidate);
        if (!parsed.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input");
        }
        if (
          parsed.data.environments !== undefined &&
          parsed.data.environments.length > 0 &&
          dependencies.alertEnvironmentWritesEnabled === false
        ) {
          throw new CustomMcpToolError(
            "custom_mcp_unavailable",
            "Alert environment filters are currently disabled."
          );
        }
        const config =
          "config" in parsed.data && parsed.data.config !== undefined
            ? (parsed.data.config as Record<string, unknown> | null)
            : undefined;
        assertSafeAlertConfig(config);
        await verifySlackDestination(config);

        const updated = await alerts.updateAlertForOrganization({
          organization_id: access.organization_id,
          alert_id: alertId,
          project_id: projectId,
          actor_user_id: principal.userId,
          actor_role: access.effective_role,
          ...(parsed.data.channel === undefined ? {} : { channel: parsed.data.channel }),
          ...(parsed.data.condition_type === undefined
            ? {}
            : { condition_type: parsed.data.condition_type }),
          ...(config === undefined ? {} : { config }),
          ...(parsed.data.environments === undefined
            ? {}
            : { environments: [...new Set(parsed.data.environments)] }),
          ...(parsed.data.service_id === undefined ? {} : { service_id: parsed.data.service_id }),
          ...(parsed.data.severity_min === undefined
            ? {}
            : { severity_min: parsed.data.severity_min }),
          ...(parsed.data.severity_lifecycle_scope === undefined
            ? {}
            : { severity_lifecycle_scope: parsed.data.severity_lifecycle_scope }),
          ...(parsed.data.cooldown_seconds === undefined
            ? {}
            : { cooldown_seconds: parsed.data.cooldown_seconds }),
          ...(parsed.data.is_enabled === undefined ? {} : { is_enabled: parsed.data.is_enabled })
        });
        if (updated === null) {
          throw new CustomMcpToolError(
            "custom_mcp_not_found",
            "Alert not found or permission denied."
          );
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "alert.update",
          targetType: "alert",
          targetId: alertId,
          status: "success",
          tool: "manage_alert",
          metadata: { project_id: projectId, update_keys: Object.keys(parsed.data) }
        });
        return { alert: updated };
      }

      if (action === "delete") {
        const alertId = str(input, "alertId");
        const deleted = await alerts.deleteAlertForOrganization({
          organization_id: access.organization_id,
          project_id: projectId,
          alert_id: alertId,
          actor_user_id: principal.userId,
          actor_role: access.effective_role
        });
        if (deleted === null) {
          throw new CustomMcpToolError(
            "custom_mcp_not_found",
            "Alert not found or permission denied."
          );
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "alert.delete",
          targetType: "alert",
          targetId: alertId,
          status: "success",
          tool: "manage_alert",
          metadata: { project_id: projectId }
        });
        return { deleted: true, alert_id: alertId };
      }

      throw new CustomMcpToolError("custom_mcp_invalid_input");
    },

    async manage_webhook({ principal, input }) {
      const action = str(input, "action");
      const projectId = str(input, "projectId");
      const access = await requireCustomProjectAccess(deps, principal, projectId, "write");
      const mgmt = dependencies.webhookManagement;
      if (mgmt === undefined) {
        throw new CustomMcpToolError("custom_mcp_unavailable");
      }

      if (action === "create") {
        const parsed = CreateWebhookBodySchema.safeParse({
          project_id: projectId,
          url: input["url"],
          events: input["events"],
          ...(input["filters"] !== undefined ? { filters: input["filters"] } : {}),
          ...(input["isEnabled"] !== undefined ? { is_enabled: input["isEnabled"] } : {})
        });
        if (!parsed.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input");
        }
        assertSafeOutboundUrl(parsed.data.url);
        const signingSecret = `dbundle_whsec_${randomBytes(24).toString("hex")}`;
        const webhook = await mgmt.createWebhookForOrganization({
          organization_id: access.organization_id,
          project_id: projectId,
          created_by_user_id: principal.userId,
          url: parsed.data.url,
          signing_secret: signingSecret,
          events: parsed.data.events,
          filters: normalizeWebhookFilters(parsed.data.filters),
          is_enabled: parsed.data.is_enabled
        });
        if (webhook === null) {
          throw new CustomMcpToolError("custom_mcp_project_not_found");
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "webhook.create",
          targetType: "webhook",
          targetId: webhook.webhook_id,
          status: "success",
          tool: "manage_webhook",
          metadata: {
            project_id: projectId,
            event_count: webhook.events.length,
            ...buildUrlHostMetadata(parsed.data.url)
          }
        });
        // Never emit plaintext signing_secret into remote LLM transcripts (SEC-23a).
        return {
          webhook,
          signing_secret_configured: true,
          note: "Webhook created. Rotate or view signing secrets in the DebugBundle dashboard."
        };
      }

      if (action === "update") {
        const webhookId = str(input, "webhookId");
        const candidate: Record<string, unknown> = {};
        if (input["url"] !== undefined) candidate["url"] = input["url"];
        if (input["events"] !== undefined) candidate["events"] = input["events"];
        if (input["filters"] !== undefined) candidate["filters"] = input["filters"];
        if (input["isEnabled"] !== undefined) candidate["is_enabled"] = input["isEnabled"];
        const parsed = UpdateWebhookBodySchema.safeParse(candidate);
        if (!parsed.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input");
        }
        if (parsed.data.url !== undefined) {
          assertSafeOutboundUrl(parsed.data.url);
        }
        const updated = await mgmt.updateWebhookForOrganization({
          organization_id: access.organization_id,
          project_id: projectId,
          webhook_id: webhookId,
          actor_user_id: principal.userId,
          actor_role: access.effective_role,
          ...(parsed.data.url === undefined ? {} : { url: parsed.data.url }),
          ...(parsed.data.events === undefined ? {} : { events: parsed.data.events }),
          ...(parsed.data.filters === undefined
            ? {}
            : { filters: normalizeWebhookFilters(parsed.data.filters) }),
          ...(parsed.data.is_enabled === undefined ? {} : { is_enabled: parsed.data.is_enabled })
        });
        if (updated === null) {
          throw new CustomMcpToolError(
            "custom_mcp_not_found",
            "Webhook not found or permission denied."
          );
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "webhook.update",
          targetType: "webhook",
          targetId: webhookId,
          status: "success",
          tool: "manage_webhook",
          metadata: { project_id: projectId, update_keys: Object.keys(parsed.data) }
        });
        return { webhook: updated };
      }

      if (action === "delete") {
        const webhookId = str(input, "webhookId");
        const deleted = await mgmt.deleteWebhookForOrganization({
          organization_id: access.organization_id,
          project_id: projectId,
          webhook_id: webhookId,
          actor_user_id: principal.userId,
          actor_role: access.effective_role
        });
        if (deleted === null) {
          throw new CustomMcpToolError(
            "custom_mcp_not_found",
            "Webhook not found or permission denied."
          );
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "webhook.delete",
          targetType: "webhook",
          targetId: webhookId,
          status: "success",
          tool: "manage_webhook",
          metadata: { project_id: projectId }
        });
        return { deleted: true, webhook_id: webhookId };
      }

      if (action === "test") {
        const webhookId = str(input, "webhookId");
        if (dependencies.webhookTesting === undefined) {
          throw new CustomMcpToolError("custom_mcp_unavailable");
        }
        const parsed = WebhookTestBodySchema.safeParse({
          ...(input["testEventType"] !== undefined ? { event_type: input["testEventType"] } : {})
        });
        if (!parsed.success) throw new CustomMcpToolError("custom_mcp_invalid_input");
        if (
          !dependencies.webhookTesting.enforcesMonthlyAllowance &&
          dependencies.billingManagement !== undefined
        ) {
          const summary = await dependencies.billingManagement.getBillingSummaryForOrganization({
            organization_id: access.organization_id,
            now: new Date().toISOString()
          });
          const allowance = summary?.allowances.monthly_webhook_deliveries;
          if (summary !== null && allowance !== undefined && allowance.used >= allowance.limit) {
            throw new CustomMcpToolError("custom_mcp_monthly_quota_exceeded");
          }
        }
        try {
          const delivery = await dependencies.webhookTesting.triggerTestDelivery({
            organization_id: access.organization_id,
            project_id: projectId,
            webhook_id: webhookId,
            event_type: parsed.data.event_type,
            actor_user_id: principal.userId,
            actor_role: access.effective_role
          });
          if (delivery === null) {
            throw new CustomMcpToolError("custom_mcp_not_found");
          }
          const publicDelivery = { ...delivery };
          delete publicDelivery.monthly_allowance;
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "webhook.test",
            targetType: "webhook",
            targetId: webhookId,
            status: "success",
            tool: "manage_webhook",
            metadata: { project_id: projectId, event_type: parsed.data.event_type }
          });
          return { delivery: publicDelivery };
        } catch (error) {
          if (error instanceof WebhookMonthlyAllowanceError) {
            throw new CustomMcpToolError("custom_mcp_monthly_quota_exceeded");
          }
          throw error;
        }
      }

      if (action === "retry_delivery") {
        const webhookId = str(input, "webhookId");
        const deliveryId = str(input, "deliveryId");
        if (dependencies.webhookDelivery.retryDeliveryForOrganization === undefined) {
          throw new CustomMcpToolError("custom_mcp_unavailable");
        }
        const delivery = await dependencies.webhookDelivery.retryDeliveryForOrganization({
          organization_id: access.organization_id,
          project_id: projectId,
          webhook_id: webhookId,
          delivery_id: deliveryId,
          actor_user_id: principal.userId,
          actor_role: access.effective_role
        });
        if (delivery === null) {
          throw new CustomMcpToolError("custom_mcp_not_found");
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "webhook_delivery.retry",
          targetType: "webhook_delivery",
          targetId: deliveryId,
          status: "success",
          tool: "manage_webhook",
          metadata: { project_id: projectId, webhook_id: webhookId }
        });
        return { delivery };
      }

      throw new CustomMcpToolError("custom_mcp_invalid_input");
    },

    async manage_github_automation({ principal, input }) {
      const action = str(input, "action");
      const projectId = str(input, "projectId");
      const requiredAction = action === "retry_delivery" ? "write" : "manage_integrations";
      const access = await requireCustomProjectAccess(deps, principal, projectId, requiredAction, {
        allowConsolidatedWrite: action === "set_repo" || action === "remove_repo"
      });
      const gh = dependencies.githubManagement;
      if (gh === undefined) {
        throw new CustomMcpToolError(
          "custom_mcp_unavailable",
          "GitHub integration is not configured."
        );
      }
      if (
        action !== "remove_repo" &&
        !getTierCapabilities(access.organization_plan).github_automation
      ) {
        throw new CustomMcpToolError("custom_mcp_upgrade_required");
      }

      try {
        if (action === "set_repo") {
          const parsed = GitHubProjectRepoBodySchema.safeParse({
            owner: input["owner"],
            repo: input["repo"]
          });
          if (!parsed.success) throw new CustomMcpToolError("custom_mcp_invalid_input");
          const result = await gh.setProjectRepoForOrganization({
            organization_id: access.organization_id,
            project_id: projectId,
            created_by_user_id: principal.userId,
            owner: parsed.data.owner,
            repo: parsed.data.repo
          });
          if (typeof result === "string") {
            throw new CustomMcpToolError(`custom_mcp_github_${result}`);
          }
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "github.repo.set",
            targetType: "project",
            targetId: projectId,
            status: "success",
            tool: "manage_github_automation",
            metadata: { owner: parsed.data.owner, repo: parsed.data.repo }
          });
          return { repo: result };
        }

        if (action === "remove_repo") {
          const removed = await gh.removeProjectRepoForOrganization({
            organization_id: access.organization_id,
            actor_user_id: principal.userId,
            project_id: projectId
          });
          if (!removed) throw new CustomMcpToolError("custom_mcp_not_found");
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "github.repo.remove",
            targetType: "project",
            targetId: projectId,
            status: "success",
            tool: "manage_github_automation"
          });
          return { removed: true, project_id: projectId };
        }

        if (action === "create_rule") {
          const parsed = GitHubDispatchRuleBodySchema.safeParse(input["rule"]);
          if (!parsed.success) throw new CustomMcpToolError("custom_mcp_invalid_input");
          const created = await gh.createProjectRuleForOrganization({
            organization_id: access.organization_id,
            project_id: projectId,
            created_by_user_id: principal.userId,
            ...parsed.data
          });
          if (typeof created === "string") {
            throw new CustomMcpToolError(`custom_mcp_github_${created}`);
          }
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "github.rule.create",
            targetType: "github_dispatch_rule",
            targetId: created.rule_id,
            status: "success",
            tool: "manage_github_automation",
            metadata: { project_id: projectId }
          });
          return { rule: created };
        }

        if (action === "update_rule") {
          const ruleId = str(input, "ruleId");
          const parsed = UpdateGitHubDispatchRuleBodySchema.safeParse(input["rule"]);
          if (!parsed.success) throw new CustomMcpToolError("custom_mcp_invalid_input");
          const updated = await gh.updateProjectRuleForOrganization({
            organization_id: access.organization_id,
            project_id: projectId,
            rule_id: ruleId,
            actor_user_id: principal.userId,
            actor_role: access.effective_role,
            ...(parsed.data.name === undefined ? {} : { name: parsed.data.name }),
            ...(parsed.data.enabled === undefined ? {} : { enabled: parsed.data.enabled }),
            ...(parsed.data.event_types === undefined
              ? {}
              : { event_types: parsed.data.event_types }),
            ...(parsed.data.environments === undefined
              ? {}
              : { environments: parsed.data.environments }),
            ...(parsed.data.services === undefined ? {} : { services: parsed.data.services }),
            ...(parsed.data.severity_min === undefined
              ? {}
              : { severity_min: parsed.data.severity_min }),
            ...(parsed.data.bundle_type === undefined
              ? {}
              : { bundle_type: parsed.data.bundle_type }),
            ...(parsed.data.incident_status === undefined
              ? {}
              : { incident_status: parsed.data.incident_status }),
            ...(parsed.data.cooldown_seconds === undefined
              ? {}
              : { cooldown_seconds: parsed.data.cooldown_seconds })
          });
          if (typeof updated === "string") {
            throw new CustomMcpToolError(`custom_mcp_github_${updated}`);
          }
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "github.rule.update",
            targetType: "github_dispatch_rule",
            targetId: ruleId,
            status: "success",
            tool: "manage_github_automation",
            metadata: { project_id: projectId }
          });
          return { rule: updated };
        }

        if (action === "delete_rule") {
          const ruleId = str(input, "ruleId");
          const deleted = await gh.deleteProjectRuleForOrganization({
            organization_id: access.organization_id,
            project_id: projectId,
            rule_id: ruleId,
            actor_user_id: principal.userId,
            actor_role: access.effective_role
          });
          if (!deleted) throw new CustomMcpToolError("custom_mcp_not_found");
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "github.rule.delete",
            targetType: "github_dispatch_rule",
            targetId: ruleId,
            status: "success",
            tool: "manage_github_automation",
            metadata: { project_id: projectId }
          });
          return { deleted: true, rule_id: ruleId };
        }

        if (action === "retry_delivery") {
          const deliveryId = str(input, "deliveryId");
          const retried = await gh.retryProjectDeliveryForOrganization({
            organization_id: access.organization_id,
            project_id: projectId,
            delivery_id: deliveryId,
            actor_user_id: principal.userId,
            actor_role: access.effective_role
          });
          if (typeof retried === "string") {
            throw new CustomMcpToolError(`custom_mcp_github_${retried}`);
          }
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "github.delivery.retry",
            targetType: "github_dispatch_delivery",
            targetId: deliveryId,
            status: "success",
            tool: "manage_github_automation",
            metadata: { project_id: projectId }
          });
          return { delivery: retried };
        }

        throw new CustomMcpToolError("custom_mcp_invalid_input");
      } catch (error) {
        if (error instanceof GitHubApiError) {
          throw new CustomMcpToolError("custom_mcp_github_unavailable");
        }
        throw error;
      }
    }
  };
}
