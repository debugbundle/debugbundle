import {
  CustomMcpToolError,
  type CustomHostedExtendedOperation
} from "../../../packages/mcp-core/src/index.js";
import {
  AnalyticsBundleGenerationStatusSchema,
  AnalyticsOpportunityStatusSchema,
  getTierCapabilities
} from "../../../packages/shared-types/src/index.js";
import { readSanitizedArtifactAsync } from "../../../packages/storage/src/artifact-privacy.js";
import { SmartReportError } from "../../../packages/smart-reports/src/report-errors.js";

import { toAnalyticsBundleGenerationListRecord } from "./routes/analytics-route-services.js";
import {
  optBool,
  optNum,
  optStr,
  requireCustomJobInitiator,
  requireCustomProjectAccess,
  str,
  type CustomMcpOperationsDeps
} from "./custom-mcp-ops-context.js";

function mapSmartReportReadError(error: unknown): never {
  if (error instanceof SmartReportError) {
    throw new CustomMcpToolError(`custom_mcp_${error.code}`);
  }
  throw error;
}

export function createCustomMcpInsightReadOperations(
  deps: CustomMcpOperationsDeps
): Record<
  "list_improvement_reviews" | "list_analytics_insights" | "list_report_definitions",
  CustomHostedExtendedOperation
