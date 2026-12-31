import type { AnalyticsFilterOptionsInput } from "../../../packages/storage/src/analytics-filter-options-store.js";
import type { AnalyticsFilterOptionsResponse } from "../../../packages/shared-types/src/analytics-filter-options.js";
import type { ProjectActorReadScope } from "../../../packages/storage/src/project-read-scope.js";
import type { ProjectJobInitiator } from "../../../packages/storage/src/project-job-authorization.js";
import type { AnalyticsFlowStore } from "../../../packages/storage/src/analytics-flow-store.js";
import type {
  AnalyticsSettings,
  AnalyticsSettingsUpdate,
  AnalyticsActionMetricsResponse,
  AnalyticsBreakdownBy,
  AnalyticsBundleAnalysisKind,
  AnalyticsBundleSeverity,
  AnalyticsDeviceBreakdownResponse,
  AnalyticsFunnelAnalysisResponse,
  AnalyticsFunnelsResponse,
  AnalyticsIncidentImpactResponse,
  AnalyticsJourneySampleMetadata,
  AnalyticsJourneyPatternsResponse,
  AnalyticsOpportunitiesListResponse,
  AnalyticsOpportunityResponse,
  AnalyticsOpportunityBundleStatus,
  AnalyticsOpportunityStatus,
  AnalyticsReferrerMetricsResponse,
  AnalyticsRouteMetricsResponse,
  AnalyticsSavedFunnel,
  AnalyticsSavedFunnelCreate,
  AnalyticsSavedFunnelUpdate,
  AnalyticsUsageSeries,
  AnalyticsUsageSummaryResponse
} from "../../../packages/shared-types/src/index.js";
import type {
  AnalyticsAllowanceClaimInput,
  AnalyticsAllowanceClaimResult,
  AnalyticsAllowanceReleaseInput,
  AnalyticsAllowanceUsageSummary,
  AnalyticsBundleGenerationInventoryRecord,
  AnalyticsBundleGenerationRecord,
  AnalyticsBundleGenerationStatus
} from "../../../packages/storage/src/index.js";

