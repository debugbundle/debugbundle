// @vitest-environment jsdom

import { selectRowAction } from "./web-table-menu-helpers.js";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import { AvailabilityHistory } from "../../../apps/web/src/components/system/availability-history.js";
import {
  resetBrowserSessionClientState,
  type AvailabilityCheckDailyRollupRecord,
  type AvailabilityCheckRecord,
  type AvailabilityCheckResultRecord
} from "../../../apps/web/src/lib/api.ts";
import {
  createAlert,
  createProject,
  createSession,
  jsonResponse,
  requestUrl
} from "./web-test-helpers.js";
import { parseRequestBody } from "./helpers/request-body.js";

if (typeof HTMLElement !== "undefined") {
  HTMLElement.prototype.hasPointerCapture ??= () => false;
  HTMLElement.prototype.setPointerCapture ??= () => {};
  HTMLElement.prototype.releasePointerCapture ??= () => {};
}

async function chooseSelectOption(
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  optionName: string
): Promise<void> {
  const trigger = screen.getByLabelText(label);
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown", code: "ArrowDown" });
  await user.click(await screen.findByRole("option", { name: optionName }));
}

function createHealthCheck(
  overrides: Partial<AvailabilityCheckRecord> = {}
): AvailabilityCheckRecord {
  return {
    check_id: "chk_1",
    project_id: "proj_123",
    name: "Primary app",
    url: "https://app.example.com/health",
    method: "GET",
    expected_status_min: 200,
    expected_status_max: 399,
    timeout_ms: 5000,
    interval_seconds: 60,
    failure_threshold: 3,
    recovery_threshold: 2,
    environment: "production",
    service_name: "web",
    enabled: true,
    status: "passing",
    paused_reason: null,
    organization_plan: "team",
    consecutive_failures: 0,
    consecutive_successes: 12,
    linked_incident_id: null,
    linked_incident_status: null,
    last_checked_at: "2026-06-15T10:00:00.000Z",
    next_check_at: "2026-06-15T10:01:00.000Z",
    last_result_status: "success",
    last_result_http_status: 200,
    last_result_error_kind: null,
    last_result_error_message: null,
    last_result_duration_ms: 180,
    created_at: "2026-06-15T09:00:00.000Z",
    updated_at: "2026-06-15T10:00:00.000Z",
    ...overrides
  };
}

const resultFixture: AvailabilityCheckResultRecord = {
  result_id: "res_1",
  check_id: "chk_1",
  project_id: "proj_123",
  started_at: "2026-06-15T10:00:00.000Z",
  completed_at: "2026-06-15T10:00:00.180Z",
  duration_ms: 180,
  status: "success",
  http_status: 200,
  error_kind: null,
  error_message: null,
  redirect_count: 0,
  checked_url_host: "app.example.com",
  final_url: "https://app.example.com/health"
};

const rollupFixture: AvailabilityCheckDailyRollupRecord = {
  check_id: "chk_1",
  project_id: "proj_123",
  day: new Date().toISOString().slice(0, 10),
  state: "operational",
  total_checks: 1440,
  successful_checks: 1438,
  failed_checks: 2,
  degraded_checks: 0,
  avg_duration_ms: 185,
  first_checked_at: "2026-06-15T00:00:00.000Z",
  last_checked_at: "2026-06-15T23:59:00.000Z",
  downtime_seconds: 60,
  incident_ids: []
};

const teamLimits = {
  max_checks_per_project: 10,
  max_monitored_projects_per_organization: 10,
  max_active_checks_per_organization: 50,
  min_interval_seconds: 60,
  recommended_failure_threshold: 2
};

