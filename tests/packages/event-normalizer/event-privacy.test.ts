import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { protectAnalyticsEvent } from "../../../packages/event-normalizer/src/analytics-privacy.js";
import { sanitizeEvent } from "../../../packages/event-normalizer/src/event-privacy.js";
import { normalizeEvent } from "../../../packages/event-normalizer/src/index.js";
import { parseStoredEvent } from "../../../packages/event-normalizer/src/stored-event.js";
import {
  AnalyticsEventEnvelopeSchema,
  createEventEnvelope
} from "../../../packages/shared-types/src/index.js";

describe("event privacy projection", () => {
  it("drops oversized added evidence after redaction while preserving the original admissible exception", () => {
    const event = createEventEnvelope({
      event_type: "frontend_exception",
      service: { name: "web", environment: "test" },
      payload: {
        name: "Error",
        message: "original failure",
        stack: "Error: original failure",
        browser: { name: "Browser", version: "1" },
        exception_evidence: {
          version: 1,
          runtime: "browser",
          root_id: 0,
          truncated: false,
          unavailable_reason: null,
          nodes: [
            {
              id: 0,
              name: "Error",
              message: "token=x ".repeat(256),
              stack: null,
              trace_origin: "unknown",
              parsing_status: "unparsed",
              frames: [],
              relationships: []
            }
          ]
        }
      }
    });
    const safe = sanitizeEvent(event);
    expect(safe.payload).toMatchObject({
      name: "Error",
      message: "original failure",
      stack: "Error: original failure"
    });
    expect(safe.payload).not.toHaveProperty("exception_evidence");
    expect(safe.context?.["evidence_limits"]).toMatchObject({
      version: 1,
      exception_evidence: "budget_exceeded"
    });
  });
  it("sanitises all structured exception stacks and locations before retention", () => {
    const event = createEventEnvelope({
      event_type: "frontend_exception",
      service: { name: "web", environment: "test" },
      payload: {
        name: "Error",
        message: "failed",
        stack: "Error: failed",
        browser: { name: "Browser", version: "1" },
        exception_evidence: {
          version: 1,
          runtime: "browser",
          root_id: 0,
          truncated: false,
          unavailable_reason: null,
          nodes: [
            {
              id: 0,
              name: "Error",
              message: "password=SYNTHETIC_SECRET",
              stack:
                "run@https://user:SYNTHETIC_SECRET@example.test/app.js?ordinary=SYNTHETIC_SECRET:12:3",
              trace_origin: "throw",
              parsing_status: "parsed",
              relationships: [],
              frames: [
                {
                  function: "run",
                  file: "https://user:SYNTHETIC_SECRET@example.test/app.js?ordinary=SYNTHETIC_SECRET",
                  line: 12,
                  column: 3,
                  classification: "unknown"
                }
              ]
            }
          ]
        }
      }
    });
    const result = sanitizeEvent(event);
    expect(JSON.stringify(result)).not.toContain("SYNTHETIC_SECRET");
    expect(JSON.stringify(result)).not.toContain("ordinary=");
    expect(JSON.stringify(result)).toContain("app.js:12:3");
  });
  it("retains browser stack locations and trace IDs while removing credentials before normalization", () => {
    const event = createEventEnvelope({
      event_type: "frontend_exception",
      service: { name: "web", environment: "test" },
      correlation: { trace_id: "trace-safe" },
      project_token: "dbundle_proj_SYNTHETIC_SECRET",
      context: { note: "password=SYNTHETIC_SECRET" },
      payload: {
        name: "Error",
        message: "Checkout failed",
        stack:
          "Error: Checkout failed\n    at checkout (https://example.test/app.js?token=SYNTHETIC_SECRET:42:1)",
        route: "/checkout",
        browser: { name: "Chrome", version: "1" }
      }
    });
    const safe = sanitizeEvent(event);
    expect(safe.correlation?.trace_id).toBe("trace-safe");
    expect(safe).not.toHaveProperty("project_token");
    expect(JSON.stringify(safe)).not.toContain("SYNTHETIC_SECRET");
    expect(JSON.stringify(safe)).toContain("example.test/app.js");
    expect(JSON.stringify(event)).toContain("SYNTHETIC_SECRET");
  });

  it("strips NUL bytes and replaces unpaired UTF-16 surrogates while preserving emojis and credential checks", () => {
    const baseBackendPayload = {
      name: "Error",
      message: "boom \u0000 \ud800 🚀 \udc00",
      stack: "Error: boom \u0000\n    at handler (/app/index.js:1:1)",
      handled: true,
      request: { method: "POST", path: "/v1/items", query: {}, headers: {} },
      response: { status_code: 500 },
      runtime: { version: "24.0.0" }
    };
    const raw = createEventEnvelope({
      event_type: "backend_exception",
      service: { name: "api\u0000svc", environment: "prod\ud800env" },
      correlation: { trace_id: "trace\u0000id", request_id: "req\udc00id" },
      context: {
        ["bad\u0000key"]: "val\ud800ue",
        nested: { list: ["a\u0000b", "rocket 🚀 ok", "lone\ud83dhigh", "lone\ude80low"] }
      },
      payload: baseBackendPayload
    });

    const safe = sanitizeEvent(raw);
    expect(safe.service).toMatchObject({ name: "apisvc", environment: "prod\uFFFDenv" });
    expect(safe.correlation).toMatchObject({ trace_id: "traceid", request_id: "req\uFFFDid" });
    expect(safe.payload).toMatchObject({
      message: "boom  \uFFFD 🚀 \uFFFD",
      stack: "Error: boom \n    at handler (/app/index.js:1:1)"
    });
    expect(safe.context).toMatchObject({
      badkey: "val\uFFFDue",
      nested: { list: ["ab", "rocket 🚀 ok", "lone\uFFFDhigh", "lone\uFFFDlow"] }
    });
    expect(JSON.stringify(safe)).not.toMatch(/\\u0000|\\u[dD][89a-fA-F][0-9a-fA-F]{2}/);
    // Input must not be mutated.
    expect(raw.service.name).toBe("api\u0000svc");

    // normalizeEvent also cleans raw messages directly when called without sanitizeEvent.
    const normalized = normalizeEvent(raw);
    expect(normalized.normalized_message).toBe("boom \uFFFD 🚀 \uFFFD");

    // Credentials disguised with embedded NUL bytes must still be rejected in correlation fields.
    const disguised = createEventEnvelope({
      event_type: "backend_exception",
      service: { name: "api", environment: "prod" },
      correlation: { trace_id: "Bearer\u0000 secret_token_value_1234567890" },
      payload: { ...baseBackendPayload, message: "boom", stack: "Error: boom" }
    });
    expect(() => sanitizeEvent(disguised)).toThrow("unsafe_event");
  });

  it("cleans historical gzipped S3 events in parseStoredEvent and drops events that become empty", () => {
    const raw = createEventEnvelope({
      event_type: "log_event",
      service: { name: "worker\u0000", environment: "production" },
      correlation: { trace_id: "tr\u00001", request_id: "rq\ud8001" },
      payload: { level: "error", message: "bad\u0000msg\ud800🚀", attributes: {} }
    });
    const parsed = parseStoredEvent(gzipSync(Buffer.from(JSON.stringify(raw), "utf8")));
    expect(parsed).not.toBeNull();
    expect(parsed?.service.name).toBe("worker");
    expect(parsed?.correlation?.trace_id).toBe("tr1");
    expect(parsed?.correlation?.request_id).toBe("rq\uFFFD1");
    expect(parsed?.event_type === "log_event" && parsed.payload.message).toBe("badmsg\uFFFD🚀");

    const emptyAfterStrip = createEventEnvelope({
      event_type: "log_event",
      service: { name: "\u0000", environment: "production" },
      payload: { level: "error", message: "ok", attributes: {} }
    });
    expect(
      parseStoredEvent(gzipSync(Buffer.from(JSON.stringify(emptyAfterStrip), "utf8")))
    ).toBeNull();
  });

  it("sanitizes NUL bytes and unpaired surrogates in analytics events via protectAnalyticsEvent", () => {
    const analytics = AnalyticsEventEnvelopeSchema.parse({
      schema_version: "2026-07-analytics-01",
      event_id: "11111111-1111-4111-8111-111111111111",
      event_type: "analytics_event",
      occurred_at: "2027-01-01T08:42:00.000Z",
      sdk_name: "@debugbundle/sdk-browser",
      sdk_version: "3.8.1",
      service: { name: "site\u0000", environment: "production" },
      correlation: {
        session_id: "sess\u0000123",
        visitor_id_hash: null,
        user_id_hash: null,
        trace_id: "tr\ud800456",
        deploy_id: null
      },
      payload: {
        kind: "page_view",
        privacy: { mode: "standard", consent_granted: true },
        route: { path: "/docs", normalized_path: "/docs", title: "Docs \u0000 \ud800 🚀" },
        dimensions: {
          auth_state: "anonymous",
          device_type: "desktop",
          browser_family: "Chrome",
          browser_major: 159,
          os_family: "macOS",
          os_major: 15,
          language: "en-US",
          locale: "en-US",
          viewport_bucket: "large",
          referrer_domain: null,
          utm_source: null,
          utm_medium: null,
          utm_campaign: null,
          country_code: "NL",
          region_code: null
        },
        custom_dimensions: { plan: "pro\u0000\udc00" }
      }
    });
    const safe = protectAnalyticsEvent(analytics);
    expect(safe).not.toBeNull();
    expect(safe?.service.name).toBe("site");
    expect(safe?.correlation.session_id).toBe("sess123");
    expect(safe?.correlation.trace_id).toBe("tr\uFFFD456");
    expect(safe?.payload.route?.title).toBe("Docs  \uFFFD 🚀");
    expect(safe?.payload.custom_dimensions?.["plan"]).toBe("pro\uFFFD");
    expect(JSON.stringify(safe)).not.toMatch(/\\u0000|\\u[dD][89a-fA-F][0-9a-fA-F]{2}/);
  });
});
