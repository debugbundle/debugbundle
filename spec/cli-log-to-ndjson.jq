def fields($timestamp; $level; $message; $stack):
  {timestamp: $timestamp, level: $level, message: $message, stack: $stack};

if $format == "python" then fields(.time; .levelname; .message; .exc_info)
elif $format == "ruby" then fields(.time; .severity; .message; ((.backtrace // []) | join("\n")))
elif $format == "java" then fields(."@timestamp"; .level; .message; .stack_trace)
elif $format == "dotnet" then fields(.Timestamp; .LogLevel; .Message; .Exception)
elif $format == "rust" then fields(.timestamp; .level; .fields.message; .fields.stack)
else error("Unsupported CLI conversion format")
end
| select((.level // "" | ascii_upcase) | IN("ERROR", "FATAL", "CRITICAL", "SEVERE"))
| if (.timestamp | type) != "string"
     or (.timestamp | test("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$") | not)
     or (.message | type) != "string" or .message == ""
  then error("Expected ISO timestamp and error message")
  else {
    type: "error",
    error_type: .level,
    timestamp,
    message,
    stack: (if (.stack | type) == "string" and .stack != "" then .stack else .message end),
    file: $file,
    environment: $environment,
    service: $service
  } end
