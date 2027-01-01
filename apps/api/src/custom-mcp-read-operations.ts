import { z } from "zod";

import {
  CustomMcpToolError,
  type CustomHostedExtendedOperation
} from "../../../packages/mcp-core/src/index.js";
import {
  DEFAULT_NOISE_SHIELD,
  PRESET_DEFAULTS,
  getCapturePolicyOverrides,
  getDefaultPreset,
  isImmediateRequestIncident,
  resolvePolicy
} from "../../../packages/shared-types/src/index.js";
import { requestSecurityCoverage } from "../../../packages/shared-types/src/request-security.js";
import { sanitizePublicStatusText } from "../../../packages/storage/src/public-status-projection.js";

import { parseLogsCursor, serializeCursorTimestamp } from "./api-helpers.js";
import { publicStatusUrl } from "./routes/public-status.js";
import {
  optBool,
  optNum,
  optStr,
  requireCustomProjectAccess,
  str,
  type CustomMcpOperationsDeps
} from "./custom-mcp-ops-context.js";

function decodeAlertGroupCursor(
  value: string | undefined
): { created_at: string; id: string } | undefined {
  if (value === undefined) return undefined;
  try {
    const parsed = z
      .object({ created_at: z.string().min(1).max(64), id: z.string().guid() })
      .strict()
      .safeParse(JSON.parse(Buffer.from(value, "base64url").toString("utf8")));
    if (!parsed.success || !Number.isFinite(Date.parse(parsed.data.created_at))) {
      throw new CustomMcpToolError("custom_mcp_invalid_cursor");
    }
    return parsed.data;
  } catch (error) {
    if (error instanceof CustomMcpToolError) throw error;
    throw new CustomMcpToolError("custom_mcp_invalid_cursor");
  }
}

