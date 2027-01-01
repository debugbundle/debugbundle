import { randomUUID } from "node:crypto";

import {
  CustomMcpToolError,
  sanitizeHealthCheckUrl,
  type CustomHostedExtendedOperation
} from "../../../packages/mcp-core/src/index.js";
import {
  CapturePolicyUpdateSchema,
  CaptureRuleCreateSchema,
  CaptureRuleUpdateSchema,
  PublicStatusSettingsSchema,
  getCapturePolicyOverrides,
  getTierCapabilities,
  resolvePolicy
} from "../../../packages/shared-types/src/index.js";
import {
  AvailabilityCheckValidationError,
  CaptureRuleValidationError
} from "../../../packages/storage/src/index.js";
import { PublicStatusError } from "../../../packages/storage/src/public-status-store.js";

import { publicStatusUrl } from "./routes/public-status.js";
import { triggerBackgroundProjectFaviconFetch } from "./routes/project-icons.js";
import {
  AvailabilityCheckCreateBodySchema,
  AvailabilityCheckTestBodySchema,
  AvailabilityCheckUpdateBodySchema,
  CreateProjectBodySchema,
  UpdateProjectBodySchema
} from "./schemas.js";
import {
  auditCustomMcpAction,
  buildUrlHostMetadata,
  optBool,
  optNum,
  optStr,
  requireCustomProjectAccess,
  str,
  type CustomMcpOperationsDeps
} from "./custom-mcp-ops-context.js";

export function createCustomMcpMonitoringWriteOperations(
  deps: CustomMcpOperationsDeps
): Record<
  "manage_project" | "manage_capture" | "manage_health_check" | "manage_status_page",
  CustomHostedExtendedOperation
