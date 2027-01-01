import {
  CustomMcpToolError,
  type CustomHostedExtendedOperation
} from "../../../packages/mcp-core/src/index.js";
import {
  AnalyticsSavedFunnelCreateSchema,
  AnalyticsSavedFunnelKeySchema,
  AnalyticsSavedFunnelUpdateSchema,
  AnalyticsSettingsSchema,
  AnalyticsSettingsUpdateSchema,
  getTierCapabilities
} from "../../../packages/shared-types/src/index.js";
import { buildAnalyticsBundleInputFingerprint } from "../../../packages/storage/src/index.js";
import { AnalyticsMonthlyAllowanceError } from "../../../packages/storage/src/analytics-usage-store.js";

import {
  claimAnalyticsBundleGenerationQuota,
  releaseAnalyticsQuotaClaimBestEffort
} from "./analytics-quota.js";
import {
  AnalyticsBundleCreateBodySchema,
  resolveAnalyticsTimeRange,
  resolveIncidentImpactTimeRange
} from "./routes/analytics-contracts.js";
import {
  buildAnalyticsBundleAnalysisSpec,
  hasRequiredAnalyticsBundleFocus,
  resolveLinkedOpportunityBundleRequest,
  toAnalyticsBundleGenerationListRecord,
  type AnalyticsBundleOpportunityContext
} from "./routes/analytics-route-services.js";
import {
  auditCustomMcpAction,
  buildCustomJobInitiator,
  requireCustomProjectAccess,
  str,
  type CustomMcpOperationsDeps
} from "./custom-mcp-ops-context.js";

