import { open, type FileHandle } from "node:fs/promises";
import type { Stats } from "node:fs";
import { sanitizeEvent } from "../../../packages/event-normalizer/src/event-privacy.js";
import type { EventEnvelope } from "../../../packages/shared-types/src/index.js";

export const LOG_READ_BYTES = 64 * 1024;
const MAX_BATCH_EVENTS = 100;
const MAX_BATCH_BYTES = 240 * 1024;

export interface LogFileReader {
  size: number;
  identity: string;
  currentSize(): Promise<number>;
  read(position: number, length: number): Promise<Buffer>;
  close(): Promise<void>;
}

export async function openLogFile(path: string): Promise<LogFileReader> {
  const file = await open(path, "r");
  try {
    const state = await file.stat();
    if (!state.isFile()) throw new Error("Log input must be a regular file.");
    return {
      size: state.size,
      identity: fileIdentity(state),
      currentSize: async () => (await file.stat()).size,
      read: (position, length) => readBytes(file, position, length),
      close: () => file.close()
    };
  } catch (error) {
    await file.close();
    throw error;
  }
}

function fileIdentity(state: Stats): string {
  return `${state.dev}:${state.ino}`;
}

async function readBytes(file: FileHandle, position: number, length: number): Promise<Buffer> {
  const buffer = Buffer.allocUnsafe(length);
  const { bytesRead } = await file.read(buffer, 0, length, position);
  return buffer.subarray(0, bytesRead);
}

export async function* readLogChunks(file: LogFileReader, start = 0): AsyncGenerator<Buffer> {
  for (let position = start; position < file.size; ) {
    const buffer = await file.read(position, Math.min(LOG_READ_BYTES, file.size - position));
    if (buffer.length === 0) return;
    position += buffer.length;
    yield buffer;
  }
}

export class LogEventBatches {
  private pending: EventEnvelope[] = [];
  private bytes = 0;

  *add(events: Iterable<EventEnvelope>): Generator<EventEnvelope[]> {
    for (const event of events) {
      const safe = sanitizeEvent(event);
      const bytes = Buffer.byteLength(JSON.stringify(safe), "utf8") + 1;
      if (
        this.pending.length === MAX_BATCH_EVENTS ||
        (this.bytes + bytes > MAX_BATCH_BYTES && this.pending.length > 0)
      )
        yield this.flush();
      this.pending.push(safe);
      this.bytes += bytes;
    }
  }

  flush(): EventEnvelope[] {
    const batch = this.pending;
    this.pending = [];
    this.bytes = 0;
    return batch;
  }
}
