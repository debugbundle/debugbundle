// @vitest-environment jsdom

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import { createProject, createSession, jsonResponse, requestUrl } from "./web-test-helpers.js";

afterEach(() => {
  resetBrowserSessionClientState();
  vi.unstubAllGlobals();
});

const defaultSettings = {
  enabled: true,
  privacy_mode: "strict",
  consent_required: true,
  capture_page_views: true,
  capture_route_changes: true,
  capture_actions: false,
  capture_friction_signals: true,
  journey_sample_rate: 0.1,
  raw_retention_days: 7,
  sample_retention_days: 30,
  hourly_retention_days: 90,
  aggregate_retention_months: 24,
  max_saved_funnels: 10,
  max_custom_dimensions: 0,
  approved_custom_dimensions: []
} as const;

function installFetchMock(input: {
  plan: "free" | "solo" | "team";
  effectiveRole?: "owner" | "admin" | "member";
  accessMode: "manage" | "preview";
  analyticsAvailable: boolean;
  onPatch?: (init: RequestInit) => void;
  settingsReady?: Promise<void>;
}): void {
  vi.stubGlobal(
    "fetch",
    vi.fn((request: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(request);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession({ organization_plan: input.plan })
        });
      }

      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [
            createProject({
              organization_plan: input.plan,
              effective_role: input.effectiveRole ?? "owner",
              relationship: input.effectiveRole === "member" ? "shared" : "owned"
            })
          ]
        });
      }

      if (url.endsWith("/v1/projects/proj_123/analytics-settings") && init?.method === undefined) {
        const response = jsonResponse(200, {
          access_mode: input.accessMode,
          analytics_available: input.analyticsAvailable,
          settings: {
            ...defaultSettings,
            hourly_retention_days: input.plan === "free" ? 7 : input.plan === "solo" ? 30 : 90,
            max_saved_funnels: input.plan === "free" ? 1 : defaultSettings.max_saved_funnels,
            max_custom_dimensions: input.plan === "free" ? 1 : input.plan === "solo" ? 3 : 8
          }
        });
        return input.settingsReady ? input.settingsReady.then(() => response) : response;
      }

      if (url.endsWith("/v1/projects/proj_123/analytics-settings") && init?.method === "PATCH") {
        input.onPatch?.(init);
        return jsonResponse(200, {
          access_mode: "manage",
          analytics_available: true,
          settings: {
            ...defaultSettings,
            capture_actions: true,
            max_custom_dimensions: 2,
            approved_custom_dimensions: ["account_type", "release_channel"]
          }
        });
      }

      return jsonResponse(404, { error: "not_found" });
    })
  );
}

async function openAnalyticsSettings(): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: "Product analytics" }));
}

