import { incidentTrendsCommand } from "./incident-trends-command.js";
import {
  handleSecurityCommand,
  type SecurityCommandDependencies
} from "./security-commands.js";
import { handleOfferCommand, type offersWithAuthCommand } from "./offer-commands.js";
import { handleAvailabilityMaintenanceCommand } from "./availability-maintenance-commands.js";
import {
  handleImprovementReviewCommand,
  type improvementReviewsWithAuthCommand
} from "./improvement-review-commands.js";
import { handleReferralCommand, type referralsWithAuthCommand } from "./referral-commands.js";
import {
  handleOrganizationCommand,
  type organizationWithAuthCommand
} from "./organization-commands.js";
import { handleNotificationCommand, notificationWithAuthCommand } from "./notification-commands.js";
import { parseAgents } from "../../../packages/agent-setup/src/index.js";
import { analyzeCommand as defaultAnalyzeCommand } from "./analyze-command.js";
import { agentReadCommand as defaultAgentReadCommand } from "./agent-read-command.js";
import { cleanCommand as defaultCleanCommand } from "./clean-command.js";
import { connectCommand as defaultConnectCommand } from "./connect-command.js";
import { doctorCommand as defaultDoctorCommand } from "./doctor-command.js";
import { ingestCommand as defaultIngestCommand } from "./ingest-command.js";
import { watchCommand as defaultWatchCommand } from "./watch-command.js";
import { setupCommand as defaultSetupCommand } from "./setup-command.js";
import { loginCommand as defaultLoginCommand } from "./login-command.js";
import { processCommand as defaultProcessCommand } from "./process-command.js";
import { profileValidateCommand as defaultProfileValidateCommand } from "./profile-command.js";
import {
  getBundleWithAuthCommand as defaultGetBundleCommand,
  getIncidentContextWithAuthCommand as defaultGetIncidentContextCommand,
  getIncidentWithAuthCommand as defaultGetIncidentCommand,
  getLogsWithAuthCommand as defaultGetLogsCommand,
  getReproductionWithAuthCommand as defaultGetReproductionCommand,
  reopenIncidentWithAuthCommand as defaultReopenIncidentCommand,
  resolveIncidentWithAuthCommand as defaultResolveIncidentCommand,
  listIncidentsWithAuthCommand as defaultListIncidentsCommand
} from "./retrieval-commands.js";
import { listServicesWithAuthCommand as defaultListServicesCommand } from "./services-command.js";
import {
  handleProjectAdoptionCommand,
  projectAdoptionWithAuthCommand
} from "./project-adoption-commands.js";
import {
  handleProjectMergeCommand,
  projectMergeWithAuthCommand
} from "./project-merge-commands.js";
import {
  handleServiceDefinitionCommand,
  serviceDefinitionWithAuthCommand
} from "./service-definition-commands.js";
import { smokeCommand as defaultSmokeCommand } from "./smoke-command.js";
import { formatUsage } from "./usage.js";
import { validateCommand as defaultValidateCommand } from "./validate-command.js";
import {
  verifyCloudCommand as defaultVerifyCloudCommand,
  verifyLocalCommand as defaultVerifyLocalCommand
} from "./verify-command.js";
import { whoamiCommand as defaultWhoamiCommand } from "./whoami-command.js";
import {
  appendCommonAuthOptions,
  CliInputError,
  ensureNoExtraPositionals,
  expectNoUnknownOptions,
  parseArgv,
  readBooleanOption,
  readIntegerOption,
  readLimitOption,
  readStringOption,
  readStringListOption,
  requirePositional
} from "./argv-helpers.js";
import {
  handleAlertCommand,
  handleAnalyticsCommand,
  handleBillingCommand,
  handleCapturePolicyCommand,
  handleGithubCommand,
  handleHealthCommand,
  handleImprovementsCommand,
  handleMemberCommand,
  handleProbeCommand,
  handleProjectCommand,
  handleSlackCommand,
  handleTokenCommand,
  handleWebhookCommand,
  handleWeeklyReportCommand,
  type ManagementCommandDependencies
} from "./management-command-handlers.js";
import {
  handleCaptureRuleCommand,
  type CaptureRuleCommandDependencies
} from "./capture-rule-command-handler.js";
import type { CliCommandResult } from "./token-commands.js";
import { CapturePresetSchema } from "../../../packages/shared-types/src/index.js";
import packageJson from "../package.json" with { type: "json" };

