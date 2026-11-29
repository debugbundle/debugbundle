// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import { createProject, createSession, jsonResponse, requestUrl } from "./web-test-helpers.js";

afterEach(() => {
  vi.useRealTimers();
  resetBrowserSessionClientState();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("web app — health status", () => {
  it.each([false, true])(
    "shows historical uptime, outage days, and current recovery (multiple checks: %s)",
    async (multipleChecks) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.setSystemTime(new Date("2026-06-17T12:00:00.000Z"));

      const project = createProject({
        color_tag: "emerald",
        organization_plan: "team"
      });

      const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);

        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ organization_plan: "team" }) });
        }

        if (url.endsWith("/v1/projects") && init?.method === undefined) {
          return jsonResponse(200, { projects: [project] });
        }

        if (url.endsWith(`/v1/projects/${project.project_id}/availability-checks?limit=100&include_maintenance=true`)) {
          return jsonResponse(200, {
            checks: [
              {
                check_id: "chk_123",
                project_id: project.project_id,
                name: "API health",
                url: "https://api.debugbundle.test/health",
                method: "GET",
                expected_status_min: 200,
                expected_status_max: 399,
                timeout_ms: 5000,
                interval_seconds: 60,
                failure_threshold: 3,
                recovery_threshold: 2,
                environment: "production",
                service_name: "api",
                enabled: true,
                status: "passing",
                paused_reason: null,
                organization_plan: "team",
                consecutive_failures: 0,
                consecutive_successes: 10,
                linked_incident_id: null,
                linked_incident_status: null,
                last_checked_at: "2026-06-17T12:00:00.000Z",
                next_check_at: "2026-06-17T12:01:00.000Z",
                last_result_status: "success",
                last_result_http_status: 200,
                last_result_error_kind: null,
                last_result_error_message: null,
                last_result_duration_ms: 120,
                created_at: "2026-06-10T12:00:00.000Z",
                updated_at: "2026-06-17T12:00:00.000Z"
              }
            ].flatMap((check) =>
              multipleChecks
                ? [
                    check,
                    {
                      ...check,
                      check_id: "chk_new",
                      name: "New health",
                      status: "unknown",
                      consecutive_successes: 0,
                      last_checked_at: null,
                      last_result_status: null,
                      last_result_http_status: null,
                      last_result_duration_ms: null
                    }
                  ]
                : [check]
            ),
            limits: {
              max_checks_per_project: 10,
              max_monitored_projects_per_organization: 10,
              max_active_checks_per_organization: 50,
              min_interval_seconds: 60,
              recommended_failure_threshold: 2
            }
          });
        }

        if (
          url.endsWith(
            `/v1/projects/${project.project_id}/availability-checks/chk_new/daily-rollups?limit=30&include_maintenance=true`
          )
        ) {
          return jsonResponse(200, { rollups: [] });
        }

        if (
          url.endsWith(
            `/v1/projects/${project.project_id}/availability-checks/chk_123/daily-rollups?limit=30&include_maintenance=true`
          )
        ) {
          return jsonResponse(200, {
            rollups: [
              {
                check_id: "chk_123",
                project_id: project.project_id,
                day: "2026-06-16",
                state: "degraded",
                total_checks: 100,
                successful_checks: 15,
                failed_checks: 85,
                degraded_checks: 85,
                avg_duration_ms: 120,
                first_checked_at: "2026-06-16T00:00:00.000Z",
                last_checked_at: "2026-06-16T12:00:00.000Z",
                downtime_seconds: 5100,
                incident_ids: []
              },
              {
                check_id: "chk_123",
                project_id: project.project_id,
                day: "2026-06-17",
                state: "operational",
                total_checks: 100,
                successful_checks: 100,
                failed_checks: 0,
                degraded_checks: 0,
                avg_duration_ms: 120,
                first_checked_at: "2026-06-17T00:00:00.000Z",
                last_checked_at: "2026-06-17T12:00:00.000Z",
                downtime_seconds: 0,
                incident_ids: []
              }
            ]
          });
        }

        return jsonResponse(404, { error: "not_found" });
      });
      vi.stubGlobal("fetch", fetchMock);

      render(<App initialEntries={["/health-status"]} />);

      expect(
        await screen.findByRole("heading", { name: /health status/i, level: 1 })
      ).toBeInTheDocument();
      expect(await screen.findByText(/main app/i)).toBeInTheDocument();
      expect((await screen.findAllByText("57.50%")).length).toBe(multipleChecks ? 3 : 2);
      expect(screen.getAllByText("30-day uptime")).toHaveLength(multipleChecks ? 4 : 2);
      expect(screen.getAllByText("Operational")).toHaveLength(multipleChecks ? 2 : 1);
      expect(
        screen.getByLabelText(/down, 85 failed of 100 checks, 1h 25m total check downtime/)
      ).toHaveClass("bg-destructive");
      expect(document.querySelector('[data-project-color-tag="emerald"]')).not.toBeNull();

      if (multipleChecks) {
        expect(screen.getByText("No data")).toBeInTheDocument();
        expect(screen.getByLabelText(/down, 85 failed of 100 checks, 1h 25m downtime/)).toHaveClass(
          "bg-destructive"
        );
        fireEvent.click(screen.getByRole("button", { name: `Collapse ${project.name} checks` }));
        expect(screen.queryByText("New health")).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: `Expand ${project.name} checks` }));
        expect(screen.getByText("New health")).toBeInTheDocument();
        expect(screen.getAllByText("57.50%")).toHaveLength(3);
      }

      const refreshButton = screen.getByRole("button", {
        name: "Refresh"
      });
      expect(refreshButton.closest('[data-slot="page-header"]')).not.toBeNull();
      expect(refreshButton).toHaveAttribute("data-size", "default");
      expect(
        within(screen.getByRole("banner")).queryByRole("button", { name: "Refresh" })
      ).toBeNull();
      const projectListRequests = () =>
        fetchMock.mock.calls.filter(([input]) => requestUrl(input).endsWith("/v1/projects")).length;
      const requestsBeforeRefresh = projectListRequests();
      fireEvent.click(refreshButton);
      await waitFor(() => expect(projectListRequests()).toBeGreaterThan(requestsBeforeRefresh));
    }
  );

  it("does not count resolved linked incidents as active", async () => {
    const project = createProject({
      organization_plan: "team"
    });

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

        if (url.endsWith(`/v1/projects/${project.project_id}/availability-checks?limit=100&include_maintenance=true`)) {
          return jsonResponse(200, {
            checks: [
              {
                check_id: "chk_123",
                project_id: project.project_id,
                name: "API health",
                url: "https://api.debugbundle.test/health",
                method: "GET",
                expected_status_min: 200,
                expected_status_max: 399,
                timeout_ms: 5000,
                interval_seconds: 60,
                failure_threshold: 3,
                recovery_threshold: 2,
                environment: "production",
                service_name: "api",
                enabled: true,
                status: "failing",
                paused_reason: null,
                organization_plan: "team",
                consecutive_failures: 3,
                consecutive_successes: 0,
                linked_incident_id: "inc_123",
                linked_incident_status: "resolved",
                last_checked_at: "2026-06-17T12:00:00.000Z",
                next_check_at: "2026-06-17T12:01:00.000Z",
                last_result_status: "timeout",
                last_result_http_status: null,
                last_result_error_kind: "timeout",
                last_result_error_message: "timed out",
                last_result_duration_ms: 5000,
                created_at: "2026-06-10T12:00:00.000Z",
                updated_at: "2026-06-17T12:00:00.000Z"
              }
            ],
            limits: {
              max_checks_per_project: 10,
              max_monitored_projects_per_organization: 10,
              max_active_checks_per_organization: 50,
              min_interval_seconds: 60,
              recommended_failure_threshold: 2
            }
          });
        }

        if (
          url.endsWith(
            `/v1/projects/${project.project_id}/availability-checks/chk_123/daily-rollups?limit=30&include_maintenance=true`
          )
        ) {
          return jsonResponse(200, { rollups: [] });
        }

        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/health-status"]} />);

    expect(
      await screen.findByRole("heading", { name: /health status/i, level: 1 })
    ).toBeInTheDocument();
    expect(await screen.findByText("1 health check")).toBeInTheDocument();
    expect(screen.queryByText(/active incident/)).not.toBeInTheDocument();
  });
});
