import type { AlertCoverageQuery } from "../../../packages/shared-types/src/alert-coverage.js";
import { AlertApiError } from "../../../packages/alert-client/src/index.js";
import type {
  AlertChannel,
  AlertConditionType,
  AlertRecord,
  AlertGroupListResponse,
  AlertGroupResponse,
  AlertSeverityLifecycleScope
} from "../../../packages/alert-client/src/index.js";
import { createAuthenticatedAlertApi, runAuthenticatedCliCommand } from "./auth-context.js";
import type { CliCommandResult } from "./token-commands.js";

function mapErrorToExitCode(error: unknown): number {
  if (!(error instanceof AlertApiError)) {
    return 1;
  }

  if (error.status === 401) {
    return 2;
  }
  if (error.status === 404) {
    return 3;
  }
  if (error.status === 400) {
    return 4;
  }

  return 1;
}

export function getAlertCoverageWithAuthCommand(
  input: AlertCoverageQuery & { projectId: string; authFilePath?: string; json?: boolean }
): Promise<CliCommandResult> {
  return runAuthenticatedCliCommand(input, {
    createApi: createAuthenticatedAlertApi,
    dependencies: undefined,
    runCommand: async (authState, api) => {
      const { projectId, service, environment, severity, availability, json } = input;
      try {
        const coverage = await api.getAlertCoverage({
          projectId,
          service,
          environment,
          severity,
          ...(availability === undefined ? {} : { availability }),
          bearerToken: authState.bearer_token
        });
        return {
          exitCode: 0,
          output: json
            ? JSON.stringify({ coverage })
            : [
                ...(coverage.complete ? [] : ["Some rules could not be verified."]),
                ...(["new_incident", "incident_regressed"] as const).map(
                  (event) =>
                    `${event}: ${Object.entries(coverage[event])
                      .map(([channel, state]) => `${channel}=${state}`)
                      .join(", ")}`
                )
              ].join("\n")
        };
      } catch (error) {
        return {
          exitCode: mapErrorToExitCode(error),
          output: error instanceof Error ? error.message : String(error)
        };
      }
    }
  });
}

function formatAlertTable(alerts: AlertRecord[]): string {
  if (alerts.length === 0) {
    return "No alerts found.";
  }

  return alerts
    .map(
      (alert) =>
        `${alert.alert_id} | ${alert.is_enabled ? "enabled" : "disabled"} | ${alert.condition_type} | ${alert.channel} | cooldown=${alert.cooldown_seconds}s | project=${alert.project_id}${alert.environments === undefined ? "" : ` | environments=${alert.environments.join(", ") || "all"}`}`
    )
    .join("\n");
}

export async function listAlertsCommand(
  input: {
    bearerToken: string;
    projectId: string;
    limit?: number;
    includeScope?: boolean;
    includeEnvironments?: boolean;
    json?: boolean;
  },
  api: {
    listAlerts(input: {
      bearerToken: string;
      projectId: string;
      limit?: number;
      includeScope?: boolean;
      includeEnvironments?: boolean;
    }): Promise<AlertRecord[]>;
  }
): Promise<CliCommandResult> {
  try {
    const requestInput: {
      bearerToken: string;
      projectId: string;
      limit?: number;
      includeScope?: boolean;
      includeEnvironments?: boolean;
    } = {
      bearerToken: input.bearerToken,
      projectId: input.projectId
    };
    if (input.limit !== undefined) {
      requestInput.limit = input.limit;
    }

    if (input.includeEnvironments !== undefined)
      requestInput.includeEnvironments = input.includeEnvironments;
    if (input.includeScope !== undefined) requestInput.includeScope = input.includeScope;
    const alerts = await api.listAlerts(requestInput);
    return {
      exitCode: 0,
      output: input.json ? JSON.stringify({ alerts }) : formatAlertTable(alerts)
    };
  } catch (error) {
    return {
      exitCode: mapErrorToExitCode(error),
      output: error instanceof Error ? error.message : String(error)
    };
  }
}