export type CliDependencies = ManagementCommandDependencies &
  CaptureRuleCommandDependencies &
  SecurityCommandDependencies & {
    projectMergeCommand?: typeof projectMergeWithAuthCommand;
    projectAdoptionCommand?: typeof projectAdoptionWithAuthCommand;
    serviceDefinitionCommand?: typeof serviceDefinitionWithAuthCommand;
    notificationCommand?: typeof notificationWithAuthCommand;
    organizationCommand?: typeof organizationWithAuthCommand;
    referralsCommand?: typeof referralsWithAuthCommand;
    offersCommand?: typeof offersWithAuthCommand;
    improvementReviewsCommand?: typeof improvementReviewsWithAuthCommand;
    reportsCommand?: typeof reportsWithAuthCommand;
    reportRunsCommand?: typeof reportRunsWithAuthCommand;
    agentReadCommand?: typeof defaultAgentReadCommand;
    analyzeCommand?: typeof defaultAnalyzeCommand;
    cleanCommand?: typeof defaultCleanCommand;
    connectCommand?: typeof defaultConnectCommand;
    doctorCommand?: typeof defaultDoctorCommand;
    ingestCommand?: typeof defaultIngestCommand;
    watchCommand?: typeof defaultWatchCommand;
    setupCommand?: typeof defaultSetupCommand;
    loginCommand?: typeof defaultLoginCommand;
    processCommand?: typeof defaultProcessCommand;
    profileValidateCommand?: typeof defaultProfileValidateCommand;
    smokeCommand?: typeof defaultSmokeCommand;
    validateCommand?: typeof defaultValidateCommand;
    verifyLocalCommand?: typeof defaultVerifyLocalCommand;
    verifyCloudCommand?: typeof defaultVerifyCloudCommand;
    whoamiCommand?: typeof defaultWhoamiCommand;
    listIncidentsCommand?: typeof defaultListIncidentsCommand;
    getIncidentContextCommand?: typeof defaultGetIncidentContextCommand;
    getIncidentCommand?: typeof defaultGetIncidentCommand;
    resolveIncidentCommand?: typeof defaultResolveIncidentCommand;
    reopenIncidentCommand?: typeof defaultReopenIncidentCommand;
    getBundleCommand?: typeof defaultGetBundleCommand;
    getLogsCommand?: typeof defaultGetLogsCommand;
    getReproductionCommand?: typeof defaultGetReproductionCommand;
    listServicesCommand?: typeof defaultListServicesCommand;
  };

type MainDependencies = CliDependencies & {
  argv?: string[];
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
  setExitCode?: (code: number) => void;
};

function readRetrievalSource(
  parsedArgv: ReturnType<typeof parseArgv>
): "local" | "cloud" | undefined {
  const source = readStringOption(parsedArgv, "source");
  if (source === undefined) {
    return undefined;
  }

  if (source === "local" || source === "cloud") {
    return source;
  }

  throw new CliInputError("Invalid value for --source.");
}

