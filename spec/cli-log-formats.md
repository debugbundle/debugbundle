# CLI log capture

`debugbundle ingest` reads an existing file. `debugbundle watch` starts at the current end and follows complete records as the file grows or is replaced. Both use the same registry and sanitize the accepted event before local processing or cloud forwarding.

```sh
debugbundle ingest var/log/api.jsonl --format pino-json
debugbundle watch --log var/log/worker.jsonl --format go-slog-json
```

| Backend | Zero-install capture path |
| --- | --- |
| Node.js | Use `pino-json` with line-delimited Pino records, numeric levels and a timestamp in epoch milliseconds or ISO 8601. Levels 50 and above become exception evidence. The serializer's `err.type`, `err.message` and `err.stack` take precedence. [Pino API](https://raw.githubusercontent.com/pinojs/pino/v9.14.0/docs/api.md) |
| PHP | Use `php-error` for PHP's timestamped error log or `apache-error` for its Apache error-log equivalent. |
| Go | Use `go-slog-json` with `slog.NewJSONHandler` and its standard `time`, `level` and `msg` keys. ERROR and higher become exception evidence. An `err` value may be a string or an object containing error details. [Go log/slog](https://pkg.go.dev/log/slog#JSONHandler) |
| Python | Emit JSON lines with ISO `time`, `levelname`, `message` and optional `exc_info` as text. Use the `python` conversion below. |
| Ruby | Emit JSON lines with ISO `time`, `severity`, `message` and optional `backtrace` as an array of strings. Use `ruby`. |
| Java | Emit Logback JSON lines with ISO `@timestamp`, `level`, `message` and optional `stack_trace` as text. Use `java`. |
| .NET | Emit console JSON lines with ISO `Timestamp`, `LogLevel`, `Message` and optional `Exception` as text. Use `dotnet`. |
| Rust | Emit JSON lines with ISO `timestamp`, `level` and `fields.message`. Use `rust`. |

Browser and mobile SDKs use their documented transports. A backend collector or exporter that already emits canonical DebugBundle NDJSON can use `debugbundle-ndjson` directly.

## Convert server JSON logs

Configure the logger to use the fields listed above. Run this from the repository with `jq` available. `file` is a logical source label. Use the actual source file when your exporter provides a reliable one.

```sh
jq -c --arg format python --arg service checkout --arg environment production \
  --arg file /logs/checkout.jsonl -f spec/cli-log-to-ndjson.jq checkout.jsonl > checkout.ndjson
debugbundle ingest checkout.ndjson --format debugbundle-ndjson
```

The converter selects error and fatal records, requires an ISO timestamp with a zone and emits the canonical `type`, `error_type`, `message`, `stack`, `file`, `timestamp`, `environment` and `service` fields. When a logger has no stack, the message supplies the textual evidence. Preserve the original capture timezone in the source.

Each command reads in 64 KiB chunks and caps a record at 128 KiB, including multiline PHP exceptions. Malformed input reports the format and record position. One-shot ingest validates the file before promoting its staged batches. A watched single-line PHP warning, notice, deprecation or parse error with a complete source location is delivered on the next idle poll. A multiline PHP exception closes at the next PHP header, a standard `thrown in … on line …` terminator, rotation, or graceful stop. Connected watch preserves its existing byte limit and stops when the API fails to acknowledge every submitted event. [CLI contract](../contracts/public-interfaces.md#cli)