export function createCustomMcpAnalyticsWriteOperations(
  deps: CustomMcpOperationsDeps
): Record<"manage_analytics", CustomHostedExtendedOperation> {
  const { dependencies } = deps;

  return {
    async manage_analytics({ principal, input }) {
      const action = str(input, "action");
      const projectId = str(input, "projectId");
      const requiredAction = action === "generate_bundle" ? "write" : "manage_settings";
      const access = await requireCustomProjectAccess(deps, principal, projectId, requiredAction);
      const capabilities = getTierCapabilities(access.organization_plan);
      if (!capabilities.analytics_bundle) {
        throw new CustomMcpToolError("custom_mcp_upgrade_required");
      }

      if (action === "update_settings") {
        const parsed = AnalyticsSettingsUpdateSchema.safeParse(input["settingsUpdate"]);
        if (!parsed.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input");
        }
        const update = parsed.data;
        if (
          (update.max_saved_funnels !== undefined &&
            update.max_saved_funnels > capabilities.max_analytics_saved_funnels) ||
          (update.max_custom_dimensions !== undefined &&
            update.max_custom_dimensions > capabilities.max_analytics_custom_dimensions) ||
          (update.hourly_retention_days !== undefined &&
            update.hourly_retention_days > capabilities.analytics_hourly_retention_days) ||
          (update.approved_custom_dimensions !== undefined &&
            update.approved_custom_dimensions.length > capabilities.max_analytics_custom_dimensions)
        ) {
          throw new CustomMcpToolError("custom_mcp_upgrade_required");
        }
        if (dependencies.analyticsSettingsManagement === undefined) {
          throw new CustomMcpToolError("custom_mcp_unavailable");
        }
        const current =
          await dependencies.analyticsSettingsManagement.getAnalyticsSettingsForProject({
            organization_id: access.organization_id,
            project_id: projectId
          });
        if (current === null) {
          throw new CustomMcpToolError("custom_mcp_project_not_found");
        }
        const merged = AnalyticsSettingsSchema.safeParse({ ...current, ...update });
        if (!merged.success) {
          throw new CustomMcpToolError("custom_mcp_invalid_input");
        }
        const settings =
          await dependencies.analyticsSettingsManagement.updateAnalyticsSettingsForProject({
            organization_id: access.organization_id,
            project_id: projectId,
            update
          });
        if (settings === null) {
          throw new CustomMcpToolError("custom_mcp_project_not_found");
        }
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "analytics_settings.update",
          targetType: "project",
          targetId: projectId,
          status: "success",
          tool: "manage_analytics",
          metadata: { update_keys: Object.keys(update), enabled: settings.enabled }
        });
        return { project_id: projectId, settings };
      }

      if (
        action === "create_saved_funnel" ||
        action === "update_saved_funnel" ||
        action === "archive_saved_funnel"
      ) {
        const funnels = dependencies.analyticsSavedFunnels;
        if (funnels === undefined) {
          throw new CustomMcpToolError("custom_mcp_unavailable");
        }
        if (action === "create_saved_funnel") {
          const parsed = AnalyticsSavedFunnelCreateSchema.safeParse(input["funnel"]);
          if (!parsed.success) throw new CustomMcpToolError("custom_mcp_invalid_input");
          const created = await funnels.createSavedFunnelForProject({
            organization_id: access.organization_id,
            project_id: projectId,
            created_by_user_id: principal.userId,
            definition: parsed.data
          });
          if (created.status !== "created") {
            throw new CustomMcpToolError(`custom_mcp_analytics_saved_funnel_${created.status}`);
          }
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "analytics_saved_funnel.create",
            targetType: "analytics_saved_funnel",
            targetId: `${projectId}:${parsed.data.funnel_key}`,
            status: "success",
            tool: "manage_analytics",
            metadata: { project_id: projectId, funnel_key: parsed.data.funnel_key }
          });
          return { funnel: created.funnel };
        }

        const keyParsed = AnalyticsSavedFunnelKeySchema.safeParse(input["funnelKey"]);
        if (!keyParsed.success) throw new CustomMcpToolError("custom_mcp_invalid_input");
        if (action === "update_saved_funnel") {
          const body = AnalyticsSavedFunnelUpdateSchema.safeParse(input["funnel"]);
          if (!body.success) throw new CustomMcpToolError("custom_mcp_invalid_input");
          const updated = await funnels.updateSavedFunnelForProject({
            organization_id: access.organization_id,
            project_id: projectId,
            funnel_key: keyParsed.data,
            update: body.data
          });
          if (updated === null) throw new CustomMcpToolError("custom_mcp_not_found");
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "analytics_saved_funnel.update",
            targetType: "analytics_saved_funnel",
            targetId: `${projectId}:${keyParsed.data}`,
            status: "success",
            tool: "manage_analytics",
            metadata: { project_id: projectId, funnel_key: keyParsed.data }
          });
          return { funnel: updated };
        }

        const archived = await funnels.archiveSavedFunnelForProject({
          organization_id: access.organization_id,
          project_id: projectId,
          funnel_key: keyParsed.data
        });
        if (archived === null) throw new CustomMcpToolError("custom_mcp_not_found");
        await auditCustomMcpAction(deps, principal, {
          organizationId: access.organization_id,
          action: "analytics_saved_funnel.archive",
          targetType: "analytics_saved_funnel",
          targetId: `${projectId}:${keyParsed.data}`,
          status: "success",
          tool: "manage_analytics",
          metadata: { project_id: projectId, funnel_key: keyParsed.data }
        });
        return { funnel: archived };
      }

      if (action === "generate_bundle") {
        const rawReq =
          typeof input["bundleRequest"] === "object" && input["bundleRequest"] !== null
            ? { ...(input["bundleRequest"] as Record<string, unknown>), project_id: projectId }
            : null;
        const parsed = AnalyticsBundleCreateBodySchema.safeParse(rawReq);
        if (!parsed.success) throw new CustomMcpToolError("custom_mcp_invalid_input");

        let bundleReq = parsed.data;
        let opportunityContext: AnalyticsBundleOpportunityContext | undefined;
        if (bundleReq.opportunity_id !== null && bundleReq.opportunity_id !== undefined) {
          const linked =
            await dependencies.analyticsOpportunities?.getAnalyticsOpportunityForProject({
              organization_id: access.organization_id,
              project_id: projectId,
              opportunity_id: bundleReq.opportunity_id
            });
          if (!linked) throw new CustomMcpToolError("custom_mcp_not_found");
          const resolved = resolveLinkedOpportunityBundleRequest(bundleReq, linked.opportunity);
          if (resolved === null) throw new CustomMcpToolError("custom_mcp_invalid_input");
          bundleReq = resolved;
          opportunityContext = {
            evidence: linked.opportunity.evidence,
            related_incident_ids: linked.opportunity.related_incident_ids,
            related_deploy_ids: linked.opportunity.related_deploy_ids
          };
        }
        if (!hasRequiredAnalyticsBundleFocus(bundleReq)) {
          throw new CustomMcpToolError("custom_mcp_invalid_input");
        }
        let range = resolveAnalyticsTimeRange(bundleReq);
        if (range === null) throw new CustomMcpToolError("custom_mcp_invalid_input");
        if (bundleReq.analysis_kind === "incident_impact") {
          const origins = access.origin_project_ids ?? [projectId];
          const incident = await dependencies.incidentRetrieval.getIncidentForOrganization({
            organization_id: access.organization_id,
            incident_id: bundleReq.incident_id!,
            user_id: principal.userId,
            project_id: projectId,
            origin_project_ids: origins
          });
          if (incident === null || !origins.includes(incident.project_id)) {
            throw new CustomMcpToolError("custom_mcp_incident_not_found");
          }
          range = resolveIncidentImpactTimeRange(bundleReq, incident);
          if (range === null) throw new CustomMcpToolError("custom_mcp_invalid_input");
        }
        const settings =
          await dependencies.analyticsSettingsManagement?.getAnalyticsSettingsForProject({
            organization_id: access.organization_id,
            project_id: projectId
          });
        if (settings === null || settings === undefined || !settings.enabled) {
          throw new CustomMcpToolError("custom_mcp_analytics_disabled");
        }
        if (dependencies.analyticsBundles === undefined) {
          throw new CustomMcpToolError("custom_mcp_unavailable");
        }
        const analysisSpec = buildAnalyticsBundleAnalysisSpec(
          { ...bundleReq, from: range.from, to: range.to },
          opportunityContext
        );
        const quota = dependencies.analyticsBundles.enforcesMonthlyAllowance
          ? ({ allowed: true } as const)
          : await claimAnalyticsBundleGenerationQuota({
              dependencies,
              organization_id: access.organization_id,
              organization_plan: access.organization_plan,
              now: new Date(),
              claim_key: `${projectId}:${buildAnalyticsBundleInputFingerprint({
                opportunity_id: bundleReq.opportunity_id ?? null,
                analysis_kind: bundleReq.analysis_kind,
                analysis_spec: analysisSpec
              })}`
            });
        if (!quota.allowed) {
          throw new CustomMcpToolError("custom_mcp_analytics_quota_exceeded");
        }
        try {
          const initiator = buildCustomJobInitiator(deps, principal);
          const generation =
            await dependencies.analyticsBundles.requestAnalyticsBundleGenerationForProject({
              organization_id: access.organization_id,
              project_id: projectId,
              opportunity_id: bundleReq.opportunity_id ?? null,
              requested_by_user_id: principal.userId,
              ...(initiator === undefined ? {} : { initiating_authority: initiator }),
              analysis_kind: bundleReq.analysis_kind,
              analysis_spec: analysisSpec
            });
          await auditCustomMcpAction(deps, principal, {
            organizationId: access.organization_id,
            action: "analytics_bundle.generate",
            targetType: "analytics_bundle",
            targetId: generation.generation_id,
            status: "success",
            tool: "manage_analytics",
            metadata: { project_id: projectId, analysis_kind: bundleReq.analysis_kind }
          });
          return { generation: toAnalyticsBundleGenerationListRecord(generation) };
        } catch (error) {
          if (error instanceof AnalyticsMonthlyAllowanceError) {
            throw new CustomMcpToolError("custom_mcp_analytics_quota_exceeded");
          }
          await releaseAnalyticsQuotaClaimBestEffort({
            dependencies,
            release: quota.allowed && "release" in quota ? quota.release : undefined
          });
          throw error;
        }
      }

      throw new CustomMcpToolError("custom_mcp_invalid_input");
    }
  };
}
