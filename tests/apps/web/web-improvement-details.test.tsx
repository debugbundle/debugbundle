// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import { createImprovement } from "../../helpers/web-improvements.js";
import { createProject, createSession, jsonResponse, requestUrl } from "./web-test-helpers.js";

afterEach(() => {
  resetBrowserSessionClientState();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("web app — improvement details", () => {
  it("shows a not-found callout when an improvement detail route cannot load the improvement", async () => {
    const improvement = createImprovement();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);

        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ organization_plan: "solo" }) });
        }
        if (url.endsWith("/v1/projects") && init?.method === undefined) {
          return jsonResponse(200, {
            projects: [
              createProject({ project_id: improvement.project_id, organization_plan: "solo" })
            ]
          });
        }
        if (
          url.endsWith(`/v1/improvements/${improvement.improvement_id}`) &&
          init?.method === undefined
        ) {
          return jsonResponse(404, { error: "not_found" });
        }

        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(
      <App
        initialEntries={[
          `/projects/${improvement.project_id}/improvements/${improvement.improvement_id}`
        ]}
      />
    );

    expect(await screen.findByText(/improvement not available/i)).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: /back to project improvements/i })[0]
    ).toHaveAttribute("href", `/projects/${improvement.project_id}/improvements`);
  });

  it("allows reopening and snoozing an improvement and supports copying and downloading a ready bundle", async () => {
    const user = userEvent.setup();
    const improvement = createImprovement({
      improvement_id: "imp_ready",
      kind: "slow_request",
      status: "resolved",
      resolved_at: "2026-05-18T13:00:00.000Z"
    });
    const reopenedImprovement = createImprovement({
      improvement_id: improvement.improvement_id,
      kind: "slow_request",
      status: "open",
      resolved_at: null,
      snoozed_until: null
    });
    const snoozedImprovement = createImprovement({
      improvement_id: improvement.improvement_id,
      kind: "slow_request",
      status: "snoozed",
      resolved_at: null,
      snoozed_until: "2026-05-25T13:00:00.000Z"
    });
    const clipboardWriteText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: clipboardWriteText
      }
    });
    const createObjectURL = vi.fn(() => "blob:improvement-bundle");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: createObjectURL
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: revokeObjectURL
    });
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession({ organization_plan: "solo" }) });
      }
      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [
            createProject({ project_id: improvement.project_id, organization_plan: "solo" })
          ]
        });
      }
      if (
        url.endsWith(`/v1/improvements/${improvement.improvement_id}`) &&
        init?.method === undefined
      ) {
        return jsonResponse(200, { improvement });
      }
      if (
        url.endsWith(`/v1/improvements/${improvement.improvement_id}/reopen`) &&
        init?.method === "POST"
      ) {
        return jsonResponse(200, { improvement: reopenedImprovement });
      }
      if (
        url.endsWith(`/v1/improvements/${improvement.improvement_id}/snooze`) &&
        init?.method === "POST"
      ) {
        return jsonResponse(200, { improvement: snoozedImprovement });
      }
      if (
        url.endsWith(
          `/v1/projects/${improvement.project_id}/improvements/${improvement.improvement_id}/bundle`
        )
      ) {
        return jsonResponse(200, {
          bundle_id: "bundle_ready_123",
          incident_id: "inc_123",
          project_id: improvement.project_id,
          version: "v1",
          summary: {
            title: improvement.title,
            severity: improvement.severity,
            environment: improvement.environment
          }
        });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <App
        initialEntries={[
          `/projects/${improvement.project_id}/improvements/${improvement.improvement_id}`
        ]}
      />
    );

    expect(await screen.findByText(/slow request/i)).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /improvement bundle/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^reopen$/i }));
    expect(await screen.findByRole("button", { name: /snooze 7 days/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /snooze 7 days/i }));
    expect(await screen.findByText(/snoozed until/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^copy$/i }));
    expect(clipboardWriteText).toHaveBeenCalledWith(
      expect.stringContaining('"bundle_id": "bundle_ready_123"')
    );

    await user.click(screen.getByRole("button", { name: /^download$/i }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(anchorClick).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:improvement-bundle");

    expect(
      fetchMock.mock.calls.some(([input]) =>
        requestUrl(input).includes(`/v1/improvements/${improvement.improvement_id}/reopen`)
      )
    ).toBe(true);
    expect(
      fetchMock.mock.calls.some(([input]) =>
        requestUrl(input).includes(`/v1/improvements/${improvement.improvement_id}/snooze`)
      )
    ).toBe(true);
  });

  it("allows resolving an improvement from the detail page", async () => {
    const improvement = createImprovement();
    const resolvedImprovement = createImprovement({
      status: "resolved",
      resolved_at: "2026-05-18T13:00:00.000Z"
    });
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession({ organization_plan: "solo" }) });
      }
      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, {
          projects: [
            createProject({ project_id: improvement.project_id, organization_plan: "solo" })
          ]
        });
      }
      if (
        url.endsWith(`/v1/improvements/${improvement.improvement_id}`) &&
        init?.method === undefined
      ) {
        return jsonResponse(200, { improvement });
      }
      if (
        url.endsWith(`/v1/improvements/${improvement.improvement_id}/resolve`) &&
        init?.method === "POST"
      ) {
        return jsonResponse(200, { improvement: resolvedImprovement });
      }
      if (
        url.endsWith(
          `/v1/projects/${improvement.project_id}/improvements/${improvement.improvement_id}/bundle`
        )
      ) {
        return jsonResponse(200, { status: "pending" });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <App
        initialEntries={[
          `/projects/${improvement.project_id}/improvements/${improvement.improvement_id}`
        ]}
      />
    );

    const user = userEvent.setup();

    expect(await screen.findByRole("button", { name: /mark resolved/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /mark resolved/i }));

    expect(await screen.findByRole("button", { name: /reopen/i })).toBeInTheDocument();
    const resolveCall = fetchMock.mock.calls.find(([input]) =>
      requestUrl(input).includes(`/v1/improvements/${improvement.improvement_id}/resolve`)
    );
    expect(resolveCall).toBeDefined();
  });

  it("renders pending and unavailable bundle states for improvement details", async () => {
    const pendingImprovement = createImprovement({
      improvement_id: "imp_pending",
      kind: "slow_request"
    });
    const unavailableImprovement = createImprovement({
      improvement_id: "imp_failed_bundle",
      kind: "request_failure_pattern",
      occurrence_count: 2,
      evidence: {
        kind: "request_failure_pattern",
        threshold: 10
      },
      bundle_generation_number: 0,
      bundle_created_at: null,
      bundle_updated_at: null
    });
    const failedGenerationImprovement = createImprovement({
      improvement_id: "imp_build_error",
      kind: "warning_hotspot",
      bundle_generation_number: 2,
      bundle_failure_reason: "build_error"
    });
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession({ organization_plan: "solo" }) });
      }
      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [
            createProject({ project_id: pendingImprovement.project_id, organization_plan: "solo" })
          ]
        });
      }
      if (
        url.endsWith(`/v1/improvements/${pendingImprovement.improvement_id}`) &&
        init?.method === undefined
      ) {
        return jsonResponse(200, { improvement: pendingImprovement });
      }
      if (
        url.endsWith(
          `/v1/projects/${pendingImprovement.project_id}/improvements/${pendingImprovement.improvement_id}/bundle`
        )
      ) {
        return jsonResponse(200, { status: "pending" });
      }
      if (
        url.endsWith(`/v1/improvements/${unavailableImprovement.improvement_id}`) &&
        init?.method === undefined
      ) {
        return jsonResponse(200, { improvement: unavailableImprovement });
      }
      if (
        url.endsWith(
          `/v1/projects/${unavailableImprovement.project_id}/improvements/${unavailableImprovement.improvement_id}/bundle`
        )
      ) {
        return jsonResponse(200, { status: "failed", reason: "bundle_not_generated_yet" });
      }
      if (
        url.endsWith(`/v1/improvements/${failedGenerationImprovement.improvement_id}`) &&
        init?.method === undefined
      ) {
        return jsonResponse(200, { improvement: failedGenerationImprovement });
      }
      if (
        url.endsWith(
          `/v1/projects/${failedGenerationImprovement.project_id}/improvements/${failedGenerationImprovement.improvement_id}/bundle`
        )
      ) {
        return jsonResponse(200, { status: "failed", reason: "build_error" });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = render(
      <App
        initialEntries={[
          `/projects/${pendingImprovement.project_id}/improvements/${pendingImprovement.improvement_id}`
        ]}
      />
    );

    expect(await screen.findByText(/slow request/i)).toBeInTheDocument();
    const pendingTitle = await screen.findByText(/bundle is being generated/i);
    expect(pendingTitle).toBeInTheDocument();
    expect(pendingTitle.closest("[data-tone='neutral']")).not.toBeNull();
    expect(
      pendingTitle.closest("[data-tone='neutral']")?.querySelector(".animate-spin")
    ).not.toBeNull();

    unmount();
    const { unmount: unmountUnavailable } = render(
      <App
        initialEntries={[
          `/projects/${unavailableImprovement.project_id}/improvements/${unavailableImprovement.improvement_id}`
        ]}
      />
    );

    expect(await screen.findByText(/request failure/i)).toBeInTheDocument();
    expect(await screen.findByText(/bundle not generated yet/i)).toBeInTheDocument();
    expect(await screen.findByText(/2 of 10 required signals/i)).toBeInTheDocument();

    unmountUnavailable();
    render(
      <App
        initialEntries={[
          `/projects/${failedGenerationImprovement.project_id}/improvements/${failedGenerationImprovement.improvement_id}`
        ]}
      />
    );

    expect(await screen.findByRole("heading", { name: /warning hotspot/i })).toBeInTheDocument();
    expect(await screen.findByText(/bundle generation failed/i)).toBeInTheDocument();
    expect(
      await screen.findByText(/could not finish generating the hosted improvement bundle/i)
    ).toBeInTheDocument();
  });

  it("points incident-derived improvements at their related incident bundle", async () => {
    const improvement = createImprovement({
      improvement_id: "imp_incident_backed",
      kind: "recurring_incident",
      related_incident_ids: ["inc_123"]
    });
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession({ organization_plan: "solo" }) });
      }
      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [
            createProject({ project_id: improvement.project_id, organization_plan: "solo" })
          ]
        });
      }
      if (
        url.endsWith(`/v1/improvements/${improvement.improvement_id}`) &&
        init?.method === undefined
      ) {
        return jsonResponse(200, { improvement });
      }
      if (
        url.endsWith(
          `/v1/projects/${improvement.project_id}/improvements/${improvement.improvement_id}/bundle`
        )
      ) {
        return jsonResponse(200, {
          status: "failed",
          reason: "covered_by_incident_bundle",
          related_incident_ids: ["inc_123"]
        });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <App
        initialEntries={[
          `/projects/${improvement.project_id}/improvements/${improvement.improvement_id}`
        ]}
      />
    );

    expect(await screen.findByText(/recurring incident/i)).toBeInTheDocument();
    expect(await screen.findByText(/use the related incident bundle/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /open incident inc_123/i })).toHaveAttribute(
      "href",
      `/projects/${improvement.project_id}/incidents/inc_123`
    );
  });

  it("keeps the detail page stable when reopen, resolve, snooze, and copy actions fail", async () => {
    const user = userEvent.setup();
    const resolvedImprovement = createImprovement({
      improvement_id: "imp_reopen_failure",
      status: "resolved",
      resolved_at: "2026-05-18T13:00:00.000Z"
    });
    const openImprovement = createImprovement({
      improvement_id: "imp_action_failure",
      status: "open"
    });
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi.fn().mockRejectedValue(new Error("clipboard_failed"))
      }
    });
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession({ organization_plan: "solo" }) });
      }
      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [
            createProject({ project_id: resolvedImprovement.project_id, organization_plan: "solo" })
          ]
        });
      }
      if (
        url.endsWith(`/v1/improvements/${resolvedImprovement.improvement_id}`) &&
        init?.method === undefined
      ) {
        return jsonResponse(200, { improvement: resolvedImprovement });
      }
      if (
        url.endsWith(
          `/v1/projects/${resolvedImprovement.project_id}/improvements/${resolvedImprovement.improvement_id}/bundle`
        )
      ) {
        return jsonResponse(200, {
          bundle_id: "bundle_reopen_failure",
          project_id: resolvedImprovement.project_id,
          version: "v1"
        });
      }
      if (
        url.endsWith(`/v1/improvements/${resolvedImprovement.improvement_id}/reopen`) &&
        init?.method === "POST"
      ) {
        return jsonResponse(500, { error: "boom" });
      }
      if (
        url.endsWith(`/v1/improvements/${openImprovement.improvement_id}`) &&
        init?.method === undefined
      ) {
        return jsonResponse(200, { improvement: openImprovement });
      }
      if (
        url.endsWith(
          `/v1/projects/${openImprovement.project_id}/improvements/${openImprovement.improvement_id}/bundle`
        )
      ) {
        return jsonResponse(200, {
          bundle_id: "bundle_action_failure",
          project_id: openImprovement.project_id,
          version: "v1"
        });
      }
      if (
        url.endsWith(`/v1/improvements/${openImprovement.improvement_id}/resolve`) &&
        init?.method === "POST"
      ) {
        return jsonResponse(500, { error: "boom" });
      }
      if (
        url.endsWith(`/v1/improvements/${openImprovement.improvement_id}/snooze`) &&
        init?.method === "POST"
      ) {
        return jsonResponse(500, { error: "boom" });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = render(
      <App
        initialEntries={[
          `/projects/${resolvedImprovement.project_id}/improvements/${resolvedImprovement.improvement_id}`
        ]}
      />
    );

    expect(await screen.findByRole("button", { name: /^reopen$/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^reopen$/i }));
    expect(await screen.findByRole("button", { name: /^reopen$/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^copy$/i }));

    unmount();
    render(
      <App
        initialEntries={[
          `/projects/${openImprovement.project_id}/improvements/${openImprovement.improvement_id}`
        ]}
      />
    );

    expect(await screen.findByRole("button", { name: /snooze 7 days/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /mark resolved/i }));
    expect(await screen.findByRole("button", { name: /mark resolved/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /snooze 7 days/i }));
    expect(await screen.findByRole("button", { name: /snooze 7 days/i })).toBeInTheDocument();
  });
});
