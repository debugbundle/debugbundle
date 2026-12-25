// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectNoiseShieldCard } from "../../../apps/web/src/components/system/project-noise-shield-card.tsx";
import { NotificationSettings } from "../../../apps/web/src/components/system/notification-settings.tsx";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import { jsonResponse, requestUrl } from "./web-test-helpers.js";

afterEach(() => {
  resetBrowserSessionClientState();
  vi.unstubAllGlobals();
});

describe("web app — ProjectNoiseShieldCard and #notifications anchor", () => {
  it("loads 7-day filtered stats, saves toggled shields, and supports reset to defaults", async () => {
    const patchPayloads: unknown[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      if (
        url.endsWith("/v1/projects/proj_1/capture-policy") &&
        (!init?.method || init.method === "GET")
      ) {
        return jsonResponse(200, {
          access_mode: "manage",
          policy: {
            preset: "balanced",
            capture_logs: "warning",
            capture_request_events: "failures_only",
            capture_breadcrumbs: "exception_only",
            capture_probe_events: "buffer_only",
            immediate_client_error_statuses: [],
            immediate_client_error_path_rules: [],
            noise_shield: {
              filter_bots_and_crawlers: true,
              filter_browser_extensions: true,
              filter_opaque_script_errors: true,
              filter_browser_quirks_and_legacy: true,
              smart_resource_filtering: true,
              demote_rate_limit_429: true
            }
          },
          overrides: {
            capture_logs: null,
            capture_request_events: null,
            capture_breadcrumbs: null,
            capture_probe_events: null,
            immediate_client_error_statuses: null,
            immediate_client_error_path_rules: null,
            noise_shield: null
          },
          noise_shield_stats: {
            window_days: 7,
            total_filtered: 42,
            dropped_count: 30,
            demoted_count: 10,
            thresholded_count: 2,
            by_shield: [
              {
                shield_key: "filter_bots_and_crawlers",
                outcome: "dropped",
                event_count: 30,
                last_sample_title: "Window error",
                last_matched_at: "2026-12-14T10:00:00.000Z"
              }
            ]
          }
        });
      }

      if (url.endsWith("/v1/projects/proj_1/capture-policy") && init?.method === "PATCH") {
        const body = JSON.parse(typeof init.body === "string" ? init.body : "{}");
        patchPayloads.push(body);
        const nextShield =
          body.noise_shield === null
            ? {
                filter_bots_and_crawlers: true,
                filter_browser_extensions: true,
                filter_opaque_script_errors: true,
                filter_browser_quirks_and_legacy: true,
                smart_resource_filtering: true,
                demote_rate_limit_429: true
              }
            : body.noise_shield;
        return jsonResponse(200, {
          access_mode: "manage",
          policy: {
            preset: "balanced",
            capture_logs: "warning",
            capture_request_events: "failures_only",
            capture_breadcrumbs: "exception_only",
            capture_probe_events: "buffer_only",
            immediate_client_error_statuses: [],
            immediate_client_error_path_rules: [],
            noise_shield: nextShield
          },
          overrides: {
            capture_logs: null,
            capture_request_events: null,
            capture_breadcrumbs: null,
            capture_probe_events: null,
            immediate_client_error_statuses: null,
            immediate_client_error_path_rules: null,
            noise_shield: body.noise_shield
          }
        });
      }

      return jsonResponse(404, {});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProjectNoiseShieldCard projectId="proj_1" initialOpen canEdit />);

    expect(await screen.findByText(/7 of 7 protections active/i)).toBeTruthy();
    expect(screen.getByText(/Filtered 42 noisy events in the last 7 days/i)).toBeTruthy();
    expect(screen.getByText(/30 dropped/i)).toBeTruthy();
    expect(screen.getByText(/Latest filtered: Window error/i)).toBeTruthy();

    const rateLimitSwitch = screen.getByRole("switch", {
      name: /Demote HTTP 429 rate limits to context/i
    });
    fireEvent.click(rateLimitSwitch);

    expect(screen.getByText(/6 of 7 protections active/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save Noise Shield" }));

    await waitFor(() => {
      expect(patchPayloads).toHaveLength(1);
    });
    expect(patchPayloads[0]).toEqual({
      noise_shield: {
        filter_bots_and_crawlers: true,
        filter_browser_extensions: true,
        filter_opaque_script_errors: true,
        filter_browser_quirks_and_legacy: true,
        smart_resource_filtering: true,
        demote_rate_limit_429: false,
        threshold_transient_network_and_chunks: true
      }
    });

    fireEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));
    await waitFor(() => {
      expect(patchPayloads).toHaveLength(2);
    });
    expect(patchPayloads[1]).toEqual({ noise_shield: null });
  });

  it("renders read-only disabled controls for non-admin project members", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(200, {
          access_mode: "preview",
          policy: {
            preset: "balanced",
            capture_logs: "warning",
            capture_request_events: "failures_only",
            capture_breadcrumbs: "exception_only",
            capture_probe_events: "buffer_only",
            immediate_client_error_statuses: [],
            immediate_client_error_path_rules: []
          },
          overrides: {
            capture_logs: null,
            capture_request_events: null,
            capture_breadcrumbs: null,
            capture_probe_events: null,
            immediate_client_error_statuses: null,
            immediate_client_error_path_rules: null
          }
        })
      )
    );

    render(<ProjectNoiseShieldCard projectId="proj_2" initialOpen canEdit={false} />);

    expect(
      await screen.findByText(/Only project owners and admins can change Noise Shield settings/i)
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save Noise Shield" })).toBeNull();
    const switches = screen.getAllByRole("switch");
    expect(switches).toHaveLength(7);
    for (const toggle of switches) {
      expect((toggle as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it("opens NotificationSettings and anchors #notifications when initialOpen is true", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(200, {
          can_manage: true,
          settings: {
            channels: {
              email: "inherit",
              slack: "inherit",
              discord: "inherit",
              webhook: "inherit"
            },
            daily: null,
            paused_until: null
          },
          account: {
            channels: {
              email: "immediate",
              slack: "immediate",
              discord: "immediate",
              webhook: "immediate"
            },
            daily: { time: "09:00", timezone: "UTC" },
            paused_until: null
          }
        })
      )
    );

    const { container } = render(<NotificationSettings projectId="proj_1" initialOpen />);
    expect(container.querySelector("#notifications")).not.toBeNull();
    expect(await screen.findByLabelText("Who these settings affect")).toBeTruthy();
  });
});
