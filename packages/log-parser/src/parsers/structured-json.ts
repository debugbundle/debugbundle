import { z } from "zod";
import type { EventEnvelope } from "../../../shared-types/src/index.js";
import { buildBackendExceptionEvent } from "../project-id.js";
import type { LogParserInput } from "../types.js";

const record = z.object({
  time: z.union([z.number().finite(), z.string().datetime({ offset: true })]),
  level: z.union([z.number().int(), z.string()]),
  msg: z.string().optional(),
  err: z
    .union([
      z.string(),
      z.object({
        type: z.string().optional(),
        message: z.string().optional(),
        stack: z.string().optional()
      })
    ])
    .optional(),
  service: z.string().min(1).optional(),
  environment: z.string().min(1).optional()
});

function goErrorLevel(level: string): boolean {
  const base = /^(DEBUG|INFO|WARN|ERROR)([+-]\d+)?$/.exec(level);
  switch (base?.[1]) {
    case "DEBUG":
      return -4 + Number(base[2] ?? 0) >= 8;
    case "INFO":
      return Number(base[2] ?? 0) >= 8;
    case "WARN":
      return 4 + Number(base[2] ?? 0) >= 8;
    case "ERROR":
      return 8 + Number(base[2] ?? 0) >= 8;
    default:
      return false;
  }
}

function parseStructuredJson(
  content: string,
  input: LogParserInput,
  pino: boolean
): EventEnvelope[] {
  const events: EventEnvelope[] = [];
  const lines = content
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  for (const [index, line] of lines.entries()) {
    // Report only the record position. JSON diagnostic text can contain log secrets.
    let value: unknown;
    try {
      value = JSON.parse(line) as unknown;
    } catch {
      throw new Error("invalid_structured_log_record");
    }
    const parsed = record.safeParse(value);
    if (!parsed.success) throw new Error("invalid_structured_log_record");
    const item = parsed.data;
    if (
      pino
        ? typeof item.level !== "number"
        : typeof item.level !== "string" || typeof item.time !== "string"
    )
      throw new Error("invalid_structured_log_record");
    const significant =
      typeof item.level === "number" ? item.level >= 50 : goErrorLevel(item.level);
    if (!significant) continue;
    const time = new Date(item.time);
    if (!Number.isFinite(time.getTime())) throw new Error("invalid_structured_log_timestamp");
    const evidence = item.err;
    const detail = typeof evidence === "string" ? evidence : evidence?.message;
    const message = detail || item.msg || (pino ? "Pino error" : "slog error");
    const exceptionName =
      (typeof evidence === "object" && evidence.type) || (pino ? "PinoError" : "SlogError");
    events.push(
      buildBackendExceptionEvent(
        {
          occurredAt: time.toISOString(),
          ...(item.service === undefined ? {} : { serviceName: item.service }),
          environment: item.environment ?? "production",
          exceptionName,
          message,
          stack: (typeof evidence === "object" && evidence.stack) || message,
          requestPath: "/unknown",
          statusCode: 500
        },
        index,
        input
      )
    );
  }
  return events;
}

export function parsePino(content: string, input: LogParserInput): EventEnvelope[] {
  return parseStructuredJson(content, input, true);
}

export function parseGoSlog(content: string, input: LogParserInput): EventEnvelope[] {
  return parseStructuredJson(content, input, false);
}