export interface ApiAnalyticsDependencies {
  analyticsFilterOptions?:
    | {
        getFilterOptionsForProject(
          input: AnalyticsFilterOptionsInput & { organization_id: string }
        ): Promise<AnalyticsFilterOptionsResponse>;
      }
    | undefined;
  analyticsFlows?: AnalyticsFlowStore | undefined;
  analyticsFlowAdmission?: import("../../../packages/storage/src/analytics-flow-admission.js").AnalyticsFlowAdmission;
  analyticsSavedFunnels?:
    | {
        listSavedFunnelsForProject(input: {
          organization_id: string;
          project_id: string;
        }): Promise<AnalyticsSavedFunnel[]>;
        createSavedFunnelForProject(input: {
          organization_id: string;
          project_id: string;
          created_by_user_id: string;
          definition: AnalyticsSavedFunnelCreate;
        }): Promise<
          | { status: "created"; funnel: AnalyticsSavedFunnel }
          | { status: "project_not_found" | "funnel_key_taken" | "limit_reached" }
        >;
        updateSavedFunnelForProject(input: {
          organization_id: string;
          project_id: string;
          funnel_key: string;
          update: AnalyticsSavedFunnelUpdate;
        }): Promise<AnalyticsSavedFunnel | null>;
        archiveSavedFunnelForProject(input: {
          organization_id: string;
          project_id: string;
          funnel_key: string;
        }): Promise<AnalyticsSavedFunnel | null>;
      }
    | undefined;
  analyticsSettingsManagement?:
    | {
        getAnalyticsSettingsForProject(input: {
          organization_id: string;
          project_id: string;
        }): Promise<AnalyticsSettings | null>;
        updateAnalyticsSettingsForProject(input: {
          organization_id: string;
          project_id: string;
          update: AnalyticsSettingsUpdate;
        }): Promise<AnalyticsSettings | null>;
      }
    | undefined;
  analyticsMetrics?:
    | {
        getUsageSummaryForProject(
          input: AnalyticsMetricsQueryInput & {
            include_series?: boolean;
            include_countries?: boolean;
            include_engagement?: boolean;
            breakdown_by?: AnalyticsBreakdownBy;
            origin_project_ids?: string[];
          }
        ): Promise<AnalyticsUsageSummaryResponse>;
        getUsageSeriesForProject?(
          input: AnalyticsMetricsQueryInput & {
            breakdown_by?: AnalyticsBreakdownBy;
            origin_project_ids?: string[];
          }
        ): Promise<AnalyticsUsageSeries>;
        getRouteMetricsForProject(
          input: AnalyticsMetricsQueryInput
        ): Promise<AnalyticsRouteMetricsResponse>;
        getJourneyPatternsForProject(
          input: AnalyticsMetricsQueryInput
        ): Promise<AnalyticsJourneyPatternsResponse>;
        getDeviceBreakdownForProject(
          input: AnalyticsMetricsQueryInput & { include_countries?: boolean }
        ): Promise<AnalyticsDeviceBreakdownResponse>;
        getReferrerMetricsForProject(
          input: AnalyticsMetricsQueryInput
        ): Promise<AnalyticsReferrerMetricsResponse>;
        getActionMetricsForProject(
          input: AnalyticsMetricsQueryInput
        ): Promise<AnalyticsActionMetricsResponse>;
        listFunnelsForProject(input: AnalyticsMetricsQueryInput): Promise<AnalyticsFunnelsResponse>;
        getFunnelAnalysisForProject(
          input: AnalyticsFunnelQueryInput
        ): Promise<AnalyticsFunnelAnalysisResponse>;
        getIncidentImpactForProject(
          input: AnalyticsIncidentImpactQueryInput
        ): Promise<AnalyticsIncidentImpactResponse>;
      }
    | undefined;
  analyticsJourneySamples?:
    | {
        listAnalyticsJourneySamplesForProject(input: {
          organization_id: string;
          project_id: string;
          service?: string | undefined;
          environment?: string | undefined;
          tag?: string | undefined;
          include_total?: boolean | undefined;
          cursor?: { last_seen_at: string; sample_id: string } | undefined;
          limit: number;
          now: string;
        }): Promise<{
          samples: Array<AnalyticsJourneySampleMetadata & { object_key: string }>;
          next_cursor: string | null;
          total_pages?: number;
          total_count?: number;
        }>;
        getAnalyticsJourneySampleForProject(input: {
          organization_id: string;
          project_id: string;
          sample_id: string;
          now: string;
        }): Promise<(AnalyticsJourneySampleMetadata & { object_key: string }) | null>;
      }
    | undefined;
  analyticsOpportunities?:
    | {
        listAnalyticsOpportunitiesForProject(input: {
          organization_id: string;
          project_id: string;
          status?: AnalyticsOpportunityStatus | undefined;
          kind?: AnalyticsBundleAnalysisKind | undefined;
          service?: string | undefined;
          environment?: string | undefined;
          severity?: AnalyticsBundleSeverity | undefined;
          bundle_status?: AnalyticsOpportunityBundleStatus | undefined;
          from?: string | undefined;
          to?: string | undefined;
          include_total?: boolean | undefined;
          cursor?: { last_detected_at: string; opportunity_id: string } | undefined;
          limit: number;
        }): Promise<AnalyticsOpportunitiesListResponse>;
        listAnalyticsOpportunitiesForOrganization(
          input: ProjectActorReadScope & {
            organization_id: string;
            status?: AnalyticsOpportunityStatus | undefined;
            kind?: AnalyticsBundleAnalysisKind | undefined;
            service?: string | undefined;
            environment?: string | undefined;
            severity?: AnalyticsBundleSeverity | undefined;
            bundle_status?: AnalyticsOpportunityBundleStatus | undefined;
            from?: string | undefined;
            to?: string | undefined;
            include_total?: boolean | undefined;
            cursor?: { last_detected_at: string; opportunity_id: string } | undefined;
            limit: number;
          }
        ): Promise<AnalyticsOpportunitiesListResponse>;
        getAnalyticsOpportunityForProject(input: {
          organization_id: string;
          project_id: string;
          opportunity_id: string;
        }): Promise<AnalyticsOpportunityResponse | null>;
      }
    | undefined;
  analyticsUsage?:
    | {
        claimCurrentAnalyticsUsage?: import("../../../packages/storage/src/analytics-usage-store.js").AnalyticsUsageStore["claimCurrentAnalyticsUsage"];
        getAnalyticsUsageForOrganization(input: {
          organization_id: string;
          period_starts_at: string;
        }): Promise<AnalyticsAllowanceUsageSummary>;
        claimAnalyticsUsageForOrganization(
          input: AnalyticsAllowanceClaimInput
        ): Promise<AnalyticsAllowanceClaimResult>;
        releaseAnalyticsUsageForOrganization(input: AnalyticsAllowanceReleaseInput): Promise<void>;
      }
    | undefined;
  analyticsBundles?:
    | {
        enforcesMonthlyAllowance?: boolean;
        listAnalyticsBundleGenerationsForProject(input: {
          organization_id: string;
          project_id: string;
          status?: AnalyticsBundleGenerationStatus | undefined;
          analysis_kind?: AnalyticsBundleAnalysisKind | undefined;
          service?: string | undefined;
          environment?: string | undefined;
          from?: string | undefined;
          to?: string | undefined;
          include_total?: boolean | undefined;
          cursor?: { created_at: string; generation_id: string } | undefined;
          limit: number;
        }): Promise<{
          bundles: AnalyticsBundleGenerationRecord[];
          next_cursor: string | null;
          total_pages?: number;
          total_count?: number;
        }>;
        listAnalyticsBundleGenerationsForOrganization(
          input: ProjectActorReadScope & {
            organization_id: string;
            status?: AnalyticsBundleGenerationStatus | undefined;
            analysis_kind?: AnalyticsBundleAnalysisKind | undefined;
            service?: string | undefined;
            environment?: string | undefined;
            from?: string | undefined;
            to?: string | undefined;
            include_total?: boolean | undefined;
            cursor?: { created_at: string; generation_id: string } | undefined;
            limit: number;
          }
        ): Promise<{
          bundles: AnalyticsBundleGenerationInventoryRecord[];
          next_cursor: string | null;
          total_pages?: number;
          total_count?: number;
        }>;
        requestAnalyticsBundleGenerationForProject(input: {
          initiating_authority?: ProjectJobInitiator;
          organization_id: string;
          project_id: string;
          opportunity_id?: string | null | undefined;
          requested_by_user_id: string | null;
          analysis_kind: AnalyticsBundleAnalysisKind;
          analysis_spec: Record<string, unknown>;
        }): Promise<AnalyticsBundleGenerationRecord>;
        getAnalyticsBundleGenerationForProject(input: {
          organization_id: string;
          project_id: string;
          generation_id: string;
        }): Promise<AnalyticsBundleGenerationRecord | null>;
      }
    | undefined;
}

type AnalyticsMetricsQueryInput = {
  organization_id: string;
  project_id: string;
  from: string;
  to: string;
  granularity: "hour" | "day";
  service?: string | undefined;
  environment?: string | undefined;
  route?: string | undefined;
  device_type?: string | undefined;
  browser?: string | undefined;
  os?: string | undefined;
  language?: string | undefined;
  country?: string | undefined;
  auth_state?: "anonymous" | "authenticated" | "unknown" | undefined;
  referrer?: string | undefined;
  utm_source?: string | undefined;
  utm_medium?: string | undefined;
  utm_campaign?: string | undefined;
  custom_dimensions?: Record<string, string> | undefined;
  limit?: number | undefined;
};

type AnalyticsFunnelQueryInput = AnalyticsMetricsQueryInput & {
  funnel_key: string;
};

type AnalyticsIncidentImpactQueryInput = AnalyticsMetricsQueryInput & {
  incident_id: string;
};
