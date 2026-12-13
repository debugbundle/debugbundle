import { securityRequest } from "../../../packages/alert-client/src/security.js";
import {
  SecurityReadSchema,
  SecurityChangeSchema
} from "../../../packages/shared-types/src/security-events.js";
import { getIncidentTrends } from "../../../packages/retrieval-client/src/incident-trends.js";
import { createOfferApi } from "../../../packages/referral-client/src/offer-api.js";
import { createOfferMcpTools } from "./offer-tools.js";
import { createAvailabilityMaintenanceMcpTools } from "./availability-maintenance-tools.js";
import { createAvailabilityMaintenanceClient } from "../../cli/src/availability-maintenance-client.js";
import { createNotificationApi } from "../../../packages/alert-client/src/notification-preferences.js";
import { createNotificationMcpTools } from "./notification-tools.js";
import { createOrganizationMcpTools } from "./organization-tools.js";
import { createOrganizationApi } from "../../../packages/organization-client/src/index.js";
import { createReferralApi } from "../../../packages/referral-client/src/index.js";
import { createReferralMcpTools } from "./referral-tools.js";
import { createPublicStatusApi } from "../../cli/src/public-status-commands.js";
import { createPublicStatusMcpTools } from "./public-status-tools.js";
import { createAnalyticsFlowApi } from "../../cli/src/analytics-flow-commands.js";
import { createAnalyticsFlowMcpTools } from "./analytics-flow-tools.js";
import { createAlertApi } from "../../../packages/alert-client/src/index.js";
import { createBillingApi } from "../../../packages/billing-client/src/index.js";
import { createGitHubManagementApi } from "../../../packages/github-client/src/index.js";
import { createProjectManagementApi } from "../../../packages/project-management-client/src/index.js";
import { createProjectServicesApi } from "../../../packages/project-management-client/src/project-services.js";
import { createProjectMergesApi } from "../../../packages/project-management-client/src/project-merges.js";
import { createProjectMergeMcpTools } from "./project-merge-tools.js";
import { createServiceDefinitionMcpTools } from "./service-definition-tools.js";
import { createRetrievalApi } from "../../../packages/retrieval-client/src/index.js";
import { createSlackApi } from "../../../packages/slack-client/src/index.js";
import { createTokenManagementApi } from "../../../packages/token-management/src/index.js";
import { createWebhookApi } from "../../../packages/webhook-client/src/index.js";
import { createWeeklyReportApi } from "../../../packages/weekly-report-client/src/index.js";
import { analyzeCommand } from "../../cli/src/analyze-command.js";
import { createCliHttpClient } from "../../cli/src/auth-context.js";
import { readCliAuthState } from "../../cli/src/auth-state.js";
import { readAgentAuthState } from "../../cli/src/agent-auth-state.js";
import { createAgentReadClient } from "../../../packages/agent-read-client/src/index.js";
import { LOCAL_AUTH_REQUIRED_TOOLS } from "./local-auth-catalog.js";
import { createAnalyticsBundleApi } from "../../cli/src/analytics-bundle-commands.js";
import { createAnalyticsJourneySampleApi } from "../../cli/src/analytics-journey-sample-commands.js";
import { createAnalyticsMetricsApi } from "../../cli/src/analytics-metrics-commands.js";
import { createAnalyticsSettingsApi } from "../../cli/src/analytics-settings-commands.js";
import { createAnalyticsSavedFunnelApi } from "../../cli/src/analytics-saved-funnel-commands.js";
import { createCaptureRuleApi } from "../../cli/src/capture-rule-commands.js";
import { createCapturePolicyApi } from "../../cli/src/capture-policy-commands.js";
import { createImprovementSettingsApi } from "../../cli/src/improvement-settings-commands.js";
import { createMemberApi } from "../../cli/src/member-commands.js";
import { createProbeApi } from "../../cli/src/probe-commands.js";
import { createHealthCheckApi } from "../../cli/src/health-check-commands.js";
import { doctorCommand } from "../../cli/src/doctor-command.js";
import { smokeCommand } from "../../cli/src/smoke-command.js";
import { validateCommand } from "../../cli/src/validate-command.js";
import { verifyCloudCommand, verifyLocalCommand } from "../../cli/src/verify-command.js";
import { createAlertMcpTools } from "./alert-tools.js";
import { createAnalyzeMcpTools } from "./analyze-tools.js";
import { createAnalyticsMetricsMcpTools } from "./analytics-metrics-tools.js";
import { createAnalyticsSettingsMcpTools } from "./analytics-settings-tools.js";
import { createAnalyticsSavedFunnelMcpTools } from "./analytics-saved-funnel-tools.js";
import { createBillingMcpTools } from "./billing-tools.js";
import { createCaptureRuleMcpTools } from "./capture-rule-tools.js";
import { createCapturePolicyMcpTools } from "./capture-policy-tools.js";
import { createGitHubMcpTools } from "./github-tools.js";
import { createImprovementMcpTools } from "./improvement-tools.js";
import { createImprovementReviewMcpTools } from "./improvement-review-tools.js";
import { createImprovementReviewApi } from "../../../packages/improvement-review-client/src/index.js";
import { createImprovementSettingsMcpTools } from "./improvement-settings-tools.js";
import { createMemberMcpTools } from "./member-tools.js";
import { createProbeMcpTools } from "./probe-tools.js";
import { createHealthCheckMcpTools } from "./health-check-tools.js";
import { createProjectMcpTools } from "./project-tools.js";
import { createRetrievalMcpTools } from "./retrieval-tools.js";
import { createServicesMcpTools } from "./services-tools.js";
import { createSetupMcpTools } from "./setup-tools.js";
import { createSlackMcpTools } from "./slack-tools.js";
import { createTokenMcpTools } from "./token-tools.js";
import { createWebhookMcpTools } from "./webhook-tools.js";
import { createWeeklyReportMcpTools } from "./weekly-report-tools.js";