afterEach(() => {
  resetBrowserSessionClientState();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("web app — project health page", () => {
  it("keeps the original daily cards and marks excluded checks beside the counts", () => {
    render(
      <AvailabilityHistory
        rollups={[{ ...rollupFixture, maintenance_checks: 3 }]}
        failureThreshold={3}
      />
    );
    expect(screen.getByText("1440 checks • 1438 healthy • 2 failed")).toBeInTheDocument();
    expect(screen.getByText("Average duration: 185ms")).toBeInTheDocument();
    expect(screen.getByText("3 excluded during maintenance")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("renders checks, retained history, and manages a health check from the project tab", async () => {
    const user = userEvent.setup();
    const project = createProject({
      project_id: "proj_123",
      name: "Main App",
      organization_plan: "team",
      effective_role: "owner"
    });
    const savedCheck = createHealthCheck();
    const createdCheck = createHealthCheck({
      check_id: "chk_2",
      name: "Checkout app",
      url: "https://checkout.example.com/health",
      service_name: "checkout",
      incident_severity: "medium"
    });
    const checks = [savedCheck];
    const alertWrites: unknown[] = [];
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession({ organization_plan: "team" }) });
      }
      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, { projects: [project] });
      }
      if (
        url.endsWith(
          "/v1/projects/proj_123/availability-checks?limit=50&include_incident_severity=true&include_maintenance=true"
        )
      ) {
        return jsonResponse(200, {
          checks,
          limits: { ...teamLimits, incident_severity_configurable: true }
        });
      }
      if (url.includes("/alert-coverage?")) {
        const states = {
          email: "unconfigured",
          slack: "unconfigured",
          discord: "unconfigured",
          webhook: "unconfigured"
        };
        return jsonResponse(200, {
          coverage: { complete: true, new_incident: states, incident_regressed: states }
        });
      }
      if (url.startsWith("/v1/alerts?")) return jsonResponse(200, { alerts: [] });
      if (url.endsWith("/v1/alerts") && init?.method === "POST") {
        alertWrites.push(parseRequestBody(init.body));
        return jsonResponse(201, { alert: createAlert({ environments: ["production"] }) });
      }
      if (
        url.endsWith(
          "/v1/projects/proj_123/availability-checks/chk_1/results?limit=20&include_maintenance=true"
        )
      ) {
        return jsonResponse(200, { results: [resultFixture] });
      }
      if (
        url.endsWith(
          "/v1/projects/proj_123/availability-checks/chk_1/daily-rollups?limit=30&include_maintenance=true"
        )
      ) {
        return jsonResponse(200, { rollups: [rollupFixture] });
      }
      if (
        url.endsWith(
          "/v1/projects/proj_123/availability-checks/chk_2/results?limit=20&include_maintenance=true"
        )
      ) {
        return jsonResponse(200, { results: [] });
      }
      if (
        url.endsWith(
          "/v1/projects/proj_123/availability-checks/chk_2/daily-rollups?limit=30&include_maintenance=true"
        )
      ) {
        return jsonResponse(200, { rollups: [] });
      }
      if (url.endsWith("/v1/projects/proj_123/availability-checks/test")) {
        return jsonResponse(200, {
          normalized_url: "https://checkout.example.com/health",
          result: {
            status: "success",
            http_status: 200,
            duration_ms: 140,
            error_kind: null,
            error_message: null,
            checked_url_host: "checkout.example.com",
            checked_url_path: "/health",
            checked_url_query: {},
            final_url: "https://checkout.example.com/health",
            redirect_count: 0
          }
        });
      }
      if (url.endsWith("/v1/projects/proj_123/availability-checks") && init?.method === "POST") {
        checks.push(createdCheck);
        return jsonResponse(201, { check: createdCheck });
      }
      if (
        url.endsWith("/v1/projects/proj_123/availability-checks/chk_1") &&
        init?.method === "DELETE"
      ) {
        checks.splice(0, checks.length, createdCheck);
        return jsonResponse(200, { deleted: true });
      }

      return jsonResponse(404, { error: "not_found" });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/projects/proj_123/health"]} />);

    expect(await screen.findByRole("heading", { name: "Health checks" })).toBeInTheDocument();
    const publicStatusButton = screen.getByRole("button", { name: "Public status page" });
    expect(publicStatusButton.nextElementSibling).toBe(
      screen.getByRole("button", { name: "Create health check" })
    );
    expect(screen.queryByRole("heading", { name: "Public status page" })).toBeNull();
    await user.click(publicStatusButton);
    await screen.findByRole("dialog", { name: "Public status page" });
    await screen.findByText("Public status settings could not be loaded.");
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(publicStatusButton).toHaveFocus());
    expect(await screen.findByText("Primary app")).toBeInTheDocument();
    expect(screen.getAllByText("Passing").length).toBeGreaterThan(0);
    expect(screen.getByText(/GET https:\/\/app\.example\.com\/health/)).toBeInTheDocument();
    expect((await screen.findAllByText("https://app.example.com/health")).length).toBeGreaterThan(
      0
    );
    expect(await screen.findByText(/1440 checks • 1438 healthy • 2 failed/)).toBeInTheDocument();
    expect(screen.getByText(/30-day daily history/i)).toBeInTheDocument();

    await selectRowAction(user, "Actions for Primary app", "Edit");
    expect(await screen.findByDisplayValue("Primary app")).toBeInTheDocument();
    expect(screen.getByDisplayValue("https://app.example.com/health")).toBeInTheDocument();
    expect(screen.getByDisplayValue("60")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Enabled" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: /^close$/i }));

    await user.click(screen.getByRole("button", { name: /create health check/i }));
    const notifications = screen.getByRole("button", { name: "Notifications", expanded: false });
    await waitFor(() =>
      expect(notifications).toHaveAccessibleDescription("No rules match this check")
    );
    notifications.focus();
    await user.keyboard("{Enter}");
    expect(notifications).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("heading", { name: "New outages" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Repeat outages" })).toBeVisible();
    await user.keyboard(" ");
    expect(notifications).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("heading", { name: "New outages" })).toBeNull();
    expect(screen.getByLabelText(/interval/i)).toHaveValue(60);
    expect(screen.getByLabelText(/failure threshold/i)).toHaveValue(2);
    expect(screen.getByText(/use 1 only for especially critical endpoints/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^name$/i), "Checkout app");
    await user.clear(screen.getByLabelText(/check url/i));
    await user.type(screen.getByLabelText(/check url/i), "https://checkout.example.com/health");
    await chooseSelectOption(user, "Service", "Custom service");
    await user.type(screen.getByRole("textbox", { name: "Custom service" }), "checkout");
    await chooseSelectOption(user, "Incident severity", "Medium");

    await user.click(screen.getByRole("button", { name: /test endpoint/i }));
    expect(
      await screen.findByText(/endpoint responded within the expected status range/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /create check/i }));
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([requestInput, init]) =>
            requestUrl(requestInput).endsWith("/v1/projects/proj_123/availability-checks") &&
            init?.method === "POST"
        )
      ).toBe(true);
    });
    expect(await screen.findByText("Checkout app")).toBeInTheDocument();
    expect(alertWrites).toHaveLength(0);
    await user.click(
      await screen.findByRole("button", {
        name: "Notifications",
        description: "No rules match this check",
        expanded: false
      })
    );
    await user.click(await screen.findByRole("button", { name: "Create alert rule" }));
    await user.click(await screen.findByRole("button", { name: /^Create alert rule$/ }));
    await waitFor(() =>
      expect(alertWrites).toEqual([
        expect.objectContaining({
          condition_type: "severity_threshold",
          severity_min: "medium",
          severity_lifecycle_scope: "both",
          environments: ["production"]
        })
      ])
    );

    await selectRowAction(user, "Actions for Primary app", "Delete");
    await user.click(await screen.findByRole("button", { name: /delete check/i }));
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([requestInput, init]) =>
            requestUrl(requestInput).endsWith("/v1/projects/proj_123/availability-checks/chk_1") &&
            init?.method === "DELETE"
        )
      ).toBe(true);
    });
  });

  it("hides the linked incident badge after the incident is resolved", async () => {
    const project = createProject({
      project_id: "proj_123",
      name: "Main App",
      organization_plan: "team",
      effective_role: "owner"
    });
    const checks = [
      createHealthCheck({
        linked_incident_id: "inc_123",
        linked_incident_status: "resolved",
        status: "failing"
      })
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);

        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ organization_plan: "team" }) });
        }
        if (url.endsWith("/v1/projects") && init?.method === undefined) {
          return jsonResponse(200, { projects: [project] });
        }
        if (
          url.endsWith(
            "/v1/projects/proj_123/availability-checks?limit=50&include_incident_severity=true&include_maintenance=true"
          )
        ) {
          return jsonResponse(200, {
            checks,
            limits: teamLimits
          });
        }
        if (
          url.endsWith(
            "/v1/projects/proj_123/availability-checks/chk_1/results?limit=20&include_maintenance=true"
          )
        ) {
          return jsonResponse(200, { results: [] });
        }
        if (
          url.endsWith(
            "/v1/projects/proj_123/availability-checks/chk_1/daily-rollups?limit=30&include_maintenance=true"
          )
        ) {
          return jsonResponse(200, { rollups: [] });
        }

        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/projects/proj_123/health"]} />);

    expect(await screen.findByRole("heading", { name: "Health checks" })).toBeInTheDocument();
    expect(await screen.findByText("Primary app")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open incident" })).not.toBeInTheDocument();
  });
});
