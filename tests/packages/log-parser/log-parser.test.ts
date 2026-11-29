import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

import { createEventEnvelope } from "../../../packages/shared-types/src/index.js";
import {
  ACCEPTED_LOG_FORMATS,
  CANONICAL_LOG_FORMAT,
  buildProjectId,
  formatAcceptedLogFormats,
  LogRecordDecoder,
  parseAcceptedLogFormat,
  parseLogFile
} from "../../../packages/log-parser/src/index.js";

const profile = {
  project: {
    name: "Checkout App",
    repo_url: ""
  },
  services: [
    {
      name: "checkout-api",
      kind: "backend" as const,
      runtime: "php",
      framework: "laravel"
    }
  ]
};

describe("log parser registry", () => {
  it("reads real Pino error lines and preserves deterministic identity across byte boundaries", () => {
    const require = createRequire(new URL("../../../apps/api/package.json", import.meta.url));
    const pino = createRequire(require.resolve("fastify"))("pino") as (
      options: { base: null; timestamp: () => string },
      destination: { write(line: string): void }
    ) => {
      info(message: string): void;
      error(fields: Record<string, unknown>, message: string): void;
    };
    let content = "";
    const logger = pino(
      {
        base: null,
        timestamp: () => ',"time":1774090000000'
      },
      {
        write(value: string) {
          content += value;
        }
      }
    );
    logger.info("normal progress");
    logger.error(
      { err: new TypeError("Échec checkout"), ignored: "private attribute" },
      "outer message"
    );
    const input = { format: "pino-json", filePath: "/logs/pino.json", profile } as const;
    const whole = parseLogFile(content, input);
    expect(whole).toHaveLength(1);
    expect(whole[0]).toMatchObject({
      event_type: "backend_exception",
      payload: {
        name: "TypeError",
        message: "Échec checkout",
        stack: expect.stringContaining("Échec checkout")
      }
    });
    expect(JSON.stringify(whole)).not.toContain("private attribute");
    const decoder = new LogRecordDecoder(input);
    const bytes = Buffer.from(content);
    const split = bytes.indexOf(Buffer.from("É")) + 1;
    expect([
      ...decoder.push(bytes.subarray(0, split)),
      ...decoder.push(bytes.subarray(split)),
      ...decoder.finish(true)
    ]).toEqual(whole);
  });

  it("supports Go JSONHandler offsets and guards malformed and oversized records", () => {
    const input = { format: "go-slog-json", filePath: "/logs/go.ndjson", profile } as const;
    const content =
      '{"time":"2026-03-21T10:20:30.123456789+01:00","level":"ERROR","msg":"checkout failed","err":"quantity overflow"}\n';
    const [event] = parseLogFile(content, input);
    expect(event).toMatchObject({
      occurred_at: "2026-03-21T09:20:30.123Z",
      event_type: "backend_exception",
      payload: { name: "SlogError", message: "quantity overflow" }
    });
    expect(() => [
      ...new LogRecordDecoder(input).push(Buffer.from('{"private_secret":\n'))
    ]).toThrow("Invalid go-slog-json log record 1.");
    expect(() => [...new LogRecordDecoder(input).push(Buffer.alloc(128 * 1024 + 1, 120))]).toThrow(
      "Log record exceeds 128 KiB."
    );
  });

  it("distinguishes the canonical debugbundle ndjson format from the broader accepted input set", () => {
    expect(CANONICAL_LOG_FORMAT).toBe("debugbundle-ndjson");
    expect(ACCEPTED_LOG_FORMATS).toEqual([
      "debugbundle-ndjson",
      "php-error",
      "apache-error",
      "pino-json",
      "go-slog-json"
    ]);
    expect(parseAcceptedLogFormat("debugbundle-ndjson")).toBe("debugbundle-ndjson");
    expect(parseAcceptedLogFormat("php-error")).toBe("php-error");
    expect(parseAcceptedLogFormat("apache-error")).toBe("apache-error");
    expect(parseAcceptedLogFormat("python-traceback")).toBeNull();
    expect(formatAcceptedLogFormats()).toBe(
      "debugbundle-ndjson, php-error, apache-error, pino-json, go-slog-json"
    );
  });

  it("treats debugbundle-ndjson as the canonical structured interchange format", () => {
    const envelope = createEventEnvelope({
      event_type: "backend_exception",
      project_id: buildProjectId(profile),
      sdk_name: "debugbundle-python",
      sdk_version: "0.1.0",
      occurred_at: "2026-03-21T10:20:30.000Z",
      service: {
        name: "checkout-api",
        environment: "production",
        runtime: "python",
        framework: "fastapi"
      },
      payload: {
        name: "ValueError",
        message: "discount rule failed",
        stack: "ValueError: discount rule failed",
        handled: false,
        request: {
          method: "GET",
          path: "/checkout",
          query: {},
          headers: {}
        },
        response: {
          status_code: 500
        },
        runtime: {
          version: "3.12"
        }
      }
    });

    const events = parseLogFile(`${JSON.stringify(envelope)}\n`, {
      filePath: "/var/log/debugbundle.ndjson",
      format: "debugbundle-ndjson",
      profile
    });

    expect(events).toEqual([envelope]);
  });

  it("parses php error logs through the shared parser package", () => {
    const events = parseLogFile(
      [
        "[21-Mar-2026 10:20:30 UTC] PHP Fatal error:  Uncaught TypeError: Checkout failed in /srv/app/checkout.php:42",
        "Stack trace:",
        "#0 /srv/app/index.php(10): CheckoutService->run()",
        "#1 {main}",
        "  thrown in /srv/app/checkout.php on line 42"
      ].join("\n"),
      {
        filePath: "/var/log/php_errors.log",
        format: "php-error",
        profile
      }
    );

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      event_type: "backend_exception",
      service: {
        name: "checkout-api",
        environment: "production"
      },
      payload: {
        name: "TypeError",
        message: "Checkout failed"
      }
    });
  });

  it("keeps a partial PHP fatal stack together across idle watch polls", () => {
    const input = { filePath: "/var/log/php_errors.log", format: "php-error", profile } as const;
    const decoder = new LogRecordDecoder(input);
    const header =
      "[21-Mar-2026 10:20:30 UTC] PHP Fatal error:  Uncaught TypeError: Checkout failed in /srv/checkout.php:42\n";
    const stack = "Stack trace:\n#0 /srv/index.php(10): Checkout->run()\n";
    const end = "  thrown in /srv/checkout.php on line 42\n";
    expect([...decoder.push(Buffer.from(header)), ...decoder.flushIdlePhpDiagnostic()]).toEqual([]);
    expect([...decoder.push(Buffer.from(stack)), ...decoder.flushIdlePhpDiagnostic()]).toEqual([]);
    expect([...decoder.push(Buffer.from(end)), ...decoder.finish(false)]).toEqual(
      parseLogFile(header + stack + end, input)
    );
  });
});