> {
  const { dependencies } = deps;

  return {
    async manage_project({ principal, input }) {
      const action = str(input, "action");
      const mgmt = dependencies.projectManagement;
      if (mgmt === undefined) {
        throw new CustomMcpToolError("custom_mcp_unavailable");
      }

      if (action === "create") {
        if (principal.allowedProjectIds !== undefined && principal.allowedProjectIds !== null) {
          throw new CustomMcpToolError(
            "custom_mcp_org_wide_scope_required",
            "Creating a project requires organization-wide access."
          );
        }
        if (
          deps.requestContext.memberTokenPolicy !== undefined &&
          !deps.requestContext.memberTokenPolicy.permissions.includes("organization:admin") &&
          !deps.requestContext.memberTokenPolicy.permissions.includes("project:admin")
        ) {
          throw new CustomMcpToolError("custom_mcp_forbidden");
        }
        if (
          deps.requestContext.memberRole !== "owner" &&
          deps.requestContext.memberRole !== "admin"
        ) {
          throw new CustomMcpToolError("custom_mcp_forbidden");
        }
        if (mgmt.createProjectForUser === undefined) {
          throw new CustomMcpToolError("custom_mcp_unavailable");
        }
        const parsed = CreateProjectBodySchema.safeParse({
          name: input["name"],
          slug: input["slug"],
          environment_default: optStr(input, "environmentDefault") ?? "production",
          ...(input["colorTag"] !== undefined ? { color_tag: input["colorTag"] } : {}),
          ...(input["websiteUrl"] !== undefined ? { website_url: input["websiteUrl"] } : {}),
          ...(input["weeklyReportTimezone"] !== undefined
            ? { weekly_report_timezone: input["weeklyReportTimezone"] }
            : {})
        });
        if (!parsed.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input");
        }
        const created = await mgmt.createProjectForUser({
          user_id: principal.userId,
          organization_id: principal.organizationId,
          name: parsed.data.name,
          slug: parsed.data.slug,
          environment_default: parsed.data.environment_default,
          color_tag: parsed.data.color_tag,
          ...(parsed.data.website_url === undefined
            ? {}
            : { website_url: parsed.data.website_url }),
          weekly_report_timezone: parsed.data.weekly_report_timezone,
          include_organization_grants: true
        });
        if (created === null) {
          throw new CustomMcpToolError("custom_mcp_project_slug_taken");
        }
        if (created.website_url) {
          triggerBackgroundProjectFaviconFetch(dependencies, {
            projectId: created.project_id,
            websiteUrl: created.website_url
          });
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: principal.organizationId,
          action: "project.create",
          targetType: "project",
          targetId: created.project_id,
          status: "success",
          tool: "manage_project",
          metadata: { slug: created.slug }
        });
        return { project: created };
      }

      if (action === "update") {
        const projectId = str(input, "projectId");
        const access = await requireCustomProjectAccess(
          deps,
          principal,
          projectId,
          "manage_settings"
        );
        if (mgmt.updateProjectForUser === undefined) {
          throw new CustomMcpToolError("custom_mcp_unavailable");
        }
        const candidate: Record<string, unknown> = {};
        if (input["name"] !== undefined) candidate["name"] = input["name"];
        if (input["slug"] !== undefined) candidate["slug"] = input["slug"];
        if (input["environmentDefault"] !== undefined) {
          candidate["environment_default"] = input["environmentDefault"];
        }
        if (input["colorTag"] !== undefined) candidate["color_tag"] = input["colorTag"];
        if (input["websiteUrl"] !== undefined) candidate["website_url"] = input["websiteUrl"];
        const parsed = UpdateProjectBodySchema.safeParse(candidate);
        if (!parsed.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input");
        }
        const updated = await mgmt.updateProjectForUser({
          user_id: principal.userId,
          project_id: projectId,
          include_organization_grants: true,
          ...(parsed.data.name === undefined ? {} : { name: parsed.data.name }),
          ...(parsed.data.slug === undefined ? {} : { slug: parsed.data.slug }),
          ...(parsed.data.environment_default === undefined
            ? {}
            : { environment_default: parsed.data.environment_default }),
          ...(parsed.data.color_tag === undefined ? {} : { color_tag: parsed.data.color_tag }),
          ...(parsed.data.website_url === undefined ? {} : { website_url: parsed.data.website_url })
        });
        if (updated === "slug_taken") {
          throw new CustomMcpToolError("custom_mcp_project_slug_taken");
        }
        if (updated === null) {
          throw new CustomMcpToolError("custom_mcp_project_not_found");
        }
        if (parsed.data.website_url !== undefined && updated.website_url) {
          triggerBackgroundProjectFaviconFetch(dependencies, {
            projectId: updated.project_id,
            websiteUrl: updated.website_url
          });
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "project.update",
          targetType: "project",
          targetId: projectId,
          status: "success",
          tool: "manage_project",
          metadata: { update_keys: Object.keys(parsed.data) }
        });
        return { project: updated };
      }

      throw new CustomMcpToolError("custom_mcp_invalid_input");
    },

    async manage_capture({ principal, input }) {
      const action = str(input, "action");
      const projectId = str(input, "projectId");
      const access = await requireCustomProjectAccess(
        deps,
        principal,
        projectId,
        "manage_settings"
      );

      if (action === "update_policy") {
        const parsed = CapturePolicyUpdateSchema.safeParse(input["policyUpdate"]);
        if (!parsed.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input", "Invalid policyUpdate payload.");
        }
        if (dependencies.capturePolicyManagement === undefined) {
          throw new CustomMcpToolError("custom_mcp_unavailable");
        }
        const record = await dependencies.capturePolicyManagement.upsertCapturePolicyForProject({
          organization_id: access.organization_id,
          project_id: projectId,
          update: parsed.data
        });
        if (record === null) {
          throw new CustomMcpToolError("custom_mcp_project_not_found");
        }
        const policy = resolvePolicy(record);
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "capture_policy.update",
          targetType: "capture_policy",
          targetId: projectId,
          status: "success",
          tool: "manage_capture",
          metadata: { update_keys: Object.keys(parsed.data), preset: policy.preset }
        });
        return {
          project_id: projectId,
          policy,
          overrides: getCapturePolicyOverrides(record)
        };
      }

      const rules = dependencies.captureRuleManagement;
      if (rules === undefined) {
        throw new CustomMcpToolError("custom_mcp_unavailable");
      }

      if (action === "create_rule") {
        const parsed = CaptureRuleCreateSchema.safeParse(input["rule"]);
        if (!parsed.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input", "Invalid capture rule payload.");
        }
        if (
          dependencies.captureRuleV2WritesEnabled === false &&
          (parsed.data.action === "threshold" ||
            parsed.data.action === "allow" ||
            parsed.data.matcher?.resource_urls !== undefined)
        ) {
          throw new CustomMcpToolError("custom_mcp_unavailable", "Capture rule v2 writes paused.");
        }
        try {
          const created = await rules.createCaptureRuleForProject({
            organization_id: access.organization_id,
            actor_user_id: principal.userId,
            project_id: projectId,
            id: randomUUID(),
            create: parsed.data
          });
          if (created === null) {
            throw new CustomMcpToolError("custom_mcp_project_not_found");
          }
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "capture_rule.create",
            targetType: "capture_rule",
            targetId: created.id,
            status: "success",
            tool: "manage_capture",
            metadata: { project_id: projectId, action: created.action }
          });
          return { rule: created };
        } catch (error) {
          if (error instanceof CaptureRuleValidationError) {
            throw new CustomMcpToolError("custom_mcp_invalid_input", error.message);
          }
          throw error;
        }
      }

      if (action === "update_rule") {
        const ruleId = str(input, "ruleId");
        const parsed = CaptureRuleUpdateSchema.safeParse(input["rule"]);
        if (!parsed.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input");
        }
        if (
          dependencies.captureRuleV2WritesEnabled === false &&
          (parsed.data.action === "threshold" ||
            parsed.data.action === "allow" ||
            parsed.data.matcher?.resource_urls !== undefined)
        ) {
          throw new CustomMcpToolError("custom_mcp_unavailable", "Capture rule v2 writes paused.");
        }
        try {
          const updated = await rules.updateCaptureRuleForProject({
            organization_id: access.organization_id,
            actor_user_id: principal.userId,
            project_id: projectId,
            rule_id: ruleId,
            update: parsed.data
          });
          if (updated === null) {
            throw new CustomMcpToolError("custom_mcp_not_found", "Capture rule not found.");
          }
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "capture_rule.update",
            targetType: "capture_rule",
            targetId: ruleId,
            status: "success",
            tool: "manage_capture",
            metadata: { project_id: projectId, update_keys: Object.keys(parsed.data) }
          });
          return { rule: updated };
        } catch (error) {
          if (error instanceof CaptureRuleValidationError) {
            throw new CustomMcpToolError("custom_mcp_invalid_input", error.message);
          }
          throw error;
        }
      }

      if (action === "delete_rule") {
        const ruleId = str(input, "ruleId");
        const deleted = await rules.deleteCaptureRuleForProject({
          organization_id: access.organization_id,
          actor_user_id: principal.userId,
          project_id: projectId,
          rule_id: ruleId
        });
        if (!deleted) {
          throw new CustomMcpToolError("custom_mcp_not_found", "Capture rule not found.");
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "capture_rule.delete",
          targetType: "capture_rule",
          targetId: ruleId,
          status: "success",
          tool: "manage_capture",
          metadata: { project_id: projectId }
        });
        return { deleted: true, rule_id: ruleId };
      }

      throw new CustomMcpToolError("custom_mcp_invalid_input");
    },

    async manage_health_check({ principal, input }) {
      const action = str(input, "action");
      const projectId = str(input, "projectId");
      const access = await requireCustomProjectAccess(
        deps,
        principal,
        projectId,
        "manage_settings"
      );
      const checks = dependencies.availabilityCheckManagement;
      if (checks === undefined) {
        throw new CustomMcpToolError("custom_mcp_unavailable");
      }

      const mapCheckOutput = (
        check: { url: string } & Record<string, unknown>
      ): Record<string, unknown> => ({
        ...check,
        display_url: sanitizeHealthCheckUrl(check.url)
      });

      if (action === "test") {
        const parsed = AvailabilityCheckTestBodySchema.safeParse({
          url: input["url"],
          ...(input["method"] !== undefined ? { method: input["method"] } : {}),
          ...(input["expectedStatusMin"] !== undefined
            ? { expected_status_min: input["expectedStatusMin"] }
            : {}),
          ...(input["expectedStatusMax"] !== undefined
            ? { expected_status_max: input["expectedStatusMax"] }
            : {}),
          ...(input["timeoutMs"] !== undefined ? { timeout_ms: input["timeoutMs"] } : {})
        });
        if (!parsed.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input");
        }
        try {
          const tested = await checks.testCheck(parsed.data);
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "availability_check.test",
            targetType: "availability_check",
            targetId: null,
            status: "success",
            tool: "manage_health_check",
            metadata: { project_id: projectId, ...buildUrlHostMetadata(parsed.data.url) }
          });
          return {
            display_url: sanitizeHealthCheckUrl(tested.normalized_url),
            result: {
              status: tested.result.status,
              http_status: tested.result.http_status,
              duration_ms: tested.result.duration_ms,
              error_kind: tested.result.error_kind,
              error_message: tested.result.error_message,
              checked_url_host: tested.result.checked_url_host,
              final_display_url: sanitizeHealthCheckUrl(tested.result.final_url),
              redirect_count: tested.result.redirect_count
            }
          };
        } catch (error) {
          if (error instanceof AvailabilityCheckValidationError) {
            throw new CustomMcpToolError("custom_mcp_target_blocked", error.message);
          }
          throw error;
        }
      }

      if (action === "create") {
        const parsed = AvailabilityCheckCreateBodySchema.safeParse({
          name: input["name"],
          url: input["url"],
          method: optStr(input, "method") ?? "GET",
          expected_status_min: optNum(input, "expectedStatusMin") ?? 200,
          expected_status_max: optNum(input, "expectedStatusMax") ?? 399,
          timeout_ms: optNum(input, "timeoutMs") ?? 2500,
          interval_seconds: optNum(input, "intervalSeconds") ?? 300,
          ...(input["failureThreshold"] !== undefined
            ? { failure_threshold: input["failureThreshold"] }
            : {}),
          recovery_threshold: optNum(input, "recoveryThreshold") ?? 2,
          ...(input["environment"] !== undefined && input["environment"] !== null
            ? { environment: input["environment"] }
            : {}),
          ...(input["serviceName"] !== undefined ? { service_name: input["serviceName"] } : {}),
          ...(input["incidentSeverity"] !== undefined
            ? { incident_severity: input["incidentSeverity"] }
            : {}),
          enabled: optBool(input, "enabled") ?? true
        });
        if (!parsed.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input");
        }
        if (
          parsed.data.incident_severity !== undefined &&
          dependencies.availabilitySeverityWritesEnabled === false
        ) {
          throw new CustomMcpToolError(
            "custom_mcp_unavailable",
            "Availability check severity customization is currently disabled."
          );
        }
        try {
          const created = await checks.createCheckForProjectInOrganization({
            organization_id: access.organization_id,
            project_id: projectId,
            created_by_user_id: principal.userId,
            name: parsed.data.name,
            url: parsed.data.url,
            method: parsed.data.method,
            expected_status_min: parsed.data.expected_status_min,
            expected_status_max: parsed.data.expected_status_max,
            timeout_ms: parsed.data.timeout_ms,
            interval_seconds: parsed.data.interval_seconds,
            failure_threshold:
              parsed.data.failure_threshold ??
              getTierCapabilities(access.organization_plan)
                .availability_check_recommended_failure_threshold,
            recovery_threshold: parsed.data.recovery_threshold,
            enabled: parsed.data.enabled,
            ...(dependencies.availabilitySeverityWritesEnabled === false
              ? { incident_severity: "high" as const }
              : parsed.data.incident_severity === undefined
                ? {}
                : { incident_severity: parsed.data.incident_severity }),
            ...(parsed.data.environment === undefined
              ? {}
              : { environment: parsed.data.environment }),
            ...(parsed.data.service_name === undefined
              ? {}
              : { service_name: parsed.data.service_name }),
            now: new Date().toISOString()
          });
          if (typeof created === "string") {
            throw new CustomMcpToolError(`custom_mcp_availability_check_${created}`);
          }
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "availability_check.create",
            targetType: "availability_check",
            targetId: created.check_id,
            status: "success",
            tool: "manage_health_check",
            metadata: { project_id: projectId, ...buildUrlHostMetadata(created.url) }
          });
          return {
            check: mapCheckOutput(created as unknown as { url: string } & Record<string, unknown>)
          };
        } catch (error) {
          if (error instanceof AvailabilityCheckValidationError) {
            throw new CustomMcpToolError("custom_mcp_target_blocked", error.message);
          }
          throw error;
        }
      }

      if (action === "update") {
        const checkId = str(input, "checkId");
        const candidate: Record<string, unknown> = {};
        if (input["name"] !== undefined) candidate["name"] = input["name"];
        if (input["url"] !== undefined) candidate["url"] = input["url"];
        if (input["method"] !== undefined) candidate["method"] = input["method"];
        if (input["expectedStatusMin"] !== undefined) {
          candidate["expected_status_min"] = input["expectedStatusMin"];
        }
        if (input["expectedStatusMax"] !== undefined) {
          candidate["expected_status_max"] = input["expectedStatusMax"];
        }
        if (input["timeoutMs"] !== undefined) candidate["timeout_ms"] = input["timeoutMs"];
        if (input["intervalSeconds"] !== undefined) {
          candidate["interval_seconds"] = input["intervalSeconds"];
        }
        if (input["failureThreshold"] !== undefined) {
          candidate["failure_threshold"] = input["failureThreshold"];
        }
        if (input["recoveryThreshold"] !== undefined) {
          candidate["recovery_threshold"] = input["recoveryThreshold"];
        }
        if (input["environment"] !== undefined) candidate["environment"] = input["environment"];
        if (input["serviceName"] !== undefined) candidate["service_name"] = input["serviceName"];
        if (input["incidentSeverity"] !== undefined) {
          candidate["incident_severity"] = input["incidentSeverity"];
        }
        if (input["enabled"] !== undefined) candidate["enabled"] = input["enabled"];
        const parsed = AvailabilityCheckUpdateBodySchema.safeParse(candidate);
        if (!parsed.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input");
        }
        if (
          parsed.data.incident_severity !== undefined &&
          dependencies.availabilitySeverityWritesEnabled === false
        ) {
          throw new CustomMcpToolError(
            "custom_mcp_unavailable",
            "Availability check severity customization is currently disabled."
          );
        }
        try {
          const updated = await checks.updateCheckForProjectInOrganization({
            actor_user_id: principal.userId,
            organization_id: access.organization_id,
            project_id: projectId,
            check_id: checkId,
            ...(parsed.data.name === undefined ? {} : { name: parsed.data.name }),
            ...(parsed.data.url === undefined ? {} : { url: parsed.data.url }),
            ...(parsed.data.method === undefined ? {} : { method: parsed.data.method }),
            ...(parsed.data.expected_status_min === undefined
              ? {}
              : { expected_status_min: parsed.data.expected_status_min }),
            ...(parsed.data.expected_status_max === undefined
              ? {}
              : { expected_status_max: parsed.data.expected_status_max }),
            ...(parsed.data.timeout_ms === undefined ? {} : { timeout_ms: parsed.data.timeout_ms }),
            ...(parsed.data.interval_seconds === undefined
              ? {}
              : { interval_seconds: parsed.data.interval_seconds }),
            ...(parsed.data.failure_threshold === undefined
              ? {}
              : { failure_threshold: parsed.data.failure_threshold }),
            ...(parsed.data.recovery_threshold === undefined
              ? {}
              : { recovery_threshold: parsed.data.recovery_threshold }),
            ...(parsed.data.environment === undefined
              ? {}
              : { environment: parsed.data.environment }),
            ...(parsed.data.service_name === undefined
              ? {}
              : { service_name: parsed.data.service_name }),
            ...(parsed.data.incident_severity === undefined
              ? {}
              : { incident_severity: parsed.data.incident_severity }),
            ...(parsed.data.enabled === undefined ? {} : { enabled: parsed.data.enabled }),
            now: new Date().toISOString()
          });
          if (typeof updated === "string") {
            throw new CustomMcpToolError(`custom_mcp_availability_check_${updated}`);
          }
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "availability_check.update",
            targetType: "availability_check",
            targetId: checkId,
            status: "success",
            tool: "manage_health_check",
            metadata: { project_id: projectId, update_keys: Object.keys(parsed.data) }
          });
          return {
            check: mapCheckOutput(updated as unknown as { url: string } & Record<string, unknown>)
          };
        } catch (error) {
          if (error instanceof AvailabilityCheckValidationError) {
            throw new CustomMcpToolError("custom_mcp_target_blocked", error.message);
          }
          throw error;
        }
      }

      if (action === "delete") {
        const checkId = str(input, "checkId");
        const deleted = await checks.deleteCheckForProjectInOrganization({
          actor_user_id: principal.userId,
          organization_id: access.organization_id,
          project_id: projectId,
          check_id: checkId,
          deleted_at: new Date().toISOString()
        });
        if (!deleted) {
          throw new CustomMcpToolError("custom_mcp_not_found", "Health check not found.");
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "availability_check.delete",
          targetType: "availability_check",
          targetId: checkId,
          status: "success",
          tool: "manage_health_check",
          metadata: { project_id: projectId }
        });
        return { deleted: true, check_id: checkId };
      }

      throw new CustomMcpToolError("custom_mcp_invalid_input");
    },

    async manage_status_page({ principal, input }) {
      const projectId = str(input, "projectId");
      const access = await requireCustomProjectAccess(
        deps,
        principal,
        projectId,
        "manage_settings",
        {
          allowConsolidatedWrite: true
        }
      );
      if (access.effective_role !== "owner") {
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "public_status_page.update",
          targetType: "project",
          targetId: projectId,
          status: "failure",
          tool: "manage_status_page",
          metadata: { reason: "owner_required" }
        });
        throw new CustomMcpToolError(
          "custom_mcp_forbidden",
          "Only the project owner can configure public status pages."
        );
      }
      const store = dependencies.publicStatusPages;
      if (store === undefined) {
        throw new CustomMcpToolError("custom_mcp_unavailable");
      }
      const parsed = PublicStatusSettingsSchema.safeParse({
        title: input["title"],
        enabled: input["enabled"],
        projects: input["projects"]
      });
      if (!parsed.success) {
        throw new CustomMcpToolError("custom_mcp_invalid_input");
      }
      try {
        const saved = await store.saveSettings(
          {
            project_id: projectId,
            organization_id: access.organization_id,
            owner_user_id: principal.userId
          },
          parsed.data
        );
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "public_status_page.update",
          targetType: "project",
          targetId: projectId,
          status: "success",
          tool: "manage_status_page",
          metadata: {
            enabled: parsed.data.enabled,
            project_count: parsed.data.projects.length
          }
        });
        return {
          public_id: saved.public_id,
          public_url:
            saved.public_id === null
              ? null
              : publicStatusUrl(
                  dependencies.publicStatusBaseUrl ?? `${deps.dashboardBaseUrl}/status`,
                  saved.public_id
                ),
          settings: saved.settings
        };
      } catch (error) {
        if (error instanceof PublicStatusError) {
          throw new CustomMcpToolError(
            error.code === "not_found"
              ? "custom_mcp_not_found"
              : "custom_mcp_invalid_status_selection"
          );
        }
        throw error;
      }
    }
  };
}
