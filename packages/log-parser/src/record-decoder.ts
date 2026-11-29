import { TextDecoder } from "node:util";
import type { EventEnvelope } from "../../shared-types/src/index.js";
import { parseLogFile } from "./registry.js";
import type { LogParserInput } from "./types.js";

const MAX_LOG_RECORD_BYTES = 128 * 1024;
const PHP_HEADER = /^\[[^\]]+\]\s+PHP\s/u;
const PHP_STACK_END = /^\s*thrown in\s+.+\s+on line\s+\d+\s*$/iu;

/** Decode only whole byte-delimited records. A watch poll can end mid-codepoint or mid-stack. */
export class LogRecordDecoder {
  private readonly utf8 = new TextDecoder("utf-8", { fatal: true });
  private readonly fragments: Buffer[] = [];
  private readonly phpLines: string[] = [];
  private lineBytes = 0;
  private phpBytes = 0;
  private recordOffset = 0;

  constructor(private readonly input: LogParserInput) {}

  *push(chunk: Buffer): Generator<EventEnvelope> {
    let offset = 0;
    while (offset < chunk.length) {
      const newline = chunk.indexOf(10, offset);
      const end = newline === -1 ? chunk.length : newline;
      const fragment = chunk.subarray(offset, end);
      this.lineBytes += fragment.length;
      if (this.lineBytes > MAX_LOG_RECORD_BYTES) throw new Error("Log record exceeds 128 KiB.");
      if (fragment.length > 0) this.fragments.push(fragment);
      if (newline === -1) return;
      yield* this.line(this.readLine());
      offset = newline + 1;
    }
  }

  *finish(includeUnterminatedLine: boolean): Generator<EventEnvelope> {
    if (includeUnterminatedLine && this.lineBytes > 0) yield* this.line(this.readLine());
    if (this.phpLines.length > 0) yield* this.completePhpRecord();
  }

  *flushIdlePhpDiagnostic(): Generator<EventEnvelope> {
    // Standard single-line diagnostics end at their source location. Leave an
    // uncaught exception or a partial continuation buffered across idle polls.
    const [header] = this.phpLines;
    if (
      this.lineBytes === 0 &&
      this.phpLines.length === 1 &&
      header &&
      /^\[[^\]]+\]\s+PHP\s+(?:Warning|Notice|Deprecated|Parse error):\s+.+\s+in\s+.+\s+on line\s+\d+\s*$/u.test(
        header
      )
    ) {
      yield* this.completePhpRecord();
    }
  }

  private readLine(): string {
    const line = Buffer.concat(this.fragments, this.lineBytes);
    this.fragments.length = 0;
    this.lineBytes = 0;
    return this.utf8.decode(line);
  }

  private *line(line: string): Generator<EventEnvelope> {
    if (this.input.format !== "php-error") {
      yield* this.record(line);
      return;
    }
    if (PHP_HEADER.test(line) && this.phpLines.length > 0) yield* this.completePhpRecord();
    if (this.phpLines.length === 0 && !line.trim()) return;
    this.phpBytes += Buffer.byteLength(line) + 1;
    if (this.phpBytes > MAX_LOG_RECORD_BYTES) throw new Error("Log record exceeds 128 KiB.");
    this.phpLines.push(line);
    if (!PHP_HEADER.test(line) && PHP_STACK_END.test(line)) yield* this.completePhpRecord();
  }

  private *completePhpRecord(): Generator<EventEnvelope> {
    const record = this.phpLines.join("\n");
    this.phpLines.length = 0;
    this.phpBytes = 0;
    yield* this.record(record);
  }

  private record(record: string): EventEnvelope[] {
    if (!record.trim()) return [];
    const offset = this.recordOffset++;
    try {
      return parseLogFile(record, { ...this.input, recordOffset: offset });
    } catch {
      throw new Error(`Invalid ${this.input.format} log record ${offset + 1}.`);
    }
  }
}