export async function listAlertsWithAuthCommand(
  input: {
    authFilePath?: string;
    projectId: string;
    limit?: number;
    includeScope?: boolean;
    includeEnvironments?: boolean;
    json?: boolean;
  },
  dependencies?: Parameters<typeof createAuthenticatedAlertApi>[1]
): Promise<CliCommandResult> {
  return runAuthenticatedCliCommand(input, {
    createApi: createAuthenticatedAlertApi,
    dependencies,
    runCommand: (authState, api) => {
      const commandInput: {
        bearerToken: string;
        projectId: string;
        limit?: number;
        includeScope?: boolean;
        includeEnvironments?: boolean;
        json?: boolean;
      } = {
        bearerToken: authState.bearer_token,
        projectId: input.projectId
      };
      if (input.limit !== undefined) {
        commandInput.limit = input.limit;
      }
      if (input.includeEnvironments !== undefined)
        commandInput.includeEnvironments = input.includeEnvironments;
      if (input.includeScope !== undefined) commandInput.includeScope = input.includeScope;
      if (input.json !== undefined) {
        commandInput.json = input.json;
      }

      return listAlertsCommand(commandInput, {
        listAlerts: (requestInput) => api.listAlerts(requestInput)
      });
    }
  });
}

export async function listAlertGroupsCommand(
  input: {
    bearerToken: string;
    projectId: string;
    limit?: number;
    cursor?: string;
    json?: boolean;
  },
  api: {
    listAlertGroups(request: {
      bearerToken: string;
      projectId: string;
      limit?: number;
      cursor?: string;
    }): Promise<AlertGroupListResponse>;
  }
): Promise<CliCommandResult> {
  try {
    const result = await api.listAlertGroups({
      bearerToken: input.bearerToken,
      projectId: input.projectId,
      ...(input.limit === undefined ? {} : { limit: input.limit }),
      ...(input.cursor === undefined ? {} : { cursor: input.cursor })
    });
    const lines = result.groups.map(
      (group) =>
        `${group.group_id} | ${group.kind} | ${group.channel} | ${group.status} | incidents=${group.member_count} | root=${group.root_incident_id ?? "none"} | ${group.created_at}`
    );
    return {
      exitCode: 0,
      output: input.json
        ? JSON.stringify(result)
        : [
            ...(lines.length === 0 ? ["No alert groups found."] : lines),
            ...(result.next_cursor === null ? [] : [`Next cursor: ${result.next_cursor}`])
          ].join("\n")
    };
  } catch (error) {
    return {
      exitCode: mapErrorToExitCode(error),
      output: error instanceof Error ? error.message : String(error)
    };
  }
}

export async function listAlertGroupsWithAuthCommand(
  input: {
    authFilePath?: string;
    projectId: string;
    limit?: number;
    cursor?: string;
    json?: boolean;
  },
  dependencies?: Parameters<typeof createAuthenticatedAlertApi>[1]
): Promise<CliCommandResult> {
  return runAuthenticatedCliCommand(input, {
    createApi: createAuthenticatedAlertApi,
    dependencies,
    runCommand: (authState, api) =>
      listAlertGroupsCommand(
        {
          bearerToken: authState.bearer_token,
          projectId: input.projectId,
          ...(input.limit === undefined ? {} : { limit: input.limit }),
          ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
          ...(input.json === undefined ? {} : { json: input.json })
        },
        api
      )
  });
}

export async function getAlertGroupCommand(
  input: {
    bearerToken: string;
    projectId: string;
    kind: "direct" | "email_digest";
    groupId: string;
    limit?: number;
    cursor?: string;
    json?: boolean;
  },
  api: {
    getAlertGroup(request: {
      bearerToken: string;
      projectId: string;
      kind: "direct" | "email_digest";
      groupId: string;
      limit?: number;
      cursor?: string;
    }): Promise<AlertGroupResponse>;
  }
): Promise<CliCommandResult> {
  try {
    const result = await api.getAlertGroup({
      bearerToken: input.bearerToken,
      projectId: input.projectId,
      kind: input.kind,
      groupId: input.groupId,
      ...(input.limit === undefined ? {} : { limit: input.limit }),
      ...(input.cursor === undefined ? {} : { cursor: input.cursor })
    });
    return {
      exitCode: 0,
      output: input.json
        ? JSON.stringify(result)
        : [
            `${result.group.group_id} | ${result.group.kind} | ${result.group.channel} | ${result.group.status} | incidents=${result.group.member_count}`,
            ...result.members.map(
              (member) => `${member.incident_id} | ${member.condition_type} | ${member.created_at}`
            ),
            ...(result.next_cursor === null ? [] : [`Next cursor: ${result.next_cursor}`])
          ].join("\n")
    };
  } catch (error) {
    return {
      exitCode: mapErrorToExitCode(error),
      output: error instanceof Error ? error.message : String(error)
    };
  }
}

