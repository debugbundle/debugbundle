import {
  AlertCoverageSchema,
  type AlertCoverage,
  type AlertCoverageQuery
} from "../../shared-types/src/alert-coverage.js";
import { z } from "zod";
import { AlertEnvironmentsSchema } from "../../shared-types/src/alert-environments.js";
import { AlertScopeSchema } from "../../shared-types/src/alert-scope.js";

export const AlertChannelSchema = z.enum(["email", "slack", "discord", "webhook"]);
export const AlertConditionTypeSchema = z.enum([
  "new_incident",
  "incident_regressed",
  "error_spike",
  "severity_threshold",
  "regression_after_deploy",
  "security_finding"
]);
export const AlertSeverityLifecycleScopeSchema = z.enum([
  "new_incident",
  "incident_regressed",
  "both"
]);

export const AlertSchema = z
  .object({
    alert_id: z.string(),
    project_id: z.string(),
    created_by_user_id: z.string(),
    service_id: z.string().nullable(),
    channel: AlertChannelSchema,
    condition_type: AlertConditionTypeSchema,
    severity_min: z.enum(["low", "medium", "high", "critical"]).nullable(),
    severity_lifecycle_scope: AlertSeverityLifecycleScopeSchema.nullable().optional().default(null),
    cooldown_seconds: z.number().int().min(0),
    config: z.record(z.string(), z.unknown()),
    signing_secret: z.string().optional(),
    is_enabled: z.boolean(),
    created_at: z.string(),
    updated_at: z.string(),
    scope: AlertScopeSchema.nullable().optional(),
    environments: AlertEnvironmentsSchema.optional()
  })
  .strict();

export const AlertListResponseSchema = z
  .object({
    alerts: z.array(AlertSchema.omit({ signing_secret: true }).strict())
  })
  .strict();

export const AlertResponseSchema = z
  .object({
    alert: AlertSchema
  })
  .strict();

export const AlertGroupSummarySchema = z
  .object({
    group_id: z.string().guid(),
    kind: z.enum(["direct", "email_digest"]),
    project_id: z.string().guid(),
    alert_id: z.string().guid().nullable(),
    root_incident_id: z.string().guid().nullable(),
    channel: AlertChannelSchema,
    status: z.enum(["pending", "delivered", "failed"]),
    member_count: z.number().int().min(0),
    created_at: z.string(),
    delivered_at: z.string().nullable()
  })
  .strict();
export const AlertGroupMemberSchema = z
  .object({
    incident_id: z.string().guid(),
    condition_type: z.string(),
    created_at: z.string()
  })
  .strict();
export const AlertGroupListResponseSchema = z
  .object({
    groups: z.array(AlertGroupSummarySchema),
    next_cursor: z.string().nullable()
  })
  .strict();
export const AlertGroupResponseSchema = z
  .object({
    group: AlertGroupSummarySchema,
    members: z.array(AlertGroupMemberSchema),
    next_cursor: z.string().nullable()
  })
  .strict();

export const ApiErrorResponseSchema = z
  .object({
    error: z.string()
  })
  .strict();

export type AlertRecord = z.infer<typeof AlertSchema>;
export type AlertChannel = z.infer<typeof AlertChannelSchema>;
export type AlertConditionType = z.infer<typeof AlertConditionTypeSchema>;
export type AlertSeverityLifecycleScope = z.infer<typeof AlertSeverityLifecycleScopeSchema>;
export type AlertGroupListResponse = z.infer<typeof AlertGroupListResponseSchema>;
export type AlertGroupResponse = z.infer<typeof AlertGroupResponseSchema>;

export interface HttpRequestInput {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  bearerToken: string;
  body?: unknown;
}

export interface HttpResponse {
  status: number;
  body: unknown;
}

export interface HttpClient {
  request(input: HttpRequestInput): Promise<HttpResponse>;
}

export class AlertApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(`alert_api_error: ${status}:${code}`);
    this.status = status;
    this.code = code;
  }
}

function parseApiError(status: number, body: unknown): never {
  const parsed = ApiErrorResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new AlertApiError(status, "unknown_error");
  }

  throw new AlertApiError(status, parsed.data.error);
}

export function shouldRetryWithoutAlertScope(status: number, body: unknown): boolean {
  const error = ApiErrorResponseSchema.safeParse(body);
  return status === 400 && error.success && error.data.error === "invalid_query";
}

function buildQuery(input: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) {
      params.set(key, String(value));
    }
  }

  const query = params.toString();
  return query.length === 0 ? "" : `?${query}`;
}