function encodeAlertGroupCursor(cursor: { created_at: string; id: string } | null): string | null {
  return cursor === null ? null : Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function createCustomMcpReadOperations(
  deps: CustomMcpOperationsDeps
): Record<
  | "list_incident_logs"
  | "get_incident_trends"
  | "list_security_findings"
  | "get_security_finding"
  | "get_capture_settings"
  | "list_alerts"
  | "list_alert_groups"
  | "list_webhooks"
  | "get_github_automation"
  | "list_probes"
  | "get_public_status_page",
  CustomHostedExtendedOperation
> {
  const { dependencies } = deps;

  const loadRequestSecurityCoverage = async (
    organizationId: string,
    organizationPlan: Parameters<typeof getDefaultPreset>[0],
    projectId: string
  ): Promise<ReturnType<typeof requestSecurityCoverage> | null> => {
    if (!dependencies.capturePolicyManagement || !dependencies.captureRuleManagement) {
      return null;
    }
    const stored = await dependencies.capturePolicyManagement.getCapturePolicyForProject({
      organization_id: organizationId,
      project_id: projectId
    });
    const preset = getDefaultPreset(organizationPlan);
    const resolved = stored ? resolvePolicy(stored) : { preset, ...PRESET_DEFAULTS[preset] };
    const rules = await dependencies.captureRuleManagement.listActiveCaptureRulesForProject({
      project_id: projectId,
      now: new Date().toISOString()
    });
    return requestSecurityCoverage(resolved, rules.length > 0);
  };

  return {
    async list_incident_logs({ principal, input }) {
      const incidentId = str(input, "incidentId");
      const level = optStr(input, "level");
      const limit = optNum(input, "limit") ?? 25;
      const rawCursor = optStr(input, "cursor");
      const cursor = parseLogsCursor(rawCursor);
      if (rawCursor !== undefined && cursor === null) {
        throw new CustomMcpToolError("custom_mcp_invalid_cursor");
      }

      const incident = await dependencies.incidentRetrieval.getIncidentForOrganization({
        organization_id: principal.organizationId,
        incident_id: incidentId,
        user_id: principal.userId,
        include_organization_grants: true
      });
      if (incident === null) {
        throw new CustomMcpToolError("custom_mcp_incident_not_found");
      }
      await requireCustomProjectAccess(deps, principal, incident.project_id, "read");

      const logs = await dependencies.incidentRetrieval.listIncidentLogsForOrganization({
        organization_id: principal.organizationId,
        user_id: principal.userId,
        incident_id: incidentId,
        include_organization_grants: true,
        limit,
        ...(level === undefined ? {} : { level }),
        ...(cursor === null ? {} : { cursor })
      });
      const last = logs.length >= limit ? logs.at(-1) : undefined;
      return {
        incident_id: incidentId,
        logs,
        next_cursor:
          last === undefined
            ? null
            : `${serializeCursorTimestamp(last.occurred_at)}|${last.event_id}`
      };
    },

    async get_incident_trends({ principal, input }) {
      if (dependencies.incidentRetrieval.readTrends === undefined) {
        throw new CustomMcpToolError("custom_mcp_unavailable", "Incident trends are unavailable.");
      }
      const projectId = optStr(input, "projectId");
      if (projectId !== undefined) {
        await requireCustomProjectAccess(deps, principal, projectId, "read");
      }
      let timezone = optStr(input, "timezone") ?? "UTC";
      try {
        timezone = new Intl.DateTimeFormat("en", { timeZone: timezone }).resolvedOptions().timeZone;
      } catch {
        throw new CustomMcpToolError("custom_mcp_invalid_input", "Invalid IANA timezone.");
      }

      const scopedOriginIds =
        principal.allowedProjectIds !== undefined && principal.allowedProjectIds !== null
          ? [...principal.allowedProjectIds]
          : undefined;
      const trends = await dependencies.incidentRetrieval.readTrends({
        user_id: principal.userId,
        include_organization_grants: true,
        organization_scope_id: principal.organizationId,
        ...(scopedOriginIds === undefined ? {} : { origin_project_ids: scopedOriginIds }),
        ...(projectId === undefined ? {} : { project_id: projectId }),
        timezone
      });
      return { trends };
    },

    async list_security_findings({ principal, input }) {
      const projectId = str(input, "projectId");
      const access = await requireCustomProjectAccess(deps, principal, projectId, "read", {
        requireCanonicalProject: true
      });
      const store = dependencies.security;
      if (store === undefined) {
        throw new CustomMcpToolError(
          "custom_mcp_unavailable",
          "Security monitoring is unavailable."
        );
      }
      const status = (optStr(input, "status") ?? "open") as
        | "open"
        | "resolved"
        | "snoozed"
        | "expected"
        | "all";
      const limit = optNum(input, "limit") ?? 20;
      const offset = optNum(input, "offset") ?? 0;

      const [summary, page, sources, requestCoverage] = await Promise.all([
        store.summary(projectId),
        store.findings(projectId, { status, limit, offset }),
        store.sources(projectId),
        loadRequestSecurityCoverage(
          access.organization_id,
          access.organization_plan,
          projectId
        ).catch(() => null)
      ]);
      return {
        project_id: projectId,
        summary,
        request_coverage: requestCoverage,
        sources,
        findings: page.findings,
        total_count: page.total_count,
        more: page.more
      };
    },

    async get_security_finding({ principal, input }) {
      const projectId = str(input, "projectId");
      const findingId = str(input, "findingId");
      const access = await requireCustomProjectAccess(deps, principal, projectId, "read", {
        requireCanonicalProject: true
      });
      const store = dependencies.security;
      if (store === undefined) {
        throw new CustomMcpToolError(
          "custom_mcp_unavailable",
          "Security monitoring is unavailable."
        );
      }

      const page = await store.findings(projectId, {
        id: findingId,
        readCoverage: () =>
          loadRequestSecurityCoverage(
            access.organization_id,
            access.organization_plan,
            projectId
          ).catch(() => null)
      });
      const finding = page.findings[0];
      if (finding === undefined) {
        throw new CustomMcpToolError("custom_mcp_finding_not_found");
      }
      return { project_id: projectId, finding };
    },

    async get_capture_settings({ principal, input }) {
      const projectId = str(input, "projectId");
      const include404 = optBool(input, "include404Suggestions") === true;
      const access = await requireCustomProjectAccess(deps, principal, projectId, "read");

      const defaultPreset = getDefaultPreset(access.organization_plan);
      const record =
        (await dependencies.capturePolicyManagement?.getCapturePolicyForProject({
          organization_id: access.organization_id,
          project_id: projectId
        })) ?? null;
      const policy =
        record !== null
          ? resolvePolicy(record)
          : {
              preset: defaultPreset,
              ...PRESET_DEFAULTS[defaultPreset],
              noise_shield: DEFAULT_NOISE_SHIELD
            };
      const overrides =
        record !== null
          ? getCapturePolicyOverrides(record)
          : {
              capture_logs: null,
              capture_request_events: null,
              capture_breadcrumbs: null,
              capture_probe_events: null,
              immediate_client_error_statuses: null,
              immediate_client_error_path_rules: null,
              noise_shield: null
            };
      const [rules, noiseShieldStats] = await Promise.all([
        dependencies.captureRuleManagement
          ?.listCaptureRulesForProject({
            organization_id: access.organization_id,
            actor_user_id: principal.userId,
            project_id: projectId
          })
          .catch(() => []) ?? Promise.resolve([]),
        dependencies.noiseShieldStore
          ?.getNoiseShieldStats({ project_id: projectId, window_days: 7 })
          .catch(() => undefined) ?? Promise.resolve(undefined)
      ]);

      let route404Suggestions: unknown;
      if (include404 && dependencies.capturePolicyManagement?.listRequestRouteEvidence) {
        if (policy.capture_request_events !== "all") {
          route404Suggestions = { coverage: "limited", suggestions: [] };
        } else {
          const evidence = await dependencies.capturePolicyManagement.listRequestRouteEvidence({
            organization_id: access.organization_id,
            project_id: projectId
          });
          route404Suggestions = {
            coverage: "all_requests",
            suggestions: evidence.map((item) => ({
              ...item,
              already_promoted: isImmediateRequestIncident({
                responseStatus: 404,
                requestPath: item.route,
                httpMethod: item.method,
                capturePreset: policy.preset,
                immediateClientErrorStatuses: policy.immediate_client_error_statuses,
                immediateClientErrorPathRules: policy.immediate_client_error_path_rules
              })
            }))
          };
        }
      }

      return {
        project_id: projectId,
        access_mode:
          access.effective_role === "owner" || access.effective_role === "admin"
            ? "manage"
            : "preview",
        policy,
        overrides,
        ...(noiseShieldStats === undefined ? {} : { noise_shield_stats: noiseShieldStats }),
        rules,
        ...(route404Suggestions === undefined ? {} : { route_404_suggestions: route404Suggestions })
      };
    },

    async list_alerts({ principal, input }) {
      const projectId = str(input, "projectId");
      const limit = optNum(input, "limit") ?? 50;
      const access = await requireCustomProjectAccess(deps, principal, projectId, "read");

      const alerts =
        (await dependencies.alertManagement?.listAlertsForOrganization({
          organization_id: access.organization_id,
          project_id: projectId,
          limit,
          include_scope: true
        })) ?? [];

      const rawSlack =
        (await dependencies.slackManagement?.listSlackDestinationsForProjectInOrganization({
          organization_id: access.organization_id,
          project_id: projectId,
          limit: 50
        })) ?? [];
      const slackDestinations = rawSlack.map((destination) => ({
        slack_destination_id: destination.slack_destination_id,
        slack_team_id: destination.slack_team_id,
        slack_team_name: destination.slack_team_name,
        slack_channel_id: destination.slack_channel_id,
        slack_channel_name: destination.slack_channel_name,
        created_at: destination.created_at
      }));

      const coverageService = optStr(input, "coverageService");
      let coverage: unknown;
      if (coverageService !== undefined && dependencies.readAlertCoverage !== undefined) {
        const env = optStr(input, "coverageEnvironment") ?? "production";
        const sev = (optStr(input, "coverageSeverity") ?? "high") as
          | "low"
          | "medium"
          | "high"
          | "critical";
        coverage = await dependencies.readAlertCoverage({
          project_id: projectId,
          organization_id: access.organization_id,
          service: coverageService,
          environment: env,
          severity: sev,
          ...(deps.requestContext.memberEmail === undefined
            ? {}
            : { viewer_email: deps.requestContext.memberEmail })
        });
      }

      return {
        project_id: projectId,
        alerts,
        slack_destinations: slackDestinations,
        ...(coverage === undefined ? {} : { coverage })
      };
    },

    async list_alert_groups({ principal, input }) {
      const projectId = str(input, "projectId");
      const limit = optNum(input, "limit") ?? 25;
      const cursor = decodeAlertGroupCursor(optStr(input, "cursor"));
      const access = await requireCustomProjectAccess(deps, principal, projectId, "read");
      if (dependencies.alertGroupInspection === undefined) {
        return { project_id: projectId, groups: [], next_cursor: null };
      }

      const groupId = optStr(input, "groupId");
      const kind = optStr(input, "kind") as "direct" | "email_digest" | undefined;
      if (groupId !== undefined) {
        if (kind === undefined) {
          throw new CustomMcpToolError(
            "custom_mcp_invalid_input",
            "Provide kind ('direct' or 'email_digest') when inspecting a specific groupId."
          );
        }
        const detail = await dependencies.alertGroupInspection.getGroupForOrganization({
          organization_id: access.organization_id,
          project_id: projectId,
          authorized_origin_ids: access.origin_project_ids ?? [projectId],
          kind,
          group_id: groupId,
          limit,
          ...(cursor === undefined ? {} : { after: cursor })
        });
        if (detail === null) {
          throw new CustomMcpToolError("custom_mcp_not_found", "Alert group not found.");
        }
        return {
          project_id: projectId,
          group: detail.group,
          members: detail.members,
          next_cursor: encodeAlertGroupCursor(detail.next_cursor)
        };
      }

      const listed = await dependencies.alertGroupInspection.listGroupsForOrganization({
        organization_id: access.organization_id,
        project_id: projectId,
        authorized_origin_ids: access.origin_project_ids ?? [projectId],
        limit,
        ...(cursor === undefined ? {} : { before: cursor })
      });
      return {
        project_id: projectId,
        groups: listed?.groups ?? [],
        next_cursor: encodeAlertGroupCursor(listed?.next_cursor ?? null)
      };
    },

    async list_webhooks({ principal, input }) {
      const projectId = str(input, "projectId");
      const limit = optNum(input, "limit") ?? 25;
      const webhookId = optStr(input, "webhookId");
      const access = await requireCustomProjectAccess(deps, principal, projectId, "read");
      if (dependencies.webhookManagement === undefined) {
        return { project_id: projectId, webhooks: [] };
      }

      if (webhookId !== undefined) {
        const webhook = await dependencies.webhookManagement.getWebhookForOrganization({
          organization_id: access.organization_id,
          project_id: projectId,
          webhook_id: webhookId
        });
        if (webhook === null) {
          throw new CustomMcpToolError("custom_mcp_not_found", "Webhook not found.");
        }
        const scopedDeliveries =
          await dependencies.webhookDelivery.listDeliveriesForWebhookInOrganization({
            organizationId: access.organization_id,
            webhookId,
            limit
          });
        return {
          project_id: projectId,
          webhook,
          deliveries: scopedDeliveries?.deliveries ?? []
        };
      }

      const webhooks =
        (await dependencies.webhookManagement.listWebhooksForOrganization({
          organization_id: access.organization_id,
          project_id: projectId,
          limit
        })) ?? [];
      return { project_id: projectId, webhooks };
    },

    async get_github_automation({ principal, input }) {
      const projectId = str(input, "projectId");
      const limit = optNum(input, "limit") ?? 20;
      const deliveryStatus = optStr(input, "deliveryStatus") as
        | "pending"
        | "retrying"
        | "delivered"
        | "failed"
        | "skipped"
        | undefined;
      const access = await requireCustomProjectAccess(deps, principal, projectId, "read");
      const gh = dependencies.githubManagement;
      if (gh === undefined) {
        throw new CustomMcpToolError(
          "custom_mcp_unavailable",
          "GitHub integration is not configured."
        );
      }

      const [installation, repo, rules, deliveries] = await Promise.all([
        gh.getInstallationForOrganization({ organization_id: access.organization_id }),
        gh.getProjectRepoForOrganization({
          organization_id: access.organization_id,
          project_id: projectId
        }),
        gh.listProjectRulesForOrganization({
          organization_id: access.organization_id,
          project_id: projectId
        }),
        gh.listProjectDeliveriesForOrganization({
          organization_id: access.organization_id,
          project_id: projectId,
          ...(deliveryStatus === undefined ? {} : { status: deliveryStatus }),
          limit
        })
      ]);
      return {
        project_id: projectId,
        installation,
        repo,
        rules: rules ?? [],
        deliveries
      };
    },

    async list_probes({ principal, input }) {
      const projectId = str(input, "projectId");
      const access = await requireCustomProjectAccess(deps, principal, projectId, "read");
      const listed = await dependencies.probeManagement?.listActiveProbesForProjectInOrganization({
        organization_id: access.organization_id,
        project_id: projectId,
        now: new Date().toISOString()
      });
      return {
        project_id: projectId,
        activations: listed?.activations ?? []
      };
    },

    async get_public_status_page({ principal, input }) {
      const projectId = str(input, "projectId");
      const includePreview = optBool(input, "includePreview") === true;
      const includeOptions = optBool(input, "includeOptions") === true;
      const access = await requireCustomProjectAccess(deps, principal, projectId, "read");
      const store = dependencies.publicStatusPages;
      if (store === undefined) {
        throw new CustomMcpToolError(
          "custom_mcp_unavailable",
          "Public status pages are unavailable."
        );
      }

      const manage = access.effective_role === "owner";
      const scope = {
        project_id: projectId,
        organization_id: access.organization_id,
        owner_user_id: access.owner_user_id
      };
      const raw = await store.getSettings(scope);
      const visible = manage
        ? raw
        : {
            public_id: raw.settings.enabled ? raw.public_id : null,
            settings: {
              title: raw.settings.enabled
                ? sanitizePublicStatusText(raw.settings.title)
                : "Public status page",
              enabled: raw.settings.enabled,
              projects: [{ project_id: projectId, check_ids: [] }]
            }
          };
      const publicUrl =
        visible.public_id === null
          ? null
          : publicStatusUrl(
              dependencies.publicStatusBaseUrl ?? `${deps.dashboardBaseUrl}/status`,
              visible.public_id
            );

      const preview =
        manage && includePreview ? await store.preview(scope, true).catch(() => null) : undefined;
      const options =
        manage && includeOptions
          ? await store.listOptions(scope).catch(() => undefined)
          : undefined;

      return {
        project_id: projectId,
        access_mode: manage ? "manage" : "preview",
        public_id: visible.public_id,
        public_url: publicUrl,
        settings: visible.settings,
        ...(preview === undefined ? {} : { preview }),
        ...(options === undefined ? {} : { options })
      };
    }
  };
}
