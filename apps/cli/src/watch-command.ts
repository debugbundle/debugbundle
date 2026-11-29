import { nodeFetch } from "../../../packages/node-http/src/index.js";
import {
  readFile as readFileFromFs,
  rename as renameFromFs,
  writeFile as writeFileFromFs,
  mkdir as mkdirFromFs
} from "node:fs/promises";
import { join } from "node:path";

import {
  formatAcceptedLogFormats,
  parseAcceptedLogFormat,
  LogRecordDecoder
} from "../../../packages/log-parser/src/index.js";

import {
  partitionEventsForIngestion,
  type EventEnvelope
} from "../../../packages/shared-types/src/index.js";

import { readConnectionConfig } from "./connection-config.js";
import {
  buildEventFileName,
  LOCAL_EVENTS_DIRECTORY_PATH,
  readProfile,
  type ProcessSummary
} from "./ingest-command.js";
import { processCommand as defaultProcessCommand } from "./process-command.js";
import type { CliCommandResult } from "./token-commands.js";
import {
  LogEventBatches,
  openLogFile,
  readLogChunks,
  type LogFileReader
} from "./streaming-log-input.js";

type DirectoryMaker = (path: string, options: { recursive: true }) => Promise<void>;
type FileReader = (path: string) => Promise<Buffer>;
type FileRenamer = (sourcePath: string, destinationPath: string) => Promise<void>;
type FileWriter = (path: string, content: string) => Promise<void>;
type Sleeper = (milliseconds: number) => Promise<void>;

type WatchCommandInput = {
  logPath: string;
  format: string;
  cloud?: boolean;
  json?: boolean;
};

type WatchCommandDependencies = {
  cwd?: () => string;
  mkdir?: DirectoryMaker;
  pollIntervalMs?: number;
  processCommand?: typeof defaultProcessCommand;
  readFile?: FileReader;
  readEnv?: (name: string) => string | undefined;
  rename?: FileRenamer;
  sendEvents?: (input: {
    baseUrl: string;
    projectToken: string;
    events: Array<unknown>;
  }) => Promise<{
    accepted: number;
    rejected: number;
    errors: Array<{ index: number; reason: string }>;
  }>;
  signal?: AbortSignal;
  sleep?: Sleeper;
  openLogFile?: typeof openLogFile;
  writeFile?: FileWriter;
  fetchImpl?: typeof fetch;
};

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
}