async function expectAlertList(responsePromise: Promise<HttpResponse>): Promise<AlertRecord[]> {
  const response = await responsePromise;
  if (response.status < 200 || response.status >= 300) {
    parseApiError(response.status, response.body);
  }

  const parsed = AlertListResponseSchema.safeParse(response.body);
  if (!parsed.success) {
    throw new AlertApiError(response.status, "invalid_response_shape");
  }

  return parsed.data.alerts;
}

async function expectAlert(responsePromise: Promise<HttpResponse>): Promise<AlertRecord> {
  const response = await responsePromise;
  if (response.status < 200 || response.status >= 300) {
    parseApiError(response.status, response.body);
  }

  const parsed = AlertResponseSchema.safeParse(response.body);
  if (!parsed.success) {
    throw new AlertApiError(response.status, "invalid_response_shape");
  }

  return parsed.data.alert;
}

export function createAlertApi(client: HttpClient): {
  getAlertCoverage(
    input: AlertCoverageQuery & { bearerToken: string; projectId: string }
  ): Promise<AlertCoverage>;
  listAlerts(input: {
    bearerToken: string;
    projectId: string;
    limit?: number;
    includeScope?: boolean;
    includeEnvironments?: boolean;
  }): Promise<AlertRecord[]>;
  listAlertGroups(input: {
    bearerToken: string;
    projectId: string;
    limit?: number;
    cursor?: string;
  }): Promise<AlertGroupListResponse>;
  getAlertGroup(input: {
    bearerToken: string;
    projectId: string;
    kind: "direct" | "email_digest";
    groupId: string;
    limit?: number;
    cursor?: string;
  }): Promise<AlertGroupResponse>;
  createAlert(input: {
    bearerToken: string;
    projectId: string;
    serviceId?: string;
    environments?: string[];
    channel: AlertChannel;
    conditionType: AlertConditionType;
    severityMin?: "low" | "medium" | "high" | "critical";
    severityLifecycleScope?: AlertSeverityLifecycleScope;
    cooldownSeconds?: number;
    config: Record<string, unknown>;
    isEnabled?: boolean;
  }): Promise<AlertRecord>;
  updateAlert(input: {
    projectScope?: "current_project";
    bearerToken: string;
    projectId: string;
    alertId: string;
    serviceId?: string | null;
    environments?: string[];
    channel?: AlertChannel;
    conditionType?: AlertConditionType;
    severityMin?: "low" | "medium" | "high" | "critical" | null;
    severityLifecycleScope?: AlertSeverityLifecycleScope | null;
    cooldownSeconds?: number;
    config?: Record<string, unknown> | null;
    rotateSigningSecret?: boolean;
    isEnabled?: boolean;
  }): Promise<AlertRecord>;
  deleteAlert(input: {
    bearerToken: string;
    projectId: string;
    alertId: string;
  }): Promise<{ alert_id: string }>;
} {
  return {
    async getAlertCoverage({ bearerToken, projectId, ...query }) {
      const response = await client.request({
        method: "GET",
        path: `/v1/projects/${encodeURIComponent(projectId)}/alert-coverage${buildQuery(query)}`,
        bearerToken
      });
      if (response.status !== 200) parseApiError(response.status, response.body);
      const result = z.strictObject({ coverage: AlertCoverageSchema }).safeParse(response.body);
      if (!result.success) throw new AlertApiError(response.status, "invalid_response_shape");
      return result.data.coverage;
    },
    async listAlerts(input) {
      const query = {
        project_id: input.projectId,
        limit: input.limit,
        include_scope: input.includeScope === true ? "true" : undefined,
        include_environments: input.includeEnvironments === true ? "true" : undefined
      };
      const request = (): ReturnType<typeof client.request> =>
        client.request({
          method: "GET",
          path: `/v1/alerts${buildQuery(query)}`,
          bearerToken: input.bearerToken
        });
      let response = await request();
      if (
        query.include_environments &&
        shouldRetryWithoutAlertScope(response.status, response.body)
      ) {
        query.include_environments = undefined;
        response = await request();
      }
      // Strict predecessor servers reject the new query key. Retry only this
      // bounded read, never authorization failures, and leave scope unavailable.
      if (
        input.includeScope === true &&
        shouldRetryWithoutAlertScope(response.status, response.body)
      ) {
        query.include_scope = undefined;
        response = await request();
      }
      return expectAlertList(Promise.resolve(response));
    },

    async listAlertGroups(input) {
      const response = await client.request({
        method: "GET",
        path: `/v1/alert-groups${buildQuery({ project_id: input.projectId, limit: input.limit, cursor: input.cursor })}`,
        bearerToken: input.bearerToken
      });
      if (response.status < 200 || response.status >= 300)
        parseApiError(response.status, response.body);
      const parsed = AlertGroupListResponseSchema.safeParse(response.body);
      if (!parsed.success) throw new AlertApiError(response.status, "invalid_response_shape");
      return parsed.data;
    },

    async getAlertGroup(input) {
      const response = await client.request({
        method: "GET",
        path: `/v1/alert-groups/${input.kind}/${encodeURIComponent(input.groupId)}${buildQuery({ project_id: input.projectId, limit: input.limit, cursor: input.cursor })}`,
        bearerToken: input.bearerToken
      });
      if (response.status < 200 || response.status >= 300)
        parseApiError(response.status, response.body);
      const parsed = AlertGroupResponseSchema.safeParse(response.body);
      if (!parsed.success) throw new AlertApiError(response.status, "invalid_response_shape");
      return parsed.data;
    },

    async createAlert(input) {
      const body: {
        project_id: string;
        service_id?: string;
        environments?: string[];
        channel: AlertChannel;
        condition_type: AlertConditionType;
        severity_min?: "low" | "medium" | "high" | "critical";
        severity_lifecycle_scope?: AlertSeverityLifecycleScope;
        cooldown_seconds?: number;
        config: Record<string, unknown>;
        signing?: "hmac_sha256_v1";
        is_enabled?: boolean;
      } = {
        project_id: input.projectId,
        channel: input.channel,
        condition_type: input.conditionType,
        config: input.config
      };
      if (input.channel === "webhook") {
        body.signing = "hmac_sha256_v1";
      }

      if (input.environments !== undefined) body.environments = input.environments;
      if (input.serviceId !== undefined) {
        body.service_id = input.serviceId;
      }
      if (input.severityMin !== undefined) {
        body.severity_min = input.severityMin;
      }
      if (input.severityLifecycleScope !== undefined) {
        body.severity_lifecycle_scope = input.severityLifecycleScope;
      }
      if (input.cooldownSeconds !== undefined) {
        body.cooldown_seconds = input.cooldownSeconds;
      }
      if (input.isEnabled !== undefined) {
        body.is_enabled = input.isEnabled;
      }

      return expectAlert(
        client.request({
          method: "POST",
          path: "/v1/alerts",
          bearerToken: input.bearerToken,
          body
        })
      );
    },

    async updateAlert(input) {
      const body: {
        project_scope?: "current_project";
        service_id?: string | null;
        environments?: string[];
        channel?: AlertChannel;
        condition_type?: AlertConditionType;
        severity_min?: "low" | "medium" | "high" | "critical" | null;
        severity_lifecycle_scope?: AlertSeverityLifecycleScope | null;
        cooldown_seconds?: number;
        config?: Record<string, unknown> | null;
        rotate_signing_secret?: true;
        is_enabled?: boolean;
      } = {};

      if (input.projectScope) body.project_scope = input.projectScope;

      if (input.environments !== undefined) body.environments = input.environments;
      if (input.serviceId !== undefined) {
        body.service_id = input.serviceId;
      }
      if (input.channel !== undefined) {
        body.channel = input.channel;
      }
      if (input.conditionType !== undefined) {
        body.condition_type = input.conditionType;
      }
      if (input.severityMin !== undefined) {
        body.severity_min = input.severityMin;
      }
      if (input.severityLifecycleScope !== undefined) {
        body.severity_lifecycle_scope = input.severityLifecycleScope;
      }
      if (input.cooldownSeconds !== undefined) {
        body.cooldown_seconds = input.cooldownSeconds;
      }
      if (input.config !== undefined) {
        body.config = input.config;
      }
      if (input.rotateSigningSecret === true) {
        body.rotate_signing_secret = true;
      }
      if (input.isEnabled !== undefined) {
        body.is_enabled = input.isEnabled;
      }

      return expectAlert(
        client.request({
          method: "PATCH",
          path: `/v1/alerts/${input.alertId}${buildQuery({ project_id: input.projectId })}`,
          bearerToken: input.bearerToken,
          body
        })
      );
    },

    async deleteAlert(input) {
      const response = await client.request({
        method: "DELETE",
        path: `/v1/alerts/${input.alertId}${buildQuery({ project_id: input.projectId })}`,
        bearerToken: input.bearerToken
      });

      if (response.status < 200 || response.status >= 300) {
        parseApiError(response.status, response.body);
      }

      return { alert_id: input.alertId };
    }
  };
}
