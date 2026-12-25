import { describe, expect, it } from "vitest";
import {
  DEFAULT_NOISE_SHIELD,
  SMART_RESOURCE_CRITICAL_THRESHOLD_COUNT,
  SMART_RESOURCE_MEDIA_THRESHOLD_COUNT,
  SMART_RESOURCE_THRESHOLD_WINDOW_SECONDS,
  TRANSIENT_NETWORK_CHUNK_THRESHOLD_COUNT,
  TRANSIENT_NETWORK_CHUNK_THRESHOLD_WINDOW_SECONDS,
  deriveClientNoiseShieldSettings,
  evaluateNoiseShield,
  isLegacyUnsupportedBrowserUserAgent,
  mergeNoiseShieldOverrides,
  normalizeNoiseShieldOverrides,
  resolveNoiseShield,
  shouldShowIncidentEmailNoiseHint,
  type NoiseShieldSettings
} from "../../../packages/shared-types/src/noise-shield.js";
import {
  classifyCaptureRuleClientFromUserAgent,
  resolvePolicy,
  type CapturePolicyRecord
} from "../../../packages/shared-types/src/index.js";

function browserPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: "TypeError",
    message: "Cannot read properties of undefined (reading 'foo')",
    stack:
      "TypeError: Cannot read properties\n    at app (https://app.example.com/assets/app.js:42:10)",
    handled: false,
    route: "/checkout",
    device: {
      user_agent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    },
    ...overrides
  };
}

function resourcePayload(
  input: {
    url?: string;
    pageUrl?: string;
    tag?: string;
    rel?: string;
    visibility?: "visible" | "hidden" | "prerender" | "unloaded";
    readyState?: "loading" | "interactive" | "complete";
    opaque?: boolean;
    userAgent?: string;
    resourceObservations?: Record<string, unknown>;
  } = {}
): Record<string, unknown> {
  return {
    name: "Error",
    message: "Resource error",
    stack: "",
    handled: false,
    route: "/home",
    device: {
      user_agent:
        input.userAgent ??
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
    },
    browser_event: {
      kind: "resource_error",
      opaque: input.opaque ?? true,
      file_name: input.url ?? "https://app.example.com/assets/app.js",
      page: {
        url: input.pageUrl ?? "https://app.example.com/home",
        visibility_state: input.visibility ?? "visible",
        ready_state: input.readyState ?? "complete"
      },
      target: {
        tag_name: input.tag ?? "script",
        source_url: input.url ?? "https://app.example.com/assets/app.js",
        ...(input.rel === undefined ? {} : { attributes: { rel: input.rel } })
      }
    },
    ...(input.resourceObservations === undefined
      ? {}
      : { resource_observations: input.resourceObservations })
  };
}

const defaultPolicy = {
  noise_shield: DEFAULT_NOISE_SHIELD,
  immediate_client_error_statuses: [] as number[],
  immediate_client_error_path_rules: []
};

describe("noise shield config helpers", () => {
  it("defaults all 6 shields to true and merges overrides cleanly", () => {
    expect(resolveNoiseShield(null)).toEqual(DEFAULT_NOISE_SHIELD);
    expect(resolveNoiseShield({ filter_bots_and_crawlers: false })).toEqual({
      ...DEFAULT_NOISE_SHIELD,
      filter_bots_and_crawlers: false
    });

    const merged = mergeNoiseShieldOverrides(
      { filter_bots_and_crawlers: false, demote_rate_limit_429: false },
      { filter_bots_and_crawlers: null, smart_resource_filtering: false }
    );
    expect(merged).toEqual({
      demote_rate_limit_429: false,
      smart_resource_filtering: false
    });

    expect(mergeNoiseShieldOverrides(merged, null)).toBeNull();
    expect(normalizeNoiseShieldOverrides({})).toBeNull();
  });

  it("integrates into resolvePolicy while preserving legacy records without noise_shield", () => {
    const legacyRecord: CapturePolicyRecord = {
      project_id: "00000000-0000-4000-8000-000000000001",
      preset: "balanced",
      capture_logs: null,
      capture_request_events: null,
      capture_breadcrumbs: null,
      capture_probe_events: null,
      immediate_client_error_statuses: null,
      immediate_client_error_path_rules: null,
      updated_at: "2026-12-14T00:00:00.000Z"
    };
    expect(resolvePolicy(legacyRecord)).not.toHaveProperty("noise_shield");

    const modern = resolvePolicy({
      ...legacyRecord,
      noise_shield: { demote_rate_limit_429: false }
    });
    expect(modern.noise_shield).toEqual({
      ...DEFAULT_NOISE_SHIELD,
      demote_rate_limit_429: false
    });
  });
});