export async function runCli(
  argv: string[],
  dependencies: CliDependencies = {}
): Promise<CliCommandResult> {
  try {
    const parsedArgv = parseArgv(argv);

    if (argv.length === 0) {
      return {
        exitCode: 4,
        output: `No command provided.\n\n${formatUsage()}`
      };
    }

    if (readBooleanOption(parsedArgv, "version")) {
      return {
        exitCode: 0,
        output: packageJson.version
      };
    }

    if (readBooleanOption(parsedArgv, "help") || parsedArgv.positionals[0] === "help") {
      return {
        exitCode: 0,
        output: formatUsage()
      };
    }

    const command = requirePositional(parsedArgv, 0, "command");

    if (command === "agent") {
      const action = requirePositional(parsedArgv, 1, "action");
      if (action === "connect") {
        expectNoUnknownOptions(parsedArgv, ["base-url", "auth-file"]);
        ensureNoExtraPositionals(parsedArgv, 2);
        const baseUrl = readStringOption(parsedArgv, "base-url");
        const authFilePath = readStringOption(parsedArgv, "auth-file");
        return (dependencies.agentReadCommand ?? defaultAgentReadCommand)({
          action,
          ...(baseUrl === undefined ? {} : { baseUrl }),
          ...(authFilePath === undefined ? {} : { authFilePath })
        });
      }
      const names = [
        "project_summary",
        "list_incidents",
        "get_incident",
        "get_incident_context",
        "get_bundle"
      ] as const;
      if (!names.includes(action as (typeof names)[number]))
        throw new CliInputError("Unknown agent read command.");
      expectNoUnknownOptions(parsedArgv, ["base-url", "auth-file", "limit", "cursor"]);
      ensureNoExtraPositionals(
        parsedArgv,
        action === "project_summary" || action === "list_incidents" ? 3 : 4
      );
      const baseUrl = readStringOption(parsedArgv, "base-url");
      const authFilePath = readStringOption(parsedArgv, "auth-file");
      const cursor = readStringOption(parsedArgv, "cursor");
      const limit = readLimitOption(parsedArgv);
      if (action !== "list_incidents" && (cursor !== undefined || limit !== undefined))
        throw new CliInputError("List options apply only to list_incidents.");
      return (dependencies.agentReadCommand ?? defaultAgentReadCommand)({
        action: action as (typeof names)[number],
        projectId: requirePositional(parsedArgv, 2, "project-id"),
        ...(action === "project_summary" || action === "list_incidents"
          ? {}
          : { incidentId: requirePositional(parsedArgv, 3, "incident-id") }),
        ...(baseUrl === undefined ? {} : { baseUrl }),
        ...(authFilePath === undefined ? {} : { authFilePath }),
        ...(cursor === undefined ? {} : { cursor }),
        ...(limit === undefined ? {} : { limit })
      });
    }

    if (command === "doctor") {
      expectNoUnknownOptions(parsedArgv, ["check-relay", "json", "privacy", "auth-file"]);
      ensureNoExtraPositionals(parsedArgv, 1);

      const authFilePath = readStringOption(parsedArgv, "auth-file");
      const checkRelay = readBooleanOption(parsedArgv, "check-relay");
      const json = readBooleanOption(parsedArgv, "json");
      const privacy = readBooleanOption(parsedArgv, "privacy");
      return await (dependencies.doctorCommand ?? defaultDoctorCommand)({
        ...(authFilePath === undefined ? {} : { authFilePath }),
        ...(checkRelay === true ? { checkRelay: true } : {}),
        ...(privacy === true ? { privacy: true } : {}),
        ...(json === true ? { json: true } : {})
      });
    }

    if (command === "analyze") {
      expectNoUnknownOptions(parsedArgv, ["json", "local", "type"]);
      ensureNoExtraPositionals(parsedArgv, 1);

      const input: { type?: string; local?: boolean; json?: boolean } = {};
      const type = readStringOption(parsedArgv, "type");
      if (type !== undefined) {
        input.type = type;
      }
      if (readBooleanOption(parsedArgv, "local") === true) {
        input.local = true;
      }
      if (readBooleanOption(parsedArgv, "json") === true) {
        input.json = true;
      }

      return await (dependencies.analyzeCommand ?? defaultAnalyzeCommand)(input);
    }

    if (command === "setup") {
      expectNoUnknownOptions(parsedArgv, ["json", "non-interactive", "agent"]);
      ensureNoExtraPositionals(parsedArgv, 1);

      const json = readBooleanOption(parsedArgv, "json");
      const nonInteractive = readBooleanOption(parsedArgv, "non-interactive");
      const agents = readStringListOption(parsedArgv, "agent");
      if (agents !== undefined) {
        try {
          parseAgents(agents);
        } catch (error) {
          throw new CliInputError(error instanceof Error ? error.message : String(error));
        }
      }
      return await (dependencies.setupCommand ?? defaultSetupCommand)({
        ...(agents === undefined ? {} : { agents }),
        ...(nonInteractive === true ? { nonInteractive: true } : {}),
        ...(json === true ? { json: true } : {})
      });
    }

    if (command === "connect") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json"]);
      ensureNoExtraPositionals(parsedArgv, 1);

      return await (dependencies.connectCommand ?? defaultConnectCommand)(
        appendCommonAuthOptions(parsedArgv, {})
      );
    }

    if (command === "ingest") {
      expectNoUnknownOptions(parsedArgv, ["format", "json"]);
      ensureNoExtraPositionals(parsedArgv, 2);

      const filePath = requirePositional(parsedArgv, 1, "file");
      const format = readStringOption(parsedArgv, "format");
      if (format === undefined) {
        throw new CliInputError("Missing required option --format.");
      }

      return await (dependencies.ingestCommand ?? defaultIngestCommand)({
        filePath,
        format,
        ...(readBooleanOption(parsedArgv, "json") === true ? { json: true } : {})
      });
    }

    if (command === "watch") {
      expectNoUnknownOptions(parsedArgv, ["cloud", "log", "format", "json"]);
      ensureNoExtraPositionals(parsedArgv, 1);

      const logPath = readStringOption(parsedArgv, "log");
      if (logPath === undefined) {
        throw new CliInputError("Missing required option --log.");
      }

      const format = readStringOption(parsedArgv, "format");
      if (format === undefined) {
        throw new CliInputError("Missing required option --format.");
      }

      return await (dependencies.watchCommand ?? defaultWatchCommand)({
        ...(readBooleanOption(parsedArgv, "cloud") === true ? { cloud: true } : {}),
        logPath,
        format,
        ...(readBooleanOption(parsedArgv, "json") === true ? { json: true } : {})
      });
    }

    if (command === "process") {
      expectNoUnknownOptions(parsedArgv, ["json", "preset"]);
      ensureNoExtraPositionals(parsedArgv, 1);

      const json = readBooleanOption(parsedArgv, "json");
      const preset = readStringOption(parsedArgv, "preset");
      if (preset !== undefined && !CapturePresetSchema.safeParse(preset).success) {
        throw new CliInputError("Invalid value for --preset.");
      }

      return await (dependencies.processCommand ?? defaultProcessCommand)({
        ...(json === true ? { json: true } : {}),
        ...(preset !== undefined
          ? { preset: preset as "minimal" | "balanced" | "investigative" }
          : {})
      });
    }

    if (command === "clean") {
      expectNoUnknownOptions(parsedArgv, ["events", "bundles", "all", "older-than", "json"]);
      ensureNoExtraPositionals(parsedArgv, 1);

      const events = readBooleanOption(parsedArgv, "events");
      const bundles = readBooleanOption(parsedArgv, "bundles");
      const all = readBooleanOption(parsedArgv, "all");
      const olderThan = readStringOption(parsedArgv, "older-than");
      const json = readBooleanOption(parsedArgv, "json");
      return await (dependencies.cleanCommand ?? defaultCleanCommand)({
        ...(events === true ? { events: true } : {}),
        ...(bundles === true ? { bundles: true } : {}),
        ...(all === true ? { all: true } : {}),
        ...(olderThan === undefined ? {} : { olderThan }),
        ...(json === true ? { json: true } : {})
      });
    }

    if (command === "validate") {
      expectNoUnknownOptions(parsedArgv, ["fix", "json"]);
      ensureNoExtraPositionals(parsedArgv, 1);

      const fix = readBooleanOption(parsedArgv, "fix");
      const json = readBooleanOption(parsedArgv, "json");
      return await (dependencies.validateCommand ?? defaultValidateCommand)({
        ...(fix === true ? { fix: true } : {}),
        ...(json === true ? { json: true } : {})
      });
    }

    if (command === "profile") {
      const subcommand = requirePositional(parsedArgv, 1, "subcommand");
      if (subcommand === "validate") {
        expectNoUnknownOptions(parsedArgv, ["json"]);
        ensureNoExtraPositionals(parsedArgv, 2);

        const json = readBooleanOption(parsedArgv, "json");
        return await (dependencies.profileValidateCommand ?? defaultProfileValidateCommand)(
          json === true ? { json: true } : {}
        );
      }

      throw new CliInputError("Unknown profile command.");
    }

    if (command === "verify") {
      const subcommand = requirePositional(parsedArgv, 1, "subcommand");
      if (subcommand === "local") {
        expectNoUnknownOptions(parsedArgv, ["json"]);
        ensureNoExtraPositionals(parsedArgv, 2);

        return await (dependencies.verifyLocalCommand ?? defaultVerifyLocalCommand)(
          readBooleanOption(parsedArgv, "json") === true ? { json: true } : {}
        );
      }

      if (subcommand === "cloud") {
        expectNoUnknownOptions(parsedArgv, [
          "auth-file",
          "json",
          "project-id",
          "service",
          "environment",
          "max-age-minutes",
          "trigger-5xx",
          "trigger-4xx",
          "expect-app-event",
          "trace-id",
          "request-id"
        ]);
        ensureNoExtraPositionals(parsedArgv, 2);

        const projectId = readStringOption(parsedArgv, "project-id");
        if (projectId === undefined) {
          throw new CliInputError("Missing required option --project-id.");
        }

        const input = appendCommonAuthOptions(parsedArgv, {
          projectId,
          ...(readStringOption(parsedArgv, "service") === undefined
            ? {}
            : { service: readStringOption(parsedArgv, "service") }),
          ...(readStringOption(parsedArgv, "environment") === undefined
            ? {}
            : { environment: readStringOption(parsedArgv, "environment") })
        } as {
          projectId: string;
          service?: string;
          environment?: string;
          maxAgeMinutes?: number;
          trigger5xx?: boolean;
          trigger4xxStatus?: number;
          expectAppEvent?: boolean;
          traceId?: string;
          requestId?: string;
          authFilePath?: string;
          json?: boolean;
        });

        const maxAgeMinutes = readIntegerOption(parsedArgv, "max-age-minutes");
        if (maxAgeMinutes !== undefined) {
          input.maxAgeMinutes = maxAgeMinutes;
        }
        if (readBooleanOption(parsedArgv, "trigger-5xx") === true) {
          input.trigger5xx = true;
        }
        const trigger4xxStatus = readIntegerOption(parsedArgv, "trigger-4xx");
        if (trigger4xxStatus !== undefined) {
          input.trigger4xxStatus = trigger4xxStatus;
        }
        if (readBooleanOption(parsedArgv, "expect-app-event") === true) {
          input.expectAppEvent = true;
        }
        const traceId = readStringOption(parsedArgv, "trace-id");
        if (traceId !== undefined) {
          input.traceId = traceId;
        }
        const requestId = readStringOption(parsedArgv, "request-id");
        if (requestId !== undefined) {
          input.requestId = requestId;
        }

        return await (dependencies.verifyCloudCommand ?? defaultVerifyCloudCommand)(input);
      }

      throw new CliInputError("Unknown verify command.");
    }

    if (command === "smoke") {
      expectNoUnknownOptions(parsedArgv, [
        "auth-file",
        "json",
        "project-id",
        "service",
        "environment",
        "max-age-minutes"
      ]);
      ensureNoExtraPositionals(parsedArgv, 1);

      const projectId = readStringOption(parsedArgv, "project-id");
      if (projectId === undefined) {
        throw new CliInputError("Missing required option --project-id.");
      }

      const input = appendCommonAuthOptions(parsedArgv, {
        projectId,
        ...(readStringOption(parsedArgv, "service") === undefined
          ? {}
          : { service: readStringOption(parsedArgv, "service") }),
        ...(readStringOption(parsedArgv, "environment") === undefined
          ? {}
          : { environment: readStringOption(parsedArgv, "environment") })
      } as {
        projectId: string;
        service?: string;
        environment?: string;
        maxAgeMinutes?: number;
        authFilePath?: string;
        json?: boolean;
      });

      const maxAgeMinutes = readIntegerOption(parsedArgv, "max-age-minutes");
      if (maxAgeMinutes !== undefined) {
        input.maxAgeMinutes = maxAgeMinutes;
      }

      return await (dependencies.smokeCommand ?? defaultSmokeCommand)(input);
    }

    if (command === "login") {
      expectNoUnknownOptions(parsedArgv, [
        "auth-file",
        "base-url",
        "json",
        "github",
        "github-cli",
        "github-device",
        "label"
      ]);
      ensureNoExtraPositionals(parsedArgv, 2);

      const bearerToken = parsedArgv.positionals[1];
      const input = appendCommonAuthOptions(
        parsedArgv,
        {} as {
          bearerToken?: string;
          baseUrl?: string;
          authFilePath?: string;
          json?: boolean;
          github?: boolean;
          githubCli?: boolean;
          githubDevice?: boolean;
          label?: string;
        }
      );
      if (bearerToken !== undefined) {
        input.bearerToken = bearerToken;
      }
      const baseUrl = readStringOption(parsedArgv, "base-url");
      if (baseUrl !== undefined) {
        input.baseUrl = baseUrl;
      }
      if (readBooleanOption(parsedArgv, "github") === true) {
        input.github = true;
      }
      if (readBooleanOption(parsedArgv, "github-cli") === true) {
        input.githubCli = true;
      }
      if (readBooleanOption(parsedArgv, "github-device") === true) {
        input.githubDevice = true;
      }
      const label = readStringOption(parsedArgv, "label");
      if (label !== undefined) {
        input.label = label;
      }

      return await (dependencies.loginCommand ?? defaultLoginCommand)(input);
    }

    if (command === "whoami") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json"]);
      ensureNoExtraPositionals(parsedArgv, 1);
      return await (dependencies.whoamiCommand ?? defaultWhoamiCommand)(
        appendCommonAuthOptions(parsedArgv, {})
      );
    }

    if (command === "incidents" && parsedArgv.positionals[1] === "trends")
      return await incidentTrendsCommand(parsedArgv);
    if (command === "incidents") {
      expectNoUnknownOptions(parsedArgv, [
        "auth-file",
        "json",
        "source",
        "project-id",
        "environment",
        "service",
        "status",
        "severity",
        "first-seen-after",
        "attention-after",
        "cursor",
        "limit"
      ]);
      ensureNoExtraPositionals(parsedArgv, 1);

      const input = appendCommonAuthOptions(
        parsedArgv,
        {} as {
          authFilePath?: string;
          json?: boolean;
          projectId?: string;
          environment?: string;
          service?: string;
          status?: string;
          severity?: string;
          firstSeenAfter?: string;
          attentionAfter?: string;
          cursor?: string;
          limit?: number;
          source?: "local" | "cloud";
        }
      );
      const source = readRetrievalSource(parsedArgv);
      if (source !== undefined) {
        input.source = source;
      }
      const projectId = readStringOption(parsedArgv, "project-id");
      if (projectId !== undefined) {
        input.projectId = projectId;
      }
      const environment = readStringOption(parsedArgv, "environment");
      if (environment !== undefined) {
        input.environment = environment;
      }
      const service = readStringOption(parsedArgv, "service");
      if (service !== undefined) {
        input.service = service;
      }
      const status = readStringOption(parsedArgv, "status");
      if (status !== undefined) {
        input.status = status;
      }
      const severity = readStringOption(parsedArgv, "severity");
      if (severity !== undefined) {
        input.severity = severity;
      }
      const firstSeenAfter = readStringOption(parsedArgv, "first-seen-after");
      if (firstSeenAfter !== undefined) {
        input.firstSeenAfter = firstSeenAfter;
      }
      const attentionAfter = readStringOption(parsedArgv, "attention-after");
      if (attentionAfter !== undefined) {
        input.attentionAfter = attentionAfter;
      }
      const cursor = readStringOption(parsedArgv, "cursor");
      if (cursor !== undefined) {
        input.cursor = cursor;
      }
      const limit = readLimitOption(parsedArgv);
      if (limit !== undefined) {
        input.limit = limit;
      }

      return await (dependencies.listIncidentsCommand ?? defaultListIncidentsCommand)(input);
    }

    if (command === "inspect") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "source"]);
      ensureNoExtraPositionals(parsedArgv, 2);
      const input = appendCommonAuthOptions(parsedArgv, {
        incidentId: requirePositional(parsedArgv, 1, "incident-id")
      } as {
        incidentId: string;
        authFilePath?: string;
        json?: boolean;
        source?: "local" | "cloud";
      });
      const source = readRetrievalSource(parsedArgv);
      if (source !== undefined) {
        input.source = source;
      }
      return await (dependencies.getIncidentCommand ?? defaultGetIncidentCommand)(input);
    }

    if (command === "explain") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "source", "compact", "source-maps"]);
      ensureNoExtraPositionals(parsedArgv, 2);
      const input = appendCommonAuthOptions(parsedArgv, {
        incidentId: requirePositional(parsedArgv, 1, "incident-id")
      } as {
        incidentId: string;
        authFilePath?: string;
        json?: boolean;
        compact?: boolean;
        sourceMaps?: boolean | string;
        source?: "local" | "cloud";
      });
      const source = readRetrievalSource(parsedArgv);
      if (source !== undefined) {
        input.source = source;
      }
      if (readBooleanOption(parsedArgv, "compact") === true) {
        input.compact = true;
      }
      const rawSourceMaps = parsedArgv.options.get("source-maps");
      if (rawSourceMaps !== undefined) {
        if (Array.isArray(rawSourceMaps)) {
          throw new CliInputError("Option --source-maps may only be specified once.");
        }
        input.sourceMaps = rawSourceMaps;
      }
      return await (dependencies.getIncidentContextCommand ?? defaultGetIncidentContextCommand)(
        input
      );
    }

    if (command === "resolve") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "source"]);
      if (parsedArgv.positionals.length < 2) {
        throw new CliInputError("Missing required positional argument incident-id.");
      }
      const input = appendCommonAuthOptions(parsedArgv, {
        incidentIds: parsedArgv.positionals.slice(1)
      } as {
        incidentIds: string[];
        authFilePath?: string;
        json?: boolean;
        source?: "local" | "cloud";
      });
      const source = readRetrievalSource(parsedArgv);
      if (source !== undefined) {
        input.source = source;
      }
      return await (dependencies.resolveIncidentCommand ?? defaultResolveIncidentCommand)(input);
    }

    if (command === "reopen") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "source"]);
      if (parsedArgv.positionals.length < 2) {
        throw new CliInputError("Missing required positional argument incident-id.");
      }
      const input = appendCommonAuthOptions(parsedArgv, {
        incidentIds: parsedArgv.positionals.slice(1)
      } as {
        incidentIds: string[];
        authFilePath?: string;
        json?: boolean;
        source?: "local" | "cloud";
      });
      const source = readRetrievalSource(parsedArgv);
      if (source !== undefined) {
        input.source = source;
      }
      return await (dependencies.reopenIncidentCommand ?? defaultReopenIncidentCommand)(input);
    }

    if (command === "bundle") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "source", "source-maps"]);
      ensureNoExtraPositionals(parsedArgv, 2);
      const input = appendCommonAuthOptions(parsedArgv, {
        incidentId: requirePositional(parsedArgv, 1, "incident-id")
      } as {
        incidentId: string;
        authFilePath?: string;
        json?: boolean;
        sourceMaps?: boolean | string;
        source?: "local" | "cloud";
      });
      const source = readRetrievalSource(parsedArgv);
      if (source !== undefined) {
        input.source = source;
      }
      const rawSourceMaps = parsedArgv.options.get("source-maps");
      if (rawSourceMaps !== undefined) {
        if (Array.isArray(rawSourceMaps)) {
          throw new CliInputError("Option --source-maps may only be specified once.");
        }
        input.sourceMaps = rawSourceMaps;
      }
      return await (dependencies.getBundleCommand ?? defaultGetBundleCommand)(input);
    }

    if (command === "reproduce") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "source"]);
      ensureNoExtraPositionals(parsedArgv, 2);
      const input = appendCommonAuthOptions(parsedArgv, {
        incidentId: requirePositional(parsedArgv, 1, "incident-id")
      } as {
        incidentId: string;
        authFilePath?: string;
        json?: boolean;
        source?: "local" | "cloud";
      });
      const source = readRetrievalSource(parsedArgv);
      if (source !== undefined) {
        input.source = source;
      }
      return await (dependencies.getReproductionCommand ?? defaultGetReproductionCommand)(input);
    }

    if (command === "logs") {
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "level", "cursor", "limit"]);
      ensureNoExtraPositionals(parsedArgv, 2);

      const input = appendCommonAuthOptions(parsedArgv, {
        incidentId: requirePositional(parsedArgv, 1, "incident-id")
      } as {
        incidentId: string;
        authFilePath?: string;
        json?: boolean;
        level?: string;
        cursor?: string;
        limit?: number;
      });
      const level = readStringOption(parsedArgv, "level");
      if (level !== undefined) {
        input.level = level;
      }
      const cursor = readStringOption(parsedArgv, "cursor");
      if (cursor !== undefined) {
        input.cursor = cursor;
      }
      const limit = readLimitOption(parsedArgv);
      if (limit !== undefined) {
        input.limit = limit;
      }

      return await (dependencies.getLogsCommand ?? defaultGetLogsCommand)(input);
    }

    if (command === "services") {
      if (parsedArgv.positionals[1] !== undefined)
        return await handleServiceDefinitionCommand(
          parsedArgv,
          dependencies.serviceDefinitionCommand
        );
      expectNoUnknownOptions(parsedArgv, ["auth-file", "json", "project-id", "limit", "offset"]);
      ensureNoExtraPositionals(parsedArgv, 1);
      const projectId = readStringOption(parsedArgv, "project-id");
      if (projectId === undefined) {
        throw new CliInputError("Missing required option --project-id.");
      }

      const input = appendCommonAuthOptions(parsedArgv, { projectId } as {
        projectId: string;
        authFilePath?: string;
        json?: boolean;
        limit?: number;
        offset?: number;
      });
      const limit = readLimitOption(parsedArgv);
      if (limit !== undefined) {
        input.limit = limit;
      }

      const offset = readIntegerOption(parsedArgv, "offset");
      if (offset !== undefined) {
        if (offset < 0 || offset > 100_000) throw new CliInputError("Invalid value for --offset.");
        input.offset = offset;
      }
      return await (dependencies.listServicesCommand ?? defaultListServicesCommand)(input);
    }

    if (command === "token") {
      return await handleTokenCommand(parsedArgv, dependencies);
    }

    if (command === "organization")
      return await handleOrganizationCommand(parsedArgv, dependencies.organizationCommand);

    if (command === "offers")
      return await handleOfferCommand(parsedArgv, dependencies.offersCommand);

    if (command === "referrals")
      return await handleReferralCommand(parsedArgv, dependencies.referralsCommand);

    if (command === "reports")
      return await handleReportCommand(parsedArgv, dependencies.reportsCommand);

    if (command === "report-runs")
      return await handleReportRunCommand(parsedArgv, dependencies.reportRunsCommand);

    if (command === "billing") {
      return await handleBillingCommand(parsedArgv, dependencies);
    }

    if (command === "analytics") {
      return await handleAnalyticsCommand(parsedArgv, dependencies);
    }

    if (command === "project") {
      if (parsedArgv.positionals[1] === "merge" && parsedArgv.positionals[2] === "adopt")
        return await handleProjectAdoptionCommand(parsedArgv, dependencies.projectAdoptionCommand);
      if (parsedArgv.positionals[1] === "merge")
        return await handleProjectMergeCommand(parsedArgv, dependencies.projectMergeCommand);
      return await handleProjectCommand(parsedArgv, dependencies);
    }

    if (command === "github") {
      return await handleGithubCommand(parsedArgv, dependencies);
    }

    if (command === "notifications") {
      return await handleNotificationCommand(parsedArgv, dependencies.notificationCommand);
    }

    if (command === "alert") {
      return await handleAlertCommand(parsedArgv, dependencies);
    }

    if (command === "slack") {
      return await handleSlackCommand(parsedArgv, dependencies);
    }

    if (command === "webhook") {
      return await handleWebhookCommand(parsedArgv, dependencies);
    }

    if (command === "weekly-report") {
      return await handleWeeklyReportCommand(parsedArgv, dependencies);
    }

    if (command === "security") return await handleSecurityCommand(parsedArgv, dependencies);
    if (command === "capture-policy") {
      return await handleCapturePolicyCommand(parsedArgv, dependencies);
    }

    if (command === "capture-rule") {
      return await handleCaptureRuleCommand(parsedArgv, dependencies);
    }

    if (command === "improvements") {
      if (parsedArgv.positionals[1] === "reviews")
        return await handleImprovementReviewCommand(
          parsedArgv,
          dependencies.improvementReviewsCommand
        );
      return await handleImprovementsCommand(parsedArgv, dependencies);
    }

    if (command === "probe") {
      return await handleProbeCommand(parsedArgv, dependencies);
    }

    if (command === "health") {
      if (parsedArgv.positionals[1] === "maintenance")
        return await handleAvailabilityMaintenanceCommand(parsedArgv);
      return await handleHealthCommand(parsedArgv, dependencies);
    }

    if (command === "member") {
      return await handleMemberCommand(parsedArgv, dependencies);
    }

    return {
      exitCode: 4,
      output: `Unknown command: ${command}.\n\n${formatUsage()}`
    };
  } catch (error) {
    if (error instanceof CliInputError) {
      return {
        exitCode: 4,
        output: `${error.message}\n\n${formatUsage()}`
      };
    }

    return {
      exitCode: 1,
      output: error instanceof Error ? error.message : String(error)
    };
  }
}

export async function main(dependencies: MainDependencies = {}): Promise<void> {
  const argv = dependencies.argv ?? process.argv.slice(2);
  const stdout = dependencies.stdout ?? ((text: string) => process.stdout.write(text));
  const stderr = dependencies.stderr ?? ((text: string) => process.stderr.write(text));
  const setExitCode =
    dependencies.setExitCode ??
    ((code: number) => {
      process.exitCode = code;
    });

  const result = await runCli(argv, dependencies);
  if (result.output.length > 0) {
    if (result.exitCode === 0) {
      stdout(`${result.output}\n`);
    } else {
      stderr(`${result.output}\n`);
    }
  }

  setExitCode(result.exitCode);
}
import { handleReportCommand, type reportsWithAuthCommand } from "./report-commands.js";
import { handleReportRunCommand, type reportRunsWithAuthCommand } from "./report-run-commands.js";
