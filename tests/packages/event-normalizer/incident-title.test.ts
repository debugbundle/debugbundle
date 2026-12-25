import { describe, expect, it } from "vitest";
import {
  deriveIncidentTitle,
  extractVerifiedOccurrenceContext,
  fingerprint,
  fingerprintVersion,
  inferMatchedFields,
  isMachineGeneratedIncidentTitle,
  normalizeEvent
} from "../../../packages/event-normalizer/src/index.js";
import {
  createEventEnvelope,
  formatAlertOccurrenceContext
} from "../../../packages/shared-types/src/index.js";
import { browserResourceEvent } from "../../helpers/browser-resource-fixtures.js";

describe("incident titles", () => {
  it.each([
    "at {dynamic}//io.undertow.servlet.handlers.FilterHandler$FilterChainImpl.doFilter(FilterHandler.java:{dynamic})",
    "at deployment.portal.war//io.example.Filter.doFilter(Filter.java:44)",
    "at io.example.Client.connect(Unknown Source)",
    "at io.example.Client.connect(Native Method)",
    "at handleCheckout (src/checkout.ts:12:3)",
    "at async handleCheckout (src/checkout.ts:{dynamic}:{dynamic})",
    "at https://app.example.com/assets/main.js:12:3",
    "at /srv/app/checkout.js:12:3",
    "at node:internal/process/task_queues:12:3"
  ])("removes recognized frames: %s", (frame) => {
    expect(
      deriveIncidentTitle({
        event_type: "backend_exception",
        normalized_message: `IllegalStateException: Failed to load patients ${frame}`
      })
    ).toBe("IllegalStateException: Failed to load patients");
    expect(
      deriveIncidentTitle({
        event_type: "backend_exception",
        normalized_message: frame
      })
    ).toBe("Backend exception");
  });

  it.each(["\n\t", "\r\n\t", "\\n    ", "\\r\\n\\t"])(
    "handles stack separators %j",
    (separator) => {
      expect(
        deriveIncidentTitle({
          event_type: "log_event",
          normalized_message: `Checkout failed${separator}at app.Checkout.run(Checkout.java:44)`
        })
      ).toBe("Checkout failed");
    }
  );

  it.each([
    "Order failed at checkout (attempt {dynamic})",
    "Reservation failed at seat (section:12)",
    "Request failed at checkout",
    "File C:\\new\\report.txt could not be opened"
  ])("preserves ordinary messages: %s", (message) => {
    expect(deriveIncidentTitle({ event_type: "log_event", normalized_message: message })).toBe(
      message
    );
  });

  it.each(["", "  ", '{"error":true}', "[1,2,3]", "backend_exception"])(
    "retains the human fallback for %j",
    (message) => {
      expect(
        deriveIncidentTitle({ event_type: "backend_exception", normalized_message: message })
      ).toBe("Backend exception");
    }
  );

  it("preserves explicit resource titles, including bracket-prefixed asset names", () => {
    const resource = normalizeEvent(
      browserResourceEvent({ url: "https://www.googletagmanager.com/gtm.js" })
    );
    expect(deriveIncidentTitle(resource)).toBe(resource.incident_title);
    expect(
      deriveIncidentTitle({
        event_type: "frontend_exception",
        normalized_message: "frontend_exception",
        incident_title: "[checkout].js failed to load"
      })
    ).toBe("[checkout].js failed to load");
  });

  it.each(["Request failed: ".repeat(30), "x".repeat(500), "😀".repeat(200)])(
    "bounds long titles without broken Unicode",
    (message) => {
      const title = deriveIncidentTitle({
        event_type: "backend_exception",
        normalized_message: message
      });
      expect(Array.from(title).length).toBeLessThanOrEqual(180);
      expect(title).toMatch(/…$/);
      expect(Buffer.from(title, "utf8").toString("utf8")).toBe(title);
    }
  );

  it("keeps titles at the limit intact and bounds explicit titles too", () => {
    const message = "x".repeat(180);
    expect(deriveIncidentTitle({ event_type: "log_event", normalized_message: message })).toBe(
      message
    );
    expect(
      deriveIncidentTitle({
        event_type: "frontend_exception",
        normalized_message: "fallback",
        incident_title: "x".repeat(200)
      })
    ).toHaveLength(180);
  });

  it("leaves complete normalized messages, payloads, and fingerprint versions unchanged", () => {
    const message = "Checkout failed at app.Checkout.run(Checkout.java:44)";
    const event = createEventEnvelope({
      event_type: "log_event",
      service: { name: "checkout", environment: "staging", runtime: "java", framework: null },
      payload: { level: "error", message, attributes: {} }
    });
    for (const version of ["v1", "v2", "v3"] as const) {
      const normalized = normalizeEvent(event, version);
      const before = structuredClone(normalized);
      const fingerprintBefore = fingerprint(normalized);
      expect(deriveIncidentTitle(normalized)).toBe("Checkout failed");
      expect(normalized).toEqual(before);
      expect(fingerprint(normalized)).toBe(fingerprintBefore);
      expect(normalized.normalized_message).toContain("Checkout.java");
      expect(normalized.payload).toMatchObject({ message });
    }
  });

  it("contextualizes ambiguous short browser error tokens while preserving raw evidence and fingerprints", () => {
    const first = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: {
        name: "storefront-web",
        environment: "production",
        runtime: "browser",
        framework: "react"
      },
      payload: {
        name: "Error",
        message: "Ma",
        stack:
          "Error: Ma\n    at unknown (unknown:1:1)\n    at unknown (unknown:1:2)\n    at unknown (unknown:1:3)",
        route: "/checkout/guest-abc123",
        browser: { name: "unknown", version: "unknown" },
        device: {
          user_agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) CriOS/130.0",
          os: { name: "iOS", version: "18.0" },
          device_type: "mobile",
          screen: { width: 390, height: 844 },
          viewport: { width: 390, height: 844 },
          device_pixel_ratio: 3,
          touch_capable: true,
          language: "en-US",
          connection_type: "4g",
          color_scheme_preference: "light"
        }
      }
    });
    const second = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: {
        name: "storefront-web",
        environment: "production",
        runtime: "browser",
        framework: "react"
      },
      payload: {
        name: "Error",
        message: "Ma",
        stack:
          "Error: Ma\n    at unknown (unknown:1:1)\n    at unknown (unknown:1:2)\n    at unknown (unknown:1:3)",
        route: "/account/orders",
        browser: { name: "Safari", version: "18.0" },
        device: {
          user_agent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1.15",
          os: { name: "macOS", version: "14.0" },
          device_type: "desktop",
          screen: { width: 1440, height: 900 },
          viewport: { width: 1440, height: 900 },
          device_pixel_ratio: 2,
          touch_capable: false,
          language: "en-US",
          connection_type: "wifi",
          color_scheme_preference: "dark"
        }
      }
    });

    const normFirst = normalizeEvent(first);
    const normSecond = normalizeEvent(second);
    expect(deriveIncidentTitle(normFirst)).toBe("Browser error (Ma)");
    expect(deriveIncidentTitle(normSecond)).toBe("Browser error (Ma)");
    expect(normFirst.normalized_message).toBe("Ma");
    expect(normFirst.payload).toMatchObject({ name: "Error", message: "Ma" });
    expect(fingerprint(normFirst)).toBe(fingerprint(normSecond));
    expect(fingerprintVersion(normFirst)).toBe("v5");
    expect(fingerprintVersion(normalizeEvent(first, "v4"))).toBe("v4");
    expect(inferMatchedFields(normFirst)).toEqual(inferMatchedFields(normSecond));
    const { incident_title: firstTitle, ...normFirstWithoutTitle } = normFirst;
    expect(firstTitle).toBe("Browser error (Ma)");
    expect(fingerprint(normFirst)).toBe(fingerprint(normFirstWithoutTitle));
  });

  it.each([
    { sdk_name: "@debugbundle/sdk-swift", runtime: "swift", expected: "iOS error (Ma)" },
    { sdk_name: "@debugbundle/sdk-android", runtime: "android", expected: "Android error (Ma)" },
    {
      sdk_name: "@debugbundle/sdk-react-native",
      runtime: "react_native",
      expected: "React Native error (Ma)"
    }
  ])(
    "uses verified mobile runtime labels instead of Browser for $sdk_name",
    ({ sdk_name, runtime, expected }) => {
      const event = createEventEnvelope({
        event_type: "frontend_exception",
        sdk_name,
        service: { name: "mobile-app", environment: "production", runtime, framework: null },
        payload: {
          name: "Error",
          message: "Ma",
          stack: "Error: Ma",
          device: {
            user_agent: null,
            os: { name: runtime === "android" ? "Android" : "iOS", version: "18.0" },
            device_type: "mobile",
            screen: { width: 390, height: 844 },
            viewport: { width: 390, height: 844 },
            device_pixel_ratio: 3,
            touch_capable: true,
            language: "en-US",
            connection_type: "wifi",
            color_scheme_preference: null
          }
        }
      });
      expect(deriveIncidentTitle(normalizeEvent(event))).toBe(expected);
    }
  );

  it.each(["Script error.", "Script error", "JavaScript error: Script error.", "Window error"])(
    "turns opaque browser %j into Browser script error without inventing a script source",
    (message) => {
      const event = createEventEnvelope({
        event_type: "frontend_exception",
        sdk_name: "@debugbundle/sdk-browser",
        service: {
          name: "storefront-web",
          environment: "production",
          runtime: "browser",
          framework: null
        },
        payload: {
          name: "Error",
          message,
          stack: "unavailable",
          browser: { name: "Chrome", version: "130.0" },
          browser_event: {
            kind: "window_error",
            message,
            file_name: null,
            line_number: 0,
            column_number: 0,
            target: null,
            opaque: true
          }
        }
      });
      const normalized = normalizeEvent(event);
      expect(deriveIncidentTitle(normalized)).toBe("Browser script error");
      expect(normalized.normalized_message).toBe(message);
    }
  );

  it("requires explicit rejection_reason evidence before naming a browser promise rejection", () => {
    const basePayload = {
      name: "Error",
      message: "[object Object]",
      stack: "unavailable",
      browser: { name: "Safari", version: "18.0" }
    };
    const withoutRejection = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: { name: "web", environment: "production", runtime: "browser", framework: null },
      payload: basePayload
    });
    const withGenericRejection = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: { name: "web", environment: "production", runtime: "browser", framework: null },
      payload: {
        ...basePayload,
        rejection_reason: { kind: "object", preview: '{"token":"secret-should-not-appear"}' }
      }
    });
    const withNamedRejection = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: { name: "web", environment: "production", runtime: "browser", framework: null },
      payload: {
        ...basePayload,
        rejection_reason: { kind: "error", name: "TimeoutError" }
      }
    });
    const withCleanMessageRejection = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: { name: "web", environment: "production", runtime: "browser", framework: null },
      payload: {
        ...basePayload,
        rejection_reason: { kind: "string", message: "Payment declined" }
      }
    });

    expect(deriveIncidentTitle(normalizeEvent(withoutRejection))).toBe("Browser error");
    expect(deriveIncidentTitle(normalizeEvent(withGenericRejection))).toBe(
      "Browser promise rejection"
    );
    expect(deriveIncidentTitle(normalizeEvent(withNamedRejection))).toBe(
      "Browser promise rejection (TimeoutError)"
    );
    expect(deriveIncidentTitle(normalizeEvent(withCleanMessageRejection))).toBe(
      "Browser promise rejection: Payment declined"
    );
  });

  it("prefers specific safe exception classes on placeholder messages and combines with short tokens", () => {
    const backendTimeout = createEventEnvelope({
      event_type: "backend_exception",
      service: {
        name: "orders-api",
        environment: "production",
        runtime: "node",
        framework: "fastify"
      },
      payload: {
        name: "TimeoutError",
        message: "Unknown error",
        stack: "TimeoutError: Unknown error",
        handled: false,
        request: { method: "POST", path: "/orders", query: {}, headers: {} },
        response: { status_code: 504 },
        runtime: { version: "24.0.0" }
      }
    });
    const javaNpe = createEventEnvelope({
      event_type: "backend_exception",
      service: { name: "billing-api", environment: "production", runtime: "java", framework: null },
      payload: {
        name: "java.lang.NullPointerException",
        message: "null",
        stack: "java.lang.NullPointerException: null",
        handled: false,
        request: { method: "GET", path: "/invoices", query: {}, headers: {} },
        response: { status_code: 500 },
        runtime: { version: "21" }
      }
    });
    const pythonKeyError = createEventEnvelope({
      event_type: "backend_exception",
      service: { name: "worker-py", environment: "production", runtime: "python", framework: null },
      payload: {
        name: "KeyError",
        message: "0",
        stack: "KeyError: 0",
        handled: false,
        request: { method: "UNKNOWN", path: "/", query: {}, headers: {} },
        response: { status_code: 0 },
        runtime: { version: "3.12" }
      }
    });
    const browserChunkLoad = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: { name: "web", environment: "production", runtime: "browser", framework: null },
      payload: {
        name: "ChunkLoadError",
        message: "Error",
        stack: "ChunkLoadError: Error",
        browser: { name: "Chrome", version: "130.0" }
      }
    });
    const minifiedClass = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: { name: "web", environment: "production", runtime: "browser", framework: null },
      payload: {
        name: "Ma",
        message: "Unknown error",
        stack: "Ma: Unknown error",
        browser: { name: "Chrome", version: "130.0" }
      }
    });

    expect(deriveIncidentTitle(normalizeEvent(backendTimeout))).toBe(
      "Backend exception (TimeoutError)"
    );
    expect(deriveIncidentTitle(normalizeEvent(javaNpe))).toBe(
      "Backend exception (NullPointerException)"
    );
    expect(deriveIncidentTitle(normalizeEvent(pythonKeyError))).toBe(
      "Backend exception (KeyError: 0)"
    );
    expect(deriveIncidentTitle(normalizeEvent(browserChunkLoad))).toBe(
      "Browser error (ChunkLoadError)"
    );
    expect(deriveIncidentTitle(normalizeEvent(minifiedClass))).toBe("Browser error");
  });

  it("uses narrow trusted application frames only when no useful message or specific class exists", () => {
    const withAppFn = createEventEnvelope({
      event_type: "backend_exception",
      service: {
        name: "checkout-api",
        environment: "production",
        runtime: "node",
        framework: null
      },
      payload: {
        name: "Error",
        message: "Unknown error",
        stack: "Error: Unknown error\n    at handleCheckout (/srv/app/src/checkout.ts:42:7)",
        handled: false,
        request: { method: "POST", path: "/checkout", query: {}, headers: {} },
        response: { status_code: 500 },
        runtime: { version: "24.0.0" }
      }
    });
    const withAppFileOnly = createEventEnvelope({
      event_type: "backend_exception",
      service: {
        name: "checkout-api",
        environment: "production",
        runtime: "node",
        framework: null
      },
      payload: {
        name: "Error",
        message: "undefined",
        stack: "Error: undefined\n    at /srv/app/src/checkout.ts:42:7",
        handled: false,
        request: { method: "POST", path: "/checkout", query: {}, headers: {} },
        response: { status_code: 500 },
        runtime: { version: "24.0.0" }
      }
    });
    const withCaptureOrigin = createEventEnvelope({
      event_type: "backend_exception",
      service: {
        name: "checkout-api",
        environment: "production",
        runtime: "node",
        framework: null
      },
      payload: {
        name: "Error",
        message: "Unknown error",
        stack: "Error: Unknown error\n    at handleCheckout (/srv/app/src/checkout.ts:42:7)",
        handled: false,
        request: { method: "POST", path: "/checkout", query: {}, headers: {} },
        response: { status_code: 500 },
        runtime: { version: "24.0.0" },
        exception_evidence: {
          version: 1,
          runtime: "node",
          root_id: 0,
          truncated: false,
          unavailable_reason: null,
          nodes: [
            {
              id: 0,
              name: "Error",
              message: "Unknown error",
              stack: "at handleCheckout (/srv/app/src/checkout.ts:42:7)",
              trace_origin: "capture",
              parsing_status: "parsed",
              frames: [
                {
                  function: "handleCheckout",
                  file: "/srv/app/src/checkout.ts",
                  line: 42,
                  column: 7,
                  classification: "application"
                }
              ],
              relationships: []
            }
          ]
        }
      }
    });
    const withHashedBrowserChunk = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: { name: "web", environment: "production", runtime: "browser", framework: null },
      payload: {
        name: "Error",
        message: "Unknown error",
        stack:
          "Error: Unknown error\n    at a (https://app.example.com/assets/index-8f3a9b2c.js:1:20)",
        browser: { name: "Chrome", version: "130.0" }
      }
    });

    expect(deriveIncidentTitle(normalizeEvent(withAppFn))).toBe(
      "Backend exception in handleCheckout"
    );
    expect(deriveIncidentTitle(normalizeEvent(withAppFileOnly))).toBe(
      "Backend exception in checkout.ts"
    );
    expect(deriveIncidentTitle(normalizeEvent(withCaptureOrigin))).toBe("Backend exception");
    expect(deriveIncidentTitle(normalizeEvent(withHashedBrowserChunk))).toBe("Browser error");
  });

  it("formats failed request_event titles with verified method, route template, and status without changing fingerprints", () => {
    const postOrder = createEventEnvelope({
      event_type: "request_event",
      service: {
        name: "orders-api",
        environment: "production",
        runtime: "node",
        framework: "fastify"
      },
      payload: {
        method: "post",
        path: "/orders/987654",
        route_template: "/orders/{id}",
        query: {},
        headers: {},
        response_status: 500,
        duration_ms: 42
      }
    });
    const rateLimited = createEventEnvelope({
      event_type: "request_event",
      service: {
        name: "checkout-api",
        environment: "production",
        runtime: "node",
        framework: null
      },
      payload: {
        method: "GET",
        path: "/checkout",
        query: {},
        headers: {},
        response_status: 429,
        duration_ms: 15
      }
    });
    const unknownMethod = createEventEnvelope({
      event_type: "request_event",
      service: {
        name: "checkout-api",
        environment: "production",
        runtime: "node",
        framework: null
      },
      payload: {
        method: "UNKNOWN",
        path: "/secret/token",
        query: {},
        headers: {},
        response_status: 502,
        duration_ms: 15
      }
    });

    const normOrder = normalizeEvent(postOrder);
    expect(deriveIncidentTitle(normOrder)).toBe("POST /orders/{id} failed (HTTP 500)");
    expect(normOrder.normalized_message).toBe("request post /orders/{id}");
    const { incident_title: orderTitle, ...normOrderWithoutTitle } = normOrder;
    expect(orderTitle).toBe("POST /orders/{id} failed (HTTP 500)");
    expect(fingerprint(normOrder)).toBe(fingerprint(normOrderWithoutTitle));

    expect(deriveIncidentTitle(normalizeEvent(rateLimited))).toBe(
      "GET /checkout failed (HTTP 429)"
    );
    expect(deriveIncidentTitle(normalizeEvent(unknownMethod))).toBe("Request failure (HTTP 502)");
  });

  it("preserves meaningful codes, HTTP statuses, bracketed log prefixes, non-Latin text, and anomaly titles", () => {
    for (const preserved of [
      "EIO",
      "EOF",
      "OOM",
      "403",
      "失敗",
      "超时",
      "Checkout failed",
      "Internal error",
      "[payments] Stripe timeout",
      "{dynamic} Bad Gateway",
      "{dynamic} failed for {dynamic}",
      "Request anomaly: GET /login returned 404 repeatedly"
    ]) {
      expect(
        isMachineGeneratedIncidentTitle({ event_type: "log_event", normalized_message: preserved })
      ).toBe(false);
      expect(deriveIncidentTitle({ event_type: "log_event", normalized_message: preserved })).toBe(
        preserved
      );
    }

    const status403Event = createEventEnvelope({
      event_type: "backend_exception",
      service: { name: "gateway", environment: "production", runtime: "node", framework: null },
      payload: {
        name: "Error",
        message: "403",
        stack: "Error: 403",
        handled: false,
        request: { method: "GET", path: "/admin", query: {}, headers: {} },
        response: { status_code: 403 },
        runtime: { version: "24.0.0" }
      }
    });
    const status502Event = createEventEnvelope({
      event_type: "backend_exception",
      service: { name: "gateway", environment: "production", runtime: "node", framework: null },
      payload: {
        name: "Error",
        message: "502 Bad Gateway",
        stack: "Error: 502 Bad Gateway",
        handled: false,
        request: { method: "GET", path: "/proxy", query: {}, headers: {} },
        response: { status_code: 502 },
        runtime: { version: "24.0.0" }
      }
    });
    const nonLatinEvent = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: { name: "web", environment: "production", runtime: "browser", framework: null },
      payload: {
        name: "Error",
        message: "失敗",
        stack: "Error: 失敗",
        browser: { name: "Chrome", version: "130.0" }
      }
    });
    const eioEvent = createEventEnvelope({
      event_type: "backend_exception",
      service: { name: "storage", environment: "production", runtime: "node", framework: null },
      payload: {
        name: "Error",
        message: "EIO",
        stack: "Error: EIO",
        handled: false,
        request: { method: "UNKNOWN", path: "/", query: {}, headers: {} },
        response: { status_code: 0 },
        runtime: { version: "24.0.0" }
      }
    });

    expect(deriveIncidentTitle(normalizeEvent(status403Event))).toBe("403");
    expect(deriveIncidentTitle(normalizeEvent(status502Event))).toBe("{dynamic} Bad Gateway");
    expect(deriveIncidentTitle(normalizeEvent(nonLatinEvent))).toBe("失敗");
    expect(deriveIncidentTitle(normalizeEvent(eioEvent))).toBe("EIO");
  });

  it("handles placeholders, punctuation-only strings, legacy jobs, and hostile control/ANSI/BiDi text safely", () => {
    for (const placeholder of [
      "undefined",
      "null",
      "NaN",
      "Error",
      "Unknown error",
      "[object Object]",
      "{dynamic}",
      ".",
      "?",
      "---"
    ]) {
      expect(
        deriveIncidentTitle({ event_type: "frontend_exception", normalized_message: placeholder })
      ).toBe("Frontend exception");
    }

    // Legacy job with short token and no verified runtime stays conservative.
    expect(
      deriveIncidentTitle({ event_type: "frontend_exception", normalized_message: "Ma" })
    ).toBe("Ma");

    expect(
      deriveIncidentTitle({
        event_type: "log_event",
        normalized_message: "\u001b[31mCheckout\u001b[0m \u202Efailed\u202C\u0007"
      })
    ).toBe("Checkout failed");

    const secretEvent = createEventEnvelope({
      event_type: "log_event",
      service: { name: "auth", environment: "production", runtime: "node", framework: null },
      payload: {
        level: "error",
        message: "Authorization: Bearer super_secret_token_1234567890",
        attributes: {}
      }
    });
    const secretTitle = deriveIncidentTitle(normalizeEvent(secretEvent));
    expect(secretTitle).not.toContain("super_secret_token_1234567890");
  });

  it("extracts only verified structured occurrence context and scrubs sensitive route segments without parsing user agents", () => {
    const iosUnknownBrowser = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: {
        name: "storefront-web",
        environment: "production",
        runtime: "browser",
        framework: null
      },
      payload: {
        name: "Error",
        message: "Ma",
        stack: "Error: Ma",
        route: "/checkout/guest-abc123?token=secret#frag",
        browser: { name: "unknown", version: "unknown" },
        device: {
          user_agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) CriOS/130.0",
          os: { name: "iOS", version: "18.0" },
          device_type: "mobile",
          screen: { width: 390, height: 844 },
          viewport: { width: 390, height: 844 },
          device_pixel_ratio: 3,
          touch_capable: true,
          language: "en-US",
          connection_type: "4g",
          color_scheme_preference: "light"
        }
      }
    });

    const normalized = normalizeEvent(iosUnknownBrowser);
    const context = extractVerifiedOccurrenceContext({
      event: iosUnknownBrowser,
      route_template: normalized.route_template,
      http_method: normalized.http_method
    });
    expect(context).toEqual({
      route: "/checkout/{param}",
      os: "iOS",
      device_type: "mobile"
    });
    expect(formatAlertOccurrenceContext(context)).toBe("/checkout/{param} · iOS");

    const backgroundBackend = createEventEnvelope({
      event_type: "backend_exception",
      service: { name: "jobs", environment: "production", runtime: "node", framework: null },
      payload: {
        name: "TimeoutError",
        message: "Unknown error",
        stack: "TimeoutError: Unknown error",
        handled: false,
        request: { method: "UNKNOWN", path: "/", query: {}, headers: {} },
        response: { status_code: 0 },
        runtime: { version: "24.0.0" }
      }
    });
    expect(
      extractVerifiedOccurrenceContext({
        event: backgroundBackend,
        route_template: "/",
        http_method: "UNKNOWN"
      })
    ).toBeUndefined();

    const hostileRoute = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: { name: "web", environment: "production", runtime: "browser", framework: null },
      payload: {
        name: "Error",
        message: "Ma",
        stack: "Error: Ma",
        route: "/checkout/[click](evil)/<script>",
        browser: { name: "Safari", version: "18.0" }
      }
    });
    expect(
      extractVerifiedOccurrenceContext({
        event: hostileRoute,
        route_template: normalizeEvent(hostileRoute).route_template
      })
    ).toEqual({
      route: "/checkout/{param}/{param}",
      browser: "Safari"
    });

    const mobileRequest = createEventEnvelope({
      event_type: "request_event",
      sdk_name: "@debugbundle/sdk-swift",
      service: { name: "mobile-app", environment: "production", runtime: "swift", framework: null },
      payload: {
        method: "POST",
        path: "/orders/123",
        query: {},
        headers: {},
        response_status: 500,
        duration_ms: 42,
        device: {
          user_agent: null,
          os: { name: "iOS", version: "18.0" },
          device_type: "mobile",
          screen: { width: 390, height: 844 },
          viewport: { width: 390, height: 844 },
          device_pixel_ratio: 3,
          touch_capable: true,
          language: "en-US",
          connection_type: "wifi",
          color_scheme_preference: null
        }
      }
    });
    expect(
      extractVerifiedOccurrenceContext({
        event: mobileRequest,
        route_template: "/orders/{param}",
        http_method: "POST"
      })
    ).toEqual({
      os: "iOS",
      device_type: "mobile"
    });
  });

  it("preserves numeric bracketed log prefixes, scrubs PII from rejection_reason messages, and neutralizes markup in request routes", () => {
    for (const bracketed of [
      "[404] Product not found",
      "[2026-12-17] Sync failed",
      "[123] Worker restarted"
    ]) {
      expect(
        isMachineGeneratedIncidentTitle({ event_type: "log_event", normalized_message: bracketed })
      ).toBe(false);
      expect(deriveIncidentTitle({ event_type: "log_event", normalized_message: bracketed })).toBe(
        bracketed
      );
    }
    for (const jsonArray of ["[1,2,3]", "[[1],[2]]", '["a","b"']) {
      expect(
        isMachineGeneratedIncidentTitle({ event_type: "log_event", normalized_message: jsonArray })
      ).toBe(true);
    }

    const piiRejection = createEventEnvelope({
      event_type: "frontend_exception",
      sdk_name: "@debugbundle/sdk-browser",
      service: { name: "web", environment: "production", runtime: "browser", framework: null },
      payload: {
        name: "Error",
        message: "[object Object]",
        stack: "unavailable",
        browser: { name: "Chrome", version: "130.0" },
        rejection_reason: {
          kind: "string",
          message: "Order 550e8400-e29b-41d4-a716-446655440000 for alice@example.com failed"
        }
      }
    });
    const rejectionTitle = deriveIncidentTitle(normalizeEvent(piiRejection));
    expect(rejectionTitle).toBe("Browser promise rejection: Order {dynamic} for {dynamic} failed");
    expect(rejectionTitle).not.toContain("alice@example.com");
    expect(rejectionTitle).not.toContain("550e8400");

    const hostileProbe = createEventEnvelope({
      event_type: "request_event",
      service: { name: "web-api", environment: "production", runtime: "node", framework: null },
      payload: {
        method: "GET",
        path: "/orders/<script>alert(1)</script>",
        query: {},
        headers: {},
        response_status: 500,
        duration_ms: 10
      }
    });
    expect(deriveIncidentTitle(normalizeEvent(hostileProbe))).toBe(
      "GET /orders/{param}/{param} failed (HTTP 500)"
    );
  });
});
