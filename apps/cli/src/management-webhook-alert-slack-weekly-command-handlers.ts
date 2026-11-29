import { AlertCoverageQuerySchema } from "../../../packages/shared-types/src/alert-coverage.js";
import { AlertEnvironmentsSchema } from "../../../packages/shared-types/src/alert-environments.js";
import {
  createAlertWithAuthCommand as defaultCreateAlertCommand,
  deleteAlertWithAuthCommand as defaultDeleteAlertCommand,
  listAlertsWithAuthCommand as defaultListAlertsCommand,
  listAlertGroupsWithAuthCommand as defaultListAlertGroupsCommand,
  getAlertGroupWithAuthCommand as defaultGetAlertGroupCommand,
  getAlertCoverageWithAuthCommand,
  updateAlertWithAuthCommand as defaultUpdateAlertCommand
} from "./alert-commands.js";
import {
  appendCommonAuthOptions,
  CliInputError,
  ensureNoExtraPositionals,
  expectNoUnknownOptions,
  readBooleanStringOption,
  readIntegerOption,
  readJsonOption,
  readLimitOption,
  readStringOption,
  readWeeklyReportDayOfWeekOption,
  requirePositional,
  type ParsedArgv
} from "./argv-helpers.js";
import type {
  ManagementCommandDependencies,
  CliCommandResult
} from "./management-command-dependencies.js";
import {
  deleteSlackDestinationWithAuthCommand as defaultDeleteSlackDestinationCommand,
  getSlackConnectUrlWithAuthCommand as defaultGetSlackConnectUrlCommand,
  listSlackDestinationsWithAuthCommand as defaultListSlackDestinationsCommand,
  testSlackDestinationWithAuthCommand as defaultTestSlackDestinationCommand
} from "./slack-commands.js";
import {
  createWeeklyReportChannelWithAuthCommand as defaultCreateWeeklyReportChannelCommand,
  deleteWeeklyReportChannelWithAuthCommand as defaultDeleteWeeklyReportChannelCommand,
  listWeeklyReportChannelsWithAuthCommand as defaultListWeeklyReportChannelsCommand,
  updateWeeklyReportChannelWithAuthCommand as defaultUpdateWeeklyReportChannelCommand
} from "./weekly-report-commands.js";
export { handleWebhookCommand } from "./webhook-command-handler.js";