export async function getAlertGroupWithAuthCommand(
  input: {
    authFilePath?: string;
    projectId: string;
    kind: "direct" | "email_digest";
    groupId: string;
    limit?: number;
    cursor?: string;
    json?: boolean;
  },
  dependencies?: Parameters<typeof createAuthenticatedAlertApi>[1]
): Promise<CliCommandResult> {
  return runAuthenticatedCliCommand(input, {
    createApi: createAuthenticatedAlertApi,
    dependencies,
    runCommand: (authState, api) =>
      getAlertGroupCommand(
        {
          bearerToken: authState.bearer_token,
          projectId: input.projectId,
          kind: input.kind,
          groupId: input.groupId,
          ...(input.limit === undefined ? {} : { limit: input.limit }),
          ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
          ...(input.json === undefined ? {} : { json: input.json })
        },
        api
      )
  });
}

export async function createAlertCommand(
  input: {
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
    json?: boolean;
  },
  api: {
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
  }
): Promise<CliCommandResult> {
  try {
    const requestInput: {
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
    } = {
      bearerToken: input.bearerToken,
      projectId: input.projectId,
      channel: input.channel,
      conditionType: input.conditionType,
      config: input.config
    };
    if (input.environments !== undefined) requestInput.environments = input.environments;
    if (input.serviceId !== undefined) {
      requestInput.serviceId = input.serviceId;
    }
    if (input.severityMin !== undefined) {
      requestInput.severityMin = input.severityMin;
    }
    if (input.severityLifecycleScope !== undefined) {
      requestInput.severityLifecycleScope = input.severityLifecycleScope;
    }
    if (input.cooldownSeconds !== undefined) {
      requestInput.cooldownSeconds = input.cooldownSeconds;
    }
    if (input.isEnabled !== undefined) {
      requestInput.isEnabled = input.isEnabled;
    }

    const alert = await api.createAlert(requestInput);
    return {
      exitCode: 0,
      output: input.json
        ? JSON.stringify({ alert })
        : [
            `Alert created: ${alert.alert_id}`,
            ...(alert.signing_secret === undefined
              ? []
              : [`Signing secret (shown once): ${alert.signing_secret}`])
          ].join("\n")
    };
  } catch (error) {
    return {
      exitCode: mapErrorToExitCode(error),
      output: error instanceof Error ? error.message : String(error)
    };
  }
}

export async function createAlertWithAuthCommand(
  input: {
    authFilePath?: string;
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
    json?: boolean;
  },
  dependencies?: Parameters<typeof createAuthenticatedAlertApi>[1]
): Promise<CliCommandResult> {
  return runAuthenticatedCliCommand(input, {
    createApi: createAuthenticatedAlertApi,
    dependencies,
    runCommand: (authState, api) => {
      const commandInput: {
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
        json?: boolean;
      } = {
        bearerToken: authState.bearer_token,
        projectId: input.projectId,
        channel: input.channel,
        conditionType: input.conditionType,
        config: input.config
      };
      if (input.environments !== undefined) commandInput.environments = input.environments;
      if (input.serviceId !== undefined) {
        commandInput.serviceId = input.serviceId;
      }
      if (input.severityMin !== undefined) {
        commandInput.severityMin = input.severityMin;
      }
      if (input.severityLifecycleScope !== undefined) {
        commandInput.severityLifecycleScope = input.severityLifecycleScope;
      }
      if (input.cooldownSeconds !== undefined) {
        commandInput.cooldownSeconds = input.cooldownSeconds;
      }
      if (input.isEnabled !== undefined) {
        commandInput.isEnabled = input.isEnabled;
      }
      if (input.json !== undefined) {
        commandInput.json = input.json;
      }

      return createAlertCommand(commandInput, {
        createAlert: (requestInput) => api.createAlert(requestInput)
      });
    }
  });
}