describe("expanded bot and legacy browser classification", () => {
  it("detects AI crawlers, search bots, headless browsers without false positives on Cubot phones", () => {
    expect(classifyCaptureRuleClientFromUserAgent("DuckAssistBot/1.0")).toEqual({
      client_kind: "bot",
      bot_family: "DuckDuckBot"
    });
    expect(classifyCaptureRuleClientFromUserAgent("meta-webindexer/1.1")).toEqual({
      client_kind: "bot",
      bot_family: "MetaBot"
    });
    expect(classifyCaptureRuleClientFromUserAgent("Mozilla/5.0 (compatible; GPTBot/1.0)")).toEqual({
      client_kind: "bot",
      bot_family: "OpenAIBot"
    });
    expect(classifyCaptureRuleClientFromUserAgent("Baiduspider-render/2.0")).toEqual({
      client_kind: "bot",
      bot_family: "Baiduspider"
    });
    expect(
      classifyCaptureRuleClientFromUserAgent(
        "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/122.0.0.0 Safari/537.36"
      )
    ).toEqual({
      client_kind: "bot",
      bot_family: "HeadlessBrowser"
    });
    expect(classifyCaptureRuleClientFromUserAgent("ShapBot/1.0")).toEqual({
      client_kind: "bot",
      bot_family: "OtherBot"
    });
    expect(
      classifyCaptureRuleClientFromUserAgent(
        "Mozilla/5.0 (Linux; Android 11; CUBOT P50) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36"
      )
    ).toEqual({
      client_kind: "human"
    });
  });

  it("identifies confirmed legacy browsers while preserving modern and unknown UAs", () => {
    expect(
      isLegacyUnsupportedBrowserUserAgent(
        "Mozilla/5.0 (Windows NT 6.1) AppleWebKit/537.36 Chrome/49.0.2623.112 Safari/537.36"
      )
    ).toBe(true);
    expect(
      isLegacyUnsupportedBrowserUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_6) AppleWebKit/601.7.7 (KHTML, like Gecko) Version/9.1.2 Safari/601.7.7"
      )
    ).toBe(true);
    expect(
      isLegacyUnsupportedBrowserUserAgent("Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.1)")
    ).toBe(true);
    expect(
      isLegacyUnsupportedBrowserUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
      )
    ).toBe(false);
    expect(
      isLegacyUnsupportedBrowserUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15"
      )
    ).toBe(false);
    expect(isLegacyUnsupportedBrowserUserAgent(undefined)).toBe(false);
  });
});