export async function handleAlertCommand(
  parsedArgv: ParsedArgv,
  dependencies: ManagementCommandDependencies
): Promise<CliCommandResult> {
  const action = requirePositional(parsedArgv, 1, "action");

  if (action === "groups" || action === "group") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id", "limit", "cursor"]);
    ensureNoExtraPositionals(parsedArgv, action === "groups" ? 2 : 4);
    const projectId = readStringOption(parsedArgv, "project-id");
    if (projectId === undefined) throw new CliInputError("Missing required option --project-id.");
    const limit = readLimitOption(parsedArgv);
    const cursor = readStringOption(parsedArgv, "cursor");
    if (action === "groups") {
      return await (dependencies.listAlertGroupsCommand ?? defaultListAlertGroupsCommand)(
        appendCommonAuthOptions(parsedArgv, {
          projectId,
          ...(limit === undefined ? {} : { limit }),
          ...(cursor === undefined ? {} : { cursor })
        })
      );
    }
    const kind = requirePositional(parsedArgv, 2, "kind");
    if (kind !== "direct" && kind !== "email_digest") {
      throw new CliInputError("Alert group kind must be direct or email_digest.");
    }
    return await (dependencies.getAlertGroupCommand ?? defaultGetAlertGroupCommand)(
      appendCommonAuthOptions(parsedArgv, {
        projectId,
        kind,
        groupId: requirePositional(parsedArgv, 3, "group-id"),
        ...(limit === undefined ? {} : { limit }),
        ...(cursor === undefined ? {} : { cursor })
      })
    );
  }

  if (action === "coverage") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id", "service", "environment", "severity", "availability"]);
    ensureNoExtraPositionals(parsedArgv, 2);
    const projectId = readStringOption(parsedArgv, "project-id");
    if (projectId === undefined) throw new CliInputError("Missing required option --project-id.");
    const query = AlertCoverageQuerySchema.safeParse({
      service: readStringOption(parsedArgv, "service"),
      environment: readStringOption(parsedArgv, "environment"),
      severity: readStringOption(parsedArgv, "severity"),
      availability: readBooleanStringOption(parsedArgv, "availability") === true ? "true" : undefined
    });
    if (!query.success) throw new CliInputError("Provide --service, --environment and a valid --severity.");
    return getAlertCoverageWithAuthCommand(appendCommonAuthOptions(parsedArgv, { projectId, ...query.data }));
  }

  if (action === "list") {
    expectNoUnknownOptions(parsedArgv, [
      "auth-file",
      "json",
      "project-id",
      "limit",
      "include-scope",
      "include-environments"
    ]);
    ensureNoExtraPositionals(parsedArgv, 2);

    const projectId = readStringOption(parsedArgv, "project-id");
    if (projectId === undefined) {
      throw new CliInputError("Missing required option --project-id.");
    }

    const input = appendCommonAuthOptions(parsedArgv, {
      projectId
    } as {
      projectId: string;
      limit?: number;
      includeScope?: boolean;
      includeEnvironments?: boolean;
      authFilePath?: string;
      json?: boolean;
    });
    const limit = readLimitOption(parsedArgv);
    if (limit !== undefined) {
      input.limit = limit;
    }

    const includeScope = readBooleanStringOption(parsedArgv, "include-scope");
    const includeEnvironments = readBooleanStringOption(parsedArgv, "include-environments");
    if (includeEnvironments !== undefined) input.includeEnvironments = includeEnvironments;
    if (includeScope !== undefined) input.includeScope = includeScope;
    return await (dependencies.listAlertsCommand ?? defaultListAlertsCommand)(input);
  }

  if (action === "create") {
    expectNoUnknownOptions(parsedArgv, [
      "auth-file",
      "json",
      "project-id",
      "service-id",
      "environments-json",
      "channel",
      "condition",
      "severity-min",
      "severity-lifecycle-scope",
      "cooldown",
      "config-json",
      "is-enabled"
    ]);
    ensureNoExtraPositionals(parsedArgv, 2);

    const projectId = readStringOption(parsedArgv, "project-id");
    if (projectId === undefined) {
      throw new CliInputError("Missing required option --project-id.");
    }
    const channel = readStringOption(parsedArgv, "channel");
    if (channel === undefined) {
      throw new CliInputError("Missing required option --channel.");
    }
    const conditionType = readStringOption(parsedArgv, "condition");
    if (conditionType === undefined) {
      throw new CliInputError("Missing required option --condition.");
    }

    const input = appendCommonAuthOptions(parsedArgv, {
      projectId,
      channel,
      conditionType
    } as {
      projectId: string;
      serviceId?: string;
      environments?: string[];
      channel: string;
      conditionType: string;
      severityMin?: string;
      severityLifecycleScope?: string;
      cooldownSeconds?: number;
      config?: Record<string, unknown>;
      isEnabled?: boolean;
      authFilePath?: string;
      json?: boolean;
    });

    const environments = readJsonOption(parsedArgv, "environments-json");
    if (environments !== undefined) {
      const checked = AlertEnvironmentsSchema.safeParse(environments);
      if (!checked.success) throw new CliInputError("--environments-json must be a JSON array of environment names.");
      input.environments = checked.data;
    }
    const serviceId = readStringOption(parsedArgv, "service-id");
    if (serviceId !== undefined) {
      input.serviceId = serviceId;
    }
    const severityMin = readStringOption(parsedArgv, "severity-min");
    if (severityMin !== undefined) {
      input.severityMin = severityMin;
    }
    const severityLifecycleScope = readStringOption(parsedArgv, "severity-lifecycle-scope");
    if (severityLifecycleScope !== undefined) {
      input.severityLifecycleScope = severityLifecycleScope;
    }
    const cooldownSeconds = readIntegerOption(parsedArgv, "cooldown");
    if (cooldownSeconds !== undefined) {
      input.cooldownSeconds = cooldownSeconds;
    }
    const config = readJsonOption(parsedArgv, "config-json");
    if (config === undefined || typeof config !== "object" || config === null) {
      throw new CliInputError("Missing required option --config-json.");
    }
    input.config = config as Record<string, unknown>;
    const isEnabled = readBooleanStringOption(parsedArgv, "is-enabled");
    if (isEnabled !== undefined) {
      input.isEnabled = isEnabled;
    }

    return await (dependencies.createAlertCommand ?? defaultCreateAlertCommand)(
      input as Parameters<typeof defaultCreateAlertCommand>[0]
    );
  }

  if (action === "update") {
    expectNoUnknownOptions(parsedArgv, [
      "project-scope",
      "auth-file",
      "json",
      "project-id",
      "service-id",
      "environments-json",
      "channel",
      "condition",
      "severity-min",
      "severity-lifecycle-scope",
      "cooldown",
      "config-json",
      "rotate-signing-secret",
      "is-enabled"
    ]);
    ensureNoExtraPositionals(parsedArgv, 3);
    const projectId = readStringOption(parsedArgv, "project-id");
    if (projectId === undefined) {
      throw new CliInputError("Missing required option --project-id.");
    }

    const input = appendCommonAuthOptions(parsedArgv, {
      projectId,
      alertId: requirePositional(parsedArgv, 2, "alert-id")
    } as {
      projectId: string;
      projectScope?: "current_project";
      alertId: string;
      serviceId?: string | null;
      environments?: string[];
      channel?: string;
      conditionType?: string;
      severityMin?: string | null;
      severityLifecycleScope?: string | null;
      cooldownSeconds?: number;
      config?: Record<string, unknown> | null;
      rotateSigningSecret?: boolean;
      isEnabled?: boolean;
      authFilePath?: string;
      json?: boolean;
    });

    const projectScope = readStringOption(parsedArgv, "project-scope");
    if (projectScope !== undefined) {
      if (projectScope !== "current_project")
        throw new CliInputError("Invalid value for --project-scope.");
      input.projectScope = projectScope;
    }
    const environments = readJsonOption(parsedArgv, "environments-json");
    if (environments !== undefined) {
      const checked = AlertEnvironmentsSchema.safeParse(environments);
      if (!checked.success) throw new CliInputError("--environments-json must be a JSON array of environment names.");
      input.environments = checked.data;
    }
    const serviceId = readStringOption(parsedArgv, "service-id");
    if (serviceId !== undefined) {
      input.serviceId = serviceId === "null" ? null : serviceId;
    }
    const channel = readStringOption(parsedArgv, "channel");
    if (channel !== undefined) {
      input.channel = channel;
    }
    const conditionType = readStringOption(parsedArgv, "condition");
    if (conditionType !== undefined) {
      input.conditionType = conditionType;
    }
    const severityMin = readStringOption(parsedArgv, "severity-min");
    if (severityMin !== undefined) {
      input.severityMin = severityMin === "null" ? null : severityMin;
    }
    const severityLifecycleScope = readStringOption(parsedArgv, "severity-lifecycle-scope");
    if (severityLifecycleScope !== undefined) {
      input.severityLifecycleScope =
        severityLifecycleScope === "null" ? null : severityLifecycleScope;
    }
    const cooldownSeconds = readIntegerOption(parsedArgv, "cooldown");
    if (cooldownSeconds !== undefined) {
      input.cooldownSeconds = cooldownSeconds;
    }
    const config = readJsonOption(parsedArgv, "config-json");
    if (config !== undefined) {
      input.config = config as Record<string, unknown> | null;
    }
    if (readBooleanStringOption(parsedArgv, "rotate-signing-secret") === true) {
      input.rotateSigningSecret = true;
    }
    const isEnabled = readBooleanStringOption(parsedArgv, "is-enabled");
    if (isEnabled !== undefined) {
      input.isEnabled = isEnabled;
    }

    if (
      input.serviceId === undefined &&
      input.environments === undefined &&
      input.channel === undefined &&
      input.conditionType === undefined &&
      input.severityMin === undefined &&
      input.severityLifecycleScope === undefined &&
      input.cooldownSeconds === undefined &&
      input.config === undefined &&
      input.rotateSigningSecret === undefined &&
      input.isEnabled === undefined &&
      input.projectScope === undefined
    ) {
      throw new CliInputError("At least one alert field must be provided.");
    }

    return await (dependencies.updateAlertCommand ?? defaultUpdateAlertCommand)(
      input as Parameters<typeof defaultUpdateAlertCommand>[0]
    );
  }

  if (action === "delete") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id"]);
    ensureNoExtraPositionals(parsedArgv, 3);
    const projectId = readStringOption(parsedArgv, "project-id");
    if (projectId === undefined) {
      throw new CliInputError("Missing required option --project-id.");
    }

    return await (dependencies.deleteAlertCommand ?? defaultDeleteAlertCommand)(
      appendCommonAuthOptions(parsedArgv, {
        projectId,
        alertId: requirePositional(parsedArgv, 2, "alert-id")
      })
    );
  }

  throw new CliInputError("Unknown alert command.");
}

