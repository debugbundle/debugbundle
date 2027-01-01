import {
  CustomMcpToolError,
  type CustomHostedExtendedOperation
} from "../../../packages/mcp-core/src/index.js";
import { ReviewSettingsCommandSchema } from "../../../packages/smart-improvements/src/review-contract.js";
import { CreateReportRequestSchema } from "../../../packages/smart-reports/src/report-api-contract.js";
import { ReplaceReportDefinitionSchema } from "../../../packages/smart-reports/src/report-definition.js";
import { SmartReportError } from "../../../packages/smart-reports/src/report-errors.js";
import { ReportRunCommandSchema } from "../../../packages/smart-reports/src/report-run.js";

import {
  auditCustomMcpAction,
  requireCustomJobInitiator,
  str,
  type CustomMcpOperationsDeps
} from "./custom-mcp-ops-context.js";

function mapSmartReportError(error: unknown): never {
  if (error instanceof SmartReportError) {
    throw new CustomMcpToolError(`custom_mcp_${error.code}`);
  }
  throw error;
}

export function createCustomMcpReportWriteOperations(
  deps: CustomMcpOperationsDeps
): Record<"manage_reports", CustomHostedExtendedOperation> {
  const { dependencies } = deps;

  return {
    async manage_reports({ principal, input }) {
      const action = str(input, "action");
      const initiator = requireCustomJobInitiator(deps, principal);
      const actor = { organization_id: principal.organizationId, initiator };
      const payload =
        typeof input["payload"] === "object" && input["payload"] !== null
          ? (input["payload"] as Record<string, unknown>)
          : {};

      try {
        if (action === "generate_run") {
          if (
            dependencies.reportRuns === undefined ||
            dependencies.reportGenerationEnabled === false
          ) {
            throw new CustomMcpToolError(
              "custom_mcp_unavailable",
              "Smart Reports are unavailable."
            );
          }
          const parsed = ReportRunCommandSchema.safeParse({
            ...payload,
            expected_organization_id: principal.organizationId
          });
          if (!parsed.success) throw new CustomMcpToolError("custom_mcp_invalid_input");
          const run = await dependencies.reportRuns.admission.admit({
            ...parsed.data,
            ...actor,
            kind: parsed.data.regenerate_from_run_id === undefined ? "manual" : "regeneration"
          });
          await auditCustomMcpAction(deps, principal, {
            organizationId: principal.organizationId,
            action: "report.generate",
            targetType: "report_run",
            targetId: run.id,
            status: "success",
            tool: "manage_reports"
          });
          return { run };
        }

        if (action === "cancel_run" || action === "delete_run") {
          const runId = str(input, "runId");
          if (dependencies.reportRuns === undefined) {
            throw new CustomMcpToolError("custom_mcp_unavailable");
          }
          if (action === "cancel_run") {
            const run = await dependencies.reportRuns.management.cancel({ ...actor, id: runId });
            await auditCustomMcpAction(deps, principal, {
              organizationId: principal.organizationId,
              action: "report.cancel",
              targetType: "report_run",
              targetId: runId,
              status: "success",
              tool: "manage_reports"
            });
            return { run };
          }
          await dependencies.reportRuns.management.remove({ ...actor, id: runId });
          await auditCustomMcpAction(deps, principal, {
            organizationId: principal.organizationId,
            action: "report.delete",
            targetType: "report_run",
            targetId: runId,
            status: "success",
            tool: "manage_reports"
          });
          return { deleted: true, run_id: runId };
        }

        if (action === "create_definition") {
          if (
            dependencies.reportDefinitions === undefined ||
            dependencies.reportGenerationEnabled === false
          ) {
            throw new CustomMcpToolError("custom_mcp_unavailable");
          }
          const rawDef =
            typeof payload["definition"] === "object" && payload["definition"] !== null
              ? {
                  ...payload,
                  definition: {
                    ...(payload["definition"] as Record<string, unknown>),
                    expected_organization_id: principal.organizationId
                  }
                }
              : {
                  definition: { ...payload, expected_organization_id: principal.organizationId }
                };
          const parsed = CreateReportRequestSchema.safeParse(rawDef);
          if (!parsed.success) throw new CustomMcpToolError("custom_mcp_invalid_input");
          const saved = await dependencies.reportDefinitions.create({ ...actor, ...parsed.data });
          await auditCustomMcpAction(deps, principal, {
            organizationId: principal.organizationId,
            action: "report.definition.create",
            targetType: "report_definition",
            targetId: saved.id,
            status: "success",
            tool: "manage_reports"
          });
          return { definition: saved };
        }

        if (action === "update_definition") {
          const definitionId = str(input, "definitionId");
          if (dependencies.reportDefinitions === undefined) {
            throw new CustomMcpToolError("custom_mcp_unavailable");
          }
          const parsed = ReplaceReportDefinitionSchema.safeParse({
            ...payload,
            expected_organization_id: principal.organizationId
          });
          if (!parsed.success) throw new CustomMcpToolError("custom_mcp_invalid_input");
          if (dependencies.reportGenerationEnabled === false && parsed.data.enabled) {
            throw new CustomMcpToolError("custom_mcp_unavailable");
          }
          const saved = await dependencies.reportDefinitions.replace({
            ...actor,
            id: definitionId,
            definition: parsed.data
          });
          await auditCustomMcpAction(deps, principal, {
            organizationId: principal.organizationId,
            action: "report.definition.update",
            targetType: "report_definition",
            targetId: definitionId,
            status: "success",
            tool: "manage_reports"
          });
          return { definition: saved };
        }

        if (action === "delete_definition") {
          const definitionId = str(input, "definitionId");
          const expectedVersion =
            typeof input["expectedVersion"] === "number" ? input["expectedVersion"] : undefined;
          if (expectedVersion === undefined) {
            throw new CustomMcpToolError(
              "custom_mcp_invalid_input",
              "expectedVersion is required to delete a report definition."
            );
          }
          if (dependencies.reportDefinitions === undefined) {
            throw new CustomMcpToolError("custom_mcp_unavailable");
          }
          const deleted = await dependencies.reportDefinitions.remove({
            ...actor,
            id: definitionId,
            expected_version: expectedVersion
          });
          if (!deleted) throw new CustomMcpToolError("custom_mcp_not_found");
          await auditCustomMcpAction(deps, principal, {
            organizationId: principal.organizationId,
            action: "report.definition.delete",
            targetType: "report_definition",
            targetId: definitionId,
            status: "success",
            tool: "manage_reports"
          });
          return { deleted: true, definition_id: definitionId };
        }

        if (action === "update_improvement_review_settings") {
          if (dependencies.improvementReviews === undefined) {
            throw new CustomMcpToolError("custom_mcp_unavailable");
          }
          const parsed = ReviewSettingsCommandSchema.safeParse({
            ...payload,
            expected_organization_id: principal.organizationId
          });
          if (!parsed.success) throw new CustomMcpToolError("custom_mcp_invalid_input");
          if (parsed.data.enabled && dependencies.improvementReviewsEnabled !== true) {
            throw new CustomMcpToolError(
              "custom_mcp_unavailable",
              "Weekly improvement reviews are disabled."
            );
          }
          const settings = await dependencies.improvementReviews.settings.replace({
            ...actor,
            command: parsed.data
          });
          await auditCustomMcpAction(deps, principal, {
            organizationId: principal.organizationId,
            action: "improvement_reviews.settings.update",
            targetType: "organization",
            targetId: principal.organizationId,
            status: "success",
            tool: "manage_reports",
            metadata: { enabled: settings.enabled }
          });
          return { settings };
        }

        throw new CustomMcpToolError("custom_mcp_invalid_input");
      } catch (error) {
        if (error instanceof CustomMcpToolError) throw error;
        mapSmartReportError(error);
      }
    }
  };
}
