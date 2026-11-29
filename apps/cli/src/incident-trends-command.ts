import { getIncidentTrends } from "../../../packages/retrieval-client/src/incident-trends.js";
import { createCliHttpClient } from "./auth-context.js";
import { readCliAuthState } from "./auth-state.js";
import {
  ensureNoExtraPositionals,
  expectNoUnknownOptions,
  readStringOption,
  type ParsedArgv
} from "./argv-helpers.js";
import type { CliCommandResult } from "./token-commands.js";

export async function incidentTrendsCommand(parsed: ParsedArgv): Promise<CliCommandResult> {
  expectNoUnknownOptions(parsed, ["timezone", "project-id", "auth-file", "json"]);
  ensureNoExtraPositionals(parsed, 2);
  const authFilePath = readStringOption(parsed, "auth-file");
  const auth = await readCliAuthState(authFilePath ? { authFilePath } : {});
  const result = await getIncidentTrends(
    createCliHttpClient({ baseUrl: auth.base_url }),
    auth.bearer_token,
    readStringOption(parsed, "timezone"),
    readStringOption(parsed, "project-id")
  );
  return { exitCode: 0, output: JSON.stringify(result, null, 2) };
}