> {
  const { dependencies } = deps;

  return {
    async list_improvement_reviews({ principal, input }) {
      const projectId = optStr(input, "projectId");
      if (projectId !== undefined) {
        const access = await requireCustomProjectAccess(deps, principal, projectId, "read");
        const settings =
          (await dependencies.improvementSettingsManagement?.getImprovementSettingsForProject({
            organization_id: access.organization_id,
            project_id: projectId
          })) ?? {
            automated_improvement_bundles_enabled: true,
            improvement_bundle_sensitivity: "high_confidence" as const
          };
        return {
          project_id: projectId,
          access_mode:
            access.effective_role === "owner" || access.effective_role === "admin"
              ? "manage"
              : "preview",
          cloud_automation_available: getTierCapabilities(access.organization_plan)
            .cloud_improvement_bundles,
          settings
        };
      }

      if (principal.allowedProjectIds !== undefined && principal.allowedProjectIds !== null) {
        throw new CustomMcpToolError(
          "custom_mcp_org_wide_scope_required",
          "Organization weekly improvement reviews require an unscoped organization connection. Pass projectId to read project improvement settings."
        );
      }
      const reviews = dependencies.improvementReviews;
      if (reviews === undefined) {
        throw new CustomMcpToolError(
          "custom_mcp_unavailable",
          "Weekly improvement reviews are unavailable."
        );
      }
      const initiator = requireCustomJobInitiator(deps, principal);
      const actor = { organization_id: principal.organizationId, initiator };
      const reviewId = optStr(input, "reviewId");

      try {
        if (reviewId !== undefined) {
          const includePlan = optBool(input, "includePlan") === true;
          const [review, bundle, plan] = await Promise.all([
            reviews.store.get({ ...actor, id: reviewId }),
            reviews.store.bundle({ ...actor, id: reviewId }),
            includePlan
              ? reviews.store.plan({ ...actor, id: reviewId })
              : Promise.resolve(undefined)
          ]);
          return {
            review,
            bundle,
            ...(plan === undefined ? {} : { plan })
          };
        }

        const limit = optNum(input, "limit") ?? 20;
        const cursor = optStr(input, "cursor");
        const [settings, allowance, listed] = await Promise.all([
          reviews.settings.get(actor),
          reviews.allowance(actor),
          reviews.store.list({ ...actor, limit, ...(cursor === undefined ? {} : { cursor }) })
        ]);
        return {
          settings,
          allowance,
          reviews: listed.items,
          next_cursor: listed.next_cursor
        };
      } catch (error) {
        mapSmartReportReadError(error);
      }
    },

    async list_analytics_insights({ principal, input }) {
      const projectId = str(input, "projectId");
      const access = await requireCustomProjectAccess(deps, principal, projectId, "read");
      const caps = getTierCapabilities(access.organization_plan);
      const opportunityId = optStr(input, "opportunityId");
      const generationId = optStr(input, "generationId");
      const view = optStr(input, "view") ?? "overview";
      const rawStatus = optStr(input, "status");
      const limit = optNum(input, "limit") ?? 20;
      const opportunityStatus =
        rawStatus === undefined ? undefined : AnalyticsOpportunityStatusSchema.safeParse(rawStatus);
      const bundleStatus =
        rawStatus === undefined
          ? undefined
          : AnalyticsBundleGenerationStatusSchema.safeParse(rawStatus);
      if (
        rawStatus !== undefined &&
        ((view === "opportunities" && !opportunityStatus?.success) ||
          (view === "bundles" && !bundleStatus?.success) ||
          (view === "overview" && !opportunityStatus?.success && !bundleStatus?.success))
      ) {
        throw new CustomMcpToolError("custom_mcp_invalid_input", "Unsupported status filter.");
      }

      if (opportunityId !== undefined) {
        if (dependencies.analyticsOpportunities === undefined) {
          throw new CustomMcpToolError("custom_mcp_unavailable");
        }
        const opportunity =
          await dependencies.analyticsOpportunities.getAnalyticsOpportunityForProject({
            organization_id: access.organization_id,
            project_id: projectId,
            opportunity_id: opportunityId
          });
        if (opportunity === null) {
          throw new CustomMcpToolError("custom_mcp_not_found", "Analytics opportunity not found.");
        }
        return { project_id: projectId, opportunity };
      }

      if (generationId !== undefined) {
        if (dependencies.analyticsBundles === undefined) {
          throw new CustomMcpToolError("custom_mcp_unavailable");
        }
        const generation =
          await dependencies.analyticsBundles.getAnalyticsBundleGenerationForProject({
            organization_id: access.organization_id,
            project_id: projectId,
            generation_id: generationId
          });
        if (generation === null) {
          throw new CustomMcpToolError("custom_mcp_not_found", "Analytics bundle not found.");
        }
        let body: unknown = null;
        if (generation.status === "completed" && generation.object_key !== null) {
          try {
            const compressed = await dependencies.objectStoreReader.getObject({
              key: generation.object_key
            });
            body = await readSanitizedArtifactAsync(compressed);
          } catch {
            body = null;
          }
        }
        return {
          project_id: projectId,
          generation: toAnalyticsBundleGenerationListRecord(generation),
          bundle: body
        };
      }

      const [settings, savedFunnels, opportunities, bundles] = await Promise.all([
        view === "overview" || view === "settings"
          ? dependencies.analyticsSettingsManagement?.getAnalyticsSettingsForProject({
              organization_id: access.organization_id,
              project_id: projectId
            })
          : Promise.resolve(undefined),
        view === "overview" || view === "settings"
          ? dependencies.analyticsSavedFunnels
              ?.listSavedFunnelsForProject({
                organization_id: access.organization_id,
                project_id: projectId
              })
              .catch(() => [])
          : Promise.resolve(undefined),
        view === "overview" || view === "opportunities"
          ? dependencies.analyticsOpportunities?.listAnalyticsOpportunitiesForProject({
              organization_id: access.organization_id,
              project_id: projectId,
              ...(opportunityStatus?.success ? { status: opportunityStatus.data } : {}),
              limit
            })
          : Promise.resolve(undefined),
        view === "overview" || view === "bundles"
          ? dependencies.analyticsBundles?.listAnalyticsBundleGenerationsForProject({
              organization_id: access.organization_id,
              project_id: projectId,
              ...(bundleStatus?.success ? { status: bundleStatus.data } : {}),
              limit
            })
          : Promise.resolve(undefined)
      ]);

      return {
        project_id: projectId,
        analytics_available: caps.analytics_bundle,
        ...(settings === undefined ? {} : { settings }),
        ...(savedFunnels === undefined ? {} : { saved_funnels: savedFunnels }),
        ...(opportunities === undefined
          ? {}
          : {
              opportunities: opportunities.opportunities,
              opportunities_next_cursor: opportunities.next_cursor
            }),
        ...(bundles === undefined
          ? {}
          : {
              bundles: bundles.bundles.map(toAnalyticsBundleGenerationListRecord),
              bundles_next_cursor: bundles.next_cursor
            })
      };
    },

    async list_report_definitions({ principal, input }) {
      const store = dependencies.reportDefinitions;
      if (store === undefined) {
        throw new CustomMcpToolError("custom_mcp_unavailable", "Smart Reports are unavailable.");
      }
      const initiator = requireCustomJobInitiator(deps, principal);
      const actor = { organization_id: principal.organizationId, initiator };
      const definitionId = optStr(input, "definitionId");

      try {
        if (definitionId !== undefined) {
          const definition = await store.get({ ...actor, id: definitionId });
          if (definition === null) {
            throw new CustomMcpToolError("custom_mcp_not_found", "Report definition not found.");
          }
          const allowance = dependencies.reportAllowance
            ? await dependencies.reportAllowance.read({ ...actor, definition_id: definitionId })
            : undefined;
          return {
            definition,
            ...(allowance === undefined ? {} : { allowance })
          };
        }
        const definitions = await store.list(actor);
        return { definitions };
      } catch (error) {
        if (error instanceof CustomMcpToolError) throw error;
        mapSmartReportReadError(error);
      }
    }
  };
}