describe("web app - project analytics settings", () => {
  it("expands analytics settings from the setup guide and scrolls after the form loads", async () => {
    let resolveSettings!: () => void;
    const settingsReady = new Promise<void>((resolve) => {
      resolveSettings = resolve;
    });
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    installFetchMock({
      plan: "free",
      accessMode: "manage",
      analyticsAvailable: true,
      settingsReady
    });

    try {
      render(<App initialEntries={["/projects/proj_123/settings#analytics-settings"]} />);
      const trigger = await screen.findByRole("button", { name: "Product analytics" });
      expect(trigger).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByLabelText("Loading product analytics settings")).toBeVisible();
      await act(
        () => new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
      );
      expect(scrollTo).not.toHaveBeenCalled();

      resolveSettings();
      expect(
        await screen.findByRole("switch", { name: /capture semantic actions/i })
      ).toBeVisible();
      await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(1));
      expect(trigger).toHaveFocus();
    } finally {
      resolveSettings();
      scrollTo.mockRestore();
    }
  });
  it("lets Team owners update capture and controlled custom-dimension settings", async () => {
    const user = userEvent.setup();
    const onPatch = vi.fn((init: RequestInit) => {
      expect(init.headers).toMatchObject({
        "content-type": "application/json",
        "x-csrf-token": "csrf-token-123"
      });
      expect(typeof init.body).toBe("string");
      expect(JSON.parse(init.body as string)).toEqual({
        ...defaultSettings,
        capture_actions: true,
        max_custom_dimensions: 2,
        approved_custom_dimensions: ["account_type", "release_channel"]
      });
    });
    installFetchMock({
      plan: "team",
      accessMode: "manage",
      analyticsAvailable: true,
      onPatch
    });

    render(<App initialEntries={["/projects/proj_123/settings"]} />);
    await openAnalyticsSettings();

    expect(
      await screen.findByRole("heading", { name: "Product analytics", level: 3 })
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/saved funnel limit/i)).toBeNull();

    await user.click(await screen.findByRole("switch", { name: /capture semantic actions/i }));
    fireEvent.change(screen.getByLabelText(/custom dimension limit/i), {
      target: { value: "2" }
    });
    await user.type(
      screen.getByLabelText(/approved custom dimensions/i),
      "account_type, release_channel"
    );
    await user.click(screen.getByRole("button", { name: /save analytics settings/i }));

    await waitFor(() => expect(onPatch).toHaveBeenCalledTimes(1));
  });

  it("shows members a read-only settings preview", async () => {
    installFetchMock({
      plan: "team",
      effectiveRole: "member",
      accessMode: "preview",
      analyticsAvailable: true
    });

    render(<App initialEntries={["/projects/proj_123/settings"]} />);
    await openAnalyticsSettings();

    expect(
      await screen.findByRole("heading", { name: "Product analytics", level: 3 })
    ).toBeInTheDocument();
    expect(await screen.findByText(/analytics capture is enabled/i)).toBeInTheDocument();
    expect(screen.getByText(/strict privacy/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /save analytics settings/i })).toBeNull();
    expect(screen.queryByRole("switch", { name: /capture semantic actions/i })).toBeNull();
  });

  it("lets Free owners configure the included analytics preview", async () => {
    installFetchMock({
      plan: "free",
      accessMode: "manage",
      analyticsAvailable: true
    });

    render(<App initialEntries={["/projects/proj_123/settings"]} />);
    await openAnalyticsSettings();

    expect(
      await screen.findByRole("heading", { name: "Product analytics", level: 3 })
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: /save analytics settings/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /capture semantic actions/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/custom dimension limit/i)).toHaveAttribute("max", "1");
    expect(screen.getByLabelText(/hourly retention/i)).toHaveAttribute("max", "7");
  });

  it("shows neutral guidance instead of editable controls when analytics availability is unresolved", async () => {
    installFetchMock({
      plan: "free",
      accessMode: "manage",
      analyticsAvailable: false
    });

    render(<App initialEntries={["/projects/proj_123/settings"]} />);
    await openAnalyticsSettings();

    expect(
      await screen.findByRole("heading", { name: "Product analytics", level: 3 })
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/product analytics availability could not be resolved/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/analytics bundles are available on paid plans/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /save analytics settings/i })).toBeNull();
  });

  it("keeps controls hidden after a load failure and retries the settings request", async () => {
    let analyticsRequests = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((request: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(request);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ organization_plan: "solo" }) });
        }
        if (url.endsWith("/v1/projects") && init?.method === undefined) {
          return jsonResponse(200, { projects: [createProject({ organization_plan: "solo" })] });
        }
        if (url.endsWith("/v1/projects/proj_123/analytics-settings")) {
          analyticsRequests += 1;
          return analyticsRequests === 1
            ? jsonResponse(503, { error: "unavailable" })
            : jsonResponse(200, {
                access_mode: "manage",
                analytics_available: true,
                settings: defaultSettings
              });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    const user = userEvent.setup();
    render(<App initialEntries={["/projects/proj_123/settings"]} />);
    await openAnalyticsSettings();

    expect(
      await screen.findByText(/could not load product analytics settings/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /save analytics settings/i })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByRole("button", { name: /save analytics settings/i })
    ).toBeInTheDocument();
    expect(analyticsRequests).toBe(2);
  });
});