export async function updateAlertCommand(
  input: {
    bearerToken: string;
    projectId: string;
    projectScope?: "current_project";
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
    json?: boolean;
  },
  api: {
    updateAlert(input: {
      bearerToken: string;
      projectId: string;
      projectScope?: "current_project";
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
  }
): Promise<CliCommandResult> {
  try {
    const requestInput: {
      bearerToken: string;
      projectId: string;
      projectScope?: "current_project";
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
    } = {
      bearerToken: input.bearerToken,
      projectId: input.projectId,
      alertId: input.alertId
    };
    if (input.projectScope) requestInput.projectScope = input.projectScope;

    if (input.environments !== undefined) requestInput.environments = input.environments;
    if (input.serviceId !== undefined) {
      requestInput.serviceId = input.serviceId;
    }
    if (input.channel !== undefined) {
      requestInput.channel = input.channel;
    }
    if (input.conditionType !== undefined) {
      requestInput.conditionType = input.conditionType;
    }
    if (input.severityMin !== undefined) {
      requestInput.severityMin = input.severityMin;
    }
    if (input.severityLifecycleScope !== undefined) {
      requestInput.severityLifecycleScope = input.severityLifecycleScope;
    }
    if (input.cooldownSeconds !== undefined) {
      requestInput.cooldownSeconds = input.cooldownSeconds;
    }
    if (input.config !== undefined) {
      requestInput.config = input.config;
    }
    if (input.rotateSigningSecret === true) {
      requestInput.rotateSigningSecret = true;
    }
    if (input.isEnabled !== undefined) {
      requestInput.isEnabled = input.isEnabled;
    }

    const alert = await api.updateAlert(requestInput);
    return {
      exitCode: 0,
      output: input.json
        ? JSON.stringify({ alert })
        : [
            `Alert updated: ${alert.alert_id}`,
            ...(alert.signing_secret === undefined
              ? []
              : [`Signing secret (shown once): ${alert.signing_secret}`])
          ].join("\n")
    };
  } catch (error) {
    return {
      exitCode: mapErrorToExitCode(error),
      output: error instanceof Error ? error.message : String(error)
    };
  }
}

export async function updateAlertWithAuthCommand(
  input: {
    authFilePath?: string;
    projectId: string;
    projectScope?: "current_project";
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
    json?: boolean;
  },
  dependencies?: Parameters<typeof createAuthenticatedAlertApi>[1]
): Promise<CliCommandResult> {
  return runAuthenticatedCliCommand(input, {
    createApi: createAuthenticatedAlertApi,
    dependencies,
    runCommand: (authState, api) => {
      const commandInput: {
        bearerToken: string;
        projectId: string;
        projectScope?: "current_project";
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
        json?: boolean;
      } = {
        bearerToken: authState.bearer_token,
        projectId: input.projectId,
        alertId: input.alertId
      };
      if (input.projectScope) commandInput.projectScope = input.projectScope;

      if (input.environments !== undefined) commandInput.environments = input.environments;
      if (input.serviceId !== undefined) {
        commandInput.serviceId = input.serviceId;
      }
      if (input.channel !== undefined) {
        commandInput.channel = input.channel;
      }
      if (input.conditionType !== undefined) {
        commandInput.conditionType = input.conditionType;
      }
      if (input.severityMin !== undefined) {
        commandInput.severityMin = input.severityMin;
      }
      if (input.severityLifecycleScope !== undefined) {
        commandInput.severityLifecycleScope = input.severityLifecycleScope;
      }
      if (input.cooldownSeconds !== undefined) {
        commandInput.cooldownSeconds = input.cooldownSeconds;
      }
      if (input.config !== undefined) {
        commandInput.config = input.config;
      }
      if (input.rotateSigningSecret === true) {
        commandInput.rotateSigningSecret = true;
      }
      if (input.isEnabled !== undefined) {
        commandInput.isEnabled = input.isEnabled;
      }
      if (input.json !== undefined) {
        commandInput.json = input.json;
      }

      return updateAlertCommand(commandInput, {
        updateAlert: (requestInput) => api.updateAlert(requestInput)
      });
    }
  });
}

export async function deleteAlertCommand(
  input: {
    bearerToken: string;
    projectId: string;
    alertId: string;
    json?: boolean;
  },
  api: {
    deleteAlert(input: {
      bearerToken: string;
      projectId: string;
      alertId: string;
    }): Promise<{ alert_id: string }>;
  }
): Promise<CliCommandResult> {
  try {
    const alert = await api.deleteAlert({
      bearerToken: input.bearerToken,
      projectId: input.projectId,
      alertId: input.alertId
    });
    return {
      exitCode: 0,
      output: input.json ? JSON.stringify({ alert }) : `Alert deleted: ${alert.alert_id}`
    };
  } catch (error) {
    return {
      exitCode: mapErrorToExitCode(error),
      output: error instanceof Error ? error.message : String(error)
    };
  }
}

export async function deleteAlertWithAuthCommand(
  input: { authFilePath?: string; projectId: string; alertId: string; json?: boolean },
  dependencies?: Parameters<typeof createAuthenticatedAlertApi>[1]
): Promise<CliCommandResult> {
  return runAuthenticatedCliCommand(input, {
    createApi: createAuthenticatedAlertApi,
    dependencies,
    runCommand: (authState, api) => {
      const commandInput: {
        bearerToken: string;
        projectId: string;
        alertId: string;
        json?: boolean;
      } = {
        bearerToken: authState.bearer_token,
        projectId: input.projectId,
        alertId: input.alertId
      };
      if (input.json !== undefined) {
        commandInput.json = input.json;
      }

      return deleteAlertCommand(commandInput, {
        deleteAlert: (requestInput) => api.deleteAlert(requestInput)
      });
    }
  });
}
