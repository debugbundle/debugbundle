import { REFERRAL_PAYOUT_REDACT_FIELDS } from "../../../packages/referrals/src/payout-privacy.js";
// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";

import {
  initializeWebDogfooding,
  normalizeWebDogfoodingAnalyticsPath,
  observeWebAnalyticsConsentWithdrawal,
  readWebDogfoodingAnalyticsConsent,
  resolveWebDogfoodingConfig,
  setWebDogfoodingAnalyticsConsent,
  trackWebDogfoodingPageView,
  type DogfoodingWindowTarget
} from "../../../apps/web/src/lib/dogfooding.ts";

describe("web dogfooding", () => {
  const relayEndpoint = "/debugbundle/browser";

  it("automatically starts only when configured and preserves an explicit device opt-out", () => {
    setWebDogfoodingAnalyticsConsent(true);
    window.localStorage.clear();
    const setConsent = vi.fn();
    const sdk = { init: vi.fn(), analytics: { setConsent } };
    const env = {
      VITE_API_URL: "https://api.example.test",
      VITE_DEBUGBUNDLE_DOGFOOD_PROJECT_TOKEN: "dbundle_proj_app",
      VITE_DEBUGBUNDLE_DOGFOOD_ANALYTICS_ENABLED: "true",
      VITE_DEBUGBUNDLE_DOGFOOD_ANALYTICS_AUTO_START: "true"
    };
    const target = { setTimeout: () => 1 };
    try {
      initializeWebDogfooding(
        { ...env, VITE_DEBUGBUNDLE_DOGFOOD_ANALYTICS_AUTO_START: "false" },
        target,
        sdk
      );
      expect(readWebDogfoodingAnalyticsConsent()).toBe(false);
      initializeWebDogfooding(env, target, sdk);
      expect(setConsent).toHaveBeenLastCalledWith(true);
      expect(readWebDogfoodingAnalyticsConsent()).toBe(true);
      expect(window.localStorage.getItem("debugbundle.app.analytics_consent")).toBeNull();
      setWebDogfoodingAnalyticsConsent(false);
      expect(window.localStorage.getItem("debugbundle.app.analytics_consent")).toBe("false");
      initializeWebDogfooding(env, target, sdk);
      expect(setConsent).toHaveBeenLastCalledWith(false);
      expect(readWebDogfoodingAnalyticsConsent()).toBe(false);
    } finally {
      setWebDogfoodingAnalyticsConsent(true);
      window.localStorage.clear();
      initializeWebDogfooding({});
    }
  });

  it("honors withdrawal in another tab even when saving the device opt-out fails", () => {
    expect(setWebDogfoodingAnalyticsConsent(true)).toBe(true);
    const stop = observeWebAnalyticsConsentWithdrawal();
    const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage_blocked");
    });
    try {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "debugbundle.app.analytics_consent",
          newValue: null
        })
      );
      expect(readWebDogfoodingAnalyticsConsent()).toBe(false);
    } finally {
      stop();
      blocked.mockRestore();
      window.localStorage.clear();
    }
  });

  it("keeps consent off when the browser refuses preference storage", () => {
    const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage_blocked");
    });
    try {
      expect(setWebDogfoodingAnalyticsConsent(true)).toBe(false);
      expect(readWebDogfoodingAnalyticsConsent()).toBe(false);
    } finally {
      blocked.mockRestore();
    }
  });

  it("stays disabled when dogfooding is neither explicitly enabled nor backed by a project token", () => {
    expect(
      resolveWebDogfoodingConfig({
        DEV: true,
        MODE: "development",
        VITE_API_URL: "http://localhost:3001"
      })
    ).toBeNull();
  });

  it("uses the same-origin relay endpoint in dev so Vite can proxy browser events", () => {
    expect(
      resolveWebDogfoodingConfig({
        DEV: true,
        MODE: "development",
        VITE_API_URL: "http://localhost:3001",
        VITE_DEBUGBUNDLE_DOGFOOD_PROJECT_TOKEN: "dbundle_proj_browser",
        VITE_DEBUGBUNDLE_DOGFOOD_EXPOSE_TRIGGERS: "true"
      })
    ).toEqual({
      enabled: true,
      endpoint: relayEndpoint,
      environment: "development",
      service: "debugbundle-web",
      projectToken: "dbundle_proj_browser",
      exposeTriggers: true,
      captureConsole: false
    });
  });

  it("allows relay-mode dogfooding without a browser project token when explicitly enabled", () => {
    expect(
      resolveWebDogfoodingConfig({
        DEV: true,
        MODE: "development",
        VITE_DEBUGBUNDLE_DOGFOOD_ENABLED: "true"
      })
    ).toEqual({
      enabled: true,
      endpoint: relayEndpoint,
      environment: "development",
      service: "debugbundle-web",
      projectToken: null,
      exposeTriggers: false,
      captureConsole: false
    });
  });

  it("derives the ingestion endpoint from the configured api base url outside dev", () => {
    expect(
      resolveWebDogfoodingConfig({
        DEV: false,
        MODE: "production",
        VITE_API_URL: "https://api.debugbundle.local",
        VITE_DEBUGBUNDLE_DOGFOOD_PROJECT_TOKEN: "dbundle_proj_browser"
      })
    ).toEqual({
      enabled: true,
      endpoint: "https://api.debugbundle.local/v1/events",
      environment: "production",
      service: "debugbundle-web",
      projectToken: "dbundle_proj_browser",
      exposeTriggers: false,
      captureConsole: false
    });
  });

  it("rejects production direct-mode dogfooding when no api base url is configured", () => {
    expect(() =>
      resolveWebDogfoodingConfig({
        DEV: false,
        MODE: "production",
        VITE_DEBUGBUNDLE_DOGFOOD_PROJECT_TOKEN: "dbundle_proj_browser"
      })
    ).toThrowError("web_dogfooding_missing_api_url");
  });

  it("initializes the browser sdk and exposes a manual trigger bridge when enabled", () => {
    const sdk = {
      init: vi.fn(),
      captureException: vi.fn(),
      flush: vi.fn().mockResolvedValue(undefined)
    };
    let scheduledCallback: (() => void) | null = null;
    const target = {
      setTimeout: vi.fn((callback: () => void) => {
        scheduledCallback = callback;
        return 1;
      })
    } as unknown as Window & {
      __DEBUGBUNDLE_DOGFOOD__?: {
        triggerFrontendException(message?: string): void;
      };
    };

    initializeWebDogfooding(
      {
        DEV: true,
        MODE: "development",
        VITE_API_URL: "http://localhost:3001",
        VITE_DEBUGBUNDLE_DOGFOOD_PROJECT_TOKEN: "dbundle_proj_browser",
        VITE_DEBUGBUNDLE_DOGFOOD_EXPOSE_TRIGGERS: "true"
      },
      target,
      sdk
    );

    expect(sdk.init).toHaveBeenCalledWith({
      endpoint: relayEndpoint,
      environment: "development",
      service: "debugbundle-web",
      captureConsole: false,
      redactFields: [...REFERRAL_PAYOUT_REDACT_FIELDS],
      beforeSend: expect.any(Function),
      breadcrumbsOnErrorOnly: false,
      tracePropagationTargets: ["http://localhost:3001/"]
    });
    expect(target.__DEBUGBUNDLE_DOGFOOD__).toBeDefined();

    target.__DEBUGBUNDLE_DOGFOOD__?.triggerFrontendException("manual browser dogfood");

    expect(sdk.captureException).toHaveBeenCalledOnce();
    expect(sdk.captureException).toHaveBeenCalledWith(
      expect.objectContaining({ message: "manual browser dogfood" })
    );
    expect(sdk.flush).toHaveBeenCalledOnce();
    expect(scheduledCallback).toBeNull();
  });

  it("keeps relay-mode dogfooding credentials out of browser sdk init", () => {
    const sdk = {
      init: vi.fn()
    };
    const target: DogfoodingWindowTarget = {
      setTimeout: vi.fn()
    };

    initializeWebDogfooding(
      {
        DEV: true,
        MODE: "development",
        VITE_DEBUGBUNDLE_DOGFOOD_PROJECT_TOKEN: "dbundle_proj_browser",
        VITE_DEBUGBUNDLE_DOGFOOD_ENDPOINT: "/debugbundle/browser"
      },
      target,
      sdk
    );

    expect(sdk.init).toHaveBeenCalledWith(
      expect.not.objectContaining({ projectToken: expect.any(String) })
    );
  });

  it("does not expose the manual bridge when trigger access is disabled", () => {
    const sdk = {
      init: vi.fn()
    };
    const target: DogfoodingWindowTarget = {
      setTimeout: vi.fn()
    };

    initializeWebDogfooding(
      {
        DEV: true,
        MODE: "development",
        VITE_API_URL: "http://localhost:3001",
        VITE_DEBUGBUNDLE_DOGFOOD_PROJECT_TOKEN: "dbundle_proj_browser"
      },
      target,
      sdk
    );

    expect(sdk.init).toHaveBeenCalledOnce();
    expect(target.__DEBUGBUNDLE_DOGFOOD__).toBeUndefined();
  });

  it("initializes relay-mode dogfooding without a browser project token", () => {
    const sdk = {
      init: vi.fn()
    };
    const target: DogfoodingWindowTarget = {
      setTimeout: vi.fn()
    };

    initializeWebDogfooding(
      {
        DEV: true,
        MODE: "development",
        VITE_DEBUGBUNDLE_DOGFOOD_ENABLED: "true"
      },
      target,
      sdk
    );

    expect(sdk.init).toHaveBeenCalledWith({
      endpoint: relayEndpoint,
      environment: "development",
      service: "debugbundle-web",
      captureConsole: false,
      redactFields: [...REFERRAL_PAYOUT_REDACT_FIELDS],
      beforeSend: expect.any(Function),
      breadcrumbsOnErrorOnly: false
    });
  });

  it("enables browser analytics only when local dogfooding explicitly opts in", () => {
    const sdk = {
      init: vi.fn()
    };
    const target: DogfoodingWindowTarget = {
      setTimeout: vi.fn()
    };

    initializeWebDogfooding(
      {
        DEV: true,
        MODE: "development",
        VITE_DEBUGBUNDLE_DOGFOOD_ENABLED: "true",
        VITE_DEBUGBUNDLE_DOGFOOD_ANALYTICS_ENABLED: "true"
      },
      target,
      sdk
    );

    expect(sdk.init).toHaveBeenCalledWith(
      expect.objectContaining({
        analytics: {
          enabled: true,
          privacyMode: "standard",
          consentRequired: true,
          trackPageViews: false,
          trackRouteChanges: false,
          trackSessions: true,
          trackReferrers: true,
          trackActions: false,
          trackFrictionSignals: true,
          sampleRate: 1
        }
      })
    );
  });

  it.each([
    ["/projects/34a4642f-3b2c-4b09-a5f9-845f39bc4eaf", "/projects/:projectId"],
    [
      "/projects/private-project-0123456789ab-cdefghijklmno/settings",
      "/projects/:projectId/settings"
    ],
    [
      "/projects/34a4642f-3b2c-4b09-a5f9-845f39bc4eaf/incidents/657165bb-22fb-4b82-bc18-21905dcc63fc",
      "/projects/:projectId/incidents/:incidentId"
    ],
    [
      "/projects/34a4642f-3b2c-4b09-a5f9-845f39bc4eaf/analytics/journeys/657165bb-22fb-4b82-bc18-21905dcc63fc",
      "/projects/:projectId/analytics/journeys/:sampleId"
    ],
    ["/incidents/657165bb-22fb-4b82-bc18-21905dcc63fc", "/incidents/:incidentId"],
    ["/signup?trial=team", "/signup"]
  ])("templates dogfooding route %s as %s", (path, expected) => {
    expect(normalizeWebDogfoodingAnalyticsPath(path)).toBe(expected);
  });

  it("drops unrecognized identifier-shaped route segments instead of retaining them", () => {
    expect(
      normalizeWebDogfoodingAnalyticsPath("/unknown/657165bb-22fb-4b82-bc18-21905dcc63fc")
    ).toBeNull();
  });

  it("masks named project URLs inside captured browser payloads and breadcrumbs", () => {
    type Config = Parameters<NonNullable<Parameters<typeof initializeWebDogfooding>[2]>["init"]>[0];
    const init = vi.fn<(config: Config) => void>();
    initializeWebDogfooding(
      {
        DEV: true,
        VITE_API_URL: "http://localhost:3001",
        VITE_DEBUGBUNDLE_DOGFOOD_ENABLED: "true"
      },
      { setTimeout: vi.fn() },
      { init }
    );
    const path = "/projects/private-project-0123456789ab-cdefghijklmno/settings";
    const event = {
      payload: { route: path, breadcrumbs: [{ data: { url: "https://app.example.test" + path } }] }
    };
    const hook = init.mock.calls[0]?.[0]?.beforeSend;
    const guarded = hook?.(event as unknown as Parameters<NonNullable<typeof hook>>[0]);
    expect(guarded).toMatchObject({
      payload: {
        route: "/projects/:projectId/settings",
        breadcrumbs: [{ data: { url: "https://app.example.test/projects/:projectId/settings" } }]
      }
    });
  });

  it("tracks app page views only with a safe route template", () => {
    const pageView = vi.fn();

    expect(
      trackWebDogfoodingPageView("/projects/34a4642f-3b2c-4b09-a5f9-845f39bc4eaf/settings", {
        analytics: { pageView }
      })
    ).toBe(true);
    expect(pageView).toHaveBeenCalledWith({ path: "/projects/:projectId/settings" });

    expect(
      trackWebDogfoodingPageView("/unknown/657165bb-22fb-4b82-bc18-21905dcc63fc", {
        analytics: { pageView }
      })
    ).toBe(false);
    expect(pageView).toHaveBeenCalledOnce();
  });

  it("allowlists the configured api base url for split-origin request promotion", () => {
    const sdk = {
      init: vi.fn()
    };
    const target: DogfoodingWindowTarget = {
      setTimeout: vi.fn()
    };

    initializeWebDogfooding(
      {
        DEV: false,
        MODE: "production",
        VITE_API_URL: "https://api.debugbundle.com",
        VITE_DEBUGBUNDLE_DOGFOOD_PROJECT_TOKEN: "dbundle_proj_browser"
      },
      target,
      sdk
    );

    expect(sdk.init).toHaveBeenCalledWith({
      projectToken: "dbundle_proj_browser",
      endpoint: "https://api.debugbundle.com/v1/events",
      environment: "production",
      service: "debugbundle-web",
      captureConsole: false,
      redactFields: [...REFERRAL_PAYOUT_REDACT_FIELDS],
      beforeSend: expect.any(Function),
      breadcrumbsOnErrorOnly: false,
      tracePropagationTargets: ["https://api.debugbundle.com/"]
    });
  });

  it("warns and disables dogfooding when production direct mode is missing the api base url", () => {
    const sdk = {
      init: vi.fn()
    };
    const warn = vi.fn();
    const target: DogfoodingWindowTarget = {
      setTimeout: vi.fn()
    };

    const config = initializeWebDogfooding(
      {
        DEV: false,
        MODE: "production",
        VITE_DEBUGBUNDLE_DOGFOOD_PROJECT_TOKEN: "dbundle_proj_browser"
      },
      target,
      sdk,
      warn
    );

    expect(config).toBeNull();
    expect(sdk.init).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith("web_dogfooding_disabled: web_dogfooding_missing_api_url");
  });
});