export async function handleSlackCommand(
  parsedArgv: ParsedArgv,
  dependencies: ManagementCommandDependencies
): Promise<CliCommandResult> {
  const action = requirePositional(parsedArgv, 1, "action");

  if (action === "list") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id"]);
    ensureNoExtraPositionals(parsedArgv, 2);

    const projectId = readStringOption(parsedArgv, "project-id");
    if (projectId === undefined) {
      throw new CliInputError("Missing required option --project-id.");
    }

    return await (dependencies.listSlackDestinationsCommand ?? defaultListSlackDestinationsCommand)(
      appendCommonAuthOptions(parsedArgv, {
        projectId
      })
    );
  }

  if (action === "connect-url") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id", "return-to"]);
    ensureNoExtraPositionals(parsedArgv, 2);

    const projectId = readStringOption(parsedArgv, "project-id");
    if (projectId === undefined) {
      throw new CliInputError("Missing required option --project-id.");
    }

    const input = appendCommonAuthOptions(parsedArgv, {
      projectId
    } as { projectId: string; returnTo?: string; authFilePath?: string; json?: boolean });
    const returnTo = readStringOption(parsedArgv, "return-to");
    if (returnTo !== undefined) {
      input.returnTo = returnTo;
    }

    return await (dependencies.getSlackConnectUrlCommand ?? defaultGetSlackConnectUrlCommand)(
      input
    );
  }

  if (action === "test") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id"]);
    ensureNoExtraPositionals(parsedArgv, 3);

    const projectId = readStringOption(parsedArgv, "project-id");
    if (projectId === undefined) {
      throw new CliInputError("Missing required option --project-id.");
    }

    return await (dependencies.testSlackDestinationCommand ?? defaultTestSlackDestinationCommand)(
      appendCommonAuthOptions(parsedArgv, {
        projectId,
        destinationId: requirePositional(parsedArgv, 2, "destination-id")
      })
    );
  }

  if (action === "delete") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id"]);
    ensureNoExtraPositionals(parsedArgv, 3);

    const projectId = readStringOption(parsedArgv, "project-id");
    if (projectId === undefined) {
      throw new CliInputError("Missing required option --project-id.");
    }

    return await (
      dependencies.deleteSlackDestinationCommand ?? defaultDeleteSlackDestinationCommand
    )(
      appendCommonAuthOptions(parsedArgv, {
        projectId,
        destinationId: requirePositional(parsedArgv, 2, "destination-id")
      })
    );
  }

  throw new CliInputError("Unknown slack command.");
}