type ToolHandler = (input: Record<string, unknown>) => Promise<unknown>;
type ToolRegistry = Record<string, ToolHandler>;

const DEFAULT_API_BASE_URL = "https://api.debugbundle.com";
const MEMBER_TOKEN_ENV_VAR = "DEBUGBUNDLE_MEMBER_TOKEN";
const API_BASE_URL_ENV_VAR = "DEBUGBUNDLE_API_URL";

function readEnvMemberToken(): string | null {
  const rawToken = process.env[MEMBER_TOKEN_ENV_VAR];
  if (typeof rawToken !== "string") {
    return null;
  }

  const token = rawToken.trim();
  return token.length > 0 ? token : null;
}

function readEnvApiBaseUrl(): string | null {
  const rawBaseUrl = process.env[API_BASE_URL_ENV_VAR];
  if (typeof rawBaseUrl !== "string") {
    return null;
  }

  const baseUrl = rawBaseUrl.trim();
  return baseUrl.length > 0 ? baseUrl : null;
}

async function readLocalAuthState(): Promise<{ bearer_token: string; base_url: string } | null> {
  try {
    return await readCliAuthState({});
  } catch {
    return null;
  }
}

function withDefaultBearerToken(
  tools: ToolRegistry,
  bearerToken: string | null,
  localAuth: boolean
): ToolRegistry {
  return Object.fromEntries(
    Object.entries(tools).map(([name, handler]) => [
      name,
      async (input: Record<string, unknown>) => {
        if (localAuth && bearerToken === null && LOCAL_AUTH_REQUIRED_TOOLS.has(name)) {
          throw new Error("mcp_tool_error:auth_state_missing");
        }
        return handler({
          ...(bearerToken === null || typeof input["bearerToken"] === "string"
            ? {}
            : { bearerToken }),
          ...input
        });
      }
    ])
  );
}