describe("evaluateNoiseShield", () => {
  it("never suppresses real first-party frontend exceptions or backend/5xx server errors", () => {
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: browserPayload(),
        policy: defaultPolicy
      })
    ).toBeNull();

    expect(
      evaluateNoiseShield({
        event_type: "backend_exception",
        payload: {
          name: "DatabaseError",
          message: "Connection refused",
          request: { headers: { "user-agent": "Googlebot/2.1" } }
        },
        policy: defaultPolicy
      })
    ).toBeNull();

    expect(
      evaluateNoiseShield({
        event_type: "request_event",
        payload: {
          method: "GET",
          path: "/api/orders",
          response_status: 500,
          headers: { "user-agent": "GrowthPlatformBot/0.1" }
        },
        policy: defaultPolicy
      })
    ).toBeNull();
  });

  it("drops bot browser events, drops ordinary bot 4xx, and demotes security-relevant bot 4xx", () => {
    const botBrowser = evaluateNoiseShield({
      event_type: "frontend_exception",
      payload: browserPayload({ device: { user_agent: "Baiduspider-render/2.0" } }),
      policy: defaultPolicy
    });
    expect(botBrowser).toMatchObject({
      shield_key: "filter_bots_and_crawlers",
      outcome: "dropped"
    });

    const automatedBrowser = evaluateNoiseShield({
      event_type: "frontend_exception",
      payload: browserPayload({
        device: { user_agent: "Mozilla/5.0 Chrome/131.0.0.0", automated: true }
      }),
      policy: defaultPolicy
    });
    expect(automatedBrowser).toMatchObject({
      shield_key: "filter_bots_and_crawlers",
      outcome: "dropped"
    });

    const bot404 = evaluateNoiseShield({
      event_type: "request_event",
      payload: {
        method: "GET",
        path: "/old-page",
        response_status: 404,
        headers: { "user-agent": "ShapBot/1.0" }
      },
      policy: defaultPolicy
    });
    expect(bot404).toMatchObject({
      shield_key: "filter_bots_and_crawlers",
      outcome: "dropped"
    });

    // Security-relevant bot 429 and /.env 404 probe are demoted (not dropped) so Project Security tracks them.
    const bot429 = evaluateNoiseShield({
      event_type: "request_event",
      payload: {
        method: "GET",
        path: "/api/events",
        response_status: 429,
        headers: { "user-agent": "GrowthPlatformBot/0.1" }
      },
      policy: defaultPolicy
    });
    expect(bot429).toMatchObject({
      shield_key: "filter_bots_and_crawlers",
      outcome: "demoted"
    });

    const botEnvProbe = evaluateNoiseShield({
      event_type: "request_event",
      payload: {
        method: "GET",
        path: "/.env",
        response_status: 404,
        headers: { "user-agent": "ShapBot/1.0" }
      },
      policy: defaultPolicy
    });
    expect(botEnvProbe).toMatchObject({
      shield_key: "filter_bots_and_crawlers",
      outcome: "demoted"
    });
  });

  it("drops browser extension, WebView, wallet injector (without app frame), and Google Translate errors", () => {
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: browserPayload({
          stack: "TypeError: boom\n    at inject (chrome-extension://abcdef/content.js:12:3)"
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({ shield_key: "filter_browser_extensions", outcome: "dropped" });

    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: browserPayload({
          message: "Cannot read properties of undefined (reading 'reader') window.__firefox__",
          stack: ""
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({ shield_key: "filter_browser_extensions", outcome: "dropped" });

    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: browserPayload({
          message: "Cannot redefine property: ethereum",
          stack:
            "TypeError: Cannot redefine property: ethereum\n    at https://app.example.com/home:1:12",
          browser_event: {
            kind: "window_error",
            page: { url: "https://app.example.com/home" }
          }
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({ shield_key: "filter_browser_extensions", outcome: "dropped" });

    // Real Web3 app code referencing window.ethereum inside an app bundle is NOT dropped!
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: browserPayload({
          message: "window.ethereum request failed",
          stack:
            "Error: window.ethereum request failed\n    at connectWallet (https://app.example.com/assets/wallet.js:88:12)"
        }),
        policy: defaultPolicy
      })
    ).toBeNull();

    // Google Translate injected branding image
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: resourcePayload({
          url: "https://www.gstatic.com/images/branding/product/2x/translate_24dp.png",
          tag: "img"
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({ shield_key: "filter_browser_extensions", outcome: "dropped" });
  });

  it("drops opaque Script error / Window error without stack frames", () => {
    for (const msg of ["Script error.", "Script error", "Window error"]) {
      expect(
        evaluateNoiseShield({
          event_type: "frontend_exception",
          payload: browserPayload({
            name: "Error",
            message: msg,
            stack: "",
            browser_event: { kind: "window_error", opaque: true }
          }),
          policy: defaultPolicy
        })
      ).toMatchObject({ shield_key: "filter_opaque_script_errors", outcome: "dropped" });
    }

    // SDK fallback onerror frames do not count as useful application frames.
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: browserPayload({
          name: "Error",
          message: "Script error.",
          stack:
            "Error: Script error.\n    at window.onerror (https://example.com/wp-content/plugins/debugbundle/debugbundle-browser.js:12:3)",
          browser_event: { kind: "window_error", opaque: true }
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({ shield_key: "filter_opaque_script_errors", outcome: "dropped" });

    // Any real non-SDK frame keeps the event eligible for triage.
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: browserPayload({
          name: "Error",
          message: "Script error.",
          stack:
            "Error: Script error.\n    at window.onerror (https://example.com/debugbundle-browser-sdk.js:12:3)\n    at handleCheckout (https://example.com/assets/checkout.js:42:7)",
          browser_event: { kind: "window_error", opaque: true }
        }),
        policy: defaultPolicy
      })
    ).toBeNull();
  });

  it("drops legacy browsers and demotes ResizeObserver and AbortError quirks", () => {
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: browserPayload({
          device: { user_agent: "Mozilla/5.0 Chrome/49.0.2623.112 Safari/537.36" }
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({ shield_key: "filter_browser_quirks_and_legacy", outcome: "dropped" });

    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: browserPayload({
          name: "Error",
          message: "ResizeObserver loop completed with undelivered notifications."
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({ shield_key: "filter_browser_quirks_and_legacy", outcome: "demoted" });

    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: browserPayload({
          name: "AbortError",
          message: "signal is aborted without reason"
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({ shield_key: "filter_browser_quirks_and_legacy", outcome: "demoted" });
  });

  it("applies smart resource filtering tiers cleanly", () => {
    // Hidden/unloaded page -> drop
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: resourcePayload({ visibility: "hidden", tag: "link", rel: "preload" }),
        policy: defaultPolicy
      })
    ).toMatchObject({ shield_key: "smart_resource_filtering", outcome: "dropped" });

    // Third-party script -> demote
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: resourcePayload({
          url: "https://scripts.clarity.ms/0.8.71/clarity.js",
          tag: "script"
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({ shield_key: "smart_resource_filtering", outcome: "demoted" });

    // First-party preload / font -> demote
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: resourcePayload({
          url: "https://app.example.com/fonts/inter.woff2",
          tag: "link",
          rel: "preload"
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({ shield_key: "smart_resource_filtering", outcome: "demoted" });

    // First-party image -> 5 distinct sessions / 15m threshold
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: resourcePayload({
          url: "https://app.example.com/images/hero.webp",
          tag: "img"
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({
      shield_key: "smart_resource_filtering",
      outcome: "thresholded",
      threshold_count: SMART_RESOURCE_MEDIA_THRESHOLD_COUNT,
      threshold_window_seconds: SMART_RESOURCE_THRESHOLD_WINDOW_SECONDS,
      threshold_count_mode: "distinct_sessions"
    });

    // First-party JS bundle -> 3 distinct sessions / 15m threshold
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: resourcePayload({
          url: "https://app.example.com/assets/app.js",
          tag: "script"
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({
      shield_key: "smart_resource_filtering",
      outcome: "thresholded",
      threshold_count: SMART_RESOURCE_CRITICAL_THRESHOLD_COUNT,
      threshold_window_seconds: SMART_RESOURCE_THRESHOLD_WINDOW_SECONDS,
      threshold_count_mode: "distinct_sessions"
    });

    // First-party asset with canonical strict-schema HTTP 404 timing observation -> pass through immediately!
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: resourcePayload({
          url: "https://app.example.com/assets/app.js",
          tag: "script",
          resourceObservations: {
            version: 1,
            items: [
              {
                kind: "timing",
                observed_at: "2026-12-25T00:00:00.000Z",
                source_url: "https://app.example.com/assets/app.js",
                availability: "observed",
                response_status: 404,
                duration_ms: 42,
                transfer_size_bytes: 0
              }
            ]
          }
        }),
        policy: defaultPolicy
      })
    ).toBeNull();

    // Same-site CDN subdomain (cdn.example.com for app.example.com) treated as first-party (thresholded, not demoted forever)
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: resourcePayload({
          url: "https://cdn.example.com/assets/app.js",
          tag: "script"
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({
      shield_key: "smart_resource_filtering",
      outcome: "thresholded",
      threshold_count: SMART_RESOURCE_CRITICAL_THRESHOLD_COUNT
    });

    // Shared multi-tenant hosting suffixes stay third-party (demoted)
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: {
          ...resourcePayload({
            url: "https://other.github.io/assets/app.js",
            tag: "script"
          }),
          browser_event: {
            ...(resourcePayload({
              url: "https://other.github.io/assets/app.js",
              tag: "script"
            })["browser_event"] as Record<string, unknown>),
            page: {
              url: "https://mine.github.io/checkout",
              referrer: null,
              ready_state: "complete",
              visibility_state: "visible"
            }
          }
        },
        policy: defaultPolicy
      })
    ).toMatchObject({
      shield_key: "smart_resource_filtering",
      outcome: "demoted"
    });

    // Legacy shape still supported for backwards compatibility
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: resourcePayload({
          url: "https://app.example.com/assets/app.js",
          tag: "script",
          resourceObservations: {
            entries: [{ url: "https://app.example.com/assets/app.js", status: 404 }]
          }
        }),
        policy: defaultPolicy
      })
    ).toBeNull();
  });

  it("thresholds transient single-visitor browser network and stale-chunk errors unless 5xx is confirmed", () => {
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: browserPayload({
          name: "TypeError",
          message: "Failed to fetch"
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({
      shield_key: "threshold_transient_network_and_chunks",
      outcome: "thresholded",
      threshold_count: TRANSIENT_NETWORK_CHUNK_THRESHOLD_COUNT,
      threshold_window_seconds: TRANSIENT_NETWORK_CHUNK_THRESHOLD_WINDOW_SECONDS,
      threshold_group_by: "fingerprint",
      threshold_count_mode: "distinct_sessions"
    });

    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: browserPayload({
          name: "ChunkLoadError",
          message: "Loading chunk 42 failed."
        }),
        policy: defaultPolicy
      })
    ).toMatchObject({
      shield_key: "threshold_transient_network_and_chunks",
      outcome: "thresholded",
      threshold_group_by: "fingerprint"
    });

    // Confirmed first-party 5xx breadcrumb bypasses transient threshold immediately
    expect(
      evaluateNoiseShield({
        event_type: "frontend_exception",
        payload: {
          ...browserPayload({
            name: "TypeError",
            message: "Failed to fetch"
          }),
          breadcrumbs: [
            {
              breadcrumb_type: "network_request",
              ts: "2026-12-25T00:00:00.000Z",
              data: { url: "/api/checkout", status_code: 503 }
            }
          ]
        },
        policy: defaultPolicy
      })
    ).toBeNull();

    // Spoofed-UA external probe 404 (e.g. /.env) is filtered/demoted by filter_bots_and_crawlers
    expect(
      evaluateNoiseShield({
        event_type: "request_event",
        payload: {
          method: "GET",
          path: "/.env",
          response_status: 404,
          headers: { "user-agent": "Mozilla/5.0 Chrome/131.0.0.0" }
        },
        policy: defaultPolicy
      })
    ).toMatchObject({
      shield_key: "filter_bots_and_crawlers"
    });

    // Client noise shield disables client-side dropping if explicit browser allow rules exist
    expect(
      deriveClientNoiseShieldSettings({
        noise_shield: DEFAULT_NOISE_SHIELD,
        has_browser_allow_rules: true
      })
    ).toEqual({
      filter_bots_and_crawlers: false,
      filter_browser_extensions: false,
      filter_opaque_script_errors: false,
      filter_browser_quirks_and_legacy: false,
      drop_hidden_resources: false
    });
  });

  it("demotes HTTP 429 unless explicitly promoted in policy or disabled", () => {
    const req429 = {
      method: "POST",
      path: "/api/checkout",
      response_status: 429,
      headers: { "user-agent": "Mozilla/5.0 Chrome/131.0.0.0" }
    };

    expect(
      evaluateNoiseShield({
        event_type: "request_event",
        payload: req429,
        policy: defaultPolicy
      })
    ).toMatchObject({ shield_key: "demote_rate_limit_429", outcome: "demoted" });

    // Explicitly promoted status bypasses demotion
    expect(
      evaluateNoiseShield({
        event_type: "request_event",
        payload: req429,
        policy: { ...defaultPolicy, immediate_client_error_statuses: [429] }
      })
    ).toBeNull();

    // Explicitly promoted path rule bypasses demotion
    expect(
      evaluateNoiseShield({
        event_type: "request_event",
        payload: req429,
        policy: {
          ...defaultPolicy,
          immediate_client_error_path_rules: [
            { status_code: 429, path_pattern: "/api/checkout", methods: ["POST"] }
          ]
        }
      })
    ).toBeNull();

    // Turning off all shields disables filtering
    const allOff: NoiseShieldSettings = {
      filter_bots_and_crawlers: false,
      filter_browser_extensions: false,
      filter_opaque_script_errors: false,
      filter_browser_quirks_and_legacy: false,
      smart_resource_filtering: false,
      demote_rate_limit_429: false,
      threshold_transient_network_and_chunks: false
    };
    expect(
      evaluateNoiseShield({
        event_type: "request_event",
        payload: req429,
        policy: { ...defaultPolicy, noise_shield: allOff }
      })
    ).toBeNull();
  });
});

describe("shouldShowIncidentEmailNoiseHint", () => {
  it("never shows on security or availability alerts", () => {
    expect(
      shouldShowIncidentEmailNoiseHint({
        mode: "immediate",
        recent_delivered_email_count_24h: 10,
        incident_count: 5,
        severities: ["low"],
        is_security_or_availability: true
      })
    ).toBe(false);
  });

  it("hides on single high/critical backend crash with low email volume", () => {
    expect(
      shouldShowIncidentEmailNoiseHint({
        mode: "immediate",
        recent_delivered_email_count_24h: 1,
        incident_count: 1,
        severities: ["high"],
        titles: ["DatabaseConnectionError: ECONNREFUSED"]
      })
    ).toBe(false);
  });

  it("shows on high 24h email volume, 3+ incident burst, or low/noise-prone incidents", () => {
    expect(
      shouldShowIncidentEmailNoiseHint({
        mode: "immediate",
        recent_delivered_email_count_24h: 3,
        incident_count: 1,
        severities: ["high"],
        titles: ["TypeError: boom"]
      })
    ).toBe(true);

    expect(
      shouldShowIncidentEmailNoiseHint({
        mode: "short_batch",
        recent_delivered_email_count_24h: 0,
        incident_count: 3,
        severities: ["high", "high", "high"]
      })
    ).toBe(true);

    expect(
      shouldShowIncidentEmailNoiseHint({
        mode: "immediate",
        recent_delivered_email_count_24h: 0,
        incident_count: 1,
        severities: ["medium"],
        titles: ["Image failed to load: hero.jpg (example.com)"]
      })
    ).toBe(true);

    expect(
      shouldShowIncidentEmailNoiseHint({
        mode: "daily_digest",
        incident_count: 2,
        severities: ["high", "critical"],
        titles: ["PaymentError", "OutOfMemoryError"]
      })
    ).toBe(false);

    expect(
      shouldShowIncidentEmailNoiseHint({
        mode: "daily_digest",
        incident_count: 5,
        severities: ["high", "high", "high", "high", "high"]
      })
    ).toBe(true);
  });

  it("stays aligned with improved readable incident titles", () => {
    expect(
      shouldShowIncidentEmailNoiseHint({
        mode: "immediate",
        recent_delivered_email_count_24h: 0,
        incident_count: 1,
        severities: ["medium"],
        titles: ["Browser script error"]
      })
    ).toBe(true);

    expect(
      shouldShowIncidentEmailNoiseHint({
        mode: "immediate",
        recent_delivered_email_count_24h: 0,
        incident_count: 1,
        severities: ["medium"],
        titles: ["GET /checkout failed (HTTP 429)"]
      })
    ).toBe(true);

    expect(
      shouldShowIncidentEmailNoiseHint({
        mode: "immediate",
        recent_delivered_email_count_24h: 0,
        incident_count: 1,
        severities: ["high"],
        titles: ["Browser error (Ma)"]
      })
    ).toBe(false);

    expect(
      shouldShowIncidentEmailNoiseHint({
        mode: "immediate",
        recent_delivered_email_count_24h: 0,
        incident_count: 1,
        severities: ["medium"],
        titles: ["Backend exception (TimeoutError)"]
      })
    ).toBe(false);
  });
});