async function sendEventsToApi(
  input: { baseUrl: string; projectToken: string; events: Array<unknown> },
  dependencies?: { fetchImpl?: typeof fetch }
): Promise<{
  accepted: number;
  rejected: number;
  errors: Array<{ index: number; reason: string }>;
}> {
  const fetchImpl = dependencies?.fetchImpl ?? nodeFetch;
  const response = await fetchImpl(`${normalizeBaseUrl(input.baseUrl)}/v1/events`, {
    method: "POST",
    headers: {
      accept: "application/json",
      authorization: `Bearer ${input.projectToken}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      events: input.events
    })
  });

  const body = JSON.parse(await response.text()) as {
    accepted: number;
    rejected: number;
    errors: Array<{ index: number; reason: string }>;
    error?: string;
  };
  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      typeof body.error === "string"
        ? body.error
        : `watch_cloud_ingestion_failed:${response.status}`
    );
  }

  return {
    accepted: body.accepted,
    rejected: body.rejected,
    errors: body.errors
  };
}

function formatHumanOutput(summary: {
  format: string;
  logPath: string;
  eventsIngested: number;
  batchesHandled: number;
  actionLabel: string;
}): string {
  return [
    `Watched ${summary.logPath} using ${summary.format}.`,
    `Ingested ${summary.eventsIngested} events across ${summary.batchesHandled} batches.`,
    `${summary.actionLabel} ${summary.batchesHandled} time${summary.batchesHandled === 1 ? "" : "s"}.`
  ].join("\n");
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

function readTail(file: LogFileReader, offset: number): Promise<Buffer> {
  const length = Math.min(256, offset);
  return file.read(offset - length, length);
}

export async function watchCommand(
  input: WatchCommandInput,
  dependencies: WatchCommandDependencies = {}
): Promise<CliCommandResult> {
  const parsedFormat = parseAcceptedLogFormat(input.format);
  if (parsedFormat === null) {
    return {
      exitCode: 4,
      output: `Unsupported --format value. Expected one of: ${formatAcceptedLogFormats()}.`
    };
  }

  const cwd = dependencies.cwd ?? (() => process.cwd());
  const mkdir =
    dependencies.mkdir ??
    (async (path: string, options: { recursive: true }) => mkdirFromFs(path, options));
  const pollIntervalMs = dependencies.pollIntervalMs ?? 1000;
  const processLocalEvents = dependencies.processCommand ?? defaultProcessCommand;
  const readFile = dependencies.readFile ?? (async (path: string) => readFileFromFs(path));
  const readEnv = dependencies.readEnv ?? ((name: string) => process.env[name]);
  const rename =
    dependencies.rename ??
    (async (sourcePath: string, destinationPath: string) =>
      renameFromFs(sourcePath, destinationPath));
  const fetchDependencies =
    dependencies.fetchImpl === undefined ? undefined : { fetchImpl: dependencies.fetchImpl };
  const sendEvents =
    dependencies.sendEvents ??
    ((requestInput: { baseUrl: string; projectToken: string; events: Array<unknown> }) =>
      sendEventsToApi(requestInput, fetchDependencies));
  const signal = dependencies.signal;
  const sleep =
    dependencies.sleep ??
    (async (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
  const open = dependencies.openLogFile ?? openLogFile;
  const writeFile =
    dependencies.writeFile ??
    (async (path: string, content: string) => writeFileFromFs(path, content, "utf8"));

  try {
    const rootDirectory = cwd();
    const profile = await readProfile(rootDirectory, async (path) =>
      (await readFile(path)).toString("utf8")
    );
    const eventDirectory = join(rootDirectory, LOCAL_EVENTS_DIRECTORY_PATH);
    const useCloudDelivery = input.cloud === true;
    const connectionConfig = useCloudDelivery
      ? await readConnectionConfig(rootDirectory, async (path) =>
          (await readFile(path)).toString("utf8")
        )
      : null;
    const projectToken = useCloudDelivery ? readEnv("DEBUGBUNDLE_PROJECT_TOKEN") : undefined;
    const cloudBaseUrl = useCloudDelivery ? (connectionConfig?.cloud_base_url ?? null) : null;
    if (
      useCloudDelivery &&
      (connectionConfig === null ||
        connectionConfig.mode !== "connected" ||
        cloudBaseUrl === null ||
        connectionConfig.environments.production.delivery !== "cloud-enabled" ||
        typeof projectToken !== "string" ||
        projectToken.length === 0)
    ) {
      return {
        exitCode: 4,
        output:
          "Cloud watch requires a connected project with cloud delivery enabled and DEBUGBUNDLE_PROJECT_TOKEN set."
      };
    }

    const decoderInput = { filePath: input.logPath, format: parsedFormat, profile };
    let decoder = new LogRecordDecoder(decoderInput);
    const batches = new LogEventBatches();
    let eventsIngested = 0;
    let batchesWritten = 0;
    let processRuns = 0;
    let lastEventFile: string | null = null;
    let failed: CliCommandResult | null = null;

    async function deliver(events: EventEnvelope[]): Promise<void> {
      if (events.length === 0 || failed !== null) return;
      if (cloudBaseUrl !== null && typeof projectToken === "string") {
        const partitioned = partitionEventsForIngestion(events);
        if (partitioned === null) {
          failed = { exitCode: 1, output: "Cloud watch event exceeds the ingestion byte limit." };
          return;
        }
        for (const batch of partitioned) {
          const result = await sendEvents({ baseUrl: cloudBaseUrl, projectToken, events: batch });
          if (
            result.accepted !== batch.length ||
            result.rejected !== 0 ||
            result.errors.length !== 0
          ) {
            failed = {
              exitCode: 1,
              output: "Cloud watch ingestion did not fully accept the appended batch."
            };
            return;
          }
          eventsIngested += batch.length;
          batchesWritten += 1;
        }
        return;
      }
      const eventFile = buildEventFileName(events, `${input.logPath}:${batchesWritten + 1}`);
      const destinationPath = join(eventDirectory, eventFile);
      const temporaryPath = `${destinationPath}.tmp`;
      await writeFile(temporaryPath, `${JSON.stringify(events, null, 2)}\n`);
      await rename(temporaryPath, destinationPath);
      const processResult =
        dependencies.processCommand === undefined
          ? await processLocalEvents({ json: true }, { cwd })
          : await processLocalEvents({ json: true });
      if (processResult.exitCode !== 0) {
        failed = processResult;
        return;
      }
      JSON.parse(processResult.output) as ProcessSummary;
      eventsIngested += events.length;
      batchesWritten += 1;
      processRuns += 1;
      lastEventFile = eventFile;
    }

    async function feed(events: Iterable<EventEnvelope>): Promise<void> {
      for (const batch of batches.add(events)) {
        await deliver(batch);
        if (failed !== null) return;
      }
    }

    await mkdir(eventDirectory, { recursive: true });
    let file = await open(input.logPath);
    try {
      let offset = file.size;
      let knownTail = await readTail(file, offset);
      let skippingOldLine = knownTail.length > 0 && knownTail[knownTail.length - 1] !== 10;

      async function readAppends(reader: LogFileReader): Promise<void> {
        if (reader.size === offset && parsedFormat === "php-error") {
          await feed(decoder.flushIdlePhpDiagnostic());
        }
        for await (const chunk of readLogChunks(reader, offset)) {
          offset += chunk.length;
          if (skippingOldLine) {
            const boundary = chunk.indexOf(10);
            if (boundary < 0) continue;
            skippingOldLine = false;
            await feed(decoder.push(chunk.subarray(boundary + 1)));
          } else {
            await feed(decoder.push(chunk));
          }
          if (failed !== null) return;
        }
        await deliver(batches.flush());
      }

      while (!isAborted(signal) && failed === null) {
        let next: LogFileReader;
        try {
          next = await open(input.logPath);
        } catch (error) {
          if (!isMissingFile(error)) throw error;
          await sleep(pollIntervalMs);
          continue;
        }
        try {
          if (file.identity !== next.identity) {
            await readAppends({ ...file, size: await file.currentSize() });
            if (failed !== null) break;
            await feed(decoder.finish(false));
            await deliver(batches.flush());
          }
          if (failed !== null) break;
          if (
            file.identity !== next.identity ||
            next.size < offset ||
            !(await readTail(next, offset)).equals(knownTail)
          ) {
            offset = 0;
            decoder = new LogRecordDecoder(decoderInput);
            skippingOldLine = false;
          }
          await file.close();
          file = next;
        } finally {
          if (file !== next) await next.close();
        }
        await readAppends(file);
        knownTail = await readTail(file, offset);
        if (failed === null && !isAborted(signal)) await sleep(pollIntervalMs);
      }

      if (failed === null) {
        await feed(decoder.finish(false));
        await deliver(batches.flush());
      }
    } finally {
      await file.close();
    }

    if (failed !== null) return failed;

    const outputSummary = {
      status: "ok",
      mode: useCloudDelivery ? "cloud" : "local",
      log_path: input.logPath,
      format: parsedFormat,
      events_ingested: eventsIngested,
      ...(useCloudDelivery
        ? { batches_shipped: batchesWritten }
        : { batches_written: batchesWritten }),
      ...(useCloudDelivery ? {} : { process_runs: processRuns, last_event_file: lastEventFile }),
      stopped_by: "signal"
    };

    return {
      exitCode: 0,
      output:
        input.json === true
          ? JSON.stringify(outputSummary, null, 2)
          : formatHumanOutput({
              format: parsedFormat,
              logPath: input.logPath,
              eventsIngested,
              batchesHandled: batchesWritten,
              actionLabel: useCloudDelivery ? "Shipped cloud batches" : `Ran local processing`
            })
    };
  } catch (error) {
    return {
      exitCode: 1,
      output: error instanceof Error ? error.message : "Failed to watch log file."
    };
  }
}