export async function createDefaultMcpTools(
  input: { apiBaseUrl?: string; localAuth?: boolean; agentRead?: boolean } = {}
): Promise<ToolRegistry> {
  if (input.agentRead === true) {
    const saved = await readAgentAuthState().catch(() => null);
    const token = process.env["DEBUGBUNDLE_AGENT_TOKEN"] ?? saved?.bearer_token;
    if (token === undefined) throw new Error("agent_read_credential_required");
    const client = createAgentReadClient({
      baseUrl: input.apiBaseUrl ?? readEnvApiBaseUrl() ?? saved?.base_url ?? DEFAULT_API_BASE_URL,
      token
    });
    return {
      agent_project_summary: (value) =>
        client.read({ name: "project_summary", projectId: String(value["projectId"]) }),
      agent_list_incidents: (value) =>
        client.read({
          name: "list_incidents",
          projectId: String(value["projectId"]),
          ...(typeof value["limit"] === "number" ? { limit: value["limit"] } : {}),
          ...(typeof value["cursor"] === "string" ? { cursor: value["cursor"] } : {})
        }),
      agent_get_incident: (value) =>
        client.read({
          name: "get_incident",
          projectId: String(value["projectId"]),
          incidentId: String(value["incidentId"])
        }),
      agent_get_incident_context: (value) =>
        client.read({
          name: "get_incident_context",
          projectId: String(value["projectId"]),
          incidentId: String(value["incidentId"])
        }),
      agent_get_bundle: (value) =>
        client.read({
          name: "get_bundle",
          projectId: String(value["projectId"]),
          incidentId: String(value["incidentId"])
        })
    };
  }
  const authState = await readLocalAuthState();
  const baseUrl =
    input.apiBaseUrl ?? readEnvApiBaseUrl() ?? authState?.base_url ?? DEFAULT_API_BASE_URL;
  const defaultBearerToken = readEnvMemberToken() ?? authState?.bearer_token ?? null;
  const httpClient = createCliHttpClient({ baseUrl });
  const retrievalApi = createRetrievalApi(httpClient);

  return withDefaultBearerToken(
    {
      ...createSetupMcpTools({
        doctorCommand,
        validateCommand,
        verifyLocalCommand,
        verifyCloudCommand,
        smokeCommand
      }),
      ...createAnalyzeMcpTools({
        analyzeCommand
      }),
      ...createRetrievalMcpTools({
        ...retrievalApi,
        getLogs: (requestInput) => retrievalApi.listLogs(requestInput)
      }),
      get_incident_trends: (input) =>
        getIncidentTrends(
          httpClient,
          String(input["bearerToken"]),
          typeof input["timezone"] === "string" ? input["timezone"] : undefined,
          typeof input["projectId"] === "string" ? input["projectId"] : undefined
        ),
      ...createImprovementMcpTools(retrievalApi),
      ...createImprovementReviewMcpTools(createImprovementReviewApi(httpClient)),
      ...createServicesMcpTools(retrievalApi),
      ...createTokenMcpTools(createTokenManagementApi(httpClient)),
      ...createOrganizationMcpTools(createOrganizationApi(httpClient)),
      ...createReferralMcpTools(createReferralApi(httpClient)),
      ...createOfferMcpTools(createOfferApi(httpClient)),
      ...createAvailabilityMaintenanceMcpTools(createAvailabilityMaintenanceClient(httpClient)),
      ...createReportMcpTools(createReportApi(httpClient)),
      ...createReportRunMcpTools(createReportRunApi(httpClient), { source_base_url: baseUrl }),
      ...createReportPdfMcpTools(createReportPdfApi(httpClient), { apiBaseUrl: baseUrl }),
      ...createReportDeliveryMcpTools(createReportDeliveryApi(httpClient)),
      ...createWebhookMcpTools(createWebhookApi(httpClient)),
      ...createSlackMcpTools(createSlackApi(httpClient)),
      ...createWeeklyReportMcpTools(createWeeklyReportApi(httpClient)),
      ...createAlertMcpTools(createAlertApi(httpClient)),
      ...createProjectMcpTools(createProjectManagementApi(httpClient)),
      ...createServiceDefinitionMcpTools(createProjectServicesApi(httpClient)),
      ...createProjectMergeMcpTools(createProjectMergesApi(httpClient)),
      ...createAnalyticsMetricsMcpTools({
        ...createAnalyticsMetricsApi(httpClient),
        ...createAnalyticsBundleApi(httpClient),
        ...createAnalyticsJourneySampleApi(httpClient)
      }),
      ...createAnalyticsSettingsMcpTools(createAnalyticsSettingsApi(httpClient)),
      ...createPublicStatusMcpTools(createPublicStatusApi(httpClient)),
      ...createNotificationMcpTools(createNotificationApi(httpClient)),
      ...createAnalyticsFlowMcpTools(createAnalyticsFlowApi(httpClient)),
      ...createAnalyticsSavedFunnelMcpTools(createAnalyticsSavedFunnelApi(httpClient)),
      ...createCaptureRuleMcpTools(createCaptureRuleApi(httpClient)),
      get_project_security: (input: Record<string, unknown>) =>
        securityRequest(httpClient, {
          bearerToken: String(input["bearerToken"]),
          projectId: String(input["projectId"]),
          operation: SecurityReadSchema.parse(input["operation"])
        }),
      manage_project_security: (input: Record<string, unknown>) =>
        securityRequest(httpClient, {
          bearerToken: String(input["bearerToken"]),
          projectId: String(input["projectId"]),
          operation: SecurityChangeSchema.parse(input["operation"])
        }),
      ...createCapturePolicyMcpTools(createCapturePolicyApi(httpClient)),
      ...createImprovementSettingsMcpTools(createImprovementSettingsApi(httpClient)),
      ...createProbeMcpTools(createProbeApi(httpClient)),
      ...createHealthCheckMcpTools(createHealthCheckApi(httpClient)),
      ...createBillingMcpTools(createBillingApi(httpClient)),
      ...createMemberMcpTools(createMemberApi(httpClient)),
      ...createGitHubMcpTools(createGitHubManagementApi(httpClient))
    },
    defaultBearerToken,
    input.localAuth === true
  );
}

export type { ToolHandler, ToolRegistry };
import { createReportMcpTools } from "./report-tools.js";
import {
  createReportApi,
  createReportRunApi,
  createReportPdfApi,
  createReportDeliveryApi
} from "../../../packages/report-client/src/index.js";
import { createReportRunMcpTools } from "./report-run-tools.js";
import { createReportPdfMcpTools } from "./report-pdf-tools.js";
import { createReportDeliveryMcpTools } from "./report-delivery-tools.js";
