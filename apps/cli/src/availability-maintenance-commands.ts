import { readFile, stat } from "node:fs/promises";
import { z } from "zod";
import {
  createAvailabilityMaintenanceClient,
  AvailabilityMaintenanceApiError
} from "./availability-maintenance-client.js";
import { createCliHttpClient } from "./auth-context.js";
import { readCliAuthState } from "./auth-state.js";
import {
  CliInputError,
  ensureNoExtraPositionals,
  expectNoUnknownOptions,
  readIntegerOption,
  readStringOption,
  requirePositional,
  type ParsedArgv
} from "./argv-helpers.js";
import type { CliCommandResult } from "./token-commands.js";

export async function handleAvailabilityMaintenanceCommand(
  parsed: ParsedArgv
): Promise<CliCommandResult> {
  const action = requirePositional(parsed, 2, "maintenance action");
  if (action !== "list" && action !== "start" && action !== "end")
    throw new CliInputError("Unknown health maintenance command.");
  expectNoUnknownOptions(parsed, [
    "operator-proof-file",
    "auth-file",
    "json",
    ...(action === "start"
      ? ["reason", "expires-at", "starts-at"]
      : action === "list"
        ? ["limit"]
        : [])
  ]);
  const id = action === "end" ? requirePositional(parsed, 3, "window ID") : undefined;
  ensureNoExtraPositionals(parsed, id === undefined ? 3 : 4);
  const path = readStringOption(parsed, "operator-proof-file");
  if (path === undefined)
    throw new CliInputError("Provide --operator-proof-file from the maintenance operator page.");
  const reason = readStringOption(parsed, "reason");
  const expiresAt = readStringOption(parsed, "expires-at");
  if (action === "start" && (reason === undefined || expiresAt === undefined))
    throw new CliInputError("A maintenance window requires --reason and --expires-at.");
  try {
    const info = await stat(path);
    if (
      !info.isFile() ||
      info.size > 1024 ||
      (process.platform !== "win32" && (info.mode & 0o077) !== 0)
    )
      throw new CliInputError(
        "The operator proof file must be private (0600) and smaller than 1 KiB."
      );
    const operatorProof = z
      .string()
      .regex(/^[A-Za-z0-9_-]{43}$/)
      .parse((await readFile(path, "utf8")).trim());
    const authFilePath = readStringOption(parsed, "auth-file");
    const state = await readCliAuthState(authFilePath ? { authFilePath } : {});
    const api = createAvailabilityMaintenanceClient(
      createCliHttpClient({ baseUrl: state.base_url })
    );
    const auth = { bearerToken: state.bearer_token, operatorProof };
    let result;
    if (action === "list") result = await api.list(auth, readIntegerOption(parsed, "limit"));
    else if (action === "end") result = await api.end(auth, id!);
    else {
      const startsAt = readStringOption(parsed, "starts-at");
      result = await api.start(auth, {
        expires_at: expiresAt!,
        reason: reason!,
        ...(startsAt === undefined ? {} : { starts_at: startsAt })
      });
    }
    return { exitCode: 0, output: JSON.stringify(result, null, 2) };
  } catch (error) {
    return {
      exitCode: 1,
      output:
        error instanceof AvailabilityMaintenanceApiError
          ? `Maintenance request failed (${error.code}).`
          : error instanceof CliInputError
            ? error.message
            : "Maintenance request failed. Check the input and operator credential."
    };
  }
}
