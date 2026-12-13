import type { CliCommandResult } from "./token-commands.js";
import {
  SecurityAutomationSchema,
  securityRequest
} from "../../../packages/alert-client/src/security.js";
import { createCliHttpClient } from "./auth-context.js";
import { readCliAuthState } from "./auth-state.js";
import {
  appendCommonAuthOptions,
  CliInputError,
  ensureNoExtraPositionals,
  expectNoUnknownOptions,
  readBooleanStringOption,
  readIntegerOption,
  readJsonOption,
  readStringListOption,
  readStringOption,
  requirePositional,
  type ParsedArgv
} from "./argv-helpers.js";

export interface SecurityCommandDependencies {
  executeSecurity?: (input: {
    projectId: string;
    operation: Record<string, unknown>;
    authFile?: string;
    json: boolean;
  }) => Promise<unknown>;
}

export async function handleSecurityCommand(
  argv: ParsedArgv,
  dependencies?: SecurityCommandDependencies
): Promise<CliCommandResult> {
  expectNoUnknownOptions(argv, [
    "project",
    "project-id",
    "auth-file",
    "input",
    "id",
    "ids",
    "status",
    "limit",
    "offset",
    "until",
    "enabled",
    "json"
  ]);
  ensureNoExtraPositionals(argv, 2);
  const op = requirePositional(argv, 1, "action");
  const projectFlag = readStringOption(argv, "project");
  const projectIdFlag = readStringOption(argv, "project-id");
  if (projectFlag && projectIdFlag && projectFlag !== projectIdFlag) {
    throw new CliInputError("Provide either --project or --project-id, not conflicting values.");
  }
  const projectId = projectFlag ?? projectIdFlag;
  if (!projectId) throw new CliInputError("Missing --project.");

  const rawInput = readJsonOption(argv, "input");
  if (
    rawInput !== undefined &&
    (rawInput === null || typeof rawInput !== "object" || Array.isArray(rawInput) || "op" in rawInput)
  ) {
    throw new CliInputError("Pass a JSON object without op to --input.");
  }
  const fields: Record<string, unknown> = rawInput ? { ...(rawInput as Record<string, unknown>) } : {};

  const id = readStringOption(argv, "id");
  if (id !== undefined) fields["id"] = id;
  const ids = readStringListOption(argv, "ids");
  if (ids !== undefined) fields["ids"] = ids;
  const status = readStringOption(argv, "status");
  if (status !== undefined) fields["status"] = status;
  const limit = readIntegerOption(argv, "limit");
  if (limit !== undefined) fields["limit"] = limit;
  const offset = readIntegerOption(argv, "offset");
  if (offset !== undefined) fields["offset"] = offset;
  const until = readStringOption(argv, "until");
  if (until !== undefined) fields["snoozed_until"] = until;
  const enabled = readBooleanStringOption(argv, "enabled");
  if (enabled !== undefined) fields["enabled"] = enabled;

  const operation = { op, ...fields };
  const validated = SecurityAutomationSchema.safeParse(operation);
  if (!validated.success) {
    throw new CliInputError(
      `Invalid security operation "${op}". Supported actions: summary, sources, list, detail, preview, resolve, resolve_many, reopen, reopen_many, expect, snooze, configure, revoke.`
    );
  }

  const options = appendCommonAuthOptions(argv, { projectId });
  const result = dependencies?.executeSecurity
    ? await dependencies.executeSecurity({
        projectId,
        operation: validated.data as Record<string, unknown>,
        ...(options.authFilePath === undefined ? {} : { authFile: options.authFilePath }),
        json: options.json === true
      })
    : await (async () => {
        const auth = await readCliAuthState(options);
        return securityRequest(createCliHttpClient({ baseUrl: auth.base_url }), {
          bearerToken: auth.bearer_token,
          projectId,
          operation: validated.data
        });
      })();

  return { exitCode: 0, output: JSON.stringify(result, null, options.json ? undefined : 2) };
}