export async function handleWeeklyReportCommand(
  parsedArgv: ParsedArgv,
  dependencies: ManagementCommandDependencies
): Promise<CliCommandResult> {
  const action = requirePositional(parsedArgv, 1, "action");

  if (action === "list") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id", "limit"]);
    ensureNoExtraPositionals(parsedArgv, 2);

    const projectId = readStringOption(parsedArgv, "project-id");
    if (projectId === undefined) {
      throw new CliInputError("Missing required option --project-id.");
    }

    const input = appendCommonAuthOptions(parsedArgv, {
      projectId
    } as { projectId: string; limit?: number; authFilePath?: string; json?: boolean });
    const limit = readLimitOption(parsedArgv);
    if (limit !== undefined) {
      input.limit = limit;
    }

    return await (
      dependencies.listWeeklyReportChannelsCommand ?? defaultListWeeklyReportChannelsCommand
    )(input);
  }

  if (action === "create") {
    expectNoUnknownOptions(parsedArgv, [
      "auth-file",
      "json",
      "project-id",
      "channel",
      "day-of-week",
      "hour-of-day",
      "timezone",
      "config-json",
      "is-enabled"
    ]);
    ensureNoExtraPositionals(parsedArgv, 2);

    const projectId = readStringOption(parsedArgv, "project-id");
    if (projectId === undefined) {
      throw new CliInputError("Missing required option --project-id.");
    }
    const channel = readStringOption(parsedArgv, "channel");
    if (channel === undefined) {
      throw new CliInputError("Missing required option --channel.");
    }
    const dayOfWeek = readWeeklyReportDayOfWeekOption(parsedArgv, "day-of-week");
    if (dayOfWeek === undefined) {
      throw new CliInputError("Missing required option --day-of-week.");
    }
    const hourOfDay = readIntegerOption(parsedArgv, "hour-of-day");
    if (hourOfDay === undefined) {
      throw new CliInputError("Missing required option --hour-of-day.");
    }
    const timezone = readStringOption(parsedArgv, "timezone");
    if (timezone === undefined) {
      throw new CliInputError("Missing required option --timezone.");
    }
    const config = readJsonOption(parsedArgv, "config-json");
    if (config === undefined || typeof config !== "object" || config === null) {
      throw new CliInputError("Missing required option --config-json.");
    }

    let weeklyReportConfig:
      | { to: string[] }
      | { webhookUrl: string }
      | { slackDestinationId: string };
    if (channel === "slack") {
      if (typeof (config as Record<string, unknown>)["slack_destination_id"] === "string") {
        weeklyReportConfig = {
          slackDestinationId: String((config as Record<string, unknown>)["slack_destination_id"])
        };
      } else {
        weeklyReportConfig = {
          webhookUrl: String((config as Record<string, unknown>)["webhook_url"])
        };
      }
    } else {
      weeklyReportConfig = { to: (config as { to: string[] }).to };
    }

    const input = appendCommonAuthOptions(parsedArgv, {
      projectId,
      channel,
      config: weeklyReportConfig,
      schedule: {
        dayOfWeek,
        hourOfDay,
        timezone
      }
    } as Parameters<typeof defaultCreateWeeklyReportChannelCommand>[0]);
    const isEnabled = readBooleanStringOption(parsedArgv, "is-enabled");
    if (isEnabled !== undefined) {
      input.isEnabled = isEnabled;
    }

    return await (
      dependencies.createWeeklyReportChannelCommand ?? defaultCreateWeeklyReportChannelCommand
    )(input);
  }

  if (action === "update") {
    expectNoUnknownOptions(parsedArgv, [
      "auth-file",
      "json",
      "day-of-week",
      "hour-of-day",
      "timezone",
      "config-json",
      "is-enabled"
    ]);
    ensureNoExtraPositionals(parsedArgv, 3);

    const input = appendCommonAuthOptions(parsedArgv, {
      channelId: requirePositional(parsedArgv, 2, "channel-id")
    } as Parameters<typeof defaultUpdateWeeklyReportChannelCommand>[0]);

    const dayOfWeek = readWeeklyReportDayOfWeekOption(parsedArgv, "day-of-week");
    const hourOfDay = readIntegerOption(parsedArgv, "hour-of-day");
    const timezone = readStringOption(parsedArgv, "timezone");
    if (dayOfWeek !== undefined || hourOfDay !== undefined || timezone !== undefined) {
      if (dayOfWeek === undefined || hourOfDay === undefined || timezone === undefined) {
        throw new CliInputError(
          "Weekly report schedule updates require --day-of-week, --hour-of-day, and --timezone together."
        );
      }
      input.schedule = { dayOfWeek, hourOfDay, timezone };
    }

    const config = readJsonOption(parsedArgv, "config-json");
    if (config !== undefined) {
      if (typeof config !== "object" || config === null) {
        throw new CliInputError("Invalid value for --config-json.");
      }
      input.config =
        "slack_destination_id" in (config as Record<string, unknown>)
          ? {
              slackDestinationId: String(
                (config as Record<string, unknown>)["slack_destination_id"]
              )
            }
          : "webhook_url" in (config as Record<string, unknown>)
            ? { webhookUrl: String((config as Record<string, unknown>)["webhook_url"]) }
            : { to: (config as { to: string[] }).to };
    }

    const isEnabled = readBooleanStringOption(parsedArgv, "is-enabled");
    if (isEnabled !== undefined) {
      input.isEnabled = isEnabled;
    }

    if (
      input.schedule === undefined &&
      input.config === undefined &&
      input.isEnabled === undefined
    ) {
      throw new CliInputError("At least one weekly report field must be provided.");
    }

    return await (
      dependencies.updateWeeklyReportChannelCommand ?? defaultUpdateWeeklyReportChannelCommand
    )(input);
  }

  if (action === "delete") {
    expectNoUnknownOptions(parsedArgv, ["auth-file", "json"]);
    ensureNoExtraPositionals(parsedArgv, 3);

    return await (
      dependencies.deleteWeeklyReportChannelCommand ?? defaultDeleteWeeklyReportChannelCommand
    )(
      appendCommonAuthOptions(parsedArgv, {
        channelId: requirePositional(parsedArgv, 2, "channel-id")
      })
    );
  }

  throw new CliInputError("Unknown weekly-report command.");
}
